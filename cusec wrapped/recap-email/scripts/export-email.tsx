// Export the current email design with the shared made-up Ali recap.
// Keep the HTML, text and artwork together so another developer can review it.
// This command does not read MongoDB, send an email or approve a real campaign.

import { mkdir, readFile, writeFile, copyFile } from "node:fs/promises";
import path from "node:path";
import { toPlainText } from "@react-email/render";
import { prepareBatch } from "../src/emails/batch/prepare";
import { demoRecap } from "../src/lib/demo-recap";
import { bearPng } from "./email-bear";

async function main() {
  // Use the existing batch checks so this export uses the real email template
  // and subject format. The placeholder is replaced before any file is saved.
  const placeholder = "https://example.invalid/cusec-character.png";
  const batch = await prepareBatch([
    {
      name: "Ali Hakkani",
      email: "ali@example.com",
      recap: demoRecap,
      characterImageUrl: placeholder,
    },
  ]);

  if (!batch.ready) {
    throw new Error(JSON.stringify(batch.errors));
  }

  // Save into an ignored folder unless the caller supplies another location.
  // Only write the export files; never copy environment settings or database data.
  const output = path.resolve(process.argv[2] ?? ".preview-logs/email-export");
  await mkdir(path.join(output, "images"), { recursive: true });
  await mkdir(path.join(output, "fonts"), { recursive: true });

  const message = batch.messages[0];
  const artwork = await bearPng(demoRecap.character.imagePath);
  const font = await readFile("public/fonts/retropix.ttf");

  // Relative paths work when the recipient extracts the ZIP and opens the HTML.
  // A mail sender must instead host the image or attach it with a matching CID.
  const html = message.html
    .replaceAll(placeholder, "images/cubear-laptop.png")
    .replace(
      "</head>",
      '<style>@font-face{font-family:RetroPix;src:url("fonts/retropix.ttf") format("truetype");font-weight:400;font-style:normal;font-display:swap}</style></head>',
    );

  if (
    html.includes("example.invalid") ||
    /https?:\/\/(localhost|127\.0\.0\.1)/i.test(html)
  ) {
    throw new Error("The export contains a placeholder or local server link.");
  }

  // Provide a second HTML file with its bear and heading font inside the file.
  // This is convenient for browser review; base64 artwork is not inbox-safe.
  const preview = html
    .replaceAll(
      "images/cubear-laptop.png",
      `data:image/png;base64,${artwork.toString("base64")}`,
    )
    .replaceAll(
      "fonts/retropix.ttf",
      `data:font/ttf;base64,${font.toString("base64")}`,
    );

  await writeFile(path.join(output, "email.html"), html, "utf8");
  await writeFile(path.join(output, "preview.html"), preview, "utf8");
  await writeFile(path.join(output, "subject.txt"), message.subject + "\n", "utf8");
  await writeFile(
    path.join(output, "plain-text.txt"),
    toPlainText(html) + "\n",
    "utf8",
  );
  await writeFile(path.join(output, "images/cubear-laptop.png"), artwork);
  await writeFile(path.join(output, "fonts/retropix.ttf"), font);
  await copyFile(
    "public/fonts/retropix-license.txt",
    path.join(output, "fonts/retropix-license.txt"),
  );

  // Explain the difference between a review export and a send-ready campaign.
  // Preserve the sample-data label so this cannot be mistaken for verified totals.
  await writeFile(
    path.join(output, "README.txt"),
    [
      "CUSEC Recapped - current email design export",
      "",
      "DATA: Fictional Ali demo data, as shown in the current design preview.",
      "This is not a verified live attendee recap. Nothing has been emailed.",
      "",
      "Open preview.html for a browser preview with its bear and heading font embedded.",
      "email.html uses the images/ and fonts/ folders; keep those folders beside it.",
      "subject.txt contains the subject. plain-text.txt contains the text version.",
      "The only image used by this email is images/cubear-laptop.png.",
      "Other collectible artwork is HTML/CSS, not a downloaded image.",
      "",
      "ABeeZee loads through Google Fonts when online. Arial is the fallback.",
      "Real inboxes can ignore custom fonts, dark-mode rules and some CSS.",
      "Before mailing email.html, replace the relative image path with a hosted",
      "HTTPS URL or an attached CID, and host the font if the sender supports it.",
      "preview.html is for browser review, not direct delivery to inboxes.",
      "",
      "Export again from the recap-email folder:",
      "npm ci",
      "npm run email:export",
      "",
      "Default output: .preview-logs/email-export/",
      "Optional output folder: npm run email:export -- C:/path/to/output",
      "",
    ].join("\n"),
    "utf8",
  );

  console.log(`Email export saved to ${output}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
