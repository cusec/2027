// Check names, addresses and batch approval using good and broken recipient examples.
// Use made-up values with expected answers, so failures are easy to trace.
// These tests do not send email or prove that a real inbox has the right layout.

import { test } from "node:test";
import assert from "node:assert/strict";
import { firstName, prepareBatch, type Recipient } from "../src/emails/batch/prepare";
import { demoRecap } from "../src/lib/demo-recap";

const attendee: Recipient = {
  name: "Ali Hakkani",
  email: "ali@example.com",
  recap: demoRecap,
  characterImageUrl: "https://example.com/cubear-laptop.png",
};

test("unverified live summaries block the entire email batch", async () => {
  // Mix a valid example with live examples that lack full approval.

  for (const quality of [
    undefined,
    { ready_to_email: false, historical_points_verified: false },
    { ready_to_email: true, historical_points_verified: false },
  ]) {
    const result = await prepareBatch([
      attendee,
      {
        ...attendee,
        email: "second@example.com",
        recap: { ...demoRecap, isDemo: false, quality },
      },
    ]);

    // One unapproved attendee must stop the whole batch and release no messages.
    assert.equal(result.ready, false);
    assert.equal("messages" in result, false);
  }
});

test("first names preserve international letters and hyphens", () => {
  // Keep the actual first name, including its accents and hyphen.

  // Try names with spaces, accents and a hyphen.

  assert.equal(firstName("  Ali Hakkani  "), "Ali");
  assert.equal(firstName("Élodie Martin"), "Élodie");
  assert.equal(firstName("Jean-Luc Picard"), "Jean-Luc");
});

test("valid batch produces personalized subjects and rendered emails", async () => {
  // Prepare a batch with one valid made-up attendee.

  const result = await prepareBatch([attendee]);

  // The address, greeting and subject must use this attendee, not placeholder text.
  assert.equal(result.ready, true);
  if (!result.ready) return;
  assert.equal(result.messages[0].subject, "Hi Ali - Here Is Your CUSEC RECAPPED!!!!");
  assert.equal(result.messages[0].to, "ali@example.com");
  // React may insert invisible HTML comments between text pieces. Compare the
  // visible text instead of assuming those comments will never be generated.
  const text = result.messages[0].html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]*>/g, "");
  assert.ok(text.includes("Hi Ali,"));
});

test("one broken name blocks everyone and releases no messages", async () => {
  // Try each broken name alongside a valid attendee.

  for (const name of [
    "",
    "{{name}}",
    "undefined",
    "Ali\nBcc: bad@example.com",
    "A\uFFFDli",
    "<script>oops</script>",
  ]) {
    const result = await prepareBatch([
      attendee,
      { ...attendee, name, email: "second@example.com" },
    ]);

    // The broken second row must stop both messages, so a partial batch cannot escape.
    assert.equal(result.ready, false);
    assert.equal("messages" in result, false);
    if (!result.ready) assert.equal(result.errors[0].row, 2);
  }
});

test("duplicates, invalid addresses, image URLs, and missing totals block batches", async () => {
  // Try empty lists, repeated addresses, bad image links and missing points.

  for (const rows of [
    [],
    [attendee, { ...attendee, email: "ALI@example.com" }],
    [{ ...attendee, email: "broken" }],
    [{ ...attendee, characterImageUrl: "http://example.com/bear.png" }],
    [{ ...attendee, characterImageUrl: "https://localhost/bear.png" }],
    [
      {
        ...attendee,
        recap: { ...demoRecap, points: { ...demoRecap.points, collected: null } },
      },
    ],
  ])
    // Every bad list must fail before it can become a sendable batch.
    assert.equal((await prepareBatch(rows)).ready, false);
});
