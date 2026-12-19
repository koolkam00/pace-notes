import { courseSlug } from '@/lib/tools/links';

/** A course's route as a small outline: the path in a 40 × 24 box and its last point (the finish). */
export interface CourseOutline { d: string; end: [number, number] }

const W = 40, H = 24, PAD = 3, MAX_POINTS = 28;

/**
 * Each course's route outline for the planner's course box, by slug, from course-geometry.json's `route` (points in a
 * unit square, north up). The route is thinned to at most 28 evenly spaced points, its first and last kept, and fitted
 * inside the box at one scale on both axes, so the shape stays the course's own. A course with no route has no outline.
 */
export function courseOutlines(courses: { city: string; route?: number[][] }[] | undefined): Record<string, CourseOutline> {
  const out: Record<string, CourseOutline> = {};
  for (const c of courses ?? []) {
    const route = (c.route ?? []).filter((p) => p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]));
    if (route.length < 3) continue;
    const n = Math.min(MAX_POINTS, route.length);
    const picked = Array.from({ length: n }, (_, i) => route[Math.round((i * (route.length - 1)) / (n - 1))]);
    const xs = picked.map((p) => p[0]), ys = picked.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const k = Math.min((W - 2 * PAD) / Math.max(x1 - x0, 1e-6), (H - 2 * PAD) / Math.max(y1 - y0, 1e-6));
    const ox = (W - (x1 - x0) * k) / 2, oy = (H - (y1 - y0) * k) / 2;
    const pts = picked.map((p): [number, number] => [Math.round((ox + (p[0] - x0) * k) * 10) / 10, Math.round((oy + (p[1] - y0) * k) * 10) / 10]);
    out[courseSlug(c.city)] = { d: pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]} ${p[1]}`).join(''), end: pts[pts.length - 1] };
  }
  return out;
}
