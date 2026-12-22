import ChartFrame, { ChartBody, longTakeaway } from './ChartFrame';
import FrameActions from '@/components/viz/FrameActions.client';
import ByUnits from '@/components/ui/ByUnits.client';
import Values, { HowLink } from '@/components/ui/Values';
import Arrow from '@/components/ui/Arrow';
import EndStrip from '@/components/EndStrip';
import SharePanel from '@/components/share/SharePanel';
import { UnitLink as Link } from '@/components/UnitsProvider';
import { rich } from '@/components/story/StoryPage';
import { chartPageState } from '@/lib/charts/page';
import { chartWords } from '@/lib/charts/registry';
import { tableOf, unitAware } from '@/lib/charts/table';
import { THEME_NAMES, type CatalogItem } from '@/lib/charts/types';
import { CATALOG, chartHref, readChart } from '@/lib/charts-server';

/** The brand line under every card image (scripts/build-chart-cards.cjs draws the card with it). */
export function CardFoot({ number }: { number: number }) {
  return <><b><span className="chart-mark" aria-hidden="true"><i /><i /><i /></span>Pace Notes</b><span>splithappens.run/charts/{number}</span></>;
}

/**
 * One chart's page, in the chart frame (the site-ten spec, sections 0.5 and 4; before December 18, 2026 the page drew
 * the night card): the kicker row with the way back to the hub and the evidence badge, the title (the page's H1), the
 * takeaway (it links the sustained-slowdown term once), the readout with its steppers, the plot, then the actions:
 * the chart's table twin with the one link to /methodology, the image to save and Share; and the way to the charts on
 * either side. While the takeaway's guard does not hold, every slot falls back (AGENTS rule 13): the neutral title and
 * sentence, the chart and its table without the reading's marks, a readout with no comparison line, and no image to
 * save, since the share card is withdrawn. The state comes from chartPageState (lib/charts/page.ts), which
 * scripts/verify-charts.cjs checks slot by slot.
 */
export default function ChartPage({ item }: { item: CatalogItem }) {
  const file = readChart(item.slug);
  const { words, plot, drawing } = chartPageState(item, file);
  const dual = unitAware(plot);
  const body = (units: 'mi' | 'km') => <ChartBody spec={plot} drawing={drawing} label={words.plain} units={units} plain={!words.guard} axis={words.axis} unit={words.unit} noun={words.noun} />;
  const table = (units: 'mi' | 'km') => {
    const t = tableOf(plot, units);
    return <Values bare id="chart-numbers" caption={words.title} columns={t.columns.map((c) => ({ ...c, label: c.label.charAt(0).toUpperCase() + c.label.slice(1) }))} rows={t.rows} />;
  };
  const prev = CATALOG.find((c) => c.number === item.number - 1);
  const next = CATALOG.find((c) => c.number === item.number + 1);
  const titleOf = (c: CatalogItem) => chartWords(c, readChart(c.slug)).title;
  return (
    <div className="chart-page" data-track-section="hero">
      <div className="cframe-wrap">
        <ChartFrame number={item.number} total={CATALOG.length} theme={THEME_NAMES[item.theme]}
          takeaway={rich(words.headline, { term: true })} long={longTakeaway(words.plain)} hub="/charts"
          body={dual ? <ByUnits mi={body('mi')} km={body('km')} /> : body('mi')} />
        <FrameActions rows={tableOf(plot).rows.length}
          table={<>{dual ? <ByUnits mi={table('mi')} km={table('km')} /> : table('mi')}<HowLink href="/methodology#top-charts" /></>} />
        {/* The picture a link to this page shows, with the share row (the site-ten spec, section 6); a chart in the
            fallback state has no card, and the row offers Share and Copy link alone. */}
        <SharePanel path={`/charts/${item.number}`} title={`${words.title} | Pace Notes`} label="Share this chart" />
      </div>
      <nav className="chart-pager" aria-label="More charts" data-track-section="related">
        {prev ? <Link href={chartHref(prev.number)} className="chart-pager-prev"><Arrow dir="left" /><span><span className="chart-pager-n">Chart {prev.number}</span>{titleOf(prev)}</span></Link>
          : <Link href="/charts" className="chart-pager-prev"><Arrow dir="left" /><span>All {CATALOG.length} charts</span></Link>}
        {next ? <Link href={chartHref(next.number)} className="chart-pager-next"><span><span className="chart-pager-n">Chart {next.number}</span>{titleOf(next)}</span><Arrow /></Link> : <Link href="/charts" className="chart-pager-next"><span>All {CATALOG.length} charts</span><Arrow /></Link>}
      </nav>
      <div className="chapter-end">{/* The first and last chart's pager holds that link already. */}<EndStrip back={prev && next ? { href: '/charts', label: `All ${CATALOG.length} charts` } : null} /></div>
    </div>
  );
}
