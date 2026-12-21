// Attach an approved local bear image to a prepared email.
// The email refers to that attachment with a cid link instead of a localhost path.
// This builds the message parts but never sends them.

import { readFile } from "node:fs/promises";
import { toPlainText } from "@react-email/render";
import sharp from "sharp";

export async function bearPng(imagePath: string) {
  // Only approved local Cubear PNGs may be attached. Never allow arbitrary
  // paths such as an environment file to become an email attachment.
  const manifest: Record<string, { imagePath: string }> = JSON.parse(
    await readFile("public/characters/artwork-sources.json", "utf8"),
  );
  if (!Object.values(manifest).some((item) => item.imagePath === imagePath))
    throw new Error("Unknown bear artwork.");
  return sharp(`public${imagePath}`)
    .resize({ width: 300, withoutEnlargement: true })
    .png()
    .toBuffer();
}

export async function emailWithBear(
  html: string,
  imagePath: string,
  renderedImageUrl: string,
) {
  const image = await bearPng(imagePath);
  const deliveredHtml = html.replaceAll(renderedImageUrl, "cid:cusec-character");
  if (
    (deliveredHtml.match(/<img\b/g) ?? []).length !== 1 ||
    /src="(?:\/|data:|https:\/\/example\.invalid)/i.test(deliveredHtml)
  )
    throw new Error("Invalid delivered bear image.");
  // Put plain text and HTML in the same message, followed by the bear image.
  // Inboxes can choose the text version they support and find the attached bear.
  return {
    mime_type: "multipart/related",
    parts: [
      {
        mime_type: "multipart/alternative",
        parts: [
          {
            mime_type: "text/plain",
            charset: "UTF-8",
            body: { content: toPlainText(deliveredHtml) },
          },
          {
            mime_type: "text/html",
            charset: "UTF-8",
            body: { content: deliveredHtml },
          },
        ],
      },
      {
        mime_type: "image/png",
        filename: "cusec-character.png",
        content_id: "<cusec-character>",
        content_disposition: "inline",
        body: { base64_url_content: image.toString("base64url") },
      },
    ],
  };
}
