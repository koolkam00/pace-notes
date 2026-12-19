import DotStrip from '@/components/viz/DotStrip';
import { getNugget } from '@/lib/nuggets';
import { MIN_EDITIONS } from '@/lib/nuggets/courses';
import { pct } from '@/lib/nuggets/format';
import type { CoursePageData } from '@/lib/course-page';
import { CourseSection, Said } from './Fact';
import OpenLink from './OpenLink.client';
import CourseYears from './CourseYears';

/**
 * "#slowdown": every course on one strip by its share of finishes with a sustained slowdown (the same courses.json
 * share each course page leads with), this one in signal and named on its dot; courses with fewer than three editions
 * smaller (the key names both kinds), the extremes among the rest labelled. The H2 says this course's share and where it
 * sits among the other courses with three or more editions (course.among); the readout opens on this course and a tap
 * reads out another (until December 19, 2026 it opened on "Choose a dot to read its course", an instruction where every
 * other chart's readout holds a value, and the fewer-edition courses were open rings; the site-ten review, round 1).
 * Its axis is titled. After the edition strip, the years with results that are not counted (course.also) on one line
 * linked to the edition table in "All numbers", which the link opens: the line stood in the hero until that day. Under it, the same share edition by edition (CourseYears: the sentence and year strip the hero carried
 * until December 19, 2026).
 */
export default function CourseSlowdown({ page }: { page: CoursePageData }) {
  const { city, display, field } = page;
  const n = getNugget('course.among', { city });
  const also = getNugget('course.also', { city });
  // Room past the highest share (to the next 2 points, at least 8 points on), so a name labelled at the right end of
  // the strip stays inside it on the narrowest phone, also where this course's own label pushes it along.
  const top = Math.ceil((Math.max(...field.map((c) => c.slowdown)) + 0.08) * 50) / 50;
  const ticks = Array.from({ length: Math.floor(top * 10) }, (_, i) => (i + 1) / 10).map((v) => ({ value: v, label: pct(v) }));
  return (
    <CourseSection id="slowdown" track="chapter-5" beat="Slowdowns" title={<Said nugget={n} />}>
      <DotStrip items={field.map((c) => ({ id: c.slug, label: c.display, value: c.slowdown, display: pct(c.slowdown), hollow: c.editions < MIN_EDITIONS, subject: c.city === city }))}
        domain={[0.1, top]} ticks={ticks.filter((t) => t.value >= 0.1)} keyLabels={{ filled: 'Three or more counted editions', hollow: 'Fewer counted editions' }} lesser="small"
        labelSubject axisTitle="Share of finishes with a sustained slowdown, each course"
        label={`Sustained slowdown on every course, ${display} among them`} />
      <CourseYears page={page} />
      {/* The years with results that are not counted (the strip's dashes), linked to the edition table, which the link opens. */}
      {also.guard ? <p className="course-also"><OpenLink to="numbers-editions" className="course-also-link"><Said nugget={also} /></OpenLink></p> : null}
    </CourseSection>
  );
}
