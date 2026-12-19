'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { useUnits } from '@/components/UnitsProvider';
import Steppers from '@/components/viz/Steppers';
import { elevationAt, heightScale, lastPlace, MARATHON_KM, placeAt, placeKm, placeReading, scaleMetres, type CourseProfile } from '@/lib/course-profile';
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
const X_TICKS: Record<UnitSystem, number[]> = { mi: [0, 50, 100, 150, 200, 262], km: [0, 100, 200, 300, 422] };

export default function CourseInstrument({ route, routeKm, routeLen, profile, graded, openKm, race, totals }: Props) {
  const { units } = useUnits();
  // The place is kept in tenths of the unit it is drawn in; when the reader's units change it keeps its spot on the course.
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
  // Start and finish close together (a loop) are one mark with one name.
  const joined = Math.hypot(finish[0] - start[0], (finish[1] - start[1]) / box.ratio) < 0.06;
  const nameAt = ([x, y]: [number, number], flip = false): CSSProperties => {
    const above = (y < 0.5) !== flip;
    return {
      left: pc(x), top: pc(y),
      transform: `translate(${x < 0.25 ? '-6px' : x > 0.75 ? 'calc(-100% + 6px)' : '-50%'}, ${above ? 'calc(-100% - 10px)' : '10px'})`,
    };
  };
  // Two names on the same side and near each other would print over one another: the finish's takes the other side.
  const crowd = !joined && (start[1] < 0.5) === (finish[1] < 0.5) && Math.abs(start[0] - finish[0]) < 0.3;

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
  const gutter = Math.max(44, Math.ceil(Math.max(...scale.map((v, i) => tickText(v, i).length)) * 6.6) + 10);

  const go = (next: number, say = false) => {
    const to = Math.min(last, Math.max(0, next));
    setSel({ u, place: to });
    if (say) setSaid(placeReading(profile, to, u, graded).spoken);
  };
  /** One whole mile (kilometre) back or on: from a place between two, to the nearer whole one that way. */
  const step = (by: -1 | 1, say = false) => go(by < 0 ? Math.ceil((at - 10) / 10 - 1e-9) * 10 : Math.floor((at + 10) / 10 + 1e-9) * 10, say);
  const fromPointer = (e: PointerEvent) => {
    const r = plot.current?.getBoundingClientRect();
    if (!r || r.width <= 0) return;
    go(Math.round(((e.clientX - r.left) / r.width) * last));
  };
  const onKey = (e: KeyboardEvent) => {
    const move: Record<string, () => void> = {
      ArrowLeft: () => step(-1), ArrowDown: () => step(-1), ArrowRight: () => step(1), ArrowUp: () => step(1),
      PageDown: () => go(at - 50), PageUp: () => go(at + 50), Home: () => go(0), End: () => go(last),
    };
    if (!move[e.key]) return;
    e.preventDefault();
    move[e.key]();
  };

  return (
    <figure className={`cinst${dragging ? ' is-dragging' : ''}`}>
      <div className="cinst-route" aria-hidden="true">
        <div className="cinst-route-box" style={{ '--ratio': box.ratio.toFixed(4) } as CSSProperties}>
          <svg viewBox={`0 0 ${VB} ${VH.toFixed(1)}`} preserveAspectRatio="none" focusable="false">
            <path className="cinst-route-all" d={d(box.pts)} vectorEffect="non-scaling-stroke" />
            <path className="cinst-route-run" d={d([...box.pts.slice(0, here.i + 1), here.p])} vectorEffect="non-scaling-stroke" />
          </svg>
          {joined ? <i className="cinst-mark is-both" style={{ left: pc(finish[0]), top: pc(finish[1]) }} /> : (
            <>
              <i className="cinst-mark is-start" style={{ left: pc(start[0]), top: pc(start[1]) }} />
              <i className="cinst-mark is-finish" style={{ left: pc(finish[0]), top: pc(finish[1]) }} />
            </>
          )}
          {joined ? <span className="cinst-name" style={nameAt(finish)}>Start and finish</span> : (
            <>
              <span className="cinst-name" style={nameAt(start)}>Start</span>
              <span className="cinst-name" style={nameAt(finish, crowd)}>Finish</span>
            </>
          )}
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
        aria-valuemin={0} aria-valuemax={last / 10} aria-valuenow={at / 10} aria-valuetext={reading.spoken}
        style={{ '--y-gutter': `${gutter}px` } as CSSProperties}
        onKeyDown={onKey}
        onPointerDown={(e) => { if (e.button > 0) return; e.currentTarget.setPointerCapture(e.pointerId); setDragging(true); fromPointer(e); }}
        onPointerMove={(e) => { if (dragging) fromPointer(e); }}
        onPointerUp={() => setDragging(false)} onPointerCancel={() => setDragging(false)}>
        <div className="cprof-plot" ref={plot}>
          {scale.map((v, i) => <div key={v} className={`cprof-grid${i ? '' : ' is-foot'}`} style={{ top: pc(1 - i / (scale.length - 1)) }}><span>{tickText(v, i)}</span></div>)}
          <svg viewBox="0 0 1000 100" preserveAspectRatio="none" focusable="false" aria-hidden="true">
            <path className="cprof-area" d={`${line}L1000 100L0 100Z`} />
            <path className="cprof-line" d={line} vectorEffect="non-scaling-stroke" />
          </svg>
          {X_TICKS[u].map((t) => {
            const end = t === last, f = end ? 1 : placeKm(t, u) / MARATHON_KM;
            // A label under the needle steps aside (the two ends stay: the needle sits beside them, not on them).
            const hidden = t !== 0 && !end && Math.abs(f - x) < 0.06;
            return <span key={t} className={`cprof-x${t === 0 ? ' is-first' : end ? ' is-last' : ''}${hidden ? ' is-hidden' : ''}`} style={{ left: pc(f) }}>{t === 0 ? 'Start' : end ? `${(t / 10).toFixed(1)} ${u}` : t / 10}</span>;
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
