import { readFile } from "node:fs/promises";
import { prepareBatch } from "../src/emails/batch/prepare";
import type { Recap } from "../src/types/recap";
import { bearPng } from "./email-bear";

interface Signup {
  email: string;
  name: string;
  recap: Recap;
  promotionalConsent: boolean;
}

async function main() {
  const [filename, ...extra] = process.argv.slice(2);
  if (!filename || extra.length) {
    throw new Error("Usage: npm run email:validate -- <private-export.json>");
  }
  const input = JSON.parse(await readFile(filename, "utf8")) as { signups?: Signup[] } | null;
  if (!Array.isArray(input?.signups) || !input.signups.length) {
    throw new Error("Expected a nonempty signups array.");
  }
  if (input.signups.some(row => !row || typeof row.promotionalConsent !== "boolean")) {
    throw new Error("Each signup needs an explicit promotionalConsent value.");
  }
  const recipients = input.signups.flatMap((row, index) => {
    if (!row.promotionalConsent) return [];
    const email = typeof row.email === "string" ? row.email.trim().toLowerCase() : "";
    if (!email || row.recap?.isDemo !== false) {
      throw new Error(`Signup row ${index + 1} needs a verified recap and valid email address.`);
    }
    return [{ email, name: row.name, recap: row.recap, characterImageUrl: "https://example.invalid/cusec-character.png" }];
  });
  if (!recipients.length) throw new Error("The export has no signups with promotional consent.");

  const batch = await prepareBatch(recipients);
  if (!batch.ready) throw new Error(JSON.stringify(batch.errors, null, 2));
  const imagePaths = new Set(recipients.map(row => row.recap.character.imagePath));
  await Promise.all([...imagePaths].map(path => bearPng(path)));
  const excluded = input.signups.length - recipients.length;
  console.log(`Validated ${batch.messages.length} personalized recap(s). Excluded ${excluded} signup(s) without promotional consent.`);
}

main().catch(error => {
  console.error(error instanceof SyntaxError ? "Invalid signup JSON." : error.message);
  process.exitCode = 1;
});
