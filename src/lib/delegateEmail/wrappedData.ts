import type { mongo } from "mongoose";
import type { AudienceData, HuntData } from "../../../cusec wrapped/recap-email/src/lib/broadcast-audience";

const accountsProjection = { email: 1, linked_email: 1, name: 1, active: 1 };
const statsProjection = {
  ...accountsProjection, points: 1, claimedItems: 1, "claim_attempts.success": 1,
  "collectibles.collectibleId": 1, shopPrizes: 1,
};

export async function loadWrappedData(client: mongo.MongoClient): Promise<AudienceData> {
  const old = client.db("CUSEC2026");
  const current = client.db("CUSEC2027");
  const docs = <T,>(db: typeof old, name: string, projection: Record<string, number>) =>
    db.collection(name).find({}, { projection, maxTimeMS: 10000 }).toArray() as Promise<unknown> as Promise<T[]>;
  // Mongo's ObjectIds serialize as strings. Normalize before joining item and account records.
  const [accounts, huntItems, collectibles, shopItems, redemptions, latest, preferences] = await Promise.all([
    docs<HuntData["accounts"][number]>(old, "users", statsProjection),
    docs<HuntData["huntItems"][number]>(old, "huntitems", { name: 1 }),
    docs<HuntData["collectibles"][number]>(old, "collectibles", { name: 1 }),
    docs<HuntData["shopItems"][number]>(old, "shopitems", { name: 1 }),
    old.collection("adminauditlogs").find({ action: "REDEEM_SHOP_ITEM" }, {
      projection: { targetUserEmail: 1, "details.cost": 1, "details.discountedCost": 1, "details.previousPoints": 1, "details.newPoints": 1 },
      maxTimeMS: 10000,
    }).toArray() as Promise<HuntData["redemptions"]>,
    docs<HuntData["accounts"][number]>(current, "users", accountsProjection),
    current.collection("delegateemailpreferences").find({
      $or: [{ optOutAt: { $ne: null } }, { blockedAt: { $ne: null } }],
    }, { projection: { _id: 1 }, maxTimeMS: 10000 }).toArray(),
  ]);
  if (!accounts.length || !latest.length || !huntItems.length) {
    throw new Error("The expected 2026 and 2027 data was missing. Check the MongoDB connection.");
  }
  const previous = JSON.parse(JSON.stringify({ accounts, huntItems, collectibles, shopItems, redemptions })) as HuntData;
  return { previous, current: latest, suppressedEmails: preferences.map(row => String(row._id)) };
}
