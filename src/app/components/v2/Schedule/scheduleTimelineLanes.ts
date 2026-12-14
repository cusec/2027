import { overlapColumns } from "./overlapColumns";

export function scheduleTimelineLanes<T extends { start: number; end: number }>(events: T[]) {
  const positions = overlapColumns(events);
  const lanes: T[][] = [];
  for (const event of events) {
    const lane = positions.get(event)?.column ?? 0;
    (lanes[lane] ??= []).push(event);
  }
  return lanes;
}
