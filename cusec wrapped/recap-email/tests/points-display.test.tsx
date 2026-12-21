// Check the points labels and unknown totals in both website and email.
// Use made-up values with expected answers, so failures are easy to trace.
// These tests do not send email or prove that a real inbox has the right layout.

import React from "react";
import { test } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { render } from "@react-email/render";
import { PointsSummary } from "../src/components/recap/PointsSummary";
import RecapEmail from "../src/emails/RecapEmail";
import { demoRecap } from "../src/lib/demo-recap";

// Write the correct answers ourselves instead of calculating them with the code
// under test. That way, putting a number under the wrong label fails this test.
const expectedWebsite = [
  ["Collected", "1,250"],
  ["Redeemed", "800"],
  ["Remaining", "450"],
];

function websitePairs(html: string) {
  return [...html.matchAll(/<span>([^<]+)<\/span><strong>([^<]+)<\/strong>/g)].map(
    (match) => [match[1], match[2]],
  );
}

function emailPairs(html: string) {
  // Inspect each email table cell separately, rather than merely looking for
  // numbers anywhere in the email (which would miss incorrectly labeled values).
  return (
    [...html.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)]
      .map((match) =>
        [...match[1].matchAll(/<p\b[^>]*>([^<]*)<\/p>/g)].map((p) => p[1]),
      )
      // Only collect points cells; character descriptions also contain paragraphs.
      .filter(
        (values) =>
          values.length === 2 &&
          ["Collected", "Redeemed", "Remaining"].includes(values[0]),
      )
  );
}

test("website displays all three baseline values under their correct labels", () => {
  // Render the points card using the example with 1250 earned, 800 spent and 450 left.

  const html = renderToStaticMarkup(<PointsSummary points={demoRecap.points} />);

  // Check each number beside its label so swapped values cannot pass.
  assert.deepEqual(websitePairs(html), expectedWebsite);
});

test("full email and website agree on the same baseline points", async () => {
  // Render the website and email with the same known points.

  const web = websitePairs(
    renderToStaticMarkup(<PointsSummary points={demoRecap.points} />),
  );
  const email = emailPairs(await render(<RecapEmail recap={demoRecap} />));

  // Both must match our written answers and agree on which value belongs to each label.
  assert.deepEqual(email, [
    ["Collected", "1,250"],
    ["Redeemed", "800"],
    ["Remaining", "450"],
  ]);
  assert.deepEqual(
    web.map((pair) => pair[1]),
    email.map((pair) => pair[1]),
  );
});

test("both presentations preserve unknown totals and show the calculation basis", async () => {
  // Set earned and spent points to unknown, keeping a real balance of 15.

  const recap = {
    ...demoRecap,
    points: {
      collected: null,
      redeemed: null,
      remaining: 15,
      basis: "Historical totals unavailable.",
    },
  };
  const web = renderToStaticMarkup(<PointsSummary points={recap.points} />);
  const email = await render(<RecapEmail recap={recap} />);

  // Both outputs must show N/A for unknown totals, 15 remaining, and the reason.
  assert.deepEqual(websitePairs(web), [
    ["Collected", "N/A"],
    ["Redeemed", "N/A"],
    ["Remaining", "15"],
  ]);
  assert.deepEqual(emailPairs(email), [
    ["Collected", "N/A"],
    ["Redeemed", "N/A"],
    ["Remaining", "15"],
  ]);
  for (const html of [web, email])
    assert.ok(html.includes("Historical totals unavailable."));
});
