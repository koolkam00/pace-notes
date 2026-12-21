import { UnitLink as Link } from '@/components/UnitsProvider';
import { joinRanges } from '@/components/ui/keepTogether';
import Doors from '@/components/ui/Doors';
import { IndexRowBody, indexRowClass } from '@/components/ui/IndexRow';
import { CHAPTERS } from '@/lib/chapters';
import { THEME_NAMES, type ChartTheme } from '@/lib/charts/types';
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
 * The hub (the site-ten spec, section 5): every chart in series order as an index row. Its number, its title, which is
 * its finding, and a glyph of the chart's own marks (lib/index/rows.ts). The takeaway sentence is the first thing on the
 * chart's own page and is not repeated here (December 19, 2026: a hundred sentences of up to six lines made the list
 * twenty phone screens long). A chart whose guard fails shows its neutral title and a drawing with no reading marked.
 *
 * The topics (lib/charts/types.ts THEME_NAMES) filter the list without a script: one radio a topic, and the style sheet
 * hides the rows of every other (app/styles/components/index-row.css). The series order and the numbers stay.
 */
export default function ChartsHub() {
  const rows = chartRows();
  const n = inWords(rows.length);
  const themes = (Object.keys(THEME_NAMES) as ChartTheme[]).map((theme) => ({ theme, name: THEME_NAMES[theme], n: rows.filter((r) => r.theme === theme).length })).filter((t) => t.n);
  return (
    <div className="index-page charts-hub">
      <JsonLd data={breadcrumbs([['Pace Notes', '/'], [`Top ${rows.length} charts`]])} />
      <header className="index-hero" data-track-section="hero">
        <h1 className="t-title">Top {rows.length} charts</h1>
        <p className="index-dek">{everyFinding(rows) ? `${n} findings, one picture each.` : `${n} pictures of how marathons are run.`}</p>
      </header>
      <fieldset className="chart-filter">
        <legend className="sr-only">Show the charts of one topic</legend>
        <div className="chart-filter-row">
          <label className="chart-filter-chip"><input type="radio" name="chart-topic" value="all" defaultChecked /><span>All</span><i>{rows.length}</i></label>
          {themes.map((t) => (
            <label key={t.theme} className="chart-filter-chip"><input type="radio" name="chart-topic" value={t.theme} /><span>{t.name}</span><i>{t.n}</i></label>
          ))}
        </div>
      </fieldset>
      <ol className="irows is-flow" aria-label="Every chart">
        {rows.map((r) => (
          <li key={r.number} data-theme={r.theme}>
            <Link href={r.href} className={indexRowClass({ lead: 'no', bare: true })} data-index-row={r.number}>
              <IndexRowBody lead={r.number} title={joinRanges(r.title)} glyph={r.glyph} />
            </Link>
          </li>
        ))}
      </ol>
      <Doors doors={[{ href: '/research', label: `All ${countWord(CHAPTERS.length)} chapters` }, { href: '/tools/plan', label: 'Plan a race' }]} />
    </div>
  );
}
