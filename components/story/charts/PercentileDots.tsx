import type { ReactNode } from 'react';
import ChartFrame from '@/components/viz/ChartFrame';
import Axis from '@/components/viz/Axis';
import Plot, { Baseline } from '@/components/viz/Plot';
import Annotation from '@/components/viz/Annotation';
import { placeLabels, REF_WIDTH, textWidth } from '@/components/viz/labels';
import { linear, pc } from '@/components/viz/scale';

/**
 * The field as 99 finishes (the redesign spec, section 7.3, #field): one dot for each percentile finish time, from the
 * 1st to the 99th, binned into columns and stacked, so the field's shape builds itself out of finishes. The dots past
 * the hour the H1 names are the reading, orange, with their share written beside them; the rest are quiet. The median
 * (the opener's figure) is named in ink by a label with a short leader, on top of its column. Since December 23, 2026
 * this is the page's opening figure, in place of a ruler that said the same with one line; until then it was the first
 * beat, with the middle half in ink and a bracket.
 *
 * Two sizes of the same picture, binned alike: 8 px dots for phones, and 12 px dots from 900 px, where the opener sets
 * it beside its figure.
 */
export type DotLayer = {
  minutes: number[];
  /** The dots at this minute or later are the reading, and the words that name them, on two lines ("55%", "over 4:00"). */
  over: { minute: number; text: [string, string] } | null;
  /** The named dot (the median) and its label, in ink; `at` is its true value, where its tick stands (a dot sits at its
   *  column's centre, a few px from the value it stands for, and the ruler above names the same value). */
  mark: { index: number; text: string; at?: number };
  /** What one dot stands for, in the key ("Each dot ≈ 38,700 finishes"). */
  each?: string;
};

/** Dot radius and stack step, px, and the narrowest plot width each size is drawn at (labels are placed for it). */
const SIZES = { phone: { r: 4, step: 9, width: REF_WIDTH }, wide: { r: 6, step: 13, width: 440 } } as const;
const HEAD = 42;

/**
 * Dots binned into columns one dot wide (at the narrowest phone's plot width), then stacked in each column in order, so
 * the tallest column is the busiest stretch of finish times. The marked dot is lifted to the top of its column (a
 * column is one bin, so its order inside it carries nothing), where its label's leader reaches it past no other dot.
 */
const COL = SIZES.phone.r * 2 + 1;
function binned(xs: number[], marked: number): { x: number; level: number }[] {
  const count = new Map<number, number>();
  const dots = xs.map((x) => {
    const col = Math.floor((x * REF_WIDTH) / COL);
    const level = count.get(col) ?? 0;
    count.set(col, level + 1);
    return { col, x: Math.min(1, ((col + 0.5) * COL) / REF_WIDTH), level };
  });
  const own = dots[marked];
  if (own) {
    const top = dots.reduce((best, d, i) => (d.col === own.col && d.level > dots[best].level ? i : best), marked);
    [dots[top].level, own.level] = [own.level, dots[top].level];
  }
  return dots.map(({ x, level }) => ({ x, level }));
}

export default function PercentileDots({ layer, domain, ticks, label, values, axisTitle }: {
  /** The axis's title in words, above the plot. */
  axisTitle?: ReactNode;
  layer: DotLayer; domain: [number, number]; ticks: { value: number; label: string }[]; label: string; values?: ReactNode;
}) {
  const x = linear(domain);
  const d = binned(layer.minutes.map((m) => x(m)), layer.mark.index);
  const top = Math.max(0, ...d.map((p) => p.level));
  const heightOf = (size: keyof typeof SIZES) => HEAD + (top + 1) * SIZES[size].step + 4;
  const draw = (size: keyof typeof SIZES) => {
    const { r, step, width } = SIZES[size];
    const height = heightOf(size);
    const yOf = (level: number) => (height - 4 - r - level * step) / height;
    const m = d[layer.mark.index];
    // The tick stands at the value itself (round 6: at the column's centre it sat 4 px from the ruler's 4:10 above),
    // and runs down to just above the dots under it.
    const mx = layer.mark.at !== undefined ? Math.max(0, Math.min(1, x(layer.mark.at))) : m.x;
    const under = d.filter((p) => Math.abs(p.x - mx) * width < r + 1).map((p) => p.level);
    const topUnder = under.length ? Math.max(...under) : m.level;
    // Above the tallest column within the label's reach, so a crowded neighbour never covers it.
    const reach = textWidth(layer.mark.text, 14) / 2 + r + 2;
    const near = d.filter((p) => Math.abs(p.x - mx) * width < reach).map((p) => p.level);
    const placed = placeLabels([
      { id: 'mark', text: layer.mark.text, x: mx, y: yOf(Math.max(topUnder, ...near)), priority: 3, size: 14, tone: 'ink', gap: r + 14, prefer: 'above' },
    ], { height, width, avoid: d.map((p) => ({ x: p.x, y: yOf(p.level), r })) });
    const lab = placed.find((l) => l.id === 'mark')!;
    // The share stands over the tail, at the plot's right end, clear of the tallest column its words reach.
    const said = layer.over?.text;
    const wide = said ? Math.max(textWidth(said[0], 28), textWidth(said[1], 15)) + r + 4 : 0;
    const clear = Math.max(0, ...d.filter((p) => (1 - p.x) * width < wide).map((p) => p.level));
    // The leader: from under the label to the top of the dots under the value (px, from the label's anchor point). The
    // label stands 14 px over the dots, so a 7 px tick always shows where the value is, on both widths (round 6).
    const from = lab.dy + 4, to = (yOf(topUnder) - lab.y) * height - r - 3;
    return (
      <g className={`pd-${size}`}>
        {layer.minutes.map((_, i) => {
          return <circle key={i} className={layer.over && layer.minutes[i] >= layer.over.minute ? 'm-signal' : 'm-context'} cx={pc(d[i].x)} cy={pc(yOf(d[i].level))} r={r} />;
        })}
        {lab.minWidth !== null && Math.abs(lab.dx) <= 16 && to - from > 3 ? (
          <rect className="leader" x={pc(mx)} y={pc(lab.y)} width={1} height={to - from} transform={`translate(-0.5 ${from})`} />
        ) : null}
        <Annotation labels={placed} />
        {said ? (
          <text className="viz-label is-signal" x="100%" y={pc(yOf(clear))} dy={-r - 28} textAnchor="end">
            <tspan x="100%" className="pd-share">{said[0]}</tspan><tspan x="100%" dy={20} style={{ fontSize: 15 }}>{said[1]}</tspan>
          </text>
        ) : null}
      </g>
    );
  };
  const plot = (
    <Plot>
      <Baseline />
      {draw('phone')}
      {draw('wide')}
    </Plot>
  );
  return (
    <ChartFrame className="percentile-dots" label={label} height={heightOf('phone')} heightMd={heightOf('wide')}
      plot={plot} axis={<Axis ticks={ticks.map((t) => ({ x: x(t.value), label: t.label }))} />} axisTitle={axisTitle}
      keys={layer.each ? [{ label: layer.each, mark: 'none' }] : undefined}
      values={values} />
  );
}
