import type { ReactNode } from 'react';
import ChartFrame, { type KeyItem } from './ChartFrame';
import { AxisTitle } from './FrameHead';
import Axis from './Axis';
import Plot, { Baseline, Gridlines, RefLine } from './Plot';
import Lens from './Lens.client';
import Scrubber, { type ScrubPoints } from './Scrubber.client';
import Annotation from './Annotation';
import { fitClass, keepClearOf, placeLabels, REF_WIDTH, textWidth, WIDTH_STEPS, type Box, type LabelItem } from './labels';
import { areaPath, extent, linear, linePath, pc, u, yScale } from './scale';

/**
 * A line profile (the redesign spec, section 3.6): x along the course (mats or sections) or along any continuous
 * measure; the median as a 2 px ink line, its p25–p75 band at a 10% ink wash, even pace or typical dashed, a region the
 * sentence is about washed. It also draws the U-curve of starting pace: one line against a zero line, the side the
 * sentence is about washed signal (`fillAbove`), the best point a hollow ring. A `compare` point is the level or end the
 * headline is measured against: a small filled ink dot (a ring is reserved for the reader).
 *
 * `layers` are the lens: goal chips or the like. Each is drawn on the server and the chosen one shows (the lens fades
 * between them). `scrub` adds the needle, with detents at the values the headline names.
 */
export type ProfileSeries = { id: string; values: number[]; tone?: 'ink' | 'quiet' | 'signal'; dashed?: boolean; fillAbove?: number;
  /** The `fillAbove` area's fill: the signal wash (default) or quiet, where the filled side is "behind" (slower is never orange). */
  fillTone?: 'signal' | 'quiet' };
export type ProfileLayer = {
  id: string;
  label: string;
  series: ProfileSeries[];
  /**
   * A p10–p90 (or p25–p75) band; `edge` draws its two edges as 1.5 px --mark-quiet lines. `faint` marks the points
   * whose band rests on few finishes: the stretch between two of them is drawn lighter (--band-wash-thin), the stretch into
   * the first fades to it, so a thin end's noisy edge never draws the eye from the line the sentence is about (the
   * readout keeps its exact values). A chart that draws one keys it (KeyItem mark 'wash-thin').
   */
  band?: { lo: number[]; hi: number[]; edge?: boolean; faint?: boolean[] };
  /** The span the sentence names, as a signal bracket at `x` from `y0` to `y1`, its label on the inside (left),
   *  or `under` it, where a short span on a steep line leaves no room beside it. */
  bracket?: { x: number; y0: number; y1: number; label: string; under?: boolean };
  labels?: { x: number; y: number; text: string; tone?: 'ink' | 'signal' | 'quiet'; priority?: number; prefer?: LabelItem['prefer']; gap?: number }[];
  points?: { x: number; y: number; kind: 'best' | 'reading' | 'compare' }[];
  /** A level two points share ("as often as"): a 1 px dashed --ink-3 connector at `y` from `x0` to `x1`. */
  links?: { x0: number; x1: number; y: number }[];
};

type Props = {
  x: number[];
  xDomain?: [number, number];
  yDomain?: [number, number];
  /** `from`: a tick that shows only from that figure width (a phone's quarter hours, the spec's half-hour steps from
   *  600 px), so a phone's steps stay even. */
  xTicks: { value: number; label: string; priority?: number; from?: number; turn?: 'start' | 'end' }[];
  /** `crowded`: with flipGrid 'needle', this label has no copy at the flipped stops, where it would meet the data
   *  (grid-crowded.ts); its gridline stays. */
  yTicks?: { value: number; label: string; crowded?: boolean }[];
  /** Which side the gridline labels sit on: the clear one (default right). */
  gridSide?: 'left' | 'right';
  /** More gridlines than the forms' three, for a scale the sentence reads against (the half profile's 3:00 to 6:00);
   *  their labels are then drawn over the data on their halo of the page, so a data line never strikes one through. */
  gridMax?: number;
  layers: ProfileLayer[];
  initial?: string;
  lensLabel?: string;
  chips?: boolean;
  refs?: { value: number; label?: string; dashed?: boolean; tone?: 'signal';
    /** The label waits for a plot of 240 px (200% zoom), where the lines would cross it. */
    wide?: boolean }[];
  /** A stretch of x the sentence is about ("after 20K"): its start drawn as a hairline with its label, washed with `fill`. */
  washes?: { from: number; to: number; label?: string; fill?: boolean }[];
  /**
   * `follow` names the series (by id) whose value at each scrub point the needle marks with a dot while it is away from
   * the headline's point, so a scrubbed needle always shows where it crosses the subject line.
   */
  scrub?: { points: ScrubPoints; initial: number; detents: number[]; label: string; stepName?: string; follow?: string;
    /** While the needle stands where it would run through the gridline labels (at the plot's edge on their side), the
     *  labels move to the other end of their lines instead of hiding (Gridlines flipAt), as on the half curve. 'needle'
     *  keeps them on their own side, just past the last such point, for a chart whose data fills the other end there (the half
     *  story's band rises to the upper right, where flipped labels sat on the band and the dashed line; round 4
     *  review, October 31, 2026). */
    flipGrid?: boolean | 'needle' };
  axisTitle?: { start?: string; end?: string };
  /** The value axis's title in words, above the plot (the site-ten spec, section 0.5, step 4). */
  title?: string;
  /** A line between the readout and the axis title: who the readout's figure is about. */
  note?: ReactNode;
  /** The readout is the page's figure (a story's opener): its value at the figure size. */
  hero?: boolean;
  /** A quiet direction cue at the plot's top left, where a y axis is read ("faster ↑"), for a scale drawn against habit
   * (slower down). */
  yCue?: string;
  label: string;
  keys?: KeyItem[];
  values?: ReactNode;
  height?: number;
  heightMd?: number;
};

export default function LineProfile({ x: xs, xDomain, yDomain, xTicks, yTicks = [], gridSide = 'right', gridMax, layers, initial, lensLabel, chips, refs = [], washes = [], scrub, axisTitle, title, note, hero = false, yCue, label, keys, values, height = 220, heightMd = 280 }: Props) {
  const x = linear(xDomain ?? extent(xs));
  const all = layers.flatMap((l) => [...l.series.flatMap((s) => s.values), ...(l.band ? [...l.band.lo, ...l.band.hi] : [])]).concat(refs.map((r) => r.value));
  const [lo, hi] = yDomain ?? extent(all);
  const pad = (hi - lo) * 0.06 || 1;
  // A domain that starts at zero stands on the axis: its zero is the baseline, so a filled area never floats above it.
  const y = yScale(yDomain ? lo : lo - pad, yDomain ? hi : hi + pad, { top: 0.12, bottom: yDomain && lo === 0 ? 0 : 0.04 });
  const current = initial ?? layers[0]?.id;
  const lensOn = layers.length > 1;

  const drawLayer = (layer: ProfileLayer) => {
    // Values outside the domain (a wide band) are held at its edge, so nothing spills out of the plot.
    const [d0, d1] = y.domain;
    const clamp = (v: number) => Math.max(Math.min(d0, d1), Math.min(Math.max(d0, d1), v));
    const pts = (values: number[], from = 0) => values.map((v, i) => [x(xs[from + i]), y(clamp(v))] as [number, number]);
    // The filled side's edge: the line itself where it is over the level, with the point where each segment crosses the
    // level put in, so the fill starts and ends on the line. (Until December 23, 2026 it ran from one point's level to the
    // next point's value, a wedge of colour under a line that had not crossed yet.)
    const fillEdge = (values: number[], level: number) => values.flatMap((v, i): [number, number][] => {
      const at: [number, number] = [x(xs[i]), y(clamp(Math.max(v, level)))], prev = values[i - 1];
      if (!i || (prev - level) * (v - level) >= 0) return [at];
      return [[x(xs[i - 1]) + ((level - prev) / (v - prev)) * (x(xs[i]) - x(xs[i - 1])), y(clamp(level))], at];
    });
    // The band in runs of equal strength: a stretch is faint where both of its ends are, and the stretch between a full
    // and a faint point fades from one to the other (a step there drew a hard vertical edge that read as a glitch).
    type Run = { from: number; to: number; tone: 'full' | 'faint' | 'fade-out' | 'fade-in' };
    const bandRuns = (b: NonNullable<ProfileLayer['band']>) => {
      const runs: Run[] = [];
      for (let i = 0; i < b.lo.length - 1; i++) {
        const f0 = !!b.faint?.[i], f1 = !!b.faint?.[i + 1];
        const tone: Run['tone'] = f0 === f1 ? (f0 ? 'faint' : 'full') : f1 ? 'fade-out' : 'fade-in';
        const last = runs[runs.length - 1];
        if (last && last.tone === tone && (tone === 'full' || tone === 'faint')) last.to = i + 1; else runs.push({ from: i, to: i + 1, tone });
      }
      return runs;
    };
    // The two strengths are the chart's --band-wash and --band-wash-thin (chart-frame.css), so a fade meets both exactly.
    const STRENGTH = { full: 'var(--band-wash, .1)', faint: 'var(--band-wash-thin, .045)' };
    const bandPath = (b: NonNullable<ProfileLayer['band']>, r: Run) => {
      const d = areaPath(pts(b.hi.slice(r.from, r.to + 1), r.from), pts(b.lo.slice(r.from, r.to + 1), r.from));
      if (r.tone === 'full' || r.tone === 'faint') return <path key={`band-${r.from}`} className={r.tone === 'faint' ? 'a-band is-faint' : 'a-band'} d={d} />;
      const id = `lp-${layer.id}-fade-${r.from}`;
      const [a, z] = r.tone === 'fade-out' ? [STRENGTH.full, STRENGTH.faint] : [STRENGTH.faint, STRENGTH.full];
      return (
        <g key={`band-${r.from}`}>
          <defs>
            <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={u(x(xs[r.from]))} x2={u(x(xs[r.to]))} y1="0" y2="0">
              <stop offset="0" className="a-band-stop" style={{ stopOpacity: a }} />
              <stop offset="1" className="a-band-stop" style={{ stopOpacity: z }} />
            </linearGradient>
          </defs>
          <path className="a-band is-fade" style={{ fill: `url(#${id})` }} d={d} />
        </g>
      );
    };
    const items: LabelItem[] = (layer.labels ?? []).map((l, i) => ({ id: `${layer.id}-${i}`, text: l.text, x: x(l.x), y: y(l.y), priority: l.priority ?? (l.tone === 'signal' ? 3 : 2), tone: l.tone, prefer: l.prefer, gap: l.gap }));
    // Labels keep clear of the points and of every line: its vertices and points along each segment.
    const along = (values: number[]) => values.flatMap((v, i) => {
      if (i === values.length - 1) return [{ x: x(xs[i]), y: y(clamp(v)), r: 3 }];
      const [x0, y0, x1, y1] = [x(xs[i]), y(clamp(v)), x(xs[i + 1]), y(clamp(values[i + 1]))];
      const n = Math.max(2, Math.ceil(Math.hypot((x1 - x0) * REF_WIDTH, (y1 - y0) * height) / 5));
      return Array.from({ length: n }, (_, k) => ({ x: x0 + ((x1 - x0) * k) / n, y: y0 + ((y1 - y0) * k) / n, r: k ? 2 : 3 }));
    });
    const avoid = [...(layer.points ?? []).map((p) => ({ x: x(p.x), y: y(p.y), r: 7 })), ...layer.series.flatMap((sr) => along(sr.values))];
    // …and of a bracket's label (to the bracket's left, at its middle).
    if (layer.bracket) {
      const b = layer.bracket, bw = (textWidth(b.label, 14) + (b.under ? 0 : 14)) / REF_WIDTH;
      const bx = x(b.x) + (b.under ? bw / 2 : 0), by = b.under ? Math.max(y(b.y0), y(b.y1)) + 17 / height : (y(b.y0) + y(b.y1)) / 2;
      for (let t = 0; t <= 6; t++) avoid.push({ x: bx - (bw * t) / 6, y: by, r: 10 });
    }
    // …and of a level connector between two points.
    for (const k of layer.links ?? []) for (let t = 0; t <= 20; t++) avoid.push({ x: x(k.x0 + ((k.x1 - k.x0) * t) / 20), y: y(k.y), r: 2 });
    const placed = placeLabels(items, { height, avoid });
    // Below the reference width the bracket's label keeps its place by the plot's edge while the others move with the
    // plot, so a label that would meet it there hides at that width (200% zoom; the Values table keeps it).
    if (layer.bracket) {
      const b = layer.bracket, bw = textWidth(b.label, 14), base = b.under ? Math.max(y(b.y0), y(b.y1)) * height + 22 : ((y(b.y0) + y(b.y1)) / 2) * height + 5;
      // The bracket's text box is taken at its full glyph height (ascenders and descenders), measured in Chromium.
      keepClearOf(placed, (w) => { const x1 = Math.min(1, Math.max(0, x(b.x))) * w + (b.under ? bw / 2 : -12); return { x0: x1 - bw, x1, y0: base - 14 * 0.95, y1: base + 14 * 0.3 }; }, height);
    }
    // …and a label the resting needle would run through below the reference width hides there.
    if (needleX !== null) keepClearOf(placed, needleAt, height);
    return (
      <g key={layer.id} data-layer={lensOn ? layer.id : undefined} className={lensOn && layer.id !== current ? 'is-off' : undefined}>
        <svg className="viz-paths" viewBox="0 0 1000 1000" preserveAspectRatio="none" width="100%" height="100%" overflow="visible">
          {layer.band ? bandRuns(layer.band).map((r) => bandPath(layer.band!, r)) : null}
          {layer.band?.edge ? <><path className="a-edge" d={linePath(pts(layer.band.hi))} /><path className="a-edge" d={linePath(pts(layer.band.lo))} /></> : null}
          {layer.series.filter((s) => s.fillAbove !== undefined).map((s) => (
            <path key={`fill-${s.id}`} className={s.fillTone === 'quiet' ? 'a-silhouette' : 'a-signal'} d={areaPath(fillEdge(s.values, s.fillAbove!), pts(s.values.map(() => s.fillAbove!)))} />
          ))}
          {layer.series.map((s) => (
            <path key={s.id} className={s.dashed ? 'l-dash' : s.tone === 'quiet' ? 'l-quiet' : s.tone === 'signal' ? 'l-signal' : 'l-ink'} d={linePath(pts(s.values))} />
          ))}
        </svg>
        {(layer.links ?? []).map((k, i) => (
          <line key={`link-${i}`} className="ref-line is-dashed is-link" x1={pc(x(k.x0))} x2={pc(x(k.x1))} y1={pc(y(k.y))} y2={pc(y(k.y))} />
        ))}
        {layer.bracket ? <Bracket {...layer.bracket} x={x(layer.bracket.x)} y0={y(layer.bracket.y0)} y1={y(layer.bracket.y1)} /> : null}
        {(layer.points ?? []).map((p, i) => (
          <circle key={i} className={p.kind === 'best' ? 'm-hollow-ink' : p.kind === 'compare' ? 'm-ink is-compare' : 'm-signal is-reading'} cx={pc(x(p.x))} cy={pc(y(p.y))} r={p.kind === 'best' ? 5 : p.kind === 'compare' ? 4 : 5.5} />
        ))}
        <Annotation labels={placed} />
      </g>
    );
  };

  // A reference line's label goes where nothing else is (looks-off item 1): clear of every line, of the washed "behind"
  // area, of the gridline labels and of the needle's opening position. The ends are tried first, over then under the
  // line, then positions along it; the check runs at the narrowest phone plot (REF_WIDTH × height).
  const firstLayer = layers.find((l) => l.id === current) ?? layers[0];
  // A domain passed high to low draws larger values lower (pace: slower down, ahead up).
  const flipped = y(1) > y(0);
  const needleX = scrub ? (scrub.points.x[scrub.initial] ?? null) : null;
  // The needle the chart opens on runs the plot's height. Labels are placed clear of it at the reference width; below
  // it (200% zoom) a label keeps its px size while the plot narrows, so a label the resting needle would run through
  // there carries the width class that hides it (the readout and All numbers keep it; lint-layout check 11).
  const needleAt = (w: number): Box => ({ x0: (needleX ?? 0) * w - 1, x1: (needleX ?? 0) * w + 1, y0: 0, y1: height });
  const clearOfNeedle = (box: (w: number) => { x0: number; x1: number }): string | undefined => {
    if (needleX === null) return undefined;
    let min = 0;
    for (const w of WIDTH_STEPS) { const n = needleAt(w), b = box(w); if (b.x0 < n.x1 + 2 && n.x0 < b.x1 + 2) min = WIDTH_STEPS.find((s) => s > w) ?? REF_WIDTH; }
    return min ? `w${min}` : undefined;
  };
  // The direction cue stands at the plot's left, or its right end where the needle opens through it (Prague's first 5K).
  const cueW = textWidth(yCue ?? '', 12, 500) + 4, cueAt = needleX !== null && needleX * REF_WIDTH < cueW + 2 ? REF_WIDTH - cueW : 0;
  // The scrub points whose needle runs through the gridline labels' column at the narrowest phone plot: there the labels
  // move to the other end of their lines (scrub.flipGrid).
  const gridW = Math.max(0, ...yTicks.map((t) => textWidth(t.label, 12, 500) + 6));
  const gridFlip = scrub?.flipGrid ? scrub.points.x.flatMap((px, i) => ((gridSide === 'left' ? px : 1 - px) * REF_WIDTH <= gridW ? [i] : [])) : [];
  // 'needle': the flipped copies stay on the labels' own side, just past the needle's last such point.
  const flipTo = scrub?.flipGrid === 'needle' && gridFlip.length ? pc(scrub.points.x[gridFlip[gridFlip.length - 1]]) : undefined;
  // A bracket on the plot's right edge keeps a 12 px gutter free of a right-end label (its line and caps).
  const gutter = layers.some((l) => l.bracket && x(l.bracket.x) > 0.95) ? 12 : 0;
  const refSpot = (r: { value: number; label?: string }): { side?: 'left' | 'right'; at?: number; below?: boolean; inset?: number } => {
    if (!r.label || !firstLayer) return { side: 'left' };
    const w = textWidth(r.label, 13) + 4 + gutter, ry = y(r.value) * height;
    const lines = firstLayer.series.map((sr) => sr.values.map((v, i) => [x(xs[i]) * REF_WIDTH, y(v) * height] as [number, number]));
    const washed = firstLayer.series.filter((sr) => sr.fillAbove !== undefined).map((sr) => sr.values.map((v, i) => [x(xs[i]) * REF_WIDTH, v > sr.fillAbove! ? 1 : 0] as [number, number]));
    const grid = yTicks.map((t) => { const gy = y(t.value) * height; const gw = textWidth(t.label, 12, 500) + 4; return gridSide === 'left' ? { x0: 0, x1: gw, y0: gy - 18, y1: gy } : { x0: REF_WIDTH - gw, x1: REF_WIDTH, y0: gy - 18, y1: gy }; });
    if (yCue) grid.push({ x0: cueAt, x1: cueAt + cueW, y0: 0, y1: 18 });
    const clear = (x0: number, below: boolean) => {
      const x1 = x0 + w, y0 = below ? ry + 3 : ry - 19, y1 = below ? ry + 19 : ry - 3;
      if (x0 < 0 || x1 > REF_WIDTH) return false;
      if (needleX !== null && needleX * REF_WIDTH > x0 - 6 && needleX * REF_WIDTH < x1 + 6) return false;
      if (grid.some((g) => g.x0 < x1 && g.x1 > x0 && g.y0 < y1 && g.y1 > y0)) return false;
      for (const pts of lines) {
        for (let i = 1; i < pts.length; i++) {
          const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
          if (bx < x0 - 3 || ax > x1 + 3) continue;
          // The segment's y over the part of it inside the box's x range.
          const t0 = bx === ax ? 0 : Math.max(0, Math.min(1, (x0 - 3 - ax) / (bx - ax))), t1 = bx === ax ? 1 : Math.max(0, Math.min(1, (x1 + 3 - ax) / (bx - ax)));
          const ya = ay + (by - ay) * t0, yb = ay + (by - ay) * t1;
          if (Math.max(ya, yb) > y0 - 3 && Math.min(ya, yb) < y1 + 3) return false;
        }
      }
      // The washed side is above the line, or below it on a flipped scale (slower drawn down).
      if (below === flipped && washed.some((pts) => pts.some(([px, on]) => on && px > x0 - 3 && px < x1 + 3))) return false;
      return true;
    };
    const ends: [number, boolean, { side?: 'left' | 'right'; at?: number; below?: boolean; inset?: number }][] = [
      [REF_WIDTH - w, false, { side: 'right', inset: gutter }], [0, false, { side: 'left' }], [REF_WIDTH - w, true, { side: 'right', below: true, inset: gutter }], [0, true, { side: 'left', below: true }],
    ];
    for (const [x0, below, spot] of ends) if (clear(x0, below)) return spot;
    for (const below of [false, true]) for (let x0 = 8; x0 + w <= REF_WIDTH; x0 += 8) if (clear(x0, below)) return { at: x0 / REF_WIDTH, below };
    return { side: 'left' };
  };

  const gridLines = yTicks.map((t) => {
    const gw = textWidth(t.label, 12, 500) + 4;
    // The tick's own fields ride along (label, and `crowded` for Gridlines).
    return { ...t, y: y(t.value), className: clearOfNeedle((pw) => (gridSide === 'left' ? { x0: 0, x1: gw } : { x0: pw - gw, x1: pw })) };
  });
  const plot = (
    <Plot>
      {washes.map((w, i) => (
        <g key={i}>
          {w.fill ? <rect className="a-wash" x={pc(x(w.from))} width={pc(x(w.to) - x(w.from))} y="0" height="100%" /> : null}
          <rect className="grid-line" x={pc(x(w.from))} width={1} y="0" height="100%" transform="translate(-0.5 0)" />
          {w.label ? <text className={['tick', fitClass((textWidth(w.label, 12, 500) + 64) / Math.max(0.05, 1 - x(w.from))), clearOfNeedle((pw) => ({ x0: x(w.from) * pw + 6, x1: x(w.from) * pw + 6 + textWidth(w.label!, 12, 500) }))].filter(Boolean).join(' ')} x={pc(x(w.from))} y="0" dy={12} dx={6}>{w.label}</text> : null}
        </g>
      ))}
      <Gridlines lines={gridLines} side={gridSide} flipAt={gridFlip} flipTo={flipTo} max={gridMax} part={gridMax ? 'lines' : 'all'} />
      {yCue ? <text className="tick" x={cueAt ? '100%' : 0} y="0" dy={13} textAnchor={cueAt ? 'end' : undefined}>{yCue}</text> : null}
      {refs.map((r) => {
        const spot = refSpot(r), rw = r.label ? textWidth(r.label, 13) + 4 : 0;
        const labelClass = r.label ? clearOfNeedle((pw) => { const x0 = spot.at !== undefined ? spot.at * pw : spot.side === 'left' ? 0 : pw - (spot.inset ?? 0) - rw; return { x0, x1: x0 + rw }; }) : undefined;
        return <RefLine key={r.value} y={y(r.value)} label={r.label} dashed={r.dashed} tone={r.tone} labelClass={r.wide ? 'w240' : labelClass} {...spot} />;
      })}
      {layers.map(drawLayer)}
      {gridMax ? <Gridlines lines={gridLines} side={gridSide} flipAt={gridFlip} flipTo={flipTo} max={gridMax} part="labels" /> : null}
      <Baseline />
    </Plot>
  );
  const axis = <Axis ticks={xTicks.map((t) => ({ x: x(t.value), label: t.label, priority: t.priority, from: t.from, turn: t.turn }))} title={axisTitle} />;
  // The followed series' value under each scrub point (one value per point, in order), as a fraction from the top.
  const followed = (sc: NonNullable<Props['scrub']>): ScrubPoints => {
    const series = sc.follow ? layers.flatMap((l) => l.series).find((sr) => sr.id === sc.follow) : undefined;
    if (!series || series.values.length !== sc.points.x.length) return sc.points;
    return { ...sc.points, dot: series.values.map((v) => (Number.isFinite(v) ? y(v) : NaN)) };
  };
  return (
    <ChartFrame className={hero ? 'is-hero' : undefined} label={label} height={height} heightMd={heightMd} k={lensOn ? current : undefined}
      lens={lensOn ? <Lens label={lensLabel ?? 'Show'} options={layers.map((l) => ({ value: l.id, label: l.label }))} defaultValue={current} chips={chips} /> : undefined}
      scrub={scrub ? <Scrubber points={followed(scrub)} initial={scrub.initial} detents={scrub.detents} label={scrub.label} axis={axis} stepName={scrub.stepName} title={title || note ? <>{note ? <p className="readout-note">{note}</p> : null}{title ? <AxisTitle>{title}</AxisTitle> : null}</> : undefined}>{plot}</Scrubber> : undefined}
      plot={scrub ? undefined : plot} axis={scrub ? undefined : axis} axisTitle={scrub ? undefined : title} keys={keys} values={values}
    />
  );
}

/**
 * A bracket on the plot: a 1.5 px signal line from y0 to y1 (fractions from the top) at x, with 6 px caps turned
 * inward (left), and its label inside it, level with its middle (the sentence's span: "49 min"). At the plot's right
 * edge it is held just inside, so the stroke never clips. `under` hangs the label from the bracket's foot instead.
 */
function Bracket({ x, y0, y1, label, under }: { x: number; y0: number; y1: number; label: string; under?: boolean }) {
  const top = Math.min(y0, y1), bottom = Math.max(y0, y1);
  const at = pc(Math.min(1, Math.max(0, x)));
  return (
    <g className="viz-bracket">
      <rect className="bracket-line" x={at} y={pc(top)} width={1.5} height={pc(bottom - top)} transform="translate(-1.5 0)" />
      <rect className="bracket-line" x={at} y={pc(top)} width={7} height={1.5} transform="translate(-7 0)" />
      <rect className="bracket-line" x={at} y={pc(bottom)} width={7} height={1.5} transform="translate(-7 -1.5)" />
      {under
        ? <text className="viz-label is-signal" x={at} y={pc(bottom)} dy={22} dx={x > 0.9 ? 8 : undefined} textAnchor={x > 0.9 ? 'end' : 'middle'}>{label}</text>
        : <text className="viz-label is-signal" x={at} y={pc((top + bottom) / 2)} dx={-12} dy={5} textAnchor="end">{label}</text>}
    </g>
  );
}
