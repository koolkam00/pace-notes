import { UnitLink as Link } from '@/components/UnitsProvider';
import { joinRanges } from '@/components/ui/keepTogether';
import IndexLineText from '@/components/ui/IndexLine';
import { IndexRowBody, indexRowClass } from '@/components/ui/IndexRow';
import { chartRows } from '@/lib/index/rows';
import { countWord } from '@/lib/nuggets/format';
import { JsonLd, breadcrumbs, pageMetadata } from '@/lib/seo';

/** "One finding each" is said only while every chart's guard holds; a chart in the fallback state shows no finding. */
const everyFinding = (rows: ReturnType<typeof chartRows>) => rows.every((r) => r.guard);
/** The count in words, with a capital: "One hundred" for 100, the figure for any other count above twelve. */
const inWords = (n: number) => { const w = n === 100 ? 'one hundred' : countWord(n); return w.charAt(0).toUpperCase() + w.slice(1); };

export function generateMetadata() {
  const rows = chartRows();
  return pageMetadata({
    title: `Top ${rows.length} Marathon Charts | Pace Notes`,
    description: `${inWords(rows.length)} charts from recorded marathon finishes${everyFinding(rows) ? ', one finding each' : ''}: finish times, pacing, racing, courses and weather, who runs and how it has changed.`,
    path: '/charts',
  });
}

/**
 * The hub (the site-ten spec, section 5): every chart in series order as an index row. Its number, its title, its
 * takeaway with the one accented phrase as the figure, and a glyph of the chart's own marks (lib/index/rows.ts). A chart
 * whose guard fails shows its neutral title, its fallback sentence and a drawing with no reading marked.
 */
export default function ChartsHub() {
  const rows = chartRows();
  const n = inWords(rows.length);
  return (
    <div className="index-page charts-hub">
      <JsonLd data={breadcrumbs([['Pace Notes', '/'], [`Top ${rows.length} charts`]])} />
      <header className="index-hero" data-track-section="hero">
        <h1 className="t-title">Top {rows.length} charts</h1>
        <p className="index-dek">{everyFinding(rows) ? `${n} findings, one picture each.` : `${n} charts, one picture each.`}</p>
      </header>
      <ol className="irows is-grid is-sentences" aria-label="Every chart">
        {rows.map((r) => (
          <li key={r.number}>
            <Link href={r.href} className={indexRowClass({ lead: 'no', long: true })} data-index-row={r.number}>
              <IndexRowBody lead={r.number} title={joinRanges(r.title)} line={<IndexLineText line={{ mi: r.line }} />} glyph={r.glyph} />
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
