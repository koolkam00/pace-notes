import type { ReactNode } from 'react';
import ChartFrame from '@/components/viz/ChartFrame';
import Axis from '@/components/viz/Axis';
import Plot from '@/components/viz/Plot';
import { REF_WIDTH } from '@/components/viz/labels';
import { linear, pc } from '@/components/viz/scale';

/**
 * How the front and the back of the field moved between two eras (the redesign spec, section 7.3, #front): one row per
 * percentile, one dot per course at its change in minutes, a zero line for "no change" below the row's name, and the
 * row's average as a small triangle under the baseline, named ("average") in the first row, its value beside the row's name
 * (December 22, 2026: a bar as tall as the row had stood over the dots it averages). The row the sentence is about has ink
 * dots and the signal average; the other row's dots and average stay quiet.
 */
export type ShiftRow = { id: string; label: string; values: { id: string; v: number }[]; mean: number; display: string; tone: 'signal' | 'ink' };

/** Dot radius, stack step and the plot width each size is laid out at: phone dots, and from 900 px larger dots across
 *  the story's measure (round 6: 4.5 px dots on a 640 px line read as specks), the same picture stacked alike. */
const SIZES = { phone: { r: 4.5, step: 10, width: REF_WIDTH }, wide: { r: 7, step: 16, width: 576 } } as const;
const ROW_HEAD = 26;
/** Under each row's baseline: the average's triangle and its word, and the space before the next row. */
const MEAN_H = 20, GAP = 16;

function stack(xs: number[], { r, width }: { r: number; width: number }): number[] {
  const placed: { px: number; level: number }[] = [];
  return xs.map((x) => {
    const px = x * width;
    let level = 0;
    while (placed.some((p) => p.level === level && Math.abs(p.px - px) < r * 2 + 1)) level++;
    placed.push({ px, level });
    return level;
  });
}

export default function EraShift({ rows, domain, ticks, label, axisTitle, title, values }: {
  /** The value axis's title in words, above the plot. */
  title?: ReactNode;
  rows: ShiftRow[]; domain: [number, number]; ticks: { value: number; label: string }[]; label: string; axisTitle?: { start?: string; end?: string }; values?: ReactNode;
}) {
  const x = linear(domain);
  const layout = (size: keyof typeof SIZES) => {
    const { r, step } = SIZES[size];
    const stacks = rows.map((row) => {
      const order = [...row.values].sort((a, b) => a.v - b.v);
      const lv = stack(order.map((p) => x(p.v)), SIZES[size]);
      return { order, lv, depth: Math.max(0, ...lv) + 1 };
    });
    const rowH = stacks.map((st) => ROW_HEAD + st.depth * step + r + 6 + MEAN_H);
    return { r, step, stacks, rowH, height: rowH.reduce((a, b) => a + b, 0) + GAP * (rows.length - 1) + 8 };
  };
  const phone = layout('phone'), wide = layout('wide');
  const draw = (size: keyof typeof SIZES, { r, step, stacks, rowH }: ReturnType<typeof layout>) => {
    let y0 = 8;
    return (
      <g className={`es-${size}`}>
        {rows.map((row, k) => {
          const top = y0;
          y0 += rowH[k] + GAP;
          const base = top + rowH[k] - MEAN_H - r - 6, line = base + r + 3;
          const { order, lv } = stacks[k];
          const meanX = x(row.mean);
          return (
            <g key={row.id} className="era-row">
              <text className="viz-label is-sm era-row-label" x="0" y={top + 14}>{row.label} <tspan className={row.tone === 'signal' ? 'era-mean-text is-signal' : 'era-mean-text'}>{row.display}</tspan></text>
              <rect className="grid-line" x="0" width="100%" y={base + r + 3} height="1" />
              <line className="ref-line" x1={pc(x(0))} x2={pc(x(0))} y1={top + ROW_HEAD - 6} y2={base + r + 3} />
              {order.map((p, i) => <circle key={p.id} className={row.tone === 'signal' ? 'm-ink' : 'm-context'} cx={pc(x(p.v))} cy={base - lv[i] * step} r={r} />)}
              <svg x={pc(meanX)} y={line + 2} overflow="visible"><path className={row.tone === 'signal' ? 'era-mean is-signal' : 'era-mean'} d="M0 0L6 10H-6Z" /></svg>
              <text className={`viz-label is-sm ${row.tone === 'signal' ? 'era-mean-text is-signal' : 'era-mean-text'}`} x={pc(meanX)} y={line + 13} dx={row.mean > 0 ? 11 : -11} textAnchor={row.mean > 0 ? 'start' : 'end'}>average</text>
            </g>
          );
        })}
      </g>
    );
  };
  const plot = (
    <Plot>
      {draw('phone', phone)}
      {draw('wide', wide)}
    </Plot>
  );
  return (
    <ChartFrame className="era-shift" label={label} height={phone.height} heightMd={wide.height} plot={plot} axisTitle={title}
      axis={<Axis ticks={ticks.map((t) => ({ x: x(t.value), label: t.label }))} title={axisTitle} />}
      values={values} />
  );
}
