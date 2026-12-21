import type { AudienceData } from "../src/lib/broadcast-audience";

export const fixture: AudienceData = {
  previous: {
    accounts: [
      { _id: "1", email: "alex@example.test", name: "Alex Sample", points: 25, claimedItems: ["hunt-1"], claim_attempts: [{ success: true }], collectibles: [{ collectibleId: "cub" }], shopPrizes: ["reward-1"] },
      { _id: "2", email: "sam@example.test", name: "Sam Sample", points: 0 },
      { _id: "3", email: "opted-out@example.test", name: "Opted Out" },
    ],
    huntItems: [{ _id: "hunt-1", name: "Conference check-in" }],
    collectibles: [{ _id: "cub", name: "Cubear" }],
    shopItems: [{ _id: "reward-1", name: "Sticker pack" }],
    redemptions: [{ targetUserEmail: "alex@example.test", details: { cost: 30, discountedCost: 20, previousPoints: 45, newPoints: 25 } }],
  },
  current: [
    { _id: "4", email: "ALEX@example.test", name: "Alex Sample" },
    { _id: "5", email: "jules@example.test", name: "Jules Sample", points: 999, claimedItems: ["unverified"] },
    { _id: "6", email: "opted-out@example.test", name: "Opted Out" },
  ],
  suppressedEmails: ["opted-out@example.test"],
};
