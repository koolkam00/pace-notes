import type { ReactNode } from 'react';
import type { ChartSpec } from '@/lib/charts/spec';
import { walkOf } from '@/lib/charts/walk';
import type { UnitSystem } from '@/lib/units';
import FrameHead, { AxisTitle } from '@/components/viz/FrameHead';
import { UnitLink as Link } from '@/components/UnitsProvider';
import ChartSvg, { chartRings } from './ChartSvg';
import ChartWalk from './ChartWalk.client';

/**
 * A Top 100 chart in the chart frame (the site-ten spec, sections 0.5 and 4), top to bottom: the kicker row (its
 * place and theme, the evidence badge), the title (the page's H1) and the takeaway with its one accent, then the body:
 * the readout with its comparison line and steppers, the value axis's title in words, and the plot, which is a slider.
 * The page adds the actions under it (components/charts/ChartPage.tsx). On the page's own ground, in both themes; the
 * night card (ChartCard) is now the image the page saves and shares, not what it draws.
 *
 * While the takeaway's guard does not hold, the caller passes the neutral words and spec (lib/charts/page.ts) and
 * `plain`: the readout then carries no comparison line and nothing is in the signal ink (AGENTS rule 13).
 * scripts/verify-charts.cjs draws this frame and checks each slot.
 */
export default function ChartFrame({ number, total, theme, title, takeaway, body, hub }: {
  number: number;
  /** How many charts the catalog holds: read from it, never typed. */
  total: number;
  theme: string;
  title: string;
  /** The takeaway, rendered (its accent as <em>). */
  takeaway: ReactNode;
  /** The readout and the plot: a ChartBody, or both unit versions of one. */
  body: ReactNode;
  /** The hub's address: the chart's place in the kicker links back to it. */
  hub?: string;
}) {
  const place = <>Chart {number} of {total}</>;
  return (
    <figure className="viz viz-frame cframe" data-chart={number}>
      <FrameHead kicker={<>{hub ? <Link href={hub}>{place}</Link> : place} · {theme}</>} />
      <h1 className="cframe-title">{title}</h1>
      <p className="cframe-take">{takeaway}</p>
      {body}
    </figure>
  );
}

/** The readout and the plot in one unit system. A form with no marks to step through draws its plot alone. */
export function ChartBody({ spec, label, units = 'mi', plain = false }: {
  spec: ChartSpec;
  /** The takeaway as plain text: the chart's accessible name. */
  label: string;
  units?: UnitSystem;
  /** The fallback state: no comparison line. */
  plain?: boolean;
}) {
  const walk = walkOf(spec, units, plain);
  const rings = walk ? chartRings(spec, units, !!walk.axis) : null;
  if (!walk || !rings || rings.length !== walk.marks.length) return <div className="cframe-plot is-still"><ChartSvg spec={spec} label={label} units={units} /></div>;
  return (
    <ChartWalk walk={walk} rings={rings} label={label} axis={walk.axis ? <AxisTitle>{walk.axis}</AxisTitle> : undefined}>
      <ChartSvg spec={spec} label={label} units={units} bare={!!walk.axis} hidden />
    </ChartWalk>
  );
}
