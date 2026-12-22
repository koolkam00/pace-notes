import TypeGlyph from '@/components/viz/TypeGlyph';
import { linear, pc } from '@/components/viz/scale';
import { getNugget } from '@/lib/nuggets';
import type { CoursePageData } from '@/lib/course-page';
import { CourseSection, Fact, Said } from './Fact';

/**
 * "#pacing": the six pacing types, each a row with its glyph: this course's share (an ink dot) against the other
 * courses' share, pooled by finishes (a smaller grey dot, its key naming them without a count), the dot and the gap in
 * signal on the row the sentence names. Until December 19, 2026 each row drew in its type's colour and the other courses
 * were an open ring: six hues beside the one orange, and a ring that is the reader's mark everywhere else (the site-ten
 * spec, section 0.2; review round 1). The glyphs draw quiet here, ink on the named row (course.css). The first row names
 * its two dots, this course above and "elsewhere" below, so the chart needs no key (review round 2, December 22, 2026). The
 * courses paced most like this one are the page's doors (CourseOthers).
 */
/** Where a name over a dot at plot fraction `x` is anchored, so it never leaves the track. */
const anchorAt = (x: number) => (x < 0.25 ? { textAnchor: 'start' as const, dx: -6 } : x > 0.75 ? { textAnchor: 'end' as const, dx: 6 } : { textAnchor: 'middle' as const });
export default function CoursePacing({ page }: { page: CoursePageData }) {
  const { city, display, types, typesElsewhere, archetypes } = page;
  const n = getNugget('course.types', { city });
  if (!types || !typesElsewhere) return null;
  const named = n.guard ? String(n.values.type) : '';
  const elsewhere = typesElsewhere.shares;
  const top = Math.max(...types.shares, ...elsewhere);
  const max = Math.ceil(top * 10 + 0.25) / 10;
  const x = linear([0, max]);
  const domain: [number, number] = [Math.min(...archetypes.flatMap((a) => a.profile)), Math.max(...archetypes.flatMap((a) => a.profile))];
  return (
    <CourseSection id="pacing" track="chapter-4" beat="Pacing" title={<Said nugget={n} />}>
      <figure className="viz viz-frame dumbbell course-types">
        <ul className="dumbbell-rows" role="img" aria-label={`The six pacing types in ${display}, each against the other courses: ${archetypes.map((a, i) => `${a.name} ${Math.round(types.shares[i] * 100)}% against ${Math.round(elsewhere[i] * 100)}%`).join(', ')}`}>
          {archetypes.map((a, i) => {
            const on = a.slug === named;
            const xa = x(elsewhere[i]), xb = x(types.shares[i]);
            return (
              <li key={a.slug} className={on ? 'is-highlight' : undefined}>
                <span className="dumbbell-label"><TypeGlyph profile={a.profile} index={i} domain={domain} /><span>{a.name}</span></span>
                <svg className="dumbbell-track" width="100%" height="44" aria-hidden="true" focusable="false">
                  <rect className="grid-line" x="0" y="22" width="100%" height="1" transform="translate(0 -0.5)" />
                  <rect className={on ? 'dumbbell-gap is-signal' : 'dumbbell-gap'} x={pc(Math.min(xa, xb))} y="21" width={pc(Math.abs(xb - xa))} height="2" />
                  <circle className="m-context" cx={pc(xa)} cy="22" r="4.5" />
                  <circle className={on ? 'm-signal' : 'm-ink'} cx={pc(xb)} cy="22" r="6" />
                  {i === 0 ? <><text className="tick dumbbell-name is-b" x={pc(xb)} y="9" {...anchorAt(xb)}>{display}</text><text className="tick dumbbell-name" x={pc(xa)} y="41" {...anchorAt(xa)}>elsewhere</text></> : null}
                </svg>
                <span className="dumbbell-value"><Fact k={`ty.share@${i}`} v={types.shares[i]}>{Math.round(types.shares[i] * 100)}%</Fact></span>
              </li>
            );
          })}
        </ul>
      </figure>
    </CourseSection>
  );
}
