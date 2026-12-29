import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/mongodb", () => ({ default: vi.fn() }));
vi.mock("@/lib/models", () => ({}));
vi.mock("@/lib/institutions", () => import("../institutions"));
vi.mock("@/lib/ticketWizardOptions", () => import("../ticketWizardOptions"));

import { buildAudience } from "./audience";
import { createBroadcast, importRecipients } from "./broadcast";
import { recipientCsv } from "./campaignFiles";
import { defaultDraft } from "./contracts";
import { institutionMatchesProvince } from "../institutions";
import { deliveryAvailable, parseDraft, sendEmail, testDeliveryMode } from "./message";
import { parseNewsletterImport } from "./newsletter";

const now = new Date("2026-12-03T16:00:00Z");
const accounts = [
  { _id: "ottawa", email: "guest@example.test" },
  { _id: "buyer", email: "buyer@example.test" },
  { _id: "lead", email: "lead@example.test" },
  { _id: "out", email: "optout@example.test" },
];
const profiles = [
  { user: "ottawa", firstName: "Pat", school: "uottawa", resumePublicId: "upload", resumeRoast: false },
  { user: "buyer", school: "uottawa" },
  { user: "lead", school: "uottawa" },
  { user: "out", school: "uottawa" },
];
const preferences = [
  ...accounts.map(account => ({ _id: account.email, subscribed: true })),
].map(pref => pref._id === "optout@example.test" ? { ...pref, optOutAt: now } : pref);
const registeredTickets = [
  { linkedEmail: "guest@example.test", name: "Pat Delegate", isLinked: true },
  { linkedEmail: "buyer@example.test", name: "Taylor Buyer", isLinked: false },
];

function audience(overrides: Partial<Parameters<typeof buildAudience>[0]> = {}) {
  return buildAudience({
    accounts, profiles, preferences, registeredTickets,
    signups: new Map([["optout@example.test", "Opted out"]]),
    filters: { ...defaultDraft.filters, ticket: "prospective", headDelegate: true, province: "ON" },
    purpose: "promotion",
    ...overrides,
  });
}

describe("delegate audience", () => {
  it("adds newsletter contacts independently of the delegate filters and deduplicates addresses", () => {
    const result = audience({
      filters: { ...defaultDraft.filters, ticket: "confirmed", schools: ["uottawa"], source: "both" },
      newsletterEmails: ["GUEST@example.test", "updates@example.test", "optout@example.test", "blocked@example.test"],
      preferences: [...preferences, { _id: "blocked@example.test", blockedAt: now }],
    });
    expect(result.recipients).toEqual([
      { email: "buyer@example.test", firstName: "" },
      { email: "guest@example.test", firstName: "Pat" },
      { email: "updates@example.test", firstName: "" },
    ]);
    expect(result.reasons.suppressed).toBe(2);
  });

  it("counts an account address once when it also appears in the newsletter list", () => {
    const result = audience({
      filters: { ...defaultDraft.filters, source: "both" },
      accounts: [accounts[2]], preferences: [], signups: new Map(), registeredTickets: [],
      newsletterEmails: ["lead@example.test"],
    });
    expect(result.recipients).toEqual([{ email: "lead@example.test", firstName: "" }]);
    expect(result.matched).toBe(1);
  });

  it("supports newsletter-only promotions and keeps imported contacts out of logistics", () => {
    const input = {
      filters: { ...defaultDraft.filters, source: "newsletter" as const },
      newsletterEmails: ["updates@example.test"],
    };
    expect(audience(input).recipients.map(row => row.email)).toEqual(["updates@example.test"]);
    expect(audience({ ...input, purpose: "logistics" }).recipients.map(row => row.email))
      .toEqual(["buyer@example.test", "guest@example.test"]);
  });
  it("matches school locations by Canadian province and leaves unknown schools available without a province", () => {
    expect(institutionMatchesProvince("uottawa", "ON")).toBe(true);
    expect(institutionMatchesProvince("mcgill", "ON")).toBe(false);
    expect(institutionMatchesProvince("mcgill", "QC")).toBe(true);
    expect(institutionMatchesProvince("unknown-school", "ON")).toBe(false);
    expect(institutionMatchesProvince("unknown-school", "")).toBe(true);
  });

  it("includes a matching account without an opt-in and excludes confirmed tickets and opt-outs", () => {
    const result = audience({
      preferences: [{ _id: "optout@example.test", optOutAt: now }],
    });
    expect(result.recipients.map(row => row.email)).toEqual(["lead@example.test"]);
    expect(result.reasons.unknownTicket).toBe(0);
    expect(result.reasons.suppressed).toBe(1);
  });

  it("shows confirmed delegates using on-file purchase emails joined to their schools", () => {
    const result = audience({
      filters: { ...defaultDraft.filters, ticket: "confirmed", schools: ["carleton"], province: "ON" },
      accounts: [{ ...accounts[0], email: "login@example.test", linked_email: "GUEST@example.test" }, accounts[1]],
      profiles: [{ ...profiles[0], school: "carleton" }, profiles[1]],
    });
    expect(result.recipients).toEqual([{ email: "guest@example.test", firstName: "Pat" }]);
    expect(result.confirmedAccounts).toBe(2);
  });

  it("includes a stored purchase without an account in matching logistics and promotions", () => {
    const input = { accounts: [], profiles: [], registeredTickets: [registeredTickets[1]], purpose: "logistics" as const };
    expect(audience({ ...input, filters: defaultDraft.filters }).recipients)
      .toEqual([{ email: "buyer@example.test", firstName: "Taylor" }]);
    expect(audience({ ...input, filters: { ...defaultDraft.filters, schools: ["carleton"] } }).recipients).toEqual([]);
    expect(audience({
      ...input, preferences: [], purpose: "promotion", filters: { ...defaultDraft.filters, ticket: "confirmed" },
    }).recipients).toEqual([{ email: "buyer@example.test", firstName: "Taylor" }]);
  });

  it("withholds accounts with unresolved purchase aliases from no-ticket campaigns", () => {
    const result = audience({
      registeredTickets: [{ ...registeredTickets[0], studentEmail: "buyer@example.test" }],
    });
    expect(result.recipients.map(row => row.email)).toEqual(["lead@example.test"]);
    expect(result.reasons.unknownTicket).toBe(1);
  });

  it("recognizes a legacy linked alias and gives the attached account precedence over the buyer login", () => {
    const filters = { ...defaultDraft.filters, schools: ["carleton"] };
    const result = audience({
      accounts: [
        { _id: "buyer", email: "guest@example.test" },
        { _id: "ottawa", email: "login@example.test", linked_email: "alternate@example.test" },
      ],
      profiles: [{ ...profiles[0], school: "carleton" }],
      registeredTickets: [{ ...registeredTickets[0], studentEmail: "alternate@example.test" }],
      filters, purpose: "logistics",
    });
    expect(result.recipients).toEqual([{ email: "guest@example.test", firstName: "Pat" }]);
    expect(result.confirmedAccounts).toBe(1);
  });

  it("does not bring an inactive ticket holder back in as an unclaimed purchase", () => {
    expect(audience({
      accounts: [{ ...accounts[0], active: false }],
      registeredTickets: [registeredTickets[0]],
      filters: defaultDraft.filters, purpose: "logistics",
    }).recipients).toEqual([]);
  });

  it("separates resume uploads from Resume Roast opt-in", () => {
    const filters = { ...defaultDraft.filters, ticket: "confirmed" as const, resume: true };
    expect(audience({ filters }).recipients.map(row => row.email)).toEqual(["guest@example.test"]);
    expect(audience({ filters: { ...filters, resumeRoast: true } }).recipients).toEqual([]);
  });

  it("uses a currently verified alternate address for logistics and applies hard blocks", () => {
    const filters = { ...defaultDraft.filters, resume: true };
    const alternate = [{ ...accounts[0], email: "account@example.test", linked_email: "guest@example.test" }];
    expect(audience({ filters, accounts: alternate, purpose: "logistics", preferences: [] }).recipients)
      .toEqual([{ email: "guest@example.test", firstName: "Pat" }]);
    expect(audience({
      filters, accounts: alternate, purpose: "logistics",
      preferences: [{ _id: "guest@example.test", blockedAt: now }],
    }).recipients).toEqual([]);
  });
});

describe("newsletter imports", () => {
  it("accepts a one-column spreadsheet export and reports invalid and duplicate rows", () => {
    expect(parseNewsletterImport('\uFEFF"Email"\r\n"Fan@Example.test"\r\nfan@example.test\r\ninvalid,name\r\n'))
      .toEqual({ emails: ["fan@example.test"], duplicates: 1, invalid: 1 });
  });
});

describe("delegate message", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("validates structured filter options and locks logistics to confirmed delegates", () => {
    const draft = { ...defaultDraft, subject: "Check in", html: "<p>Hi</p>", plain: "Hi", purpose: "logistics" };
    expect(parseDraft(draft)?.filters.ticket).toBe("confirmed");
    expect(parseDraft({ ...draft, filters: { ...defaultDraft.filters, schools: ["unknown-school"] } })).toBeNull();
  });

  it("accepts a single optional reply address and rejects malformed addresses", () => {
    const draft = { ...defaultDraft, subject: "Check in", html: "<p>Hi</p>", plain: "Hi" };
    expect(parseDraft({ ...draft, replyTo: " Events@cusec.net " })?.replyTo).toBe("events@cusec.net");
    expect(parseDraft({ ...draft, replyTo: "" })?.replyTo).toBeUndefined();
    for (const replyTo of ["a@b.test,b@b.test", "Events <events@cusec.net>", "events@cusec.net\r\nBcc: other@cusec.net", 123]) {
      expect(parseDraft({ ...draft, replyTo })).toBeNull();
    }
  });

  it("sends only a labeled test when test delivery is enabled without live delivery", async () => {
    vi.stubEnv("DELEGATE_EMAIL_FAKE", "false");
    vi.stubEnv("DELEGATE_EMAIL_ENABLED", "false");
    vi.stubEnv("DELEGATE_EMAIL_TEST_ENABLED", "true");
    vi.stubEnv("DELEGATE_EMAIL_REPLY_TO", undefined);
    vi.stubEnv("DELEGATE_EMAIL_FROM", "CUSEC <news@cusec.net>");
    vi.stubEnv("DELEGATE_EMAIL_ORIGIN", "https://example.test");
    vi.stubEnv("DELEGATE_EMAIL_CONTACT", "CUSEC test sender");
    vi.stubEnv("DELEGATE_EMAIL_UNSUBSCRIBE_SECRET", "synthetic-secret-".repeat(4));
    vi.stubEnv("RESEND_API_KEY", "test-provider-key");
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ id: "provider-test" }));
    vi.stubGlobal("fetch", fetchMock);
    const message = {
      draft: { ...defaultDraft, subject: "CUSEC", html: "<p>{{greeting}}</p>", plain: "{{greeting}}" },
      email: "tester@example.test", firstName: "Alex", idempotencyKey: "isolated-test",
    };

    expect(testDeliveryMode()).toBe("email");
    expect(deliveryAvailable()).toBe(false);
    await expect(sendEmail(message)).rejects.toThrow("Email delivery is disabled");
    expect(fetchMock).not.toHaveBeenCalled();
    await expect(sendEmail({ ...message, test: true })).resolves.toBe("provider-test");
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({
      to: ["tester@example.test"], subject: "[TEST] CUSEC", reply_to: "chair@cusec.net", tags: [{ name: "delegate_test", value: "isolated-test" }],
    });
    fetchMock.mockResolvedValueOnce(Response.json({ name: "rate_limit_exceeded" }, {
      status: 429, headers: { "retry-after": "7", "ratelimit-reset": "9" },
    }));
    await expect(sendEmail({ ...message, test: true })).rejects.toMatchObject({
      status: 429, limit: "rate_limit_exceeded", retryAfterMs: 9000,
    });
  });

  it("renders both parts and signs the one-click URL using a stable provider key", async () => {
    vi.stubEnv("DELEGATE_EMAIL_FAKE", "false");
    vi.stubEnv("DELEGATE_EMAIL_ENABLED", "true");
    vi.stubEnv("DELEGATE_EMAIL_FROM", "CUSEC <news@cusec.net>");
    vi.stubEnv("DELEGATE_EMAIL_ORIGIN", "https://example.test");
    vi.stubEnv("DELEGATE_EMAIL_CONTACT", "CUSEC test sender");
    vi.stubEnv("DELEGATE_EMAIL_UNSUBSCRIBE_SECRET", "synthetic-secret-".repeat(4));
    vi.stubEnv("RESEND_API_KEY", "test-provider-key");
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ id: "provider-test" }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(sendEmail({
      draft: { ...defaultDraft, subject: "CUSEC", replyTo: "events@cusec.net", html: "<p>{{greeting}}</p>", plain: "{{greeting}}" },
      email: "guest@example.test", firstName: "<Pat>", idempotencyKey: "stable-test-key", unsubscribeReference: "campaign.0",
    })).resolves.toBe("provider-test");
    const [, options] = fetchMock.mock.calls[0];
    const payload = JSON.parse(String(options?.body));
    expect(options?.headers).toMatchObject({ "Idempotency-Key": "stable-test-key" });
    expect(payload.reply_to).toBe("events@cusec.net");
    expect(payload.html).toContain("Hi &lt;Pat&gt;,");
    expect(payload.text).toContain("Hi <Pat>,");
    expect(payload.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(payload.headers["List-Unsubscribe"]).toMatch(/ref=campaign\.0&sig=[\w-]{43}>$/);
  });
});

describe("campaign handoff formats", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("quotes CSV names and prevents spreadsheet formula evaluation", () => {
    expect(recipientCsv([
      { email: "one@example.test", firstName: 'Alex, "AJ"' },
      { email: "two@example.test", firstName: '=HYPERLINK("https://example.test")' },
    ], true)).toBe([
      "Email,FirstName",
      '"one@example.test","Alex, ""AJ"""',
      "\"two@example.test\",\"'=HYPERLINK(\"\"https://example.test\"\")\"",
      "",
    ].join("\r\n"));
  });

  it("imports only the approved contact fields and prepares an unsent Resend draft", async () => {
    vi.stubEnv("DELEGATE_EMAIL_FAKE", "false");
    vi.stubEnv("DELEGATE_EMAIL_BROADCAST_ENABLED", "true");
    vi.stubEnv("DELEGATE_EMAIL_BROADCAST_API_KEY", "test-management-key");
    vi.stubEnv("DELEGATE_EMAIL_WEBHOOK_SECRET", "whsec_test");
    vi.stubEnv("DELEGATE_EMAIL_FROM", "CUSEC <news@cusec.net>");
    vi.stubEnv("DELEGATE_EMAIL_ORIGIN", "https://example.test");
    vi.stubEnv("DELEGATE_EMAIL_CONTACT", "CUSEC test sender");
    vi.stubEnv("DELEGATE_EMAIL_UNSUBSCRIBE_SECRET", "synthetic-secret-".repeat(4));
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ id: "import-synthetic" }))
      .mockResolvedValueOnce(Response.json({ id: "broadcast-synthetic" }));
    vi.stubGlobal("fetch", fetchMock);

    await importRecipients("segment-synthetic", [{ email: "one@example.test", firstName: "Alex" }]);
    const form = fetchMock.mock.calls[0][1]?.body as FormData;
    expect(form.get("column_map")).toBe('{"email":"Email","first_name":"FirstName"}');
    expect(await (form.get("file") as File).text()).toBe('Email,FirstName\r\n"one@example.test","Alex"\r\n');
    expect(form.has("topics")).toBe(false);

    await createBroadcast("campaign-synthetic", {
      ...defaultDraft, subject: "CUSEC", html: "<body>{{greeting}}</body>", plain: "{{greeting}}",
    }, "segment-synthetic");
    const payload = JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
    expect(payload).toMatchObject({ send: false, segment_id: "segment-synthetic" });
    expect(payload.html).toContain("Hi {{{contact.first_name|there}}},");
    expect(payload.html).toContain("{{{RESEND_UNSUBSCRIBE_URL}}}");
    expect(payload.text).toContain("{{{RESEND_UNSUBSCRIBE_URL}}}");
  });
});
