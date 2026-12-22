import type { ReactNode } from 'react';
import ChartFrame from './ChartFrame';
import { AxisTitle } from './FrameHead';
import type { ReadoutProps } from './Readout';
import Axis from './Axis';
import Plot, { Baseline, Gridlines, RefLine } from './Plot';
import Lens from './Lens.client';
import Scrubber, { type ScrubPoints } from './Scrubber.client';
import Annotation from './Annotation';
import { placeLabels, REF_WIDTH, textWidth, type LabelItem } from './labels';
import { linear, niceTicks, pc, stepEdge, stepPath, u, yScale } from './scale';

/**
 * The minute histogram (the redesign spec, section 3.6): every one-unit bin as a silhouette in --fill-quiet with a
 * 1.5 px --mark-quiet top edge; the bins the sentence is about (`marks`) in ink and the one it names (`reading`) in
 * signal; the smooth curve as a 1.25 px --ink-2 line. With `curve`, a lens switches to "Against the curve": the same
 * bins redrawn as their ratio to the curve, diverging from a solid 1× line (the honest comparison). The marks are named
 * on the plot (`labels`, `curveLabel`) and the count axis in a title with three gridlines (`axisTitle`); a key only if asked.
 *
 * Pass `scrub` to make it scrubbable: the needle comes down from the top of the plot and stops just above the bin it
 * reads (under either lens), so the bin stays in view; at the reading itself the orange tower is the mark and the needle
 * steps out (scrubber.css); away from the reading (`scrub.home`, default `scrub.initial`), the reading's tower turns
 * ink and the needle is the one orange mark.
 */
export type Bin = { x: number; n: number };

type Props = {
  bins: Bin[];
  curve?: { x: number; v: number }[];
  marks?: number[];
  reading?: number;
  ticks: { x: number; label: string }[];
  label: string;
  lens?: { count: string; ratio: string; label: string };
  /** false: both layers are drawn but no control is (a scrolly's steps turn the lens, ScrollyLens). */
  lensControl?: boolean;
  scrub?: { points: ScrubPoints; initial: number; detents: number[]; label: string; home?: number; stepName?: string };
  /** `lines`: the name broken in two and set over the bin, ending at its right edge (starting at the plot's left edge on a
   *  phone), for a bin near the left end whose name would cross the taller bars at its right. */
  labels?: { x: number; text: string; tone?: 'ink' | 'signal'; lines?: [string, string] }[];
  values?: ReactNode;
  height?: number;
  heightMd?: number;
  /** A bin's own ratio to the curve where the data publishes one (a round mark's), so lens, readout and headline agree. */
  ratioAt?: Record<number, number>;
  /** A key under the plot, only where the marks cannot be named on it (the site-ten spec 0.5: direct labels, no legend). */
  keyLabels?: { bin: string; mark?: string; curve?: string };
  /** The count axis in words, above the plot ("Finishes in each minute, 2:20 to 6:19"); with it the plot draws three
   *  labelled gridlines on its right, where the towers are short. */
  axisTitle?: string;
  /** The curve's name, written on the curve at this x (a direct label in place of a key row). */
  curveLabel?: { x: number; text: string };
  /** A still chart's readout above the plot (the finding's figures), when it has no scrub. */
  readout?: ReadoutProps;
  /** The ratio lens's 1× line named ("1×", beside the gridline's "1.5× the curve"), where it crosses no tower. */
  ratioBase?: string;
};

export default function Histogram({ bins, curve, marks = [], reading, ticks, label, lens, lensControl = true, scrub, labels = [], values, height = 220, heightMd = 300, keyLabels, ratioAt = {}, readout, ratioBase, axisTitle, curveLabel }: Props) {
  const x0 = bins[0].x, x1 = bins[bins.length - 1].x + 1;
  const x = linear([x0, x1]);
  const w = 1 / (x1 - x0);
  const max = Math.max(...bins.map((b) => b.n), ...(curve ?? []).map((c) => c.v));
  const y = yScale(0, max, { top: 0.16 });
  const at = new Map(bins.map((b) => [b.x, b.n]));
  // A tower covers its bin exactly (the silhouette's step and its 1.5 px edge), so no grey sliver shows beside it.
  const column = (m: number, cls: string, scale = y, from = 1) => {
    const top = scale(at.get(m) ?? 0);
    return <rect key={`${cls}${m}`} className={`${cls} histo-tower`} x={pc(x(m))} width={pc(w)} y={pc(Math.min(top, from))} height={pc(Math.abs(from - top))} />;
  };
  const grid = axisTitle ? niceTicks(0, max, 3).filter((v) => v > 0 && v <= max).slice(-3).map((v) => ({ y: y(v), label: v.toLocaleString('en-US') })) : [];
  const count = (
    <g data-layer={lens ? 'count' : undefined}>
      {grid.length ? <Gridlines lines={grid} side="right" /> : null}
      <svg className="viz-paths" viewBox="0 0 1000 1000" preserveAspectRatio="none" width="100%" height="100%" overflow="visible">
        <path className="a-silhouette" d={stepPath(bins.map((b) => ({ x: x(b.x), y: y(b.n) })), w)} />
        <path className="a-edge" d={stepEdge(bins.map((b) => ({ x: x(b.x), y: y(b.n) })), w)} />
        {curve ? <path className="l-ink2" d={curve.map((c, i) => `${i ? 'L' : 'M'}${u(x(c.x + 0.5))} ${u(y(c.v))}`).join('')} /> : null}
      </svg>
      {marks.filter((m) => m !== reading).map((m) => column(m, 'm-ink'))}
      {reading !== undefined ? column(reading, 'm-signal is-reading') : null}
    </g>
  );

  // Against the curve: the ratio of each bin to the curve, from a 1× line.
  let ratioLayer: ReactNode = null;
  let ratioTop: ((m: number) => number) | null = null;
  if (lens && curve) {
    const expected = new Map(curve.map((c) => [c.x, c.v]));
    const ratios = bins.map((b) => ({ x: b.x, r: ratioAt[b.x] ?? ((expected.get(b.x) ?? 0) > 0 ? b.n / expected.get(b.x)! : 1) }));
    const hi = Math.max(1.5, ...ratios.map((r) => r.r)), lo = Math.min(0.75, ...ratios.map((r) => r.r));
    const ry = yScale(lo, hi, { top: 0.16, bottom: 0.04 });
    const ratioOf = new Map(ratios.map((r) => [r.x, r.r]));
    ratioTop = (m: number) => Math.min(ry(ratioOf.get(m) ?? 1), ry(1));
    // The base's name goes where it crosses no tower (checklist 1): along the stretch, one label wide at the reference
    // width, where the towers rise least over the line or dip least under it. Over the line its text stands 6 to 16 px
    // above it; under it, 5 to 18 px below; ties go to the right, where the towers are short.
    let base = { at: 1, below: true };
    if (ratioBase) {
      const span = Math.min(1, (textWidth(ratioBase, 13, 500) + 8) / REF_WIDTH);
      const rise = (r: number) => (ry(1) - ry(r)) * height;
      let cost = Infinity;
      for (const start of ratios) {
        const from = x(start.x);
        if (from + span > 1 + 1e-9) break;
        const inside = ratios.filter((r) => x(r.x) + w > from && x(r.x) < from + span).map((r) => rise(r.r));
        const over = Math.max(0, Math.max(0, ...inside) - 5), under = Math.max(0, Math.max(0, ...inside.map((v) => -v)) - 4);
        if (over <= cost) { cost = over; base = { at: from, below: false }; }
        if (under <= cost) { cost = under; base = { at: from, below: true }; }
      }
    }
    const col = (m: number, cls: string) => {
      const top = ry(ratioOf.get(m) ?? 1), one = ry(1);
      return <rect key={`r${cls}${m}`} className={`${cls} histo-tower`} x={pc(x(m))} width={pc(w)} y={pc(Math.min(top, one))} height={pc(Math.abs(one - top))} />;
    };
    ratioLayer = (
      <g data-layer="ratio" className="is-off">
        {/* One gridline, 1.5×, labelled on the right where the towers are short, and naming its base ("1.5× the
            curve"), so the solid line the towers grow from reads as the curve itself (the key's line) without a label
            of its own: at either end of that line a tower ran through one (round 5). */}
        <Gridlines side="right" lines={[{ y: ry(hi >= 1.5 ? 1.5 : hi), label: `${(hi >= 1.5 ? 1.5 : hi).toFixed(1)}× the curve` }]} />
        <svg className="viz-paths" viewBox="0 0 1000 1000" preserveAspectRatio="none" width="100%" height="100%" overflow="visible">
          <path className="a-silhouette" d={stepPath(ratios.map((r) => ({ x: x(r.x), y: ry(r.r) })), w, ry(1))} />
        </svg>
        {marks.filter((m) => m !== reading).map((m) => col(m, 'm-ink'))}
        {reading !== undefined ? col(reading, 'm-signal is-reading') : null}
        <RefLine y={ry(1)} label={ratioBase} at={base.at} below={base.below} />
      </g>
    );
  }

  const broken = labels.filter((l) => l.lines), whole = labels.filter((l) => !l.lines);
  const items: LabelItem[] = whole.map((l, i) => ({ id: `l${i}`, text: l.text, x: x(l.x + 0.5), y: y(at.get(l.x) ?? 0), priority: l.tone === 'signal' ? 3 : 1, tone: l.tone, gap: 6 }));
  // The curve's name stands on the curve, above it, where the caller says the towers leave it room.
  const curveAt = curveLabel && curve ? curve.reduce((a, c) => (Math.abs(c.x - curveLabel.x) < Math.abs(a.x - curveLabel.x) ? c : a)) : null;
  // It stands over every bar under its own width at the narrowest phone, on a short leader down to the curve.
  const reach = curveLabel ? (textWidth(curveLabel.text, 13) / 2 + 4) / REF_WIDTH : 0;
  const over = curveAt ? Math.max(curveAt.v, ...bins.filter((b) => x(b.x + 1) > x(curveAt.x + 0.5) - reach && x(b.x) < x(curveAt.x + 0.5) + reach).map((b) => b.n)) : 0;
  if (curveLabel && curveAt) items.push({ id: 'curve', text: curveLabel.text, x: x(curveAt.x + 0.5), y: y(over), priority: 2, size: 13, gap: 10, prefer: 'above' });
  const twoLines = (yOf: (m: number) => number) => broken.map((l) => {
    const cls = `viz-label${l.tone === 'signal' ? ' is-signal' : ''}`, top = pc(yOf(l.x));
    const lines = (px: string) => l.lines!.map((t, k) => <tspan key={k} x={px} dy={k ? 16 : -23}>{t}</tspan>);
    return (
      <g key={`b${l.x}`}>
        <text className={`${cls} sm-only`} x="0" y={top}>{lines('0')}</text>
        <text className={`${cls} md-only`} x={pc(x(l.x + 1))} y={top} textAnchor="end">{lines(pc(x(l.x + 1)))}</text>
      </g>
    );
  });
  const placed = placeLabels(items, { height });
  // The same names under the ratio lens, at each bin's ratio (the curve is the 1× line there and is named by `ratioBase`).
  const placedRatio = ratioTop ? placeLabels(whole.map((l, i) => ({ id: `r${i}`, text: l.text, x: x(l.x + 0.5), y: ratioTop!(l.x), priority: 3, tone: l.tone, gap: 6 })), { height }) : [];
  const plot = (
    <Plot>
      {count}
      {ratioLayer}
      <g data-layer={lens ? 'count' : undefined}>
        {curveAt && y(curveAt.v) > y(over) ? <rect className="leader" x={pc(x(curveAt.x + 0.5))} y={pc(y(over))} width={1} height={pc(y(curveAt.v) - y(over))} transform="translate(-0.5 -5)" /> : null}
        <Annotation labels={placed} />
        {twoLines((m) => y(at.get(m) ?? 0))}
      </g>
      {ratioTop ? <g data-layer="ratio" className="is-off"><Annotation labels={placedRatio} />{twoLines(ratioTop)}</g> : null}
      <Baseline />
    </Plot>
  );
  const axis = <Axis ticks={ticks.map((t) => ({ x: x(t.x), label: t.label }))} />;
  // The needle stops above the bin under each scrub point: its count tower, and its column against the curve.
  const binAt = (px: number) => bins[Math.max(0, Math.min(bins.length - 1, Math.floor(px * (x1 - x0))))];
  const needleTops = scrub?.points.x.map((px) => y(binAt(px).n));
  const needleTopsAlt = ratioTop ? scrub?.points.x.map((px) => ratioTop!(binAt(px).x)) : undefined;
  return (
    <ChartFrame label={label} height={height} heightMd={heightMd} k={lens ? 'count' : undefined}
      lens={lens && lensControl ? <Lens label={lens.label} options={[{ value: 'count', label: lens.count }, { value: 'ratio', label: lens.ratio }]} defaultValue="count" /> : undefined}
      scrub={scrub ? <Scrubber points={{ ...scrub.points, y: scrub.points.y ?? needleTops, yAlt: scrub.points.yAlt ?? needleTopsAlt }} initial={scrub.initial} home={scrub.home} detents={scrub.detents} label={scrub.label} stepName={scrub.stepName} axis={axis} title={axisTitle ? <AxisTitle>{axisTitle}</AxisTitle> : undefined}>{plot}</Scrubber> : undefined}
      plot={scrub ? undefined : plot} axis={scrub ? undefined : axis} readout={scrub ? undefined : readout} axisTitle={scrub ? undefined : axisTitle}
      keys={keyLabels ? [{ label: keyLabels.bin, mark: 'square', tone: 'quiet' }, ...(marks.length && keyLabels.mark ? [{ label: keyLabels.mark, mark: 'square' as const }] : []), ...(curve && keyLabels.curve ? [{ label: keyLabels.curve, mark: 'line' as const }] : [])] : undefined}
      values={values}
    />
  );
}
