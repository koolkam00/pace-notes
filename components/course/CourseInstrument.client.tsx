'use client';

import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { useUnits } from '@/components/UnitsProvider';
import Steppers from '@/components/viz/Steppers';
import { elevationAt, heightScale, lastPlace, MARATHON_KM, placeAt, placeKm, placeReading, placeValue, scaleMetres, type CourseProfile } from '@/lib/course-profile';
import type { UnitSystem } from '@/lib/units';

/**
 * The route instrument at the top of a course page (the site-ten spec, section 7): the route's outline over its
 * elevation profile, and one place chosen on both. One selection drives three things: the ring on the route, the ring
 * and needle on the profile, and the readout. Drag the profile or its pill, step a mile (a kilometre) with the two
 * buttons or Left and Right, jump to the start and finish with Home and End. The profile is a slider whose value text is
 * the readout. A selection is an open ink ring, never orange (spec 0.2).
 *
 * The server draws it at the place it opens on, in miles; the browser redraws it in the reader's units. Lines are SVG
 * stretched to their boxes with non-scaling strokes; rings, labels and the needle are positioned in per cent, so nothing
 * is measured in script. Elevation is context: it adjusts nothing.
 *
 * Since December 19, 2026 (the site-ten review, round 1): the outline is named "Route" with a north mark (it is drawn
 * north up; analysis/build_course_geometry.py), so a route that runs one way across its box is not read as a second
 * chart; the profile is filled only on a scale that starts at zero (a fill rising from 100 ft drew a height that is not
 * there); and the grade is the one over the mile (kilometre) behind the place.
 *
 * Since December 22, 2026 (review round 2): every place is a whole mile or kilometre, or an end; the height, its unit and
 * its grade are one line; the two ends' names stand clear of the route's line, on a short leader where they must stand
 * off; and the axis keeps every label, the needle ending on the axis and the pill under the labels.
 */
type Props = {
  route: [number, number][]; routeKm: number[]; routeLen: number;
  profile: CourseProfile;
  /** Whether the readout gives a grade (a corrected profile only). */
  graded: boolean;
  openKm: number;
  /** The race, for the slider's name. */
  race: string;
  /** The route's totals under the profile, drawn by the server. */
  totals?: ReactNode;
};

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

type Name = { text: string; style: CSSProperties };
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
  } as CSSProperties }));
}

const X_TICKS: Record<UnitSystem, number[]> = { mi: [0, 5, 10, 15, 20, 27], km: [0, 10, 20, 30, 43] };

export default function CourseInstrument({ route, routeKm, routeLen, profile, graded, openKm, race, totals }: Props) {
  const { units } = useUnits();
  // The place is a whole mark of the unit it is drawn in; when the reader's units change it keeps its spot on the course.
  const [sel, setSel] = useState<{ u: UnitSystem; place: number }>(() => ({ u: 'mi', place: placeAt(openKm, 'mi') }));
  const [dragging, setDragging] = useState(false);
  const [said, setSaid] = useState('');
  const plot = useRef<HTMLDivElement>(null);
  useEffect(() => { setSel((s) => (s.u === units ? s : { u: units, place: placeAt(placeKm(s.place, s.u), units) })); }, [units]);
  const u = sel.u, place = sel.place;
  const last = lastPlace(u);
  const at = Math.min(place, last);
  const km = placeKm(at, u);
  const reading = placeReading(profile, at, u, graded);

  // ---- The route: its own box, the run part inked.
  const box = useMemo(() => {
    const xs = route.map((p) => p[0]), ys = route.map((p) => p[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys);
    const w = Math.max(1e-6, Math.max(...xs) - x0);
    // A route that is nearly one straight line still gets a box a sixth as tall as it is wide.
    const hRaw = Math.max(...ys) - y0, h = Math.max(hRaw, w / 6);
    const off = (h - hRaw) / 2;
    const pts = route.map(([x, y]) => [(x - x0) / w, (y - y0 + off) / h] as [number, number]);
    return { pts, ratio: w / h };
  }, [route]);
  const VB = 1000, VH = VB / box.ratio;
  const d = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${(x * VB).toFixed(1)} ${(y * VH).toFixed(1)}`).join('');
  const routeAt = (rk: number): { i: number; p: [number, number] } => {
    let i = 0;
    while (i < routeKm.length - 2 && routeKm[i + 1] < rk) i += 1;
    const span = routeKm[i + 1] - routeKm[i], t = span > 0 ? Math.min(1, Math.max(0, (rk - routeKm[i]) / span)) : 0;
    const a = box.pts[i], b = box.pts[i + 1];
    return { i, p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] };
  };
  const here = routeAt((km / MARATHON_KM) * routeLen);
  const start = box.pts[0], finish = box.pts[box.pts.length - 1];
  // Start and finish within 24 px of each other on a phone (a loop) have one name; within 10 px they are one mark too.
  const [pw, ph] = phoneBox(box.ratio), apart = Math.hypot((finish[0] - start[0]) * pw, (finish[1] - start[1]) * ph);
  const joined = apart < 24;
  const names = useMemo(() => placeNames(box.pts, box.ratio, joined), [box, joined]);

  // ---- The profile.
  const scale = heightScale(profile, u);
  const foot = scaleMetres(scale[0], u), top = scaleMetres(scale[scale.length - 1], u);
  const yOf = (m: number) => (top - m) / (top - foot);
  const line = useMemo(() => {
    const pts = profile.m.map((m, i) => [Math.min(1, (i * profile.step) / profile.len), yOf(m)] as [number, number]);
    if (pts[pts.length - 1][0] < 1) pts.push([1, pts[pts.length - 1][1]]);
    return pts.map(([x, y], i) => `${i ? 'L' : 'M'}${(x * 1000).toFixed(1)} ${(y * 100).toFixed(2)}`).join('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, foot, top]);
  const x = km / MARATHON_KM;
  const y = yOf(elevationAt(profile, km));
  const unit = u === 'mi' ? 'ft' : 'm';
  const tickText = (v: number, i: number) => `${v < 0 ? '−' : ''}${Math.abs(v).toLocaleString('en-US')}${i === scale.length - 1 ? ` ${unit}` : ''}`;
  const gutter = Math.max(44, Math.ceil(Math.max(...scale.map((v, i) => tickText(v, i).length)) * 7) + 12);

  const go = (next: number, say = false) => {
    const to = Math.min(last, Math.max(0, next));
    setSel({ u, place: to });
    if (say) setSaid(placeReading(profile, to, u, graded).spoken);
  };
  /** One whole mile (kilometre) back or on. */
  const step = (by: -1 | 1, say = false) => go(at + by, say);
  const fromPointer = (e: PointerEvent) => {
    const r = plot.current?.getBoundingClientRect();
    if (!r || r.width <= 0) return;
    go(placeAt(((e.clientX - r.left) / r.width) * MARATHON_KM, u));
  };
  const onKey = (e: KeyboardEvent) => {
    const move: Record<string, () => void> = {
      ArrowLeft: () => step(-1), ArrowDown: () => step(-1), ArrowRight: () => step(1), ArrowUp: () => step(1),
      PageDown: () => go(at - 5), PageUp: () => go(at + 5), Home: () => go(0), End: () => go(last),
    };
    if (!move[e.key]) return;
    e.preventDefault();
    move[e.key]();
  };

  return (
    <figure className={`cinst${dragging ? ' is-dragging' : ''}`}>
      <div className="cinst-route" aria-hidden="true">
        <span className="cinst-corner is-route">Route</span>
        <span className="cinst-corner is-north"><svg viewBox="0 0 8 10" width="8" height="10" focusable="false"><path d="M4 9.5V1M1 4l3-3 3 3" /></svg>N</span>
        <div className={`cinst-route-box${box.ratio < 1.8 ? ' is-tall' : ''}`} style={{ '--ratio': box.ratio.toFixed(4) } as CSSProperties}>
          <svg viewBox={`0 0 ${VB} ${VH.toFixed(1)}`} preserveAspectRatio="none" focusable="false">
            <path className="cinst-route-all" d={d(box.pts)} vectorEffect="non-scaling-stroke" />
            <path className="cinst-route-run" d={d([...box.pts.slice(0, here.i + 1), here.p])} vectorEffect="non-scaling-stroke" />
          </svg>
          {apart < 10 ? <i className="cinst-mark is-both" style={{ left: pc(finish[0]), top: pc(finish[1]) }} /> : (
            <>
              <i className="cinst-mark is-start" style={{ left: pc(start[0]), top: pc(start[1]) }} />
              <i className="cinst-mark is-finish" style={{ left: pc(finish[0]), top: pc(finish[1]) }} />
            </>
          )}
          {names.map((n) => <Fragment key={n.text}><i className="cinst-leader" style={n.style} /><span className="cinst-name" style={n.style}>{n.text}</span></Fragment>)}
          <i className="cinst-ring" style={{ left: pc(here.p[0]), top: pc(here.p[1]) }} />
        </div>
      </div>
      <div className="cinst-readout">
        <div className="cinst-readout-text" aria-hidden="true">
          <span className="cinst-key">{reading.label}</span>
          <span className="cinst-value"><b>{reading.value}</b> <span className="cinst-unit">{reading.unit}{reading.grade ? ` · ${reading.grade}` : ''}</span></span>
        </div>
        <Steppers name={u === 'mi' ? 'mile' : 'kilometre'} onStep={(by) => step(by, true)} atStart={at <= 0} atEnd={at >= last} />
      </div>
      <p className="sr-only" aria-live="polite">{said}</p>
      <div className="cprof" role="slider" tabIndex={0} aria-label={`Place on the ${race} course`} aria-orientation="horizontal"
        aria-valuemin={0} aria-valuemax={placeValue(last, u)} aria-valuenow={placeValue(at, u)} aria-valuetext={reading.spoken}
        style={{ '--y-gutter': `${gutter}px` } as CSSProperties}
        onKeyDown={onKey}
        onPointerDown={(e) => { if (e.button > 0) return; e.currentTarget.setPointerCapture(e.pointerId); setDragging(true); fromPointer(e); }}
        onPointerMove={(e) => { if (dragging) fromPointer(e); }}
        onPointerUp={() => setDragging(false)} onPointerCancel={() => setDragging(false)}>
        <div className="cprof-plot" ref={plot}>
          {scale.map((v, i) => <div key={v} className={`cprof-grid${i ? '' : ' is-foot'}`} style={{ top: pc(1 - i / (scale.length - 1)) }}><span>{tickText(v, i)}</span></div>)}
          <svg viewBox="0 0 1000 100" preserveAspectRatio="none" focusable="false" aria-hidden="true">
            {/* Filled only from zero: on a scale with any other foot the line alone is drawn. */}
            {scale[0] === 0 ? <path className="cprof-area" d={`${line}L1000 100L0 100Z`} /> : null}
            <path className="cprof-line" d={line} vectorEffect="non-scaling-stroke" />
          </svg>
          {X_TICKS[u].map((t) => {
            const end = t === last;
            return <span key={t} className={`cprof-x${t === 0 ? ' is-first' : end ? ' is-last' : ''}`} style={{ left: pc(placeKm(t, u) / MARATHON_KM) }}>{t === 0 ? 'Start' : end ? `${placeValue(t, u)} ${u}` : t}</span>;
          })}
          <i className="cprof-needle" style={{ left: pc(x) }} />
          <i className="cprof-ring" style={{ left: pc(x), top: pc(y) }} />
          <i className="cprof-thumb" style={{ left: pc(x) }} />
        </div>
      </div>
      {totals}
    </figure>
  );
}
