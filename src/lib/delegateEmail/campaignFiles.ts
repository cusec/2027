export interface Recipient {
  email: string;
  firstName: string;
}

export function recipientCsv(recipients: Recipient[], spreadsheet: boolean) {
  const quote = (value: string) => {
    const safe = spreadsheet && /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(value) ? `'${value}` : value;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  return ["Email,FirstName", ...recipients.map(row => [row.email, row.firstName].map(quote).join(","))].join("\r\n") + "\r\n";
}

export function gmailExportAvailable() {
  return process.env.DELEGATE_EMAIL_GMAIL_EXPORT_ENABLED === "true";
}
