"use client";

import type { CSSProperties } from "react";
import { useEffect, useState } from "react";
import { SCHEDULE_TIME_ZONE } from "@/lib/schedule";

function easternNow() {
  const now = new Date();
  const date = new Intl.DateTimeFormat("sv-SE", { timeZone: SCHEDULE_TIME_ZONE }).format(now);
  const clock = new Intl.DateTimeFormat("en-GB", {
    timeZone: SCHEDULE_TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(now);
  const [hour, minute] = clock.split(":").map(Number);
  return { date, minutes: hour * 60 + minute };
}

const NOW_CLASSES = {
  desktop: "v2-schedule__now",
  horizontal: "v2-schedule-timeline__now",
  vertical: "v2-schedule-vertical__now",
};

export default function V2ScheduleNow({ date, start, end, locale, label, placement = "desktop" }: {
  date: string;
  start: number;
  end: number;
  locale: string;
  label: string;
  placement?: keyof typeof NOW_CLASSES;
}) {
  const [now, setNow] = useState<ReturnType<typeof easternNow> | null>(null);
  useEffect(() => {
    const update = () => setNow(easternNow());
    const timer = window.setTimeout(update, 0);
    const interval = window.setInterval(update, 15_000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
    };
  }, []);

  const minute = now?.date === date ? now.minutes : undefined;
  if (minute === undefined || minute < start || minute >= end) return null;
  const localTime = new Intl.DateTimeFormat(locale, {
    hour: "numeric", minute: "2-digit", timeZone: "UTC",
  }).format(new Date(minute * 60_000));

  return (
    <div
      className={NOW_CLASSES[placement]}
      style={{ "--row": minute - start + 1, "--timeline-offset": minute - start } as CSSProperties}
    >
      <span aria-label={label + " " + localTime}>{localTime}</span>
    </div>
  );
}
