import BigNumber from '@/components/ui/BigNumber';
import Arrow from '@/components/ui/Arrow';
import Button from '@/components/ui/Button';
import { UnitLink as Link } from '@/components/UnitsProvider';
import { Elevation } from '@/components/story/Units';
import SharePanel from '@/components/share/SharePanel';
import { SlowdownTerm } from '@/components/tools/EvidenceTag';
import { getNugget } from '@/lib/nuggets';
import { heroKeyLead, profileUnderWater } from '@/lib/nuggets/courses';
import { count, courseInstrument, routeClimb, type CoursePageData } from '@/lib/course-page';
import { MARATHON_KM } from '@/lib/course-profile';
import { planHref } from '@/lib/tools/links';
import { routeEnds } from '@/lib/course-route-names';
import CourseInstrument from './CourseInstrument.client';
import { Fact, Said } from './Fact';

/**
 * The top of a course page (the site-ten spec, section 7; December 19, 2026): one night screen that shows the course at
 * a glance. The way back to the courses, the race as the H1, one line of what the figures rest on (the counted editions,
 * their years and their finishes), the reading (the share of finishes with a sustained slowdown in the average edition,
 * under course.slowdown's own figure), then the route instrument: the outline tied to a scrubbable elevation profile
 * (CourseInstrument, with the route's climb and descent under it), and the page's one primary action, the planner for
 * this course (#plan, its `cta` id). A course without a route, or whose only profile reads the water under a bridge,
 * has no instrument and the reading takes the width.
 *
 * The climb and descent are the page's one pair (routeClimb: the sums of the route's nine 5 km sections), printed
 * nowhere on a profile under water. The sentence that says how far the share ran edition by edition, and the year strip
 * it reads, moved to #slowdown (CourseYears) on December 19, 2026: the first screen carries one reading.
 */
export default function CourseHero({ page }: { page: CoursePageData }) {
  const { city, display, race, summary: s } = page;
  const reading = getNugget('course.slowdown', { city });
  // Two races under one label (Warsaw: plan decision D29): named where the page states a reading across years.
  const series = getNugget('course.series', { city });
  const inst = courseInstrument(page);
  // A profile that reads the water under a bridge misstates the climb: the hero prints none there (#elevation is left out).
  const climb = profileUnderWater(page) ? null : routeClimb(page);
  const years = s.years;
  const span = years.length > 1 ? `${years[0]}–${years[years.length - 1]}` : String(years[0] ?? '');
  // The finishes are the counted editions' (countedEditions adds them up to the total, or the build stops); the line
  // counts those editions only where they are the ones the figure averages.
  const finishes = page.counted.editions === s.editions ? `${count(s.finishes)} finishes, ` : '';
  const standing = getNugget('course.standing', { city });
  return (
    <section className={`night course-top${inst ? '' : ' is-plain'}`} data-track-section="hero">
      <p className="course-back-row"><Link href="/courses" className="course-back"><Arrow dir="left" />Courses</Link></p>
      <div className="course-top-grid">
        <div className="course-top-head">
          <h1 className="course-title t-title">{race}</h1>
          {/* The editions are the counted ones (their finishes are these); years with results that are not counted are named
              under #slowdown's strip. One line on a phone since December 22, 2026: the years never part. */}
          <p className="hero-dek">{finishes}{s.editions === 1 ? 'one edition' : `${s.editions} editions`}, <span className="nowrap">{span}</span></p>
        </div>
        <div className="course-hero-figure">
          {reading.figure ? <BigNumber value={reading.figure.value} unit={reading.figure.unit} sr={reading.figure.sr} size="l" tone="night" /> : null}
          <p className="course-hero-key">{heroKeyLead(s.editions, years[0])} <SlowdownTerm /></p>
          {standing.guard ? <p className="course-hero-standing"><Said nugget={standing} /></p> : null}
        </div>
        {inst ? (
          <div className="course-top-inst">
            <CourseInstrument route={inst.route} routeKm={inst.routeKm} routeLen={inst.routeLen} ends={routeEnds(inst.route, inst.routeKm, inst.openKm / MARATHON_KM)} profile={inst.profile} graded={inst.source === 'corrected'} openKm={inst.openKm} race={race}
              totals={climb ? (
                <p className="cinst-totals">
                  <span>Climbs <b><Fact k={`${climb.key}.gain`} v={climb.gain_m}><Elevation metres={climb.gain_m} /></Fact></b></span>
                  <span>Descends <b><Fact k={`${climb.key}.loss`} v={climb.loss_m}><Elevation metres={climb.loss_m} /></Fact></b></span>
                </p>
              ) : null} />
          </div>
        ) : null}
        {/* #plan, the page's call to action (its `cta` id): the planner for this course, which carries the pace band and
            the splits; the other tools are in the menu. The share row stands by it, inside the panel it shares (December
            23, 2026, review round 5: between the panel and the tabs it read as a second row of tabs). */}
        <div id="plan" tabIndex={-1} className="course-top-actions" data-track-section="cta">
          <Button href={planHref(city) ?? '/tools/plan'} block>Plan your {display}</Button>
          <SharePanel path={`/courses/${page.slug}`} title={`${race} | Pace Notes`} label="Share this course" />
        </div>
        {/* The two races under one label: under the dek from 900 px, after the action on a phone, where the first screen
            keeps to one reading. The years with results that are not counted are #slowdown's note, under the strip that
            marks them (CourseSlowdown; until December 19, 2026 they stood here, between the dek and the figure). */}
        {series.guard ? (
          <div className="course-top-notes">
            <p className="hero-dek course-series"><Said nugget={series} /></p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
