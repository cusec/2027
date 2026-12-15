import type { ScheduleItem } from "@/lib/interface";
import { SCHEDULE_COLOURS, type ScheduleColour } from "@/lib/schedule";
import { CUSTOM_EVENT_ID, type ScheduleEdit, type ScheduleEditFields } from "@/lib/scheduleEditFields";

export type ProgramSection = "timeline" | "closingBreak" | "evening";
export type ProgramEvent = ScheduleItem & {
  section?: ProgramSection;
  room?: "hall" | "rbc" | "offsite";
  foyerArea?: string;
  vip?: boolean;
  careerFair?: boolean;
  overlay?: boolean;
  featured?: boolean;
};
type ScheduledSession = ProgramEvent & { programId: string; placement: keyof typeof PLACEMENT };
type Translate = (key: string, values?: Record<string, string>) => string;

const CAREER_FAIRS = new Set(["career1", "career2", "career3", "rbcCareer", "generalCareer"]);

const SPEAKER_NAMES = new Map([
  ["ivan", "Ivan Wanis Ruiz"],
  ["shibl", "Shibl Mourad"],
  ["jeff", "Jeff Nguyen"],
  ["emma", "Emma Orhun"],
  ["japnit", "Japnit Ahuja"],
  ["edwin", "Edwin M Sarmiento"],
  ["adam", "Adam Farahat"],
  ["anamika", "Anamika Ahmed"],
]);

const PLACEMENT = {
  hall: { section: "timeline", track: "A", room: "hall" },
  career: { section: "timeline", track: "B", area: "career" },
  rbc: { section: "timeline", track: "C", room: "rbc" },
  rbcOverlay: { section: "timeline", track: "C", room: "rbc", overlay: true },
  midday: { section: "timeline", track: "ABC" },
  registration: { section: "timeline", track: "B", area: "registration" },
  foyerEvents: { section: "timeline", track: "B", area: "foyerEvents" },
  headshots: { section: "timeline", track: "B", area: "headshots" },
  photoBooth: { section: "timeline", track: "B", area: "photoBooth" },
  eveningBreak: { section: "closingBreak", track: "ABC" },
  eveningHall: { section: "evening", track: "A", room: "hall" },
  eveningFoyer: { section: "evening", track: "B", area: "foyerEvents" },
  offsite: { section: "evening", track: "A", room: "offsite" },
} satisfies Record<string, { section: ProgramSection; track: ScheduleItem["track"]; room?: ProgramEvent["room"]; area?: string; overlay?: true }>;

type Session = readonly [
  title: string, start: string, end: string, colour: ScheduleColour,
  placement: keyof typeof PLACEMENT, vip?: true, instance?: string,
];

// Transcribed from the three conference schedule PDFs. Use the printed time
// ranges where they differ from the colored blocks or durations in the source.
const PROGRAM = {
  thursday: [
    ["registration", "08:30", "12:00", "accent", "registration"],
    ["opening", "09:00", "09:45", "accent", "hall"],
    ["ivan", "09:55", "11:05", "primary", "hall"],
    ["tangerine", "11:15", "12:00", "sea", "hall"],
    ["sponsorsMixer", "11:15", "12:00", "accent", "foyerEvents", true],
    ["middayBreak", "12:00", "13:00", "break", "midday"],
    ["womenInTechPanel", "13:00", "13:30", "white", "hall"],
    ["headshots", "13:00", "13:40", "accent", "headshots", true],
    ["prizeBooth", "13:00", "17:00", "accent", "photoBooth"],
    ["networking", "13:05", "13:30", "accent", "foyerEvents"],
    ["shibl", "13:40", "14:40", "primary", "hall"],
    ["career1", "14:45", "15:15", "secondary", "career"],
    ["rbcCareer", "14:45", "16:15", "secondary", "rbc"],
    ["speakersMixer", "14:45", "15:30", "accent", "foyerEvents", true],
    ["career2", "15:15", "15:45", "secondary", "career"],
    ["career3", "15:45", "16:15", "secondary", "career"],
    ["rbcHappyHour", "16:00", "16:30", "accent", "rbcOverlay"],
    ["oiq", "16:30", "17:30", "sea", "hall"],
    ["eveningBreak", "17:30", "20:45", "break", "eveningBreak"],
    ["cozy", "20:45", "24:00", "sunset", "eveningFoyer"],
    ["hackathon", "21:15", "23:15", "sunset", "eveningHall"],
  ],
  friday: [
    // The breakfast has a duration but no printed start. Its block starts at 8:15 AM.
    ["rbcBreakfast", "08:15", "09:00", "accent", "rbc"],
    ["serviceDesk", "08:45", "10:00", "accent", "registration"],
    ["career1", "09:00", "09:25", "secondary", "career"],
    ["rbcCareer", "09:00", "10:15", "secondary", "rbc"],
    ["devsDen1", "09:00", "10:15", "accent", "foyerEvents"],
    ["prizeBooth", "09:00", "11:45", "accent", "photoBooth"],
    ["career1", "09:25", "09:50", "secondary", "career", undefined, "second"],
    ["career1", "09:50", "10:15", "secondary", "career", undefined, "third"],
    ["jeff", "10:20", "11:20", "primary", "hall"],
    ["resumeRoast", "11:25", "12:00", "white", "hall"],
    ["middayBreak", "12:00", "13:30", "break", "midday"],
    ["womenInTechMentoring", "13:30", "14:00", "white", "hall"],
    ["sponsorsMixer", "13:30", "14:00", "accent", "foyerEvents", true],
    ["headshots", "13:30", "14:00", "accent", "headshots", true],
    ["prizeBooth", "13:30", "17:00", "accent", "photoBooth", undefined, "afternoon"],
    ["emma", "14:05", "14:35", "white", "hall"],
    ["ramen", "14:35", "15:00", "accent", "foyerEvents"],
    ["japnit", "15:00", "16:00", "primary", "hall"],
    ["speakersMixer", "16:00", "16:45", "accent", "foyerEvents", true],
    ["ubit", "16:10", "17:10", "sea", "hall"],
    ["eveningBreak", "17:10", "20:30", "break", "eveningBreak"],
    ["karaoke", "20:45", "24:00", "sunset", "eveningHall"],
    ["pub", "20:45", "24:00", "sunset", "offsite"],
  ],
  saturday: [
    ["companyNetworking", "09:00", "09:45", "secondary", "career"],
    ["prizeBooth", "09:00", "12:00", "accent", "photoBooth"],
    ["generalCareer", "09:55", "10:55", "secondary", "career"],
    ["edwin", "11:00", "12:00", "primary", "hall"],
    ["middayBreak", "12:00", "13:30", "break", "midday"],
    ["prizeBooth", "13:30", "16:30", "accent", "photoBooth", undefined, "afternoon"],
    ["academicPanel", "13:45", "14:15", "white", "hall"],
    ["adam", "14:25", "14:55", "white", "hall"],
    ["anamika", "15:05", "15:35", "white", "hall"],
    ["devsDenFinals", "15:45", "16:30", "accent", "hall"],
    ["teamPanel", "16:40", "17:00", "white", "hall"],
    ["closing", "17:00", "17:30", "accent", "hall"],
  ],
} satisfies Record<string, readonly Session[]>;

// Saved admin edits use this ID. Keep the key and instance stable when rescheduling.
function programId(day: string, key: string, instance?: string) {
  return instance ? `${day}-${key}-${instance}` : `${day}-${key}`;
}

const PROGRAM_TIMES = new Map(
  Object.entries(PROGRAM).flatMap(([day, sessions]: [string, readonly Session[]]) =>
    sessions.map(([key, startTime, endTime, , , , instance]) =>
      [programId(day, key, instance), { startTime, endTime }] as const)),
);

export function getProgramTimes(id: string) {
  return PROGRAM_TIMES.get(id);
}

function eventPlacement(slot: keyof typeof PLACEMENT, t: Translate) {
  const placement = PLACEMENT[slot];
  const foyerArea = "area" in placement ? t("foyer." + placement.area) : undefined;
  const room = "room" in placement ? placement.room : undefined;
  return {
    placement: slot, track: placement.track, section: placement.section, room, foyerArea,
    overlay: "overlay" in placement ? placement.overlay : undefined,
    location: foyerArea ? t("foyerLocation", { room: t("room.foyer"), area: foyerArea })
      : room ? t("room." + room) : undefined,
  };
}

export function applyScheduleEdit<T extends ScheduledSession>(event: T, edit: ScheduleEditFields | undefined, locale: string, t: Translate) {
  if (!edit) return event;
  const french = locale === "fr-CA";
  const placement = edit.placement && Object.hasOwn(PLACEMENT, edit.placement)
    ? eventPlacement(edit.placement as keyof typeof PLACEMENT, t) : event;
  const color = SCHEDULE_COLOURS.find(choice => choice === edit.color) ?? event.color;
  return {
    ...event,
    ...placement,
    color,
    startTime: edit.startTime || event.startTime,
    endTime: edit.endTime || event.endTime,
    title: (french ? edit.titleFr : edit.titleEn) || event.title,
    location: (french ? edit.locationFr : edit.locationEn) || placement.location,
    description: (french ? edit.descriptionFr : edit.descriptionEn) || event.description,
    vip: edit.vip ? edit.vip === "true" : event.vip,
    careerFair: edit.color ? color === "secondary" : event.careerFair,
  };
}

export function listCustomScheduleEvents(edits: Record<string, ScheduleEdit>, locale: string, t: Translate) {
  return Object.entries(edits).flatMap(([id, edit]) => {
    if (!CUSTOM_EVENT_ID.test(id) || edit.deleted) return [];
    const fields = edit.fields;
    const fallback: ScheduledSession = {
      ...eventPlacement("hall", t), programId: id, title: fields.titleEn ?? "",
      startTime: "", endTime: "", color: "accent",
    };
    return [{ day: fields.day, event: applyScheduleEdit(fallback, fields, locale, t) }];
  });
}

export function getProgramDay(
  day: keyof typeof PROGRAM,
  t: Translate,
  talks?: ReadonlyMap<string, { title?: string; abstract?: string } | undefined>,
) {
  const sessions: readonly Session[] = PROGRAM[day];
  const foyer = t("room.foyer");
  const events: ScheduledSession[] = sessions.map(([key, startTime, endTime, color, slot, vip, instance]) => {
    const speaker = SPEAKER_NAMES.get(key);
    const talk = speaker ? talks?.get(speaker) : undefined;
    const talkTitle = talk?.title;
    const keynote = color === "primary";
    return {
      programId: programId(day, key, instance),
      // A confirmed talk title leads the card and the speaker moves to a "By:" line.
      title: !speaker ? t("session." + key)
        : talkTitle ? t(keynote ? "session.keynoteTalk" : "session.speakerTalk", { title: talkTitle })
        : t(keynote ? "session.keynote" : "session.speaker", { speaker }),
      byline: speaker && talkTitle ? t("by", { name: speaker }) : undefined,
      description: talkTitle ? talk?.abstract : undefined,
      startTime,
      endTime,
      color,
      ...eventPlacement(slot, t),
      vip,
      careerFair: CAREER_FAIRS.has(key),
      featured: key === "hackathon" || undefined,
    };
  });

  return {
    events,
    tracks: [t("room.hall"), foyer, ...(day === "saturday" ? [] : [t("room.rbc")])],
  };
}
