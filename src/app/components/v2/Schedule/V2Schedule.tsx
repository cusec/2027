import type { CSSProperties } from "react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Day, ScheduleItem } from "@/lib/interface";
import {
  CONFERENCE_DAYS,
  scheduleInterval,
  scheduleTracksOverlap,
  TRACK_NUMBERS,
} from "@/lib/schedule";
import { overlapColumns } from "./overlapColumns";
import { scheduleCalendarLink } from "./scheduleCalendar";
import { getProgramDay, type ProgramEvent, type ProgramSection } from "./scheduleProgram";
import V2ScheduleNow from "./V2ScheduleNow";

const CATEGORY = {
  primary: "keynotes",
  white: "talks",
  sea: "workshops",
  secondary: "career",
  accent: "community",
  sunset: "community",
  break: "breaks",
} as const;

const LEGEND = ["keynotes", "talks", "workshops", "career", "community", "breaks"] as const;
const AFTER_HOURS = 19 * 60;

function eventSection(event: { section?: ProgramSection; start: number }): ProgramSection {
  return event.section ?? (event.start < AFTER_HOURS ? "timeline" : "evening");
}

function normalizeSchedule(events: ProgramEvent[]) {
  return events.flatMap(event => {
    const interval = scheduleInterval(event.startTime, event.endTime);
    if (!interval || !event.title?.trim() || !Object.hasOwn(TRACK_NUMBERS, event.track)) return [];
    return [{ ...event, ...interval }];
  }).sort((a, b) => a.start - b.start || TRACK_NUMBERS[a.track][0] - TRACK_NUMBERS[b.track][0]);
}

function ScheduleEvent({ event, track, time, gridStart, columnPosition, vip, sharedBreakLabel }: {
  event: ReturnType<typeof normalizeSchedule>[number];
  track?: string;
  vip?: string;
  sharedBreakLabel?: string;
  time: string;
  gridStart?: number;
  columnPosition?: { column: number; columns: number };
}) {
  const tracks = TRACK_NUMBERS[event.track];
  const style = gridStart === undefined ? undefined : {
    "--row": event.start - gridStart + 1,
    "--duration": event.end - event.start,
    "--column": tracks[0] + 1,
    "--last-column": event.track === "ABC" ? "-1" : "span " + tracks.length,
    ...(columnPosition && {
      "--card-offset": `${columnPosition.column * 100 / columnPosition.columns}%`,
      "--card-width": `${100 / columnPosition.columns}%`,
    }),
  } as CSSProperties;

  return (
    <li
      className="v2-schedule__event"
      data-category={CATEGORY[event.color ?? "primary"] ?? "talks"}
      data-foyer={Boolean(event.foyerArea) || undefined}
      data-parallel={Boolean(columnPosition) || undefined}
      data-overlay={event.overlay || undefined}
      data-shared-break={Boolean(sharedBreakLabel) || undefined}
      data-compact={event.end - event.start < 35 || undefined}
      style={style}
    >
      <h3>{event.title}</h3>
      {event.description && <p className="v2-schedule__event-detail">{event.description}</p>}
      <p className="v2-schedule__event-meta">
        <span>{time}</span>
        {event.location && <span className="v2-schedule__event-location">{event.location}</span>}
        {event.foyerArea && <span className="v2-schedule__foyer-area" aria-hidden="true">{event.foyerArea}</span>}
        {sharedBreakLabel
          ? <span className="v2-schedule__break-audience">{sharedBreakLabel}</span>
          : track && <span className="v2-schedule__event-track">{track}</span>}
        {event.vip && vip && !event.title.includes(vip) && <span className="v2-schedule__event-vip">{vip}</span>}
      </p>
    </li>
  );
}

export default async function V2Schedule({ locale, requestedDay, days }: {
  locale: string;
  requestedDay?: string;
  days: Pick<Day, "timestamp" | "schedule">[];
}) {
  const t = await getTranslations({ locale, namespace: "V2.schedule" });
  const time = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC", hour: "numeric", minute: "2-digit",
  });
  const hour = new Intl.DateTimeFormat(locale, { timeZone: "UTC", hour: "numeric" });
  const weekday = new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "long" });
  const month = new Intl.DateTimeFormat(locale, { timeZone: "UTC", month: "long", year: "numeric" });
  const at = (minutes: number) => new Date(minutes * 60_000);
  const range = (start: number, end: number) => {
    if (end < 1440) return time.formatRange(at(start), at(end));
    const endTime = end === 1440 ? t("midnight") : time.format(at(end));
    return time.format(at(start)) + " – " + endTime;
  };
  const trackName = (track: ScheduleItem["track"]) => track === "ABC"
    ? t("allTracks")
    : t("trackGroup", { count: TRACK_NUMBERS[track].length, tracks: TRACK_NUMBERS[track].join(" + ") });

  const schedule = CONFERENCE_DAYS.map(day => {
    const date = new Date(day.date + "T12:00:00Z");
    const stored = normalizeSchedule(days.filter(record => record.timestamp === day.timestamp)
      .flatMap(record => record.schedule));
    const program = getProgramDay(day.slug, (key, values) => t(`program.${key}`, values));
    const events = stored.length ? stored : normalizeSchedule(program.events);
    const tracks = stored.length ? (["A", "B", "C"] as const).map(trackName) : program.tracks;
    const hours = events.length ? [events[0].start, Math.max(...events.map(event => event.end))] as const : undefined;
    return { ...day, date, weekday: weekday.format(date), events, hours, tracks, foyerLayout: !stored.length };
  });

  const selected = schedule.find(day => day.slug === requestedDay) ?? schedule[0];
  const daytime = selected.events.filter(event => eventSection(event) === "timeline");
  const closingBreaks = selected.events.filter(event => eventSection(event) === "closingBreak");
  const evening = selected.events.filter(event => eventSection(event) === "evening");
  const start = Math.floor((daytime[0]?.start ?? 0) / 60) * 60;
  const end = Math.ceil(Math.max(start, ...daytime.map(event => event.end)) / 30) * 30;
  const dateKey = selected.date.toISOString().slice(0, 10);
  const vipEvents = selected.events.filter(event => event.vip);
  const calendar = scheduleCalendarLink(dateKey, selected.events);
  const vipCalendar = scheduleCalendarLink(dateKey, vipEvents);
  // Where existing records overlap, or the time slot cannot fit a card, the
  // chronological list keeps all sessions readable on every screen.
  const timeline = daytime.every((event, index) => event.end - event.start >= 20 &&
    !daytime.slice(0, index).some(other =>
      other.end > event.start && scheduleTracksOverlap(other.track, event.track) &&
      !(event.foyerArea && other.foyerArea) &&
      !(event.track === other.track && (event.overlay || other.overlay))
    ));
  const foyerPositions = timeline ? overlapColumns(daytime.filter(event => event.foyerArea)) : undefined;

  return (
    <main className="v2-section v2-schedule">
      <header className="v2-page-hero v2-schedule__hero">
        <div className="v2-container v2-page-hero__inner">
          <h1 className="v2-page-hero__title v2-pixel">{t("title")}</h1>
          <p className="v2-page-hero__subline">{t("subline")}</p>
        </div>
      </header>

      <div className="v2-container v2-schedule__layout">
        <section className="v2-schedule__panel v2-glass v2-glass--blue" aria-label={t("title")}>
          <nav className="v2-schedule__days" aria-label={t("chooseDay")}>
            {schedule.map(day => (
              <Link
                key={day.slug}
                href={{ pathname: "/schedule", query: { day: day.slug } }}
                scroll={false}
                aria-current={day.slug === selected.slug ? "date" : undefined}
                className="v2-schedule__day"
              >
                <span className="v2-schedule__day-number v2-pixel">{day.date.getUTCDate()}</span>
                <span>
                  <span className="v2-schedule__weekday v2-pixel">{day.weekday}</span>
                  <span className="v2-schedule__month">{month.format(day.date)}</span>
                </span>
                {day.hours && <span className="v2-schedule__hours">{range(...day.hours)}</span>}
              </Link>
            ))}
          </nav>

          {selected.events.length > 0 ? (
            <div className="v2-schedule__tools">
              <ul className="v2-schedule__legend" aria-label={t("legend")}>
                {LEGEND.map(category => (
                  <li key={category} data-category={category}>{t(`category.${category}`)}</li>
                ))}
              </ul>
              <div className="v2-schedule__actions">
                <label className="v2-schedule__vip-toggle">
                  <input className="v2-sr v2-schedule__vip-input" type="checkbox" role="switch" />
                  <span className="v2-schedule__vip-switch" aria-hidden="true" />
                  <span>{t("vipOnly")}</span>
                </label>
                {calendar && (
                  <a
                    className="v2-btn v2-schedule__calendar v2-schedule__full-calendar"
                    href={calendar}
                    download={`cusec-2027-${selected.slug}.ics`}
                    aria-label={t("calendarFor", { day: selected.weekday })}
                  >
                    {t("calendar")}
                  </a>
                )}
                {vipCalendar && (
                  <a
                    className="v2-btn v2-schedule__calendar v2-schedule__vip-calendar"
                    href={vipCalendar}
                    download={`cusec-2027-${selected.slug}-vip.ics`}
                    aria-label={t("vipCalendarFor", { day: selected.weekday })}
                  >
                    {t("vipCalendar")}
                  </a>
                )}
              </div>
            </div>
          ) : (
            <p className="v2-schedule__empty">
              {t("empty", { day: selected.weekday })}
            </p>
          )}

          {vipEvents.length > 0 ? (
            <ul className="v2-schedule__events v2-schedule__vip-events">
              {vipEvents.map((event, index) => (
                <ScheduleEvent
                  key={String(event._id ?? index)}
                  event={event}
                  time={range(event.start, event.end)}
                  track={event.location ? undefined : trackName(event.track)}
                  vip={t("vip")}
                />
              ))}
            </ul>
          ) : (
            <p className="v2-schedule__no-vip">{t("noVipEvents")}</p>
          )}

          {daytime.length > 0 && (
            <div
              className={`v2-schedule__agenda${timeline ? " v2-schedule__agenda--timeline" : ""}`}
              data-foyer-layout={selected.foyerLayout || undefined}
              data-two-tracks={selected.tracks.length === 2 || undefined}
            >
              <div className="v2-schedule__track-headings" aria-hidden="true">
                {selected.tracks.map(track => <span key={track}>{track}</span>)}
              </div>
              <ul className="v2-schedule__events" style={{ "--minutes": end - start } as CSSProperties}>
                {timeline && selected.tracks.map((track, index) => (
                  <li key={track} className="v2-schedule__lane" aria-hidden="true" style={{ "--column": index + 2 } as CSSProperties} />
                ))}
                {timeline && Array.from({ length: Math.ceil((end - start) / 60) }, (_, index) => (
                  <li key={index} className="v2-schedule__hour" aria-hidden="true" style={{ "--row": index * 60 + 1 } as CSSProperties}>
                    <span>{hour.format(at(start + index * 60))}</span>
                  </li>
                ))}
                {daytime.map((event, index) => (
                  <ScheduleEvent
                    key={String(event._id ?? index)}
                    event={event}
                    time={range(event.start, event.end)}
                    track={event.location ? undefined : trackName(event.track)}
                    gridStart={timeline ? start : undefined}
                    columnPosition={foyerPositions?.get(event)}
                    sharedBreakLabel={event.track === "ABC" && event.color === "break" ? t("allAttendees") : undefined}
                    vip={t("vip")}
                  />
                ))}
                {timeline && (
                  <li className="v2-schedule__now-slot" role="presentation">
                    <V2ScheduleNow date={dateKey} start={start} end={end} locale={locale} label={t("now")} />
                  </li>
                )}
              </ul>
            </div>
          )}
          {closingBreaks.length > 0 && (
            <ul className="v2-schedule__events v2-schedule__closing-breaks">
              {closingBreaks.map((event, index) => (
                <ScheduleEvent
                  key={String(event._id ?? index)}
                  event={event}
                  time={range(event.start, event.end)}
                  sharedBreakLabel={t("allAttendees")}
                />
              ))}
            </ul>
          )}
        </section>

        {evening.length > 0 && (
          <section className="v2-schedule__after" aria-labelledby="schedule-after-hours">
            <header>
              <h2 id="schedule-after-hours" className="v2-pixel">{t("afterHours")}</h2>
              <p>{selected.weekday} · {range(evening[0].start, Math.max(...evening.map(event => event.end)))}</p>
            </header>
            <ul className="v2-schedule__after-events">
              {evening.map((event, index) => (
                <li key={String(event._id ?? index)} data-featured={event.featured || undefined}>
                  <h3>{event.title}</h3>
                  <p>
                    <span>{range(event.start, event.end)}</span>
                    {event.location ?? event.description}
                    {event.vip && !event.title.includes(t("vip")) && <strong>{t("vip")}</strong>}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
