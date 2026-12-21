import assert from "node:assert/strict";
import { test } from "node:test";
import { fixture } from "../scripts/broadcast-fixture";
import { buildBroadcastAudience } from "../src/lib/broadcast-audience";
import { broadcastTemplate, contactCsv, fields, localPreview } from "../src/emails/broadcast";

test("combines both editions by normalized email and skips suppressions", () => {
  const { contacts, details, summary } = buildBroadcastAudience(fixture);
  assert.equal(summary.uniqueRecipients, 3);
  assert.equal(summary.only2026, 1);
  assert.equal(summary.only2027, 1);
  assert.equal(summary.both, 1);
  assert.equal(summary.suppressed, 2);
  assert.deepEqual(details[0].editions, [2026, 2027]);
  assert.equal(details[0].stats2026?.balance, 25);
  assert.equal(details[0].stats2026?.loggedPointsSpent, 20);
  assert.equal(details[0].stats2026?.historicalPointsEarned, null);
  assert.equal(details[0].stats2026?.claims[0].name, "Conference check-in");
  assert.equal(details[1].stats2026, null);
  assert.doesNotMatch(contacts[1].wrapped_balance, /999/);
});

test("applies linked-email suppressions across editions and omits ambiguous stats", () => {
  const data = structuredClone(fixture);
  data.previous.accounts[0].linked_email = "opted-out@example.test";
  data.previous.accounts.push({ _id: "other-sam", email: "SAM@example.test", points: 3 });
  const { contacts, details, summary } = buildBroadcastAudience(data);
  assert.equal(contacts.some(row => row.email === "alex@example.test"), false);
  assert.equal(details.find(row => row.email === "sam@example.test")?.stats2026, null);
  assert.equal(summary.withAmbiguous2026Stats, 1);
});

test("leaves conflicting redemption amounts unverified", () => {
  const data = structuredClone(fixture);
  data.previous.redemptions[0].details!.newPoints = 24;
  const account = buildBroadcastAudience(data).details[0];
  assert.equal(account.stats2026?.loggedPointsSpent, null);
  assert.equal(account.stats2026?.loggedRedemptionCount, 1);
});

test("builds a Broadcast with mapped fields and renders local sample values", () => {
  const { contacts } = buildBroadcastAudience(fixture);
  const { html, text } = broadcastTemplate("CUSEC & friends");
  assert.ok(html.includes('href="{{{RESEND_UNSUBSCRIBE_URL}}}"'));
  assert.ok(text.includes("{{{RESEND_UNSUBSCRIBE_URL}}}"));
  assert.match(html, /CUSEC &amp; friends/);
  for (const field of fields.filter(key => key !== "email")) {
    assert.ok(html.includes(`{{{contact.${field}|`));
    assert.ok(text.includes(`{{{contact.${field}|`));
  }
  assert.ok(contactCsv(contacts).startsWith(fields.join(",") + "\r\n"));
  assert.match(localPreview(html, contacts[0]), /Hi Alex,/);
  assert.doesNotMatch(localPreview(html, contacts[0]), /\{\{\{/);
  assert.doesNotMatch(localPreview(html, contacts[1]), /999/);
});
