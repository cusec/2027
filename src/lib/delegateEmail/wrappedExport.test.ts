import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ session: vi.fn(), connect: vi.fn(), data: vi.fn() }));
vi.mock("@/lib/auth0", () => ({ auth0: { getSession: mocks.session } }));
vi.mock("@/lib/mongodb", () => ({ default: mocks.connect }));
vi.mock("@/lib/delegateEmail/wrappedData", () => ({ loadWrappedData: mocks.data }));

import { GET } from "../../app/api/admin/wrapped-broadcast/route";
import { fixture } from "../../../cusec wrapped/recap-email/scripts/broadcast-fixture";

const request = (file: string) => new Request(`https://2027.cusec.net/api/admin/wrapped-broadcast?file=${file}`);

describe("production Wrapped downloads", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("VERCEL_ENV", "production");
    mocks.session.mockResolvedValue({ user: { email: "admin@example.test", "cusec/roles": ["Admin"] } });
    mocks.connect.mockResolvedValue({ connection: { name: "CUSEC2027", getClient: () => ({}) } });
    mocks.data.mockResolvedValue(fixture);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("rejects unsigned requests before reading the database", async () => {
    mocks.session.mockResolvedValue(null);
    const response = await GET(request("contacts"));
    expect(response.status).toBe(403);
    expect(mocks.connect).not.toHaveBeenCalled();
  });

  it("downloads a private CSV containing merged contacts and no suppressions", async () => {
    const response = await GET(request("contacts"));
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("Content-Disposition")).toContain("attachment");
    const csv = await response.text();
    expect(csv.match(/alex@example\.test/g)).toHaveLength(1);
    expect(csv).not.toContain("opted-out@example.test");
    expect(csv).toContain("wrapped_collectible_one");
    expect(csv).toContain("Cubear · Collected");
  });

  it("keeps account data out of preview deployments", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    expect((await GET(request("contacts"))).status).toBe(409);
    expect(mocks.data).not.toHaveBeenCalled();
  });

  it("exports a branded template with provider variables and no attendee data", async () => {
    vi.stubEnv("DELEGATE_EMAIL_CONTACT", "CUSEC");
    const response = await GET(request("html"));
    const html = await response.text();
    expect(html).toContain("{{{RESEND_UNSUBSCRIBE_URL}}}");
    expect(html).toContain("{{{contact.wrapped_balance|—}}}");
    expect(html).toContain("Your CUSEC Recapped!");
    expect(html).not.toContain("alex@example.test");
    expect(mocks.connect).not.toHaveBeenCalled();
  });
});
