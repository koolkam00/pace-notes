import BigNumber from '@/components/ui/BigNumber';
import Button from '@/components/ui/Button';
import { SplitTierTag, TierTag } from '@/components/ui/TierTag';
import { EditionKey, editionKey, RowTags, rowHasTags } from '@/components/course/EditionKey';
import HowLink from '@/components/ui/HowLink';
import CourseOthers from '@/components/course/CourseOthers';
import CourseBack from '@/components/course/CourseBack';
import EditionLine from '@/components/course/EditionLine';
import { CourseSection, CourseTable, Fact, keptHyphens, Said } from '@/components/course/Fact';
import { howWeKnowOf } from '@/lib/chapters';
import { clock, count, finishMinute } from '@/lib/course-page';
import { getNugget } from '@/lib/nuggets';
import { JsonLd, pageCrumbs } from '@/lib/seo';
import { placeOf, raceFile } from '@/lib/races-server';
import { raceDisplayName, type RacePage } from '@/lib/races-types';
import { SPLIT_TIERS } from '@/lib/tiers';

/** The fewest edition medians the line draws: a statement across editions needs three (AGENTS rule 13). */
export const RESULTS_LINE_MIN = 3;

/**
 * A results page (/courses/<slug>, page type `results`: plan decision D15; docs/RACES.md rule 8): a race with three or
 * more verified years of 100 results and no pacing figures. It names the race and its place ("Finish times only" under
 * its meta line where no edition has checkpoint times), states its reading (the race file's median finish in a typical verified
 * year) only under race.reading's guard, else a neutral count, draws the median finish by year as one line (the race
 * file's edition medians, the editions of the finish-time universe with 100 finishes), lists every edition with its
 * labels (newest year first since November 20, 2026, lead decision D54), and offers the runner search and the planner with no course preset. No pacing word: the race has no pacing
 * figure. Every sentence is a nugget (lib/nuggets/courses.ts); every figure a checked <data> (scripts/verify-courses.cjs).
 * A race whose platform title misleads is named by its label (docs/RACES.md rule 6).
 *
 * Since December 22, 2026 (the site-ten review, round 2) its top is the course page's own (.course-top): the way back, the
 * H1, one meta line, the figure with its words beside it and one action, with the median finish by year where a course with
 * a route has its instrument (#finish-times, which was the next section under a half-empty hero). It has no chapter kicker
 * and no reading bar, as no course page has. The action is "Plan any marathon": the planner has no course preset for these
 * races, so it does not promise this one (until review round 3 "Plan your race", which read as this race's plan).
 *
 * Review round 3 (December 22, 2026): the tier the reading's years share is said once, as its badge in the meta line; the
 * edition table has one count column (a year without finish times prints its recorded results, marked "recorded": where
 * a year has both, they are the same number) and stays a three-column table on a phone.
 *
 * December 23, 2026 (the finishing pass): the tier's badge stands under the title only where every listed edition carries
 * that tier (it had stood under "44 editions" of which 36 are not verified); a label the hero says of every year is not said
 * again over the table; the Status column stands only where some row has a label of its own; and the linked runners' column
 * is gone ("Fast year" beside a median that seemed to deny it): those readings are the story's on fast and slow years.
 */

export default function ResultsPage({ page }: { page: RacePage }) {
  const race = raceFile(page.slug);
  const name = raceDisplayName(race);
  const city = race.label;
  const place = placeOf(race);
  const dek = getNugget('race.editions', { city });
  const reading = getNugget('race.reading', { city });
  const range = getNugget('race.range', { city });
  const shown = race.editions.filter((e) => e.review !== 'copy');
  const medians = shown.filter((e): e is typeof e & { median_s: number; finishes: number } => typeof e.median_s === 'number' && typeof e.finishes === 'number');
  const latest = medians[medians.length - 1];
  // The line opens on the latest year whose median is not the figure beside it, so one time is never printed twice in large
  // figures (Big Sur: 4:33 and 4:33; review round 5, December 23, 2026).
  const opened = [...medians].reverse().find((e) => finishMinute(e.median_s) !== (reading.guard ? reading.figure?.value : undefined)) ?? latest;
  const lined = medians.length >= RESULTS_LINE_MIN;
  const finishTimesOnly = page.with_checkpoint_times === 0;
  // The one tier every listed edition carries (none where they differ: each year's own label is in the table).
  const tier = reading.guard && shown.every((e) => e.tier === shown[0].tier) ? shown[0].tier : null;
  const how = howWeKnowOf(`/courses/${page.slug}`);
  // The table lists the editions newest year first (lead decision D54, second review E4, November 20, 2026): a long
  // series no longer opens on decades of early years with recorded results but no figures. The line above keeps its
  // years in order; nothing else on the page depends on the rows' order.
  const listed = [...shown].sort((a, b) => b.year - a.year);
  // A label true of most editions is said once, above the table, with the years it is not true of (lead decisions D48, D53).
  const rows = listed.map((e) => ({ year: e.year, tier: e.tier, splitTier: e.split_tier, timing: e.timing }));
  const key = editionKey(rows);
  const status = rows.some((r) => rowHasTags(r, key));
  return (
    <div className="course-page results-page" data-race-page="results">
      <JsonLd data={pageCrumbs(`/courses/${page.slug}`, name, { parents: [['Courses', '/courses']] })} />
      <section className={`night course-top${lined ? '' : ' is-plain'}`} data-track-section="hero">
        {/* A results page has no card: its row offers Share and Copy link (December 19, 2026). */}
        <CourseBack slug={page.slug} race={name} label="Share this race" />
        <div className="course-top-grid">
          <div className="course-top-head">
            <h1 className="course-title t-title">{name}</h1>
            <p className="hero-dek">{/* Its place only where the race's name does not say it already ("Athens Marathon"). */}<span>{place && !name.includes(place) ? <>{place}{' · '}</> : null}<Said nugget={dek} /></span>{tier || finishTimesOnly ? <>{' '}<span className="results-tags">{tier ? <TierTag tier={tier} /> : null}{tier && finishTimesOnly ? ' ' : null}{finishTimesOnly ? <SplitTierTag splitTier={SPLIT_TIERS[1]} /> : null}</span></> : null}</p>
          </div>
          {reading.guard && reading.figure ? (
            <div className="course-hero-figure">
              <BigNumber value={reading.figure.value} sr={reading.figure.sr} size="l" tone="night" />
              <p className="course-hero-key">{reading.key}</p>
            </div>
          ) : null}
          {lined && latest ? (
            <div id="finish-times" tabIndex={-1} className="course-top-inst results-line" data-track-section="chapter-2">
              <h2 className="results-line-title"><Said nugget={range} /></h2>
              <EditionLine points={medians.map((e) => ({ year: e.year, seconds: e.median_s, display: finishMinute(e.median_s), side: count(e.finishes) }))}
                selected={opened.year} sideLabel="finishes" axisTitle="Median finish, each edition" label={`Median finish in ${name}, edition by edition, ${medians[0].year} to ${latest.year}`} height={150} heightMd={250} />
            </div>
          ) : null}
          <div className="course-top-actions"><Button href="/tools/plan" block>Plan any marathon</Button></div>
        </div>
      </section>
      <CourseSection id="editions" beat="Editions" title={keptHyphens(`${name}, edition by edition`)}>
        <EditionKey model={key} said={{ tier: tier !== null, split: finishTimesOnly }} />
        {/* On a phone it keeps three columns (year, median finish, finishes), the middle half on a line under the median. */}
        <CourseTable id="results-editions-caption" caption={`${name}: each edition, ${status ? 'the status of its results and ' : ''}its finish times`} captionHidden className="is-three">
          <thead>
            <tr><th scope="col">Year</th>{status ? <th scope="col" className="is-text">Status</th> : null}<th scope="col" className="is-median">Median finish</th><th scope="col" className="is-half">Middle half</th><th scope="col" className="is-count">Finishes</th></tr>
          </thead>
          <tbody>
            {listed.map((e, i) => (
              <tr key={e.year} data-edition={e.year}>
                <th scope="row">{e.year}</th>
                {/* The edition's labels from the shared module: its tier, "Finish times only" and "Gun times" where they apply. */}
                {status ? <td className="is-text edition-status" data-empty={rowHasTags(rows[i], key) ? undefined : ''}><RowTags row={rows[i]} model={key} /></td> : null}
                <td className="is-median">{typeof e.median_s === 'number' ? <Fact k={`rm@${e.year}`} v={e.median_s}>{clock(e.median_s)}</Fact> : '—'}</td>
                <td className="is-half" data-empty={typeof e.p25_s === 'number' && typeof e.p75_s === 'number' ? undefined : ''}>{typeof e.p25_s === 'number' && typeof e.p75_s === 'number'
                  ? <span className="nowrap"><Fact k={`rq1@${e.year}`} v={e.p25_s}>{clock(e.p25_s)}</Fact>–<Fact k={`rq3@${e.year}`} v={e.p75_s}>{clock(e.p75_s)}</Fact></span> : '—'}</td>
                <td className="is-count">{typeof e.finishes === 'number' ? <Fact k={`rf@${e.year}`} v={e.finishes}>{count(e.finishes)}</Fact> : <><Fact k={`rr@${e.year}`} v={e.results}>{count(e.results)}</Fact> <small>recorded</small></>}</td>
              </tr>
            ))}
          </tbody>
        </CourseTable>
        {how ? <HowLink href={how} /> : null}
      </CourseSection>
      <section id="find" tabIndex={-1} className="course-beat results-ways" aria-labelledby="find-title" data-beat="Find" data-track-section="cta">
        <h2 id="find-title" className="course-h2">Look up a result</h2>
        <div className="course-beat-body results-ways-body">
          <Button href="/runners" variant="secondary" arrow="right">Find a runner’s results</Button>
        </div>
      </section>
      <CourseOthers />
    </div>
  );
}
