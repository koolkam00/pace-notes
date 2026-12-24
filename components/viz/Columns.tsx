import type { CSSProperties, ReactNode } from 'react';
import ChartFrame, { type KeyItem } from './ChartFrame';
import Axis from './Axis';
import Plot, { Baseline, Gridlines } from './Plot';
import Annotation from './Annotation';
import { placeLabels, REF_WIDTH, textWidth, type LabelItem } from './labels';
import { linear, pc, yScale } from './scale';

/**
 * Columns for a few ordered groups (the redesign spec, section 3.6; start-temperature bands, earlier-best bands, age
 * groups, the pace bins of a story): one column per group, 58% of its step wide, on a shared zero baseline, its data end rounded and its
 * foot square on the baseline, the group the sentence is about in signal, the rest ink or quiet, a group with too few
 * races hollow. With six groups or fewer (or `every`) every column carries its value; with more, only the extremes and
 * the subject do (the rest stay in Values). `caption` names the axis under it. Server-drawn and stretched to any width.
 * The one columns form of the site: stories, analyses, /slowdown and /methodology all draw this one.
 */
export type Column = { id: string; label: string; value: number; display: string; tone?: 'signal' | 'ink' | 'quiet' | 'hollow'; /** Drawn as an outline in its own tone: few races behind it. */ open?: boolean };

/** A column's share of its step: near bars with a gap, never pins in a wide plot (December 22, 2026: 22 px at every width). */
const BAR = 0.58;

export default function Columns({ items, max, label, keys, values, height = 180, heightMd = 220, gridLabel, caption, axisTitle, every = false, fill = false }: {
  /** The value axis's title in words, over the plot. */
  axisTitle?: ReactNode;
  items: Column[]; max?: number; label: string; keys?: KeyItem[]; values?: ReactNode; height?: number; heightMd?: number;
  /** A label for the top gridline ("50%"). */
  gridLabel?: { value: number; label: string };
  /** The axis named under the chart ("Pace at 30K against the 5–20K pace"). */
  caption?: ReactNode;
  /** Every column carries its value, however many there are. */
  every?: boolean;
  /** The plot takes the figure column's whole width, as the page's other answers do, instead of about 128 px a column. */
  fill?: boolean;
}) {
  const top = max ?? Math.max(...items.map((c) => c.value));
  const y = yScale(0, top, { top: 0.13 });
  const x = linear([0, items.length]);
  const all = every || items.length <= 6;
  const lo = items.reduce((b, c, i) => (c.value < items[b].value ? i : b), 0);
  const hi = items.reduce((b, c, i) => (c.value > items[b].value ? i : b), 0);
  const shown = items.map((c, i) => all || i === lo || i === hi || c.tone === 'signal');
  // A value wider than its column sits above the tallest neighbour it spans (at the narrowest phone), centred on its own
  // column, so a short column between taller ones (the lowest group a headline names) still carries its value.
  const pitch = REF_WIDTH / items.length, half = BAR / 2 / items.length;
  const anchorOf = (c: Column, i: number) => {
    // Neighbour k's near edge is k pitches less half a column from the centre; the label spans it when its half-width is wider.
    const reach = Math.max(0, Math.ceil((textWidth(c.display, c.tone === 'signal' ? 14 : 13) / 2 + half * REF_WIDTH) / pitch) - 1);
    return Math.min(...items.slice(Math.max(0, i - reach), i + reach + 1).map((d) => y(d.value)));
  };
  const lab: LabelItem[] = items.flatMap((c, i) => (shown[i] ? [{ id: c.id, text: c.display, x: x(i + 0.5), y: anchorOf(c, i), priority: c.tone === 'signal' ? 3 : 2, tone: c.tone === 'signal' ? 'signal' as const : 'ink' as const, size: c.tone === 'signal' ? 14 : 13, gap: 6, prefer: 'above' as const }] : []));
  // Below 200 px (a phone at 200% zoom) only the extremes and the signal column keep their values; the rest are in Values.
  const key = new Set([lo, hi, ...items.flatMap((c, i) => (c.tone === 'signal' ? [i] : []))].map((i) => items[i].id));
  const placed = placeLabels(lab, { height, boxes: items.map((c, i) => ({ x0: x(i + 0.5) - half, x1: x(i + 0.5) + half, y0: y(c.value), y1: 1 })) })
    .map((p) => (key.has(p.id) || p.minWidth === null ? p : { ...p, minWidth: Math.max(p.minWidth, 200) }));
  const plot = (
    <Plot>
      {gridLabel ? <Gridlines lines={[{ y: y(gridLabel.value), label: gridLabel.label }]} side="right" /> : null}
      {items.map((c, i) => {
        const h = Math.max(0.004, 1 - y(c.value));
        const open = c.open || c.tone === 'hollow';
        const cls = open ? (c.tone === 'signal' ? 'm-hollow-signal' : 'm-hollow') : c.tone === 'signal' ? 'm-signal' : c.tone === 'quiet' ? 'm-context' : 'm-ink';
        // The data end is rounded; a 3 px square foot over the rounded bottom corners stands the column on the baseline.
        return (
          <g key={c.id} className={`column ${cls}`}>
            <rect x={pc(x(i + 0.5) - half)} width={pc(2 * half)} y={pc(1 - h)} height={pc(h)} />
            {h > 0.02 && !open ? <rect className="column-foot" x={pc(x(i + 0.5) - half)} width={pc(2 * half)} transform="translate(0 -3)" y="100%" height={3} /> : null}
          </g>
        );
      })}
      <Baseline />
      <Annotation labels={placed} />
    </Plot>
  );
  return (
    // A few columns keep to a width they fill: about 128 px a step, 640 px at most.
    <ChartFrame className="columns" style={items.length <= 6 && !fill ? { '--columns-w': `${Math.min(640, Math.max(352, items.length * 128))}px` } as CSSProperties : undefined} axisTitle={axisTitle} label={label} height={height} heightMd={heightMd} plot={plot}
      // The signal column and the labelled extremes are named under their columns first, then the ends.
      axis={<Axis ticks={items.map((c, i) => ({ x: x(i + 0.5), label: c.label, priority: c.tone === 'signal' ? 4 : !all && (i === lo || i === hi) ? 3 : i === 0 || i === items.length - 1 ? 2 : 1 }))} />}
      keys={keys} values={values} caption={caption}
    />
  );
}
