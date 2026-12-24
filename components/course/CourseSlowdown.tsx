import DotStrip from '@/components/viz/DotStrip';
import { getNugget } from '@/lib/nuggets';
import { MIN_EDITIONS } from '@/lib/nuggets/courses';
import { pct } from '@/lib/nuggets/format';
import type { CoursePageData } from '@/lib/course-page';
import { CourseSection, Said } from './Fact';
import OpenLink from './OpenLink.client';
import CourseYears from './CourseYears';
import { theRace } from '@/lib/race-names';

/**
 * "#slowdown": every course on one strip by its share of finishes with a sustained slowdown (the same courses.json
 * share each course page leads with), this one in signal and named on its dot; the
 * extremes labelled. Its dots are the courses the H2 counts, those with three or more editions, and this one: until December
 * 23, 2026 (review round 5) the others stood among them as small dots, one of them left of the course the H2 calls lowest. The H2 says this course's share and where it
 * sits among the other courses with three or more editions (course.among); the readout opens on this course and a tap
 * reads out another (until December 19, 2026 it opened on "Choose a dot to read its course", an instruction where every
 * other chart's readout holds a value, and the fewer-edition courses were open rings; the site-ten review, round 1).
 * Its axis is titled. The second row (CourseYears), its sentence at the left as every finding's
 * is and ruled off across the page (review round 4: it stood in the chart column, under the strip): the same share edition by edition, and after its strip the years with results that are not counted (course.also) on one line
 * linked to the edition table in "All numbers", which the link opens, said once with what the strip's dashes are.
 */
export default function CourseSlowdown({ page }: { page: CoursePageData }) {
  const { city, display, field } = page;
  const n = getNugget('course.among', { city });
  // The edition strip is a finding of its own, a second row of the section, wherever it has both its sentence and its strip.
  const row = getNugget('course.slowdown', { city }).guard && page.editions.length >= 3;
  const also = getNugget('course.also', { city });
  // Room past the highest share (to the next 2 points, at least 8 points on), so a name labelled at the right end of
  // the strip stays inside it on the narrowest phone, also where this course's own label pushes it along.
  const shown = field.filter((c) => c.editions >= MIN_EDITIONS || c.city === city);
  const top = Math.ceil((Math.max(...shown.map((c) => c.slowdown)) + 0.08) * 50) / 50;
  const ticks = Array.from({ length: Math.floor(top * 10) }, (_, i) => (i + 1) / 10).map((v) => ({ value: v, label: pct(v) }));
  // The years with results that are not counted (the strip's dashes), linked to the edition table, which the link opens.
  const strip = page.editions.length >= 3;
  const note = also.guard ? <p className="course-also">{strip ? `${also.values.editions === 1 ? 'Dash' : 'Dashes'}: ` : null}<OpenLink to="numbers-editions" className="course-also-link"><Said nugget={also} /></OpenLink></p> : null;
  return (
    <CourseSection id="slowdown" track="chapter-5" beat="Slowdowns" title={<Said nugget={n} />} after={row ? <CourseYears page={page}>{note}</CourseYears> : null}>
      <DotStrip items={shown.map((c) => ({ id: c.slug, label: c.display, value: c.slowdown, display: pct(c.slowdown), subject: c.city === city }))}
        domain={[0.1, top]} ticks={ticks.filter((t) => t.value >= 0.1)}
        labelSubject axisTitle="Share of finishes with a sustained slowdown, each course"
        label={`Sustained slowdown on each course, ${theRace(display)} among them`} />
      {row ? null : <><CourseYears page={page} />{note}</>}
    </CourseSection>
  );
}
