// Provide one made-up attendee for the website and email previews.
// Both use the same example, which makes their displayed answers easy to compare.
// Nothing in this file comes from a real attendee's account.

import type { Recap } from "../types/recap";

// This is a pretend attendee, shared by the website and email previews so their
// numbers match. None of these values were fetched from a real user's account.
export const demoRecap: Recap = {
  displayName: "Ali",
  isDemo: true,
  edition: "2027",
  character: {
    name: "Circuit Bear",
    description:
      "You follow your curiosity, explore new corners, and turn small discoveries into big moments.",
    imagePath: "/characters/cubear-laptop.png",
  },
  points: { collected: 1250, redeemed: 800, remaining: 450 },
  exploration: { activities: 24, categories: 5, mostExplored: ["Workshop"] },
  comparison: { percentFewerClaims: 80, peerCount: 98 },
  collectibles: {
    collected: 2,
    missing: 1,
    total: 3,
    items: [
      { id: "career", name: "Career-coaching raffle", collected: true },
      { id: "coffee", name: "Coffee-chat raffle", collected: true },
      { id: "squishy", name: "Fidget squishy", collected: false },
    ],
  },
  rewards: [
    { id: "stickers", name: "Cub sticker pack", cost: 100 },
    { id: "notebook", name: "CUSEC notebook", cost: 250 },
    { id: "keychain", name: "Little bear keychain", cost: 400 },
  ],
};
