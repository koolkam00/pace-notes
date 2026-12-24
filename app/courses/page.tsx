import { Fragment } from 'react';
import { Elevation, Temperature, TemperatureRange } from '@/components/story/Units';
import { UnitLink as Link } from '@/components/UnitsProvider';
import { ColumnHeads, columnRows } from '@/components/course/CourseColumns';
import CourseRowsProvider, { RowsOf } from '@/components/course/CourseRows.client';
import CourseSort, { type SortKey } from '@/components/course/CourseSort.client';
import { Fact } from '@/components/course/Fact';
import { SlowdownTerm } from '@/components/tools/EvidenceTag';
import RouteFace from '@/components/course/RouteFace';
import Doors from '@/components/ui/Doors';
import OpenWide from '@/components/ui/OpenWide.client';
import { courseLists, coursePages, finishMinute, raceName, routeClimb } from '@/lib/course-page';
import RaceFinder from '@/components/races/RaceFinder.client';
import { TierTerm } from '@/components/ui/TierTag';
import { directorySha, placeOf, racePages, racePlaces, raceFile, resultsPages } from '@/lib/races-server';
import type { RaceSeriesNames } from '@/components/races/RaceFinder.client';
import { raceDisplayName } from '@/lib/races-types';
import type { Courses } from '@/lib/insights';
import { readInsight } from '@/lib/insights-server';
import { getNugget } from '@/lib/nuggets';
import { count } from '@/lib/nuggets/format';
import { FINISHES_ALL_SPLITS, MIN_EDITIONS, profileUnderWater } from '@/lib/nuggets/courses';
import { JsonLd, absoluteUrl, pageCrumbs, pageMetadata } from '@/lib/seo';
import '@/app/styles/pages/courses.css';
import { byRace } from '@/lib/race-names';

export function generateMetadata() {
  const pages = [...coursePages().values()];
  // The courses whose row prints a climb (climbOf below): a supplied route whose profile does not read the water under a
  // bridge. Until November 9, 2026 this counted every route file, two more than the rows that print a climb.
  const drawn = pages.filter((p) => p.geometry && !profileUnderWater(p)).length;
  // Since November 19, 2026 the counts are the page's own nuggets: every marathon the list holds (courses.index) and the
  // races with a page (courses.pages), so no copy of the title or the description counts anything the page does not list.
  const total = Number(getNugget('courses.index').values.races);
  const withPage = Number(getNugget('courses.pages').values.pages);
  const title = `Marathon Courses: ${count(withPage)} Race Pages, Elevation for ${count(drawn)}`;
  const long = `${count(total)} marathons, year by year, and ${count(withPage)} race pages: finish times, and sustained slowdown, climb and race-morning weather where recorded; elevation for ${count(drawn)}.`;
  const description = long.length <= 155 ? long : `${count(total)} marathons, year by year, and ${count(withPage)} race pages, with route and elevation for ${count(drawn)}.`;
  return pageMetadata({ title, description, path: '/courses' });
}

/**
 * /courses (an index page of the site-ten spec, section 5; rewritten for a first-time reader on December 22, 2026): the
 * H1, a dek that says what a course page shows, the search of every marathon, then the races with a full course page,
 * the races with results by year, and every marathon, then the doors. While the search box holds text only its results
 * show (components/races/RaceFinder.client.tsx).
 *
 * The first list is the courses with pacing figures, one row each, which the chips sort, A–Z first, reading down each
 * column. A row: its route as its face in a fine ink-2 line ("No map" where no route was supplied), its name, how
 * many years its figures rest on with its climb, and the figure the order is by, at the right, under a label at the head
 * of its column: the median finish under A–Z (December 22, 2026: the share of sustained slowdowns needed a key before a
 * first-time reader could use the list; it is the figure under its own order only). A route whose profile reads the water
 * under a bridge prints no climb (as on its page). Under the share's order a course with fewer than three editions has its
 * share drawn quieter and follows under its own hairline; under any other it stands in its sorted place. The ItemList
 * stays alphabetical. A search shows the same rows (components/course/CourseRows.client.tsx).
 *
 * The second list is the results pages, each with its median finish where race.reading's guard holds. The courses whose
 * page only lists its editions (no counted edition; lib/course-page.ts `courseLists`) have no figure to print, so they are
 * linked under "Every marathon". How a year's results were checked is on the race's own page, not in its row.
 */
/** The races that hold two series under one label (Warsaw), named in the list as their page names them (review m5). */
function seriesNames(): RaceSeriesNames {
  const out: RaceSeriesNames = {};
  for (const p of racePages()) {
    const series = raceFile(p.slug).series ?? [];
    if (series.length > 1) out[p.label] = series.map((s) => ({ name: s.name, years: s.first_year === s.last_year ? String(s.first_year) : `${s.first_year}–${s.last_year}` }));
  }
  return out;
}

export default function CoursesPage() {
  const pages = [...coursePages().values()];
  const lists = [...courseLists().values()];
  // Every course page in one alphabetical list: its slug, its city and the race's name.
  const alpha = [...pages.map((p) => ({ slug: p.slug, city: p.city, race: raceName(p.city, p.geometry, p.summary) })), ...lists.map((l) => ({ slug: l.slug, city: l.city, race: l.race }))]
    .sort((a, b) => byRace(a.city, b.city));
  const courses = readInsight<Courses>('courses.json');
  const temps = new Map<string, number[]>();
  for (const w of courses.weather.editions) temps.set(w.city, [...(temps.get(w.city) ?? []), w.temp]);
  /** The middle of a course's race-morning temperatures: the figure its row prints and is sorted by. */
  const median = (v: number[]) => { const x = [...v].sort((a, b) => a - b), m = x.length >> 1; return x.length % 2 ? x[m] : (x[m - 1] + x[m]) / 2; };
  const index = getNugget('courses.index');
  // The one climb a course prints everywhere; none where the profile reads the water under a bridge.
  const climbOf = (p: (typeof pages)[number]) => (profileUnderWater(p) ? null : routeClimb(p));
  const few = pages.filter((p) => p.summary.editions < MIN_EDITIONS).map((p) => p.slug);
  const by = (f: (p: (typeof pages)[number]) => number | null, dir: 1 | -1) =>
    [...pages].sort((a, b) => { const x = f(a), y = f(b); if (x === null) return 1; if (y === null) return -1; return dir * (x - y) || byRace(a.city, b.city); }).map((p) => p.slug);
  const orders: Record<SortKey, string[]> = {
    slowdown: by((p) => p.summary.slowdown, 1),
    climb: by((p) => climbOf(p)?.gain_m ?? null, -1),
    finishes: by((p) => p.summary.finishes, -1),
    temp: by((p) => (temps.get(p.city)?.length ? median(temps.get(p.city)!) : null), 1),
    az: [...pages].sort((a, b) => byRace(a.city, b.city)).map((p) => p.slug),
  };
  const rows = pages.map((p) => {
    const t = temps.get(p.city) ?? [];
    const share = p.summary.slowdown;
    const climb = climbOf(p);
    // The years its figures rest on, one edition a year.
    const n = p.summary.editions, years = `${count(n)} ${n === 1 ? 'year' : 'years'}`;
    return {
      id: p.slug,
      node: (
        <Link href={`/courses/${p.slug}`} className="course-index-row">
          {/* A course with no route says so in the picture's place: an empty cell read as a picture that failed to load
              (December 23, 2026), and a line in it would read as a route (Dubai's is one). */}
          <span className="course-index-face">{p.geometry ? <RouteFace course={p.geometry} /> : <small className="course-index-none">No map</small>}</span>
          <span className="course-index-name">{p.display}</span>
          <span className="course-index-meta">
            <span className="m-default">{years}{climb ? <>{'\u00a0· '}<span className="nowrap"><Elevation metres={climb.gain_m} /> climb</span></> : null}</span>
            <span className="m-other">{years}</span>
            <span className="m-temp">{t.length > 1 ? <><TemperatureRange from={Math.min(...t)} to={Math.max(...t)} /> over the years</> : t.length ? 'One race morning' : null}</span>
          </span>
          {/* The figure the order is by; under A–Z the median finish, the one figure a runner knows without a key. */}
          <span className="course-index-share">
            <span className="f-median"><Fact k={`median@${p.slug}`} v={p.summary.median_s}>{finishMinute(p.summary.median_s)}</Fact><span className="sr-only"> median finish</span></span>
            <span className="f-slowdown"><Fact k="slowdown.r" v={share}>{Math.round(share * 100)}%</Fact></span>
            <span className="f-climb">{climb ? <><Elevation metres={climb.gain_m} /><span className="sr-only"> of climbing</span></> : <small className="course-index-none">No profile</small>}</span>
            <span className="f-finishes">{count(p.summary.finishes)}<span className="sr-only"> finishes</span></span>
            <span className="f-temp">{t.length ? <><Temperature c={median(t)} /><span className="sr-only"> at the start in a typical year</span></> : <small className="course-index-none">Not recorded</small>}</span>
          </span>
        </Link>
      ),
    };
  });
  // Each order's line, over the list: what the number at the row's end is.
  const share = <>Each course’s share of finishes with a <SlowdownTerm>sustained slowdown</SlowdownTerm>, in an average year</>;
  // The label at the head of each column: the figure's name and the order it runs in.
  const heads: Record<SortKey, string> = {
    az: 'Median finish', slowdown: 'Sustained slowdown, lowest first', climb: 'Climb, most first', finishes: 'Finishes, most first', temp: 'Typical start temperature, coolest first',
  };
  // A line over the list only where the column's label leaves something to say; none on the page's first view.
  const keys: Partial<Record<SortKey, React.ReactNode>> = {
    slowdown: <>{share}.</>,
    climb: <>Each route’s climbing, start to finish.</>,
    finishes: <>{FINISHES_ALL_SPLITS} on each course.</>,
    temp: <>The middle of each course’s race-morning start temperatures.</>,
  };
  // The results pages (the second template, November 19, 2026): finish times by year, no pacing figure, so no place in
  // the sorted list above (each of its orders is a pacing or route figure). One row each, A–Z, drawn as the course rows
  // are, with the race's reading where race.reading's guard holds and "No median" where it does not.
  const results = [...resultsPages().values()].map((r) => ({ page: r, name: raceDisplayName(r), reading: getNugget('race.reading', { city: r.label }) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const resultsRows = results.map(({ page: r, name, reading }) => ({
    id: r.slug,
    node: (
      <Link href={`/courses/${r.slug}`} className="course-index-row" data-course-results="">
        <span className="course-index-name">{name}</span>
        {/* Where, and the years its page lists; what each year's results are, its page says (December 22, 2026). */}
        <span className="course-index-meta"><span className="m-default">{placeOf(r) ? <>{placeOf(r)}{'\u00a0· '}</> : null}{count(r.editions)} {r.editions === 1 ? 'year' : 'years'}</span></span>
        <span className="course-index-share">
          {/* No route, so no climb: the dash keeps the cell every row of the list has (verify-seo reads it). */}
          <span className="f-climb">—</span>
          <span className="f-reading">{reading.guard && reading.figure ? <><Fact k={`reading@${r.slug}`} v={Number(reading.values.median_s)}>{reading.figure.value}</Fact><span className="sr-only"> median finish</span></> : <small className="course-index-none">No median</small>}</span>
        </span>
      </Link>
    ),
  }));
  // A course whose page lists its editions and prints no finish time: named under "Every marathon", not in a list of figures.
  const without = [...lists].sort((a, b) => byRace(a.city, b.city));
  const withPage = Number(getNugget('courses.pages').values.pages);
  // The two lists and the races without finish times are every race with a page: the build stops if they do not add up.
  if (pages.length + results.length + without.length !== withPage) throw new Error(`/courses lists ${pages.length} + ${results.length} + ${without.length} races, but ${withPage} have a page.`);
  // The ItemList names the races with a page only (course and results pages), alphabetically.
  const named = [...alpha.map((p) => ({ slug: p.slug, city: p.city, race: p.race })), ...results.map(({ page: r, name }) => ({ slug: r.slug, city: name, race: name }))]
    .sort((a, b) => byRace(a.city, b.city));
  const list = {
    '@context': 'https://schema.org', '@type': 'ItemList', name: 'Marathon courses', itemListOrder: 'https://schema.org/ItemListOrderAscending', numberOfItems: named.length,
    itemListElement: named.map((p, i) => ({ '@type': 'ListItem', position: i + 1, name: p.race, url: absoluteUrl(`/courses/${p.slug}`) })),
  };
  const total = Number(index.values.races), places = Object.fromEntries(racePlaces());
  return (
    <CourseRowsProvider rows={[...rows, ...resultsRows]}>
    <div className="courses-page index-page">
      <JsonLd data={[pageCrumbs('/courses', 'Courses'), list]} />
      <header className="index-hero">
        <h1 className="t-title">Courses</h1>
        <p className="index-dek">See how each marathon is run: its shape, its climb and how finishers paced it.</p>
      </header>
      {/* The search of every marathon, first: its matches open under the box, over the lists. */}
      <section className="courses-find" aria-label="Search every marathon">
        <RaceFinder mode="search" sha={directorySha()} total={count(total)} series={seriesNames()} places={places} />
      </section>
      <section className="courses-list" id="pages" aria-labelledby="pages-title">
        <h2 id="pages-title" className="courses-h2">{count(pages.length)} races with pace at every 5K</h2>
        <CourseSort initial="az" orders={orders} keys={keys} heads={heads} foot={few} footTitle="Fewer than three years"
          options={[{ value: 'az', label: 'A–Z' }, { value: 'slowdown', label: 'Sustained slowdown' }, { value: 'climb', label: 'Climb' }, { value: 'finishes', label: 'Finishes' }, { value: 'temp', label: 'Start temperature' }]} />
      </section>
      {/* The races with results by year, folded on a phone (review m8, November 20, 2026: /courses ran to 6.9 phone
          screens against a hub's 4) and open where there is room for their columns (OpenWide, December 19, 2026). */}
      <section className="courses-list courses-by-year" aria-label="Races with results by year">
        <details className="values courses-results" id="finish-times-by-year">
          <summary>
            {/* The line stays with the heading, so a folded list says what it holds. */}
            <span className="courses-results-head"><h2 className="courses-h2">{count(results.length)} more races with finish times</h2>
              <span className="course-index-key">The median finish in a typical year. Each race’s page shows every year.</span></span>
            <span className="values-glyph" aria-hidden="true" />
          </summary>
          <div className="values-body">
            <ColumnHeads label="Median finish" />
            <ol className="course-index is-results" data-sort="reading" style={columnRows(results.length)}><RowsOf ids={resultsRows.map((r) => r.id)} /></ol>
          </div>
        </details>
        <OpenWide id="finish-times-by-year" />
      </section>
      <section className="courses-every" id="every-race" tabIndex={-1} aria-labelledby="every-title">
        <h2 id="every-title" className="courses-h2">Every marathon <span className="courses-n">{count(total)}</span></h2>
        <p className="course-index-key">The results on record for each race, <span className="nowrap"><TierTerm>verified or not</TierTerm>.</span>{without.length ? <> {without.map((l, i) => <Fragment key={l.slug}>{i ? ' and ' : null}<Link href={`/courses/${l.slug}`} data-course-list="">{l.display}</Link></Fragment>)} {without.length === 1 ? 'has a page' : 'have pages'} without finish times.</> : null}</p>
        <RaceFinder mode="browse" sha={directorySha()} total={count(total)} series={seriesNames()} places={places} />
      </section>
      <Doors doors={['chooser', 'compare', 'research']} />
    </div>
    </CourseRowsProvider>
  );
}
