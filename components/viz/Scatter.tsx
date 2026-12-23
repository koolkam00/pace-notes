import type { ReactNode } from 'react';
import ChartFrame from './ChartFrame';
import Axis from './Axis';
import Plot, { Baseline, Gridlines } from './Plot';
import Scrubber from './Scrubber.client';
import { AxisTitle } from './FrameHead';
import Annotation from './Annotation';
import { keepClearOf, LINE_BOX, placeLabels, REF_WIDTH, textWidth, type LabelItem } from './labels';
import { cloudPlaces } from './labels-cloud';
import { extent, linear, pc, yScale } from './scale';

/**
 * A scatter of few points (the redesign spec, section 3.6): 8 px dots; the pair the sentence compares is ink and
 * labelled directly (labels flip side when they would collide or stand nearer another dot than their own, and keep clear of the ring the chart opens on), joined by
 * a 1 px dashed line unless `pairLine` is off, the rest quiet. Tap any dot to read it out. The dots' knockout is one
 * layer drawn under all of them, so overlapping dots read as one cluster, never as crescents cut by a neighbour's halo.
 * A point the sentence names outside the pair (`named`) keeps its quiet dot and takes a quiet label.
 */
export type ScatterPoint = { id: string; x: number; y: number; label: string; key: string; value: string; inPair?: boolean;
  /** A quiet label on a point outside the pair that the sentence names (a course's "Apart from 2022"): the dot stays quiet. */
  named?: boolean };

/** The ring's reach round its dot, px (scrubber.css: 16 px across, course.css). */
const RING = 8;

export default function Scatter({ points, xTicks, yTicks, xDomain, yDomain, label, axisTitle, values, height = 220, heightMd = 280, labelAll = false, selected, pairLine = true, side, prompt, keys, group = false, yTitle, gridMax = 3, pickLabels = false, accent }: {
  points: ScatterPoint[]; xTicks: { value: number; label: string }[]; yTicks: { value: number; label: string }[];
  xDomain?: [number, number]; yDomain?: [number, number]; label: string;
  axisTitle?: { start?: string; end?: string }; values?: ReactNode; height?: number; heightMd?: number;
  /** The value (y) axis's title in words, above the plot. */
  /** The most gridlines drawn (default 3): a scale with a labelled line at every even step passes its count. */
  gridMax?: number;
  yTitle?: ReactNode;
  /** Label every point (a scatter of very few), not only the pair; tapping reads any point either way. */
  labelAll?: boolean;
  /** The point the chart opens on (its id): the one the sentence leads with. Default: the first of the pair. */
  selected?: string;
  /** Join the pair with a dashed line. Off where a line across the cloud would read as a trend. */
  pairLine?: boolean;
  /** Side values for the readout, one per point (the y measure named, so the readout says what the dots' height is). */
  side?: { label: string; values: string[]; after?: string }[];
  /** Open on nothing, the readout holding this prompt until a dot is picked (where the heading already says the reading). */
  prompt?: string;
  /** The chart's key, where the ink points are a group rather than a pair (a race marked among every race's years). */
  keys?: { label: string; mark: 'dot'; tone: 'ink' | 'quiet' }[];
  /** The ink points are a group marked among many (a race's years among every race's): the quiet dots draw smaller (3 px)
   *  and the ink dots larger (5 px), so the group reads at a glance on a phone. */
  group?: boolean;
  /** The point read out keeps its name beside its ring, whichever it is: the pair's labels never hide, and every other
   *  point has one that shows while the ring is on it (its data-scrub-i, so no script of its own). */
  pickLabels?: boolean;
  /** The one point the sentence accents (its id): its dot in signal, every other dot quiet, the pair told by its labels. */
  accent?: string;
}) {
  const tone = (p: ScatterPoint) => (accent !== undefined ? (p.id === accent ? 'm-signal' : 'm-context') : p.inPair ? 'm-ink' : 'm-context');
  const r = (p: ScatterPoint) => (group ? (p.inPair ? 5 : 3) : 4);
  const [x0, x1] = xDomain ?? extent(points.map((p) => p.x));
  const [y0, y1] = yDomain ?? extent(points.map((p) => p.y));
  const xp = (x1 - x0) * 0.06, yp = (y1 - y0) * 0.08;
  const x = linear([x0 - xp, x1 + xp]);
  // A share scale from zero keeps zero on the baseline (no padding under it), so a "0%" gridline label sits on it.
  const y = y0 === 0 ? yScale(0, y1 + yp, { top: 0.1, bottom: 0 }) : yScale(y0 - yp, y1 + yp, { top: 0.1, bottom: 0.06 });
  const pair = points.filter((p) => p.inPair);
  const chosen = selected !== undefined ? points.findIndex((p) => p.id === selected) : -1;
  const first = chosen >= 0 ? chosen : Math.max(0, points.findIndex((p) => p.inPair));
  // With a prompt no dot opens ringed, so no label keeps clear of a ring.
  const start = prompt ? -1 : first;
  const joined = pairLine && pair.length === 2;
  // The point the chart opens on carries the pick ring (12 px round it): its own label stands clear of the ring and
  // stays (the pair is labelled directly, so the open dot is named like the other); any other label hides while the
  // ring is on its dot (the readout names it then).
  const items: LabelItem[] = points.map((p, i) => ({ p, i })).filter(({ p }) => labelAll || p.inPair || p.named).map(({ p, i }) => ({ id: p.id, text: p.label, x: x(p.x), y: y(p.y), priority: p.inPair ? 3 : p.named ? 2 : 1, size: 13, prefer: 'right', gap: i === start || pickLabels ? RING + 6 : 8, tone: p.inPair ? 'ink' : 'quiet', ...(i === start || pickLabels ? {} : { at: i }) }));
  // …and every point without a label, for as long as it is the one read out: beside its dot, on the side with room.
  const picks = pickLabels ? points.map((p, i) => ({ p, i })).filter(({ p }) => !items.some((l) => l.id === p.id)) : [];
  // Labels keep clear of every dot, of the ring the chart opens on (12 px round its point) and of the pair's line.
  const avoid = points.map((p, i) => ({ x: x(p.x), y: y(p.y), r: i === start ? 13 : r(p) }));
  const along = joined ? Array.from({ length: 9 }, (_, k) => ({ x: x(pair[0].x) + ((k + 1) / 10) * (x(pair[1].x) - x(pair[0].x)), y: y(pair[0].y) + ((k + 1) / 10) * (y(pair[1].y) - y(pair[0].y)), r: 2 })) : [];
  // Labels keep clear of the gridlines' labels too (12 px text at the plot's left edge, its baseline 5 px over the line).
  // At the reference width a label that would meet one takes its next place (the other side of its point, or a nudge);
  // below it the grid label keeps its pixels at the edge while the labels move in with the plot, so a label that would
  // meet one there hides below that width (keepClearOf), and the readout names its point (195 px, round 5 lint: a
  // "2017" over the "0%"). Every box is the one a browser measures for the text (its line box, not only its glyphs), so
  // no two labels' boxes touch at any width: the estimate of a "%" runs short, so the grid label's box takes 8 px more,
  // and it spans its line box (baseline 5 px over the line, Inter's ascent and descent) with a pixel to spare.
  const grid = yTicks.map((t) => ({ y: y(t.value), w: textWidth(t.label, 12, 500) + 8 }));
  const gridAt = (g: (typeof grid)[number]) => ({ x0: 0, x1: g.w, y0: g.y * height - 18, y1: g.y * height - 1 });
  const gridBoxes = grid.map((g) => { const b = gridAt(g); return { x0: 0, x1: b.x1 / REF_WIDTH, y0: b.y0 / height, y1: b.y1 / height, pad: 0 }; });
  // A marked group's dots and their knockout draw over the quiet ones, so each keeps its paper ring whole in a cluster.
  const layers = group ? [points.filter((p) => !p.inPair), points.filter((p) => p.inPair)] : [points];
  const placed = placeLabels(items, { height, avoid: [...avoid, ...along], boxes: gridBoxes, em: LINE_BOX,
    places: cloudPlaces(points.map((p) => ({ x: x(p.x), y: y(p.y) })), height, [[320, height], [360, height], [480, height], [600, heightMd], [720, heightMd], [900, heightMd]]) });
  for (const g of grid) keepClearOf(placed, () => gridAt(g), height, LINE_BOX);
  const plot = (
    <Plot>
      <Gridlines lines={yTicks.map((t) => ({ y: y(t.value), label: t.label }))} max={gridMax} />
      {joined ? <line className="ref-line is-dashed" x1={pc(x(pair[0].x))} y1={pc(y(pair[0].y))} x2={pc(x(pair[1].x))} y2={pc(y(pair[1].y))} /> : null}
      {layers.map((layer) => [
        ...layer.map((p) => <circle key={`h${p.id}`} className="m-halo" cx={pc(x(p.x))} cy={pc(y(p.y))} r={r(p) + 2} />),
        ...layer.map((p) => <circle key={p.id} className={`${tone(p)} is-flat`} cx={pc(x(p.x))} cy={pc(y(p.y))} r={r(p)} />),
      ])}
      <Annotation labels={placed} />
      {picks.map(({ p, i }) => <text key={`k${p.id}`} className="viz-label is-sm is-knockout pick-label" data-scrub-i={i} x={pc(x(p.x))} y={pc(y(p.y))} dx={x(p.x) > 0.8 ? -RING - 6 : RING + 6} dy={4.5} textAnchor={x(p.x) > 0.8 ? 'end' : 'start'}>{p.label}</text>)}
      <Baseline />
    </Plot>
  );
  const axis = <Axis ticks={xTicks.map((t) => ({ x: x(t.value), label: t.label }))} title={axisTitle} />;
  const scrub = { x: points.map((p) => x(p.x)), y: points.map((p) => y(p.y)), keys: points.map((p) => p.key), values: points.map((p) => p.value), side };
  return (
    <ChartFrame className="scatter" label={label} height={height} heightMd={heightMd}
      scrub={<Scrubber mode="pick" points={scrub} initial={first} label={label} axis={axis} prompt={prompt} stepName="dot" title={yTitle ? <AxisTitle>{yTitle}</AxisTitle> : undefined}>{plot}</Scrubber>}
      keys={keys ?? (pair.length === 2 ? [{ label: 'Other editions', mark: 'dot', tone: 'quiet' }] : undefined)}
      values={values}
    />
  );
}
