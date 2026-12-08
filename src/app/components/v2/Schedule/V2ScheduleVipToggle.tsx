"use client";

import { useEffect, useRef, type ChangeEvent } from "react";

const VIP_SCROLL_DURATION_MS = 850;

export default function V2ScheduleVipToggle({ label }: { label: string }) {
  const scrollFrame = useRef(0);

  useEffect(() => () => cancelAnimationFrame(scrollFrame.current), []);

  function handleChange({ currentTarget }: ChangeEvent<HTMLInputElement>) {
    cancelAnimationFrame(scrollFrame.current);
    if (!currentTarget.checked) return;

    const firstVipEvent = currentTarget
      .closest(".v2-schedule")
      ?.querySelector('[data-spotlight="vip"]');

    if (!firstVipEvent) return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      firstVipEvent.scrollIntoView({ block: "center", behavior: "instant" });
      return;
    }

    const root = document.scrollingElement ?? document.documentElement;
    const start = window.scrollY;
    const { top, height } = firstVipEvent.getBoundingClientRect();
    const target = start + top + (height - window.innerHeight) / 2;
    const end = Math.max(0, Math.min(target, root.scrollHeight - root.clientHeight));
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
