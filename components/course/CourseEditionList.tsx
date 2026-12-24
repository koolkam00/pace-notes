import Button from '@/components/ui/Button';
import { EditionKey, editionKey, RowTags, rowHasTags } from './EditionKey';
import HowLink from '@/components/ui/HowLink';
import { howWeKnowOf } from '@/lib/chapters';
import type { CourseList } from '@/lib/course-page';
import { count } from '@/lib/course-page';
import CourseBack from './CourseBack';
import { CourseSection, Fact, keptHyphens } from './Fact';

/**
 * A course page with no counted edition (lead decision D15, November 14, 2026: the course's address is kept). It names
 * the race and lists its editions, each with its tier labels from the shared vocabulary (`EditionTags`: the tier, then
 * "finish times only" and gun timing where they apply, each a link to its definition on /methodology), and states no
 * figure: no share, no median, no comparison, since no edition of the race supplies one. The one sentence is the
 * page's empty state.
 *
 * Since December 19, 2026 (the site-ten review, round 1) its top is the course page's own (the way back "Courses", the
 * H1, one line of what there is: the editions, their years and their recorded results, a neutral count summed from
 * the table), the sentence across the width (the spec's state for a course with no profile) and one door, the courses
 * that have pacing figures. Since December 23, 2026 (review round 5) it leads with what the page holds, the recorded
 * results as its figure, in the panel's second column on a wide screen; the missing pacing is one small line under it, and
 * a second door opens the runner search, which holds these results. (Until then the page's largest words were "No pacing
 * figures for this race.") Before December 19 it opened on the chapter's kicker and ended on the next chapter's card, the
 * largest thing on a page that had nothing to do with it.
 */
export default function CourseEditionList({ course }: { course: CourseList }) {
  const { race, display, slug, listed } = course;
  const years = listed.map((e) => e.year);
  const span = years.length > 1 ? `${years[0]}–${years[years.length - 1]}` : String(years[0] ?? '');
  const how = howWeKnowOf(`/courses/${slug}`);
  // Every recorded result of the race: the sum of the editions the table lists (a neutral count, no reading).
  const total = listed.reduce((a, e) => a + e.results, 0);
  // A label true of most rows is said once, above the table (lead decision D48).
  const key = editionKey(listed);
  const status = listed.some((e) => rowHasTags(e, key));
  // Newest year first, as every results page lists its editions (December 23, 2026; until then oldest first).
  const rows = [...listed].sort((a, b) => b.year - a.year);
  return (
    <>
      <section className="night course-top is-plain is-list" data-track-section="hero" data-course-list="">
        <CourseBack slug={slug} race={race} />
        <div className="course-top-grid">
          <div className="course-top-head">
            <h1 className="course-title t-title">{race}</h1>
            <p className="hero-dek">{listed.length === 1 ? 'One edition' : `${listed.length} editions`}, <span className="nowrap">{span}</span></p>
          </div>
          <div className="course-list-lead">
            <div className="course-hero-figure">
              <span className="big-number is-l is-night"><Fact k="rr.total" v={total}>{count(total)}</Fact></span>
              <p className="course-hero-key">recorded results</p>
            </div>
            <p className="course-list-note">No pacing figures for this race.</p>
            <div className="course-top-actions">
              <Button href="/runners" variant="secondary">Find a runner’s results</Button>
              <Button href="/courses" variant="secondary">Courses with pacing figures</Button>
            </div>
          </div>
        </div>
      </section>
      <CourseSection id="editions" beat="Editions" title={listed.length === 1 ? `The ${years[0]} edition` : keptHyphens(`${display}, edition by edition`)}>
        <EditionKey model={key} />
        {/* The shared table (app/styles/components/table.css): a tier column is text, so it wraps and aligns left. */}
        <div className="table-wrap" role="region" aria-label={`${display}: each edition`} tabIndex={0}>
        <table className="table course-list-table">
          <caption className="sr-only">{`${display}: each edition${status ? ', the status of its results' : ''} and its recorded results`}</caption>
          <thead><tr><th scope="col">Year</th>{status ? <th scope="col" className="is-text">Status</th> : null}<th scope="col">Recorded results</th></tr></thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.year} data-edition={e.year}>
                <th scope="row">{e.year}</th>
                {/* A code the cohort manifest does not state stops the build here: no label is ever a default. */}
                {status ? <td className="is-text edition-status"><RowTags row={e} model={key} /></td> : null}
                <td><Fact k={`rr@${e.year}`} v={e.results}>{count(e.results)}</Fact></td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        {how ? <HowLink href={how} /> : null}
      </CourseSection>
    </>
  );
}
