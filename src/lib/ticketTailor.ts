import { isUpgradeTicket } from "./vipVerification";
import crypto from "node:crypto";

export interface TicketType {
  id: string;
  name: string;
  priceCents: number;
  status: "on_sale" | "sold_out" | "unavailable";
  quantityAvailable: number | null;
}

export interface TicketTypesResult {
  tickets: TicketType[];
  source: "live" | "mock" | "error";
}

export interface TicketWidgetConfig {
  boxOfficeName: string | null;
  eventId: string | null;
  customDomain: string | null;
  // Public event URL, e.g. https://buytickets.at/cusec/2329159. Computed
  // from boxOfficeName + eventId rather than a separate env var, so there is
  // a single source of truth for the event identity.
  eventUrl: string | null;
  // Same URL plus the query params Ticket Tailor's widget.js would append,
  // so it can be used as a plain <iframe src> without loading their script.
  checkoutEmbedUrl: string | null;
  // Same event, same pre-fill, but without the widget chrome - for opening
  // checkout as a full page in the current tab where an iframe is refused.
  checkoutPageUrl: string | null;
  // Origin of that URL. The purchase page listens for Ticket Tailor's own
  // postMessage events and drops anything from another sender, so it needs
  // the expected origin rather than guessing at it client-side.
  checkoutOrigin: string | null;
  // True once checkout is served from our own registrable domain, which is
  // what makes its cookies first-party and lets it run inline at all.
  inlineCapable: boolean;
}

// Fields Ticket Tailor accepts as checkout pre-fill. Their allowed list is
// first_name / last_name / full_name / email / mobile_number / address_1-3 /
// postcode / customFormElement; only the three we actually know are wired up.
export interface CheckoutPrefill {
  email?: string | null;
  firstName?: string | null;
  lastName?: string | null;
}

const MOCK_TICKETS: TicketType[] = [
  {
    id: "mock-general",
    name: "General",
    priceCents: 0,
    status: "on_sale",
    quantityAvailable: 150,
  },
  {
    id: "mock-vip",
    name: "VIP",
    priceCents: 0,
    status: "on_sale",
    quantityAvailable: 20,
  },
];

function normalizeStatus(raw: unknown): TicketType["status"] {
  const value = String(raw ?? "").toLowerCase();
  if (value.includes("sold")) return "sold_out";
  if (value === "on_sale" || value === "onsale") return "on_sale";
  return "unavailable";
}

// Ticket Tailor's v1 API nests fields under `attributes` on some endpoints
// and returns them flat on others - read both so this survives either shape.
function parseTicketType(raw: Record<string, unknown>, index: number): TicketType {
  const attrs = (raw?.attributes as Record<string, unknown>) ?? raw ?? {};
  const prices = attrs.prices as Array<{ price?: number }> | undefined;

  const priceCents =
    typeof attrs.price === "number"
      ? attrs.price
      : typeof attrs.price_cents === "number"
        ? (attrs.price_cents as number)
        : typeof prices?.[0]?.price === "number"
          ? prices[0].price
          : 0;

  return {
    id: String(raw?.id ?? attrs.id ?? `ticket-${index}`),
    name: String(attrs.name ?? "Ticket"),
    priceCents,
    status: normalizeStatus(attrs.status),
    // Confirmed against a real event: Ticket Tailor's ticket_type objects
    // expose the currently-available count as `quantity` (quantity_total is
    // the original capacity). `quantity_available` doesn't actually exist on
    // the live payload but is kept as a fallback in case of API variance.
    quantityAvailable:
      typeof attrs.quantity === "number"
        ? (attrs.quantity as number)
        : typeof attrs.quantity_available === "number"
          ? (attrs.quantity_available as number)
          : null,
  };
}

// Returns mock $0 ticket data when Ticket Tailor credentials aren't configured,
// so the /tickets page is testable end-to-end before a real event exists.
export async function getTicketTypes(): Promise<TicketTypesResult> {
  const apiKey = process.env.TICKET_TAILOR_API_KEY;
  const eventId = process.env.TICKET_TAILOR_EVENT_ID;

  if (!apiKey || !eventId) {
    return { tickets: MOCK_TICKETS, source: "mock" };
  }

  try {
    const auth = Buffer.from(`${apiKey}:`).toString("base64");
    const headers = { Authorization: `Basic ${auth}` };

    // There is no separate `/ticket_types` sub-resource in Ticket Tailor's
    // v1 API (confirmed against a live event - it 404s). Ticket types are
    // embedded directly on the resource itself instead.
    //
    // TICKET_TAILOR_EVENT_ID is the public-facing id used in checkout/box
    // office URLs (e.g. buytickets.at/cusec/2329159 or the "eventId" the
    // TTWidget popup needs) - confirmed that id belongs to the *event
    // series* resource (Ticket Tailor wraps every event in a series, even a
    // one-off), not the internal single-event occurrence id. So try
    // event_series first (reading `default_ticket_types`), and fall back to
    // the single-event resource (reading `ticket_types`) for box offices set
    // up without series.
    const seriesId = eventId.startsWith("es_") ? eventId : `es_${eventId}`;
    let res = await fetch(`https://api.tickettailor.com/v1/event_series/${seriesId}`, {
      headers,
      next: { revalidate: 300 },
    });
    let ticketTypesKey = "default_ticket_types";

    if (!res.ok) {
      const eventResId = eventId.startsWith("ev_") ? eventId : `ev_${eventId}`;
      res = await fetch(`https://api.tickettailor.com/v1/events/${eventResId}`, {
        headers,
        next: { revalidate: 300 },
      });
      ticketTypesKey = "ticket_types";
    }

    if (!res.ok) {
      throw new Error(`Ticket Tailor API responded ${res.status}`);
    }

    const body = await res.json();
    const rawTickets = Array.isArray(body?.[ticketTypesKey]) ? body[ticketTypesKey] : [];
    // Hidden, code-locked or scheduled-hidden in Ticket Tailor means hidden here too.
    const now = Date.now() / 1000;
    const unix = (value: unknown) => {
      const n = (value as { unix?: unknown } | null)?.unix;
      return typeof n === "number" ? n : null;
    };
    const visible = (rawTickets as Record<string, unknown>[]).filter((raw) => {
      const attrs = (raw?.attributes as Record<string, unknown>) ?? raw ?? {};
      const status = String(attrs.status ?? "").toLowerCase();
      if (status === "hidden" || status === "locked" || status.includes("admin")) return false;
      if (attrs.access_code) return false;
      const hideUntil = unix(attrs.hide_until);
      const hideAfter = unix(attrs.hide_after);
      if (hideUntil !== null && now < hideUntil) return false;
      if (hideAfter !== null && now >= hideAfter) return false;
      return true;
    });
    return { tickets: visible.map(parseTicketType), source: "live" };
  } catch {
    return { tickets: [], source: "error" };
  }
}

function originOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

// Mirrors widget.js's own URL assembly: it splits the fragment off first,
// appends its query params, then re-attaches the fragment - so pre-fill
// values (which live in the fragment as `p[field]=value`) survive. The
// bracketed key names are sent literally; only the values are encoded.
function buildEmbedUrl(
  baseUrl: string,
  prefill?: CheckoutPrefill,
  widgetParams = "widget=true&minimal=true&show_logo=false&bg_fill=false"
): string {
  const hashAt = baseUrl.indexOf("#");
  const base = hashAt === -1 ? baseUrl : baseUrl.slice(0, hashAt);
  const existingFragment = hashAt === -1 ? "" : baseUrl.slice(hashAt + 1);

  const fields: string[] = [];
  const add = (key: string, value: string | null | undefined) => {
    if (value && value.trim()) {
      fields.push(`p[${key}]=${encodeURIComponent(value.trim())}`);
    }
  };
  add("email", prefill?.email);
  add("first_name", prefill?.firstName);
  add("last_name", prefill?.lastName);

  // Pre-filling the buyer's email with their CUSEC account email is what
  // makes the purchase auto-link: the webhook and the reconciliation lookup
  // both match an order to an account by that address.
  const query = [widgetParams, fields.length ? "preset_data=1" : ""]
    .filter(Boolean)
    .join("&");
  let url = base + (query ? (base.includes("?") ? "&" : "?") + query : "");

  const fragment = [existingFragment, ...fields].filter(Boolean).join("&");
  if (fragment) url += `#${fragment}`;
  return url;
}

// The public `/events/{slug}/{id}` page is NOT the widget: its body carries
// `event_listing`, so Ticket Tailor's scripts treat it as an event page, never
// announce themselves to the parent, and expect the parent to walk them to
// checkout. The frame we actually want is the one behind its buy button -
// `/checkout/view-event/id/{id}/chk/{hash}/`, whose body carries `widget` and
// which runs select-tickets through to payment in place.
//
// The API hands that out as `checkout_url` on the event, already pointed at
// the custom domain, so there is nothing to derive or scrape. It is cached for
// an hour; TICKET_TAILOR_WIDGET_URL short-circuits it entirely.
async function fetchCheckoutUrl(eventId: string): Promise<string | null> {
  const apiKey = process.env.TICKET_TAILOR_API_KEY;
  if (!apiKey) return null;

  try {
    const auth = Buffer.from(`${apiKey}:`).toString("base64");
    const res = await fetch("https://api.tickettailor.com/v1/events?limit=100", {
      headers: { Authorization: `Basic ${auth}` },
      next: { revalidate: 3600 },
    });
    if (!res.ok) return null;

    const body = await res.json();
    const events = (Array.isArray(body?.data) ? body.data : []) as Record<
      string,
      unknown
    >[];

    // TICKET_TAILOR_EVENT_ID is the public series id, which is what the event
    // carries as `event_series_id` (prefixed `es_`).
    const match = events.find(event =>
      String(event.event_series_id ?? "").endsWith(eventId)
    );

    const url = match?.checkout_url;
    return typeof url === "string" && url ? url : null;
  } catch {
    return null;
  }
}

export async function getTicketWidgetConfig(
  prefill?: CheckoutPrefill
): Promise<TicketWidgetConfig> {
  // `||` (not `??`) so an empty-string env var (unset-but-present, as
  // TICKET_TAILOR_CUSTOM_DOMAIN commonly is until a custom domain is
  // connected) falls back to null instead of being passed to the widget as
  // an empty string, which the widget script fails to resolve as a host.
  const boxOfficeName = process.env.TICKET_TAILOR_BOX_OFFICE_NAME || null;
  const eventId = process.env.TICKET_TAILOR_EVENT_ID || null;
  const customDomain = process.env.TICKET_TAILOR_CUSTOM_DOMAIN || null;

  // Serving checkout from a custom domain that shares a registrable domain
  // with this site (tickets.cusec.net under cusec.net) is what
  // makes the embedded checkout's cookies FIRST-party. Without it the
  // browser blocks them and Ticket Tailor deliberately bounces checkout to a
  // new tab ("Checkout has opened in a new tab or window") - so in-page
  // checkout genuinely cannot work until this is configured, and never works
  // on localhost. See the custom-domain note in docs/ticket-tailor.
  //
  // The event_series API reports its `url` as the buytickets.at short-domain,
  // but that 301s to this canonical path - use the canonical form directly so
  // the iframe doesn't eat a redirect hop on every open.
  const host = customDomain
    ? customDomain.replace(/^https?:\/\//, "").replace(/\/+$/, "")
    : "www.tickettailor.com";

  // The `/events/{slug}/{id}` path is inferred, not documented. Ticket
  // Tailor's dashboard hands out the real widget URL (Promote -> Widget
  // embed code) in a `/checkout/new-session/id/...` form, and pre-fill only
  // works on that event-specific form. Setting TICKET_TAILOR_WIDGET_URL to
  // it verbatim overrides the guess without touching code.
  const widgetUrl = process.env.TICKET_TAILOR_WIDGET_URL || null;
  const eventUrl =
    widgetUrl ??
    (boxOfficeName && eventId
      ? `https://${host}/events/${boxOfficeName}/${eventId}`
      : null);

  // Falls back to the event page if the lookup fails: worse (the delegate has
  // one more click to reach checkout) but never broken.
  const checkoutUrl = widgetUrl ?? (eventId ? await fetchCheckoutUrl(eventId) : null);
  const embedBase = checkoutUrl ?? eventUrl;

  const checkoutEmbedUrl = embedBase
    ? buildEmbedUrl(
        embedBase,
        prefill,
        // modal_widget is what keeps checkout in widget mode instead of
        // reaching for a parent document it cannot touch.
        checkoutUrl
          ? "modal_widget=true&widget=true&minimal=true&show_logo=false&bg_fill=false"
          : undefined
      )
    : null;

  return {
    boxOfficeName,
    eventId,
    customDomain,
    eventUrl: checkoutUrl ?? eventUrl,
    checkoutEmbedUrl,
    checkoutPageUrl: embedBase ? buildEmbedUrl(embedBase, prefill, "") : null,
    checkoutOrigin: originOf(checkoutEmbedUrl),
    inlineCapable: Boolean(customDomain),
  };
}

// ---- Webhook (order.created -> RegisteredUser) ----

export interface TicketTailorWebhookEnvelope {
  id: string;
  created_at: string;
  event: string;
  resource_url: string;
  payload: Record<string, unknown>;
}

export interface TicketPurchaser {
  email: string;
  name: string;
}

const WEBHOOK_TOLERANCE_SECONDS = 5 * 60;

// Ticket Tailor signs webhooks as `key=<timestamp>,key=<hex signature>` where
// signature = HMAC-SHA256(timestamp + rawBody, sharedSecret). Parsed
// positionally (not by key name) to match Ticket Tailor's own reference
// implementation, since their docs don't confirm the literal key names.
export function verifyTicketTailorWebhook(
  rawBody: string,
  signatureHeader: string | null,
  secret: string
): boolean {
  if (!signatureHeader) return false;

  const parts = signatureHeader.split(",");
  if (parts.length < 2) return false;

  const timestamp = parts[0].split("=")[1];
  const signature = parts[1].split("=")[1];
  if (!timestamp || !signature) return false;

  const ageSeconds = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(ageSeconds) || ageSeconds > WEBHOOK_TOLERANCE_SECONDS) {
    return false;
  }

  const expected = crypto
    .createHmac("sha256", secret)
    .update(timestamp + rawBody)
    .digest("hex");

  let expectedBuf: Buffer;
  let providedBuf: Buffer;
  try {
    expectedBuf = Buffer.from(expected, "hex");
    providedBuf = Buffer.from(signature, "hex");
  } catch {
    return false;
  }
  if (expectedBuf.length !== providedBuf.length) return false;

  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

// Confirmed against a real Order via GET /v1/orders: buyer fields live under
// `buyer_details` (email, first_name, last_name, name). The other lookup
// paths are kept as defensive fallbacks in case of API/version variance.
export function extractPurchaser(payload: Record<string, unknown>): TicketPurchaser | null {
  const buyer = (payload.buyer_details ??
    payload.buyer ??
    payload.customer ??
    payload.contact ??
    {}) as Record<string, unknown>;

  const rawEmail = payload.email ?? payload.buyer_email ?? buyer.email;
  if (typeof rawEmail !== "string" || !rawEmail.includes("@")) return null;
  const email = rawEmail.trim().toLowerCase();

  const firstName = typeof buyer.first_name === "string" ? buyer.first_name : "";
  const lastName = typeof buyer.last_name === "string" ? buyer.last_name : "";
  const joinedName = [firstName, lastName].filter(Boolean).join(" ");

  const rawName = payload.buyer_name ?? buyer.name ?? (joinedName || undefined);
  const name = typeof rawName === "string" && rawName.trim() ? rawName.trim() : email;

  return { email, name };
}

export interface PurchasedTicket {
  ticketTypeId: string | null;
  name: string | null;
  /** The order (or_...) itself - what joins an account to its issued tickets. */
  orderId: string | null;
  /**
   * The attendee's own issued ticket (it_...), when known. Set only when the
   * link came through the attendee's ticket (findIssuedAdmissionByEmail) rather
   * than the buyer's order - i.e. a delegate on a group order.
   */
  ticketId?: string | null;
}

// Confirmed against a real Order via GET /v1/orders: `line_items[].item_id`
// is the purchased item's id and `.description` its display name.
//
// Line items aren't only ticket types - an order that includes a bundle
// lists the bundle (`bu_...`) alongside the ticket (`tt_...`), and the
// bundle can come first. So prefer the first `tt_`-prefixed item and only
// fall back to the first line item if there isn't one. Multi-ticket orders
// aren't disambiguated further; this is just for showing "which ticket you
// have" on the confirmation screen.
export function extractPurchasedTicket(payload: Record<string, unknown>): PurchasedTicket {
  const lineItems = (
    Array.isArray(payload.line_items) ? payload.line_items : []
  ) as Record<string, unknown>[];

  const ticketItem =
    lineItems.find(
      li => typeof li.item_id === "string" && li.item_id.startsWith("tt_") && !isUpgradeTicket(li.item_id, li.description)
    );

  const orderId =
    typeof payload.id === "string" && payload.id.startsWith("or_") ? payload.id : null;

  // A one-person order also says which issued ticket is theirs. A group order
  // stays ambiguous (null) - each delegate is matched to their own ticket by
  // findIssuedAdmissionByEmail instead.
  const issued = (Array.isArray(payload.issued_tickets) ? payload.issued_tickets : []) as Record<string, unknown>[];
  const admissions = issued.filter(
    (t) => typeof t.id === "string" && t.status === "valid" && !t.add_on_id && !isUpgradeTicket(t.ticket_type_id, t.description),
  );
  const ticketId = admissions.length === 1 ? (admissions[0].id as string) : null;

  if (!ticketItem) return { ticketTypeId: null, name: null, orderId, ticketId };

  return {
    ticketTypeId: typeof ticketItem.item_id === "string" ? ticketItem.item_id : null,
    name: typeof ticketItem.description === "string" ? ticketItem.description : null,
    orderId,
    ticketId,
  };
}

export interface IssuedAdmission {
  /** it_... - the per-attendee "ticket id" the MTL report uses. */
  id: string;
  orderId: string | null;
  ticketTypeId: string | null;
  description: string | null;
  /** The code printed on the ticket (7 characters), what a buyer hands out. */
  barcode: string | null;
}

// One issued ticket, if it is a real admission for `series`: valid (not
// voided) and not an add-on - the VIP add-on is issued as its own ticket with
// an add_on_id, and is not a separate attendee.
function toAdmission(t: Record<string, unknown>, series: string): IssuedAdmission | null {
  if (typeof t.id !== "string") return null;
  if (t.status !== "valid" || t.add_on_id || isUpgradeTicket(t.ticket_type_id, t.description)) return null;
  if (String(t.event_series_id ?? "") !== series) return null;
  return {
    id: t.id,
    orderId: typeof t.order_id === "string" ? t.order_id : null,
    ticketTypeId: typeof t.ticket_type_id === "string" ? t.ticket_type_id : null,
    description: typeof t.description === "string" ? t.description : null,
    barcode: typeof t.barcode === "string" ? t.barcode : null,
  };
}

// Every valid admission issued for the configured event, for the MTL
// Business Events participant report. One per attendee: a group order issues
// one ticket per person. Voided tickets and add-on items (the VIP add-on is
// issued as its own ticket with an add_on_id) are not attendees and are left
// out. Buyer PII is masked on this key, so only ids come back - which is all
// the report needs. Paginates with starting_after; returns null if the API
// is unconfigured or a page fails, so callers can tell "none" from "unknown".
export async function listIssuedAdmissions(): Promise<IssuedAdmission[] | null> {
  const apiKey = process.env.TICKET_TAILOR_API_KEY;
  const eventId = process.env.TICKET_TAILOR_EVENT_ID;
  if (!apiKey || !eventId) return null;

  const auth = Buffer.from(`${apiKey}:`).toString("base64");
  const series = `es_${eventId}`;
  const admissions: IssuedAdmission[] = [];
  let after: string | null = null;

  // 100 per page; 50 pages is far beyond the 350-attendee cap and only
  // guards against an endless loop.
  for (let page = 0; page < 50; page++) {
    const params = new URLSearchParams({ event_series_id: series, limit: "100" });
    if (after) params.set("starting_after", after);
    let body: { data?: unknown; links?: { next?: unknown } };
    try {
      const res = await fetch(`https://api.tickettailor.com/v1/issued_tickets?${params}`, {
        headers: { Authorization: `Basic ${auth}` },
        cache: "no-store",
      });
      if (!res.ok) return null;
      body = await res.json();
    } catch {
      return null;
    }

    const rows = (Array.isArray(body?.data) ? body.data : []) as Record<string, unknown>[];
    for (const t of rows) {
      const admission = toAdmission(t, series);
      if (admission) admissions.push(admission);
    }

    const last = rows.at(-1);
    if (!body?.links?.next || !last || typeof last.id !== "string") break;
    after = last.id;
  }

  return admissions;
}

// Bounded, complete snapshot for delegate email. The original lookup helpers
// retain their behavior for ticket linking and attendee flows.
async function readEmailTicketPages(resource: "issued_tickets" | "orders", authorization: string, series: string) {
  const rows: Record<string, unknown>[] = [];
  let cursor = "";
  const signal = AbortSignal.timeout(10_000);
  for (let page = 0; page < 20; page++) {
    const params = new URLSearchParams({ event_series_id: series, limit: "100" });
    if (cursor) params.set("starting_after", cursor);
    const response = await fetch(`https://api.tickettailor.com/v1/${resource}?${params}`, {
      headers: { Authorization: authorization }, cache: "no-store", signal,
    });
    if (!response.ok) return null;
    const body = await response.json();
    if (!Array.isArray(body?.data) || !body.links || !("next" in body.links)
        || body.data.some((row: unknown) => !row || typeof row !== "object")) return null;
    rows.push(...body.data);
    if (body.links.next === null || body.links.next === "") return rows;
    const next = body.data.at(-1)?.id;
    if (typeof body.links.next !== "string" || typeof next !== "string" || next === cursor) return null;
    cursor = next;
  }
  return null;
}

export async function readDelegateEmailTicketSnapshot() {
  const key = process.env.DELEGATE_EMAIL_TICKET_KEY || process.env.TICKET_TAILOR_API_KEY;
  const event = process.env.TICKET_TAILOR_EVENT_ID;
  if (!key || !event) return null;
  const series = `es_${event}`;
  const authorization = `Basic ${Buffer.from(`${key}:`).toString("base64")}`;
  const [issued, orders] = await Promise.all([
    readEmailTicketPages("issued_tickets", authorization, series),
    readEmailTicketPages("orders", authorization, series).catch(() => null),
  ]);
  if (!issued) return null;
  const admissions = issued.flatMap(row => {
    const admission = toAdmission(row, series);
    if (!admission) return [];
    return [{ ...admission, email: typeof row.email === "string" ? row.email : null }];
  });
  const buyerByOrder = new Map<string, string>();
  for (const order of orders ?? []) {
    const summary = order.event_summary as { event_series_id?: string } | undefined;
    if (summary?.event_series_id !== series || order.status !== "completed" || typeof order.id !== "string") continue;
    const purchaser = extractPurchaser(order);
    if (purchaser) buyerByOrder.set(order.id, purchaser.email);
  }
  return { admissions, buyerByOrder };
}

// Looks up whether an email has a completed order, straight from the Ticket
// Tailor API. This is the reconciliation path that makes purchases detectable
// WITHOUT a registered webhook (and without the custom domain needed for
// in-page checkout) - see docs/ticket-tailor/REQUIRED.md.
//
// Note the API masks buyer PII on this key, so we can't verify the email by
// reading it back; we rely on the server-side `email=` filter instead. That
// filter is silently DROPPED for malformed addresses (returning unrelated
// orders), so the address is validated first - without that guard a bad
// address would look like "this person has a ticket".
export async function findCompletedOrderByEmail(
  email: string
): Promise<PurchasedTicket | null> {
  const apiKey = process.env.TICKET_TAILOR_API_KEY;
  if (!apiKey) return null;

  const normalized = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(normalized)) return null;

  try {
    const auth = Buffer.from(`${apiKey}:`).toString("base64");
    const res = await fetch(
      `https://api.tickettailor.com/v1/orders?email=${encodeURIComponent(normalized)}&limit=50`,
      { headers: { Authorization: `Basic ${auth}` }, cache: "no-store" }
    );
    if (!res.ok) return null;

    const body = await res.json();
    const orders = (Array.isArray(body?.data) ? body.data : []) as Record<string, unknown>[];

    // Restrict to completed orders for the configured event, so a stale
    // order against some other event in the same box office can't be
    // mistaken for a ticket to this one.
    const eventId = process.env.TICKET_TAILOR_EVENT_ID;
    const match = orders.find(order => {
      if (order.status !== "completed") return false;
      if (!extractPurchasedTicket(order).ticketTypeId) return false;
      if (!eventId) return true;
      const summary = (order.event_summary ?? {}) as Record<string, unknown>;
      const seriesId = String(summary.event_series_id ?? "");
      const evId = String(summary.event_id ?? "");
      return seriesId.endsWith(eventId) || evId.endsWith(eventId);
    });

    return match ? extractPurchasedTicket(match) : null;
  } catch {
    return null;
  }
}

// A delegate's own ticket, found by the attendee email on the issued ticket
// rather than the buyer email on the order. This is what lets someone whose
// ticket was bought in a group order (a head delegate buying for the
// delegation, or the panelist batch) be recognised as a ticket holder.
//
// Two guards, both load-bearing. Like the orders endpoint, Ticket Tailor
// silently DROPS the email filter for a malformed address and returns every
// ticket on the event (verified: 39 rows) - so the address is validated
// first. And since the attendee email is masked on this key and can't be
// read back, the answer is only trusted when it is exactly one admission:
// one ticket per person, so anything else is treated as no match.
export async function findIssuedAdmissionByEmail(email: string): Promise<PurchasedTicket | null> {
  const apiKey = process.env.TICKET_TAILOR_API_KEY;
  const eventId = process.env.TICKET_TAILOR_EVENT_ID;
  if (!apiKey || !eventId) return null;

  const normalized = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(normalized)) return null;

  const series = `es_${eventId}`;
  try {
    const auth = Buffer.from(`${apiKey}:`).toString("base64");
    const params = new URLSearchParams({ event_series_id: series, email: normalized, limit: "100" });
    const res = await fetch(`https://api.tickettailor.com/v1/issued_tickets?${params}`, {
      headers: { Authorization: `Basic ${auth}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const body = await res.json();
    const rows = (Array.isArray(body?.data) ? body.data : []) as Record<string, unknown>[];
    const admissions = rows.map((t) => toAdmission(t, series)).filter((a) => a !== null);
    if (admissions.length !== 1) return null;
    const [ticket] = admissions;
    return {
      ticketTypeId: ticket.ticketTypeId,
      name: ticket.description,
      orderId: ticket.orderId,
      ticketId: ticket.id,
    };
  } catch {
    return null;
  }
}

// Whether an email holds a ticket to this event, by either route: it bought
// a completed order (the original path), or it is the attendee on an issued
// ticket in someone else's order. The order is checked first, so every
// account that linked before keeps exactly the same match.
export async function findTicketByEmail(email: string): Promise<PurchasedTicket | null> {
  return (await findCompletedOrderByEmail(email)) ?? (await findIssuedAdmissionByEmail(email));
}
