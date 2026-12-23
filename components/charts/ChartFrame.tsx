import type { ReactNode } from 'react';
import type { ChartSpec } from '@/lib/charts/spec';
import { walkOf } from '@/lib/charts/walk';
import type { PageWords } from '@/lib/charts/page-words';
import { unbroken } from '@/lib/charts/typo';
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
 * (components/charts/ChartPage.tsx). On the page's own ground, in both themes; the night card (components/share/ShareCard.tsx) is the image
 * the page saves and shares, not what it draws.
 *
 * The headline is the finding itself in the serif, one claim with one figure (at most 72 characters since December 23,
 * 2026, lib/charts/text/page-heads.ts; the whole takeaway ran to seven lines), its one accent an italic phrase in the
 * signal ink, and the page's only H1 (the site-ten spec, section 0.3: one H1 a page); `dek` says the rest in one line. Until December 19, 2026 the H1 was the
 * chart's title with the takeaway under it as a sans dek, which printed the reading's number a second time beside the
 * readout; the title still names the chart in the browser tab, the hub's rows, the pager and the share card.
 *
 * While the takeaway's guard does not hold, the caller passes the neutral sentence and spec (lib/charts/page.ts) and
 * `plain`: the headline then has no italic phrase, the readout no comparison line, and nothing is in the signal ink
 * (AGENTS rule 13). scripts/verify-charts.cjs draws this frame and checks each slot.
 */
export default function ChartFrame({ number, total, theme, takeaway, dek, body, hub }: {
  number: number;
  /** How many charts the catalog holds: read from it, never typed. */
  total: number;
  theme: string;
  /** The page's headline, rendered (its accent as <em>): one claim, one figure (lib/charts/text/page-heads.ts). */
  takeaway: ReactNode;
  /** The line under it: the second figure and the conditions. */
  dek?: ReactNode;
  /** The readout and the plot: a ChartBody, or both unit versions of one. */
  body: ReactNode;
  /** The hub's address: the chart's place in the kicker links back to it. */
  hub?: string;
}) {
  // The one place that says of every chart that it is about the marathon (December 22, 2026, round 3: chart 1, a page
  // people are sent straight to, never did). Under 600 px the theme leaves the row, so it keeps to one line beside the badge.
  const place = <>Marathon chart {number} of {total}</>;
  // "Courses and weather" is "Courses" where the row is narrow (a phone, and the words' own column from 1180 px).
  const [first, rest] = theme.split(/(?= and )/);
  const topic = rest ? <>{first}<span className="frame-rest">{rest}</span></> : theme;
  return (
    <figure className="viz viz-frame cframe" data-chart={number}>
      <FrameHead kicker={<>{hub ? <Link href={hub}>{place}</Link> : place}<span className="frame-topic"> · {topic}</span></>} />
      <h1 className="cframe-title">{takeaway}</h1>
      {dek ? <p className="cframe-dek">{dek}</p> : null}
      {body}
    </figure>
  );
}

/**
 * The readout and the plot in one unit system. The drawing is laid out twice, once for each column the page has
 * (lib/charts/page.ts PAGE_CANVAS), and CSS shows the one that fits, so the chart's type keeps its size instead of
 * scaling with the column. A chart with no readout (lib/charts/walk.ts) is its plot alone. Every plot stands under its
 * one axis title, left-aligned (lib/charts/page-words.ts).
 */
export function ChartBody({ spec, drawing = spec, label, units = 'mi', plain = false, words, reading }: {
  /** The spec of the readout and the table twin. */
  spec: ChartSpec;
  /** The spec of the drawing, when the page labels its marks in its own words (lib/charts/page.ts). */
  drawing?: ChartSpec;
  /** The takeaway as plain text: the chart's accessible name. */
  label: string;
  units?: UnitSystem;
  /** The fallback state: no comparison line. */
  plain?: boolean;
  /** The chart's page words: its axis title and its readout's phrases. */
  words: PageWords;
  /** The headline's accent (lib/charts/walk.ts accentOf): the one number the signal ink may carry in the readout. */
  reading?: string;
}) {
  const walk = walkOf(spec, units, words, { plain, reading });
  const title = <AxisTitle>{unbroken(words.axis)}</AxisTitle>;
  const layers = PAGE_CANVAS.map((c) => ({ name: c.name, node: <ChartSvg spec={drawing} label={label} units={units} bare hidden={!!walk} w={c.w} page /> }));
  if (!walk) {
    return (
      <div className="cframe-fig is-still">
        {title}
        {words.ends ? <p className="cframe-end">{words.ends[0]}</p> : null}
        <div className="cframe-plot">{layers.map((l) => <div key={l.name} className={`cframe-layer is-${l.name}`}>{l.node}</div>)}</div>
        {words.ends ? <p className="cframe-end">{words.ends[1]}</p> : null}
      </div>
    );
  }
  const rings = PAGE_CANVAS.map((c) => chartRings(drawing, units, true, c.w, true));
  if (rings.some((r) => !r || r.length !== walk.marks.length)) throw new Error('A readout needs a ring for each of its marks.');
  return <ChartWalk walk={walk} layers={layers.map((l, i) => ({ ...l, rings: rings[i]! }))} label={label} axis={title} />;
}
