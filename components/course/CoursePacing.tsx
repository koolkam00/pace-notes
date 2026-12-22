import TypeGlyph from '@/components/viz/TypeGlyph';
import { AxisTitle } from '@/components/viz/FrameHead';
import { linear, pc } from '@/components/viz/scale';
import { getNugget } from '@/lib/nuggets';
import type { CoursePageData } from '@/lib/course-page';
import { CourseSection, Fact, Said } from './Fact';

/**
 * "#pacing": the six pacing types, each a row with its glyph: this course's share (an ink dot) against the other
 * courses' share, pooled by finishes (a grey dot), the dot and the gap in
 * signal on the row the sentence names. Until December 19, 2026 each row drew in its type's colour and the other courses
 * were an open ring: six hues beside the one orange, and a ring that is the reader's mark everywhere else (the site-ten
 * spec, section 0.2; review round 1). The glyphs draw quiet here, ink on the named row (course.css). The
 * courses paced most like this one are the page's doors (CourseOthers).
 *
 * Since December 22, 2026 (the site-ten review, round 3) each type says in a few words what it looks like, both shares are
 * printed under their course's name, whose heading wears its dot, and two dots close enough to touch part, this course's
 * above: "Cliff 5%" beside two dots on top of each other had left a first reader without the type, the measure or the
 * other number.
 */
/** Each type's shape in plain words, from its published profile and description (archetypes.json `profile`, `blurb`). */
const LOOKS: Record<string, string> = {
  metronome: 'Even all the way',
  'gentle-fader': 'A little slower late',
  'late-fader': 'Quick to 25K, slower after',
  'early-drifter': 'Slows from 10K on',
  cliff: 'Very slow from 35K',
  'fast-start-fader': 'Fast start, then slows sharply',
};
/** Two dots closer than this many px on a 300 px track would cover each other. */
const TOUCH = 12 / 300;
export default function CoursePacing({ page }: { page: CoursePageData }) {
  const { city, display, types, typesElsewhere, archetypes } = page;
  const n = getNugget('course.types', { city });
  if (!types || !typesElsewhere) return null;
  const named = n.guard ? String(n.values.type) : '';
  const elsewhere = typesElsewhere.shares;
  const top = Math.max(...types.shares, ...elsewhere);
  const max = Math.ceil(top * 20 + 0.25) / 20;
  const x = linear([0, max]);
  const domain: [number, number] = [Math.min(...archetypes.flatMap((a) => a.profile)), Math.max(...archetypes.flatMap((a) => a.profile))];
  return (
    <CourseSection id="pacing" track="chapter-4" beat="Pacing" title={<Said nugget={n} />}>
      <figure className="viz viz-frame dumbbell course-types">
        <AxisTitle>Share of finishes with each pacing shape</AxisTitle>
        <p className="types-head" aria-hidden="true"><span className="is-here">{display}</span><span className="is-else">Elsewhere</span></p>
        <ul className="dumbbell-rows" role="img" aria-label={`The six pacing types in ${display}, each against the other courses: ${archetypes.map((a, i) => `${a.name} ${Math.round(types.shares[i] * 100)}% against ${Math.round(elsewhere[i] * 100)}%`).join(', ')}`}>
          {archetypes.map((a, i) => {
            const on = a.slug === named;
            if (!LOOKS[a.slug]) throw new Error(`CoursePacing: no words for the pacing type ${a.slug}.`);
            const xa = x(elsewhere[i]), xb = x(types.shares[i]);
            const part = Math.abs(xb - xa) < TOUCH ? 5 : 0;
            return (
              <li key={a.slug} className={on ? 'is-highlight' : undefined}>
                <span className="dumbbell-label"><TypeGlyph profile={a.profile} domain={domain} /><span>{a.name}<small>{LOOKS[a.slug]}</small></span></span>
                <svg className="dumbbell-track" width="100%" height="28" aria-hidden="true" focusable="false">
                  <rect className="grid-line" x="0" y="13.5" width="100%" height="1" />
                  {part ? null : <rect className={on ? 'dumbbell-gap is-signal' : 'dumbbell-gap'} x={pc(Math.min(xa, xb))} y="13" width={pc(Math.abs(xb - xa))} height="2" />}
                  <circle className="m-context" cx={pc(xa)} cy={14 + part} r="5" />
                  <circle className={on ? 'm-signal' : 'm-ink'} cx={pc(xb)} cy={14 - part} r="6" />
                </svg>
                <span className="dumbbell-value"><Fact k={`ty.share@${i}`} v={types.shares[i]}>{Math.round(types.shares[i] * 100)}%</Fact></span>
                <span className="dumbbell-value is-else"><Fact k={`ty.else@${i}`} v={elsewhere[i]}>{Math.round(elsewhere[i] * 100)}%</Fact></span>
              </li>
            );
          })}
        </ul>
      </figure>
    </CourseSection>
  );
}
