"use client";

import { useEffect, useRef } from "react";
import { firstSnowLanding, settleSnow, snowDepth, type SnowLedge } from "./snowPhysics";

const FLAKE_SCALE = 1.5;
const SURFACES = ".v2 .v2-glass, .v2 .v2-pass, .v2 .v2-cam, .v2 .v2-schedule__event, .v2 .v2-schedule-timeline__event, .v2 .v2-schedule__after-events > li";

type Ledge = SnowLedge & { visible: boolean; filled: boolean };
type Flake = {
  x: number;
  y: number;
  radius: number;
  opacity: number;
  drift: number;
  speed: number;
  phase: number;
  slide?: { ledge: Ledge; offset: number; speed: number };
};

function drawBank(context: CanvasRenderingContext2D, ledge: Ledge) {
  const width = ledge.right - ledge.left;
  const samples = Math.ceil(width / 6);
  context.beginPath();
  context.moveTo(ledge.left, ledge.top + 1);
  for (let i = 0; i <= samples; i++) {
    const x = ledge.left + i / samples * width;
    context.lineTo(x, ledge.top - snowDepth(ledge, x));
  }
  context.lineTo(ledge.right, ledge.top + 1);
  context.closePath();
  context.fillStyle = "#f6fcff";
  context.shadowColor = "#6b9fcda6";
  context.shadowBlur = 3;
  context.shadowOffsetY = 1;
  context.fill();
  context.shadowBlur = 0;
  context.shadowOffsetY = 0;
}

export default function V2Snow() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const banks = new WeakMap<HTMLElement, Ledge>();
    let ledges: Ledge[] = [];
    let flakes: Flake[] = [];
    let width = 0;
    let height = 0;
    let frame = 0;
    let lastTime = 0;
    let lastMeasurement = -Infinity;
    let needsMeasurement = true;

    function flake(initial: boolean): Flake {
      return {
        x: Math.random() * width,
        y: initial ? Math.random() * height : -3 - Math.random() * 50,
        radius: (0.8 + Math.random() * 1.6) * FLAKE_SCALE,
        opacity: 0.46 + Math.random() * 0.47,
        drift: -6 + Math.random() * 16,
        speed: 53 + Math.random() * 40,
        phase: Math.random() * Math.PI * 2,
      };
    }

    function resize() {
      if (!element || !context) return;
      const bounds = element.getBoundingClientRect();
      width = bounds.width;
      height = bounds.height;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      element.width = Math.round(width * dpr);
      element.height = Math.round(height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.max(45, Math.min(145, Math.round(width * height / 7200)));
      flakes = Array.from({ length: count }, () => flake(true));
      needsMeasurement = true;
    }

    function measure() {
      for (const ledge of ledges) ledge.visible = false;
      ledges = [];
      const viewports = new Map<Element, DOMRect>();
      for (const surface of document.querySelectorAll<HTMLElement>(SURFACES)) {
        if (surface.closest(".v2-reveal:not(.is-in), [hidden], [inert]")) continue;
        const rect = surface.getBoundingClientRect();
        if (rect.height < 18 || rect.top < -14 || rect.top > height + 3) continue;
        const viewport = surface.closest(".v2-schedule-timeline__viewport");
        if (viewport && !viewports.has(viewport)) viewports.set(viewport, viewport.getBoundingClientRect());
        const clip = viewport ? viewports.get(viewport) : undefined;
        const left = Math.max(0, rect.left + 3, clip?.left ?? 0);
        const right = Math.min(width, rect.right - 3, clip?.right ?? width);
        if (right - left < 34) continue;

        let ledge = banks.get(surface);
        if (!ledge) {
          ledge = { left, right, top: rect.top, depths: new Float32Array(Math.max(3, Math.ceil((right - left) / 17))), visible: true, filled: false };
          banks.set(surface, ledge);
        }
        Object.assign(ledge, { left, right, top: rect.top, visible: true });
        ledges.push(ledge);
      }
    }

    function advance(snow: Flake, dt: number, time: number): Flake {
      if (snow.slide?.ledge.visible) {
        const { ledge, speed } = snow.slide;
        snow.slide.offset += speed * dt;
        const length = ledge.right - ledge.left;
        if (snow.slide.offset < -3 || snow.slide.offset > length + 3) {
          snow.x = speed < 0 ? ledge.left - 3 : ledge.right + 3;
          snow.y = ledge.top + 2;
          snow.speed = 47;
          snow.drift = speed * 0.32;
          snow.slide = undefined;
        } else {
          snow.x = ledge.left + snow.slide.offset;
          snow.y = ledge.top - snowDepth(ledge, snow.x) - snow.radius;
        }
        return snow;
      }

      snow.slide = undefined;
      const previousY = snow.y;
      snow.x += (snow.drift + Math.sin(time * 0.0015 + snow.phase) * 12) * dt;
      snow.y += snow.speed * dt;
      if (snow.y > height + 6 || snow.x < -40 || snow.x > width + 40) return flake(false);

      const ledge = firstSnowLanding(ledges, snow.x, previousY + snow.radius, snow.y + snow.radius);
      if (!ledge) return snow;
      // The larger outline still adds the same amount to the pile.
      const direction = settleSnow(ledge, snow.x, snow.radius * 1.24 / FLAKE_SCALE);
      if (!direction) {
        ledge.filled = true;
        return flake(false);
      }
      snow.slide = { ledge, offset: snow.x - ledge.left, speed: direction * (78 + Math.random() * 44) };
      snow.y = ledge.top - snowDepth(ledge, snow.x) - snow.radius;
      return snow;
    }

    function draw(time: number) {
      if (!context) return;
      const dt = Math.min((time - lastTime) / 1000, 0.04);
      lastTime = time;
      if (needsMeasurement || time - lastMeasurement > 160) {
        measure();
        needsMeasurement = false;
        lastMeasurement = time;
      }

      context.clearRect(0, 0, width, height);
      for (const ledge of ledges) {
        if (ledge.filled) drawBank(context, ledge);
      }
      context.fillStyle = "#faffff";
      for (let i = 0; i < flakes.length; i++) {
        const snow = flakes[i] = advance(flakes[i], dt, time);
        context.globalAlpha = snow.opacity;
        context.beginPath();
        context.arc(snow.x, snow.y, snow.radius, 0, Math.PI * 2);
        context.fill();
      }
      context.globalAlpha = 1;
      frame = requestAnimationFrame(draw);
    }

    function sync() {
      cancelAnimationFrame(frame);
      frame = 0;
      context?.clearRect(0, 0, width, height);
      if (motion.matches || document.hidden) return;
      resize();
      lastTime = performance.now();
      frame = requestAnimationFrame(draw);
    }

    function onScroll() {
      needsMeasurement = true;
    }

    sync();
    motion.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("resize", sync);
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    return () => {
      cancelAnimationFrame(frame);
      motion.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("resize", sync);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, []);

  return <canvas ref={canvas} className="v2-staging-snow" aria-hidden="true" />;
}
