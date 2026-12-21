import { normalizeEmail, type Draft } from "./contracts";
import { escapeHtml, fakeEnabled, senderConfiguration } from "./message";
import { recipientCsv, type Recipient } from "./campaignFiles";

export { broadcastLimit } from "./contracts";

function configuration() {
  const key = process.env.DELEGATE_EMAIL_BROADCAST_API_KEY?.trim();
  if (fakeEnabled() || process.env.DELEGATE_EMAIL_BROADCAST_ENABLED !== "true"
      || !key || !process.env.DELEGATE_EMAIL_WEBHOOK_SECRET?.startsWith("whsec_")) return null;
  const sender = senderConfiguration(key);
  if (!sender || /@resend\.dev(?:>|$)/i.test(sender.from)) return null;
  return sender;
}

export function broadcastAvailable() {
  return Boolean(configuration());
}

export function broadcastDraftIsSupported(draft: Draft) {
  return draft.purpose === "promotion" && !/\bcid:/i.test(draft.html);
}

export class BroadcastError extends Error {
  constructor(readonly status: number) {
    super(`Resend Broadcast API returned ${status}`);
  }
}

async function request<T>(path: string, body?: Record<string, unknown> | FormData): Promise<T> {
  const sender = configuration();
  if (!sender) throw new Error("Broadcast delivery is disabled");
  const headers: Record<string, string> = { Authorization: `Bearer ${sender.key}` };
  if (body && !(body instanceof FormData)) headers["Content-Type"] = "application/json";
  const response = await fetch(`https://api.resend.com${path}`, {
    method: body ? "POST" : "GET",
    headers,
    body: body instanceof FormData ? body : body && JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new BroadcastError(response.status);
  return response.json() as Promise<T>;
}

function objectId(result: { id: string }) {
  if (typeof result.id !== "string" || !result.id) throw new Error("Broadcast response omitted its object ID");
  return result.id;
}

export async function createSegment(campaignId: string) {
  return objectId(await request<{ id: string }>("/segments", { name: `CUSEC ${campaignId}` }));
}

export async function importRecipients(segmentId: string, recipients: Recipient[]) {
  const body = new FormData();
  body.set("file", new Blob([recipientCsv(recipients, false)], { type: "text/csv" }), "delegates.csv");
  body.set("column_map", JSON.stringify({ email: "Email", first_name: "FirstName" }));
  body.set("segments", JSON.stringify([{ id: segmentId }]));
  // Map only contact details. Leave the provider's existing unsubscribe flag intact.
  body.set("on_conflict", "upsert");
  return objectId(await request<{ id: string }>("/contacts/imports", body));
}

export function getImport(importId: string) {
  return request<{ status: string; counts?: { failed: number } }>(`/contacts/imports/${encodeURIComponent(importId)}`);
}

export async function segmentContacts(segmentId: string) {
  const path = `/segments/${encodeURIComponent(segmentId)}/contacts`;
  const result = await request<{ data: { email: string; unsubscribed: boolean }[]; has_more: boolean }>(path);
  if (!Array.isArray(result.data) || result.has_more !== false
      || result.data.some(row => !normalizeEmail(row.email) || typeof row.unsubscribed !== "boolean")) {
    throw new Error("Incomplete broadcast segment");
  }
  return result.data;
}

export function broadcastBodies(draft: Draft, contact: string) {
  const personalize = (body: string) => body
    .replaceAll("{{greeting}}", "Hi {{{contact.first_name|there}}},")
    .replaceAll("{{firstName}}", "{{{contact.first_name|there}}}");
  const html = personalize(draft.html);
  const unsubscribe = "{{{RESEND_UNSUBSCRIBE_URL}}}";
  const footer = `<p>${escapeHtml(contact)} · <a href="${unsubscribe}">Unsubscribe / Se désabonner</a></p>`;
  return {
    html: html.match(/<\/body\s*>/i) ? html.replace(/<\/body\s*>/i, match => footer + match) : html + footer,
    text: `${personalize(draft.plain)}\n\n${contact}\nUnsubscribe / Se désabonner: ${unsubscribe}`,
  };
}

export async function createBroadcast(campaignId: string, draft: Draft, segmentId: string) {
  const sender = configuration();
  if (!sender || !broadcastDraftIsSupported(draft)) throw new Error("Broadcast draft or settings are invalid");
  return objectId(await request<{ id: string }>("/broadcasts", {
    name: `CUSEC ${campaignId}`,
    from: sender.from,
    subject: draft.subject,
    segment_id: segmentId,
    ...broadcastBodies(draft, sender.contact),
    send: false,
  }));
}

export async function sendBroadcast(id: string) {
  return objectId(await request<{ id: string }>(`/broadcasts/${encodeURIComponent(id)}/send`, {}));
}

export function getBroadcast(id: string) {
  return request<{ status: string }>(`/broadcasts/${encodeURIComponent(id)}`);
}
