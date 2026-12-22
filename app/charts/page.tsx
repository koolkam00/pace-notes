import { UnitLink as Link } from '@/components/UnitsProvider';
import { joinRanges } from '@/components/ui/keepTogether';
import TopicInUrl from '@/components/charts/TopicInUrl.client';
import Doors from '@/components/ui/Doors';
import IndexLineText from '@/components/ui/IndexLine';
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
 * The hub (the site-ten spec, section 5): the charts under the six topics they belong to (lib/charts/types.ts
 * THEME_NAMES), each topic a heading and a list of its own, in series order (December 22, 2026: they were one undivided
 * list of a hundred). A row: its number, its title, one line with its figure (lib/index/chart-lines.ts) and a glyph of
 * the chart's own marks. A chart whose guard fails shows its neutral title, its fallback sentence and a drawing with no
 * reading marked.
 *
 * The chips show one topic at a time without a script: one radio a topic, and the style sheet hides the sections of
 * every other (app/styles/components/index-row.css). With one, the address keeps the topic (TopicInUrl).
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
      <TopicInUrl name="chart-topic" topics={themes.map((t) => t.theme)} />
      <div className="chart-topics">
        {themes.map((t) => (
          <section key={t.theme} className="index-group" data-theme={t.theme} aria-labelledby={`charts-${t.theme}`}>
            <h2 id={`charts-${t.theme}`} className="index-group-title">{t.name}</h2>
            <ol className="irows is-grid">
              {rows.filter((r) => r.theme === t.theme).map((r) => (
                <li key={r.number}>
                  <Link href={r.href} className={indexRowClass({ lead: 'no', under: true })} data-index-row={r.number}>
                    <IndexRowBody lead={r.number} title={joinRanges(r.title).replace(/-(?=\d)/g, '-\u2060')} heading="h3" line={<IndexLineText line={{ mi: r.line }} />} glyph={r.glyph} />
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
      <Doors doors={[{ href: '/research', label: `All ${countWord(CHAPTERS.length)} chapters` }, { href: '/tools/plan', label: 'Plan a race' }]} />
    </div>
  );
}
