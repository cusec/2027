import { createHash, randomUUID } from "node:crypto";
import { setTimeout } from "node:timers/promises";
import connectMongoDB from "@/lib/mongodb";
import { loadAudience } from "./audience";
import { normalizeEmail, type DeliveryChannel, type Draft } from "./contracts";
import { deliveryAvailable, ProviderError, sendEmail } from "./message";
import { EmailCampaign, EmailDelivery, EmailWorker } from "./models";

import type { Recipient } from "./campaignFiles";
import {
  broadcastAvailable, BroadcastError, createBroadcast, createSegment, getBroadcast,
  getImport, importRecipients, segmentContacts, sendBroadcast,
} from "./broadcast";
export interface Campaign extends Draft {
  _id: unknown;
  status: string;
  revision: number;
  testedRevision?: number;
  snapshot: Recipient[];
  queuedAt?: Date;
  liveApproved?: boolean;
  channel?: DeliveryChannel;
  broadcast?: {
    segmentId?: string;
    importId?: string;
    id?: string;
    dispatchStartedAt?: Date;
    issue?: string;
  };
  resumeAt?: Date;
  providerLimitStreak?: number;
}
interface Delivery extends Recipient {
  _id: unknown;
  attempts: number;
  firstAttempt?: Date;
}

export function audienceDigest(recipients: Recipient[]) {
  return createHash("sha256").update(JSON.stringify(recipients)).digest("hex");
}

export function campaignDraft(campaign: Campaign): Draft {
  return {
    subject: campaign.subject, ...(campaign.replyTo && { replyTo: campaign.replyTo }), html: campaign.html, plain: campaign.plain,
    purpose: campaign.purpose, filters: campaign.filters,
  };
}

export async function countsForCampaign(campaign: Campaign) {
  if (campaign.channel === "gmail" || campaign.channel === "broadcast") return {};
  const counts: Record<string, number> = {};
  const grouped = await EmailDelivery.aggregate([
    { $match: { campaign: campaign._id } },
    { $group: { _id: "$status", count: { $sum: 1 } } },
  ]);
  let recorded = 0;
  for (const entry of grouped) {
    counts[entry._id] = entry.count;
    recorded += entry.count;
  }
  const outstanding = Math.max(0, campaign.snapshot.length - recorded);
  const state = campaign.status === "cancelled" ? "skipped" : "pending";
  if (outstanding) counts[state] = (counts[state] ?? 0) + outstanding;
  return counts;
}

export async function runDeliveryBatch() {
  const channels: (DeliveryChannel | null)[] = [];
  if (deliveryAvailable()) channels.push(null, "direct");
  if (broadcastAvailable()) channels.push("broadcast");
  if (!channels.length) return { status: "disabled", processed: 0 };
  await connectMongoDB();
  const token = randomUUID();
  const key = "delegate-email";
  await EmailWorker.updateOne({ _id: key }, { $setOnInsert: { until: new Date(0) } }, { upsert: true });
  const lock = await EmailWorker.findOneAndUpdate({ _id: key, until: { $lte: new Date() } }, {
    $set: { token, until: new Date(Date.now() + 90_000) },
  });
  if (!lock) return { status: "busy", processed: 0 };
  try {
    const cancelled = await EmailCampaign.find({ status: "cancelled" }).select("_id").lean<{ _id: unknown }[]>();
    if (cancelled.length > 0) {
      await EmailDelivery.updateMany({
        campaign: { $in: cancelled.map(campaign => campaign._id) },
        status: "sending", availableAt: { $lte: new Date() },
      }, { $set: { status: "review", reason: "provider-unconfirmed" } });
    }
    const campaign = await EmailCampaign.findOne({ status: "queued", liveApproved: true, channel: { $in: channels } }).sort({ queuedAt: 1 }).lean<Campaign>();
    if (!campaign) return { status: "idle", processed: 0 };
    if (campaign.resumeAt && campaign.resumeAt > new Date()) return { status: "rate-limited", processed: 0 };
    const deadline = Date.now() + 35_000;
    if (campaign.channel === "broadcast") return await runBroadcast(campaign);

    // No provider calls happen before the complete approved snapshot is durable.
    await EmailDelivery.bulkWrite(campaign.snapshot.map(recipient => ({
      updateOne: {
        filter: { campaign: campaign._id, email: recipient.email },
        update: { $setOnInsert: { ...recipient, status: "pending", availableAt: new Date() } },
        upsert: true,
      },
    })));

    let processed = 0;
    let providerLimitStreak = campaign.providerLimitStreak ?? 0;
    while (processed < 12 && Date.now() < deadline) {
      if (!await EmailCampaign.exists({ _id: campaign._id, status: "queued" })) break;
      const audience = await loadAudience(campaign.filters, campaign.purpose);
      const delivery = await EmailDelivery.findOneAndUpdate(
        { campaign: campaign._id, status: { $in: ["pending", "sending"] }, availableAt: { $lte: new Date() } },
        { $set: { status: "sending", lease: token, availableAt: new Date(Date.now() + 90_000) } },
        { new: true, sort: { availableAt: 1, _id: 1 } },
      ).lean<Delivery>();
      if (!delivery) break;
      const update = { _id: delivery._id, lease: token, status: "sending" };
      const cancelled = !await EmailCampaign.exists({ _id: campaign._id, status: "queued" });
      if (cancelled || !audience.recipients.some(recipient => recipient.email === delivery.email)) {
        const outcome = delivery.firstAttempt
          ? { status: "review", reason: "provider-unconfirmed" }
          : { status: "skipped", reason: cancelled ? "cancelled" : "eligibility-changed" };
        await EmailDelivery.updateOne(update, { $set: outcome });
      } else if (delivery.firstAttempt && Date.now() - delivery.firstAttempt.getTime() >= 23 * 3_600_000) {
        await EmailDelivery.updateOne(update, { $set: { status: "review", reason: "retry-window-expired" } });
      } else {
        await EmailDelivery.updateOne(update, { $inc: { attempts: 1 }, $set: { firstAttempt: delivery.firstAttempt ?? new Date() } });
        let accepted = false;
        try {
          const providerId = await sendEmail({
            draft: campaignDraft(campaign),
            email: delivery.email,
            firstName: delivery.firstName,
            idempotencyKey: String(delivery._id),
            unsubscribeReference: `${campaign._id}.${campaign.snapshot.findIndex(row => row.email === delivery.email)}`,
          });
          await EmailDelivery.updateOne(update, { $set: { status: "accepted", providerId }, $unset: { reason: "" } });
          accepted = true;
        } catch (error) {
          if (error instanceof ProviderError && error.status === 429 && error.limit) {
            const now = new Date();
            const nextUtcDay = new Date(now);
            nextUtcDay.setUTCHours(24, 0, 0, 0);
            const streak = Math.min(providerLimitStreak + 1, 5);
            const backoff = Math.min(60_000 * 2 ** (streak - 1), 15 * 60_000);
            const quotaDelay = error.limit === "daily_quota_exceeded" ? nextUtcDay.getTime() - now.getTime()
              : error.limit === "monthly_quota_exceeded" ? 15 * 60_000 : 0;
            const resumeAt = new Date(now.getTime() + Math.max(backoff, quotaDelay, error.retryAfterMs));
            await EmailCampaign.updateOne({ _id: campaign._id, status: "queued" }, {
              $set: { resumeAt, providerLimitStreak: streak },
            });
            // This request was rejected. Preserve any earlier attempt whose
            // acceptance may still be uncertain, and keep its idempotency key.
            await EmailDelivery.updateOne(update, {
              $set: { status: "pending", reason: error.limit, availableAt: resumeAt },
              $inc: { attempts: -1 },
              ...(!delivery.firstAttempt && { $unset: { firstAttempt: "" } }),
            });
            return { status: "rate-limited", processed: processed + 1, limit: error.limit };
          }
          const definitive = error instanceof ProviderError && error.status < 500 && ![408, 409, 429].includes(error.status);
          const exhausted = delivery.attempts >= 4;
          const delay = Math.max(60_000 * 2 ** delivery.attempts, error instanceof ProviderError ? error.retryAfterMs : 0);
          const availableAt = new Date(Date.now() + delay);
          await EmailDelivery.updateOne(update, { $set: {
            status: definitive ? "failed" : exhausted ? "review" : "pending",
            reason: definitive ? "provider-rejected" : "provider-unconfirmed",
            availableAt,
          } });
          if (error instanceof ProviderError && error.status === 429) {
            await EmailCampaign.updateOne({ _id: campaign._id, status: "queued" }, { $set: { resumeAt: availableAt } });
            return { status: "rate-limited", processed: processed + 1 };
          }
        }
        if (accepted && providerLimitStreak > 0) {
          await EmailCampaign.updateOne({ _id: campaign._id, status: "queued" }, {
            $unset: { resumeAt: "", providerLimitStreak: "" },
          });
          providerLimitStreak = 0;
        }
        await setTimeout(1500);
      }
      processed++;
    }
    if (!await EmailCampaign.exists({ _id: campaign._id, status: "queued" })) {
      await EmailDelivery.updateMany({ campaign: campaign._id, status: "pending", attempts: 0 }, {
        $set: { status: "skipped", reason: "cancelled" },
      });
      await EmailDelivery.updateMany({ campaign: campaign._id, status: "pending", attempts: { $gt: 0 } }, {
        $set: { status: "review", reason: "provider-unconfirmed" },
      });
      await EmailDelivery.updateMany({
        campaign: campaign._id, status: "sending", availableAt: { $lte: new Date() },
      }, { $set: { status: "review", reason: "provider-unconfirmed" } });
      return { status: "cancelled", processed };
    }
    const pending = await EmailDelivery.exists({ campaign: campaign._id, status: { $in: ["pending", "sending"] } });
    if (!pending) await EmailCampaign.updateOne({ _id: campaign._id, status: "queued" }, { $set: { status: "complete" } });
    return { status: pending ? "queued" : "complete", processed };
  } finally {
    await EmailWorker.updateOne({ _id: key, token }, { $set: { until: new Date(0) } });
  }
}


async function runBroadcast(campaign: Campaign) {
  const filter = { _id: campaign._id, status: "queued", channel: "broadcast", liveApproved: true };
  const set = (fields: Record<string, unknown>) => EmailCampaign.updateOne(filter, { $set: fields });
  const review = async (issue: string) => {
    await set({ status: "review", "broadcast.issue": issue });
    return { status: "review", processed: 0 };
  };
  const pending = { status: "queued", processed: 0 };
  const broadcast = campaign.broadcast ?? {};
  try {
    // Once dispatch may have reached Resend, reconcile the saved draft ID.
    // Never submit again on a timeout or after a worker restart.
    if (broadcast.id && broadcast.dispatchStartedAt) {
      const remote = await getBroadcast(broadcast.id);
      if (!["queued", "sending", "sent", "scheduled"].includes(remote.status)) return review("broadcast-unconfirmed");
      await set({ status: "submitted" });
      return { status: "submitted", processed: campaign.snapshot.length };
    }

    const audience = await loadAudience(campaign.filters, campaign.purpose);
    const eligible = new Set(audience.recipients.map(row => row.email));
    if (!campaign.snapshot.length || campaign.snapshot.some(row => !eligible.has(row.email))) {
      return review("broadcast-audience-changed");
    }
    if (!broadcast.segmentId) {
      await set({ "broadcast.segmentId": await createSegment(String(campaign._id)), "broadcast.issue": "" });
      return pending;
    }
    if (!broadcast.importId) {
      if (!(await EmailCampaign.exists(filter))) return pending;
      const importId = await importRecipients(broadcast.segmentId, campaign.snapshot);
      await set({ "broadcast.importId": importId, "broadcast.issue": "" });
      return pending;
    }
    const imported = await getImport(broadcast.importId);
    if (["queued", "pending", "processing", "in_progress"].includes(imported.status)) {
      await set({ "broadcast.issue": "" });
      return pending;
    }
    if (imported.status !== "completed" || imported.counts?.failed !== 0) return review("broadcast-import");

    if (!broadcast.id) {
      const id = await createBroadcast(String(campaign._id), campaignDraft(campaign), broadcast.segmentId);
      await set({ "broadcast.id": id, "broadcast.issue": "" });
      return pending;
    }
    const members = await segmentContacts(broadcast.segmentId);
    const approved = new Set(campaign.snapshot.map(row => row.email));
    if (members.length !== approved.size || new Set(members.map(row => normalizeEmail(row.email))).size !== approved.size
        || members.some(row => !approved.has(normalizeEmail(row.email)) || row.unsubscribed)) {
      return review("broadcast-segment-changed");
    }
    // Segment membership and local permission are checked immediately before dispatch.
    const latest = await loadAudience(campaign.filters, campaign.purpose);
    const current = new Set(latest.recipients.map(row => row.email));
    if (campaign.snapshot.some(row => !current.has(row.email))) return review("broadcast-audience-changed");
    const dispatch = await EmailCampaign.updateOne({
      ...filter, "broadcast.id": broadcast.id, "broadcast.dispatchStartedAt": { $exists: false },
    }, { $set: { "broadcast.dispatchStartedAt": new Date(), "broadcast.issue": "" } });
    if (!dispatch.modifiedCount) return pending;
    await sendBroadcast(broadcast.id);
    await set({ status: "submitted" });
    return { status: "submitted", processed: campaign.snapshot.length };
  } catch (error) {
    // A subsequent tick can reconcile an interrupted send. An explicit quota
    // rejection can only be retried if dispatch was never claimed.
    if (error instanceof BroadcastError && error.status === 429) {
      await set({ resumeAt: new Date(Date.now() + 60_000), "broadcast.issue": "broadcast-rate-limited" });
      return { status: "rate-limited", processed: 0 };
    }
    if (error instanceof BroadcastError && error.status < 500) return review("broadcast-provider");
    const dispatch = await EmailCampaign.exists({ ...filter, "broadcast.dispatchStartedAt": { $exists: true } });
    if (dispatch && !broadcast.dispatchStartedAt) return pending;
    return review(broadcast.dispatchStartedAt ? "broadcast-unconfirmed" : "broadcast-provider");
  }
}
