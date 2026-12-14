"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import V2ScheduleNow from "./V2ScheduleNow";
import V2ScheduleTimelineDialog from "./V2ScheduleTimelineDialog";

export type TimelineEvent = {
  id: string;
  start: number;
  end: number;
  clock: string;
  time: string;
  title: string;
  byline?: string;
  description?: string;
  location: string;
  category: string;
  spotlight?: "vip" | "career";
  vip?: string;
  featured?: boolean;
};

export type TimelineRoom = { label: string; lanes: TimelineEvent[][] };

type Labels = {
  name: string;
  swipe: string;
  earlier: string;
  later: string;
  close: string;
  now: string;
};

export default function V2ScheduleTimeline({ start, end, rooms, hours, date, locale, labels }: {
  start: number;
  end: number;
  rooms: TimelineRoom[];
  hours: string[];
  date: string;
  locale: string;
  labels: Labels;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const rulerLabel = useRef<HTMLSpanElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const viewportId = useId();
  const [navigation, setNavigation] = useState({ earlier: false, later: false });
  const [selected, setSelected] = useState<TimelineEvent | null>(null);

  function updateNavigation() {
    const node = viewport.current;
    if (!node) return;
    const earlier = node.scrollLeft > 1;
    const later = node.scrollLeft < node.scrollWidth - node.clientWidth - 1;
    setNavigation(current => current.earlier === earlier && current.later === later ? current : { earlier, later });
  }

  useEffect(() => {
    const node = viewport.current;
    if (!node) return;
    const observer = new ResizeObserver(updateNavigation);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  function move(direction: -1 | 1) {
    const node = viewport.current;
    if (!node) return;
    const distance = node.clientWidth - (rulerLabel.current?.clientWidth ?? 0);
    node.scrollBy({
      left: direction * distance,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }

  return (
    <div className="v2-schedule-timeline">
      <div className="v2-schedule-timeline__controls">
        <p>{labels.swipe}</p>
        <div>
          <button type="button" aria-label={labels.earlier} aria-controls={viewportId} disabled={!navigation.earlier} onClick={() => move(-1)}>
            <ChevronLeft aria-hidden="true" size={20} />
          </button>
          <button type="button" aria-label={labels.later} aria-controls={viewportId} disabled={!navigation.later} onClick={() => move(1)}>
            <ChevronRight aria-hidden="true" size={20} />
          </button>
        </div>
      </div>
      <div
        ref={viewport}
        id={viewportId}
        className="v2-schedule-timeline__viewport"
        tabIndex={0}
        role="region"
        aria-label={labels.name}
        onScroll={updateNavigation}
      >
        <div className="v2-schedule-timeline__board" style={{ "--timeline-minutes": end - start } as CSSProperties}>
          <div className="v2-schedule-timeline__ruler" aria-hidden="true">
            <span ref={rulerLabel} className="v2-schedule-timeline__rail" />
            <div className="v2-schedule-timeline__ticks">
              {hours.map((hour, index) => (
                <span key={index} style={{ "--timeline-offset": index * 60 } as CSSProperties}>{hour}</span>
              ))}
            </div>
          </div>
          {rooms.map(room => (
            <div className="v2-schedule-timeline__room" role="group" aria-label={room.label} key={room.label}>
              <span className="v2-schedule-timeline__rail" aria-hidden="true">{room.label}</span>
              <div className="v2-schedule-timeline__lanes">
                {room.lanes.map((lane, index) => (
                  <ul className="v2-schedule-timeline__lane" key={index}>
                    {lane.map(event => (
                      <li key={event.id} style={{
                        "--timeline-offset": event.start - start,
                        "--timeline-duration": event.end - event.start,
                      } as CSSProperties}>
                        <button
                          type="button"
                          className="v2-schedule-timeline__event"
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
                          <span className="v2-schedule-timeline__caption">
                            <span className="v2-schedule-timeline__clock" aria-hidden="true">{event.clock}</span>
                            <span className="v2-schedule-timeline__title">{event.title}</span>
                            {event.byline && <span className="v2-schedule-timeline__byline">{event.byline}</span>}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ))}
              </div>
            </div>
          ))}
          <V2ScheduleNow date={date} start={start} end={end} locale={locale} label={labels.now} placement="horizontal" />
        </div>
      </div>
      <V2ScheduleTimelineDialog dialog={dialog} event={selected} onClose={() => setSelected(null)} closeLabel={labels.close} />
    </div>
  );
}
