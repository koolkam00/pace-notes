/**
 * A route under this many times as wide as it is tall (Chicago, New York City, Sydney) is drawn taller, in a thinner line
 * with smaller marks: at a phone's usual 88 px Chicago was 30 px wide, a knot (December 23, 2026, review round 5).
 */
export const NARROW_ROUTE = 0.8;

/** The route of a course page's instrument in its own box: each point as fractions of the box, and the box's width over its height. */
export function routeBox(route: [number, number][]): { pts: [number, number][]; ratio: number } {
  const xs = route.map((p) => p[0]), ys = route.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  const w = Math.max(1e-6, Math.max(...xs) - x0);
  // A route that is nearly one straight line still gets a box a sixth as tall as it is wide.
  const hRaw = Math.max(...ys) - y0, h = Math.max(hRaw, w / 6);
  const off = (h - hRaw) / 2;
  return { pts: route.map(([x, y]) => [(x - x0) / w, (y - y0 + off) / h] as [number, number]), ratio: w / h };
}
