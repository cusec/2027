export const SCHEDULE_TRACKS = ["A", "B", "C", "AB", "BC", "ABC"] as const;
export const SCHEDULE_COLOURS = ["primary", "secondary", "accent", "sunset", "sea", "white", "break"] as const;

export type ScheduleTrack = (typeof SCHEDULE_TRACKS)[number];
export type ScheduleColour = (typeof SCHEDULE_COLOURS)[number];

export const CONFERENCE_DAYS = [
  { slug: "thursday", date: "2027-01-07", timestamp: 20270107 },
  { slug: "friday", date: "2027-01-08", timestamp: 20270108 },
  { slug: "saturday", date: "2027-01-09", timestamp: 20270109 },
] as const;

export const SCHEDULE_TIME_ZONE = "America/Toronto";

export const TRACK_NUMBERS: Record<ScheduleTrack, readonly number[]> = {
  A: [1],
  B: [2],
  C: [3],
  AB: [1, 2],
  BC: [2, 3],
  ABC: [1, 2, 3],
};

export function scheduleMinutes(time: string): number | undefined {
  if (time === "24:00") return 1440;
  if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(time)) return undefined;
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
}

export function scheduleInterval(startTime: string, endTime: string) {
  const start = scheduleMinutes(startTime);
  const end = scheduleMinutes(endTime);
  if (start === undefined || end === undefined || start === 1440 || start === end) return;
  return { start, end: end < start ? end + 1440 : end };
}

export function scheduleTracksOverlap(first: ScheduleTrack, second: ScheduleTrack) {
  return TRACK_NUMBERS[first].some(track => TRACK_NUMBERS[second].includes(track));
}
