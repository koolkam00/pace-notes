import fs from 'node:fs';
import path from 'node:path';
import type { ReactNode } from 'react';
import ChartFrame from '@/components/viz/ChartFrame';
import Axis from '@/components/viz/Axis';
import FrameActions from '@/components/viz/FrameActions.client';
import Plot, { Baseline, Gridlines, RefLine } from '@/components/viz/Plot';
import Annotation from '@/components/viz/Annotation';
import { REF_WIDTH, placeLabels, textWidth, type LabelItem, type PlacedLabel } from '@/components/viz/labels';
import { linePath, linear, niceTicks, pc, stepEdge, stepPath, yScale } from '@/components/viz/scale';
import { count, hm } from '@/lib/nuggets/format';
import type { HalfField, HalfPacingHist, HalfRoundMark } from '@/lib/half-types';

/**
 * The half pages' server-drawn figures, built from the components/viz primitives (ChartFrame, Plot, Axis, Annotation,
 * placeLabels) in the forms' own grammar: quiet silhouettes, ink and signal marks, labels placed for the narrowest phone
 * plot. Three needs no shared form covers: a minute histogram whose whole stretch under a time is the signal, dots
 * against a 1× line with their intervals, and columns whose 50% rule is named on the clear (left) side.
 */

/** The value of one minute of the histogram: minute m (field.minutes.lo … hi − 1, 70 … 199 today) and its finishes. */
type Bin = { m: number; n: number };

/**
 * One silhouette of whole-number bins in the chart frame's grammar (the site-ten spec, section 0.5): the value axis's
 * title in words over the plot, a labelled scale on the left from 0, one quiet silhouette, and at most one reading, the
 * bins under `mark` filled in the signal and named with their share over them ("55% under 2:00"). A share of finishes is
 * an area, so the area is what is marked; until December 22, 2026 a rule stood at the mark and the share was printed
 * elsewhere. The tails (every result under the first bin and from the last) are not drawn: the picture is the bins the
 * file publishes one by one, and the axis title says how far they run.
 */
function Silhouette({ lo, counts, mark, name, ticks, axisTitle, label, height, heightMd }: {
  lo: number; counts: number[]; mark: number | null; name: string | null; ticks: { x: number; label: string; priority?: number }[];
  axisTitle: string; label: string; height: number; heightMd: number;
}) {
  const hi = lo + counts.length;
  // A ninth of the plot is kept free at the left, so the scale's labels ("0" above all) never sit on the bins.
  const pad = (hi - lo) / 8;
  const x = linear([lo - pad, hi]);
  const w = 1 / (hi - lo + pad);
  const max = Math.max(...counts);
  const y = yScale(0, max, { top: 0.2 });
  const pts = counts.map((n, i) => ({ x: x(lo + i), y: y(n) }));
  const under = mark === null ? [] : pts.slice(0, Math.max(0, mark - lo));
  const lines = niceTicks(0, max, 4).filter((v) => v <= max).map((v) => ({ y: y(v), label: count(v) }));
  // The area's name sits at the plot's top, ending at the area's edge, or starting there where the area has no room.
  const at = mark === null ? 0 : x(mark);
  const left = name ? at * REF_WIDTH >= textWidth(name, 16) + 40 : true;
  const named: PlacedLabel[] = mark !== null && name ? [{ id: 'mark', text: name, x: at, y: 0, priority: 3, tone: 'signal', size: 16, anchor: left ? 'end' : 'start', dx: left ? 0 : 7, dy: 14, minWidth: 0 }] : [];
  const plot = (
    <Plot>
      <Gridlines lines={lines} max={lines.length} part="lines" />
      <svg className="viz-paths" viewBox="0 0 1000 1000" preserveAspectRatio="none" width="100%" height="100%" overflow="visible">
        <path className="a-silhouette" d={stepPath(pts, w)} />
        <path className="a-edge" d={stepEdge(pts, w)} />
        {under.length ? <path className="half-under" d={stepPath(under, w)} /> : null}
      </svg>
      <Gridlines lines={lines} max={lines.length} part="labels" />
      <Annotation labels={named} />
      <Baseline />
    </Plot>
  );
  return <ChartFrame className="half-histogram" label={label} height={height} heightMd={heightMd} plot={plot} axisTitle={axisTitle} axis={<Axis ticks={ticks.map((t) => ({ ...t, x: x(t.x) }))} />} />;
}

/**
 * The reading's instrument on /half: every whole minute of verified half finishes the file publishes (1:10 to 3:19 since
 * the stamp correction, October 30, 2026) as one silhouette with its scale, and the finishes under the time the H1 names
 * (2:00) as the one signal area with its share. Under the plain H1 (`share` null) nothing is marked. Ticks every 15
 * minutes where they fit (every 30 on a phone).
 */
export function FieldHistogram({ field, mark, share, label, height = 190, heightMd = 280 }: {
  field: HalfField; mark: number; share: string | null; label: string; height?: number; heightMd?: number;
}) {
  const { lo, hi, counts } = field.minutes;
  const ticks = Array.from({ length: Math.floor((hi - 75) / 15) + 1 }, (_, i) => 75 + i * 15).filter((m) => m < hi)
    .map((m) => ({ x: m, label: hm(m), priority: m % 30 === 0 ? 3 : 1 }));
  return <Silhouette lo={lo} counts={counts} mark={share ? mark : null} name={share ? `${share} under ${hm(mark)}` : null} ticks={ticks} label={label} height={height} heightMd={heightMd}
    axisTitle={`Finishes in each minute, ${hm(lo)} to ${hm(hi - 1)}`} />;
}

/** A change of pace in whole points as an axis label: "−10%", "0%", "+10%". */
const points = (k: number) => `${k > 0 ? '+' : k < 0 ? '−' : ''}${Math.abs(k)}%`;

/**
 * The pacing surface's figure: results by the change of pace from 10K to the finish against the pace to 10K, in the
 * whole points the file publishes (every bin holds at least 100 results), as one silhouette in the field histogram's
 * grammar. With `faster` (the share's words, passed only while half.paceFaster holds) the results
 * below zero are the signal area with that share; without it the silhouette names nothing, so the chart keeps its values and marks no
 * reading. Ticks every 10 points; zero first.
 */
export function ChangeHistogram({ hist, faster, label, height = 170, heightMd = 230 }: {
  hist: HalfPacingHist; faster: string | null; label: string; height?: number; heightMd?: number;
}) {
  const { lo, hi, counts } = hist;
  const first = Math.ceil(lo / 10) * 10;
  const ticks = Array.from({ length: Math.max(0, Math.floor((hi - 1 - first) / 10) + 1) }, (_, i) => first + i * 10)
    .map((k) => ({ x: k, label: points(k), priority: k === 0 ? 4 : k % 20 === 0 ? 3 : 1 }));
  return <Silhouette lo={lo} counts={counts} mark={faster ? 0 : null} name={faster} ticks={ticks} label={label} height={height} heightMd={heightMd}
    axisTitle={`Results at each change of pace after 10K, ${points(lo)} to ${points(hi - 1)}`} />;
}

/**
 * /half's round times: for each mark, the minute before it against the smooth curve, as a dot at its ratio with its 95%
 * interval as a line, over the curve's own line (1×). A dot's place carries the value, so the scale need not start at 0;
 * until December 22, 2026 these were columns standing on 1×, whose heights read as whole values. The mark the sentence
 * names is the signal, one the dek names with it ink, the rest quiet. Each dot carries its ratio beside it; below 240 px
 * (200% zoom) only the signal's and the named ones' do.
 */
export function RatioDots({ marks, signal, ink, label, values }: {
  marks: HalfRoundMark[]; signal: number; ink: number[]; label: string; values?: ReactNode;
}) {
  const top = Math.max(...marks.map((m) => m.ratio_ci95[1])), low = Math.min(1, ...marks.map((m) => m.ratio_ci95[0]));
  const y = yScale(low, top, { top: 0.12, bottom: 0.08 });
  // A gutter at the left holds the scale's labels (1×, 1.1×, 1.2×), clear of every dot.
  const x = linear([-0.4, marks.length]);
  // Labelled lines every 0.1× (0.2× on a taller scale) over the 1× line, up to the tallest interval.
  const step = top - 1 > 0.45 ? 0.2 : 0.1;
  const scale = Array.from({ length: Math.floor((top - 1) / step + 1e-9) }, (_, k) => 1 + (k + 1) * step);
  const tone = (m: HalfRoundMark) => (m.minutes === signal ? 'signal' : ink.includes(m.minutes) ? 'named' : 'quiet');
  const labels: PlacedLabel[] = marks.map((m, i) => {
    const t = tone(m);
    return {
      id: m.mark, text: `${m.ratio.toFixed(2)}×`, x: x(i + 0.5), y: y(m.ratio), priority: t === 'quiet' ? 1 : 3,
      tone: t === 'signal' ? 'signal' : t === 'quiet' ? 'quiet' : 'ink', size: t === 'signal' ? 15 : 13,
      // Beside the dot, away from the scale; the last one turns inward, so it never leaves the plot.
      anchor: i === marks.length - 1 ? 'end' as const : 'start' as const, dx: i === marks.length - 1 ? -11 : 11, dy: 5, minWidth: t === 'quiet' ? 240 : 0,
    };
  });
  const plot = (
    <Plot>
      <Gridlines max={scale.length} lines={scale.map((v) => ({ y: y(v), label: `${v.toFixed(1)}×` }))} />
      <RefLine y={y(1)} label="1×" side="left" />
      {marks.map((m, i) => {
        const t = tone(m), cx = pc(x(i + 0.5));
        const cls = t === 'signal' ? 'm-signal' : t === 'named' ? 'm-ink' : 'm-context';
        return (
          <g key={m.mark}>
            <rect className={`half-interval ${cls}`} x={cx} width={2} transform="translate(-1 0)" y={pc(y(m.ratio_ci95[1]))} height={pc(y(m.ratio_ci95[0]) - y(m.ratio_ci95[1]))} />
            <circle className={cls} cx={cx} cy={pc(y(m.ratio))} r={t === 'signal' ? 7 : 6} />
          </g>
        );
      })}
      <Annotation labels={labels} />
    </Plot>
  );
  return (
    <ChartFrame className="half-ratio" label={label} height={190} heightMd={240} plot={plot}
      axisTitle="Finishes in the minute before each round time, as a multiple of the smooth curve (1×). Lines are 95% intervals."
      axis={<Axis ticks={marks.map((m, i) => ({ x: x(i + 0.5), label: m.mark, priority: tone(m) === 'signal' ? 4 : 2 }))} />}
      values={values} />
  );
}

/**
 * /half's women's share by finish band: one column per 15-minute band on a zero baseline, the 50% rule named on the
 * left (where the early bands stand short of it), the band the sentence names in signal, the later ones (also over
 * half) a step up from quiet in the mid tone, so the one signal reads first in both themes, the earlier ones quiet. The
 * ticks sit on the band edges, as a histogram's do, so the first column reads as under 1:30 and the last as 3:00 and
 * over. The first, the signal and the last columns carry their values at every width.
 */
export function ShareColumns({ bands, shares, signal, label, format, values }: {
  bands: { lo_s: number; hi_s: number | null; label: string }[]; shares: number[]; signal: number; label: string;
  format: (share: number) => string; values?: ReactNode;
}) {
  const height = 190;
  const y = yScale(0, Math.max(0.75, Math.ceil(Math.max(...shares) * 10) / 10), { top: 0.14 });
  const x = linear([0, bands.length]);
  // No signal (signal < 0: the page's sentence about the crossing has fallen back) draws every column quiet, so the
  // chart never marks a band its heading does not name.
  const tone = (i: number) => (signal < 0 ? 'quiet' : i === signal ? 'signal' : i > signal ? 'over' : 'quiet');
  const last = bands.length - 1;
  const labels: PlacedLabel[] = [0, signal, last].filter((i, k, a) => i >= 0 && a.indexOf(i) === k).map((i) => ({
    id: `b${i}`, text: format(shares[i]), x: x(i + 0.5), y: y(shares[i]), priority: 3, tone: i === signal ? 'signal' as const : 'ink' as const,
    size: i === signal ? 14 : 13, anchor: 'middle' as const, dx: 0, dy: -7, minWidth: 0,
  }));
  const half = y(0.5);
  // Three fifths of a band wide at every width, so eight columns fill a desktop figure and keep a gap at 200% zoom.
  const bar = (i: number, s: number) => {
    const h = Math.max(0.004, 1 - y(s));
    return <rect x={pc(x(i + 0.2))} width={pc(0.6 / bands.length)} y={pc(1 - h)} height={pc(h)} rx={2} />;
  };
  const plot = (
    <Plot>
      <Gridlines lines={[{ y: half, label: '50%' }]} side="left" />
      {shares.map((s, i) => {
        const t = tone(i);
        const cls = t === 'signal' ? 'm-signal' : t === 'over' ? 'm-context' : 'm-quiet';
        return (
          <g key={i} className={`column ${cls}`}>
            {bar(i, s)}
          </g>
        );
      })}
      <Baseline />
      <Annotation labels={labels} />
    </Plot>
  );
  // Even steps at every width: the signal's edge (2:15) first, the edges 45 minutes either side of it next (1:30, 3:00),
  // and the quarter hours between them only all together (a tick group), so 200% zoom never shows 1:30, 2:15, 2:45.
  const steps = signal >= 0 ? signal : Math.floor(bands.length / 2);
  const ticks = bands.slice(1).map((b, i) => {
    const k = i + 1, off = Math.abs(k - steps);
    return { x: x(k), label: hm(b.lo_s / 60), priority: k === signal ? 4 : off % 3 === 0 ? 3 : 1, ...(k !== signal && off % 3 !== 0 ? { group: 'quarter' } : {}) };
  });
  return <ChartFrame className="columns half-share" label={label} height={height} heightMd={230} plot={plot} axisTitle="Women’s share of recorded finishes, by finish time" axis={<Axis ticks={ticks} />} values={values} />;
}

/**
 * The half pace chart's data panel: the share of half finishes under each time as one ink curve from a share of 0 to
 * 1, the round times as dots with their shares (the one the sentence names in signal), gridlines labelled on the left
 * as on /half's curve. It is
 * LineProfile's single-curve drawing without the needle or the lens: LineProfile imports its two client islands
 * (Scrubber, Lens) wherever it is used, which put 3.6 KB of chart script on a page that runs none (S8, October 30, 2026).
 */
export function ShareCurve({ curve, xDomain, marks, xTicks, yTicks, label, tickGap, height = 200, heightMd = 240 }: {
  curve: { x: number; y: number }[]; xDomain: [number, number];
  marks: { x: number; y: number; text: string; signal?: boolean }[];
  xTicks: { value: number; label: string; priority?: number; group?: string; markGroup?: string }[]; yTicks: { value: number; label: string }[];
  label: string;
  /** The clear space between two tick labels (Axis `gap`). */
  tickGap?: number;
  height?: number; heightMd?: number;
}) {
  const x = linear(xDomain);
  const y = yScale(0, 1, { top: 0.12, bottom: 0 });
  const pts = curve.map((p) => [x(p.x), y(p.y)] as [number, number]);
  // Each label keeps clear of the dots and of the curve (its vertices and points along each segment), placed for the
  // narrowest phone plot.
  const along = pts.flatMap(([x0, y0], i) => {
    if (i === pts.length - 1) return [{ x: x0, y: y0, r: 3 }];
    const [x1, y1] = pts[i + 1];
    const n = Math.max(2, Math.ceil(Math.hypot((x1 - x0) * REF_WIDTH, (y1 - y0) * height) / 5));
    return Array.from({ length: n }, (_, k) => ({ x: x0 + ((x1 - x0) * k) / n, y: y0 + ((y1 - y0) * k) / n, r: k ? 2 : 3 }));
  });
  // Above-left of each dot first: on the rising curve that place stays clear of the line at every width (a label beside
  // its dot, clear on a phone, met the flatter curve of a wide screen).
  const items: LabelItem[] = marks.map((m, i) => ({ id: `mark-${i}`, text: m.text, x: x(m.x), y: y(m.y), priority: m.signal ? 3 : 2, tone: m.signal ? 'signal' : 'ink', prefer: 'above-left', gap: 9 }));
  // The gridline labels sit on the left, as on /half's curve (one layout for one form); the marks' labels keep clear of them.
  const gridBoxes = yTicks.map((t) => ({ x0: 0, x1: (textWidth(t.label, 12, 500) + 6) / REF_WIDTH, y0: y(t.value) - 18 / height, y1: y(t.value) }));
  const placed = placeLabels(items, { height, boxes: gridBoxes, avoid: [...marks.map((m) => ({ x: x(m.x), y: y(m.y), r: 7 })), ...along] });
  const plot = (
    <Plot>
      {/* The baseline under the curve, which starts along it at the first published minute (drawn over it, the line read hollow there). */}
      <Baseline />
      {/* Below 240 px of plot (200% zoom) the gridline labels give way: the round times' own shares name the scale. */}
      <Gridlines lines={yTicks.map((t) => ({ y: y(t.value), label: t.label, className: 'w240' }))} side="left" />
      <g>
        <svg className="viz-paths" viewBox="0 0 1000 1000" preserveAspectRatio="none" width="100%" height="100%" overflow="visible">
          <path className="l-ink" d={linePath(pts)} />
        </svg>
        {marks.map((m, i) => <circle key={i} className={m.signal ? 'm-signal is-reading' : 'm-ink is-compare'} cx={pc(x(m.x))} cy={pc(y(m.y))} r={m.signal ? 5.5 : 4} />)}
        <Annotation labels={placed} />
      </g>
    </Plot>
  );
  return <ChartFrame label={label} height={height} heightMd={heightMd} plot={plot} axis={<Axis gap={tickGap} ticks={xTicks.map((t) => ({ x: x(t.value), label: t.label, priority: t.priority, group: t.group, markGroup: t.markGroup }))} />} />;
}

/**
 * The half story's opener: the marathons' minutes over double the half on one line, labelled where they are. Over the
 * line, the typical marathon (the signal dot, "+22 min") and, while the page states it (`under`), the share that came in
 * under double, over the stretch it counts; under it, the bar holding half of them with its two ends. Until December 22,
 * 2026 that share stood over the line as the page's giant figure and a key named the bar.
 */
export function OverDouble({ min, max, ticks, typical, half, under, label }: {
  min: number; max: number; ticks: { value: number; label: string }[]; typical: { value: number; text: string };
  half: { lo: number; hi: number; text: string }; under: string | null; label: string;
}) {
  const x = linear([min, max]);
  const H = 104, line = 50;
  const zero = x(0);
  const plot = (
    <Plot>
      <rect className="ruler-track" x="0" y={line} width="100%" height={1} />
      {under ? <rect className="ruler-shade" x="0" y={line} width={pc(zero)} height={4} transform="translate(0 -1.5)" /> : null}
      <rect className="half-of-them" x={pc(x(half.lo))} y={line} width={pc(x(half.hi) - x(half.lo))} height={10} rx={5} transform="translate(0 -4.5)" />
      {under ? <text className="viz-label is-sm" x="0" y={18}><tspan x="0">{under}</tspan><tspan x="0" dy={16}>under double</tspan></text> : null}
      <circle className="m-ink" cx={pc(zero)} cy={line} r={5} />
      <circle className="m-signal" cx={pc(x(typical.value))} cy={line} r={7} />
      <text className="viz-label is-signal" x={pc(x(typical.value))} y={34} textAnchor="middle">{typical.text}</text>
      <text className="viz-label is-sm" x={pc((x(half.lo) + x(half.hi)) / 2)} y={line + 26} textAnchor="middle">{half.text}</text>
      <Baseline />
    </Plot>
  );
  return <ChartFrame className="half-over" label={label} height={H} heightMd={H} plot={plot} axis={<Axis ticks={ticks.map((t) => ({ x: x(t.value), label: t.label }))} />}
    axisTitle="Marathon time against double the half before it" />;
}

/**
 * The chart frame's row of actions under a beat whose finding has a "From the half" card (public/charts/cards/, drawn by
 * scripts/build-chart-cards.cjs --set half): "Save image", and with `send` the page's "Share" at the right, as the row under every
 * chart on the site has it: once a page (/half's opening figure; a story sends its link from the share row at its end) (components/viz/FrameActions.client.tsx). Until December 22, 2026 "Save image" stood there alone. Nothing
 * shows until the card's image is in the build.
 */
export function HalfActions({ slug, title, send = false }: { slug: string; title: string; send?: boolean }) {
  const name = [`${slug}.png`, `half-${slug}.png`].find((f) => fs.existsSync(path.join(process.cwd(), 'public/charts/cards', f)));
  if (!name) return null;
  return <FrameActions share={{ title: `${title} | Pace Notes`, image: `/charts/cards/${name}`, imageName: `pace-notes-${slug}.png`, main: false, send }} />;
}
