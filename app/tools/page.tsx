import { UnitLink as Link } from '@/components/UnitsProvider';
import MyRace from '@/components/tools/MyRace';
import Doors from '@/components/ui/Doors';
import IndexLineText from '@/components/ui/IndexLine';
import { IndexRowBody, indexRowClass } from '@/components/ui/IndexRow';
import { toolRows } from '@/lib/index/rows';
import { pageMetadata } from '@/lib/seo';
import type { ToolGroup } from '@/lib/tools/registry';

export const metadata = pageMetadata({
  title: 'Free Marathon Calculators and Pacing Tools | Pace Notes',
  description: 'Free marathon tools: plan a race, compare your finish, pace calculator, predictor, pace band, course chooser, weather match, projector, split check and qualifying times.',
  path: '/tools',
});

const GROUPS: { group: ToolGroup; title: string }[] = [
  { group: 'race', title: 'For your race' },
  { group: 'reference', title: 'Reference' },
];

/**
 * /tools (the site-ten spec, section 5): every tool as an index row, in two groups. Each row is the tool's plain name,
 * one line that says what it does with a figure read from its data (lib/index/rows.ts; scripts/verify-index.cjs
 * recounts it) and a glyph drawn from the same data. No badge on a row: each tool's own panels carry theirs. A data
 * tool shows only when its file is in the verified manifest. The goal pages are one row among the lookups, which opens
 * the example goal's page (December 19, 2026: they were a strip of five pills under the list, a shape of its own). The
 * rows read down each column, in the order of a race.
 */
export default function ToolsPage() {
  const rows = toolRows();
  return (
    <div className="tool-page tools-index index-page">
      <header className="index-hero">
        <h1 className="t-title">Tools</h1>
        <p className="index-dek">For one race: pick it, plan it, pace it, follow it, then read it back.</p>
        {/* A race planned before on this device, offered back (lib/tools/my-race.ts): nothing here without one. */}
        <MyRace />
      </header>
      {GROUPS.map(({ group, title }) => (
        <section key={group} className="index-group" aria-labelledby={`tools-${group}`}>
          <h2 id={`tools-${group}`} className="index-group-title">{title}</h2>
          <ul className="irows is-flow">
            {rows.filter((r) => r.group === group).map((r) => (
              <li key={r.key}>
                <Link href={r.href} className={indexRowClass()} data-index-row={r.key}>
                  <IndexRowBody title={r.title} heading="h3" line={<IndexLineText line={r.line} />} glyph={r.glyph} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <Doors doors={[{ href: '/runners', label: 'Find a runner' }, { href: '/courses', label: 'Courses' }, { href: '/research', label: 'Research' }]} />
    </div>
  );
}
