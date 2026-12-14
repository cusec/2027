import type { ScheduleItem } from "@/lib/interface";

type CalendarEvent = ScheduleItem & { start: number; end: number };

function calendarText(value: string) {
  return value.replaceAll("\\", "\\\\").replace(/\r\n|\r|\n/g, "\\n").replace(/[,;]/g, "\\$&");
}

function calendarDate(date: Date) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function foldLine(line: string) {
  let result = "";
  let bytes = 0;
  for (const character of line) {
    const size = Buffer.byteLength(character);
    if (bytes + size > 75) {
      result += "\r\n ";
      bytes = 1;
    }
    result += character;
    bytes += size;
  }
  return result;
}

export function scheduleCalendarLink(date: string, events: CalendarEvent[]) {
  // CUSEC 2027 runs in January, when Montréal is on UTC−05:00.
  const midnight = Date.parse(date + "T00:00:00-05:00");
  const dateAt = (minute: number) => calendarDate(new Date(midnight + minute * 60_000));
  const updated = calendarDate(new Date());
  const entries = events.filter(event => event.color !== "break");
  if (entries.length === 0) return;

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//CUSEC//Conference Schedule//EN",
    ...entries.flatMap((event, index) => [
      "BEGIN:VEVENT",
      "UID:" + (event._id ?? date + "-" + event.start + "-" + event.track + "-" + index) + "@cusec.net",
      "DTSTAMP:" + updated,
      "DTSTART:" + dateAt(event.start),
      "DTEND:" + dateAt(event.end),
      "SUMMARY:" + calendarText(event.title),
      ...(event.byline || event.description
        ? ["DESCRIPTION:" + calendarText([event.byline, event.description].filter(Boolean).join("\n\n"))]
        : []),
      ...(event.location ? ["LOCATION:" + calendarText(event.location)] : []),
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
    "",
  ];
  return "data:text/calendar;charset=utf-8," + encodeURIComponent(lines.map(foldLine).join("\r\n"));
}
