import EndStrip from '@/components/EndStrip';
import RunnerSearch from '@/components/RunnerSearch';
import type { RaceDoor } from '@/components/runner/SearchResults';
import ExampleRace from '@/components/runner/ExampleRace';
import Arrow from '@/components/ui/Arrow';
import { UnitLink as Link } from '@/components/UnitsProvider';
import { copyEditions } from '@/lib/duplicate-editions';
import { pageMetadata } from '@/lib/seo';
import { reportData } from '@/lib/split-check-server';
import { coursePages } from '@/lib/course-page';
import { racePages, placeOf } from '@/lib/races-server';
import { raceDisplayName } from '@/lib/races-types';
import { raceSearchWords } from '@/lib/race-names';
import { profileUnderWater } from '@/lib/nuggets/courses';
import { LINKED_BY_NAME, LINKED_REVIEW_HREF, LINKED_YEAR_WORDS, getLinkedEditions, linkedEditionReading } from '@/lib/linked-server';
import { LINKED_VERDICT_CODES, type LinkedYears } from '@/lib/report-year';

/**
 * The linked-records family's year verdicts, for one line in a runner record's race report: every edition the family
 * reads, through its own guard (lib/linked-server.ts linkedEditionReading); an edition with no verdict is left out, so
 * the report says nothing about its year. The words come from the helper, once per verdict.
 */
function linkedYears(): LinkedYears {
  const rows: [string, number, 0 | 1 | 2, 0 | 1][] = [], hrefs: Record<string, string> = {};
  for (const [label, years] of Object.entries(getLinkedEditions().data.races)) for (const year of Object.keys(years)) {
    const reading = linkedEditionReading(label, year);
    if (!reading) continue;
    rows.push([label, Number(year), LINKED_VERDICT_CODES.indexOf(reading.verdict) as 0 | 1 | 2, reading.reviewed ? 1 : 0]);
    hrefs[label] = reading.href;
  }
  return { words: LINKED_YEAR_WORDS, byName: LINKED_BY_NAME, reviewHref: LINKED_REVIEW_HREF, hrefs, rows };
}

/** Every marathon with a page, for a search that names a race: its name, its page and the other names it answers to. */
const races = (): RaceDoor[] => racePages().map(page => [raceDisplayName(page), page.slug, [page.label, ...(placeOf(page) ?? '').split(',')[0].split('/'), ...page.aliases, ...raceSearchWords(page.label).split(' ')].filter(Boolean)]);

// A name lookup, not a page for search results: noindex (lib/seo-routes NOINDEX), and searches never enter the address.
export const metadata = pageMetadata({
  title: 'Find a runner | Pace Notes',
  description: 'Find your race in every named result, paste your splits or compare your finish time, then explore pacing, peers, weather and a race report.',
  path: '/runners',
  noindex: true,
});

/**
 * /runners (the redesign spec, section 7.12; the site-ten spec, section 0.3): reached from the navigation, so it opens on
 * the task under the menu's own words ("Find a runner": one of the five places, so no chapter line over it). One input,
 * the name (December 22, 2026: a finish-time field with a button of its own and a chapter rail had stood beside it); the
 * ways in without a name are two ruled links. What a reading looks like is drawn once, from the split check's made-up
 * race, until a search is made. No rail either: from 900 px the search stands at the left and what it finds at the right,
 * in the site's full column, as on the tools. Ends on "Was this useful?" alone (December 22, 2026): a visitor who came for
 * one race has its report and its compare door, so no chapter card and, the menu naming this page, no way back.
 */
export default function RunnersPage() {
  // The cities whose route profile reads the water under a bridge (New York, Dubai): as on their course pages, the
  // runner view shows no climb for them.
  const wet = [...coursePages().values()].filter(profileUnderWater).map(page => page.city);
  // Read at build time from the verified story manifest, so the page carries the copy editions and their counts, and the
  // race report's hashes, opening groups and pacing-type cohort.
  return <div className="runner-page">
      <RunnerSearch copyEditions={copyEditions()} report={reportData()} wet={wet} years={linkedYears()} races={races()}
        head={<header className="runner-head"><h1 className="t-title">Find a runner</h1>
          <p className="runner-dek">Look up any marathon or half finish by name and, where splits were recorded, see how the race was paced.</p></header>}
        example={<ExampleRace />}
        starts={<nav className="runner-starts" aria-label="Start without a name"><ul className="runner-rows">
          <li><Link className="runner-start" href="/tools/split-check"><b>Split check</b><span>Enter your 5K splits and see where the race slowed.</span><Arrow /></Link></li>
          <li><Link className="runner-start" href="/tools/compare"><b>Compare your finish</b><span>Only know the time? See where it sits.</span><Arrow /></Link></li>
        </ul></nav>} />
    <div className="chapter-end"><EndStrip /></div>
  </div>;
}
