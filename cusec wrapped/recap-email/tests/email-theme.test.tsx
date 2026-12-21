// Check email content and artwork while keeping text readable without custom fonts.
// Use made-up values with expected answers, so failures are easy to trace.
// These tests do not send email or prove that a real inbox has the right layout.

import React from "react";
import { test } from "node:test";
import assert from "node:assert/strict";
import { render, toPlainText } from "@react-email/render";
import RecapEmail from "../src/emails/RecapEmail";
import { demoRecap } from "../src/lib/demo-recap";

test("email keeps the previous layout and official character artwork", async () => {
  // Render the email with the shared example and inspect its HTML.

  const html = await render(<RecapEmail recap={demoRecap} />);

  // Keep the approved bear, readable content and sign-up link within the size limit.
  assert.equal(html.match(/<img\b/g)?.length, 1);
  assert.doesNotMatch(html, /<svg\b|<canvas\b|position:absolute/i);
  assert.ok(html.includes("/characters/cubear-laptop.png"));
  assert.match(html, /alt="Circuit Bear bear illustration"/);
  assert.match(html, /left to discover/);
  assert.match(html, /href="https:\/\/2027\.cusec\.net\/tickets"/);
  assert.ok(
    Buffer.byteLength(html) < 75000,
    "Keep HTML comfortably below common inbox clipping limits",
  );
});

test("text content remains readable with art and downloaded fonts unavailable", async () => {
  // Read the email as plain text, as an inbox without artwork might do.

  const html = await render(<RecapEmail recap={demoRecap} />);
  const text = toPlainText(html);
  for (const value of ["Circuit Bear", "1,250", "800", "450", "Your collectibles"])
    // Bear details and points must stay readable, with the dark-mode colour rules
    // present.
    assert.ok(text.toLowerCase().includes(value.toLowerCase()), value);
  assert.ok(html.includes("prefers-color-scheme:dark"));
  assert.ok(html.includes("color:#1F3B2C!important"));
});
