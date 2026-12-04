import { createHmac } from "node:crypto";
import connectMongoDB from "@/lib/mongodb";
import { safeEqual } from "@/lib/delegateEmail/message";
import { normalizeEmail } from "@/lib/delegateEmail/contracts";
import { EmailCampaign, EmailDelivery, EmailPreference } from "@/lib/delegateEmail/models";

export async function POST(request: Request) {
  const secret = process.env.DELEGATE_EMAIL_WEBHOOK_SECRET;
  const id = request.headers.get("svix-id");
  const timestamp = request.headers.get("svix-timestamp") ?? "";
  const signature = request.headers.get("svix-signature") ?? "";
  const text = await request.text();
  if (!secret?.startsWith("whsec_") || !id || !/^\d{1,12}$/.test(timestamp)
      || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return new Response(null, { status: 401 });
  const expected = createHmac("sha256", Buffer.from(secret.slice(6), "base64"))
    .update(`${id}.${timestamp}.${text}`).digest("base64");
  if (!signature.split(" ").some(value => safeEqual(value, `v1,${expected}`))) return new Response(null, { status: 401 });

  let event;
  try { event = JSON.parse(text); } catch { return new Response(null, { status: 400 }); }
  const eventAt = new Date(event?.created_at);
  if (Number.isNaN(eventAt.getTime())) return new Response(null, { status: 204 });
  if (event?.type === "contact.updated" && event.data?.unsubscribed === true) {
    const email = normalizeEmail(event.data.email);
    if (email) {
      await connectMongoDB();
      const known = await EmailCampaign.exists({
        channel: "broadcast", "snapshot.email": email, "broadcast.segmentId": { $exists: true },
      });
      if (known) {
        // Replayed opt-outs cannot replace a newer explicit website opt-in.
        await EmailPreference.updateOne({ _id: email }, [{ $set: {
          optOutAt: {
            $cond: [
              { $gt: [{ $ifNull: ["$consentAt", new Date(0)] }, eventAt] },
              "$optOutAt",
              { $max: [{ $ifNull: ["$optOutAt", new Date(0)] }, eventAt] },
            ],
          },
        } }], { upsert: true });
      }
    }
    return new Response(null, { status: 204 });
  }
  const providerId = event?.data?.email_id;
  const state = ({
    "email.delivered": "delivered",
    "email.bounced": "bounced",
    "email.complained": "complained",
  } as Record<string, string>)[event?.type];
  if (!state || typeof providerId !== "string") return new Response(null, { status: 204 });
  await connectMongoDB();
  const hardBounce = state === "bounced" && /^(?:permanent|hard)$/i.test(event?.data?.bounce?.type ?? "");
  const block = state === "complained" || hardBounce;
  const broadcastId = event?.data?.broadcast_id;
  if (typeof broadcastId === "string") {
    const to = Array.isArray(event.data.to) && event.data.to.length === 1 ? normalizeEmail(event.data.to[0]) : "";
    if (block && to && await EmailCampaign.exists({
      channel: "broadcast", "broadcast.id": broadcastId, "snapshot.email": to,
    })) {
      await EmailPreference.updateOne({ _id: to }, {
        $max: { blockedAt: eventAt }, $set: { blockReason: state },
      }, { upsert: true });
    }
    return new Response(null, { status: 204 });
  }
  const tag = event?.data?.tags?.delegate_delivery;
  const tagged = typeof tag === "string" && /^[a-f0-9]{24}$/.test(tag);
  const filter = tagged
    ? { $or: [{ providerId }, { _id: tag }] }
    : { providerId };
  const delivery = await EmailDelivery.findOne(filter).select("email").lean<{ _id: unknown; email: string }>();
  if (!delivery) return new Response(null, { status: tagged ? 503 : 204 });
  if (block) {
    await EmailPreference.updateOne({ _id: delivery.email }, {
      $set: { blockedAt: eventAt, blockReason: state },
    }, { upsert: true });
  }
  await EmailDelivery.updateOne({
    _id: delivery._id,
    ...(state === "complained" ? {} : { status: { $ne: "complained" } }),
    $or: [{ eventAt: { $exists: false } }, { eventAt: { $lte: eventAt } }, ...(state === "complained" ? [{ status: { $ne: "complained" } }] : [])],
  }, { $set: { status: state, eventAt, providerId } });
  return new Response(null, { status: 204 });
}
