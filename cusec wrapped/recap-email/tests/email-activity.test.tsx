// Check that the email includes the activity and collectible answers it receives.
// Use made-up values with expected answers, so failures are easy to trace.
// These tests do not send email or prove that a real inbox has the right layout.

import React from "react";
import { test } from "node:test";
import assert from "node:assert/strict";
import { render } from "@react-email/render";
import RecapEmail from "../src/emails/RecapEmail";
import { demoRecap } from "../src/lib/demo-recap";

test("expanded recap renders activity, comparison, and dynamic collectible sections", async () => {
  // Render an email with the example activity, comparison and collectible values.

  const html = await render(
    <RecapEmail
      recap={{
        ...demoRecap,
        edition: "2026",
        previewNotice: "Anonymized example, not Ali's attendance record.",
        exploration: { activities: 24, categories: 5, mostExplored: ["Workshop"] },
        comparison: { percentFewerClaims: 80, peerCount: 98 },
        collectibles: {
          collected: 1,
          missing: 2,
          total: 3,
          items: [
            { id: "a", name: "Raffle A", collected: true },
            { id: "b", name: "Raffle B", collected: false },
            { id: "c", name: "Squishy", collected: false },
          ],
        },
      }}
    />,
  );
  for (const text of [
    "How you explored",
    "How you compared",
    "Your collectibles",
    "80%",
    "Workshop",
    "Raffle A",
    "Raffle B",
    "Squishy",
    "Missing",
    "2026",
    "Anonymized example",
  ]) {
    // The text must keep the supplied answers, including extra collectible types.
    assert.ok(html.includes(text), text);
  }
  assert.ok(!html.includes("All details are fictional"));
});

test("registration stays available when recommendations and comparisons are unavailable", async () => {
  // Remove optional comparison and reward data, then render again.

  const html = await render(
    <RecapEmail
      recap={{
        ...demoRecap,
        rewards: [],
        comparison: { percentFewerClaims: null, peerCount: 0 },
      }}
    />,
  );

  // The sign-up link must still work when those other answers are unavailable.
  assert.ok(html.includes("Sign up for CUSEC 2027"));
  assert.ok(!html.includes("What you can still get"));
  assert.ok(html.includes("Not enough participating peers"));
  assert.ok(!html.includes("null%"));
});
