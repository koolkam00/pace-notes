import { NARROW_ROUTE, routeBox } from './course-route-box';

/**
 * Where the names of a route's two ends stand on a course page's instrument (components/course/CourseInstrument.client.tsx).
 * Worked out by the server: no input of the reader's changes it, so the browser is sent the places and not this search
 * (December 22, 2026).
 */
const pc = (v: number) => `${(v * 100).toFixed(2)}%`;

type Pt = [number, number];
/** The px a wide screen's route leaves free at its sides (course.css), so a name fits beside either end. */
const WIDE_SIDE = 100;
/** A name's box from its mark, in px, and its leader (none where the box stands beside the mark). */
type Spot = { x: number; y: number; len: number; turn: number };
const NAME_H = 12;

/** The route's box in px in a column `room` px wide: a phone's (course.css `--route-h`: 72 px, 88 px for a tall route, 132 px for
 *  a narrow one) and a wide screen's (190 px, 220 px for a narrow one). */
const phoneBox = (ratio: number, room: number): Pt => { const H = ratio < NARROW_ROUTE ? 132 : ratio < 1.8 ? 88 : 72, W = Math.min(room, H * ratio); return [W, W / ratio]; };
const wideBox = (ratio: number, room: number): Pt => { const W = Math.min(room - WIDE_SIDE, (ratio < NARROW_ROUTE ? 220 : 190) * ratio); return [W, W / ratio]; };
/** The columns a spot has to hold in (less the instrument's 8 px either side), px: a 360 px phone and a 195 px screen
 *  (200% zoom), which has a spot of its own; a 1440 px screen and a 900 px one. */
const PHONE_ROOMS = [312], ZOOM_ROOMS = [147], WIDE_ROOMS = [600, 400];

/**
 * Where a name stands beside its mark: the nearest spot, tried round the mark and then further out, whose box is inside
 * the column and clear of the whole route, of the other marks and names and of the corner label, in every one of
 * the boxes the same px offsets are drawn in (until December 22, 2026 only in the widest: at 1024 px "Finish" ran 30 px
 * past the page's column and at 195 px it was cut; the site-ten review, round 3). Where no spot clears them all, the
 * narrow ones give way and course.css keeps the name inside the column. A name never masks the line (it did until December 22, 2026, on a halo of the page): where the nearest clear spot is
 * off the mark, a 1 px leader joins them, and a spot whose leader crosses the route costs more.
 * First of all (December 23, 2026, review round 4) the name is tried beside its mark, level with it, on the side away from
 * the route, and no spot stands on the place the instrument opens on: Boston's "Finish" stood under the open ring at
 * mile 21, and read as its name.
 */
type Ground = { box: Pt; room: number; taken: [number, number, number, number][] };
function nameSpot(pts: Pt[], grounds: Ground[], at: Pt, w: number, others: Pt[]): Spot {
  const drawn = grounds.map(({ box: [W, h], room, taken }) => {
    const dots: Pt[] = [];
    for (let i = 1; i < pts.length; i += 1) {
      const [ax, ay] = [pts[i - 1][0] * W, pts[i - 1][1] * h], [bx, by] = [pts[i][0] * W, pts[i][1] * h];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 2));
      for (let k = 0; k <= n; k += 1) dots.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
    }
    const side = (room - W) / 2;
    return { dots, side, W, h, x0: at[0] * W, y0: at[1] * h, blocked: [...taken, [-side - 8, -22, 74, 18]] as Ground['taken'] };
  });
  const clearAt = (x: number, y: number) => ({ dots, side, W, h, x0, y0, blocked }: (typeof drawn)[number]) => {
    const [bx, by] = [x0 + x, y0 + y];
    return !(bx < -side || bx + w > W + side || by < -20 || by + NAME_H > h + 20)
      && !blocked.some(([ox, oy, ow, oh]) => bx < ox + ow + 3 && bx + w + 3 > ox && by < oy + oh + 2 && by + NAME_H + 2 > oy)
      && !dots.some(([px, py]) => px > bx - 4 && px < bx + w + 4 && py > by - 4 && py < by + NAME_H + 4);
  };
  // Level with the mark, or up to 5 px off it where a corner label or the line needs that much.
  const beside = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5].map((d) => ({ x: at[0] >= 0.5 ? 15 : -15 - w, y: d - NAME_H / 2, len: 0, turn: 0 }));
  let found: Spot | null = beside.find((b) => drawn.every(clearAt(b.x, b.y))) ?? null;
  for (let use = drawn.length; use > 0 && !found; use -= 1) {
    let best = Infinity;
    // The box's near side stands 14 px or more from the mark's centre: 9 px clear of a 10 px mark.
    for (let r = 14; r <= 110; r += 4) {
      if (r >= best) break;
      for (let k = 0; k < 16; k += 1) {
        const a = (k * Math.PI) / 8, dx = Math.cos(a), dy = Math.sin(a);
        // The box's nearest point stands on the ray, `r` px out; the box grows away from the mark.
        const tx = dx * r, ty = dy * r;
        const x = tx + (Math.abs(dx) < 0.2 ? -w / 2 : dx > 0 ? 0 : -w), y = ty + (Math.abs(dy) < 0.2 ? -NAME_H / 2 : dy > 0 ? 0 : -NAME_H);
        if (!drawn.slice(0, use).every(clearAt(x, y))) continue;
        const { dots, x0, y0, W, h } = drawn[0];
        const crossed = dots.filter(([px, py]) => { const q = (px - x0) * dx + (py - y0) * dy; return q > 9 && q < r && Math.abs((px - x0) * dy - (py - y0) * dx) < 2; }).length;
        // A name that stands as near another mark as its own, or across the line from it, reads as another place's: it costs
        // more, and keeps its leader however short (Barcelona's "Finish" stood beside the ring the page opens on).
        const strayed = others.some(([ox, oy]) => Math.hypot(Math.max(x0 + x - ox * W, 0, ox * W - x0 - x - w), Math.max(y0 + y - oy * h, 0, oy * h - y0 - y - NAME_H)) < r + 6);
        const len = r > 18 || crossed || strayed ? r - 9 : 0;
        // Of spots as near, the one on the side away from the middle of the route.
        const cost = r + crossed * 8 + (strayed ? 24 : 0) - ((at[0] - 0.5) * dx + (at[1] - 0.5) * dy) * 6;
        if (cost < best) { best = cost; found = { x, y, len, turn: (a * 180) / Math.PI }; }
      }
    }
  }
  const spot = found ?? { x: 14, y: -NAME_H / 2, len: 0, turn: 0 };
  grounds.forEach((g, i) => g.taken.push([drawn[i].x0 + spot.x, drawn[i].y0 + spot.y, w, NAME_H]));
  return spot;
}

type Name = { text: string; style: Record<string, string> };
/** The names of the route's ends, each placed three times: for a phone's box (at the narrowest phone, 360 px), at 200% zoom and for a wide screen's (course.css picks one). */
function placeNames(pts: Pt[], ratio: number, joined: boolean, open: Pt | null): Name[] {
  const start = pts[0], finish = pts[pts.length - 1];
  const list: [string, number, Pt][] = joined ? [['Start and finish', 87, finish]] : [['Start', 28, start], ['Finish', 34, finish]];
  const place = (boxOf: (ratio: number, room: number) => Pt, rooms: number[]) => {
    // Every mark keeps its own ground clear of the names.
    const grounds = rooms.map((room) => { const box = boxOf(ratio, room); return { box, room, taken: [start, finish, ...(open ? [open] : [])].map(([x, y], i) => { const half = i > 1 ? 11 : 5; return [x * box[0] - half, y * box[1] - half, half * 2, half * 2] as [number, number, number, number]; }) }; });
    return list.map(([, w, at]) => nameSpot(pts, grounds, at, w, [start, finish, ...(open ? [open] : [])].filter((m) => m !== at && !(joined && m === start))));
  };
  const narrow = place(phoneBox, PHONE_ROOMS), zoom = place(phoneBox, ZOOM_ROOMS), wide = place(wideBox, WIDE_ROOMS);
  const px = (v: number) => `${v.toFixed(1)}px`;
  return list.map(([text, , at], i) => ({ text, style: {
    '--x': pc(at[0]), top: pc(at[1]), '--nw': `${list[i][1]}px`,
    '--nx': px(narrow[i].x), '--ny': px(narrow[i].y), '--nl': px(narrow[i].len), '--na': `${narrow[i].turn}deg`,
    '--zx': px(zoom[i].x), '--zy': px(zoom[i].y),
    '--wx': px(wide[i].x), '--wy': px(wide[i].y), '--wl': px(wide[i].len), '--wa': `${wide[i].turn}deg`,
  } }));
}

export type RouteEnds = { oneMark: boolean; names: Name[] };
/**
 * Start and finish within 10 px of each other on a phone, where the two marks touch, are one mark with one name. Two marks
 * drawn apart are named apart: until December 23, 2026 ends up to 24 px apart shared a name whose leader ended on the bare
 * route between them (Madrid, Barcelona).
 */
export function routeEnds(route: Pt[], routeKm?: number[], openAt = 0): RouteEnds {
  const { pts, ratio } = routeBox(route);
  const start = pts[0], finish = pts[pts.length - 1];
  const [w, h] = phoneBox(ratio, PHONE_ROOMS[0]), apart = Math.hypot((finish[0] - start[0]) * w, (finish[1] - start[1]) * h);
  // Where the instrument opens, on the route.
  const at = routeKm ? openAt * routeKm[routeKm.length - 1] : 0, i = routeKm ? routeKm.findIndex((k) => k >= at) : -1;
  const t = routeKm && i > 0 ? (at - routeKm[i - 1]) / Math.max(1e-9, routeKm[i] - routeKm[i - 1]) : 0;
  const open: Pt | null = i > 0 ? [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t] : null;
  return { oneMark: apart < 10, names: placeNames(pts, ratio, apart < 10, open) };
}
