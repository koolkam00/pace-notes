import ChartFrame, { ChartBody } from './ChartFrame';
import ChartActions from './ChartActions.client';
import { ByMark, MarkPick, MarkProvider } from './Marks.client';
import ByUnits from '@/components/ui/ByUnits.client';
import Values from '@/components/ui/Values';
import HowLink from '@/components/ui/HowLink';
import Arrow from '@/components/ui/Arrow';
import EndStrip from '@/components/EndStrip';
import { UnitLink as Link } from '@/components/UnitsProvider';
import { rich } from '@/components/story/StoryPage';
import { chartPageState } from '@/lib/charts/page';
import { chartWords } from '@/lib/charts/registry';
import type { ChartSpec } from '@/lib/charts/spec';
import { unbroken } from '@/lib/charts/typo';
import { accentOf } from '@/lib/charts/walk';
import { chartMarks, markImages, shareImages } from '@/lib/share-card';
import { tableOf, unitAware } from '@/lib/charts/table';
import { THEME_NAMES, type CatalogItem } from '@/lib/charts/types';
import { CATALOG, chartHref, readChart } from '@/lib/charts-server';

/** The brand line under every card image (scripts/build-chart-cards.cjs draws the card with it). */
export function CardFoot({ number }: { number: number }) {
  return <><b><span className="chart-mark" aria-hidden="true"><i /><i /><i /></span>Pace Notes</b><span>splithappens.run/charts/{number}</span></>;
}

/**
 * One chart's page, in the chart frame (the site-ten spec, sections 0.5 and 4): the kicker row with the way back to the
 * hub and the evidence badge, the takeaway sentence (the page's H1; it links the sustained-slowdown term once), the
 * readout where the chart has more marks than it prints, the plot under its axis title, then one row of actions (the
 * table twin with the one link to /methodology, the image to save, Share), and the way to the charts on either side.
 * From 900 px the words stand at the left and the plot takes the rest of the window (app/styles/pages/charts.css).
 * While the takeaway's guard does not hold, every slot falls back (AGENTS rule 13): the neutral title and sentence, the
 * chart and its table without the reading's marks, a readout with no comparison line, and no image to save, since the
 * share card is withdrawn. The state comes from chartPageState (lib/charts/page.ts), which scripts/verify-charts.cjs
 * checks slot by slot. Chart 1's sentence carries a picker of marks (lib/charts/marks.ts), each with its own card to save.
 */
export default function ChartPage({ item }: { item: CatalogItem }) {
  const file = readChart(item.slug);
  const state = chartPageState(item, file);
  const { words, plot, drawing } = state;
  const dual = unitAware(plot);
  const upper = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  const body = (units: 'mi' | 'km', from: { plot: ChartSpec; drawing: ChartSpec; guard: boolean; headline: string; lead?: string } = { plot, drawing, guard: words.guard, headline: words.headline, lead: words.lead }) => (
    <ChartBody spec={from.plot} drawing={from.drawing} label={from.headline.replace(/\*/g, '')} units={units} plain={!from.guard} words={words.page} reading={accentOf(from.lead ?? from.headline)} />
  );
  const table = (units: 'mi' | 'km', of: ChartSpec = plot) => {
    const t = tableOf(of, units, words.page);
    return <Values bare id="chart-numbers" caption={words.page.axis} columns={t.columns.map((c) => ({ ...c, label: upper(c.label) }))} rows={t.rows} />;
  };
  const states = chartMarks(item, file), marks = states.length ? states : null;
  const sentence = (m: { mark: string; headline: string }) => {
    const at = m.headline.indexOf(m.mark);
    return <>{m.headline.slice(0, at)}<MarkPick name="Finish time mark" />{rich(m.headline.slice(at + m.mark.length))}</>;
  };
  const share = (images: { save: string; name: string } | null) => ({ title: `${words.title} | Pace Notes`, image: images?.save ?? null, imageName: images?.name });
  const shares = [share(shareImages(`/charts/${item.number}`)), ...(marks ? markImages(item, marks).map(share) : [])];
  const prev = CATALOG.find((c) => c.number === item.number - 1);
  const next = CATALOG.find((c) => c.number === item.number + 1);
  const titleOf = (c: CatalogItem) => unbroken(chartWords(c, readChart(c.slug)).title);
  const frame = (
    <div className="cframe-wrap">
      <ChartFrame number={item.number} total={CATALOG.length} theme={THEME_NAMES[item.theme]} hub="/charts"
        takeaway={marks ? <ByMark nodes={marks.map(sentence)} /> : rich(words.lead, { term: true })}
        dek={!marks && words.dek ? rich(words.dek, { term: !/sustained slowdown/i.test(words.lead) }) : undefined}
        body={marks ? <ByMark nodes={marks.map((m) => body('mi', m))} /> : dual ? <ByUnits mi={body('mi')} km={body('km')} /> : body('mi')} />
      <ChartActions rows={tableOf(plot).rows.length}
        table={<>{marks ? <ByMark nodes={marks.map((m) => table('mi', m.plot))} /> : dual ? <ByUnits mi={table('mi')} km={table('km')} /> : table('mi')}<HowLink href="/methodology#top-charts" /></>}
        shares={shares} />
    </div>
  );
  return (
    <div className="chart-page" data-track-section="hero">
      {marks ? <MarkProvider marks={marks.map((m) => m.mark)}>{frame}</MarkProvider> : frame}
      <nav className="chart-pager" aria-label="More charts" data-track-section="related">
        {prev ? <Link href={chartHref(prev.number)} className="chart-pager-prev"><Arrow dir="left" /><span><span className="chart-pager-n">Chart {prev.number}</span>{titleOf(prev)}</span></Link>
          : <Link href="/charts" className="chart-pager-prev"><Arrow dir="left" /><span>All {CATALOG.length} charts</span></Link>}
        {next ? <Link href={chartHref(next.number)} className="chart-pager-next"><span><span className="chart-pager-n">Chart {next.number}</span>{titleOf(next)}</span><Arrow /></Link> : <Link href="/charts" className="chart-pager-next"><span>All {CATALOG.length} charts</span><Arrow /></Link>}
      </nav>
      <div className="chapter-end">{/* The first and last chart's pager holds that link already. */}<EndStrip back={prev && next ? { href: '/charts', label: `All ${CATALOG.length} charts` } : null} /></div>
    </div>
  );
}
