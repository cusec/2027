"use client";

import { useId, type RefObject } from "react";
import type { TimelineEvent } from "./V2ScheduleTimeline";

export default function V2ScheduleTimelineDialog({ dialog, event, onClose, closeLabel }: {
  dialog: RefObject<HTMLDialogElement | null>;
  event: TimelineEvent | null;
  onClose: () => void;
  closeLabel: string;
}) {
  const titleId = useId();
  return (
    <dialog className="v2-schedule-timeline__dialog" ref={dialog} aria-labelledby={titleId} onClose={onClose}>
      <h2 id={titleId}>{event?.title}</h2>
      {event && (
        <>
          {event.byline && <p className="v2-schedule-timeline__dialog-byline">{event.byline}</p>}
          <p>{event.time} · {event.location}{event.vip ? " · " + event.vip : ""}</p>
          {event.description && <p className="v2-schedule-timeline__dialog-description">{event.description}</p>}
        </>
      )}
      <button className="v2-btn v2-btn--primary" type="button" onClick={() => dialog.current?.close()}>{closeLabel}</button>
    </dialog>
  );
}
