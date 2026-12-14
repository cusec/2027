"use client";

import { useRef, useState, type CSSProperties } from "react";
import { overlapColumns } from "./overlapColumns";
import V2ScheduleNow from "./V2ScheduleNow";
import type { TimelineEvent } from "./V2ScheduleTimeline";
import V2ScheduleTimelineDialog from "./V2ScheduleTimelineDialog";

export default function V2ScheduleVerticalTimeline({ events, start, end, hours, date, locale, labels }: {
  events: (TimelineEvent & { room: string })[];
  start: number;
  end: number;
  hours: string[];
  date: string;
  locale: string;
  labels: { name: string; close: string; now: string };
}) {
  const positions = overlapColumns(events);
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState<TimelineEvent | null>(null);

  return (
    <div className="v2-schedule-vertical" role="region" aria-label={labels.name}>
      <div className="v2-schedule-vertical__board" style={{ "--vertical-minutes": end - start } as CSSProperties}>
        <div className="v2-schedule-vertical__ruler" aria-hidden="true">
          {hours.map((hour, index) => (
            <span key={index} style={{ "--timeline-offset": index * 60 } as CSSProperties}>{hour}</span>
          ))}
        </div>
        <ul className="v2-schedule-vertical__events">
          {events.map(event => {
            const { column, columns } = positions.get(event) ?? { column: 0, columns: 1 };
            // Let an event use empty lanes to its right for its full duration.
            let last = column + 1;
            while (last < columns && !events.some(other =>
              positions.get(other)?.column === last && event.start < other.end && other.start < event.end
            )) last++;
            return (
              <li key={event.id} style={{
                "--timeline-offset": event.start - start,
                "--vertical-duration": event.end - event.start,
                "--vertical-left": `${column / columns * 100}%`,
                "--vertical-width": `${(last - column) / columns * 100}%`,
              } as CSSProperties}>
                <button
                  type="button"
                  className="v2-schedule-vertical__event"
                  data-category={event.category}
                  data-spotlight={event.spotlight}
                  data-featured={event.featured || undefined}
                  data-start={event.start}
                  aria-label={`${event.title}${event.byline ? ", " + event.byline : ""}, ${event.time}, ${event.location}${event.vip ? ", " + event.vip : ""}`}
                  aria-haspopup="dialog"
                  onClick={() => {
                    setSelected(event);
                    dialog.current?.showModal();
                  }}
                >
                  <span className="v2-schedule-vertical__caption">
                    <span className="v2-schedule-vertical__title">{event.title}</span>
                    {event.byline && <span className="v2-schedule-vertical__byline">{event.byline}</span>}
                    <span className="v2-schedule-vertical__time">{event.time}</span>
                    <span className="v2-schedule-vertical__location">{event.location}</span>
                    <span className="v2-schedule-vertical__short">{event.clock} · {event.room}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <V2ScheduleNow date={date} start={start} end={end} locale={locale} label={labels.now} placement="vertical" />
      </div>
      <V2ScheduleTimelineDialog dialog={dialog} event={selected} onClose={() => setSelected(null)} closeLabel={labels.close} />
    </div>
  );
}
