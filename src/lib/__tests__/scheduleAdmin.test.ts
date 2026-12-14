import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTranslator } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import en from "../../../messages/en-CA.json";
import fr from "../../../messages/fr-CA.json";
import { saveScheduleEvent } from "../../app/[locale]/admin/schedule/actions";
import V2Schedule from "../../app/components/v2/Schedule/V2Schedule";
import { SCHEDULE_EDIT_FIELDS } from "../scheduleEditFields";

const mocks = vi.hoisted(() => ({
  session: vi.fn(), write: vi.fn(), read: vi.fn(), audit: vi.fn(), tag: vi.fn(), path: vi.fn(),
}));
vi.mock("@/lib/auth0", () => ({ auth0: { getSession: mocks.session } }));
vi.mock("@/lib/scheduleEdits", () => ({ writeScheduleEdit: mocks.write, getPublicScheduleEdits: mocks.read }));
vi.mock("@/lib/adminAuditLogger", () => ({ logAdminAction: mocks.audit }));
vi.mock("@/app/components/v2/Schedule/scheduleProgram", () => import("../../app/components/v2/Schedule/scheduleProgram"));
vi.mock("@/lib/schedule", () => import("../schedule"));
vi.mock("@/lib/scheduleEditFields", () => import("../scheduleEditFields"));
vi.mock("@/lib/speakerTalk", () => import("../speakerTalk"));
vi.mock("next/cache", () => ({ updateTag: mocks.tag, revalidatePath: mocks.path }));
vi.mock("@/i18n/navigation", () => ({ Link: () => null }));
vi.mock("@/lib/speakers", () => ({
  getPublishedSpeakers: async () => [{ name: "Ivan Wanis Ruiz", talk: "Stop Being Boring", abstract: "Why safe talks fade." }],
}));
vi.mock("next-intl/server", () => ({
  getTranslations: async ({ locale, namespace }: { locale: string; namespace: "V2.schedule" }) =>
    createTranslator({ locale, namespace, messages: locale === "fr-CA" ? fr : en }),
}));

function form(overrides: Record<string, string> = {}) {
  const data = new FormData();
  data.set("id", "thursday-ivan");
  data.set("revision", "0");
  for (const field of SCHEDULE_EDIT_FIELDS) data.set(field, "");
  for (const [key, value] of Object.entries(overrides)) data.set(key, value);
  return data;
}

async function publicSchedule(locale: string) {
  const html = renderToStaticMarkup(await V2Schedule({ locale, requestedDay: "thursday" }));
  const encoded = html.match(/href="data:text\/calendar;charset=utf-8,([^"]+)"/)?.[1] ?? "";
  return { html, calendar: decodeURIComponent(encoded).replaceAll("\r\n ", "") };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.session.mockResolvedValue({ user: { email: "admin@example.com", "cusec/roles": ["Admin"] } });
  mocks.write.mockResolvedValue(true);
  mocks.read.mockResolvedValue({});
});

describe("public schedule administration", () => {
  it("rejects signed-out users and volunteers before writing", async () => {
    for (const session of [null, { user: { email: "staff@example.com", "cusec/roles": ["Volunteer"] } }]) {
      mocks.session.mockResolvedValue(session);
      expect(await saveScheduleEvent(form())).toEqual({ status: "forbidden" });
    }
    expect(mocks.write).not.toHaveBeenCalled();
  });

  it("rejects unknown sessions, malformed revisions, and invalid times", async () => {
    for (const [field, value] of [["id", "legacy-event"], ["revision", "-1"], ["startTime", "24:00"], ["startTime", "11:05"]]) {
      expect(await saveScheduleEvent(form({ [field]: value }))).toEqual({ status: "invalid" });
    }
    expect(mocks.write).not.toHaveBeenCalled();
  });

  it("saves and audits a localized edit, then updates both schedule views and their calendar exports", async () => {
    const original = await publicSchedule("en-CA");
    expect(original.calendar).toContain("UID:2027-01-07-595-A-2@cusec.net");

    const result = await saveScheduleEvent(form({
      startTime: "10:00", titleEn: "Updated keynote", titleFr: "Conférence mise à jour",
      locationEn: "Main room", locationFr: "Salle principale",
    }));
    expect(result).toEqual({ status: "saved", revision: 1 });
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ resourceId: "thursday-ivan" }));
    expect(mocks.tag).toHaveBeenCalledWith("schedule-edits");
    expect(mocks.path).toHaveBeenCalledWith("/[locale]/schedule", "page");
    const [id, revision, fields] = mocks.write.mock.calls[0];
    expect([id, revision]).toEqual(["thursday-ivan", 0]);
    mocks.read.mockResolvedValue({ [id]: { revision: 1, fields } });

    for (const [locale, title, location, byline] of [
      ["en-CA", "Updated keynote", "Main room", "By: Ivan Wanis Ruiz"],
      ["fr-CA", "Conférence mise à jour", "Salle principale", "Par : Ivan Wanis Ruiz"],
    ]) {
      const description = "Why safe talks fade.";
      const { html, calendar } = await publicSchedule(locale);
      expect(html).toContain(title);
      expect(html).toContain(location);
      expect(html).toContain(byline);
      expect(html).toContain(description);
      expect(calendar).toContain("UID:2027-01-07-595-A-2@cusec.net\r\n");
      expect(calendar).toContain("DTSTART:20270107T150000Z\r\nDTEND:20270107T160500Z");
      expect(calendar).toContain(`SUMMARY:${title}\r\nDESCRIPTION:${byline}\\n\\n${description}\r\nLOCATION:${location}`);
      expect(calendar.match(/BEGIN:VEVENT/g)).toHaveLength(original.calendar.match(/BEGIN:VEVENT/g)?.length ?? 0);
    }
  });

  it("reports a stale edit without invalidating the published schedule", async () => {
    mocks.write.mockResolvedValue(false);
    expect(await saveScheduleEvent(form({ revision: "1" }))).toEqual({ status: "conflict" });
    expect(mocks.audit).not.toHaveBeenCalled();
    expect(mocks.tag).not.toHaveBeenCalled();
    expect(mocks.path).not.toHaveBeenCalled();
  });
});
