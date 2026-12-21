// Provide dark-mode colour rules for the email.
// RecapEmail includes these rules, and browser previews can force them on for checks.
// Real inboxes may still change colours in their own way.

import { darkColors as d } from "../theme/tokens";

// Email needs explicit colours instead of website CSS variables. These rules
// work in clients that honour dark-mode media queries. Other inboxes can still
// apply their own inversion, so browser previews are not inbox guarantees.
export const emailDarkRules = `
.email-body,.email-body>table>tbody>tr>td,.recap-container,.email-note{background-color:${d.mint}!important;color:${d.ink}!important}
.feature-panel,.email-point{background-color:${d.white}!important;border-color:${d.border}!important;color:${d.ink}!important}
.email-point{border-color:${d.mint}!important}
.email-ink,.points-value,.email-point-label{color:${d.ink}!important}
.email-muted{color:${d.muted}!important}
.character-panel,.email-banner,.email-reward-header,.email-signup{background-color:${d.forest}!important;color:#F4FFFC!important}
.email-signup-button,.email-signup-button span{background-color:#C3E956!important;color:#1F3B2C!important}
.email-lime{background-color:${d.lime}!important;color:#1F3B2C!important}
.email-lime p,.email-lime .points-value,.email-lime .email-point-label{color:#1F3B2C!important}
.email-teal{background-color:#B2FEE7!important;color:#1F3B2C!important}
.email-collectible{background-color:#1F3B2C!important;border-color:${d.border}!important;color:${d.ink}!important}
.email-collectible.is-teal{background-color:#1F3B2C!important}
.email-collectible.is-missing{background-color:#1F3B2C!important}
.email-reward-row td{background-color:${d.white}!important;border-color:${d.border}!important;color:${d.ink}!important}
.email-reward-row.is-alt td{background-color:#1F3B2C!important}
.email-reward-row span{color:${d.ink}!important}

`;
// The explicit selector is used only in generated QA files to inspect both
// modes without changing the computer's display settings.
export const emailPreviewDarkRules = emailDarkRules.replace(
  /(^|\n)([^{}]+)\{/g,
  (_all, space, selectors) =>
    space +
    selectors
      .split(",")
      .map((s: string) => `html[data-email-theme="dark"] ${s.trim()}`)
      .join(",") +
    "{",
);
