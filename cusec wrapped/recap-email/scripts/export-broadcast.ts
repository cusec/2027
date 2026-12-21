import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import mongoose from "mongoose";
import { broadcastTemplate, contactCsv, localPreview, subject } from "../src/emails/broadcast";
import { buildBroadcastAudience, type AudienceData } from "../src/lib/broadcast-audience";
import { loadWrappedData } from "../../../src/lib/delegateEmail/wrappedData";
import { fixture } from "./broadcast-fixture";

const exportRoot = resolve(".preview-logs");

async function productionAudience(): Promise<AudienceData> {
  if (!process.env.MONGODB_URI) throw new Error("Load the production MongoDB connection before exporting.");
  const client = new mongoose.mongo.MongoClient(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 6500, appName: "cusec-wrapped-export",
  });
  try {
    await client.connect();
    return await loadWrappedData(client);
  } finally {
    await client.close();
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== "--production")) {
    throw new Error("Usage: npm run email:broadcast -- [--production]");
  }
  const production = args[0] === "--production";
  const senderContact = production ? process.env.DELEGATE_EMAIL_CONTACT?.trim() : "CUSEC · Staff preview";
  if (!senderContact) throw new Error("Set DELEGATE_EMAIL_CONTACT for the email footer.");
  const data = production ? await productionAudience() : fixture;
  const { contacts, details, summary } = buildBroadcastAudience(data);
  if (!contacts.length || contacts.length > 1000) throw new Error("Expected 1–1,000 unique eligible Broadcast contacts.");

  await mkdir(exportRoot, { recursive: true, mode: 0o700 });
  const output = await mkdtemp(join(exportRoot, production ? "broadcast-production-" : "broadcast-fixture-"));
  const template = broadcastTemplate(senderContact);
  const files = {
    "contacts.csv": contactCsv(contacts),
    "broadcast.html": template.html,
    "broadcast.txt": template.text,
    "subject.txt": subject + "\n",
    "stats.private.json": JSON.stringify(details, null, 2) + "\n",
    "summary.json": JSON.stringify({ generatedAt: new Date().toISOString(), production, ...summary }, null, 2) + "\n",
  };
  await Promise.all(Object.entries(files).map(([name, content]) => writeFile(join(output, name), content, { mode: 0o600 })));
  if (!production) {
    for (const [index, contact] of contacts.entries()) {
      await writeFile(join(output, `preview-${index + 1}.html`), localPreview(template.html, contact), { mode: 0o600 });
    }
  }
  console.log(JSON.stringify({ output, ...summary }, null, 2));
}

main().catch(error => {
  const details = error instanceof Error && ["Error", "SyntaxError"].includes(error.name) ? error.message : error?.name;
  console.error(details ?? "Broadcast export failed.");
  process.exitCode = 1;
});
