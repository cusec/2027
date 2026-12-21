// Show the three points totals under the right labels.
// Use the shared display helpers for large numbers and unknown totals.
// This keeps the website clear without changing any calculated points.

import type { Points } from "../../types/recap";
import { displayPoints, exactPointsNote } from "../../lib/recap-display";

// Show each points value beside its label. null means the answer is unknown,
// so display "Unavailable" instead of misleading the user with a zero.
export function PointsSummary({ points }: { points: Points }) {
  // Pair each label with its own field before building the cards below.
  const items = [
    ["Collected", points.collected],
    ["Redeemed", points.redeemed],
    ["Remaining", points.remaining],
  ] as const;
  return (
    <section aria-label="Points summary">
      <h2 className="points-heading">Your points</h2>
      {/*
        Build each card from its label and value together so the three totals do not
        get mixed up.
      */}
      <div className="points-grid">
        {items.map(([label, value], index) => (
          <div
            className={`point-card ${index === 2 ? "highlight" : ""}`}
            key={label}
            aria-label={`${label}: ${displayPoints(value).exact} points`}
          >
            <span>{label}</span>
            <strong>{displayPoints(value).label}</strong>
          </div>
        ))}
      </div>
      {/* Show the service's explanation when a total is estimated. */}
      {points.basis && <p className="note">{points.basis}</p>}
      {/*
        Keep the full numbers visible below the cards when a short number label is
        used.
      */}
      {exactPointsNote(points) && (
        <p className="note exact-points">{exactPointsNote(points)}</p>
      )}
    </section>
  );
}
