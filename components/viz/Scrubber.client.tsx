'use client';

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import Readout, { type ReadoutSide } from './Readout';
import Steppers from './Steppers';

/**
 * The scrubber (the redesign spec, section 3.5): touch the data.
 *
 * `mode="needle"` (default): a dashed 1 px ink needle down the plot, drawn behind the marks, ending in an open ink
 * ring on the axis (`.scrub-foot`). Orange stays the reading; the reader's selection is ink. The readout carries two
 * 48 px steppers (`Steppers`, "Previous/Next {stepName}") that move one point, so nothing needs a drag. With `points.y` (a histogram) the needle instead stops just
 * above the top of the column it reads, so the column itself stays in view (`points.yAlt` gives the tops under the
 * figure's other lens); while it is away from the headline's point (`home`, default `initial`) the root carries
 * is-away (the reading mark keeps its orange). A horizontal drag (a 6 px move with
 * |dx| > 1.2·|dy|) scrubs and a vertical one scrolls (touch-action: pan-y); a tap sets the needle; on desktop, hover moves
 * it and leaving returns it to the last tap. The needle sits on the nearest point and never eases; within 8 px of a detent
 * it snaps there, the detent's dot flashes and Android ticks (navigator.vibrate(3)).
 *
 * `mode="pick"`: the nearest point to a tap (in both directions) is ringed and read out, for dot strips, scatters and
 * waffles. No needle. With `prompt`, nothing is ringed or read out until the reader picks a point (a tap,
 * a key, or on desktop a hover): the readout holds the prompt in its reserved space, so nothing moves when it fills.
 *
 * Keyboard: role="slider"; arrows step one point, PageUp and PageDown go to the next and previous detent (with none that
 * way, ten points toward that end, as the ARIA slider pattern's larger step), Home and End to the ends. The readout
 * redraws every frame; its sr-only live line (a literal aria-live="polite") updates once the value has settled for
 * 150 ms, and only once the reader has moved the needle: on load it stays empty, so a screen reader hears the page's own
 * words first, not a reading before its H1 (the predictor's status line waits the same way; a scrolly's 'scrub-to'
 * moves the needle without speaking). It speaks only for a move the focused slider's own value does not announce, and
 * empties four seconds later. The default position is the detent the headline names, so the H1 and the readout agree.
 * Without JavaScript the slider is no focus stop and its steppers and axis ring are hidden (app/layout.tsx), so nothing invites a
 * move that cannot happen.
 */
export type ScrubPoints = {
  /** x of each point as a fraction of the plot (0 left, 1 right), in reading order. */
  x: number[];
  /** y of each point as a fraction from the top: where the ring sits (pick mode), or the top of the column the needle stops above (needle mode). */
  y?: number[];
  /** The column tops under the figure's other lens (data-k="ratio"), when it draws its columns differently. */
  yAlt?: number[];
  /** Needle mode: where the needle crosses the subject line at each point (a fraction from the top), marked with a dot
   * while the needle is away from the headline's point (at home the chart's own reading mark is there). */
  dot?: number[];
  keys: string[];
  values: string[];
  /** Up to two side values, each under one key. A key that changed from point to point ("Under 4:00", "Under 4:30") read
   *  as the same measure jumping (round 5 review), so a value that needs its own words carries them ("67% under 4:00"). */
  side?: (Omit<ReadoutSide, 'value' | 'after'> & { values: string[]; /** The words after the figure, one for all points or one each. */ after?: string | string[] })[];
  /** What each value counts, beside it ("finishes", "of half finishes"). */
  unit?: string;
  /** …or one for each point ("slower per year", "faster per year"). */
  units?: string[];
  /** The slider's words at each point (its aria-valuetext and live line), where the readout's keys and values run
   *  together would not say what each value is a share of ("Under 2:00: 55% of half finishes, 33% of recorded women’s,
   *  67% of recorded men’s"). Without it, "key: value, side label side value". */
  spoken?: string[];
};

type Props = {
  points: ScrubPoints;
  initial: number;
  /** The point the headline names, when the needle opens elsewhere (a scrolly's first step): away from it, is-away. */
  home?: number;
  /** Indices of the meaningful values: round marks, the best point, the value the headline names. */
  detents?: number[];
  /** The slider's accessible name ("Finishes per minute, 2:00 to 7:00"). */
  label: string;
  mode?: 'needle' | 'pick';
  /** The server-drawn plot. */
  children: ReactNode;
  axis?: ReactNode;
  tone?: 'ink' | 'signal';
  onIndex?: (index: number) => void;
  /** Pick mode: the readout's words until a point is picked ("Choose a dot to see its course"); nothing is ringed till then. */
  prompt?: string;
  /** The value axis's title in words (FrameHead's AxisTitle), drawn between the readout and the plot. */
  title?: ReactNode;
  /** What one step of the steppers is, in the singular, for their names ("Previous minute"); "value" without it. */
  stepName?: string;
};

const SNAP_PX = 8;

export default function Scrubber({ points, initial, home, detents = [], label, mode = 'needle', children, axis, tone = 'ink', onIndex, prompt, stepName = 'value', title }: Props) {
  const n = points.x.length;
  const clamp = (i: number) => Math.max(0, Math.min(n - 1, i));
  const [index, setIndex] = useState(clamp(initial));
  const [committed, setCommitted] = useState(clamp(initial));
  const [dragging, setDragging] = useState(false);
  const [touched, setTouched] = useState(false);
  // With a prompt, whether a point is read out yet: once picked, and on desktop while the pointer hovers a point.
  const [hovering, setHovering] = useState(false);
  const [flash, setFlash] = useState<number | null>(null);
  const [settled, setSettled] = useState('');
  const plot = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ id: number; x: number; y: number; type: string; decided: 'drag' | 'scroll' | null } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const flashTimer = useRef<ReturnType<typeof setTimeout>>();
  const last = useRef(index);
  // Whether the reader has yet to move the needle (a drag, a tap, a key or a hover): until then the live line is silent.
  const quiet = useRef(true);

  const text = useCallback((i: number) => {
    if (points.spoken?.[i]) return points.spoken[i];
    const side = points.side?.map((s) => `${s.after === undefined ? `${s.label} ` : s.before ?? ''}${s.values[i]}${(Array.isArray(s.after) ? s.after[i] : s.after ?? '').replace(/,$/, '')}`).join(', ');
    return `${points.keys[i]}: ${points.values[i]}${points.units || points.unit ? ` ${points.units?.[i] ?? points.unit}` : ''}${side ? `, ${side}` : ''}`;
  }, [points]);

  // The live line settles 150 ms after the last change, so a screen reader hears one value, not every frame; it says
  // nothing on load (the effect's first run) or for a move the reader did not make (post-merge review, round 3, October
  // 31, 2026: both half pages spoke a reading about 0.3 s after load, before anyone touched the chart). It speaks only
  // while the slider is not focused (a hover, or a tap that left focus elsewhere): a focused slider's own value is
  // spoken as it changes, so a key press read the sentence twice. Four seconds later it empties, so browse mode meets
  // the reading once, on the slider (round 5 review, as the predictor's half panel does since round 4).
  useEffect(() => {
    clearTimeout(timer.current);
    onIndex?.(index);
    if (quiet.current) return undefined;
    timer.current = setTimeout(() => {
      setSettled(document.activeElement === plot.current ? '' : text(index));
      timer.current = setTimeout(() => setSettled(''), 4000);
    }, 150);
    return () => clearTimeout(timer.current);
  }, [index, text, onIndex]);
  useEffect(() => () => { clearTimeout(timer.current); clearTimeout(flashTimer.current); }, []);
  // The frame's width, so the "‹ drag ›" hint turns to the handle's left wherever it would run past the frame's edge (a
  // phone at 200% zoom), not only past two thirds of the way across; measured once the island runs, it also makes the
  // slider a focus stop.
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = root.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // A page may set the needle from outside (a scrolly step that names a minute): a 'scrub-to' event, the index as detail.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const to = (e: Event) => { const i = Math.max(0, Math.min(n - 1, Number((e as CustomEvent).detail) || 0)); last.current = i; setIndex(i); setCommitted(i); };
    el.addEventListener('scrub-to', to);
    return () => el.removeEventListener('scrub-to', to);
  }, [n]);
  // A label naming the point under the needle hides while the needle is there: the readout says it. While a prompt
  // waits nothing is picked, so every label shows (a strip's lowest end is labelled, not hidden under an unseen ring).
  const waiting = mode === 'pick' && !!prompt && !touched && !hovering;
  useEffect(() => {
    root.current?.querySelectorAll('[data-scrub-i]').forEach((el) => el.classList.toggle('is-under', !waiting && el.getAttribute('data-scrub-i') === String(index)));
  }, [index, waiting]);

  const move = useCallback((i: number, haptic: boolean) => {
    if (i === last.current) return;
    last.current = i;
    quiet.current = false;
    setIndex(i);
    if (detents.includes(i)) {
      setFlash(i);
      clearTimeout(flashTimer.current);
      flashTimer.current = setTimeout(() => setFlash(null), 240);
      if (haptic) { try { navigator.vibrate?.(3); } catch { /* not allowed here */ } }
    }
  }, [detents]);

  /** The point under a pointer: the nearest by x (needle) or by distance (pick), a detent within 8 px winning. */
  const pointAt = useCallback((clientX: number, clientY: number) => {
    const box = plot.current?.getBoundingClientRect();
    if (!box || !box.width) return last.current;
    const fx = (clientX - box.left) / box.width;
    if (mode === 'pick' && points.y) {
      const fy = (clientY - box.top) / box.height;
      let best = 0, bestD = Infinity;
      for (let i = 0; i < n; i++) {
        const d = Math.hypot((points.x[i] - fx) * box.width, (points.y[i] - fy) * box.height);
        if (d < bestD) { bestD = d; best = i; }
      }
      return best;
    }
    for (const d of detents) if (Math.abs(points.x[d] - fx) * box.width <= SNAP_PX) return d;
    let best = 0, bestD = Infinity;
    for (let i = 0; i < n; i++) {
      const d = Math.abs(points.x[i] - fx);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }, [mode, points, n, detents]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, type: e.pointerType, decided: null };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) {
      if (e.pointerType === 'mouse' && !e.buttons) { setHovering(true); move(pointAt(e.clientX, e.clientY), false); }
      return;
    }
    if (g.decided === null) {
      const dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (Math.abs(dx) >= 6 && Math.abs(dx) > 1.2 * Math.abs(dy)) {
        g.decided = 'drag';
        setDragging(true);
        setTouched(true);
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer is gone */ }
      } else if (Math.abs(dy) >= 6) {
        g.decided = 'scroll';
        gesture.current = null;
        return;
      } else return;
    }
    if (g.decided === 'drag') move(pointAt(e.clientX, e.clientY), g.type === 'touch');
  };
  const end = (e: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    gesture.current = null;
    if (g.decided === 'drag' || (!cancelled && g.decided === null)) {
      const i = pointAt(e.clientX, e.clientY);
      move(i, false);
      setCommitted(i);
      setTouched(true);
    }
    setDragging(false);
  };
  const onPointerLeave = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && !gesture.current) { setHovering(false); last.current = committed; setIndex(committed); }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const sorted = [...detents].sort((a, b) => a - b);
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = clamp(index + 1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = clamp(index - 1);
    // With no detent in the pressed direction the needle still moves that way, never back: PageDown at the start went
    // forward to the first detent and PageUp at the end back to the last (post-merge review, round 3, October 31, 2026).
    else if (e.key === 'PageUp') next = sorted.find((d) => d > index) ?? clamp(index + 10);
    else if (e.key === 'PageDown') next = [...sorted].reverse().find((d) => d < index) ?? clamp(index - 10);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = n - 1;
    if (next === null) return;
    e.preventDefault();
    move(next, false);
    setCommitted(next);
    setTouched(true);
  };

  // The steppers: one point back or on, as the arrow keys do. A strip still waiting for its first pick takes the first
  // press as that pick, so the readout fills with the point the ring then shows.
  const onStep = (by: -1 | 1) => {
    quiet.current = false;
    if (!waiting) { const next = clamp(index + by); move(next, false); setCommitted(next); }
    setTouched(true);
  };
  const steps = <Steppers name={stepName} onStep={onStep} atStart={!waiting && index === 0} atEnd={!waiting && index === n - 1} />;

  const x = points.x[index] ?? 0;
  const y = points.y?.[index];
  const yAlt = points.yAlt?.[index];
  const dot = points.dot?.[index];
  const pos = `${(x * 100).toFixed(3)}%`;
  return (
    <div ref={root} className={`scrub is-${mode}${dragging ? ' is-dragging' : ''}${touched ? ' is-touched' : ''}${index !== clamp(home ?? initial) ? ' is-away' : ''}`}>
      {waiting ? <Readout hidden keyText={prompt} value="" steps={steps} />
        : <Readout hidden keyText={points.keys[index]} value={points.values[index]} tone={tone} unit={points.units?.[index] ?? points.unit} side={points.side?.map(({ values: v, ...s }) => ({ ...s, value: v[index], after: Array.isArray(s.after) ? s.after[index] : s.after }))} steps={steps} />}
      <p className="sr-only" aria-live="polite">{settled}</p>
      <div className="scrub-area" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={(e) => end(e, false)} onPointerCancel={(e) => end(e, true)} onPointerLeave={onPointerLeave}>
        {/* The axis title belongs to the instrument: one focus outline takes in both (scrubber.css). */}
        {title}
        {/* A focus stop only once the island runs (the frame measured): the static page's slider ignored every key
            (round 5 review). */}
        <div ref={plot} className="viz-plot scrub-plot" role="slider" tabIndex={width ? 0 : -1} aria-label={label}
          aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={index} aria-valuetext={waiting ? prompt : text(index)} onKeyDown={onKeyDown}>
          {mode === 'needle' ? <span className={`scrub-needle${y !== undefined ? ' is-front' : ''}`} style={{ left: pos, ...(y !== undefined ? { ['--needle-top' as string]: `${(y * 100).toFixed(3)}%` } : {}), ...(yAlt !== undefined ? { ['--needle-top-alt' as string]: `${(yAlt * 100).toFixed(3)}%` } : {}) }} aria-hidden="true" /> : null}
          {children}
          {mode === 'needle' && dot !== undefined && Number.isFinite(dot) ? <span className="scrub-dot" style={{ left: pos, top: `${(dot * 100).toFixed(3)}%` }} aria-hidden="true" /> : null}
          {mode === 'needle' ? (
            <>
              <span className="scrub-detents" aria-hidden="true">
                {detents.map((d) => <i key={d} className={`${flash === d ? 'is-flash' : ''}${d === index ? ' is-on' : ''}`.trim() || undefined} style={{ left: `${(points.x[d] * 100).toFixed(3)}%` }} />)}
              </span>
              {/* Where the reader is: an open ink ring on the axis under the mark the readout names (never orange). */}
              <span className="scrub-foot" style={{ left: pos }} aria-hidden="true" />
            </>
          ) : (
            waiting ? null : <span className="scrub-ring" style={{ left: pos, top: `${((y ?? 0.5) * 100).toFixed(3)}%` }} aria-hidden="true" />
          )}
        </div>
        {axis}
      </div>
    </div>
  );
}
