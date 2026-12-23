import Arrow from '@/components/ui/Arrow';
import { UnitLink as Link } from '@/components/UnitsProvider';
import SharePanel from '@/components/share/SharePanel';

/**
 * The first line of every page under /courses/<slug>, inside its night panel: the way back to the courses at the left, the
 * page's share row at the right in the panel's secondary ink. One place on all three templates (December 23, 2026, the
 * site-ten review, round 5): until then the row stood alone on the paper between the panel and the section tabs, two
 * rows of small links with nothing to tell them apart, and on a page without a card one "Copy link" floated there.
 */
export default function CourseBack({ slug, race, label = 'Share this course' }: { slug: string; race: string; label?: string }) {
  return (
    <div className="course-back-row">
      <Link href="/courses" className="course-back"><Arrow dir="left" />Courses</Link>
      <SharePanel path={`/courses/${slug}`} title={`${race} | Pace Notes`} label={label} />
    </div>
  );
}
