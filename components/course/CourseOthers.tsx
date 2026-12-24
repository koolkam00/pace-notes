import EndStrip from '@/components/EndStrip';
import Arrow from '@/components/ui/Arrow';
import { UnitLink as Link } from '@/components/UnitsProvider';
import type { ShapeNeighbour } from '@/lib/course-page';
import { theRace } from '@/lib/race-names';

/**
 * A course page's foot: doors to the courses paced most like this one, each with the line of its
 * pace 5K by 5K over this course's in grey, one height scale for all of them, so the row shows what the heading says (until
 * December 22, 2026 it printed the course's sustained slowdowns, another measure; the site-ten review, round 3), then the end strip every page closes on (the way back, "All courses", and "Was this useful?"), in the
 * #other-courses section that keeps the page's `related` id. The page's share row stood here until December 23, 2026, about
 * 5,000 px down; it is in the page's first panel now (CourseBack; the site-ten review, rounds 4 and 5). A course without neighbours (fewer than five editions, a
 * results page, a page that lists its editions) has the strip alone. Until December 22, 2026 it closed on the next chapter's
 * card, which sent a reader comparing races into a chapter on weather (the site-ten review, round 2); the three names were
 * a sentence at the end of #pacing.
 */
const W = 112, H = 36;
export default function CourseOthers({ display, curve = [], alike = [] }: { display?: string; /** This course's pace by section against its own average. */ curve?: number[]; alike?: ShapeNeighbour[] }) {
  const all = [curve, ...alike.map((r) => r.curve)].flat();
  const lo = Math.min(...all), hi = Math.max(...all);
  // Slower is up, as on the page's own shape chart.
  const line = (c: number[]) => c.map((v, i) => `${i ? 'L' : 'M'}${(2 + (i / Math.max(1, c.length - 1)) * (W - 4)).toFixed(1)} ${(2 + ((hi - v) / Math.max(1, hi - lo)) * (H - 4)).toFixed(1)}`).join('');
  return (
    <section id="other-courses" tabIndex={-1} className="course-foot" data-track-section="related" {...(alike.length ? { 'aria-labelledby': 'other-courses-title' } : { 'aria-label': 'Other courses' })}>
      {alike.length ? <h2 id="other-courses-title" className="course-h2">Paced most like {theRace(display ?? '')}</h2> : null}
      {alike.length ? <div>
        <p className="course-doors-note">Pace 5K by 5K, slower up. In grey, {theRace(display ?? '')}.</p>
        <ul className="course-doors">
        {alike.map((r) => (
          <li key={r.slug}>
            <Link href={`/courses/${r.slug}`} className="course-door"><b>{r.display}</b><svg className="door-shape" viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true" focusable="false"><path className="is-own" d={line(curve)} /><path d={line(r.curve)} /></svg><Arrow className="door-go" /></Link>
          </li>
        ))}
        </ul>
      </div> : null}
      <EndStrip back={{ href: '/courses', label: 'All courses' }} />
    </section>
  );
}
