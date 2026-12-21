import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { toPlainText } from "@react-email/render";
import sharp from "sharp";
import { prepareBatch } from "../src/emails/batch/prepare";
import { websiteTheme } from "../src/emails/website-theme";
import { demoRecap } from "../src/lib/demo-recap";
import { bearPng } from "./email-bear";

const originalTitle = "CUSEC Wrapped — 01 Original design received [REVIEW]";
const proposedTitle = "CUSEC Wrapped — 02 Proposed website design [REVIEW]";
const placeholder = "https://example.invalid/cusec-character.png";
const site = "https://2027.cusec.net";
const output = ".preview-logs/email-export/director-review";
const geistFile = "../../node_modules/geist/dist/fonts/geist-pixel/GeistPixel-Square.woff2";

async function main() {
  const batch = await prepareBatch([{ email: "ali@example.test", name: "Ali", recap: demoRecap, characterImageUrl: placeholder }]);
  if (!batch.ready) throw new Error("Could not render the fictional design sample.");
  const html = batch.messages[0].html;
  const [bear, retro, geist, landscape] = await Promise.all([
    bearPng(demoRecap.character.imagePath),
    readFile("public/fonts/retropix.ttf"),
    readFile(geistFile),
    sharp("../../public/assets/v2/background.jpg").resize({ width: 850 }).jpeg({ quality: 73, mozjpeg: true }).toBuffer(),
  ]);

  const original = (bearSrc: string) => html.replaceAll(placeholder, bearSrc)
    .replace(/<html(?=\s)/, '<html data-email-theme="dark"')
    .replace("</head>", `<style>@font-face{font-family:RetroPix;src:url("data:font/ttf;base64,${retro.toString("base64")}") format("truetype");font-display:swap}</style></head>`);
  const proposed = (bearSrc: string, scenery: string) => html.replaceAll(placeholder, bearSrc)
    .replace(/<html(?=\s)/, '<html class="website-recap"')
    .replace("</head>", `<style>${websiteTheme(scenery, `data:font/woff2;base64,${geist.toString("base64")}`)}</style></head>`);
  const directorArt = `data:image/png;base64,${bear.toString("base64")}`;
  const compactBear = await sharp(bear).png({ palette: true, quality: 78 }).toBuffer();
  const websiteArt = `${site}/assets/v2/cubear/cubear-laptop.webp`;
  const drafts = [
    { subject: originalTitle, html: original(`data:image/png;base64,${compactBear.toString("base64")}`) },
    { subject: proposedTitle, html: proposed(websiteArt, `${site}/assets/v2/background.jpg`) },
  ].map(draft => ({ ...draft, plain: toPlainText(draft.html) }));

  if (drafts[0].plain !== drafts[1].plain || drafts.some(draft => draft.html.length > 100_000)) {
    throw new Error("The design drafts must have the same copy and fit Delegate Email's HTML limit.");
  }

  await mkdir(output, { recursive: true });
  await Promise.all([
    writeFile(join(output, "01-original.html"), original(directorArt)),
    writeFile(join(output, "02-proposed.html"), proposed(directorArt, `data:image/jpeg;base64,${landscape.toString("base64")}`)),
    writeFile(join(output, "drafts.json"), JSON.stringify(drafts, null, 2)),
    writeFile(join(output, "index.html"), `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CUSEC Wrapped design review</title>
<style>
body{margin:0;background:#e5f4ef;color:#1f3b2c;font:16px system-ui,sans-serif}main{padding:20px}h1{margin:0 0 4px}p{margin:0 0 16px}
.reviews{display:grid;grid-template-columns:1fr 1fr;gap:16px}section{min-width:0}a{display:block;font-weight:700;margin:0 0 8px;color:#0e664d}
iframe{width:100%;height:84vh;background:white;border:1px solid #94cdc0;border-radius:10px;box-sizing:border-box}
@media(max-width:760px){.reviews{grid-template-columns:1fr}}
</style>
<main><h1>CUSEC Wrapped design review</h1><p>Both previews use the same fictional recap.</p><div class="reviews">
<section><a href="01-original.html">Original design received</a><iframe title="Original design received" src="01-original.html"></iframe></section>
<section><a href="02-proposed.html">Proposed website design</a><iframe title="Proposed website design" src="02-proposed.html"></iframe></section>
</div></main></html>`),
  ]);
  console.log(`Director review available in ${output}`);
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
