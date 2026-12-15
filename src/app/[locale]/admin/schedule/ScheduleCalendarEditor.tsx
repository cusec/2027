"use client";

import { useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { overlapColumns } from "@/app/components/v2/Schedule/overlapColumns";
import type { ProgramEvent } from "@/app/components/v2/Schedule/scheduleProgram";
import { scheduleInterval } from "@/lib/schedule";
import type { ScheduleEdit, ScheduleEditFields } from "@/lib/scheduleEditFields";
import ScheduleEventForm from "./ScheduleEventForm";

type Row = {
  event: ProgramEvent & { programId: string };
  edit?: ScheduleEdit;
  defaults: ScheduleEditFields;
};

const PIXELS_PER_MINUTE = 2.4;

export default function ScheduleCalendarEditor({ day, rows }: { day: string; rows: Row[] }) {
  const t = useTranslations("V2.scheduleAdmin");
  const program = useTranslations("V2.schedule.program");
  const dialog = useRef<HTMLDialogElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const dialogTitle = useId();
  const [selected, setSelected] = useState<Row | "new" | null>(null);
  const [saved, setSaved] = useState(false);
  const events = rows.flatMap(row => {
    const interval = scheduleInterval(row.event.startTime, row.event.endTime);
    return interval ? [{ ...row, ...interval, end: Math.max(interval.end, interval.start + 26) }] : [];
  }).sort((a, b) => a.start - b.start);
  const start = Math.floor(Math.min(540, ...events.map(event => event.start)) / 60) * 60;
  const end = Math.ceil(Math.max(600, ...events.map(event => event.end)) / 60) * 60;
  const hours = Array.from({ length: (end - start) / 60 }, (_, index) => start + index * 60);
  const lanes = [
    { id: "hall", label: program("room.hall") },
    { id: "foyer", label: program("room.foyer") },
    { id: "rbc", label: program("room.rbc") },
    { id: "all", label: t("allRooms") },
    { id: "offsite", label: program("room.offsite") },
  ];
  const row = selected === "new" ? undefined : selected ?? undefined;

  function open(event: Row | "new") {
    setSaved(false);
    setSelected(event);
    dialog.current?.showModal();
  }

  return (
    <>
      <div className="v2-schedule-admin__toolbar">
        <button ref={addButton} className="v2-btn v2-btn--primary" type="button" onClick={() => open("new")}>{t("add")}</button>
        <p role="status">{saved && t("saved")}</p>
      </div>
      {events.length === 0 && <p>{t("empty")}</p>}
      <div className="v2-schedule-admin__scroll" tabIndex={0} role="region" aria-label={t("calendar")}>
        <div className="v2-schedule-admin__grid">
          <div aria-hidden="true">
            <div className="v2-schedule-admin__lane-title" />
            {hours.map(minute => <div className="v2-schedule-admin__hour" key={minute}>{String(Math.floor(minute / 60)).padStart(2, "0")}:00</div>)}
          </div>
          {lanes.map(lane => {
            const sessions = events.filter(({ event }) => {
              const room = event.room ?? (event.track === "B" ? "foyer" : "all");
              return room === lane.id;
            });
            const slots = overlapColumns(sessions);
            return (
              <section key={lane.id} aria-label={lane.label}>
                <h2 className="v2-schedule-admin__lane-title">{lane.label}</h2>
                <div className="v2-schedule-admin__lane" style={{ height: (end - start) * PIXELS_PER_MINUTE }}>
                  {sessions.map(event => {
                    const slot = slots.get(event) ?? { column: 0, columns: 1 };
                    const time = `${event.event.startTime}–${event.event.endTime}`;
                    return (
                      <button
                        key={event.event.programId}
                        className="v2-schedule-admin__event"
                        data-color={event.event.color}
                        style={{
                          insetBlockStart: (event.start - start) * PIXELS_PER_MINUTE,
                          height: (event.end - event.start) * PIXELS_PER_MINUTE,
                          insetInlineStart: `${slot.column * 100 / slot.columns}%`,
                          width: `${100 / slot.columns}%`,
                        }}
                        type="button"
                        title={`${time} · ${event.event.title}`}
                        onClick={() => open(event)}
                      >
                        <span>{time}</span>
                        <strong>{event.event.title}</strong>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>
      <dialog ref={dialog} className="v2-schedule-admin__dialog" aria-labelledby={dialogTitle} onClose={() => setSelected(null)}>
        {selected && <>
          <h2 id={dialogTitle}>{row?.event.title ?? t("add")}</h2>
          <ScheduleEventForm
            id={row?.event.programId}
            initialRevision={row?.edit?.revision ?? 0}
            initialFields={row?.edit?.fields}
            defaults={row?.defaults ?? {}}
            day={day}
            onCancel={() => dialog.current?.close()}
            onSaved={() => {
              dialog.current?.close();
              addButton.current?.focus();
              setSaved(true);
            }}
          />
        </>}
      </dialog>
    </>
  );
}
