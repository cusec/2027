import { createHmac, timingSafeEqual } from "node:crypto";
import { ATTENDEE_TYPE_OPTIONS, TECH_AREA_OPTIONS } from "@/lib/ticketWizardOptions";
import { INSTITUTIONS } from "@/lib/institutions";
import { audienceSources, normalizeEmail, normalizeSingleEmail, type Draft, type Filters } from "./contracts";

export function parseDraft(value: unknown): Draft | null {
  if (!value || typeof value !== "object") return null;
  const input = value as Partial<Draft>;
  const subject = typeof input.subject === "string" ? input.subject.trim() : "";
  if (input.replyTo !== undefined && typeof input.replyTo !== "string") return null;
  const replyTo = normalizeSingleEmail(input.replyTo);
  if (input.replyTo?.trim() && !replyTo) return null;
  const html = typeof input.html === "string" ? input.html.trim() : "";
  const plain = typeof input.plain === "string" ? input.plain.trim() : "";
  if (!subject || subject.length > 200 || /[\r\n]/.test(subject) || !html || html.length > 100_000 || !plain || plain.length > 40_000) return null;
  if (input.purpose !== "promotion" && input.purpose !== "logistics") return null;
  const filters = input.filters;
  if (!filters || !["all", "confirmed", "prospective"].includes(filters.ticket)) return null;
  if (filters.source !== undefined && !audienceSources.includes(filters.source)) return null;
  if (!validOptions(filters.schools, INSTITUTIONS.map(school => school.value))
      || !validOptions(filters.attendeeTypes, ATTENDEE_TYPE_OPTIONS.map(option => option.value))
      || !validOptions(filters.interests, TECH_AREA_OPTIONS.map(option => option.value))) return null;
  if (typeof filters.province !== "string" || !/^(?:[A-Z]{2})?$/.test(filters.province)) return null;
  if ([filters.headDelegate, filters.resume, filters.resumeRoast].some(value => typeof value !== "boolean")) return null;
  const normalized: Filters = {
    ...(input.purpose === "promotion" && filters.source && { source: filters.source }),
    ticket: input.purpose === "logistics" ? "confirmed" : filters.ticket,
    schools: [...new Set(filters.schools)].sort(),
    province: filters.province,
    headDelegate: filters.headDelegate,
    resume: filters.resume,
    resumeRoast: filters.resumeRoast,
    attendeeTypes: [...new Set(filters.attendeeTypes)].sort(),
    interests: [...new Set(filters.interests)].sort(),
  };
  return { subject, ...(replyTo && { replyTo }), html, plain, purpose: input.purpose, filters: normalized };
}

function validOptions(value: unknown, allowed: string[]): value is string[] {
  return Array.isArray(value) && value.length <= allowed.length && value.every(item => allowed.includes(item));
}

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]!);
}

export function safeEqual(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

// The opaque token contains only a signed destination digest. The recipient's
// email address is looked up from the campaign snapshot using its row index.
export function unsubscribeSignature(reference: string, email: string) {
  const secret = process.env.DELEGATE_EMAIL_UNSUBSCRIBE_SECRET;
  if (!secret || secret.length < 32) throw new Error("Missing unsubscribe configuration");
  return createHmac("sha256", secret).update(`${reference}\n${email}`).digest("base64url");
}

export function senderConfiguration(key = process.env.RESEND_API_KEY) {
  const from = process.env.DELEGATE_EMAIL_FROM ?? "";
  const replyTo = normalizeEmail(process.env.DELEGATE_EMAIL_REPLY_TO ?? "chair@cusec.net");
  const address = normalizeEmail(from.match(/<([^<>]+)>$/)?.[1] ?? from);
  const originValue = process.env.DELEGATE_EMAIL_ORIGIN ?? "";
  const contact = process.env.DELEGATE_EMAIL_CONTACT?.trim() ?? "";
  if (!address || !replyTo || /[\r\n]/.test(from) || !contact || !key) return null;
  try {
    const origin = new URL(originValue);
    if (origin.protocol !== "https:" || origin.username || origin.password) return null;
    if ((process.env.DELEGATE_EMAIL_UNSUBSCRIBE_SECRET ?? "").length < 32) return null;
    return { from, replyTo, origin: origin.origin, contact, key };
  } catch {
    return null;
  }
}

async function inlineAttachments(html: string, origin: string) {
  const ids = [...new Set(Array.from(html.matchAll(/\bcid:([\w.-]{1,100})/gi), match => match[1]))];
  if (!ids.length) return undefined;
  const assets: Record<string, string> = JSON.parse(process.env.DELEGATE_EMAIL_INLINE_ASSETS ?? "{}");
  const result: { content: string; content_id: string; filename: string }[] = [];
  let remaining = 4 * 1024 * 1024;
  const signal = AbortSignal.timeout(5000);
  for (const id of ids) {
    const path = Object.hasOwn(assets, id) ? assets[id] : "";
    if (typeof path !== "string" || !/^\/assets\/(?:[\w.-]+\/)*[\w.-]+\.(?:png|jpe?g|gif|webp)$/i.test(path)
        || path.split("/").includes("..")) throw new Error("Inline asset is missing");
    const response = await fetch(new URL(path, origin), { redirect: "error", signal });
    if (!response.ok || !response.body || !response.headers.get("content-type")?.startsWith("image/")) {
      throw new Error("Inline asset is unavailable");
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        remaining -= value.length;
        if (remaining < 0) {
          await reader.cancel();
          throw new Error("Inline assets exceed the message size limit");
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    result.push({ content: Buffer.concat(chunks).toString("base64"), content_id: id, filename: path.split("/").at(-1)! });
  }
  return result;
}

type ProviderLimit = "rate_limit_exceeded" | "daily_quota_exceeded" | "monthly_quota_exceeded";

export class ProviderError extends Error {
  constructor(readonly status: number, readonly retryAfterMs = 0, readonly limit?: ProviderLimit) {
    super(`Email provider returned ${status}`);
  }
}

export async function sendEmail(input: {
  draft: Draft; email: string; firstName: string; idempotencyKey: string;
  unsubscribeReference?: string; test?: boolean;
}) {
  const mode = input.test ? testDeliveryMode() : deliveryAvailable() ? "email" : "disabled";
  if (mode === "simulated") return `fake-${input.idempotencyKey}`;
  const config = senderConfiguration();
  if (!config || mode === "disabled") throw new Error("Email delivery is disabled");
  const name = input.firstName.trim();
  const greeting = name ? `Hi ${name},` : "Hey there!";
  const replace = (template: string, encode: (value: string) => string) => template
    .replaceAll("{{greeting}}", () => encode(greeting))
    .replaceAll("{{firstName}}", () => encode(name));
  let html = replace(input.draft.html, escapeHtml);
  let text = replace(input.draft.plain, value => value);
  const headers: Record<string, string> = {};
  if (input.draft.purpose === "promotion") {
    const reference = input.unsubscribeReference;
    const path = reference ? `?ref=${reference}&sig=${unsubscribeSignature(reference, input.email)}` : "?test=1";
    const url = `${config.origin}/api/delegate-email/unsubscribe${path}`;
    headers["List-Unsubscribe"] = `<${url}>`;
    headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
    const footer = `<p>${escapeHtml(config.contact)} · <a href="${escapeHtml(url)}">Unsubscribe / Se désabonner</a></p>`;
    html = /<\/body\s*>/i.test(html) ? html.replace(/<\/body\s*>/i, match => footer + match) : html + footer;
    text += `\n\n${config.contact}\nUnsubscribe / Se désabonner: ${url}`;
  }
  const attachments = await inlineAttachments(html, config.origin);
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${config.key}`, "Content-Type": "application/json", "Idempotency-Key": input.idempotencyKey },
    body: JSON.stringify({
      from: config.from, reply_to: input.draft.replyTo || config.replyTo, to: [input.email], headers,
      subject: input.test ? `[TEST] ${input.draft.subject}` : input.draft.subject,
      html, text, attachments,
      tags: [{ name: input.test ? "delegate_test" : "delegate_delivery", value: input.idempotencyKey }],
    }),
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) {
    const header = response.headers.get("retry-after") ?? "";
    const retryAfter = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
    const reset = response.headers.get("ratelimit-reset") ?? "";
    const rateReset = response.status === 429 && /^\d+$/.test(reset) ? Number(reset) * 1000 : 0;
    const delay = Math.max(0, Number.isFinite(retryAfter) ? retryAfter : 0, Number.isFinite(rateReset) ? rateReset : 0);
    const failure = response.status === 429 ? await response.json().catch(() => null) : null;
    const name: unknown = failure?.name;
    const limit = name === "rate_limit_exceeded" || name === "daily_quota_exceeded" || name === "monthly_quota_exceeded"
      ? name
      : undefined;
    throw new ProviderError(response.status, delay, limit);
  }
  const { id } = await response.json();
  if (typeof id !== "string" || !id) throw new Error("Unknown provider response");
  return id;
}

export function fakeEnabled() {
  return process.env.NODE_ENV !== "production" && process.env.DELEGATE_EMAIL_FAKE === "true";
}

export function testDeliveryMode() {
  if (fakeEnabled()) return "simulated";
  return process.env.DELEGATE_EMAIL_TEST_ENABLED === "true" && senderConfiguration() ? "email" : "disabled";
}

export function deliveryAvailable() {
  return !fakeEnabled() && process.env.DELEGATE_EMAIL_ENABLED === "true" && Boolean(senderConfiguration());
}
