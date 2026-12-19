import type { ReactNode } from 'react';
import type { ChartSpec } from '@/lib/charts/spec';
import { walkOf } from '@/lib/charts/walk';
import type { UnitSystem } from '@/lib/units';
import FrameHead, { AxisTitle } from '@/components/viz/FrameHead';
import { UnitLink as Link } from '@/components/UnitsProvider';
import { PAGE_CANVAS } from '@/lib/charts/page';
import ChartSvg, { chartRings } from './ChartSvg';
import ChartWalk from './ChartWalk.client';

/**
 * A Top 100 chart in the chart frame (the site-ten spec, sections 0.5 and 4), top to bottom: the kicker row (its
 * place and theme, the evidence badge), the sentence headline, then the body: the readout with its comparison line and
 * steppers, the value axis's title in words, and the plot, which is a slider. The page adds the actions under it
 * (components/charts/ChartPage.tsx). On the page's own ground, in both themes; the night card (ChartCard) is the image
 * the page saves and shares, not what it draws.
 *
 * The headline is the finding itself: the takeaway sentence in the serif, its one accent an italic phrase in the signal
 * ink, and the page's only H1 (the site-ten spec, section 0.3: one H1 a page). Until December 19, 2026 the H1 was the
 * chart's title with the takeaway under it as a sans dek, which printed the reading's number a second time beside the
 * readout; the title still names the chart in the browser tab, the hub's rows, the pager and the share card.
 *
 * While the takeaway's guard does not hold, the caller passes the neutral sentence and spec (lib/charts/page.ts) and
 * `plain`: the headline then has no italic phrase, the readout no comparison line, and nothing is in the signal ink
 * (AGENTS rule 13). scripts/verify-charts.cjs draws this frame and checks each slot.
 */
export default function ChartFrame({ number, total, theme, takeaway, long = false, body, hub }: {
  number: number;
  /** How many charts the catalog holds: read from it, never typed. */
  total: number;
  theme: string;
  /** The takeaway, rendered (its accent as <em>): the headline. */
  takeaway: ReactNode;
  /** A sentence of more than 90 characters is set a size down, so it keeps to four lines on a phone. */
  long?: boolean;
  /** The readout and the plot: a ChartBody, or both unit versions of one. */
  body: ReactNode;
  /** The hub's address: the chart's place in the kicker links back to it. */
  hub?: string;
}) {
  const place = <>Chart {number} of {total}</>;
  return (
    <figure className="viz viz-frame cframe" data-chart={number}>
      <FrameHead kicker={<>{hub ? <Link href={hub}>{place}</Link> : place} · {theme}</>} />
      <h1 className={`cframe-title${long ? ' is-long' : ''}`}>{takeaway}</h1>
      {body}
    </figure>
  );
}

/** Whether a takeaway is set a size down (ChartFrame `long`). */
export const longTakeaway = (plain: string) => plain.length > 90;

/**
 * The readout and the plot in one unit system. The drawing is laid out twice, once for each column the page has
 * (lib/charts/page.ts PAGE_CANVAS), and CSS shows the one that fits, so the chart's type keeps its size instead of
 * scaling with the column. A form with no marks to step through draws its plot alone, under its axis title.
 */
export function ChartBody({ spec, drawing = spec, label, units = 'mi', plain = false, axis, unit, noun }: {
  /** The spec of the readout and the table twin. */
  spec: ChartSpec;
  /** The spec of the drawing, when the page labels its marks in its own words (lib/charts/page.ts). */
  drawing?: ChartSpec;
  /** The takeaway as plain text: the chart's accessible name. */
  label: string;
  units?: UnitSystem;
  /** The fallback state: no comparison line. */
  plain?: boolean;
  /** The value axis's title and the readout's unit from the chart's words, where the spec gives none. */
  axis?: string;
  unit?: string;
  /** The noun after a mark's name in the readout ("5th percentile"), from the chart's words. */
  noun?: string;
}) {
  const read = walkOf(spec, units, plain);
  const title = read?.axis ?? axis;
  const walk = read ? { ...read, axis: title, marks: unit || noun ? read.marks.map((m) => ({ ...m, unit: m.unit ?? unit, ...(noun ? { label: `${m.label} ${noun}` } : {}) })) : read.marks } : null;
  const layers = PAGE_CANVAS.map((c) => ({
    name: c.name,
    rings: walk ? chartRings(drawing, units, !!title, c.w, true) : null,
    node: <ChartSvg spec={drawing} label={label} units={units} bare={!!title} hidden={!!walk} w={c.w} page />,
  }));
  if (!walk || layers.some((l) => !l.rings || l.rings.length !== walk.marks.length)) {
    return (
      <>
        {title ? <div className="cframe-axis-still"><AxisTitle>{title}</AxisTitle></div> : null}
        <div className={`cframe-plot is-still${title ? ' has-axis' : ''}`}>{layers.map((l) => <div key={l.name} className={`cframe-layer is-${l.name}`}><ChartSvg spec={drawing} label={label} units={units} bare={!!title} w={PAGE_CANVAS.find((c) => c.name === l.name)!.w} page /></div>)}</div>
      </>
    );
  }
  return <ChartWalk walk={walk} layers={layers.map((l) => ({ name: l.name, rings: l.rings!, node: l.node }))} label={label} axis={title ? <AxisTitle>{title}</AxisTitle> : undefined} />;
}
