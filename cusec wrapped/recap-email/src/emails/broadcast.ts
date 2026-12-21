import type { BroadcastContact } from "../lib/broadcast-audience";
import { nextConference } from "../lib/conference";
import { websiteTheme } from "./website-theme";

export const subject = "Your CUSEC Recapped! | The 2026 scavenger hunt";
export const fields = [
  "email", "first_name", "wrapped_membership", "wrapped_claims", "wrapped_scans", "wrapped_spent",
  "wrapped_balance", "wrapped_pace", "wrapped_collection", "wrapped_rewards",
  "wrapped_collectible_one", "wrapped_collectible_two", "wrapped_collectible_three",
] as const satisfies readonly (keyof BroadcastContact)[];

const unsubscribe = "{{{RESEND_UNSUBSCRIBE_URL}}}";
const site = "https://2027.cusec.net";
const merge = (key: Exclude<keyof BroadcastContact, "email">, fallback = "—") => `{{{contact.${key}|${fallback}}}}`;
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]!);

export function broadcastTemplate(senderContact: string) {
  const firstName = merge("first_name", "there");
  const membership = merge("wrapped_membership", "CUSEC");
  const claims = merge("wrapped_claims");
  const scans = merge("wrapped_scans");
  const spent = merge("wrapped_spent");
  const balance = merge("wrapped_balance");
  const pace = merge("wrapped_pace", "A 2026 comparison is unavailable for this address.");
  const collection = merge("wrapped_collection", "No 2026 collectible summary available.");
  const collectibles = [merge("wrapped_collectible_one"), merge("wrapped_collectible_two"), merge("wrapped_collectible_three")];
  const rewards = merge("wrapped_rewards", "No 2026 reward summary available.");
  const note = "Dashes mark stats we can’t verify or a missing 2026 record. Redeemed points are based on recorded redemptions.";
  const table = (html: string) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed"><tbody><tr>${html}</tr></tbody></table>`;
  const stat = (label: string, value: string, width: string, highlight = false) => `<td width="${width}" class="email-point${highlight ? " email-lime" : ""}" style="padding:16px 4px;text-align:center;background:${highlight ? "#c3e956" : "#f4fffc"};border:3px solid #dff6ee;border-radius:14px"><p class="email-point-label" style="margin:0 0 8px;font-size:12px">${label}</p><p class="points-value" style="margin:0;font-size:28px">${value}</p></td>`;
  const collectibleTiles = table(collectibles.map((value, index) =>
    `<td width="33.33%" class="email-collectible" align="center" valign="top" style="padding:14px 5px;border:3px solid #dff6ee;border-radius:14px;background:#f4fffc;overflow-wrap:anywhere"><span aria-hidden="true" style="display:block;margin-bottom:8px;color:#0e664d;font-size:22px">${["✦", "◈", "★"][index]}</span><span style="font-size:12px">${value}</span></td>`).join(""));
  const panel = (index: string, title: string, content: string) =>
    `<tr><td style="padding:7px 0"><table class="feature-panel" role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #b2fee7;border-radius:18px;background:#f4fffc"><tr><td style="padding:20px"><p class="email-muted" style="font-size:12px;letter-spacing:2px;margin:0 0 8px">${index}</p><h2 style="margin:0 0 16px;font-size:27px">${title}</h2>${content}</td></tr></table></td></tr>`;
  const html = `<!doctype html>
<html lang="en" class="website-recap"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${subject}</title>
<style>${websiteTheme(`${site}/assets/v2/background.jpg`, `${site}/assets/wrapped/geist-pixel-square.woff2`)}
@media only screen and (max-width:480px){.character-art,.character-copy{display:block;width:100%;box-sizing:border-box}.recap-container h1{font-size:28px!important}.recap-container h2{font-size:23px!important}}
</style></head>
<body class="email-body" style="margin:0;padding:16px;background:#d8f4ff;color:#1f3b2c;font-family:Nunito,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tbody><tr><td align="center" style="padding:12px">
<table class="recap-container" role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:680px;border-radius:22px;background:#effbf6"><tbody><tr><td style="padding:20px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tbody>
<tr><td align="center"><p class="email-banner" style="margin:0;padding:10px;border-radius:8px;background:#d8f4ff">${membership}</p><p class="recap-greeting" style="margin:18px 0 6px">Hi ${firstName},</p>
<h1 class="email-ink" style="margin:0 0 14px;font-size:36px">Your CUSEC Recapped!</h1><p class="email-muted" style="margin:0 0 18px">Your conference. Your discoveries. Your story.</p></td></tr>
<tr><td class="character-panel" style="padding:22px;background:#d8f4ff;border-radius:18px">${table(`<td class="character-art" width="145" valign="middle"><img class="character-image" src="${site}/assets/wrapped/cubear.png" width="120" alt="Cubear floating in a bubble" style="display:block;width:120px;max-width:100%;height:auto"></td><td class="character-copy" valign="middle"><p style="margin:0 0 8px;font-size:12px;letter-spacing:2px">YOUR HUNT COMPANION</p><h2 style="margin:0 0 10px;font-size:32px">Cubear</h2><p style="margin:0;line-height:1.55">Here’s a look back at the 2026 scavenger hunt. The next hunt takes place at CUSEC 2027 in January.</p></td>`)}</td></tr>
<tr><td style="padding:18px 0 8px"><h2 class="email-ink" style="margin:0 0 12px;font-size:27px">Your points</h2>${table(stat("Collected", "—", "33.33%") + stat("Redeemed", spent, "33.33%") + stat("Remaining", balance, "33.33%", true))}<p class="email-muted" style="font-size:12px">${note}</p></td></tr>
${panel("02 / EXPLORE", "How you explored", table(stat("Activities claimed", claims, "50%") + stat("Scan attempts recorded", scans, "50%")))}
${panel("03 / YOUR PACE", "How you compared", `<p style="margin:0;line-height:1.6">${pace}</p>`)}
${panel("04 / LITTLE TREASURES", "Your collectibles", `<p class="email-lime" style="display:inline-block;padding:6px 10px;margin:0 0 8px;border-radius:99px;background:#c3e956">${collection}</p>${collectibleTiles}<p style="margin:8px 0 0;line-height:1.6">${rewards}</p>`)}
<tr><td class="email-signup" style="padding:24px;border-radius:18px;background:#1f3b2c;color:#f4fffc"><p style="margin:0 0 10px;color:#c3e956;font-size:12px;letter-spacing:2px">05 / SEE YOU IN 2027</p><h2 style="margin:0 0 12px;font-size:26px">${nextConference.title}</h2><p>${nextConference.description}</p><p style="color:#b2fee7">${nextConference.details}</p><a class="email-signup-button" href="${nextConference.url}" style="display:inline-block;background:#c3e956;color:#1f3b2c;padding:12px 18px;border-radius:12px">${nextConference.label}</a></td></tr>
<tr><td align="center"><p style="margin:20px 0 8px;font-size:12px">See you on the next adventure.</p><p style="font-size:12px">${escapeHtml(senderContact)} · <a href="${unsubscribe}" style="color:#1f3b2c">Unsubscribe</a></p></td></tr>
</tbody></table></td></tr></tbody></table></td></tr></tbody></table></body></html>`;
  const text = [
    "Your CUSEC Recapped!", membership, `Hi ${firstName},`,
    "Your conference. Your discoveries. Your story.",
    `Your points\nCollected: —\nRedeemed: ${spent}\nRemaining: ${balance}\n${note}`,
    `How you explored\nActivities claimed: ${claims}\nScan attempts recorded: ${scans}`,
    `How you compared\n${pace}`, `Your collectibles\n${collection}\n${collectibles.join("\n")}\n${rewards}`,
    `${nextConference.details}\n${nextConference.url}`, `${senderContact}\nUnsubscribe: ${unsubscribe}`,
  ].join("\n\n");
  return { html, text };
}

export function contactCsv(contacts: BroadcastContact[]) {
  const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;
  return [fields.join(","), ...contacts.map(contact => fields.map(key => quote(contact[key])).join(","))].join("\r\n") + "\r\n";
}

export function localPreview(html: string, contact: BroadcastContact) {
  return html
    .replace(/\{\{\{contact\.(\w+)\|([^}]+)\}\}\}/g, (_, key: keyof BroadcastContact, fallback: string) =>
      escapeHtml(contact[key] || fallback))
    .replaceAll(unsubscribe, "#preview");
}
