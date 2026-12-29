import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultDraft } from "./contracts";

const mock = vi.hoisted(() => ({
  pending: vi.fn(), updateDelivery: vi.fn(), claim: vi.fn(), complete: vi.fn(),
  send: vi.fn(), audience: vi.fn(), campaign: vi.fn(),
  broadcastAvailable: vi.fn(), getImport: vi.fn(), segmentContacts: vi.fn(),
  sendBroadcast: vi.fn(), getBroadcast: vi.fn(),
}));

vi.mock("node:timers/promises", () => ({ setTimeout: vi.fn() }));
vi.mock("@/lib/mongodb", () => ({ default: vi.fn() }));
vi.mock("@/lib/institutions", () => import("../institutions"));
vi.mock("@/lib/ticketWizardOptions", () => import("../ticketWizardOptions"));
vi.mock("./audience", () => ({ loadAudience: mock.audience }));
vi.mock("./message", async (importOriginal) => ({
  ...await importOriginal<typeof import("./message")>(),
  deliveryAvailable: () => true, sendEmail: mock.send,
}));
vi.mock("./broadcast", () => ({
  broadcastAvailable: mock.broadcastAvailable, BroadcastError: Error, getImport: mock.getImport,
  segmentContacts: mock.segmentContacts, sendBroadcast: mock.sendBroadcast, getBroadcast: mock.getBroadcast,
}));
vi.mock("./models", () => ({
  EmailWorker: { updateOne: vi.fn(), findOneAndUpdate: () => ({ token: "lock" }) },
  EmailCampaign: {
    find: () => ({ select: () => ({ lean: async () => [] }) }),
    findOne: () => ({ sort: () => ({ lean: mock.campaign }) }),
    exists: () => true, updateOne: mock.complete,
  },
  EmailDelivery: {
    bulkWrite: vi.fn(), updateOne: mock.updateDelivery,
    findOneAndUpdate: () => ({ lean: mock.claim }), exists: mock.pending,
  },
}));

import { runDeliveryBatch } from "./campaigns";
import { ProviderError } from "./message";

const row = { _id: "delivery", email: "one@example.test", firstName: "Alex", attempts: 0 };

describe("delegate email worker", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mock.claim.mockResolvedValueOnce(row).mockResolvedValue(null);
    mock.audience.mockResolvedValue({ recipients: [row] });
    mock.send.mockResolvedValue("accepted-id");
    mock.campaign.mockResolvedValue({
      ...defaultDraft, _id: "campaign", snapshot: [{ email: row.email, firstName: row.firstName }],
      purpose: "logistics", filters: { ...defaultDraft.filters, ticket: "confirmed" },
    });
  });

  it("records provider acceptance against the leased delivery and completes the campaign", async () => {
    expect(await runDeliveryBatch()).toEqual({ status: "complete", processed: 1 });
    expect(mock.send).toHaveBeenCalledWith(expect.objectContaining({
      email: row.email, idempotencyKey: "delivery", unsubscribeReference: "campaign.0",
    }));
    expect(mock.updateDelivery).toHaveBeenLastCalledWith(expect.objectContaining({
      _id: row._id, status: "sending", lease: expect.any(String),
    }), { $set: { status: "accepted", providerId: "accepted-id" }, $unset: { reason: "" } });
    expect(mock.complete).toHaveBeenCalledTimes(1);
  });

  it("skips an address that opted out after the audience was approved", async () => {
    mock.audience.mockResolvedValue({ recipients: [] });
    await runDeliveryBatch();
    expect(mock.send).not.toHaveBeenCalled();
    expect(mock.updateDelivery).toHaveBeenCalledWith(expect.anything(), {
      $set: { status: "skipped", reason: "eligibility-changed" },
    });
  });

  it("sends no duplicate when provider acceptance is uncertain beyond its retry window", async () => {
    mock.claim.mockReset().mockResolvedValueOnce({ ...row, firstAttempt: new Date(Date.now() - 24 * 3_600_000) }).mockResolvedValue(null);
    await runDeliveryBatch();
    expect(mock.send).not.toHaveBeenCalled();
    expect(mock.updateDelivery).toHaveBeenCalledWith(expect.anything(), {
      $set: { status: "review", reason: "retry-window-expired" },
    });
  });

  it("backs off after a known rate rejection and keeps the recipient pending", async () => {
    const now = new Date("2026-12-29T23:00:00Z");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(now);
    try {
      mock.send.mockRejectedValue(new ProviderError(429, 180_000, "rate_limit_exceeded"));
      const resumeAt = new Date("2026-12-29T23:03:00Z");
      expect(await runDeliveryBatch()).toMatchObject({ status: "rate-limited", limit: "rate_limit_exceeded" });
      expect(mock.send).toHaveBeenCalledTimes(1);
      expect(mock.updateDelivery).toHaveBeenLastCalledWith(expect.anything(), {
        $set: { status: "pending", reason: "rate_limit_exceeded", availableAt: resumeAt },
        $inc: { attempts: -1 },
        $unset: { firstAttempt: "" },
      });
      expect(mock.complete).toHaveBeenCalledWith(expect.anything(), { $set: { resumeAt, providerLimitStreak: 1 } });
    } finally {
      vi.useRealTimers();
    }
  });

  it("preserves a previous uncertain attempt when the retry is rejected", async () => {
    mock.claim.mockReset().mockResolvedValue({ ...row, firstAttempt: new Date(Date.now() - 120_000), attempts: 4 });
    mock.send.mockRejectedValue(new ProviderError(429, 0, "daily_quota_exceeded"));
    expect(await runDeliveryBatch()).toMatchObject({ status: "rate-limited", limit: "daily_quota_exceeded" });
    expect(mock.updateDelivery).toHaveBeenLastCalledWith(expect.anything(), {
      $set: { status: "pending", reason: "daily_quota_exceeded", availableAt: expect.any(Date) },
      $inc: { attempts: -1 },
    });
  });
});


describe("broadcast worker", () => {
  const campaign = {
    ...defaultDraft, _id: "campaign", channel: "broadcast",
    filters: { ...defaultDraft.filters, ticket: "confirmed" },
    snapshot: [{ email: row.email, firstName: row.firstName }],
    broadcast: { id: "broadcast-1", segmentId: "segment-1", importId: "import-1" },
  };

  beforeEach(() => {
    vi.resetAllMocks();
    mock.broadcastAvailable.mockReturnValue(true);
    mock.campaign.mockResolvedValue(campaign);
    mock.audience.mockResolvedValue({ recipients: campaign.snapshot });
    mock.getImport.mockResolvedValue({ status: "completed", counts: { failed: 0 } });
    mock.segmentContacts.mockResolvedValue([{ email: row.email, unsubscribed: false }]);
    mock.complete.mockResolvedValue({ modifiedCount: 1 });
    mock.sendBroadcast.mockResolvedValue("broadcast-1");
  });

  it("submits one approved segment and never calls the individual sender", async () => {
    expect(await runDeliveryBatch()).toEqual({ status: "submitted", processed: 1 });
    expect(mock.sendBroadcast).toHaveBeenCalledExactlyOnceWith("broadcast-1");
    expect(mock.send).not.toHaveBeenCalled();
  });

  it("stops a broadcast when a provider contact has opted out", async () => {
    mock.segmentContacts.mockResolvedValue([{ email: row.email, unsubscribed: true }]);
    expect(await runDeliveryBatch()).toEqual({ status: "review", processed: 0 });
    expect(mock.sendBroadcast).not.toHaveBeenCalled();
  });

  it("reconciles a saved submission without launching it twice", async () => {
    mock.campaign.mockResolvedValue({ ...campaign, broadcast: { ...campaign.broadcast, dispatchStartedAt: new Date() } });
    mock.getBroadcast.mockResolvedValue({ status: "queued" });
    expect(await runDeliveryBatch()).toEqual({ status: "submitted", processed: 1 });
    expect(mock.getBroadcast).toHaveBeenCalledExactlyOnceWith("broadcast-1");
    expect(mock.sendBroadcast).not.toHaveBeenCalled();
  });
});
