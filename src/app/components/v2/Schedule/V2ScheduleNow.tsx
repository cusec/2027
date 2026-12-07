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

export default function V2ScheduleNow({ date, start, end, locale, label }: {
  date: string;
  start: number;
  end: number;
  locale: string;
  label: string;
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
    <div className="v2-schedule__now" style={{ "--row": minute - start + 1 } as CSSProperties}>
      <span aria-label={label + " " + localTime}>{localTime}</span>
    </div>
  );
}
