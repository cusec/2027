// Check that each bear uses its own approved image and unsafe image paths fail.
// Use made-up values with expected answers, so failures are easy to trace.
// These tests do not send email or prove that a real inbox has the right layout.

import React from "react";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { render } from "@react-email/render";
import { renderToStaticMarkup } from "react-dom/server";
import RecapEmail from "../src/emails/RecapEmail";
import { CharacterCard } from "../src/components/recap/CharacterCard";
import { demoRecap } from "../src/lib/demo-recap";
import { bearPng, emailWithBear } from "../scripts/email-bear";

test("all five official renders reach the website and email without falling back to a shared bear", async () => {
  // Load the five approved bear images and render each bear in both outputs.

  const sources: Record<string, { name: string; imagePath: string }> = JSON.parse(
    await readFile("public/characters/artwork-sources.json", "utf8"),
  );

  // Every bear must keep its own image path; none should use the old shared bear.
  assert.equal(new Set(Object.values(sources).map((s) => s.imagePath)).size, 5);
  for (const art of Object.values(sources)) {
    const character = { ...demoRecap.character, ...art };
    for (const html of [
      renderToStaticMarkup(<CharacterCard character={character} />),
      await render(<RecapEmail recap={{ ...demoRecap, character }} />),
    ]) {
      assert.ok(html.includes(art.imagePath));
      assert.ok(!html.includes("curious-cub.svg"));
    }
  }
});

test("the sender embeds one approved PNG and refuses arbitrary attachment paths", async () => {
  // Build the email parts with an approved bear and try an unsafe file path.

  const html = await render(
    <RecapEmail
      recap={demoRecap}
      characterImageUrl="https://example.invalid/bear.png"
    />,
  );
  const payload = await emailWithBear(
    html,
    demoRecap.character.imagePath,
    "https://example.invalid/bear.png",
  );
  const text = JSON.stringify(payload);

  // The bear must be attached once, and reading a file outside the artwork list must
  // fail.
  assert.ok(text.includes("cid:cusec-character"));
  assert.equal(payload.parts.length, 2);
  assert.ok(!text.includes("/figma/newsletter/"));
  assert.ok(!text.includes("https://example.invalid"));
  await assert.rejects(bearPng("/../.env"));
});
