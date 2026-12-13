#!/usr/bin/env node
// Idempotent backfill for Ticket Tailor -> RegisteredUser & User linking.
//
// Dry-run by default (reads Ticket Tailor + MongoDB and prints the plan):
//   node --env-file=.env.local scripts/backfill-ticket-links.mjs --event-id=2415502
//
// Apply writes:
//   node --env-file=.env.local scripts/backfill-ticket-links.mjs --event-id=2415502 --apply

import mongoose from "mongoose";

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const eventArg = args.find((a) => a.startsWith("--event-id="));
const eventId = eventArg
  ? eventArg.split("=")[1].replace(/^es_/, "")
  : process.env.TICKET_TAILOR_EVENT_ID;

const apiKey = process.env.TICKET_TAILOR_API_KEY;
const mongoUri = process.env.MONGODB_URI;
const dbName = process.env.MONGODB_DB_NAME || "CUSEC2027";

if (!apiKey || !eventId || !mongoUri) {
  console.error(
    "Missing required env vars: TICKET_TAILOR_API_KEY, TICKET_TAILOR_EVENT_ID (or --event-id=...), MONGODB_URI",
  );
  process.exit(1);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const exactRx = (email) => new RegExp(`^${escapeRegex(email.trim())}$`, "i");

const auth = `Basic ${Buffer.from(`${apiKey}:`).toString("base64")}`;
const series = `es_${eventId}`;

async function fetchAll(endpoint) {
  const rows = [];
  let after = null;
  for (let page = 0; page < 50; page++) {
    const url = new URL(`https://api.tickettailor.com/v1/${endpoint}`);
    url.searchParams.set("event_series_id", series);
    url.searchParams.set("limit", "100");
    if (after) url.searchParams.set("starting_after", after);

    const res = await fetch(url, { headers: { Authorization: auth } });
    if (!res.ok) {
      throw new Error(
        `Ticket Tailor ${endpoint} returned ${res.status}: ${await res.text()}`,
      );
    }
    const body = await res.json();
    const pageRows = Array.isArray(body?.data) ? body.data : [];
    rows.push(...pageRows);
    if (!body?.links?.next || pageRows.length === 0) break;
    after = pageRows[pageRows.length - 1].id;
  }
  return rows;
}

function extractOrderTicketMeta(order) {
  const lineItems = Array.isArray(order.line_items) ? order.line_items : [];
  const ticketItem =
    lineItems.find(
      (li) => typeof li.item_id === "string" && li.item_id.startsWith("tt_"),
    ) ?? lineItems[0];
  return {
    ticketTypeId:
      typeof ticketItem?.item_id === "string" ? ticketItem.item_id : null,
    name:
      typeof ticketItem?.description === "string"
        ? ticketItem.description
        : null,
  };
}

function normalizeEmail(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().toLowerCase();
  return EMAIL_RE.test(trimmed) ? trimmed : null;
}

function extractName(rawObj, fallback) {
  const full =
    typeof rawObj?.full_name === "string" && rawObj.full_name.trim()
      ? rawObj.full_name.trim()
      : [rawObj?.first_name, rawObj?.last_name]
          .filter((v) => typeof v === "string" && v.trim())
          .join(" ")
          .trim();
  const named =
    full ||
    (typeof rawObj?.name === "string" && rawObj.name.trim()
      ? rawObj.name.trim()
      : "");
  return named && !named.includes("****") ? named : fallback;
}

const orders = (await fetchAll("orders")).filter(
  (o) => o.status === "completed",
);
const issuedTickets = (await fetchAll("issued_tickets")).filter(
  (t) => t.status === "valid" && !t.add_on_id,
);

const ticketsByOrder = new Map();
for (const t of issuedTickets) {
  if (!ticketsByOrder.has(t.order_id)) ticketsByOrder.set(t.order_id, []);
  ticketsByOrder.get(t.order_id).push(t);
}

const candidates = [];
const groupUnassigned = [];

for (const order of orders) {
  const buyerEmail = normalizeEmail(order.buyer_details?.email);
  const buyerName = extractName(order.buyer_details, buyerEmail ?? "Attendee");
  const orderTickets = ticketsByOrder.get(order.id) ?? [];
  const meta = extractOrderTicketMeta(order);

  if (orderTickets.length <= 1) {
    const ticket = orderTickets[0];
    const attEmail = normalizeEmail(ticket?.email);
    const targetEmail = attEmail ?? buyerEmail;
    if (!targetEmail) continue;
    candidates.push({
      email: targetEmail,
      name: extractName(ticket, buyerName),
      orderId: order.id,
      ticketId: ticket?.id ?? null,
      ticketTypeId: ticket?.ticket_type_id ?? meta.ticketTypeId,
      ticketName: ticket?.description ?? meta.name,
    });
    continue;
  }

  // Group order: only auto-match tickets whose attendee email is unique on the order
  const counts = new Map();
  for (const t of orderTickets) {
    const em = normalizeEmail(t.email);
    if (em) counts.set(em, (counts.get(em) ?? 0) + 1);
  }
  for (const t of orderTickets) {
    const em = normalizeEmail(t.email);
    if (em && counts.get(em) === 1) {
      candidates.push({
        email: em,
        name: extractName(t, em),
        orderId: order.id,
        ticketId: t.id,
        ticketTypeId: t.ticket_type_id ?? meta.ticketTypeId,
        ticketName: t.description ?? meta.name,
      });
    } else {
      groupUnassigned.push({
        orderId: order.id,
        ticketId: t.id,
        barcode: t.barcode ?? null,
        email: em ?? buyerEmail,
        fullName: extractName(t, buyerName),
        ticketName: t.description ?? meta.name,
      });
    }
  }
}

const conn = await mongoose
  .createConnection(mongoUri, { dbName, serverSelectionTimeoutMS: 5000 })
  .asPromise();

const usersCol = conn.collection("users");
const regsCol = conn.collection("registeredusers");
const demosCol = conn.collection("demographicinfos");

const stats = {
  mode: apply ? "APPLY" : "DRY_RUN",
  dbName,
  series,
  completedOrders: orders.length,
  validAdmissions: issuedTickets.length,
  candidates: candidates.length,
  regCreated: 0,
  usersLinked: 0,
  orderIdsBackfilled: 0,
  alreadyLinked: 0,
  awaitingSignup: 0,
  skippedConflict: 0,
  groupUnassigned: groupUnassigned.length,
};

const actions = [];
const seenRegEmails = new Set();
const linkedUserIds = new Set();
const linkedRegEmails = new Set();

for (const c of candidates) {
  const emailRx = exactRx(c.email);
  let reg = await regsCol.findOne({ linkedEmail: emailRx });
  if (!reg && !seenRegEmails.has(c.email)) {
    seenRegEmails.add(c.email);
    stats.regCreated++;
    actions.push({ type: "create-registereduser", email: c.email, orderId: c.orderId });
    if (apply) {
      const insertRes = await regsCol.insertOne({
        linkedEmail: c.email,
        name: c.name,
        isLinked: false,
      });
      reg = await regsCol.findOne({ _id: insertRes.insertedId });
    }
  }

  const regEmail = reg?.linkedEmail ?? c.email;
  const regEmailLower = regEmail.trim().toLowerCase();
  const regEmailRx = exactRx(regEmail);

  // Match User by exact email first, then DemographicInfo primary/secondaryEmail
  let user = await usersCol.findOne({ email: emailRx });
  let matchedVia = "user.email";
  if (!user) {
    const demo = await demosCol.findOne({
      $or: [{ primaryEmail: emailRx }, { secondaryEmail: emailRx }],
    });
    if (demo?.user) {
      user = await usersCol.findOne({ _id: demo.user });
      matchedVia = "demographics";
    }
  }

  if (!user) {
    if (reg?.isLinked || linkedRegEmails.has(regEmailLower)) {
      stats.alreadyLinked++;
    } else {
      stats.awaitingSignup++;
    }
    continue;
  }

  // Already linked to this same email (including earlier in this run)
  if (
    linkedUserIds.has(String(user._id)) ||
    (user.linked_email &&
      user.linked_email.trim().toLowerCase() === regEmailLower &&
      (reg?.isLinked || linkedRegEmails.has(regEmailLower)))
  ) {
    stats.alreadyLinked++;
    if (!user.ticketWizard?.purchasedOrderId && c.orderId && !linkedUserIds.has(String(user._id))) {
      stats.orderIdsBackfilled++;
      actions.push({
        type: "backfill-order-id",
        userEmail: user.email,
        orderId: c.orderId,
      });
      if (apply) {
        await usersCol.updateOne(
          { _id: user._id },
          {
            $set: {
              "ticketWizard.purchasedOrderId": c.orderId,
              "ticketWizard.purchasedTicketId": c.ticketId,
              "ticketWizard.purchasedTicketTypeId": c.ticketTypeId,
              "ticketWizard.purchasedTicketName": c.ticketName,
            },
          },
        );
      }
    }
    continue;
  }

  // Conflicts / safety guards
  if (
    user.linked_email &&
    user.linked_email.trim().toLowerCase() !== regEmailLower
  ) {
    stats.skippedConflict++;
    actions.push({
      type: "skip-user-has-other-ticket",
      userEmail: user.email,
      existingLinked: user.linked_email,
      ticketEmail: regEmail,
    });
    continue;
  }

  const otherHolder = await usersCol.findOne({
    linked_email: regEmailRx,
    _id: { $ne: user._id },
  });
  if (otherHolder || reg?.isLinked || linkedRegEmails.has(regEmailLower)) {
    stats.skippedConflict++;
    actions.push({
      type: "skip-ticket-already-linked",
      userEmail: user.email,
      ticketEmail: regEmail,
    });
    continue;
  }

  linkedUserIds.add(String(user._id));
  linkedRegEmails.add(regEmailLower);
  stats.usersLinked++;
  actions.push({
    type: "link-user",
    userEmail: user.email,
    ticketEmail: regEmail,
    orderId: c.orderId,
    ticketId: c.ticketId,
    matchedVia,
  });

  if (apply) {
    const demo = await demosCol.findOne({ user: user._id });
    await usersCol.updateOne(
      { _id: user._id },
      {
        $set: {
          linked_email: regEmail,
          "ticketWizard.currentStep": "completed",
          "ticketWizard.purchasedTicketTypeId": c.ticketTypeId,
          "ticketWizard.purchasedTicketName": c.ticketName,
          "ticketWizard.purchasedOrderId": c.orderId,
          "ticketWizard.purchasedTicketId": c.ticketId,
        },
      },
    );

    const regSet = { isLinked: true };
    if (demo?.primaryEmail && !reg?.personalEmail) {
      regSet.personalEmail = demo.primaryEmail.trim().toLowerCase();
    }
    if (demo?.secondaryEmail && !reg?.studentEmail) {
      regSet.studentEmail = demo.secondaryEmail.trim().toLowerCase();
    }
    await regsCol.updateOne({ linkedEmail: regEmailRx }, { $set: regSet });
  }
}

console.log("Backfill summary:", stats);
console.log("Planned/applied actions:", JSON.stringify(actions, null, 2));
if (groupUnassigned.length) {
  console.log(
    "Group tickets needing /admin/ticket-assignments:",
    JSON.stringify(groupUnassigned, null, 2),
  );
}

await conn.close();
