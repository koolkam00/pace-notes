import type { CourseGoalRow } from '@/lib/tools/data';
import { byRace, shortRace } from '@/lib/race-names';

/*
 * The planner's course strip (components/tools/RacePlan.tsx GoalStrip): what it plots and where its names stand. A module
 * of its own since December 23, 2026: every tool with a goal field loads lib/tools/plan.ts, and only the planner draws this.
 */

/**
 * Where a goal's share sits among the courses (the planner's data panel, December 18, 2026): every listed course with a
 * row of at least 100 finishes at the published goal, lowest share first, and for a chosen course the share on the other
 * courses of that list pooled by finishes (the tick on the strip). The strip's axis ends on the first whole ten percent
 * at or above the highest share. Null with fewer than two courses, where there is nothing to place the reading among.
 */
export interface GoalSpread { rows: CourseGoalRow[]; top: number; others: { n: number; under: number; courses: number } | null }
export function goalSpread(rows: CourseGoalRow[], listed: Iterable<string>, minutes: number, city: string | null): GoalSpread | null {
  const names = new Set(listed);
  const at = rows.filter((r) => r.goal === minutes && names.has(r.city) && r.n >= 100).sort((a, b) => a.under - b.under || byRace(a.city, b.city));
  if (at.length < 2) return null;
  const rest = city === null ? [] : at.filter((r) => r.city !== city);
  const n = rest.reduce((sum, r) => sum + r.n, 0);
  const others = city !== null && rest.length < at.length && n >= 100 ? { n, under: rest.reduce((sum, r) => sum + r.n * r.under, 0) / n, courses: rest.length } : null;
  const top = Math.max(0.1, Math.ceil(at[at.length - 1].under * 10 - 1e-9) / 10);
  return { rows: at, top, others };
}

/** The strip's line on the narrowest phone (320 px wide) and a label's width per character, both in px, measured. */
const LINE = 260, CHAR = 7.8, INSET = 14;
/** How near an axis number's middle (a share of the line) the pooled share's tick would touch the number. */
const STRIP_STRIKE = 18 / LINE;
/** How an axis number stands clear of the pooled share's tick: beside it, on its own side of it, or as it is (''). */
export const stripNumber = (v: number, rest: number | null, top: number): '' | 'is-before' | 'is-after' =>
  (rest === null || Math.abs(v - rest) / top >= STRIP_STRIKE ? '' : v < rest || v >= top ? 'is-before' : 'is-after');

/** How a label hangs on its mark: over its middle, ending on it, or starting on it (RacePlan's `.is-end`, `.is-start`). */
export type StripSide = '' | 'is-end' | 'is-start';
const SIDES: StripSide[] = ['', 'is-end', 'is-start'];
type Box = [number, number];
/** A label's two ends in px, its mark at `x` (a share of the line). Exported for scripts/verify-tools.cjs. */
export function stripBox(x: number, text: string, side: StripSide): Box {
  const w = text.length * CHAR, at = x * LINE;
  const a = side === 'is-start' ? at - 7 : side === 'is-end' ? at + 7 - w : at - w / 2;
  return [a, a + w];
}
const inside = ([a, z]: Box) => a >= -INSET && z <= LINE + INSET;
/** The first way to hang a label that keeps it inside the strip. */
export const stripSide = (x: number, text: string): StripSide => SIDES.find((s) => inside(stripBox(x, text, s))) ?? '';
/** A course's name with its share, as the strip writes it. */
export const stripText = (r: { city: string; under: number }) => `${shortRace(r.city)} ${Math.round(r.under * 100)}%`;

/** A name over the strip's line; `up` when it stands a row higher, on a leader down to its dot. */
export interface StripName { city: string; under: number; side: StripSide; up: boolean }
/**
 * The names over the strip's line: the chosen course's (`side`, how it hangs) and, besides it, the lowest and the
 * highest course's. Each stands over its own dot where it clears the names already placed, else a row higher on a leader
 * that runs down past them (December 23, 2026, review round 4: a name that did not clear was dropped, so the course a
 * reader most wants, the highest, was an unnamed dot). A leader never runs through a name; where it would whichever way
 * the names hang, that course goes unnamed and the strip's label alone says it. Judged at the narrowest phone, so a
 * choice never changes with the window.
 */
export function stripPlaces({ spread, chosen }: { spread: GoalSpread; chosen: string | null }): { side: StripSide; names: StripName[] } {
  const { rows, top } = spread;
  const mine = rows.find((r) => r.city === chosen);
  const ends = [rows[0], rows[rows.length - 1]].filter((r) => r !== mine);
  let best: { side: StripSide; names: StripName[] } = { side: '', names: [] };
  for (const side of mine ? SIDES : SIDES.slice(0, 1)) {
    const own = mine ? [stripBox(mine.under / top, stripText(mine), side)] : [];
    if (!own.every(inside)) continue;
    const taken: Box[][] = [own, []];
    const names: StripName[] = [];
    for (const r of ends) {
      const x = r.under / top;
      const find = (row: number) => SIDES.find((s) => {
        const b = stripBox(x, stripText(r), s);
        return inside(b) && taken[row].every((t) => b[1] + 8 <= t[0] || b[0] >= t[1] + 8) && (!row || taken[0].every((t) => x * LINE < t[0] - 3 || x * LINE > t[1] + 3));
      });
      const low = find(0), at = low ?? find(1);
      if (at === undefined) continue;
      taken[low === undefined ? 1 : 0].push(stripBox(x, stripText(r), at));
      names.push({ city: r.city, under: r.under, side: at, up: low === undefined });
    }
    if (!best.names.length || names.length > best.names.length) best = { side, names };
    if (names.length === ends.length) break;
  }
  return best;
}
