import connectMongoDB from "./mongodb";
import { RegisteredUser, User, DemographicInfo } from "./models";
import {
  findTicketByEmail,
  type PurchasedTicket,
} from "./ticketTailor";
import { trackServerEvent } from "./analytics/server";
import { ticketCategoryFromName } from "./analytics/events";
import { ensureAnalyticsId } from "./userService";

export interface LinkResult {
  linked: boolean;
  purchasedTicketName: string | null;
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const exactEmailRegex = (email: string) =>
  new RegExp(`^${escapeRegex(email.trim())}$`, "i");

/**
 * Checks whether a User's linked_email corresponds to a linked RegisteredUser
 * row (case-insensitive across linkedEmail, studentEmail, and personalEmail).
 */
export async function isTicketVerified(
  linkedEmail: string | null | undefined,
): Promise<boolean> {
  if (!linkedEmail || !linkedEmail.trim()) return false;
  await connectMongoDB();
  const rx = exactEmailRegex(linkedEmail);
  const found = await RegisteredUser.findOne({
    isLinked: true,
    $or: [{ linkedEmail: rx }, { studentEmail: rx }, { personalEmail: rx }],
  }).lean();
  return Boolean(found);
}

// Single implementation of "this email bought a ticket -> reflect that in the
// database", shared by the order.created webhook and the API reconciliation
// path so the two can't drift apart.
//
// Safety rules (mirroring /api/users/link-email):
//   - RegisteredUser is upserted for the buyer either way (the allowlist the
//     manual link-email flow checks against).
//   - A User is only auto-linked when it has no linked_email yet AND no other
//     User already claims that address.
//   - An already-linked RegisteredUser is never re-linked or reset.
//
// `accountEmail` is the CUSEC account the ticket attaches to, and defaults to
// the purchase email - the automatic paths (webhook, reconciliation) only
// ever link an order to the account that shares its address. It differs only
// on the explicit claim flow, where a signed-in delegate says "I bought with
// this other address"; the caller is responsible for having authenticated
// that account first.
//
// `completionPath` says which path delivered the purchase (webhook,
// reconciliation, or manual claim) and feeds the `ticket_purchase_completed`
// event - the purchase conversion. It is emitted here, after both records are
// saved, so every path shares one source of truth and webhook retries or
// reconciliation polls cannot duplicate it (the already-linked early return
// below never emits).
export async function linkTicketPurchase(
  email: string,
  name: string,
  ticket: PurchasedTicket,
  accountEmail: string = email,
  completionPath: "webhook" | "reconciliation" | "claim" | "admin" = "reconciliation",
  allowWithoutTicketType = false,
): Promise<LinkResult> {
  if (!ticket.ticketTypeId && !allowWithoutTicketType) {
    return { linked: false, purchasedTicketName: null };
  }
  await connectMongoDB();

  const normalizedEmail = email.trim().toLowerCase();
  const normalizedAccountEmail = accountEmail.trim().toLowerCase();
  const ticketEmailRx = exactEmailRegex(normalizedEmail);
  const accountEmailRx = exactEmailRegex(normalizedAccountEmail);

  let registeredUser = await RegisteredUser.findOne({ linkedEmail: ticketEmailRx });
  if (registeredUser) {
    if (!registeredUser.name && name) {
      registeredUser.name = name;
      await registeredUser.save();
    }
  } else {
    try {
      registeredUser = await RegisteredUser.create({
        linkedEmail: normalizedEmail,
        name,
        isLinked: false,
      });
    } catch (err: unknown) {
      // Duplicate key from a concurrent/retried delivery for the same email
      // is not an error here - the record already exists, which is the goal.
      const isDuplicateKey =
        typeof err === "object" &&
        err !== null &&
        "code" in err &&
        err.code === 11000;
      if (!isDuplicateKey) throw err;
      registeredUser = await RegisteredUser.findOne({ linkedEmail: ticketEmailRx });
    }
  }

  if (!registeredUser)
    return { linked: false, purchasedTicketName: ticket.name };

  const storedTicketEmail = registeredUser.linkedEmail.trim().toLowerCase();
  const matchedUser = await User.findOne({ email: accountEmailRx });
  if (!matchedUser) return { linked: false, purchasedTicketName: ticket.name };

  // Already linked to this account - nothing to do, but report it as linked
  // so callers can treat the purchase as complete.
  if (
    matchedUser.linked_email?.trim().toLowerCase() === storedTicketEmail &&
    registeredUser.isLinked
  ) {
    return {
      linked: true,
      purchasedTicketName:
        matchedUser.ticketWizard?.purchasedTicketName ?? ticket.name,
    };
  }

  // An account already pointing at this same address (half-linked, e.g. its
  // ticket record was unlinked or recreated) is finished here, not refused.
  if (
    matchedUser.linked_email &&
    matchedUser.linked_email.trim().toLowerCase() !== storedTicketEmail
  ) {
    return { linked: false, purchasedTicketName: ticket.name };
  }

  const alreadyLinkedElsewhere = await User.findOne({
    linked_email: exactEmailRegex(storedTicketEmail),
    _id: { $ne: matchedUser._id },
  });
  if (alreadyLinkedElsewhere)
    return { linked: false, purchasedTicketName: ticket.name };

  // A RegisteredUser already marked linked belongs to some account (possibly
  // matched through its student/personal address by /api/users/link-email,
  // which the User.linked_email lookup above wouldn't catch). Never move it.
  if (registeredUser.isLinked)
    return { linked: false, purchasedTicketName: ticket.name };

  matchedUser.linked_email = registeredUser.linkedEmail;
  matchedUser.ticketWizard.currentStep = "completed";
  if (ticket.ticketTypeId) {
    matchedUser.ticketWizard.purchasedTicketTypeId = ticket.ticketTypeId;
  }
  if (ticket.name) {
    matchedUser.ticketWizard.purchasedTicketName = ticket.name;
  }
  if (ticket.orderId) {
    matchedUser.ticketWizard.purchasedOrderId = ticket.orderId;
  }
  if (ticket.ticketId) {
    matchedUser.ticketWizard.purchasedTicketId = ticket.ticketId;
  }
  await matchedUser.save();

  registeredUser.isLinked = true;

  const demographics = await DemographicInfo.findOne({
    user: matchedUser._id,
  }).lean<{ primaryEmail?: string; secondaryEmail?: string }>();
  if (demographics) {
    if (!registeredUser.personalEmail && demographics.primaryEmail) {
      registeredUser.personalEmail = demographics.primaryEmail.trim().toLowerCase();
    }
    if (!registeredUser.studentEmail && demographics.secondaryEmail) {
      registeredUser.studentEmail = demographics.secondaryEmail.trim().toLowerCase();
    }
  }
  await registeredUser.save();

  // The purchase conversion. Only in this branch: the already-linked early
  // return above must not re-emit it.
  void trackServerEvent(
    "ticket_purchase_completed",
    {
      ticket_type: ticketCategoryFromName(ticket.name ?? ""),
      completion_path: completionPath,
    },
    await ensureAnalyticsId(matchedUser),
  );

  return { linked: true, purchasedTicketName: ticket.name };
}

// Asks Ticket Tailor directly whether this email holds a ticket and, if so,
// links it. Also checks the user's saved profile primary/secondary emails
// and falls back to an unlinked RegisteredUser row seeded by the webhook.
export async function reconcileTicketPurchase(
  email: string,
  name: string,
): Promise<LinkResult> {
  const normalized = email.trim().toLowerCase();
  const directTicket = await findTicketByEmail(normalized);
  if (directTicket) {
    return linkTicketPurchase(normalized, name, directTicket, normalized, "reconciliation");
  }

  await connectMongoDB();
  const user = await User.findOne({ email: exactEmailRegex(normalized) })
    .select("_id linked_email")
    .lean<{ _id: unknown; linked_email?: string | null }>();

  if (user && !user.linked_email) {
    const demo = await DemographicInfo.findOne({ user: user._id })
      .select("primaryEmail secondaryEmail")
      .lean<{ primaryEmail?: string; secondaryEmail?: string }>();
    const candidates = [demo?.primaryEmail, demo?.secondaryEmail]
      .map((e) => e?.trim().toLowerCase())
      .filter((e): e is string => Boolean(e && e !== normalized));

    for (const candidate of new Set(candidates)) {
      const altTicket = await findTicketByEmail(candidate);
      if (altTicket) {
        const res = await linkTicketPurchase(
          candidate,
          name,
          altTicket,
          normalized,
          "reconciliation",
        );
        if (res.linked) return res;
      }
    }
  }

  // Webhook-seeded fallback when Ticket Tailor API doesn't answer or isn't set
  const seeded = await RegisteredUser.findOne({
    linkedEmail: exactEmailRegex(normalized),
    isLinked: false,
  })
    .select("linkedEmail")
    .lean<{ linkedEmail: string }>();
  if (seeded) {
    return linkTicketPurchase(
      seeded.linkedEmail,
      name,
      { ticketTypeId: null, name: null, orderId: null, ticketId: null },
      normalized,
      "reconciliation",
      true,
    );
  }

  return { linked: false, purchasedTicketName: null };
}
