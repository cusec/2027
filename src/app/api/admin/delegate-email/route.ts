import { randomUUID } from "node:crypto";
import { isValidObjectId } from "mongoose";
import { auth0 } from "@/lib/auth0";
import connectMongoDB from "@/lib/mongodb";
import { logAdminAction } from "@/lib/adminAuditLogger";
import { loadAudience } from "@/lib/delegateEmail/audience";
import { audienceDigest, campaignDraft, countsForCampaign, type Campaign } from "@/lib/delegateEmail/campaigns";
import { normalizeEmail, normalizeSingleEmail, type DeliveryChannel } from "@/lib/delegateEmail/contracts";
import { deliveryAvailable, parseDraft, sendEmail, senderConfiguration, testDeliveryMode } from "@/lib/delegateEmail/message";
import { broadcastAvailable, broadcastDraftIsSupported, broadcastLimit } from "@/lib/delegateEmail/broadcast";
import { gmailExportAvailable, recipientCsv } from "@/lib/delegateEmail/campaignFiles";
import { EmailCampaign, EmailDelivery, EmailNewsletterContact, EmailPreference, EmailTestRecipient } from "@/lib/delegateEmail/models";
import { parseNewsletterImport } from "@/lib/delegateEmail/newsletter";

export const maxDuration = 60;
const previewPageSize = 25;

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
const failure = (error: string, status = 400) => json({ error }, status);

async function admin() {
  const session = await auth0.getSession();
  return session?.user?.email && session.user["cusec/roles"]?.includes("Admin")
    ? { ...session.user, email: session.user.email }
    : null;
}

export async function GET(request: Request) {
  if (!await admin()) return failure("unauthorized", 403);
  await connectMongoDB();
  const params = new URL(request.url).searchParams;
  const id = params.get("id");
  if (id) {
    if (!isValidObjectId(id)) return failure("invalid-id");
    const campaign = await EmailCampaign.findById(id).lean<Campaign>();
    if (!campaign) return failure("not-found", 404);
    const limit = 100;
    const pageInput = Number(params.get("page") ?? 1);
    const page = Number.isInteger(pageInput) && pageInput > 0 ? Math.min(pageInput, 50) : 1;
    const [counts, outcomes, recorded] = await Promise.all([
      countsForCampaign(campaign),
      EmailDelivery.find({ campaign: campaign._id }).select("email status reason providerId")
        .sort({ email: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      EmailDelivery.countDocuments({ campaign: campaign._id }),
    ]);
    return json({
      ...campaignDraft(campaign), id, status: campaign.status,
      revision: campaign.revision, tested: campaign.testedRevision === campaign.revision,
      counts, outcomes, page, channel: campaign.channel ?? "direct",
      audienceCount: campaign.snapshot.length, broadcastId: campaign.broadcast?.id,
      broadcastIssue: campaign.broadcast?.issue, dispatchStarted: Boolean(campaign.broadcast?.dispatchStartedAt),
      held: campaign.status === "queued" && campaign.liveApproved !== true, resumeAt: campaign.resumeAt, pages: Math.max(1, Math.ceil(recorded / limit)),
    });
  }
  const [items, testRecipients] = await Promise.all([
    EmailCampaign.find({}).select("subject status updatedAt queuedBy").sort({ updatedAt: -1 }).limit(100).lean(),
    EmailTestRecipient.find({}).select("_id").sort({ _id: 1 }).lean<{ _id: string }[]>(),
  ]);
  const sender = senderConfiguration();
  return json({
    items, available: deliveryAvailable(), broadcastAvailable: broadcastAvailable(), gmailAvailable: gmailExportAvailable(),
    testMode: testDeliveryMode(), testRecipients: testRecipients.map(recipient => recipient._id),
    sender: sender ? { from: sender.from, replyTo: sender.replyTo } : null,
  });
}

export async function POST(request: Request) {
  const actor = await admin();
  if (!actor) return failure("unauthorized", 403);
  if (request.headers.get("origin") !== new URL(request.url).origin) return failure("unauthorized", 403);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return failure("invalid-input");
  await connectMongoDB();

  try {
    if (body.action === "import-newsletter") {
      if (body.consentConfirmed !== true) return failure("newsletter-consent");
      const imported = parseNewsletterImport(body.contacts);
      if (!imported) return failure("newsletter-import-limit");
      const { emails, invalid, duplicates } = imported;
      if (!emails.length) return failure("newsletter-no-valid-addresses");
      const importedAt = new Date();
      const saved = await EmailNewsletterContact.bulkWrite(emails.map(email => ({
        updateOne: {
          filter: { _id: email },
          update: { $setOnInsert: { importedAt, importedBy: actor.email } },
          upsert: true,
        },
      })), { ordered: false });
      const counts = { added: saved.upsertedCount, skipped: duplicates + saved.matchedCount, invalid };
      await logAdminAction({
        adminEmail: actor.email, action: "DELEGATE_EMAIL_NEWSLETTER_IMPORT",
        resourceType: "delegateEmail", details: counts,
      });
      return json(counts);
    }
    if (body.action === "add-test-recipient" || body.action === "remove-test-recipient") {
      const email = normalizeSingleEmail(body.email);
      if (!email) return failure("invalid-test-address");
      if (body.action === "add-test-recipient") {
        await EmailTestRecipient.updateOne({ _id: email }, { $setOnInsert: { _id: email } }, { upsert: true });
      } else {
        await EmailTestRecipient.deleteOne({ _id: email });
      }
      await logAdminAction({
        adminEmail: actor.email, action: body.action === "add-test-recipient" ? "DELEGATE_EMAIL_TEST_RECIPIENT_ADD" : "DELEGATE_EMAIL_TEST_RECIPIENT_REMOVE",
        resourceType: "delegateEmail",
      });
      return json({ ok: true });
    }
    if (body.action === "suppress") {
      const email = normalizeEmail(body.email);
      if (!email) return failure("invalid-input");
      await EmailPreference.updateOne({ _id: email }, { $set: { optOutAt: new Date(), subscribed: false } }, { upsert: true });
      await logAdminAction({ adminEmail: actor.email, action: "DELEGATE_EMAIL_OPT_OUT", resourceType: "delegateEmail" });
      return json({ ok: true });
    }
    if (body.action === "preview" || body.action === "save") {
      // The preview validates filters independently so admins can start with the audience.
      const draft = parseDraft(body.action === "preview" ? { ...body.draft, replyTo: undefined, subject: "Preview", html: "<p>Preview</p>", plain: "Preview" } : body.draft);
      if (!draft) return failure("invalid-input");
      if (body.action === "preview") {
        const audience = await loadAudience(draft.filters, draft.purpose);
        const { recipients, ...stats } = audience;
        const digest = audienceDigest(recipients);
        if (body.digest !== undefined && body.digest !== digest) return failure("audience-changed", 409);
        const requestedPage = body.page ?? 1;
        if (!Number.isSafeInteger(requestedPage) || requestedPage < 1) return failure("invalid-input");
        const pages = Math.max(1, Math.ceil(recipients.length / previewPageSize));
        const page = Math.min(requestedPage, pages);
        const start = (page - 1) * previewPageSize;
        return json({
          ...stats, sendable: recipients.length, digest, page, pages,
          emails: recipients.slice(start, start + previewPageSize).map(row => row.email),
        });
      }
      if (!body.id) {
        const campaign = await EmailCampaign.create({ ...draft, actor: actor.email });
        return json({ id: campaign.id });
      }
      if (!isValidObjectId(body.id) || !Number.isInteger(body.revision)) return failure("invalid-input");
      const saved = await EmailCampaign.updateOne({ _id: body.id, revision: body.revision, status: "draft" }, {
        $set: draft, $inc: { revision: 1 }, $unset: { testedRevision: "", ...(!draft.replyTo && { replyTo: "" }) },
      });
      return saved.modifiedCount ? json({ id: body.id }) : failure("changed", 409);
    }

    if (!isValidObjectId(body.id)) return failure("invalid-id");
    const campaign = await EmailCampaign.findById(body.id).lean<Campaign>();
    if (!campaign) return failure("not-found", 404);
    if (body.action === "gmail-download") {
      if (!gmailExportAvailable()) return failure("gmail-disabled", 503);
      if (campaign.channel !== "gmail" || campaign.status !== "exported") return failure("changed", 409);
      const audience = await loadAudience(campaign.filters, campaign.purpose);
      const current = new Set(audience.recipients.map(row => row.email));
      const recipients = campaign.snapshot.filter(row => current.has(row.email));
      if (!recipients.length) return failure("no-recipients", 409);
      await logAdminAction({
        adminEmail: actor.email, action: "DELEGATE_EMAIL_GMAIL_DOWNLOAD", resourceType: "delegateEmail",
        resourceId: String(campaign._id), details: { recipients: recipients.length },
      });
      return json({ csv: recipientCsv(recipients, true) });
    }
    if (body.action === "cancel") {
      const result = await EmailCampaign.updateOne({
        _id: campaign._id, status: "queued", "broadcast.dispatchStartedAt": { $exists: false },
      }, {
        $set: { status: "cancelled", cancelledBy: actor.email },
      });
      if (!result.modifiedCount) return failure("changed", 409);
      await EmailDelivery.updateMany({
        campaign: campaign._id, status: "pending", attempts: 0,
      }, { $set: { status: "skipped", reason: "cancelled" } });
      await EmailDelivery.updateMany({
        campaign: campaign._id, status: "pending", attempts: { $gt: 0 },
      }, { $set: { status: "review", reason: "provider-unconfirmed" } });
      await logAdminAction({ adminEmail: actor.email, action: "DELEGATE_EMAIL_CANCEL", resourceType: "delegateEmail", resourceId: String(campaign._id) });
      return json({ ok: true });
    }
    if (campaign.status !== "draft" || body.revision !== campaign.revision) return failure("changed", 409);
    if (body.action === "test") {
      const mode = testDeliveryMode();
      if (mode === "disabled") return failure("test-disabled", 503);
      const email = normalizeSingleEmail(body.email);
      if (!email || !await EmailTestRecipient.exists({ _id: email })) return failure("test-inbox", 403);
      await sendEmail({ draft: campaignDraft(campaign), email, firstName: "Alex", idempotencyKey: randomUUID(), test: true });
      await logAdminAction({
        adminEmail: actor.email, action: "DELEGATE_EMAIL_TEST", resourceType: "delegateEmail",
        resourceId: String(campaign._id), details: { mode },
      });
      if (mode === "simulated") return json({ ok: true, simulated: true });
      const tested = await EmailCampaign.updateOne({ _id: campaign._id, status: "draft", revision: campaign.revision }, { $set: { testedRevision: campaign.revision } });
      return tested.matchedCount ? json({ ok: true, simulated: false }) : failure("changed", 409);
    }
    if (body.action === "queue") {
      const channel: DeliveryChannel | undefined = body.channel ?? "direct";
      if (campaign.replyTo && channel !== "direct") return failure("reply-to-direct", 409);
      if (channel === "broadcast") {
        if (!broadcastAvailable()) return failure("broadcast-disabled", 503);
        if (!broadcastDraftIsSupported(campaign)) return failure("broadcast-draft", 409);
      } else if (channel === "gmail") {
        if (!gmailExportAvailable()) return failure("gmail-disabled", 503);
      } else if (channel !== "direct") {
        return failure("invalid-input");
      } else if (!deliveryAvailable()) {
        return failure("delivery-disabled", 503);
      }
      if (channel !== "gmail" && campaign.testedRevision !== campaign.revision) return failure("test-required", 409);
      const audience = await loadAudience(campaign.filters, campaign.purpose);
      if (!audience.recipients.length) return failure("no-recipients", 409);
      const max = channel === "broadcast" ? broadcastLimit : channel === "gmail" ? 1500 : 5000;
      if (audience.recipients.length > max) return failure("too-many", 409);
      if (body.digest !== audienceDigest(audience.recipients)) return failure("audience-changed", 409);
      const update = await EmailCampaign.updateOne({ _id: campaign._id, status: "draft", revision: campaign.revision }, {
        $set: {
          status: channel === "gmail" ? "exported" : "queued", channel,
          liveApproved: channel !== "gmail", snapshot: audience.recipients, queuedAt: new Date(), queuedBy: actor.email,
        },
      });
      if (!update.modifiedCount) return failure("changed", 409);
      await logAdminAction({
        adminEmail: actor.email, action: "DELEGATE_EMAIL_QUEUE", resourceType: "delegateEmail",
        resourceId: String(campaign._id), details: { recipients: audience.recipients.length, purpose: campaign.purpose, channel },
      });
      return json({ ok: true });
    }
    return failure("invalid-input");
  } catch {
    return failure("operation-failed", 500);
  }
}
