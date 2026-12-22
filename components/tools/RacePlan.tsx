'use client';

import dynamic from 'next/dynamic';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { UnitLink as Link, useUnits } from '@/components/UnitsProvider';
import AsRunTable, { AsRunNote, MatName } from '@/components/tools/AsRunTable';
import { EvidenceTag, SlowdownTerm } from '@/components/tools/EvidenceTag';
import GoalField from '@/components/tools/GoalField';
import PaceBandStrip from '@/components/tools/PaceBandStrip';
import StretchTables from '@/components/tools/StretchTables';
import { Choice, CopyLink } from '@/components/tools/ui';
import { useQueryState } from '@/components/tools/useQueryState';
import Arrow from '@/components/ui/Arrow';
import BigNumber from '@/components/ui/BigNumber';
import Values from '@/components/ui/Values';
import { loadInsight } from '@/lib/insights';
import { loadShard, type CourseGoal, type PaceBandIndex, type PaceBandShard } from '@/lib/tools/data';
import { bandChoice, bandMinute, bandRows, bandView, cardMats, climbParts, climbs, climbsLine, matRows, tidyChoice, unitSplits, type BandMode } from '@/lib/tools/terrain-band';
import { MARATHON_KM, perUnit } from '@/lib/tools/pace';
import { PACE_BAND_INDEX, cellOf, fmtGoal, fmtPace, paceBandShardPath, type PaceBandCell } from '@/lib/tools/pace-band-data';
import { COURSE_GOAL_FILE, PLAN_GOAL_MAX_S, PLAN_GOAL_MIN_S, courseGoalResult, goalPaceNote, goalShare, goalSpread, publishedGoal, readPlanGoal, roundedNote, type GoalSpread } from '@/lib/tools/plan';
import { groundNet, groundSliver, lineClock, linePace, matLines, netLabel, paceCardModel, unitLines, type SplitLine } from '@/lib/tools/plan-splits';
import type { CourseOutline } from '@/lib/tools/course-outline';
import type { NoTerrainWhy, TerrainCourse, TerrainStrip } from '@/lib/tools/terrain-data';
import { PLAN_PACES_LABEL, stretchesTitle, stripPaces, tidyPaces } from '@/lib/tools/stretch-paces';
import { saveMyRace } from '@/lib/tools/my-race';
import { formatDuration, formatHM } from '@/lib/tools/time';
import { KM_PER_MILE, type UnitSystem } from '@/lib/units';
import { count } from '@/lib/viz/format';

/** The pace card's panel and its canvas code load when the visitor first asks for the card, never with the page. */
const PaceCardSheet = dynamic(() => import('@/components/tools/PaceCardSheet'), { ssr: false });

/** A course the planner offers, with the tools and pages that publish it (read from their index files at build time). */
export interface PlanCourse {
  slug: string;
  city: string;
  /** Why no edition of this course passed the data screens, when none did; it then has no course-goal rows. */
  screened: string | null;
  /** The pace band, the race-day projector and the weather match publish this course. */
  band: boolean; projector: boolean; weather: boolean;
  /** The course's terrain splits (tools/course-terrain.json, read at build time), or null where it has none. */
  terrain: TerrainCourse | null;
  /** Why a course has no terrain splits; null on a terrain course, or for every course when the file is not in the build. */
  why: NoTerrainWhy | null;
  /** /courses/<slug> exists. */
  page: boolean;
}


/**
 * The address: the course, the goal, the band's mode (`pace=even` only; terrain, the default where a course has it, stays
 * out) and each stretch's pace on the strips (`paces=1` only; off, the default, stays out).
 */
const DEFAULTS = { course: 'all', goal: '4:00', pace: '', paces: '' };
/** The pace band's observed goals, before its index loads (whole minutes). */
const BAND_GOALS_FALLBACK: [number, number] = [150, 390];

const clampGoal = (s: number) => Math.min(PLAN_GOAL_MAX_S, Math.max(PLAN_GOAL_MIN_S, s));
/** The loader's own neutral message ("could not be loaded" / "could not be verified"); a browser network error reads as the first. */
const errorText = (e: unknown) => (e instanceof Error && e.message.startsWith('This data') ? e.message : 'This data could not be loaded. Check the connection and try again.');

/** One verified insights file. `retry` loads it again (loadInsight drops a failed request from its cache). */
function useInsight<T>(path: string, sha: string | null) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ data: T | null; error: string | null }>({ data: null, error: null });
  useEffect(() => {
    if (!sha) return;
    let live = true;
    loadInsight<T>(path, sha).then((data) => { if (live) setState({ data, error: null }); }, (e: unknown) => { if (live) setState({ data: null, error: errorText(e) }); });
    return () => { live = false; };
  }, [path, sha, attempt]);
  const retry = useCallback(() => { setState({ data: null, error: null }); setAttempt((a) => a + 1); }, []);
  return { ...state, retry };
}

/** One verified pace-band shard listed in the index, or nothing when the index does not list it. */
function useShard(index: PaceBandIndex | null, path: string | null) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ path: string; data: PaceBandShard | null; error: string | null } | null>(null);
  const listed = Boolean(path && index?.shards?.[path]);
  useEffect(() => {
    if (!index || !path || !listed) return;
    let live = true;
    loadShard<PaceBandShard>(index, path).then((data) => { if (live) setState({ path, data, error: null }); }, (e: unknown) => { if (live) setState({ path, data: null, error: errorText(e) }); });
    return () => { live = false; };
  }, [index, path, listed, attempt]);
  const retry = useCallback(() => { setState(null); setAttempt((a) => a + 1); }, []);
  const current = state && state.path === path ? state : null;
  return { listed, data: current?.data ?? null, error: current?.error ?? null, loading: listed && !current, retry };
}

/** The pace band's groups for the course (or all courses), all recorded genders, in the goal's window: the As run fold's medians. */
interface Observed { all: PaceBandCell; held: PaceBandCell | null; slow: PaceBandCell | null; lo: number; hi: number; minute: number }

/**
 * Every official mat's time on the band, for the printed plan: on terrain, each mat's terrain-split time beside its
 * even-pace time (matRows); at even pace, the visitor's own times alone. The observed medians are never in this table:
 * they are in the As run fold (AsRunTable). Exported for scripts/verify-tools.cjs, which renders both.
 */
export function MatTable({ goal, units, terrain }: { goal: number; units: UnitSystem; terrain: TerrainCourse | null }) {
  const mats = matRows(goal, terrain);
  if (terrain) {
    return (
      <table className="tool-table plan-mat-table">
        <caption className="sr-only">Terrain-split elapsed time for your goal at each official mat (published research), beside the even-pace time</caption>
        <thead><tr><th scope="col">Mat</th><th scope="col">Terrain</th><th scope="col">Even pace</th></tr></thead>
        <tbody>
          {mats.map((m, i) => (
            <tr key={m.km} className={i === 8 ? 'is-finish' : undefined}>
              <th scope="row"><MatName km={m.km} units={units} /></th>
              <td>{formatDuration(m.terrain!)}</td>
              <td>{formatDuration(m.even)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  return (
    <table className="tool-table plan-mat-table">
      <caption className="sr-only">Even-pace elapsed time for your goal at each official mat</caption>
      <thead><tr><th scope="col">Mat</th><th scope="col">Your plan</th></tr></thead>
      <tbody>
        {mats.map((m, i) => (
          <tr key={m.km} className={i === 8 ? 'is-finish' : undefined}>
            <th scope="row"><MatName km={m.km} units={units} /></th>
            <td>{formatDuration(m.even)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The splits table's two lists: the timing mats, or every mile (every km on a km page). */
export type SplitsView = 'mats' | 'units';

/**
 * The splits (the site-ten spec, section 2): one row per timing mat, or per mile, with the clock to see there and the
 * pace of the stretch that ends at it; on a course with a corrected route profile, the ground under that stretch as a
 * sliver on the course's one vertical scale, with its net climb as text. Halfway is a clock only. The rows are the
 * band's own (lib/tools/plan-splits.ts), the same on terrain and at even pace, so switching the basis changes figures,
 * never the table's height. Exported for scripts/verify-tools.cjs, which renders it.
 */
export function SplitsTable({ goal, units, terrain, strip, view, place }: {
  goal: number; units: UnitSystem; terrain: TerrainCourse | null; strip: TerrainStrip | null; view: SplitsView; place: string;
}) {
  const lines: SplitLine[] = view === 'mats' ? matLines(goal, terrain) : unitLines(goal, terrain, units);
  const first = view === 'mats' ? 'Mat' : units === 'mi' ? 'Mile' : 'Km';
  return (
    <table className={`plan-splits-table${strip ? ' has-ground' : ''}`}>
      <caption className="sr-only">Splits for a {fmtGoal(goal)} marathon {place}</caption>
      <thead>
        <tr>
          <th scope="col">{first}</th>
          {strip ? <th scope="col" className="is-ground">Ground</th> : null}
          <th scope="col">Pace /{units}</th>
          <th scope="col">Clock</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((l) => {
          const sliver = strip && l.fromKm !== null ? groundSliver(strip, l.fromKm, l.km, 100, 22) : null;
          return (
            <tr key={l.name} className={l.finish ? 'is-finish' : l.half ? 'is-half' : undefined}>
              <th scope="row">{l.name}</th>
              {strip ? (
                <td className="is-ground">
                  {sliver && l.fromKm !== null ? (
                    <span className="plan-ground">
                      <svg viewBox="0 0 100 22" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                        <path className="a-silhouette" d={sliver.area} />
                        <path className="plan-ground-line" d={sliver.line} vectorEffect="non-scaling-stroke" />
                      </svg>
                      <span>{netLabel(groundNet(strip, l.fromKm, l.km), units)}</span>
                    </span>
                  ) : null}
                </td>
              ) : null}
              <td className="is-pace">{linePace(l, units)}</td>
              <td className="is-clock">{lineClock(l)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

/**
 * Where the share sits among the courses (the site-ten spec, section 2): one axis from 0% to the first ten above the
 * highest course, an open quiet ring per course at its share, and one orange mark, the reading: the chosen course's
 * dot, named over it, or with every course pooled the "All courses" tick. With a course chosen, an ink tick marks the
 * other courses' pooled share, named under the axis; the highest course is named at the right where it has room.
 * Positions are percentages of the line, so the labels keep their size at every width. Exported for verify-tools.
 */
export function GoalStrip({ spread, chosen, pooled, label }: { spread: GoalSpread; chosen: string | null; pooled: number | null; label: string }) {
  const { rows, top, others } = spread;
  const at = (v: number) => `${((Math.min(v, top) / top) * 100).toFixed(2)}%`;
  const mine = chosen ? rows.find((r) => r.city === chosen) ?? null : null;
  const hi = rows[rows.length - 1];
  const reading = mine ? mine.under : pooled;
  // A label near an end is held inside the line: anchored to that end instead of its middle.
  const side = (v: number) => (v / top < 0.2 ? ' is-start' : v / top > 0.8 ? ' is-end' : '');
  // The highest course is named only where its label clears the reading's; "All courses" is the longer label, so it needs more room.
  const hiShown = hi !== mine && (reading === null || (hi.under - reading) / top > (mine ? 0.42 : 0.56));
  const ticks = Array.from({ length: Math.round(top * 10) + 1 }, (_, i) => i / 10);
  return (
    <div className="plan-strip" role="img" aria-label={label}>
      <div className="plan-strip-names" aria-hidden="true">
        {mine ? <b className={`is-reading${side(mine.under)}`} style={{ left: at(mine.under) }}>{mine.city} {pct(mine.under)}</b> : null}
        {!mine && pooled !== null ? <b className={`is-reading${side(pooled)}`} style={{ left: at(pooled) }}>All courses {pct(pooled)}</b> : null}
        {hiShown ? <span className="is-end" style={{ left: at(hi.under) }}>{hi.city} {pct(hi.under)}</span> : null}
      </div>
      <div className="plan-strip-line" aria-hidden="true">
        {ticks.map((v) => <i key={v} className="plan-strip-tick" style={{ left: at(v) }} />)}
        {rows.map((r) => (r === mine ? null : <i key={r.city} className="plan-strip-dot" style={{ left: at(r.under) }} />))}
        {mine && others ? <i className="plan-strip-rest" style={{ left: at(others.under) }} /> : null}
        {!mine && pooled !== null ? <i className="plan-strip-rest is-reading" style={{ left: at(pooled) }} /> : null}
        {mine ? <i className="plan-strip-dot is-reading" style={{ left: at(mine.under) }} /> : null}
      </div>
      <div className="plan-strip-axis" aria-hidden="true">
        {ticks.map((v, i) => <span key={v} className={i === 0 ? 'is-start' : i === ticks.length - 1 ? 'is-end' : undefined} style={{ left: at(v) }}>{pct(v)}</span>)}
      </div>
      {mine && others ? <p className="plan-strip-others" aria-hidden="true"><span className={side(others.under).trim() || undefined} style={{ left: at(others.under) }}>{pct(others.under)} on the other courses</span></p> : null}
    </div>
  );
}

/** A data file that could not be loaded or verified, with a way to load it again. */
function DataProblem({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <div className="tool-state is-error plan-error">
      <p>{error}</p>
      <button type="button" className="btn btn-secondary is-compact" onClick={onRetry}>Try again</button>
    </div>
  );
}

/**
 * The 4:00 reading on every course, read at build from the same verified course-goal file (the page's server component),
 * so the first paint of the data panel holds its figure instead of a placeholder that the loaded data would push down.
 */
export interface PlanExample { minutes: number; tolerance: number; n: number; under: number; courses: number; spread: GoalSpread | null }

/**
 * The race planner (/tools/plan; the site-ten spec, section 2, December 18, 2026): the goal and the course first, the
 * pace they give on one night card on the same phone screen, the basis (course terrain or even pace, where the course
 * has terrain splits), the splits, the two things to take away (the pace card and the wristband), then what finishes on
 * that pace did there (Pace Notes data, under its floors, never a prediction).
 */
export default function RacePlan({ courseGoalSha, paceBandSha, courses, strips = {}, outlines = {}, example = null, how, feedback = null }: {
  courseGoalSha: string | null; paceBandSha: string | null; courses: PlanCourse[];
  /** Each terrain course's corrected route profile (tools/course-terrain.json `strip`), by slug: the ground slivers. */
  strips?: Record<string, TerrainStrip>;
  /** Each course's route outline for the course box, by slug. */
  outlines?: Record<string, CourseOutline>;
  example?: PlanExample | null;
  /** The page's methods anchor, the last line of the As run fold. */
  how?: string;
  /** "Was this useful?", drawn by the page and placed in the closing row beside the two doors. */
  feedback?: ReactNode;
}) {
  const { units } = useUnits();
  const [q, setQuery, ready, fromUrl] = useQueryState(DEFAULTS);
  // A course or a goal the visitor chose here (not the page's example): what "Your race" remembers, below.
  const [chosen, setChosen] = useState(false);
  const setQ = (patch: Partial<typeof DEFAULTS>) => { if ('course' in patch || 'goal' in patch) setChosen(true); setQuery(patch); };

  const { seconds: goal, problem } = readPlanGoal(q.goal);
  // A goal in any form the tools read (345, 3:30:00, 3h30) is kept in the address as H:MM, or H:MM:SS with seconds. Only
  // a goal the planner can use is ever written: the field (TimeField) passes on nothing else, so the address a visitor
  // copies always opens a plan (December 18, 2026; before, a half-typed "4" wrote goal=0:04).
  useEffect(() => {
    if (ready && goal !== null && fmtGoal(goal) !== q.goal) setQuery({ goal: fmtGoal(goal) });
  }, [ready, goal, q.goal, setQuery]);
  const setGoal = (s: number | null) => { if (s !== null) setQ({ goal: fmtGoal(clampGoal(s)) }); };

  const isAll = q.course === 'all' || q.course === '';
  const course = isAll ? null : courses.find((c) => c.slug === q.course) ?? null;
  // Never echo an unknown slug from the address into the copy.
  const unknown = !isAll && !course;
  // "Any course" (December 19, 2026, review round 1): the picker's default names a choice not made, where "All courses"
  // read as a filter; the home form says the same. The data panel's tick stays "All courses": it is every course pooled.
  const place = isAll ? 'Any course' : course?.city ?? 'this course';
  const where = isAll ? 'on all courses' : course ? `in ${course.city}` : 'on this course';

  const goalData = useInsight<CourseGoal>(COURSE_GOAL_FILE, courseGoalSha);
  const bandIndex = useInsight<PaceBandIndex>(PACE_BAND_INDEX, paceBandSha);
  const shardScope = isAll ? 'all' : course?.band ? course.slug : null;
  const shard = useShard(bandIndex.data, shardScope ? paceBandShardPath(shardScope, 'all') : null);

  // "Your race" (lib/tools/my-race.ts): the course and goal planned here are remembered on this device, so the home page
  // and /tools can offer them back. Only a race the visitor chose or opened by its address, never the page's example,
  // and never an unknown course. Nothing is sent anywhere.
  const mine = fromUrl.has('course') || fromUrl.has('goal') || chosen;
  useEffect(() => {
    if (ready && mine && goal !== null && !unknown) saveMyRace({ course: course ? course.slug : 'all', goal: fmtGoal(goal) });
  }, [ready, mine, goal, unknown, course]);

  const pKm = goal === null ? null : goal / MARATHON_KM;
  // The pace band's windows use whole minutes: a goal with seconds uses the minute at or below it, so every finish beat it.
  const minute = goal === null ? null : bandMinute(goal);
  const bandGoals = bandIndex.data?.goals ?? BAND_GOALS_FALLBACK;
  const inBand = minute !== null && minute >= bandGoals[0] && minute <= bandGoals[1];
  const windowS = shard.data?.window_s || 300;
  const all = shard.data && minute !== null && inBand ? cellOf(shard.data.groups.all, minute) : null;
  const observed: Observed | null = shard.data && all && minute !== null ? {
    all, held: cellOf(shard.data.groups.held, minute), slow: cellOf(shard.data.groups.slowdown, minute), lo: minute * 60 - windowS, hi: minute * 60 - 1, minute,
  } : null;

  // The band (owner decision, October 23, 2026): on a course with terrain splits (tools/course-terrain.json, read at
  // build time, lib/tools/terrain-band.ts), the visitor's goal spread over the corrected route at an even effort, unless
  // the visitor chose even pace; on all courses, and on a course without them, even pace. Nothing waits on a file: the
  // terrain is in the page.
  const { mode, banded, offered } = bandView({ terrain: isAll ? null : course?.terrain ?? null, choice: q.pace });
  // A hand-edited `pace` (pace=foo, pace=EVEN) is the default and leaves the address, as does `even` on all courses, where
  // no choice is offered; a choice of even pace on a course stays and carries to the next course, but not through All
  // courses (tidyChoice).
  useEffect(() => {
    if (ready && q.pace !== tidyChoice(q.pace, isAll)) setQuery({ pace: tidyChoice(q.pace, isAll) });
  }, [ready, q.pace, isAll, setQuery]);
  // The basis toggle sits under the card, whose height is the same in both modes, so a press never moves it.
  const chooseBand = (m: BandMode) => setQ({ pace: bandChoice(m) });
  // Each stretch's pace on the wristband strips (owner request, October 29, 2026): `paces=1` stays, any other value
  // leaves the address (tidyPaces); off is never written.
  useEffect(() => {
    if (ready && q.paces !== tidyPaces(q.paces)) setQuery({ paces: tidyPaces(q.paces) });
  }, [ready, q.paces, setQuery]);
  const pacesOn = q.paces === '1';
  // The corrected profile under the splits: the course's own, in either mode (the ground is the same at even pace).
  const strip = !isAll && course?.terrain ? strips[course.slug] ?? null : null;
  const [view, setView] = useState<SplitsView>('mats');

  // The data panel: of finishes on the goal's pace through 20K (the course-goal rows at the nearest published goal), the
  // share that made it, on every course pooled or on the chosen one. Until the file loads, 4:00 on every course reads
  // the build's copy of the same rows.
  const exampleOn = !goalData.data && example !== null && isAll && goal === example.minutes * 60;
  const result = goalData.data && goal !== null && course ? courseGoalResult(goalData.data, course.city, goal, course.screened) : null;
  const published = goalData.data && goal !== null ? publishedGoal(goal, goalData.data.goals, goalData.data.goal_step_min)
    : exampleOn ? { minutes: example!.minutes, rounded: false } : null;
  const share = useMemo(() => {
    if (exampleOn) return { n: example!.n, under: example!.under, courses: example!.courses, minutes: example!.minutes, rounded: false, sd: null as number | null };
    if (!goalData.data || goal === null) return null;
    if (isAll) return published ? { ...goalShare(goalData.data.rows, published.minutes), minutes: published.minutes, rounded: published.rounded, sd: null as number | null } : null;
    if (result?.state === 'row') return { n: result.row.n, under: result.row.under, courses: 1, minutes: result.minutes, rounded: result.rounded, sd: result.row.sd as number | null };
    return null;
  }, [exampleOn, example, goalData.data, goal, isAll, published, result]);
  // The floor (rule 13): under 100 finishes there is no share, and the panel is left out whole.
  const shareOk = share && typeof share.n === 'number' && share.n >= 100 && typeof share.under === 'number' ? share as { n: number; under: number; courses: number; minutes: number; rounded: boolean; sd: number | null } : null;
  // Every listed course's share at the published goal (each with 100 such finishes), and the other courses' pooled.
  const spread = useMemo(() => {
    if (exampleOn) return example!.spread;
    if (!goalData.data || !published) return null;
    return goalSpread(goalData.data.rows, goalData.data.courses.map((c) => c.city), published.minutes, isAll ? null : course?.city ?? null);
  }, [exampleOn, example, goalData.data, published, isAll, course]);
  const pooled = exampleOn ? { under: example!.under } : goalData.data && published ? goalShare(goalData.data.rows, published.minutes) : null;
  // The wristband: the band's rows and the terrain splits' nine mat times, with each stretch's pace when the option is on.
  const rows = useMemo(() => (goal === null ? [] : bandRows(goal, units === 'mi' ? 'mi' : 'km', banded)), [goal, units, banded]);
  const mats = goal !== null && banded ? matRows(goal, banded).map((m) => m.terrain!) : null;
  const climbText = goal !== null && banded ? climbsLine(goal, banded, units) : '';
  const paces = useMemo(() => (goal !== null && pacesOn ? stripPaces(goal, banded, units) : null), [goal, pacesOn, banded, units]);
  // The finishes near the goal as they ran (unscaled), for the As run fold.
  const asRunCaption = observed ? `Median elapsed time at each mat, finishes from ${formatDuration(observed.lo, true)} to ${formatDuration(observed.hi, true)} ${where}` : '';

  // Printing: the wristband strips alone, or the one-page plan (also what the browser's own print command gives).
  const [printMode, setPrintMode] = useState<'plan' | 'strip'>('plan');
  useEffect(() => {
    const reset = () => setPrintMode('plan');
    window.addEventListener('afterprint', reset);
    return () => window.removeEventListener('afterprint', reset);
  }, []);
  const printAs = (as: 'plan' | 'strip') => {
    setPrintMode(as);
    requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
  };
  // The pace card: its panel is loaded on the first press and stays mounted after it.
  const [card, setCard] = useState<'unasked' | 'open' | 'closed'>('unasked');
  const closeCard = useCallback(() => setCard('closed'), []);

  // One always-mounted, visually hidden status line, debounced while typing. The first settled result is not announced.
  const loading = Boolean(courseGoalSha && !goalData.data && !goalData.error && !exampleOn);
  const dataError = goalData.error ?? bandIndex.error ?? shard.error;
  // One "Try again" loads every file that failed (a failed index also stops its shard), so either error box clears both.
  const retry = () => { if (goalData.error) goalData.retry(); if (bandIndex.error) bandIndex.retry(); if (shard.error) shard.retry(); };
  const madeOf100 = shareOk ? Math.round(shareOk.under * 100) : null;
  const shareGoal = shareOk ? formatHM(shareOk.minutes * 60) : null;
  // The group's window, named wherever the group is ("within 2% of 4:00 pace"), as the chapter's reading names it: the
  // checkpoint analysis and the projector say "on 4:00 pace" of groups of their own.
  const tolerance = goalData.data?.tolerance ?? example?.tolerance ?? 0.02;
  // The same words in either mode, as the chapter's card says them: the basis is about the splits, not this group.
  const nearGoal = shareGoal ? `within ${Math.round(tolerance * 100)}% of ${shareGoal} pace` : null;
  // The panel's sentence after its figure: "of 14,799 Boston finishes within 2% of 4:00 pace through 20K made 4:00".
  const leadLine = nearGoal && shareGoal && shareOk ? `of ${count(shareOk.n)} ${isAll ? '' : `${course?.city ?? ''} `}finishes ${nearGoal} through 20K made ${shareGoal}` : null;
  const spreadText = spread && leadLine && madeOf100 !== null
    ? `${madeOf100}% ${leadLine}; course by course, from ${pct(spread.rows[0].under)} in ${spread.rows[0].city} to ${pct(spread.rows[spread.rows.length - 1].under)} in ${spread.rows[spread.rows.length - 1].city}${spread.others ? `; ${pct(spread.others.under)} on the other courses together` : ''}.`
    : null;
  // On terrain the summary names the slowest climb, or that every unit is within 2% of the average when that is so.
  const terrainSummary = () => {
    if (goal === null || pKm === null || !banded) return '';
    const word = units === 'mi' ? 'mile' : 'km';
    const slow = climbs(goal, banded, units);
    const slowest = slow.length ? slow.reduce((a, b) => (b.split > a.split ? b : a)) : null;
    const avg = goal / (MARATHON_KM / (units === 'mi' ? KM_PER_MILE : 1));
    const steady = !slowest && unitSplits(goal, banded, units).every((u) => Math.abs(u.split / avg - 1) <= 0.02);
    const clause = slowest ? `, slowest ${word} ${slowest.n} at ${formatDuration(slowest.split)}` : steady ? `, every ${word} within 2% of it` : '';
    return `${fmtGoal(goal)} goal in ${banded.city}: terrain splits, average ${fmtPace(pKm, units)}${clause}.`;
  };
  const summary = goal === null || pKm === null ? problem : loading ? null : [
    banded ? terrainSummary()
      : `${fmtGoal(goal)} goal${course ? ` in ${course.city}` : ''}: even pace ${fmtPace(pKm, units)}.`,
    shareOk ? `Pace Notes data: ${spreadText ?? `${madeOf100}% ${leadLine}.`}` : '',
    result?.state === 'unavailable' ? 'No course results for this goal.' : '',
    dataError ?? '',
  ].filter(Boolean).join(' ');
  const [status, setStatus] = useState('');
  const announced = useRef<string | null>(null);
  useEffect(() => {
    if (summary === null) return;
    const t = window.setTimeout(() => {
      if (announced.current === null) { announced.current = summary; return; }
      if (summary !== announced.current) { announced.current = summary; setStatus(summary); }
    }, 500);
    return () => window.clearTimeout(t);
  }, [summary]);

  const planned = goal !== null && pKm !== null && minute !== null;
  const unitWord = units === 'mi' ? 'mile' : 'km';
  const other = units === 'mi' ? 'km' : 'mi';
  const city = course?.city ?? null;
  // Why the data panel is missing, when it is: said once, in its place. Where the course has terrain splits (in either
  // mode, so the basis never rewrites it) the note is scoped to the results on goal pace (goalPaceNote), so their own
  // minimum of editions never reads as a rule the terrain splits beside it break.
  const missing = !planned ? null
    : unknown ? 'This link names a course that is not in the data. Choose one above; your splits and pace card still work.'
    : !courseGoalSha ? null
    : goalData.error ? null
    : isAll && goalData.data && !published ? `Results on goal pace are published for goals from ${formatHM(goalData.data.goals[0] * 60)} to ${formatHM(goalData.data.goals[1] * 60)}. Your splits and pace card work for any goal from 1:30 to 8:00.`
    : result?.state === 'unavailable' && goalData.data && offered ? goalPaceNote(result, course?.city ?? 'this course')
    : result?.state === 'unavailable' ? `No results for ${course?.city ?? 'this course'} at this goal. ${result.reason} Your splits and pace card still work.`
    : null;
  const outline = course ? outlines[course.slug] ?? null : null;
  // The wristband's other options (rows, a watch that reads long, the back strip) are the pace band's: the same goal,
  // course and basis, in its own address.
  const bandHref = planned ? `/tools/pace-band?${[`goal=${fmtGoal(goal)}`, course?.band ? `course=${course.slug}` : '', banded || !offered ? '' : 'pace=even', pacesOn ? 'paces=1' : ''].filter(Boolean).join('&')}` : '/tools/pace-band';
  // The two things to take away. On a phone they follow the splits; from 900 px they sit under the basis in the left
  // column, so the block is in the page twice and one is shown (the other is display: none, out of the tab order).
  const actions = (where_: 'is-flow' | 'is-side') => (planned ? (
          <div className={`plan-actions no-print ${where_}`}>
            {/* Opening the card, printing and copying the link are not edits of the plan (.share-bar). */}
            <div className="plan-actions-main tool-share share-bar">
              <button type="button" className="btn btn-primary" aria-haspopup="dialog" onClick={() => setCard('open')}>Save pace card</button>
              <button type="button" className="btn btn-secondary" onClick={() => printAs('strip')}>Print wristband</button>
            </div>
            {/* The wristband's one option sits directly under the button it changes and says so ("On the wristband:"),
                before the note about the other button's picture (December 19, 2026: it read as a setting of the page). */}
            <div className="plan-wristband">
              <label className="tool-check band-paces"><input type="checkbox" checked={pacesOn} onChange={(e) => setQuery({ paces: e.target.checked ? '1' : '' })} /><span>{PLAN_PACES_LABEL}</span></label>
              <Link href={bandHref} className="plan-wristband-more">More wristband options</Link>
            </div>
            <div className="plan-actions-row">
              <p>The pace card is an image for your lock screen.</p>
              <CopyLink />
            </div>
          </div>
  ) : null);
  return (
    <div className="plan-root tool-workspace" data-print={printMode}>
      <p className="sr-only" aria-live="polite">{status}</p>
      {/* The answer, the basis, the splits and the data panel follow the visitor's goal and course: each is .tool-results,
          which recordings leave out (lib/replay-policy.ts), inside the workspace, whose text they mask. */}
      {/* The frame is the container the two-column rule measures (plan.css). */}
      <div className="plan-frame">
      <div className="plan-cols">
        <div className="plan-col">
        <form className="plan-form no-print" onSubmit={(e) => e.preventDefault()} aria-label="Your race">
          <GoalField className="plan-goal" value={goal} onChange={setGoal} result="plan" rejected={goal === null ? q.goal : ''} />
          <label className={`plan-course${outline ? ' has-outline' : ''}`}>
            <span className="sr-only">Course</span>
            {outline ? (
              <svg className="plan-course-outline" viewBox="0 0 40 24" aria-hidden="true" focusable="false">
                <path d={outline.d} />
                <circle cx={outline.end[0]} cy={outline.end[1]} r="2.4" />
              </svg>
            ) : null}
            <select id="plan-course" value={unknown ? q.course : isAll ? 'all' : q.course} onChange={(e) => setQ({ course: e.target.value })}>
              <option value="all">Any course</option>
              {unknown ? <option value={q.course} disabled>Unknown course</option> : null}
              {courses.map((c) => <option key={c.slug} value={c.slug}>{c.city}</option>)}
            </select>
          </label>
        </form>

        <div className="tool-results plan-answer-slot no-print" data-track-section="result">
          {planned ? (
            <section className={`night plan-headline${banded ? ' is-terrain' : ''}`} aria-labelledby="plan-headline-title">
              <div className="plan-headline-top">
                <p className="t-kicker" id="plan-headline-title">{place} · {fmtGoal(goal)}</p>
                <p className="t-kicker">Average pace</p>
              </div>
              <p className="plan-headline-big">
                <span className="plan-headline-figure">{formatDuration(perUnit(pKm, units))}</span>
                <span className="plan-headline-unit"><b>per {unitWord}</b><span>{formatDuration(perUnit(pKm, other))} per {other === 'mi' ? 'mile' : 'km'}</span></span>
              </p>
              <dl className="plan-card-mats">
                {cardMats(goal, banded).map(([k, t]) => (
                  <div key={k}><dt>{k}</dt><dd>{formatDuration(t)}</dd></div>
                ))}
              </dl>
            </section>
          ) : <p className="tool-empty plan-problem">{problem}</p>}
        </div>

        {/* The basis's box is always in the page and empty without a choice (`:empty` hides it), so a recording's outline
            is the same on every course; like the print block below it is a left-out region (.tool-results, rule 18). */}
        {/* The basis: only a course with terrain splits has a choice. Terrain splits are published research, so the
            badge shows while they are on; even pace is the visitor's own division and carries none (rule 16). */}
        <div className="tool-results plan-basis no-print" id="plan-band-choice">
          {planned && offered && city ? (
            <>
            {banded ? <EvidenceTag kind="research" /> : <span className="plan-basis-plain" />}
            <button type="button" className="plan-basis-toggle" onClick={() => chooseBand(banded ? 'even' : 'terrain')}>{banded ? 'Use even pace' : 'Use course terrain'}</button>
            <p>{banded ? <>Paces follow {city}’s hills. The finish stays <span className="nowrap">{formatDuration(goal, true)}</span>.</> : <>Every {unitWord} at the same pace.</>}</p>
            </>
          ) : null}
        </div>

        {actions('is-side')}
        </div>
        <div className="plan-col">
        <div className="tool-results plan-splits-slot no-print" data-track-section="pace-band" hidden={!planned}>
          {planned ? (
            <section className="plan-splits" id="plan-band" aria-labelledby="plan-band-title">
              <div className="plan-splits-head">
                <h2 className="plan-splits-title" id="plan-band-title">Your splits</h2>
                <Choice label="Split list" value={view} onChange={setView} className="plan-view"
                  options={[{ value: 'mats', label: 'Timing mats' }, { value: 'units', label: units === 'mi' ? 'Every mile' : 'Every km' }]} />
              </div>
              <SplitsTable goal={goal} units={units} terrain={banded} strip={strip} view={view} place={where} />
              {/* The slowest miles in a sentence with their unit; with every mile listed above it, the line would repeat the table. */}
              {climbText && view === 'mats' ? <p className="plan-climbs">{climbParts(climbText).map((part, i, all) => <Fragment key={i}>{i ? ' ' : ''}<span className="nowrap">{part}{i < all.length - 1 ? ',' : ''}</span></Fragment>)}</p> : null}
            </section>
          ) : null}
        </div>

        {actions('is-flow')}

        <div className="tool-results plan-data-slot no-print">
          {planned && (missing || goalData.error) ? (
            goalData.error ? <DataProblem error={goalData.error} onRetry={retry} /> : <p className="tool-note plan-unavailable">{missing}</p>
          ) : null}
          {planned && loading ? <p className="tool-state plan-loading" aria-hidden="true">Reading the finishes on your goal’s pace…</p> : null}
          <div data-track-section="comparison" hidden={!planned || !shareOk}>
            {planned && shareOk && madeOf100 !== null && leadLine ? (
              <section className="plan-data plan-comparison" id="plan-comparison" aria-labelledby="plan-comparison-title">
                <EvidenceTag kind="data" />
                <h2 className="plan-data-lead" id="plan-comparison-title">
                  <BigNumber value={String(madeOf100)} unit="%" sr={`${madeOf100} percent`} size="l" />
                  <span className="tool-lead-line">{leadLine}.</span>
                </h2>
                {spread ? <GoalStrip spread={spread} chosen={isAll ? null : city} pooled={pooled?.under ?? null} label={spreadText ?? ''} /> : null}
                {shareOk.rounded && goalData.data ? <p className="tool-note">{roundedNote(shareOk.minutes, goal, goalData.data.goal_step_min)}</p> : null}
                {/* The share is pooled over the finishes; the slowdown share is the file's average of editions, and says so. */}
                <p className="plan-data-after">
                  {shareOk.sd !== null ? <>In an average edition, {pct(shareOk.sd)} of them had a <SlowdownTerm />. </> : null}
                  <b>Not a prediction.</b>
                </p>
                {/* How the finishes near the goal ran (Pace Notes data), at the times they ran, never scaled to the goal
                    and never a band: in a fold of this panel, under the forewarning (rule 16). */}
                {observed ? (
                  <Values id="plan-asrun-values" how={how} count={10} label="Table" name={`clock times of ${isAll ? '' : `${city} `}finishes near ${fmtGoal(goal)}`} className="plan-asrun"
                    caption={<>{asRunCaption}. <AsRunNote sd={observed.all.sd} /></>}>
                    <AsRunTable cells={{ all: observed.all, held: observed.held, slow: observed.slow }} units={units} />
                  </Values>
                ) : null}
              </section>
            ) : null}
          </div>
          {planned && dataError && !goalData.error ? <DataProblem error={dataError} onRetry={retry} /> : null}
        </div>
        </div>
      </div>

      {/* The page's end: the two doors that follow from a plan, the way back to every tool, then "Was this useful?", the
          one order every page ends in (December 22, 2026). The planner is a tool, not a chapter read to its end, so it has no finish card and no
          previous chapter. The doors carry the goal and the course, so they sit in a left-out region (rule 18). */}
      <div className="plan-end no-print" data-not-edit="" data-track-section="related">
        <nav className="tool-results plan-doors" aria-label="After your plan">
          <Link href={planned ? `/tools/compare?t=${fmtGoal(goal)}` : '/tools/compare'}>{planned ? `Compare a ${fmtGoal(goal)} finish` : 'Compare your finish'}<Arrow /></Link>
          {course?.page ? <Link href={`/courses/${course.slug}`}>See the {course.city} course<Arrow /></Link> : <Link href="/courses">See the courses<Arrow /></Link>}
        </nav>
        <p className="chapter-end-links"><Link href="/tools" className="chapter-prev"><Arrow dir="left" /><span>All tools</span></Link></p>
        {feedback}
      </div>
      </div>

      {/* Paper: the wristband strips alone ("Print wristband"), or the one-page plan the browser's own print command
          gives: its header, the strips, every mat, the finishes as run and the sources, each named. */}
      {planned ? (
        <div className="tool-results print-only">
        <div className="plan-print print-only">
          <div className="plan-print-head">
            <p className="plan-print-kicker">Pace Notes · race plan</p>
            <p className="plan-print-title">{place} · {fmtGoal(goal)} goal</p>
            <p>{banded ? <>Terrain splits (Published research): {fmtGoal(goal)} over the {banded.city} route at an even effort, average {fmtPace(pKm, units)}.</>
              : <>Even pace {fmtPace(pKm, units)} · {fmtPace(pKm, units === 'mi' ? 'km' : 'mi')}.</>} Cut the strips out along the dashed lines.</p>
          </div>
          <div className="plan-print-strips">
            <PaceBandStrip goal={goal} pKm={pKm} units={units} rows={rows} interval={units === 'mi' ? 'mi' : 'km'} overrun={0} place={place} genderWord=""
              profile={null} showBack={false} waiting={false} mats={mats} terrain={Boolean(banded)} paces={paces} />
          </div>
          <div className="plan-print-mats">
            <MatTable goal={goal} units={units} terrain={banded} />
            {observed ? (
              <div className="plan-print-asrun">
                <p className="plan-print-asrun-title">As run near {fmtGoal(goal)} {where} · Pace Notes data</p>
                <p className="plan-print-asrun-note"><AsRunNote sd={observed.all.sd} /></p>
                <AsRunTable cells={{ all: observed.all, held: observed.held, slow: observed.slow }} units={units} short />
              </div>
            ) : null}
          </div>
          {/* Each source the printed page holds is named: the terrain splits (published research) and the as-run table (Pace Notes data). */}
          <p className="plan-print-source">{banded ? 'Terrain splits from published research' : observed ? 'Your plan' : 'Your race plan'}{observed ? ' · As run from Pace Notes data' : ''} · splithappens.run/tools/plan</p>
          {/* With the option on, the printed plan adds every stretch's time and pace, on a page of its own. */}
          {pacesOn ? (
            <div className="plan-print-stretches">
              <p className="plan-print-stretches-title">{stretchesTitle(units)} · {fmtGoal(goal)} · {place}{banded ? ' · terrain splits from published research' : ''}</p>
              <StretchTables goal={goal} terrain={banded} units={units} />
            </div>
          ) : null}
        </div>
        </div>
      ) : null}

      {/* Opening, closing and saving the card change nothing in the plan: none of it is an edit. */}
      {planned && card !== 'unasked' ? (
        <div data-not-edit="">
          <PaceCardSheet open={card === 'open'} onClose={closeCard} model={paceCardModel(goal, banded, city, units)} kicker={`Plan a race · ${place} · ${fmtGoal(goal)}`} />
        </div>
      ) : null}
    </div>
  );
}
