// Work through the events in start-time order. Simultaneous events occupy
// separate columns until the room clears and the next group can start.
export function overlapColumns<T extends { start: number; end: number }>(events: T[]) {
  const positions = new Map<T, { column: number; columns: number }>();
  let group: { event: T; column: number }[] = [];
  let columnEnds: number[] = [];

  function finishGroup() {
    if (columnEnds.length > 1) {
      for (const { event, column } of group) {
        positions.set(event, { column, columns: columnEnds.length });
      }
    }
    group = [];
    columnEnds = [];
  }

  for (const event of events) {
    if (columnEnds.every(end => end <= event.start)) finishGroup();

    const available = columnEnds.findIndex(end => end <= event.start);
    const column = available === -1 ? columnEnds.length : available;
    columnEnds[column] = event.end;
    group.push({ event, column });
  }
  finishGroup();

  return positions;
}
