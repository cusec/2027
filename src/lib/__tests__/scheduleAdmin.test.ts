import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

async function publicSchedule(locale: string, day = "thursday") {
  const html = renderToStaticMarkup(await V2Schedule({ locale, requestedDay: day }));
  const encoded = html.match(/href="data:text\/calendar;charset=utf-8,([^"]+)"/)?.[1] ?? "";
  return { html, calendar: decodeURIComponent(encoded).replaceAll("\r\n ", "") };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.setSystemTime(new Date("2027-01-07T05:00:00Z"));
  mocks.session.mockResolvedValue({ user: { email: "admin@example.com", "cusec/roles": ["Admin"] } });
  mocks.write.mockResolvedValue(true);
  mocks.read.mockResolvedValue({});
});

afterEach(() => {
  vi.useRealTimers();
});

describe("schedule downloads", () => {
  it.each(["en-CA", "fr-CA"])("opens all %s downloads at midnight Montréal time on opening day", async locale => {
    for (const day of ["thursday", "friday", "saturday"]) {
      vi.setSystemTime(new Date("2027-01-07T04:59:59.999Z"));
      const before = await publicSchedule(locale, day);
      expect(before.html).toContain('class="v2-schedule__event"');
      expect(before.html).not.toContain(`download="cusec-2027-${day}.ics"`);
      expect(before.calendar).toBe("");

      vi.setSystemTime(new Date("2027-01-07T05:00:00Z"));
      const opening = await publicSchedule(locale, day);
      expect(opening.html).toContain(`download="cusec-2027-${day}.ics"`);
      expect(opening.calendar).toContain("BEGIN:VEVENT");
    }
  });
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

  it("creates an event, moves and reclassifies it, then removes it from the schedule and calendar", async () => {
    expect(await saveScheduleEvent(form({ operation: "create" }))).toEqual({ status: "invalid" });
    const created = { operation: "create", day: "thursday", titleEn: "Synthetic workshop", titleFr: "Atelier fictif",
      startTime: "11:15", endTime: "12:00", color: "sea", placement: "hall", vip: "true" };
    expect(await saveScheduleEvent(form(created))).toEqual({ status: "saved", revision: 1 });
    const [id, , fields] = mocks.write.mock.calls[0];
    expect(id).toMatch(/^custom-/);
    mocks.read.mockResolvedValue({ [id]: { revision: 1, fields } });
    const initial = await publicSchedule("fr-CA");
    expect(initial.calendar).toContain(`UID:${id}@cusec.net`);
    expect(initial.calendar).toContain("SUMMARY:Atelier fictif");
    expect(initial.calendar).toContain("LOCATION:Salle Tangerine");

    expect(await saveScheduleEvent(form({ ...created, operation: "", id, revision: "1",
      day: "saturday", color: "white", placement: "rbc", descriptionEn: "A short panel." }))).toEqual({ status: "saved", revision: 2 });
    const [, , movedFields] = mocks.write.mock.calls[1];
    mocks.read.mockResolvedValue({ [id]: { revision: 2, fields: movedFields } });
    expect((await publicSchedule("en-CA")).html).not.toContain("Synthetic workshop");
    const moved = await publicSchedule("en-CA", "saturday");
    expect(moved.html).toContain('data-category="talks"');
    expect(moved.calendar).toContain(`UID:${id}@cusec.net`);
    expect(moved.calendar).toContain("LOCATION:RBC Blue Room");
    expect(moved.calendar).toContain("DESCRIPTION:A short panel.");

    expect(await saveScheduleEvent(form({ operation: "delete", id, revision: "2" }))).toEqual({ status: "saved", revision: 3 });
    expect(mocks.write).toHaveBeenLastCalledWith(id, 2, {}, true);
    mocks.read.mockResolvedValue({ [id]: { revision: 3, fields: {}, deleted: true } });
    expect((await publicSchedule("en-CA", "saturday")).calendar).not.toContain(id);
  });

  it("keeps other calendar UIDs stable when removing an original event", async () => {
    const original = await publicSchedule("en-CA");
    const id = "thursday-ivan";
    expect(await saveScheduleEvent(form({ operation: "delete", id }))).toEqual({ status: "saved", revision: 1 });
    mocks.read.mockResolvedValue({ [id]: { revision: 1, fields: {}, deleted: true } });
    const removed = await publicSchedule("en-CA");
    const uids = (calendar: string) => calendar.match(/^UID:.+$/gm);
    expect(uids(removed.calendar)).toEqual(uids(original.calendar)?.filter(uid => !uid.includes("2027-01-07-595-A-2")));
  });

  it("reports a stale edit without invalidating the published schedule", async () => {
    mocks.write.mockResolvedValue(false);
    expect(await saveScheduleEvent(form({ revision: "1" }))).toEqual({ status: "conflict" });
    expect(mocks.audit).not.toHaveBeenCalled();
    expect(mocks.tag).not.toHaveBeenCalled();
    expect(mocks.path).not.toHaveBeenCalled();
  });
});
