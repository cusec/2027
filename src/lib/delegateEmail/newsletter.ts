import { newsletterImportLimit, newsletterImportMaxLength, normalizeEmail } from "./contracts";

export function parseNewsletterImport(value: unknown) {
  if (typeof value !== "string" || value.length > newsletterImportMaxLength) return null;
  const rows = value.trim().split(/\r\n|\n|\r/).map(row => row.trim()).filter(Boolean);
  if (/^(?:email|"email")$/i.test(rows[0] ?? "")) rows.shift();
  if (rows.length > newsletterImportLimit) return null;

  const emails = new Set<string>();
  let invalid = 0;
  let duplicates = 0;
  for (const row of rows) {
    const email = normalizeEmail(row.replace(/^"([^"]+)"$/, "$1"));
    if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(email)) {
      invalid++;
    } else if (emails.has(email)) {
      duplicates++;
    } else {
      emails.add(email);
    }
  }
  return { emails: [...emails], invalid, duplicates };
}
