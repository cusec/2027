// Provide harder made-up examples for layout checks.
// Long names, large totals and extra collectibles help reveal cramped sections.
// These examples let us check the UI without opening private attendee data.

import { demoRecap } from "./demo-recap";
import type { Recap } from "../types/recap";

// All examples are fictional. Keeping difficult cases here makes future UI
// reviews repeatable without reading or publishing any real attendee records.
const names = [
  "Career Package with Alex Velazquez — Raffle Ticket",
  "Coffee Chat with Fatima Taj — Raffle Ticket",
  "Fidget Squishy",
  "Conference scavenger-hunt completion collectible",
  "Hands-on workshop achievement collectible",
  "Community networking adventure collectible",
];
export const stressRecap: Recap = {
  ...demoRecap,
  displayName: "Alexandrianna-Christophe-Montgomery",
  previewNotice:
    "Fictional layout stress test: long names, large numbers, and six collectible types.",
  points: { collected: 10000000, redeemed: 8000000, remaining: 2000000 },
  collectibles: {
    collected: 4,
    missing: 2,
    total: 6,
    items: names.map((name, i) => ({ id: `stress-${i}`, name, collected: i < 4 })),
  },
  rewards: [
    {
      id: "long",
      name: "Conference merchandise bundle with a notebook, keychain, and collectible bear",
      cost: 1900000,
    },
    ...demoRecap.rewards,
  ],
};
