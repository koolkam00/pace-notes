'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { usePrefersReducedMotion } from '@/components/art/useTicker';
import { useUnits } from '@/components/UnitsProvider';
import { loadInsight, type ReplayRows } from '@/lib/insights';
import { byFinish, MARATHON, positionAt, raceClock } from '@/components/viz/replay-geometry';

/**
 * The home hero's race replay (the site-ten spec, section 1): one edition's sampled finishes on one race clock. Each dot
 * is a runner, placed across by the distance covered and down by finish order (first at the top), over hairlines at the
 * start, 10K, 20K, 30K and the finish. One line over the plot says what a dot is and what up and down mean ("Each dot is a runner, first to finish at the top.": until
 * December 22, 2026 it called a dot a finish, which nobody on the course has made yet) (the across
 * axis is named by its ticks). Two marks are named on the plot itself, so nothing needs a legend: the first finisher
 * (the one orange mark, named "Finishes first" until it reaches the finish: nobody has finished before then, and the
 * sample cannot say who led the whole field) and the back of the field (an open ring).
 *
 * The server draws the still: the moment the first runner finished, with the clock at that time and both labels where
 * they belong, the back of the field's ring at the distance the whole field's last runner had covered (the replay.back
 * nugget). The dots arrive with the sample (about 80 KB, fetched when the plot is near the screen) and are drawn on a
 * canvas; the labels and the clock are moved by writing two custom properties and one text node a frame, so React
 * renders nothing while it runs.
 *
 * States: loading (the still's frame and labels, no dots, no control); playing (the clock runs from the gun to the
 * moment END_SHARE of the sample has finished in RUN_S seconds, shows the still for HOLD_S, then starts again from the
 * gun); paused (by the button, off screen or in a hidden tab); still (reduced motion, or the site's Motion switch: the
 * first-finish frame, the control reading "Play replay", which plays on request); failed (the figure is removed, and
 * the hero stands on its title and form).
 * The run stops short of the last finish (December 19, 2026, review round 1): the field's last finish is hours after
 * most of it is home, so a clock run to it left the plot nearly empty for over half of every loop. The clock itself
 * is never bent: it runs at one speed and stops at a real moment of the race.
 * While it runs, the ring follows the sampled runner furthest back. Its name carries no distance in any state (December
 * 22, 2026: "mile 5.6" showed on the still alone, so the name dropped a line the moment the clock started, and the ticks
 * already say where the ring is); the plot's text alternative gives the still's distance as whole miles or kilometres.
 * The name is one line in every state and at every width (December 22, 2026, review round 3: it was set on two lines
 * until there was room for one, and jumped from two to one while everything round it glided), and short enough to clear
 * the field on the narrowest phone ("At the back"; "Back of the field" until then, which hid there for half an hour of
 * the race right after the still). It starts at the plot's left edge,
 * over the ring, and follows once the ring has passed the name's width. Until the ring is BACK_ROOM along, the field
 * still stands where the name goes, so ring and name wait together and no unnamed circle is ever on the plot.
 * The hairlines are drawn under the dots, the two marks over them.
 */
type Props = {
  race: string; file: string; version: string;
  /** The first and the last finish of the whole field, seconds. */
  first: number; last: number;
  backKm: number; back: { mi: string; km: string };
};

const RUN_S = 40;
const HOLD_S = 2;
/** The run ends when this share of the sample has finished. */
const END_SHARE = 0.9;
/** How far along the ring is, px, when the last dot has left the name's place at the plot's left edge (scripts/verify-home.cjs measures it on the sample at plots of 288 to 736 px). */
const BACK_ROOM = 64;
const FIRST_WORDS = { ahead: 'Finishes first', home: 'First finisher' } as const;
const BUNCHED_KM = 12;
/** The plot's inset in the box, px: room above for the first finisher's label, below for the tick labels. */
const PLOT = { left: 2, right: 8, top: 36, bottom: 26 } as const;
const TICKS: [number, string][] = [[0, 'Start'], [10, '10K'], [20, '20K'], [30, '30K'], [MARATHON, 'Finish']];

/** The clock second the run ends on: when END_SHARE of the sample (sorted by finish) has finished, never after the last finish. */
function runEnd(sorted: number[][], last: number): number {
  const n = sorted.length;
  return n ? Math.min(last, sorted[Math.round(END_SHARE * (n - 1))][8]) : last;
}

export default function HomeReplay({ race, file, version, first, last, backKm, back }: Props) {
  const { units } = useUnits();
  const reduced = usePrefersReducedMotion();
  const figure = useRef<HTMLElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const firstName = useRef<HTMLElement>(null);
  const end = useRef(last);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [want, setWant] = useState(false);
  const [seen, setSeen] = useState(false);
  const [atStill, setAtStill] = useState(true);
  const rows = useRef<number[][]>([]);
  const time = useRef(first);
  const draw = useRef<(t: number, still: boolean) => void>(() => undefined);

  // Fetch the sample once the plot is within a screen of the viewport; play only while it is on screen and the tab shows.
  useEffect(() => {
    const node = figure.current;
    if (!node) return;
    let near = false;
    const load = () => {
      if (near) return;
      near = true;
      loadInsight<ReplayRows>(file, version).then((data) => { rows.current = byFinish(data.rows); end.current = runEnd(rows.current, last); setState(rows.current.length ? 'ready' : 'failed'); }, () => setState('failed'));
    };
    if (typeof IntersectionObserver === 'undefined') { load(); setSeen(true); return; }
    const nearby = new IntersectionObserver(([e]) => { if (e.isIntersecting) { load(); nearby.disconnect(); } }, { rootMargin: '100% 0px' });
    const onScreen = new IntersectionObserver(([e]) => setSeen(e.isIntersecting && !document.hidden), { threshold: 0.2 });
    nearby.observe(node); onScreen.observe(node);
    const tab = () => { if (document.hidden) setSeen(false); else { const r = node.getBoundingClientRect(); setSeen(r.bottom > 0 && r.top < window.innerHeight); } };
    document.addEventListener('visibilitychange', tab);
    return () => { nearby.disconnect(); onScreen.disconnect(); document.removeEventListener('visibilitychange', tab); };
  }, [file, version]);

  // The painter: the dots on the canvas, the two marks and the clock. Colours come from the tokens, never from here.
  useEffect(() => {
    if (state !== 'ready') return;
    const node = canvas.current, frame = box.current;
    if (!node || !frame) return;
    const sorted = rows.current, n = sorted.length;
    let ink = '';
    let W = 0, H = 0;
    const paint = (t: number, still: boolean) => {
      const g = node.getContext('2d');
      if (!g || !W || !H) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (node.width !== Math.round(W * dpr) || node.height !== Math.round(H * dpr)) { node.width = Math.round(W * dpr); node.height = Math.round(H * dpr); }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      const pw = W - PLOT.left - PLOT.right, ph = H - PLOT.top - PLOT.bottom, r = W < 560 ? 1.25 : 1.5;
      let backK = MARATHON, backI = n - 1;
      g.fillStyle = ink;
      for (const done of [false, true]) {
        g.globalAlpha = done ? 0.38 : 0.92;
        g.beginPath();
        // Row 0 is the first finisher, drawn by its own orange mark.
        for (let i = 1; i < n; i++) {
          const p = positionAt(sorted[i], t);
          if (!done && p.km <= backK) { backK = p.km; backI = i; }
          if (p.finished !== done) continue;
          const x = PLOT.left + (p.km / MARATHON) * pw, y = PLOT.top + (i / (n - 1)) * ph;
          g.moveTo(x + r, y); g.arc(x, y, r, 0, Math.PI * 2);
        }
        g.fill();
      }
      g.globalAlpha = 1;
      const lead = n ? positionAt(sorted[0], t).km : 0;
      frame.style.setProperty('--first', (lead / MARATHON).toFixed(4));
      // On the still the ring is the whole field's back, at the foot; while it runs, the sampled runner furthest back.
      frame.style.setProperty('--back', ((still ? backKm : backK) / MARATHON).toFixed(4));
      frame.style.setProperty('--back-y', (still || n < 2 ? 1 : backI / (n - 1)).toFixed(4));
      // Until the leader is past BUNCHED_KM the field is one knot at the start: the two names wait (home.css).
      frame.classList.toggle('is-bunched', !still && lead < BUNCHED_KM);
      // Until the dots have left the name's place, ring and name both wait (never on the still).
      frame.classList.toggle('is-back-off', !still && (backK / MARATHON) * pw < BACK_ROOM);
      const words = lead >= MARATHON ? FIRST_WORDS.home : FIRST_WORDS.ahead;
      if (firstName.current && firstName.current.textContent !== words) firstName.current.textContent = words;
      if (clock.current) clock.current.textContent = raceClock(t);
    };
    draw.current = paint;
    const measure = () => {
      ink = getComputedStyle(frame).getPropertyValue('--ink').trim() || '#F5F0E6';
      W = Math.floor(frame.clientWidth); H = Math.floor(frame.clientHeight);
      paint(time.current, time.current === first);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(frame);
    return () => ro.disconnect();
  }, [state, first, backKm]);

  // It plays by itself unless motion is reduced; turning motion off while it runs pauses it where it is.
  useEffect(() => { if (state === 'ready') setWant(!reduced); }, [state, reduced]);

  const running = state === 'ready' && want && seen;
  useEffect(() => {
    if (!running) return;
    let raf = 0, prev = performance.now(), hold = 0;
    // The still stays a moment before the clock moves on from it.
    let wait = time.current === first ? 0.9 : 0;
    const speed = end.current / RUN_S;
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - prev) / 1000);
      prev = now;
      if (wait > 0) wait -= dt;
      else if (hold > 0) { hold -= dt; if (hold <= 0) { setAtStill(false); time.current = 0; draw.current(0, false); } }
      else {
        if (time.current === first) setAtStill(false);
        time.current = Math.min(end.current, time.current + dt * speed);
        draw.current(time.current, false);
        // The run is over: the still (the first finish, with both names) holds before the next one.
        if (time.current >= end.current) { hold = HOLD_S; time.current = first; setAtStill(true); draw.current(first, true); }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [running, first, last]);

  if (state === 'failed') return null;
  const backWords = units === 'km' ? back.km : back.mi;
  const still = `${race}, ${raceClock(first)} after the start: the first runner has finished and the back of the field has passed ${backWords}.`;
  const at = (km: number) => ({ left: `${((km / MARATHON) * 100).toFixed(3)}%` }) as CSSProperties;
  return (
    <figure ref={figure} className={`home-replay is-${state}${atStill ? ' is-still' : ''}${running ? ' is-playing' : ''}`}>
      <div className="home-replay-hud">
        <div>
          <p className="t-kicker home-replay-race">{race} · race clock</p>
          <p className="home-replay-clock" aria-hidden="true"><span ref={clock}>{raceClock(first)}</span> <small>since the gun</small></p>
        </div>
        <button type="button" className="home-replay-pp" onClick={() => setWant((w) => !w)} hidden={state !== 'ready'} aria-label={want ? 'Pause replay' : 'Play replay'}>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
            {want ? <path d="M4 2.5h3v11H4zM9 2.5h3v11H9z" fill="currentColor" /> : <path d="M4.5 2.5v11L13.5 8z" fill="currentColor" />}
          </svg>
        </button>
      </div>
      <p className="home-replay-key">Each dot is a runner, first to finish at the top.</p>
      <div ref={box} className="home-replay-box" role="img" aria-label={still}
        style={{ '--first': '1', '--back': (backKm / MARATHON).toFixed(4), '--back-y': '1' } as CSSProperties}>
        <div className="home-replay-plot is-grid" aria-hidden="true">
          {TICKS.map(([km]) => <i key={km} className={km === MARATHON ? 'is-finish' : undefined} style={at(km)} />)}
        </div>
        <canvas ref={canvas} className="home-replay-dots" aria-hidden="true" />
        <div className="home-replay-plot" aria-hidden="true">
          <span className="home-replay-first"><b ref={firstName}>{FIRST_WORDS.home}</b><s /></span>
          <span className="home-replay-back"><b><span>At the back</span></b><s /></span>
        </div>
        <div className="home-replay-ticks" aria-hidden="true">
          {TICKS.map(([km, label]) => <span key={km} style={at(km)}>{label}</span>)}
        </div>
      </div>
    </figure>
  );
}
