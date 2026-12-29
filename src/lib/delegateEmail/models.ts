import mongoose, { Schema } from "mongoose";
import { audienceSources } from "./contracts";

const preferenceSchema = new Schema({
  _id: { type: String, required: true },
  subscribed: Boolean,
  consentAt: Date,
  consentSource: String,
  optOutAt: Date,
  blockedAt: Date,
  blockReason: String,
});

const testRecipientSchema = new Schema({
  _id: { type: String, required: true },
}, { timestamps: true });

const newsletterContactSchema = new Schema({
  _id: { type: String, required: true },
  importedAt: { type: Date, required: true },
  importedBy: { type: String, required: true },
});

const filters = {
  source: { type: String, enum: audienceSources },
  ticket: String,
  schools: [String],
  province: String,
  headDelegate: Boolean,
  resume: Boolean,
  resumeRoast: Boolean,
  attendeeTypes: [String],
  interests: [String],
};

const campaignSchema = new Schema({
  subject: { type: String, required: true },
  replyTo: String,
  html: { type: String, required: true },
  plain: { type: String, required: true },
  purpose: { type: String, enum: ["promotion", "logistics"], required: true },
  filters,
  actor: String,
  status: { type: String, enum: ["draft", "queued", "cancelled", "complete", "exported", "submitted", "review"], default: "draft" },
  revision: { type: Number, default: 1 },
  testedRevision: Number,
  queuedAt: Date,
  liveApproved: Boolean,
  channel: { type: String, enum: ["direct", "broadcast", "gmail"] },
  broadcast: {
    segmentId: String,
    importId: String,
    id: String,
    dispatchStartedAt: Date,
    issue: String,
  },
  queuedBy: String,
  cancelledBy: String,
  resumeAt: Date,
  providerLimitStreak: Number,
  snapshot: [{
    _id: false,
    email: String,
    firstName: String,
  }],
}, { timestamps: true });

const deliverySchema = new Schema({
  campaign: { type: Schema.Types.ObjectId, required: true },
  email: { type: String, required: true },
  firstName: String,
  status: { type: String, enum: ["pending", "sending", "accepted", "delivered", "bounced", "complained", "skipped", "failed", "review"], default: "pending" },
  attempts: { type: Number, default: 0 },
  firstAttempt: Date,
  availableAt: { type: Date, default: Date.now },
  lease: String,
  providerId: String,
  eventAt: Date,
  reason: String,
}, { timestamps: true });
deliverySchema.index({ campaign: 1, email: 1 }, { unique: true });
deliverySchema.index({ campaign: 1, status: 1, availableAt: 1 });
deliverySchema.index({ providerId: 1 }, { sparse: true, unique: true });

const workerSchema = new Schema({
  _id: { type: String, required: true },
  until: Date,
  token: String,
});

export const EmailTestRecipient = mongoose.models.DelegateEmailTestRecipient ?? mongoose.model("DelegateEmailTestRecipient", testRecipientSchema);
export const EmailNewsletterContact = mongoose.models.DelegateEmailNewsletterContact ?? mongoose.model("DelegateEmailNewsletterContact", newsletterContactSchema);
export const EmailPreference = mongoose.models.DelegateEmailPreference ?? mongoose.model("DelegateEmailPreference", preferenceSchema);
export const EmailCampaign = mongoose.models.DelegateEmailCampaign ?? mongoose.model("DelegateEmailCampaign", campaignSchema);
export const EmailDelivery = mongoose.models.DelegateEmailDelivery ?? mongoose.model("DelegateEmailDelivery", deliverySchema);
export const EmailWorker = mongoose.models.DelegateEmailWorker ?? mongoose.model("DelegateEmailWorker", workerSchema);
