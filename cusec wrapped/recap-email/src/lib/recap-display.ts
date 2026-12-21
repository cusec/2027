// Turn recap values into short labels that fit the screen.
// Keep exact large totals available, and do not turn unknown values into zero.
// Both website and email use these helpers so their labels agree.

import type { Points } from "../types/recap";

// Presentation only: the underlying points never change. Large totals get a
// short label in the card and their exact value in supporting text below it.
export function displayPoints(value: number | null) {
  if (value === null) return { label: "N/A", exact: "Unavailable", compact: false };
  const exact = value.toLocaleString("en-CA");
  const compact = value >= 10_000;
  return {
    label:
      value >= 1e15
        ? new Intl.NumberFormat("en-CA", { maximumFractionDigits: 1 }).format(
            value / 1e15,
          ) + "Q"
        : compact
          ? new Intl.NumberFormat("en-CA", {
              notation: "compact",
              maximumFractionDigits: 1,
            }).format(value)
          : exact,
    exact,
    compact,
  };
}

export function exactPointsNote(points: Points): string | null {
  const entries = [
    ["Collected", points.collected],
    ["Redeemed", points.redeemed],
    ["Remaining", points.remaining],
  ] as const;
  return entries.some(([, value]) => displayPoints(value).compact)
    ? "Exact points: " +
        entries
          .map(([label, value]) => `${label}: ${displayPoints(value).exact}`)
          .join(" · ")
    : null;
}

export function collectibleTitle(name: string): string {
  // Known long catalogue titles get readable labels, while the full original
  // name remains in a separate list. Never discard an unknown title silently.
  if (/career.*(?:raffle|package|coach)/i.test(name)) return "Career raffle";
  if (/coffee.*(?:chat|raffle)/i.test(name)) return "Coffee-chat raffle";
  if (/squishy/i.test(name)) return "Fidget squishy";
  if (/scavenger.hunt.*completion/i.test(name)) return "Hunt completion";
  if (/workshop.*achievement/i.test(name)) return "Workshop badge";
  if (/community.*networking/i.test(name)) return "Community badge";
  return Array.from(name).length > 24
    ? Array.from(name).slice(0, 24).join("").trimEnd() + "…"
    : name;
}
