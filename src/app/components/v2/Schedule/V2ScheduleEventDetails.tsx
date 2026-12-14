"use client";

import { useRef } from "react";
import type { TimelineEvent } from "./V2ScheduleTimeline";
import V2ScheduleTimelineDialog from "./V2ScheduleTimelineDialog";

// The heading of a desktop agenda card, with its title as a button that opens the talk's details.
// Its ::after stretches over the whole card (see schedule.css), so the card is the target.
export default function V2ScheduleEventDetails({ event, closeLabel }: { event: TimelineEvent; closeLabel: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <h3>
        <button
          type="button"
          className="v2-schedule__event-open"
          aria-haspopup="dialog"
          onClick={() => dialog.current?.showModal()}
        >
          {event.title}
        </button>
      </h3>
      <V2ScheduleTimelineDialog dialog={dialog} event={event} onClose={() => {}} closeLabel={closeLabel} />
    </>
  );
}
