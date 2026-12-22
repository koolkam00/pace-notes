import type { ReactNode } from 'react';
import EndStrip from '@/components/EndStrip';
import Arrow from '@/components/ui/Arrow';
import { UnitLink as Link } from '@/components/UnitsProvider';
import { pct } from '@/lib/nuggets/format';
import type { ShapeNeighbour } from '@/lib/course-page';

/**
 * A course page's foot: doors to the courses paced most like this one, each with its own share of finishes with a
 * sustained slowdown in an average year (its page's first figure), then the end strip every page closes on (the way back, "All courses", and "Was this useful?"), in the
 * #other-courses section that keeps the page's `related` id. The page's share row (`children`) stands between the doors and the strip. A course without neighbours (fewer than five editions, a
 * results page, a page that lists its editions) has the strip alone. Until December 22, 2026 it closed on the next chapter's
 * card, which sent a reader comparing races into a chapter on weather (the site-ten review, round 2); the three names were
 * a sentence at the end of #pacing.
 */
export default function CourseOthers({ display, alike = [], children }: { display?: string; alike?: ShapeNeighbour[]; children?: ReactNode }) {
  return (
    <section id="other-courses" tabIndex={-1} className="course-foot" data-track-section="related" {...(alike.length ? { 'aria-labelledby': 'other-courses-title' } : { 'aria-label': 'Other courses' })}>
      {alike.length ? <h2 id="other-courses-title" className="course-h2">Paced most like {display}</h2> : null}
      {alike.length ? <ul className="course-doors">
        {alike.map((r) => (
          <li key={r.slug}>
            <Link href={`/courses/${r.slug}`} className="course-door"><b>{r.display}</b><span>{pct(r.slowdown)} <span className="door-had">had a </span>sustained slowdown</span><Arrow className="door-go" /></Link>
          </li>
        ))}
      </ul> : null}
      {children}
      <EndStrip back={{ href: '/courses', label: 'All courses' }} />
    </section>
  );
}
