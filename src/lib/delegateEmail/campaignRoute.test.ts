import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultDraft } from "./contracts";

const mock = vi.hoisted(() => ({
  session: vi.fn(), loadAudience: vi.fn(), deliveryAvailable: vi.fn(),
  findById: vi.fn(), update: vi.fn(), audit: vi.fn(), sendEmail: vi.fn(),
  testDeliveryMode: vi.fn(), testRecipientExists: vi.fn(), addTestRecipient: vi.fn(),
  broadcastAvailable: vi.fn(), importContacts: vi.fn(),
}));

vi.mock("@/lib/auth0", () => ({ auth0: { getSession: mock.session } }));
vi.mock("@/lib/mongodb", () => ({ default: vi.fn() }));
vi.mock("@/lib/adminAuditLogger", () => ({ logAdminAction: mock.audit }));
vi.mock("@/lib/delegateEmail/audience", () => ({ loadAudience: mock.loadAudience }));
vi.mock("./audience", () => ({ loadAudience: mock.loadAudience }));
vi.mock("@/lib/delegateEmail/models", () => ({
  EmailCampaign: { findById: mock.findById, updateOne: mock.update },
  EmailTestRecipient: { exists: mock.testRecipientExists, updateOne: mock.addTestRecipient },
  EmailNewsletterContact: { bulkWrite: mock.importContacts },
}));
vi.mock("@/lib/delegateEmail/message", async () => ({
  ...await import("./message"),
  deliveryAvailable: mock.deliveryAvailable,
  testDeliveryMode: mock.testDeliveryMode,
  sendEmail: mock.sendEmail,
}));
vi.mock("@/lib/delegateEmail/campaigns", () => import("./campaigns"));
vi.mock("@/lib/delegateEmail/contracts", () => import("./contracts"));
vi.mock("@/lib/delegateEmail/newsletter", () => import("./newsletter"));
vi.mock("@/lib/delegateEmail/campaignFiles", () => import("./campaignFiles"));
vi.mock("@/lib/delegateEmail/broadcast", async () => ({ ...await import("./broadcast"), broadcastAvailable: mock.broadcastAvailable }));
vi.mock("@/lib/institutions", () => import("../institutions"));
vi.mock("@/lib/ticketWizardOptions", () => import("../ticketWizardOptions"));

import { POST } from "../../app/api/admin/delegate-email/route";
import { audienceDigest } from "./campaigns";

const id = "665f51db7c9278b193ef9131";
const origin = "https://cusec.example.test";
const recipients = [{ email: "one@example.test", firstName: "Alex" }];
const request = (body: Record<string, unknown>, requestOrigin = origin) => new Request(`${origin}/api/admin/delegate-email`, {
  method: "POST", headers: { Origin: requestOrigin, "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
const makeRequest = (digest: string, requestOrigin = origin) => request({ action: "queue", id, revision: 2, digest }, requestOrigin);

describe("delegate campaign confirmation", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mock.session.mockResolvedValue({ user: { email: "staff@cusec.net", "cusec/roles": ["Admin"] } });
    mock.findById.mockReturnValue({ lean: async () => ({
      ...defaultDraft, _id: id, status: "draft", revision: 2, testedRevision: 2, snapshot: [],
    }) });
    mock.deliveryAvailable.mockReturnValue(true);
    mock.testDeliveryMode.mockReturnValue("email");
    mock.loadAudience.mockResolvedValue({ recipients });
  });

  it("rejects non-admin and cross-origin mutations before querying data", async () => {
    expect((await POST(makeRequest("", "https://other.example.test"))).status).toBe(403);
    mock.session.mockResolvedValue({ user: { email: "staff@cusec.net", "cusec/roles": ["Volunteer"] } });
    expect((await POST(makeRequest(""))).status).toBe(403);
    expect(mock.findById).not.toHaveBeenCalled();
  });

  it("clears a reply-to override when the draft field is blank and requires a fresh test", async () => {
    mock.update.mockResolvedValue({ modifiedCount: 1 });
    const draft = { ...defaultDraft, subject: "Update", html: "<p>Hello</p>", plain: "Hello", replyTo: "" };
    expect((await POST(request({ action: "save", id, revision: 2, draft }))).status).toBe(200);
    expect(mock.update).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      $unset: { testedRevision: "", replyTo: "" },
    }));
  });

  it("blocks unsupported delivery channels when a custom reply address is set", async () => {
    mock.findById.mockReturnValue({ lean: async () => ({
      ...defaultDraft, status: "draft", revision: 2, testedRevision: 2, replyTo: "events@cusec.net",
    }) });
    for (const channel of ["gmail", "broadcast"]) {
      const response = await POST(request({ action: "queue", id, revision: 2, channel }));
      expect(await response.json()).toEqual({ error: "reply-to-direct" });
    }
    expect(mock.update).not.toHaveBeenCalled();
  });

  it("requires the current audience to match the reviewed recipients", async () => {
    const response = await POST(makeRequest(audienceDigest([])));
    expect(await response.json()).toEqual({ error: "audience-changed" });
    expect(mock.update).not.toHaveBeenCalled();
  });

  it("requires consent confirmation and inserts contacts without updating existing records", async () => {
    const body = { action: "import-newsletter", contacts: "A@example.test\na@example.test\nb@example.test\ninvalid" };
    expect((await POST(request(body))).status).toBe(400);
    expect(mock.importContacts).not.toHaveBeenCalled();

    mock.importContacts.mockResolvedValue({ upsertedCount: 1, matchedCount: 1 });
    const response = await POST(request({ ...body, consentConfirmed: true }));
    expect(await response.json()).toEqual({ added: 1, skipped: 2, invalid: 1 });
    expect(mock.importContacts).toHaveBeenCalledWith(["a@example.test", "b@example.test"].map(email => ({
      updateOne: {
        filter: { _id: email },
        update: { $setOnInsert: { importedAt: expect.any(Date), importedBy: "staff@cusec.net" } },
        upsert: true,
      },
    })), { ordered: false });
    expect(mock.sendEmail).not.toHaveBeenCalled();
  });

  it("previews all eligible addresses in pages tied to the reviewed audience", async () => {
    const audience = Array.from({ length: 27 }, (_, index) => ({
      email: `recipient-${index}@example.test`,
      firstName: "Alex",
    }));
    mock.loadAudience.mockResolvedValue({ recipients: audience });
    const draft = {
      ...defaultDraft, filters: { ...defaultDraft.filters, province: "ON", schools: ["uottawa"] },
    };
    const query = { action: "preview", draft };
    const first = await POST(request(query));
    const preview = await first.json();
    expect(preview).toMatchObject({ sendable: 27, page: 1, pages: 2, digest: audienceDigest(audience) });
    expect(preview.emails).toEqual(audience.slice(0, 25).map(recipient => recipient.email));
    expect(mock.loadAudience).toHaveBeenCalledWith(draft.filters, draft.purpose);
    const next = await POST(request({ ...query, digest: preview.digest, page: 2 }));
    expect(await next.json()).toMatchObject({
      page: 2, emails: ["recipient-25@example.test", "recipient-26@example.test"],
    });
    mock.loadAudience.mockResolvedValue({ recipients: audience.slice(1) });
    const changed = await POST(request({ ...query, digest: preview.digest, page: 2 }));
    expect(changed.status).toBe(409);
    expect(await changed.json()).toEqual({ error: "audience-changed" });
    expect(mock.sendEmail).not.toHaveBeenCalled();
    expect(mock.update).not.toHaveBeenCalled();
  });

  it("queues atomically and lets only one confirmation win", async () => {
    mock.update.mockResolvedValueOnce({ modifiedCount: 1 }).mockResolvedValueOnce({ modifiedCount: 0 });
    const results = await Promise.all([
      POST(makeRequest(audienceDigest(recipients))), POST(makeRequest(audienceDigest(recipients))),
    ]);
    expect(results.map(result => result.status).sort()).toEqual([200, 409]);
    expect(mock.update).toHaveBeenCalledWith({ _id: id, status: "draft", revision: 2 }, {
      $set: expect.objectContaining({ status: "queued", liveApproved: true, snapshot: recipients }),
    });
    expect(mock.audit).toHaveBeenCalledTimes(1);
    expect(mock.sendEmail).not.toHaveBeenCalled();
  });

  it("adds only one valid address to the separate test list", async () => {
    const invalid = await POST(request({ action: "add-test-recipient", email: "one,two@example.test" }));
    expect(invalid.status).toBe(400);
    expect(mock.addTestRecipient).not.toHaveBeenCalled();
    const valid = await POST(request({ action: "add-test-recipient", email: " Tester@Example.Test " }));
    expect(valid.status).toBe(200);
    expect(mock.addTestRecipient).toHaveBeenCalledWith(
      { _id: "tester@example.test" }, { $setOnInsert: { _id: "tester@example.test" } }, { upsert: true },
    );
    expect(mock.sendEmail).not.toHaveBeenCalled();
  });

  it("sends a test to exactly the saved address without resolving the delegate audience", async () => {
    mock.deliveryAvailable.mockReturnValue(false);
    mock.testRecipientExists.mockResolvedValue({ _id: "tester@example.test" });
    mock.update.mockResolvedValue({ matchedCount: 1 });
    const response = await POST(request({ action: "test", id, revision: 2, email: "tester@example.test" }));
    expect(response.status).toBe(200);
    expect(mock.testRecipientExists).toHaveBeenCalledWith({ _id: "tester@example.test" });
    expect(mock.sendEmail).toHaveBeenCalledOnce();
    expect(mock.sendEmail).toHaveBeenCalledWith(expect.objectContaining({ email: "tester@example.test", test: true }));
    expect(mock.loadAudience).not.toHaveBeenCalled();
  });

  it("rejects unsaved recipients, and the test flag gates even saved recipients", async () => {
    mock.testRecipientExists.mockResolvedValue(null);
    const body = { action: "test", id, revision: 2, email: "one@example.test" };
    expect((await POST(request(body))).status).toBe(403);
    mock.testRecipientExists.mockResolvedValue({ _id: body.email });
    mock.testDeliveryMode.mockReturnValue("disabled");
    expect((await POST(request(body))).status).toBe(503);
    expect(mock.sendEmail).not.toHaveBeenCalled();
  });

  it("cannot queue live mail with only simulation enabled", async () => {
    mock.testDeliveryMode.mockReturnValue("simulated");
    mock.deliveryAvailable.mockReturnValue(false);
    mock.testRecipientExists.mockResolvedValue({ _id: "tester@example.test" });
    const simulation = await POST(request({ action: "test", id, revision: 2, email: "tester@example.test" }));
    expect(await simulation.json()).toEqual({ ok: true, simulated: true });
    expect((await POST(makeRequest(audienceDigest(recipients)))).status).toBe(503);
    expect(mock.update).not.toHaveBeenCalled();
    expect(mock.loadAudience).not.toHaveBeenCalled();
  });

  it("locks a Gmail export without a Resend test and never submits delivery", async () => {
    vi.stubEnv("DELEGATE_EMAIL_GMAIL_EXPORT_ENABLED", "true");
    try {
      mock.findById.mockReturnValue({ lean: async () => ({
        ...defaultDraft, _id: id, status: "draft", revision: 2, snapshot: [],
      }) });
      mock.update.mockResolvedValue({ modifiedCount: 1 });
      const result = await POST(request({ action: "queue", id, revision: 2, digest: audienceDigest(recipients), channel: "gmail" }));
      expect(result.status).toBe(200);
      expect(mock.update).toHaveBeenCalledWith({ _id: id, status: "draft", revision: 2 }, {
        $set: expect.objectContaining({ status: "exported", channel: "gmail", liveApproved: false }),
      });
      expect(mock.sendEmail).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("rechecks CSV downloads and never adds people outside the approved Gmail snapshot", async () => {
    vi.stubEnv("DELEGATE_EMAIL_GMAIL_EXPORT_ENABLED", "true");
    try {
      mock.findById.mockReturnValue({ lean: async () => ({
        ...defaultDraft, _id: id, status: "exported", channel: "gmail", snapshot: [
          ...recipients, { email: "optedout@example.test", firstName: "Opted out" },
        ],
      }) });
      mock.loadAudience.mockResolvedValue({ recipients: [...recipients, { email: "new@example.test", firstName: "New" }] });
      const result = await POST(request({ action: "gmail-download", id }));
      expect(await result.json()).toEqual({ csv: 'Email,FirstName\r\n"one@example.test","Alex"\r\n' });
      expect(mock.sendEmail).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("approves Broadcast separately from individual delivery and rejects unsupported CID attachments", async () => {
    mock.broadcastAvailable.mockReturnValue(true);
    mock.deliveryAvailable.mockReturnValue(false);
    mock.update.mockResolvedValue({ modifiedCount: 1 });
    const approval = { action: "queue", id, revision: 2, digest: audienceDigest(recipients), channel: "broadcast" };
    expect((await POST(request(approval))).status).toBe(200);
    expect(mock.update).toHaveBeenCalledWith({ _id: id, status: "draft", revision: 2 }, {
      $set: expect.objectContaining({ status: "queued", channel: "broadcast", liveApproved: true }),
    });
    mock.findById.mockReturnValue({ lean: async () => ({
      ...defaultDraft, html: '<img src="cid:logo">', _id: id, status: "draft", revision: 2, testedRevision: 2, snapshot: [],
    }) });
    expect((await POST(request(approval))).status).toBe(409);
    expect(mock.sendEmail).not.toHaveBeenCalled();
  });
});
