'use client';

import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { useUnits } from '@/components/UnitsProvider';
import Steppers from '@/components/viz/Steppers';
import { elevationAt, heightScale, lastPlace, MARATHON_KM, placeAt, placeKm, placeReading, placeValue, scaleMetres, type CourseProfile } from '@/lib/course-profile';
import { NARROW_ROUTE, routeBox } from '@/lib/course-route-box';
import type { RouteEnds } from '@/lib/course-route-names';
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
 *
 * Later that day (review round 3): the readout says what it reads ("Elevation at mile 21"), the grade names the stretch
 * it covers and that stretch is shaded under the line, and the height scale is titled, with its foot where that is not
 * zero ("from 500 ft": Chicago's flat line stands on 500 ft of scale, not on the sea).
 *
 * December 23, 2026 (review round 5): the north mark stands beside "Route", clear of the finish's name; at the start, where
 * a course that is level throughout opens, the whole outline is inked, since none of it is behind the reader yet.
 */
type Props = {
  route: [number, number][]; routeKm: number[]; routeLen: number;
  /** The names of the route's ends and where each stands, worked out by the server (lib/course-route-names.ts). */
  ends: RouteEnds;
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

const X_TICKS: Record<UnitSystem, number[]> = { mi: [0, 5, 10, 15, 20, 27], km: [0, 10, 20, 30, 43] };

export default function CourseInstrument({ route, routeKm, routeLen, ends, profile, graded, openKm, race, totals }: Props) {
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
  const box = useMemo(() => routeBox(route), [route]);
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
  const tickText = (v: number) => `${v < 0 ? '−' : ''}${Math.abs(v).toLocaleString('en-US')}`;
  const gutter = Math.max(44, Math.ceil(Math.max(...scale.map((v) => tickText(v).length)) * 7) + 12);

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
        <div className={`cinst-route-box${box.ratio < NARROW_ROUTE ? ' is-narrow' : box.ratio < 1.8 ? ' is-tall' : ''}`} style={{ '--ratio': box.ratio.toFixed(4) } as CSSProperties}>
          <svg viewBox={`0 0 ${VB} ${VH.toFixed(1)}`} preserveAspectRatio="none" focusable="false">
            <path className="cinst-route-all" d={d(box.pts)} vectorEffect="non-scaling-stroke" />
            <path className="cinst-route-run" d={d(at ? [...box.pts.slice(0, here.i + 1), here.p] : box.pts)} vectorEffect="non-scaling-stroke" />
          </svg>
          {ends.oneMark ? <i className="cinst-mark is-both" style={{ left: pc(finish[0]), top: pc(finish[1]) }} /> : (
            <>
              <i className="cinst-mark is-start" style={{ left: pc(start[0]), top: pc(start[1]) }} />
              <i className="cinst-mark is-finish" style={{ left: pc(finish[0]), top: pc(finish[1]) }} />
            </>
          )}
          {ends.names.map((n) => <Fragment key={n.text}><i className="cinst-leader" style={n.style as CSSProperties} /><span className="cinst-name" style={n.style as CSSProperties}>{n.text}</span></Fragment>)}
          <i className="cinst-ring" style={{ left: pc(here.p[0]), top: pc(here.p[1]) }} />
        </div>
      </div>
      <div className="cinst-readout">
        <div className="cinst-readout-text" aria-hidden="true">
          <span className="cinst-key">{reading.label}</span>
          <span className="cinst-value"><b>{reading.value}</b> <span className="cinst-unit">{reading.unit}</span></span>
          {graded ? <span className="cinst-grade">{reading.grade ?? '\u00a0'}</span> : null}
        </div>
        <Steppers name={u === 'mi' ? 'mile' : 'kilometer'} onStep={(by) => step(by, true)} atStart={at <= 0} atEnd={at >= last} />
      </div>
      <p className="sr-only" aria-live="polite">{said}</p>
      <div className="cprof" role="slider" tabIndex={0} aria-label={`Place on the ${race} course`} aria-orientation="horizontal"
        aria-valuemin={0} aria-valuemax={placeValue(last, u)} aria-valuenow={placeValue(at, u)} aria-valuetext={reading.spoken}
        style={{ '--y-gutter': `${gutter}px` } as CSSProperties}
        onKeyDown={onKey}
        onPointerDown={(e) => { if (e.button > 0) return; e.currentTarget.setPointerCapture(e.pointerId); setDragging(true); fromPointer(e); }}
        onPointerMove={(e) => { if (dragging) fromPointer(e); }}
        onPointerUp={() => setDragging(false)} onPointerCancel={() => setDragging(false)}>
        <span className="cprof-title">Height above sea level, {unit}{scale[0] ? ` (from ${tickText(scale[0])})` : ''}</span>
        <div className="cprof-plot" ref={plot}>
          {reading.grade ? <i className="cprof-last" style={{ left: pc(placeKm(at - 1, u) / MARATHON_KM), right: pc(1 - x) }} /> : null}
          {scale.map((v, i) => <div key={v} className={`cprof-grid${i ? '' : ' is-foot'}`} style={{ top: pc(1 - i / (scale.length - 1)) }}><span>{tickText(v)}</span></div>)}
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
