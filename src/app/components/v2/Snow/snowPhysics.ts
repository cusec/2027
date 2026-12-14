export type SnowLedge = {
  left: number;
  right: number;
  top: number;
  depths: Float32Array;
};

const EDGE_WIDTH = 12;
const MAX_DEPTH = 11;

function column(ledge: SnowLedge, x: number) {
  return (x - ledge.left) / (ledge.right - ledge.left) * (ledge.depths.length - 1);
}

export function snowDepth(ledge: SnowLedge, x: number) {
  const position = Math.max(0, Math.min(ledge.depths.length - 1, column(ledge, x)));
  const index = Math.floor(position);
  const first = ledge.depths[index];
  const next = ledge.depths[index + 1] ?? first;
  const shoulder = Math.max(0, Math.min(1, (x - ledge.left) / EDGE_WIDTH, (ledge.right - x) / EDGE_WIDTH));
  return (first + (next - first) * (position - index)) * shoulder;
}

export function firstSnowLanding<T extends SnowLedge>(ledges: T[], x: number, from: number, to: number) {
  let landing: T | undefined;
  let earliest = Infinity;
  for (const ledge of ledges) {
    if (x < ledge.left || x > ledge.right) continue;
    const surface = ledge.top - snowDepth(ledge, x);
    if (from <= surface && to >= surface && surface < earliest) {
      earliest = surface;
      landing = ledge;
    }
  }
  return landing;
}

// A shallow pile collects snow. A flake that reaches a shoulder or a full
// part of the pile slides toward the nearest side instead.
export function settleSnow(ledge: SnowLedge, x: number, amount: number): -1 | 0 | 1 {
  const index = Math.round(column(ledge, x));
  const left = x - ledge.left;
  const right = ledge.right - x;
  if (Math.min(left, right) < EDGE_WIDTH || ledge.depths[index] >= MAX_DEPTH - 0.6) {
    return left <= right ? -1 : 1;
  }

  ledge.depths[index] = Math.min(MAX_DEPTH, ledge.depths[index] + amount);
  if (index > 0) ledge.depths[index - 1] = Math.min(MAX_DEPTH, ledge.depths[index - 1] + amount * 0.44);
  if (index + 1 < ledge.depths.length) {
    ledge.depths[index + 1] = Math.min(MAX_DEPTH, ledge.depths[index + 1] + amount * 0.44);
  }
  return 0;
}
