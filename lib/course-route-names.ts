import { routeBox } from './course-route-box';

/**
 * Where the names of a route's two ends stand on a course page's instrument (components/course/CourseInstrument.client.tsx).
 * Worked out by the server: no input of the reader's changes it, so the browser is sent the places and not this search
 * (December 22, 2026).
 */
const pc = (v: number) => `${(v * 100).toFixed(2)}%`;

type Pt = [number, number];
/** A name's box from its mark, in px, and its leader (none where the box stands beside the mark). */
type Spot = { x: number; y: number; len: number; turn: number };
const NAME_H = 12;

/** The route's box in px: a phone's (course.css `--route-h`: 72 px, 88 px for a tall route) and a wide screen's. */
const phoneBox = (ratio: number): Pt => { const H = ratio < 1.8 ? 88 : 72, W = Math.min(326, H * ratio); return [W, W / ratio]; };
const wideBox = (ratio: number, room: number): Pt => { const W = Math.min(room - 16, 190 * ratio); return [W, W / ratio]; };

/**
 * Where a name stands beside its mark in a box `[W, h]` px inside `room` px: the nearest spot, tried round the mark and
 * then further out, whose box is clear of the whole route, of the other marks and names and of the two corner labels.
 * A name never masks the line (it did until December 22, 2026, on a halo of the page): where the nearest clear spot is
 * off the mark, a 1 px leader joins them, and a spot whose leader crosses the route costs more.
 */
function nameSpot(pts: Pt[], [W, h]: Pt, room: number, at: Pt, w: number, taken: [number, number, number, number][]): Spot {
  const dots: Pt[] = [];
  for (let i = 1; i < pts.length; i += 1) {
    const [ax, ay] = [pts[i - 1][0] * W, pts[i - 1][1] * h], [bx, by] = [pts[i][0] * W, pts[i][1] * h];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 2));
    for (let k = 0; k <= n; k += 1) dots.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
  }
  const side = (room - W) / 2, x0 = at[0] * W, y0 = at[1] * h;
  const blocked = [...taken, [-side - 8, -22, 42, 18], [W + side - 16, -22, 40, 18]];
  let best: Spot & { cost: number } = { x: 11, y: -NAME_H / 2, len: 0, turn: 0, cost: Infinity };
  for (let r = 10; r <= 110; r += 4) {
    if (r >= best.cost) break;
    for (let k = 0; k < 16; k += 1) {
      const a = (k * Math.PI) / 8, dx = Math.cos(a), dy = Math.sin(a);
      // The box's nearest point stands on the ray, `r` px out; the box grows away from the mark.
      const tx = dx * r, ty = dy * r;
      const x = tx + (Math.abs(dx) < 0.2 ? -w / 2 : dx > 0 ? 0 : -w), y = ty + (Math.abs(dy) < 0.2 ? -NAME_H / 2 : dy > 0 ? 0 : -NAME_H);
      const [bx, by] = [x0 + x, y0 + y];
      if (bx < -side || bx + w > W + side || by < -20 || by + NAME_H > h + 20) continue;
      if (blocked.some(([ox, oy, ow, oh]) => bx < ox + ow + 3 && bx + w + 3 > ox && by < oy + oh + 2 && by + NAME_H + 2 > oy)) continue;
      if (dots.some(([px, py]) => px > bx - 4 && px < bx + w + 4 && py > by - 4 && py < by + NAME_H + 4)) continue;
      const len = r > 14 ? r - 9 : 0;
      const crossed = len ? dots.filter(([px, py]) => { const q = (px - x0) * dx + (py - y0) * dy; return q > 9 && q < r && Math.abs((px - x0) * dy - (py - y0) * dx) < 2; }).length : 0;
      // Of spots as near, the one on the side away from the middle of the route.
      const cost = r + crossed * 8 - ((at[0] - 0.5) * dx + (at[1] - 0.5) * dy) * 6;
      if (cost < best.cost) best = { x, y, len, turn: (a * 180) / Math.PI, cost };
    }
  }
  taken.push([x0 + best.x, y0 + best.y, w, NAME_H]);
  return best;
}

type Name = { text: string; style: Record<string, string> };
/** The names of the route's ends, each placed twice: for a phone's box (at the narrowest phone, 360 px) and for a wide screen's (course.css picks one). */
function placeNames(pts: Pt[], ratio: number, joined: boolean): Name[] {
  const start = pts[0], finish = pts[pts.length - 1], mid: Pt = [(start[0] + finish[0]) / 2, (start[1] + finish[1]) / 2];
  const list: [string, number, Pt][] = joined ? [['Start and finish', 87, mid]] : [['Start', 28, start], ['Finish', 34, finish]];
  const place = (box: Pt, room: number) => {
    // Every mark keeps its own ground clear of the names.
    const taken: [number, number, number, number][] = [start, finish].map(([x, y]) => [x * box[0] - 5, y * box[1] - 5, 10, 10]);
    return list.map(([, w, at]) => nameSpot(pts, box, room, at, w, taken));
  };
  const narrow = place(phoneBox(ratio), 312), wide = place(wideBox(ratio, 600), 600);
  const px = (v: number) => `${v.toFixed(1)}px`;
  return list.map(([text, , at], i) => ({ text, style: {
    left: pc(at[0]), top: pc(at[1]),
    '--nx': px(narrow[i].x), '--ny': px(narrow[i].y), '--nl': px(narrow[i].len), '--na': `${narrow[i].turn}deg`,
    '--wx': px(wide[i].x), '--wy': px(wide[i].y), '--wl': px(wide[i].len), '--wa': `${wide[i].turn}deg`,
  } }));
}

export type RouteEnds = { oneMark: boolean; names: Name[] };
/** Start and finish within 24 px of each other on a phone (a loop) have one name; within 10 px they are one mark too. */
export function routeEnds(route: Pt[]): RouteEnds {
  const { pts, ratio } = routeBox(route);
  const start = pts[0], finish = pts[pts.length - 1];
  const [w, h] = phoneBox(ratio), apart = Math.hypot((finish[0] - start[0]) * w, (finish[1] - start[1]) * h);
  return { oneMark: apart < 10, names: placeNames(pts, ratio, apart < 24) };
}
