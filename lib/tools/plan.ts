/**
 * The race planner's reading of its goal and of the published course-goal rows (tools/course-goal.json). Pure, so the
 * planner, the course chooser and scripts/verify-tools.cjs share one rule.
 */
import type { CourseContext, CourseGoal, CourseGoalRow } from '@/lib/tools/data';
import { fmtGoal } from '@/lib/tools/pace-band-data';
import { formatHM, readTime, timeProblem } from '@/lib/tools/time';
import { count } from '@/lib/viz/format';

export const COURSE_GOAL_FILE = 'tools/course-goal.json';
/** The goals the planner takes: the pace band's 1:30 to 8:00. */
export const PLAN_GOAL_MIN_S = 90 * 60;
export const PLAN_GOAL_MAX_S = 480 * 60;
/** A marathon goal field's reading and range, shared by every goal tool (lib/tools/time.ts, readTime). */
export const MARATHON_GOAL = { context: 'marathon', min: PLAN_GOAL_MIN_S, max: PLAN_GOAL_MAX_S } as const;
/**
 * The help under a marathon goal field, the same words on every tool (December 19, 2026; before, the planner's field
 * and the other goal tools' said it two ways): the three forms most typed. The range is in the field's message.
 */
export const GOAL_HINT = 'Type 4, 345 or 3:59:30';
/** The one message for a goal the planner cannot use, with no plan on show: "Enter a time from 1:30 to 8:00." */
export const GOAL_PROBLEM = timeProblem({ min: PLAN_GOAL_MIN_S, max: PLAN_GOAL_MAX_S, format: fmtGoal, kept: false });
export const EMPTY_GOAL_PROBLEM = GOAL_PROBLEM;

/**
 * A goal from the address or the field: whole seconds from 1:30 to 8:00, else the message to show (and any readable time).
 * Digits alone are the clock they stand for: goal=345 is 3:45 and goal=4 is 4:00 (readTime).
 */
export function readPlanGoal(text: string): { seconds: number | null; read: number | null; problem: string | null } {
  const { seconds, read, problem } = readTime(text, MARATHON_GOAL);
  return { seconds, read, problem: problem === null ? null : GOAL_PROBLEM };
}

/**
 * The published goal nearest to a goal, on the course-goal file's grid (whole minutes), and whether it differs from the
 * goal; null when the goal is more than half a step outside the grid.
 */
export function publishedGoal(seconds: number, range: [number, number], step: number): { minutes: number; rounded: boolean } | null {
  const exact = seconds / 60;
  if (exact < range[0] - step / 2 || exact > range[1] + step / 2) return null;
  const minutes = Math.min(range[1], Math.max(range[0], Math.round(exact / step) * step));
  return { minutes, rounded: Math.abs(minutes * 60 - seconds) >= 1 };
}

/** "Shown for 3:30, the nearest goal we have to 3:32." (December 22, 2026: "Results are published every 5 minutes; showing …") */
export const roundedNote = (minutes: number, seconds: number) => `Shown for ${formatHM(minutes * 60)}, the nearest goal we have to ${fmtGoal(seconds)}.`;

/** Plain words for a course-goal `unavailable[]` reason, as the course chooser prints it. Small finish counts are never printed. */
export function courseGoalReason(reason: string, minEditions: number): string {
  const m = reason.match(/^(\d+) editions? with at least (\d+) finishes at this pace; (\d+) finishes$/);
  if (!m) return reason;
  const [ed, per, n] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (ed === 0) return `No edition had ${per} or more finishes at this pace.`;
  if (ed < minEditions) return `${ed === 1 ? 'Only one edition' : `Only ${ed} editions`} had ${per} or more finishes at this pace${n >= 100 ? ` (${count(n)} finishes)` : ''}; ${minEditions} are needed.`;
  return `${ed} editions had ${per} or more finishes at this pace, but fewer than 100 finishes in all.`;
}

/** A course that has editions in the data but too few for any goal row: the course chooser's wording. */
export const tooFewEditions = (editions: number, minEditions: number) =>
  `${editions === 1 ? 'Only one edition' : `Only ${editions} editions`} passed the data screens; ${minEditions} are needed for any goal.`;

/**
 * The planner's note where its course has terrain splits (the Splits choice is offered): about the results on goal pace
 * only, after "No results on goal pace for {city} at this goal." Their minimum of editions is the course-goal file's
 * `min_editions`, a rule for those results alone, so this note never reads as a rule the terrain splits beside it break.
 */
export function goalPaceNote(result: Extract<CourseGoalResult, { state: 'unavailable' }>, city: string): string {
  return `No results on goal pace for ${city} at this goal. ${result.reason}`;
}

export type CourseGoalResult =
  | { state: 'row'; row: CourseGoalRow; course: CourseContext; minutes: number; rounded: boolean }
  | { state: 'unavailable'; course: CourseContext | null; minutes: number | null; reason: string };

/**
 * What the planner shows for a course and a goal: the course-goal row at the nearest published goal, or why there is
 * none. `screened` is why no edition of the course passed the data screens, for a course the file does not list.
 */
export function courseGoalResult(data: CourseGoal, city: string, seconds: number, screened: string | null): CourseGoalResult {
  const course = data.courses.find((c) => c.city === city) ?? null;
  const published = publishedGoal(seconds, data.goals, data.goal_step_min);
  if (!course) return { state: 'unavailable', course, minutes: published?.minutes ?? null, reason: screened ?? `${city} is not in the course data.` };
  if (!published) {
    return { state: 'unavailable', course, minutes: null, reason: `Course results are published for goals from ${formatHM(data.goals[0] * 60)} to ${formatHM(data.goals[1] * 60)}.` };
  }
  const row = data.rows.find((r) => r.city === city && r.goal === published.minutes);
  if (row) return { state: 'row', row, course, minutes: published.minutes, rounded: published.rounded };
  if (course.editions < data.min_editions) return { state: 'unavailable', course, minutes: published.minutes, reason: tooFewEditions(course.editions, data.min_editions) };
  const gap = data.unavailable.find((u) => u.city === city && u.goal === published.minutes);
  return { state: 'unavailable', course, minutes: published.minutes, reason: gap ? courseGoalReason(gap.reason, data.min_editions) : 'No row is published for this goal.' };
}

/**
 * Finishes on a goal's pace through 20K (the course-goal rows at one published goal, in whole minutes): how many there
 * were, on how many courses, and the share that made the goal, pooled by finishes; for one course, its own row. Null
 * when fewer than 100 finishes are published. The planner's live nugget and lib/nuggets/tools.ts (plan.goal) share it.
 */
export function goalShare(rows: CourseGoalRow[], minutes: number, city: string | null = null): { n: number; under: number; courses: number } | null {
  const at = rows.filter((r) => r.goal === minutes && (city === null || r.city === city));
  const n = at.reduce((sum, r) => sum + r.n, 0);
  if (!at.length || n < 100) return null;
  return { n, under: at.reduce((sum, r) => sum + r.n * r.under, 0) / n, courses: at.length };
}

/** "2016–2019", "2013–2018, 2023": years with consecutive runs collapsed. */
export function yearRuns(years: number[]): string {
  const sorted = [...new Set(years)].sort((a, b) => a - b);
  const runs: string[] = [];
  let start = sorted[0];
  for (let i = 1; i <= sorted.length; i += 1) {
    if (sorted[i] !== sorted[i - 1] + 1) {
      runs.push(start === sorted[i - 1] ? String(start) : `${start}–${sorted[i - 1]}`);
      start = sorted[i];
    }
  }
  return runs.join(', ');
}

/** Why a course has no course-goal rows at all: every edition was screened out (the course chooser's wording). */
export function screenedReason(city: string, screens: CourseGoal['screens']): string {
  const off = (screens?.start_offset ?? []).filter((o) => o.city === city).map((o) => o.year);
  const shifted = (screens?.grid ?? []).filter((g) => g.city === city).map((g) => g.year);
  const parts = [
    off.length ? `start delays inflate the first split in ${yearRuns(off)}` : null,
    shifted.length ? `the mat grid was shifted in ${yearRuns(shifted)}` : null,
  ].filter(Boolean);
  return `No edition passed the data screens${parts.length ? ` (${parts.join('; ')})` : ''}.`;
}

/**
 * Where a goal's share sits among the courses (the planner's data panel, December 18, 2026): every listed course with a
 * row of at least 100 finishes at the published goal, lowest share first, and for a chosen course the share on the other
 * courses of that list pooled by finishes (the tick on the strip). The strip's axis ends on the first whole ten percent
 * at or above the highest share. Null with fewer than two courses, where there is nothing to place the reading among.
 */
export interface GoalSpread { rows: CourseGoalRow[]; top: number; others: { n: number; under: number; courses: number } | null }
export function goalSpread(rows: CourseGoalRow[], listed: Iterable<string>, minutes: number, city: string | null): GoalSpread | null {
  const names = new Set(listed);
  const at = rows.filter((r) => r.goal === minutes && names.has(r.city) && r.n >= 100).sort((a, b) => a.under - b.under || a.city.localeCompare(b.city));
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
export const STRIP_STRIKE = 18 / LINE;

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
export const stripText = (r: { city: string; under: number }) => `${r.city} ${Math.round(r.under * 100)}%`;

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
