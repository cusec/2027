// Check a recipient list and build its emails before anything can send.
// One bad row stops the whole batch, even if other rows are valid.
// This file returns messages or errors; it does not contact a mail service.

import React from "react";
import { render } from "@react-email/render";
import { renderToStaticMarkup } from "react-dom/server";
import RecapEmail from "../RecapEmail";
import { PointsSummary } from "../../components/recap/PointsSummary";
import { nextConference } from "../../lib/conference";
import type { Recap } from "../../types/recap";

export type Recipient = {
  email: string;
  name: string;
  recap: Recap;
  characterImageUrl: string;
};
export type PreparedEmail = { to: string; subject: string; html: string };
export type BatchResult =
  | { ready: true; messages: PreparedEmail[] }
  | { ready: false; errors: { row: number; message: string }[] };

export function firstName(name: string): string {
  // Use the supplied name, never guess someone's name from their email address.
  // Allow international letters, accents, apostrophes, hyphens, and spaces.
  // Reject broken text, markup, invisible controls, and unresolved placeholders.
  if (
    typeof name !== "string" ||
    name.length > 120 ||
    !/^[\p{L}\p{M} '\u2019-]+$/u.test(name)
  ) {
    throw new Error("Name needs correction before sending.");
  }
  const cleaned = name.normalize("NFC").trim().replace(/\s+/g, " ");
  const first = cleaned.split(" ")[0];
  if (
    !/\p{L}/u.test(first) ||
    first.length > 40 ||
    /^(undefined|null|unknown|nan)$/i.test(first)
  ) {
    throw new Error("Name needs correction before sending.");
  }
  return first;
}

function validate(recipient: Recipient) {
  // Real campaign data must come through the backend's validation result.
  // This flag is an internal integration contract, not browser authorization.
  if (
    !recipient.recap.isDemo &&
    (recipient.recap.quality?.ready_to_email !== true ||
      recipient.recap.quality?.historical_points_verified !== true)
  ) {
    throw new Error("Live recap calculations need approval before emailing.");
  }
  // Do not start rendering until every row has passed these checks.
  firstName(recipient.name);
  if (
    typeof recipient.email !== "string" ||
    recipient.email.length > 254 ||
    !/^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(recipient.email)
  ) {
    throw new Error("Recipient email needs correction.");
  }
  // Check the values the template will show before building any message.
  // A valid address alone does not mean the recap is safe to send.
  const { points, character, rewards } = recipient.recap;
  // Local paths work in previews but not in recipients' inboxes. A sender must
  // provide its published image URL, or replace this URL with an attached CID.
  const image = new URL(recipient.characterImageUrl);
  if (
    image.protocol !== "https:" ||
    image.username ||
    image.password ||
    /^(localhost|127\.0\.0\.1)$/.test(image.hostname)
  )
    throw new Error("Provide a public HTTPS bear image URL.");
  for (const value of [points.collected, points.redeemed, points.remaining]) {
    if (!Number.isSafeInteger(value) || (value as number) < 0)
      throw new Error("Points need review before this campaign can send.");
  }
  if (!character.name?.trim() || !character.description?.trim())
    throw new Error("Character details are missing.");
  // Reject repeated or unaffordable rewards so the email cannot offer
  // the same item twice or promise something above the user's balance.
  const ids = new Set<string>();
  for (const reward of rewards) {
    if (
      !reward.id ||
      ids.has(reward.id) ||
      !reward.name?.trim() ||
      !Number.isSafeInteger(reward.cost) ||
      reward.cost < 0 ||
      reward.cost > points.remaining
    ) {
      throw new Error("A recommended reward needs correction.");
    }
    ids.add(reward.id);
  }
}

export async function prepareBatch(recipients: Recipient[]): Promise<BatchResult> {
  // Collect all errors so one bad attendee blocks the entire batch, and the
  // operator can fix every flagged row before trying again. Nothing sends here.
  const errors: { row: number; message: string }[] = [];
  const addresses = new Set<string>();
  if (!recipients.length)
    return {
      ready: false,
      errors: [{ row: 0, message: "The recipient list is empty." }],
    };
  recipients.forEach((recipient, index) => {
    try {
      validate(recipient);
      const address = recipient.email.toLowerCase();
      if (addresses.has(address)) throw new Error("Duplicate recipient email.");
      addresses.add(address);
    } catch (error) {
      errors.push({
        row: index + 1,
        message: error instanceof Error ? error.message : "Invalid recipient data.",
      });
    }
  });
  if (errors.length) return { ready: false, errors };

  // All input rows passed. Now build each email and check its rendered text.
  // Keep the messages here until every row has also passed this step.
  const messages: PreparedEmail[] = [];
  for (const [index, recipient] of recipients.entries()) {
    try {
      const name = firstName(recipient.name);
      const recap = { ...recipient.recap, displayName: name };
      const html = await render(
        <RecapEmail recap={recap} characterImageUrl={recipient.characterImageUrl} />,
      );
      const website = renderToStaticMarkup(<PointsSummary points={recap.points} />);
      // Check the actual rendered output before allowing any message through.
      // Automated markup checks do not replace screenshots or real inbox tests.
      if (
        !html.includes("character-art") ||
        !html.includes("character-copy") ||
        !html.includes("@media") ||
        !html.includes(nextConference.url)
      ) {
        throw new Error("Email layout check failed.");
      }
      for (const value of [
        recap.points.collected!,
        recap.points.redeemed!,
        recap.points.remaining,
      ]) {
        const formatted = value.toLocaleString("en-CA");
        if (!html.includes(formatted) || !website.includes(formatted))
          throw new Error("Website and email points check failed.");
      }
      messages.push({
        to: recipient.email,
        subject: `Hi ${name} - Here Is Your CUSEC RECAPPED!!!!`,
        html,
      });
    } catch {
      errors.push({
        row: index + 1,
        message: "Rendering or layout checks failed. Review this attendee's recap.",
      });
    }
  }
  // Even if earlier rows rendered successfully, release no messages if one fails.
  return errors.length ? { ready: false, errors } : { ready: true, messages };
}
