"use client";

import { useEffect, useRef, type ChangeEvent } from "react";

const VIP_SCROLL_DURATION_MS = 850;

export default function V2ScheduleVipToggle({ label }: { label: string }) {
  const scrollFrame = useRef(0);

  useEffect(() => () => cancelAnimationFrame(scrollFrame.current), []);

  function handleChange({ currentTarget }: ChangeEvent<HTMLInputElement>) {
    cancelAnimationFrame(scrollFrame.current);
    if (!currentTarget.checked) return;

    const schedule = currentTarget.closest(".v2-schedule");
    if (!schedule) return;
    const vipEvents = [...schedule.querySelectorAll<HTMLElement>('[data-spotlight="vip"]')]
      .filter(event => event.getClientRects().length)
      .sort((a, b) => Number(a.dataset.start ?? 0) - Number(b.dataset.start ?? 0));
    const firstVipEvent = vipEvents[0];

    if (!firstVipEvent) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timeline = firstVipEvent.closest<HTMLElement>(".v2-schedule-timeline__viewport");
    if (timeline) {
      const viewport = timeline.getBoundingClientRect();
      const card = firstVipEvent.getBoundingClientRect();
      const rail = timeline.querySelector(".v2-schedule-timeline__rail")?.getBoundingClientRect().width ?? 0;
      const lead = Math.max(0, (viewport.width - rail - card.width) / 2);
      timeline.scrollBy({
        left: card.left - viewport.left - rail - lead,
        behavior: reducedMotion ? "instant" : "smooth",
      });
    }

    if (reducedMotion && !timeline) {
      firstVipEvent.scrollIntoView({ block: "center", behavior: "instant" });
      return;
    }

    const root = document.scrollingElement ?? document.documentElement;
    const start = window.scrollY;
    const { top, height } = firstVipEvent.getBoundingClientRect();
    const target = start + top + (height - window.innerHeight) / 2;
    const end = Math.max(0, Math.min(target, root.scrollHeight - root.clientHeight));
    if (reducedMotion) {
      window.scrollTo({ top: end, behavior: "instant" });
      return;
    }
    if (Math.abs(end - start) < 1) return;

    const startedAt = performance.now();
    let lastPosition = start;

    function scroll(now: number) {
      if (!firstVipEvent?.isConnected || Math.abs(window.scrollY - lastPosition) > 1) return;

      const progress = Math.max(0, Math.min((now - startedAt) / VIP_SCROLL_DURATION_MS, 1));
      const eased = (1 - Math.cos(progress * Math.PI)) / 2;
      window.scrollTo({ top: start + (end - start) * eased, behavior: "instant" });
      lastPosition = window.scrollY;

      if (progress < 1) scrollFrame.current = requestAnimationFrame(scroll);
    }

    scrollFrame.current = requestAnimationFrame(scroll);
  }

  return (
    <label className="v2-schedule__vip-toggle">
      <input
        className="v2-sr v2-schedule__vip-input"
        type="checkbox"
        role="switch"
        onChange={handleChange}
      />
      <span className="v2-schedule__vip-switch" aria-hidden="true" />
      <span>{label}</span>
    </label>
  );
}
