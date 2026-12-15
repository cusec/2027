import type { CSSProperties } from "react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { ScheduleItem } from "@/lib/interface";
import { getPublishedSpeakers } from "@/lib/speakers";
import { getPublicTalkTitle } from "@/lib/speakerTalk";
import { getPublicScheduleEdits } from "@/lib/scheduleEdits";
import {
  CONFERENCE_DAYS,
  scheduleInterval,
  scheduleTracksOverlap,
  TRACK_NUMBERS,
} from "@/lib/schedule";
import { overlapColumns } from "./overlapColumns";
import { scheduleCalendarLink } from "./scheduleCalendar";
import { applyScheduleEdit, getProgramDay, listCustomScheduleEvents, type ProgramEvent, type ProgramSection } from "./scheduleProgram";
import V2ScheduleEventDetails from "./V2ScheduleEventDetails";
import V2ScheduleNow from "./V2ScheduleNow";
import V2ScheduleTimeline, { type TimelineEvent } from "./V2ScheduleTimeline";
import V2ScheduleVerticalTimeline from "./V2ScheduleVerticalTimeline";
import V2ScheduleVipToggle from "./V2ScheduleVipToggle";
import { scheduleTimelineLanes } from "./scheduleTimelineLanes";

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

function spotlight(event: ProgramEvent): TimelineEvent["spotlight"] {
  if (event.vip) return "vip";
  if (event.careerFair) return "career";
}

function normalizeSchedule<T extends ProgramEvent>(events: T[]) {
  return events.flatMap(event => {
    const interval = scheduleInterval(event.startTime, event.endTime);
    if (!interval || !event.title?.trim() || !Object.hasOwn(TRACK_NUMBERS, event.track)) return [];
    return [{ ...event, ...interval }];
  }).sort((a, b) => a.start - b.start || TRACK_NUMBERS[a.track][0] - TRACK_NUMBERS[b.track][0]);
}

function ScheduleEvent({ event, track, time, gridStart, columnPosition, vip, sharedBreakLabel, details, closeLabel }: {
  event: ReturnType<typeof normalizeSchedule>[number];
  track?: string;
  vip?: string;
  sharedBreakLabel?: string;
  // A talk with a confirmed title opens these details; its abstract stays out of the card.
  details?: TimelineEvent;
  closeLabel?: string;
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
      data-spotlight={spotlight(event)}
      data-parallel={Boolean(columnPosition) || undefined}
      data-overlay={event.overlay || undefined}
      data-shared-break={Boolean(sharedBreakLabel) || undefined}
      data-compact={event.end - event.start < 35 || undefined}
      data-details={details ? true : undefined}
      style={style}
    >
      {details && closeLabel ? <V2ScheduleEventDetails event={details} closeLabel={closeLabel} /> : <h3>{event.title}</h3>}
      {event.byline && <p className="v2-schedule__event-byline">{event.byline}</p>}
      {event.description && !details && <p className="v2-schedule__event-detail">{event.description}</p>}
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

export default async function V2Schedule({ locale, requestedDay, mobileLayout, schedulePath = "/schedule" }: {
  locale: string;
  requestedDay?: string;
  mobileLayout?: "horizontal" | "vertical";
  schedulePath?: string;
}) {
  const [t, speakers, edits] = await Promise.all([
    getTranslations({ locale, namespace: "V2.schedule" }),
    getPublishedSpeakers().catch(error => {
      console.error("Could not load published talk titles for the schedule", error);
      return [];
    }),
    getPublicScheduleEdits().catch((error: unknown) => {
      console.error("Could not load public schedule edits", error);
      return undefined;
    }),
  ]);
  const french = locale === "fr-CA";
  const talks = new Map(speakers.map(speaker => {
    const title = getPublicTalkTitle(
      french ? speaker.talkFr || speaker.talk : speaker.talk,
      french ? speaker.roleFr || speaker.role : speaker.role,
    );
    const abstract = (french ? speaker.abstractFr || speaker.abstract : speaker.abstract)?.trim();
    return [speaker.name, { title, abstract: abstract || undefined }] as const;
  }));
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

  const translateProgram = (key: string, values?: Record<string, string>) => t(`program.${key}`, values);
  const customEvents = listCustomScheduleEvents(edits ?? {}, locale, translateProgram);
  const builtInEvents = CONFERENCE_DAYS.flatMap(day => {
    let calendarIndex = 0;
    return normalizeSchedule(getProgramDay(day.slug, translateProgram, talks).events).flatMap(event => {
      // Assign existing calendar UIDs before applying edits or removing sessions.
      const uid = event.color === "break" ? event.programId : `${day.date}-${event.start}-${event.track}-${calendarIndex++}`;
      const edit = edits?.[event.programId];
      if (edit?.deleted) return [];
      return [{
        day: edit?.fields.day || day.slug,
        event: { ...applyScheduleEdit(event, edit?.fields, locale, translateProgram), _id: uid },
      }];
    });
  });
  const schedule = CONFERENCE_DAYS.map(day => {
    const date = new Date(day.date + "T12:00:00Z");
    const events = normalizeSchedule([
      ...builtInEvents.filter(row => row.day === day.slug).map(row => row.event),
      ...customEvents.filter(row => row.day === day.slug).map(({ event }) => ({ ...event, _id: event.programId })),
    ]);
    const tracks = [t("program.room.hall"), t("program.room.foyer")];
    if (day.slug !== "saturday" || events.some(event => event.track === "C")) tracks.push(t("program.room.rbc"));
    const hours = events.length ? [events[0].start, Math.max(...events.map(event => event.end))] as const : undefined;
    return { ...day, date, weekday: weekday.format(date), events, hours, tracks };
  });

  const selected = schedule.find(day => day.slug === requestedDay) ?? schedule[0];
  const daytime = selected.events.filter(event => eventSection(event) === "timeline");
  const closingBreaks = selected.events.filter(event => eventSection(event) === "closingBreak");
  const evening = selected.events.filter(event => eventSection(event) === "evening");
  const start = Math.floor((daytime[0]?.start ?? 0) / 60) * 60;
  const end = Math.ceil(Math.max(start, ...daytime.map(event => event.end)) / 30) * 30;
  const dateKey = selected.date.toISOString().slice(0, 10);
  const calendar = scheduleCalendarLink(dateKey, selected.events);
  // Use the chronological list if a time slot or overlap cannot fit in the timeline.
  const timeline = daytime.every((event, index) => event.end - event.start >= 20 &&
    !daytime.slice(0, index).some(other =>
      other.end > event.start && scheduleTracksOverlap(other.track, event.track) &&
      !(event.foyerArea && other.foyerArea) &&
      !(event.track === other.track && (event.overlay || other.overlay))
    ));
  const foyerPositions = timeline ? overlapColumns(daytime.filter(event => event.foyerArea)) : undefined;
  const mobileLabels = {
    swipe: t("timeline.swipe"),
    earlier: t("timeline.earlier"),
    later: t("timeline.later"),
    close: t("timeline.close"),
    now: t("now"),
  };

  function mobileTimeline(events: typeof daytime, name: string) {
    const firstHour = Math.floor(events[0].start / 60) * 60;
    const lastHour = Math.ceil(Math.max(...events.map(event => event.end)) / 60) * 60;
    const hours = Array.from({ length: (lastHour - firstHour) / 60 }, (_, index) => hour.format(at(firstHour + index * 60)));
    const hall = t("timeline.hall");
    const foyer = t("program.room.foyer");
    const rbc = t("timeline.rbc");
    const offsite = t("program.room.offsite");
    const all = t("timeline.all");
    const roomByTrack = { A: hall, B: foyer, C: rbc, ABC: all, AB: trackName("AB"), BC: trackName("BC") };

    const sessions = events.map(event => {
      const room = event.room === "offsite" ? offsite : roomByTrack[event.track];
      return {
        room,
        id: event.programId,
        start: event.start,
        end: event.end,
        clock: time.format(at(event.start)),
        time: range(event.start, event.end),
        title: event.title,
        byline: event.byline,
        description: event.description,
        location: event.location ?? (event.track === "ABC" ? t("allAttendees") : room),
        category: CATEGORY[event.color ?? "primary"],
        spotlight: spotlight(event),
        vip: event.vip && !event.title.includes(t("vip")) ? t("vip") : undefined,
        featured: event.featured,
      };
    });

    if (mobileLayout === "vertical") {
      return (
        <V2ScheduleVerticalTimeline
          key={dateKey}
          events={sessions}
          start={firstHour}
          end={lastHour}
          hours={hours}
          date={dateKey}
          locale={locale}
          labels={{ name, close: mobileLabels.close, now: mobileLabels.now }}
        />
      );
    }

    const rooms = [hall, foyer, rbc, offsite, all, roomByTrack.AB, roomByTrack.BC].flatMap(label => {
      const eventsInRoom: TimelineEvent[] = sessions.filter(session => session.room === label);
      return eventsInRoom.length ? [{ label, lanes: scheduleTimelineLanes(eventsInRoom) }] : [];
    });

    return (
      <V2ScheduleTimeline
        key={dateKey}
        start={firstHour}
        end={lastHour}
        rooms={rooms}
        hours={hours}
        date={dateKey}
        locale={locale}
        labels={{ ...mobileLabels, name }}
      />
    );
  }

  return (
    <main className="v2-section v2-schedule">
      <noscript><style>{`
        @media (width < 1050px) {
          .v2-schedule :is(.v2-schedule-timeline, .v2-schedule-vertical) { display: none }
          .v2-schedule .v2-schedule__agenda { display: block }
          .v2-schedule .v2-schedule__after-events { display: grid }
        }
      `}</style></noscript>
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
                href={{ pathname: schedulePath, query: { day: day.slug } }}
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
                <V2ScheduleVipToggle label={t("vipSpotlight")} />
                {calendar && (
                  <a
                    className="v2-btn v2-schedule__calendar"
                    href={calendar}
                    download={`cusec-2027-${selected.slug}.ics`}
                    aria-label={t("calendarFor", { day: selected.weekday })}
                  >
                    {t("calendar")}
                  </a>
                )}
              </div>
            </div>
          ) : (
            <p className="v2-schedule__empty">
              {t("empty", { day: selected.weekday })}
            </p>
          )}

          {daytime.length > 0 && (
            <div
              className={`v2-schedule__agenda${timeline ? " v2-schedule__agenda--timeline" : ""}`}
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
                {daytime.map(event => (
                  <ScheduleEvent
                    key={event.programId}
                    event={event}
                    time={range(event.start, event.end)}
                    track={event.location ? undefined : trackName(event.track)}
                    gridStart={timeline ? start : undefined}
                    columnPosition={foyerPositions?.get(event)}
                    sharedBreakLabel={event.track === "ABC" && event.color === "break" ? t("allAttendees") : undefined}
                    vip={t("vip")}
                    details={event.byline ? {
                      id: event.programId,
                      start: event.start,
                      end: event.end,
                      clock: time.format(at(event.start)),
                      time: range(event.start, event.end),
                      title: event.title,
                      byline: event.byline,
                      description: event.description,
                      location: event.location ?? trackName(event.track),
                      category: CATEGORY[event.color ?? "primary"],
                    } : undefined}
                    closeLabel={mobileLabels.close}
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
          {daytime.length > 0 && mobileTimeline(daytime, t("timeline.daytime"))}
          {closingBreaks.length > 0 && (
            <ul className="v2-schedule__events v2-schedule__closing-breaks">
              {closingBreaks.map(event => (
                <ScheduleEvent
                  key={event.programId}
                  event={event}
                  time={range(event.start, event.end)}
                  sharedBreakLabel={t("allAttendees")}
                />
              ))}
            </ul>
          )}
        </section>

        {evening.length > 0 && (
          <section className="v2-schedule__after v2-schedule__panel v2-glass v2-glass--blue" aria-labelledby="schedule-after-hours">
            <header>
              <h2 id="schedule-after-hours" className="v2-pixel">{t("afterHours")}</h2>
              <p>{selected.weekday} · {range(evening[0].start, Math.max(...evening.map(event => event.end)))}</p>
            </header>
            <ul className="v2-schedule__after-events">
              {evening.map(event => (
                <li key={event.programId} data-featured={event.featured || undefined} data-spotlight={spotlight(event)}>
                  <h3>{event.title}</h3>
                  <p>
                    <span>{range(event.start, event.end)}</span>
                    {event.location ?? event.description}
                    {event.vip && !event.title.includes(t("vip")) && <strong>{t("vip")}</strong>}
                  </p>
                </li>
              ))}
            </ul>
            {mobileTimeline(evening, t("afterHours"))}
          </section>
        )}
      </div>
    </main>
  );
}
