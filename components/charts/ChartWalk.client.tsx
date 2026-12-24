'use client';
import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import Steppers from '@/components/viz/Steppers';
import { walkText, type Walk } from '@/lib/charts/walk';
import type { RingAt } from './ChartSvg';

/**
 * The readout and the slider of a Top 100 chart's page (the site-ten spec, sections 0.5 and 4). Above the plot: what is
 * selected, its figure and unit, one comparison line (its number in the signal ink only where it is the headline's reading), and at the right the two
 * steppers. The plot is a slider (role="slider", its value text the readout's sentence): Left and Right step one mark,
 * Home and End jump to the ends, a tap picks the nearest mark and, on a chart whose marks run across, a sideways drag
 * moves through them while an up-and-down one scrolls the page (touch-action: pan-y). Where the reader is shows as an
 * open ink ring on the axis under the mark, never in orange: orange is the reading.
 *
 * The server draws the chart (once for each column width, `layers`), its marks' words (lib/charts/walk.ts) and where each ring sits
 * (components/charts/ChartSvg.tsx chartRings); this island only moves between them. A live line speaks a step made with
 * a stepper; the focused slider speaks its own value.
 */
export default function ChartWalk({ walk, layers, label, axis }: {
  walk: Walk;
  /** The drawing laid out for each column width, with its marks' rings; CSS shows one layer (.cframe-layer). */
  layers: { name: string; rings: RingAt[]; node: ReactNode }[];
  /** The slider's accessible name: the chart's takeaway. */
  label: string;
  axis?: ReactNode;
}) {
  const n = walk.marks.length;
  const clamp = (i: number) => Math.max(0, Math.min(n - 1, i));
  const [index, setIndex] = useState(clamp(walk.start));
  const [said, setSaid] = useState('');
  const [dragging, setDragging] = useState(false);
  const plot = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ id: number; x: number; y: number; drag: boolean | null } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const mark = walk.marks[index];

  const go = (i: number, speak = false) => {
    const next = clamp(i);
    setIndex(next);
    if (speak) {
      clearTimeout(timer.current);
      setSaid(walkText(walk.marks[next]));
      timer.current = setTimeout(() => setSaid(''), 4000);
    }
  };
  /** The mark nearest a pointer: across the plot, or down it for a chart of rows. */
  const nearest = (clientX: number, clientY: number) => {
    // The layer on screen: the other is not displayed and has no box.
    const shown = Array.from(plot.current?.children ?? []).findIndex((el) => (el as HTMLElement).offsetWidth > 0);
    const box = shown < 0 ? null : plot.current!.children[shown].getBoundingClientRect();
    if (!box || !box.width || !box.height) return index;
    const rings = layers[shown].rings;
    const f = walk.rows ? (clientY - box.top) / box.height : (clientX - box.left) / box.width;
    let best = 0, d = Infinity;
    rings.forEach((r, i) => { const di = Math.abs((walk.rows ? r.y : r.x) - f); if (di < d) { d = di; best = i; } });
    return best;
  };
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, drag: null };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    if (g.drag === null) {
      const dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (!walk.rows && Math.abs(dx) >= 6 && Math.abs(dx) > 1.2 * Math.abs(dy)) {
        g.drag = true;
        setDragging(true);
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer is gone */ }
      } else if (Math.abs(dy) >= 6 || (walk.rows && Math.abs(dx) >= 6)) { gesture.current = null; return; } else return;
    }
    if (g.drag) go(nearest(e.clientX, e.clientY));
  };
  const end = (e: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    gesture.current = null;
    setDragging(false);
    if (!cancelled) go(nearest(e.clientX, e.clientY));
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const to = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? index + 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? index - 1
      : e.key === 'PageDown' ? index + 10 : e.key === 'PageUp' ? index - 10 : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : null;
    if (to === null) return;
    e.preventDefault();
    go(to);
  };
  const pc = (v: number) => `${(v * 100).toFixed(2)}%`;
  return (
    <div className={`cframe-walk${dragging ? ' is-dragging' : ''}`}>
      <div className="readout has-steps cframe-readout">
        <div className="readout-text" aria-hidden="true">
          <span className="readout-key">{mark.label}</span>
          <span className="cframe-val"><span className="readout-value">{mark.figure.split(/(?=[%×]$)/).map((t, i) => (i ? <span key={i} className="big-number-unit is-sign">{t}</span> : t))}</span>{mark.unit ? <span className="cframe-unit">{mark.unit}</span> : null}</span>
          {mark.cmp ? <span className={`cframe-cmp${mark.cmp.lit ? ' is-lit' : ''}`}>{mark.cmp.before ? `${mark.cmp.before} ` : null}<b>{mark.cmp.lead}</b>{mark.cmp.rest}</span> : null}
        </div>
        <Steppers name={walk.step} onStep={(by) => go(index + by, true)} atStart={index === 0} atEnd={index === n - 1} />
      </div>
      <p className="sr-only" aria-live="polite">{said}</p>
      <div className="cframe-fig">
      {axis}
      <div ref={plot} className={`cframe-plot${walk.rows ? ' is-rows' : ''}`} role="slider" tabIndex={0} aria-label={label} aria-orientation={walk.rows ? 'vertical' : 'horizontal'}
        aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={index} aria-valuetext={walkText(mark)}
        onKeyDown={onKeyDown} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={(e) => end(e, false)} onPointerCancel={(e) => end(e, true)}>
        {layers.map((layer) => {
          const ring = layer.rings[index];
          return (
            <div key={layer.name} className={`cframe-layer is-${layer.name}`}>
              {layer.node}
              {ring.from !== undefined && ring.y - ring.from > 0.04 ? <span className="cframe-needle" style={{ left: pc(ring.x), top: pc(ring.from), height: pc(ring.y - ring.from) }} aria-hidden="true" /> : null}
              <span className={`cframe-ring${ring.around ? ' is-around' : ''}`} style={{ left: pc(ring.x), top: pc(ring.y) }} aria-hidden="true" />
            </div>
          );
        })}
      </div>
      </div>
    </div>
  );
}
