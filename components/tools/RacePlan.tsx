'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { UnitLink as Link, useUnits } from '@/components/UnitsProvider';
import AsRunTable, { MatName } from '@/components/tools/AsRunTable';
import { EvidenceTag, SlowdownTerm } from '@/components/tools/EvidenceTag';
import GoalField from '@/components/tools/GoalField';
import PaceBandStrip from '@/components/tools/PaceBandStrip';
import { usePrint } from '@/components/share/usePrint';
import { Choice, CopyLink } from '@/components/tools/ui';
import { useQueryState } from '@/components/tools/useQueryState';
import { useEarlyEntry } from '@/components/useEarlyEntry';
import Arrow from '@/components/ui/Arrow';
import BigNumber from '@/components/ui/BigNumber';
import Values from '@/components/ui/Values';
import { trackAnalytics } from '@/lib/analytics';
import { loadInsight } from '@/lib/insights';
import { loadShard, type CourseGoal, type PaceBandIndex, type PaceBandShard } from '@/lib/tools/data';
import { bandChoice, bandMinute, bandRows, bandView, cardMats, climbs, matRows, slowestMiles, tidyChoice, unitSplits, type BandMode } from '@/lib/tools/terrain-band';
import { MARATHON_KM, perUnit } from '@/lib/tools/pace';
import { PACE_BAND_INDEX, cellOf, fmtGoal, fmtPace, paceBandShardPath, type PaceBandCell } from '@/lib/tools/pace-band-data';
import { COURSE_GOAL_FILE, PLAN_GOAL_MAX_S, PLAN_GOAL_MIN_S, courseGoalResult, goalPaceNote, goalShare, publishedGoal, readPlanGoal, roundedNote } from '@/lib/tools/plan';
import { goalSpread, stripNumber, stripPlaces, stripSide, stripText, type GoalSpread } from '@/lib/tools/goal-strip';
import { GROUND_BAR_H, groundBar, groundNet, groundSliver, lineClock, linePace, matLines, netLabel, paceCardModel, unitLines, type SplitLine } from '@/lib/tools/plan-splits';
import type { NoTerrainWhy, TerrainCourse, TerrainStrip } from '@/lib/tools/terrain-data';
import { saveMyRace } from '@/lib/tools/my-race';
import { formatDuration, formatHM } from '@/lib/tools/time';
import { KM_PER_MILE, type UnitSystem } from '@/lib/units';
import { count } from '@/lib/viz/format';
import { inRace, raceNoun, shortRace, theRace } from '@/lib/race-names';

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
 * The address: the course, the goal and the band's mode (`pace=even` only; terrain, the default where a course has it,
 * stays out). Until December 22, 2026 it also held `paces=1`, each stretch's pace on the strips: that option is the pace
 * band's alone now (review round 2), one tap away under "Wristband options".
 */
const DEFAULTS = { course: 'all', goal: '4:00', pace: '' };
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
        <thead><tr><th scope="col">Distance</th><th scope="col">Terrain</th><th scope="col">Even pace</th></tr></thead>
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
      <thead><tr><th scope="col">Distance</th><th scope="col">Your plan</th></tr></thead>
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

/** The splits table's two lists: every 5K (the timing mats and halfway), or every mile (every km on a km page). */
export type SplitsView = 'mats' | 'units';

/**
 * The splits (the site-ten spec, section 2): one row per timing mat, or per mile, with the clock to see there and, on a
 * course with terrain splits, the pace of the stretch that ends at it (in either basis, so choosing one never reflows the
 * table). With no such course every stretch runs at the card's pace, so the column is left out and halfway is a row like
 * the others, as in the pace calculator (December 23, 2026, review round 5: one pace stood in nine rows). On a course with a corrected route profile, the ground too: under a 5K
 * stretch its sliver on the course's one vertical scale; for a mile, where a sliver is all but flat, its net climb as a
 * bar up from a centre line, or its net drop as a bar down, every mile on one scale (groundBar). The signed figure
 * stands beside either. Halfway is a clock only. The rows are the band's own (lib/tools/plan-splits.ts). In the mile
 * list the slowest miles, which the sentence over the table names, take the ink. Exported for scripts/verify-tools.cjs.
 */
export function SplitsTable({ goal, units, terrain, strip, view, place }: {
  goal: number; units: UnitSystem; terrain: TerrainCourse | null; strip: TerrainStrip | null; view: SplitsView; place: string;
}) {
  const lines: SplitLine[] = view === 'mats' ? matLines(goal, terrain) : unitLines(goal, terrain, units);
  const first = view === 'mats' ? 'Distance' : units === 'mi' ? 'Mile' : 'Km';
  const paced = strip !== null || terrain !== null;
  const slow = new Set(view === 'units' && terrain ? climbs(goal, terrain, units).map((c) => String(c.n)) : []);
  // The mile list's one scale: its steepest mile, up or down.
  const most = strip && view === 'units' ? Math.max(...lines.map((l) => (l.fromKm === null ? 0 : Math.abs(groundNet(strip, l.fromKm, l.km))))) : 0;
  return (
    <table className={`plan-splits-table is-${view}`}>
      <caption className="sr-only">Splits for a {fmtGoal(goal)} marathon {place}</caption>
      <thead>
        <tr>
          <th scope="col">{first}</th>
          {strip ? <th scope="col" className="is-ground">Ground</th> : null}
          {paced ? <th scope="col">Pace /{units}</th> : null}
          <th scope="col">Clock</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((l) => {
          const net = strip && l.fromKm !== null ? groundNet(strip, l.fromKm, l.km) : null;
          const sliver = strip && l.fromKm !== null && view === 'mats' ? groundSliver(strip, l.fromKm, l.km, 100, 22) : null;
          return (
            <tr key={l.name} className={l.finish ? 'is-finish' : l.half && paced ? 'is-half' : slow.has(l.name) ? 'is-slow' : undefined}>
              <th scope="row">{l.name}{!paced && units === 'mi' && view === 'mats' ? <small>{(l.km / KM_PER_MILE).toFixed(1)} mi</small> : null}</th>
              {strip ? (
                <td className="is-ground">
                  {net !== null ? (
                    <span className="plan-ground">
                      {sliver ? (
                        <svg viewBox="0 0 100 22" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                          <path className="a-silhouette" d={sliver.area} />
                          <path className="plan-ground-line" d={sliver.line} vectorEffect="non-scaling-stroke" />
                        </svg>
                      ) : <svg viewBox={`0 0 44 ${GROUND_BAR_H}`} aria-hidden="true" focusable="false"><path className="plan-ground-bar" d={groundBar(net, most)} /><path className="plan-ground-zero" d={`M0 ${GROUND_BAR_H / 2}H44`} /></svg>}
                      <span>{netLabel(net, units)}</span>
                    </span>
                  ) : null}
                </td>
              ) : null}
              {paced ? <td className="is-pace">{linePace(l, units)}</td> : null}
              <td className="is-clock">{lineClock(l)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** The forewarning over the as-run medians, naming the group: "Of the finishes from 3:55 to 3:59, 24% had a sustained slowdown." */
export function AsRunGroup({ window: from, sd }: { window: string; sd: number | null | undefined }) {
  return typeof sd === 'number' && Number.isFinite(sd) ? <>Of the finishes from {from}, {pct(sd)} had a <SlowdownTerm />.</> : <>Finishes from {from}, slowdowns included.</>;
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

/**
 * Where the share sits among the courses (the site-ten spec, section 2): what is plotted as its title, one axis from 0%
 * to the first ten above the highest course, a quiet dot per course at its share, and one orange mark, the reading: the
 * chosen course's dot, named over it, or with no course chosen the tick of every course pooled. An open ring is the
 * reader's own mark, so no course is one (December 22, 2026, review round 3). Over the line are courses, the lowest and
 * the highest named beside the chosen one (stripPlaces, lib/tools/goal-strip.ts); under it is the pooled share, on a tick that
 * runs down through the axis to its label, every course's or the others' (December 23, 2026: the pooled label stood over
 * the line, where it kept the highest course's name off). An axis number that tick would touch stands beside it, so the
 * scale always has every number (stripNumber; review round 5: the number was left out). Positions are
 * percentages of the line, so the labels keep their size at every width. Exported for verify-tools.
 */
export function GoalStrip({ spread, chosen, pooled, label, goal }: { spread: GoalSpread; chosen: string | null; pooled: number | null; label: string; goal: string }) {
  const { rows, top, others } = spread;
  const at = (v: number) => ({ left: `${((Math.min(v, top) / top) * 100).toFixed(2)}%` });
  const mine = chosen ? rows.find((r) => r.city === chosen) ?? null : null;
  const places = stripPlaces({ spread, chosen: mine?.city ?? null });
  const rest = mine ? others?.under ?? null : pooled;
  const restText = rest === null ? '' : `${pct(rest)} on ${mine ? 'the other' : 'all'} courses`;
  const own = mine ? '' : ' is-reading';
  const ticks = Array.from({ length: Math.round(top * 10) + 1 }, (_, i) => i / 10);
  return (
    <>
    <p className="plan-strip-title" aria-hidden="true">Share that made {goal}, course by course</p>
    <div className="plan-strip" role="img" aria-label={label}>
      <div className={`plan-strip-names${places.names.some((e) => e.up) ? ' has-up' : ''}`} aria-hidden="true">
        {mine ? <b className={`is-reading ${places.side}`} style={at(mine.under)}>{stripText(mine)}</b> : null}
        {places.names.map((e) => <span key={e.city} className={`${e.side}${e.up ? ' is-up' : ''}`} style={at(e.under)}>{stripText(e)}</span>)}
      </div>
      <div className="plan-strip-line" aria-hidden="true">
        {ticks.map((v) => <i key={v} className="plan-strip-tick" style={at(v)} />)}
        {rows.map((r) => (r === mine ? null : <i key={r.city} className="plan-strip-dot" style={at(r.under)} />))}
        {rest !== null ? <i className={`plan-strip-rest${own}`} style={at(rest)} /> : null}
        {mine ? <i className="plan-strip-dot is-reading" style={at(mine.under)} /> : null}
      </div>
      <div className="plan-strip-axis" aria-hidden="true">
        {ticks.map((v) => { const beside = stripNumber(v, rest, top); return <span key={v} className={beside || undefined} style={at(beside ? rest! : v)}>{pct(v)}</span>; })}
      </div>
      {rest !== null ? <p className="plan-strip-others" aria-hidden="true"><span className={`${stripSide(rest / top, restText)}${own}`} style={at(rest)}>{restText}</span></p> : null}
    </div>
    </>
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
export default function RacePlan({ courseGoalSha, paceBandSha, courses, strips = {}, example = null, halfUnder = 0, how, end = null }: {
  courseGoalSha: string | null; paceBandSha: string | null; courses: PlanCourse[];
  /** Each terrain course's corrected route profile (tools/course-terrain.json `strip`), by slug: the ground slivers. */
  strips?: Record<string, TerrainStrip>;
  example?: PlanExample | null;
  /** The first whole minute that any recorded marathon is faster than (the compare family's crowd): a goal under it is a half's. */
  halfUnder?: number;
  /** The page's methods anchor, the last line of the As run fold. */
  how?: string;
  /** The end strip's contents, drawn by the page: the way back to the tools and "Was this useful?". */
  end?: ReactNode;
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
  const courseBox = useRef<HTMLSelectElement>(null);
  useEarlyEntry(courseBox, isAll ? 'all' : q.course, (entry) => setQ({ course: entry }));
  const course = isAll ? null : courses.find((c) => c.slug === q.course) ?? null;
  // Never echo an unknown slug from the address into the copy.
  const unknown = !isAll && !course;
  // With no course chosen the picker reads "Any course" (December 19, 2026) and the plan is any marathon's (December 23,
  // 2026, review round 5: nothing on the page said which distance it plans). The data panel's tick is every course pooled.
  const city = course?.city ?? null, named = theRace(city ?? 'this course');
  const place = isAll ? 'Any marathon' : raceNoun(city ?? 'this course');
  const where = isAll ? 'on all courses' : city ? inRace(city) : 'on this course';

  const goalData = useInsight<CourseGoal>(COURSE_GOAL_FILE, courseGoalSha);
  const bandIndex = useInsight<PaceBandIndex>(PACE_BAND_INDEX, paceBandSha);
  const shardScope = isAll ? 'all' : course?.band ? course.slug : null;
  const shard = useShard(bandIndex.data, shardScope ? paceBandShardPath(shardScope, 'all') : null);

  // "Your race" (lib/tools/my-race.ts): the course and goal planned here are remembered on this device, so the home page
  // and /tools can offer them back. Only a race the visitor chose or opened by its address, never the page's example,
  // and never an unknown course. Nothing is sent anywhere.
  const mine = fromUrl.has('course') || fromUrl.has('goal') || chosen;
  useEffect(() => {
    if (ready && mine && goal !== null && !unknown) saveMyRace({ course: course?.slug ?? 'all', goal: fmtGoal(goal) });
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
  // The corrected profile under the splits: the course's own, in either mode (the ground is the same at even pace).
  const strip = !isAll && course?.terrain ? strips[course.slug] ?? null : null;
  const [view, setView] = useState<SplitsView>('mats');
  const hilly = courses.filter((c) => c.terrain).length;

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
    return goalSpread(goalData.data.rows, goalData.data.courses.map((c) => c.city), published.minutes, city);
  }, [exampleOn, example, goalData.data, published, city]);
  const pooled = exampleOn ? { under: example!.under } : goalData.data && published ? goalShare(goalData.data.rows, published.minutes) : null;
  // The wristband: the band's rows and the terrain splits' nine mat times.
  const rows = useMemo(() => (goal === null ? [] : bandRows(goal, units === 'mi' ? 'mi' : 'km', banded)), [goal, units, banded]);
  const mats = goal !== null && banded ? matRows(goal, banded).map((m) => m.terrain!) : null;
  // The finishes near the goal as they ran (unscaled), for the As run fold: the window's own whole minutes, "3:55 to 3:59".
  const asRunWindow = observed ? `${formatHM(observed.lo)} to ${formatHM(observed.minute * 60 - 60)}` : '';

  // Printing: the wristband strips alone, or the one-page plan (also what the browser's own print command gives).
  const [printMode, setPrintMode] = useState<'plan' | 'strip'>('plan');
  useEffect(() => {
    const reset = () => setPrintMode('plan');
    window.addEventListener('afterprint', reset);
    return () => window.removeEventListener('afterprint', reset);
  }, []);
  const { print, blocked } = usePrint();
  const printAs = (as: 'plan' | 'strip') => {
    setPrintMode(as);
    // Where no print view opens, no afterprint follows either, so the plan is put back here.
    requestAnimationFrame(() => requestAnimationFrame(() => { void print().then((opened) => { if (!opened) setPrintMode('plan'); }); }));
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
  // The panel's sentence after its figure: "of 14,799 Boston finishes that were on 4:00 pace through 20K went on to make
  // 4:00" (December 22, 2026, review round 2: "within 2% of 4:00 pace through 20K made 4:00" took two readings). What
  // "on 4:00 pace" takes in, 5–20 km within 2% of it, is a definition, so it is on /methodology#tools-plan (rule 15).
  const leadLine = shareGoal && shareOk ? `of ${count(shareOk.n)} ${city ? `${raceNoun(city)} ` : ''}finishes that were on ${shareGoal} pace through 20K went on to make ${shareGoal}` : null;
  const spreadText = spread && leadLine && madeOf100 !== null
    ? `${madeOf100}% ${leadLine}; course by course, from ${[spread.rows[0], spread.rows[spread.rows.length - 1]].map((r) => `${pct(r.under)} ${inRace(r.city)}`).join(' to ')}${spread.others ? `; ${pct(spread.others.under)} on the other courses together` : ''}.`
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
    return `${fmtGoal(goal)} goal ${where}: terrain splits, average ${fmtPace(pKm, units)}${clause}.`;
  };
  const summary = goal === null || pKm === null ? problem : loading ? null : [
    banded ? terrainSummary()
      : `${fmtGoal(goal)} goal${city ? ` ${where}` : ''}: even pace ${fmtPace(pKm, units)}.`,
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
  // Why the data panel is missing, when it is: said once, in its place. Where the course has terrain splits (in either
  // mode, so the basis never rewrites it) the note is scoped to the results on goal pace (goalPaceNote), so their own
  // minimum of editions never reads as a rule the terrain splits beside it break.
  const missing = !planned ? null
    : unknown ? 'This link names a course that is not in the data. Choose one above; your splits and pace card still work.'
    : !courseGoalSha ? null
    : goalData.error ? null
    : isAll && goalData.data && !published ? `Results on goal pace are published for goals from ${formatHM(goalData.data.goals[0] * 60)} to ${formatHM(goalData.data.goals[1] * 60)}. Your splits and pace card work for any goal from 1:30 to 8:00.`
    : result?.state === 'unavailable' && goalData.data && offered ? goalPaceNote(result, named)
    : result?.state === 'unavailable' ? `No results for ${named} at this goal. ${result.reason} Your splits and pace card still work.`
    : null;
  // The wristband's other options (rows, a watch that reads long, the back strip) are the pace band's: the same goal,
  // course and basis, in its own address.
  const bandHref = planned ? `/tools/pace-band?${[`goal=${fmtGoal(goal)}`, course?.band ? `course=${course.slug}` : '', banded || !offered ? '' : 'pace=even'].filter(Boolean).join('&')}` : '/tools/pace-band';
  // The two things to take away and the link, once, straight after the answer they hold (December 22, 2026, review round
  // 3): the card's button with what the card is for under it, at every width; on a phone the other two are one line of
  // text actions, from 900 px the wristband is a button beside the card's (plan.css). None of
  // the three is an edit of the plan (.share-bar). The wristband's options stand under the splits.
  const actions = planned ? (
    <div className="plan-actions tool-share share-bar no-print">
      <button type="button" className="btn btn-primary" aria-haspopup="dialog" aria-describedby="plan-card-hint" onClick={() => { trackAnalytics('pace_card_opened', {}); setCard('open'); }}>Save pace card</button>
      <button type="button" className="btn btn-secondary plan-print-band" onClick={() => printAs('strip')}>Print wristband</button>
      <p id="plan-card-hint">An image for your lock screen</p>
      <CopyLink />
      {blocked}
    </div>
  ) : null;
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
          <GoalField className="plan-goal" label="Marathon goal time" value={goal} onChange={setGoal} result="plan" rejected={goal === null ? q.goal : ''} />
          {/* A time no recorded marathon has beaten is a half's: the way to the half's own chart, as on /tools/compare. Its box is always in the page. */}
          <div className="tool-results plan-half-note">{minute !== null && minute < halfUnder ? <p>Running a half? <Link href="/tools/half-marathon-pace-chart">See the half marathon pace chart</Link></p> : null}</div>
          <label className="plan-course">
            <span>Course</span>
            <select id="plan-course" ref={courseBox} value={isAll ? 'all' : q.course} onChange={(e) => setQ({ course: e.target.value })}>
              <option value="all">Any course</option>
              {unknown ? <option value={q.course} disabled>Unknown course</option> : null}
              {/* The two kinds of course, each under its name, so the line below the box can be acted on (December 23, 2026). */}
              {[true, false].map((t) => <optgroup key={String(t)} label={t ? 'Paces follow the hills' : 'Even pace'}>{courses.filter((c) => Boolean(c.terrain) === t).map((c) => <option key={c.slug} value={c.slug}>{shortRace(c.city)}</option>)}</optgroup>)}
            </select>
          </label>
          {/* What choosing a course can add, until one is chosen: it promises hills on the courses with a checked route
              alone, and counts them. Its box is always in the page (`:empty` hides it) and left out of recordings, like the basis's. */}
          <div className="tool-results plan-course-note">{isAll && hilly ? <p>On {hilly} of the {courses.length} courses your paces follow the hills. Pick one to see them.</p> : null}</div>
        </form>

        <div className="tool-results plan-answer-slot no-print" data-track-section="result">
          {planned ? (
            <section className={`night plan-headline${banded ? ' is-terrain' : ''}`} aria-labelledby="plan-headline-title">
              <div className="plan-headline-top">
                {/* A long course name shortens; the goal after it never does. */}
                <p className="t-kicker" id="plan-headline-title"><span>{city ? shortRace(city) : place}</span> <span>· {fmtGoal(goal)}</span></p>
                <p className="t-kicker">Average pace</p>
              </div>
              <p className="plan-headline-big">
                <span className="plan-headline-figure">{formatDuration(perUnit(pKm, units))}</span>
                <span className="plan-headline-unit"><b>per {unitWord}</b> <span>{formatDuration(perUnit(pKm, other))} per {other === 'mi' ? 'mile' : 'km'}</span></span>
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
            {/* At even pace its one sentence takes the badge's place, and the terrain's line keeps its room unseen, so the
                buttons under it never move (December 23, 2026, review round 5). */}
            {banded ? <EvidenceTag kind="research" /> : <p className="plan-basis-plain">Every {unitWord} at the same pace.</p>}
            <button type="button" className="plan-basis-toggle" onClick={() => chooseBand(banded ? 'even' : 'terrain')}>{banded ? 'Use even pace' : 'Use course terrain'}</button>
            <p className={`plan-basis-line${banded ? '' : ' is-held'}`} aria-hidden={banded ? undefined : true}>Paces follow {named}’s hills. <span className="nowrap">The finish stays {formatDuration(goal, true)}.</span></p>
            </>
          ) : null}
        </div>

        {actions}
        </div>
        <div className="plan-col">
        <div className="tool-results plan-splits-slot no-print" data-track-section="pace-band" hidden={!planned}>
          {planned ? (
            <section className="plan-splits" id="plan-band" aria-labelledby="plan-band-title">
              <div className="plan-splits-head">
                <h2 className="plan-splits-title" id="plan-band-title">Your splits</h2>
                <Choice label="Split list" value={view} onChange={setView} className="plan-view"
                  options={[{ value: 'mats', label: 'Every 5K' }, { value: 'units', label: units === 'mi' ? 'Every mile' : 'Every km' }]} />
              </div>
              {/* Over the mile list on terrain, the slowest mile, then the next: the rows it names are the ones in ink. */}
              {banded && view === 'units' ? <p className="plan-splits-lead">{slowestMiles(goal, banded, units).map((part, i) => (i % 2 ? <span key={i} className="nowrap">{part}</span> : part))}</p> : null}
              <SplitsTable goal={goal} units={units} terrain={banded} strip={strip} view={view} place={where} />
              <Link href={bandHref} className="plan-wristband-more">Wristband options<Arrow /></Link>
            </section>
          ) : null}
        </div>

        </div>
        </div>
        {/* Under both columns, outside their grid: the first column is sticky there and stops where the splits end
            (December 23, 2026, review round 5: inside the grid it slid over this panel). The reading at the left, the courses
            at the right, the fold across both. */}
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
                {shareOk.rounded ? <p className="tool-note plan-data-rounded">{roundedNote(shareOk.minutes, goal)}</p> : null}
                {/* The share is pooled over the finishes; the slowdown share is the file's average of editions, and says so. */}
                <p className="plan-data-after">{shareOk.sd !== null ? <>In an average year, {pct(shareOk.sd)} of them had a <SlowdownTerm />. </> : null}<b className="nowrap">Not a prediction.</b></p>
                {spread && shareGoal ? <div className="plan-data-courses"><GoalStrip spread={spread} chosen={city} pooled={pooled?.under ?? null} label={spreadText ?? ''} goal={shareGoal} /></div> : null}
                {/* How the finishes near the goal ran (Pace Notes data), at the times they ran, never scaled to the goal
                    and never a band: in a fold of this panel, under the forewarning (rule 16), which names this group:
                    it is not the panel's own (December 22, 2026: "24%" sat near the panel's "31%" with no group). */}
                {observed ? (
                  <Values id="plan-asrun-values" how={how} label={`How ${asRunWindow} finishers ran${city ? ` ${named}` : ''}`} className="plan-asrun"
                    caption={<><AsRunGroup window={asRunWindow} sd={observed.all.sd} /> The clock at each distance is the median. Observed, not a plan.</>}>
                    <AsRunTable cells={{ all: observed.all, held: observed.held, slow: observed.slow }} units={units} />
                  </Values>
                ) : null}
              </section>
            ) : null}
          </div>
          {planned && dataError && !goalData.error ? <DataProblem error={dataError} onRetry={retry} /> : null}
        </div>

      {/* The page's end, in the shape every page ends in (next-card.css): the two doors that follow from a plan as ruled
          rows, then the end strip with the way back at the left and "Was this useful?" at the right (December 22, 2026,
          review round 3), both drawn by the page (`end`). The strip is written out, not EndStrip: that would bring the feedback's code into this one's
          bundle. The doors carry the goal and the course, so they sit in a left-out region (rule 18). */}
      <div className="chapter-end plan-end no-print" data-not-edit="" data-track-section="related">
        <nav className="tool-results plan-doors" aria-label="After your plan">
          <Link className="next-door" href={planned ? `/tools/compare?t=${fmtGoal(goal)}` : '/tools/compare'}><span className="next-door-title">{planned ? `Compare a ${fmtGoal(goal)} finish` : 'Compare your finish'}</span><Arrow /></Link>
          <Link className="next-door" href={course?.page ? `/courses/${course.slug}` : '/courses'}><span className="next-door-title">{course?.page ? `See the ${place} course` : 'See the courses'}</span><Arrow /></Link>
        </nav>
        <div className="end-strip">{end}</div>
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
            <p>{banded ? <>Terrain splits (Published research): {fmtGoal(goal)} over the {place} route at an even effort, average {fmtPace(pKm, units)}.</>
              : <>Even pace {fmtPace(pKm, units)} · {fmtPace(pKm, units === 'mi' ? 'km' : 'mi')}.</>} Cut the strips out along the dashed lines.</p>
          </div>
          <div className="plan-print-strips">
            <PaceBandStrip goal={goal} pKm={pKm} units={units} rows={rows} interval={units === 'mi' ? 'mi' : 'km'} overrun={0} place={place} genderWord=""
              profile={null} showBack={false} waiting={false} mats={mats} terrain={Boolean(banded)} city={city} />
          </div>
          <div className="plan-print-mats">
            <MatTable goal={goal} units={units} terrain={banded} />
            {observed ? (
              <div className="plan-print-asrun">
                <p className="plan-print-asrun-title">As run near {fmtGoal(goal)} {where} · Pace Notes data</p>
                <p className="plan-print-asrun-note"><AsRunGroup window={asRunWindow} sd={observed.all.sd} /> Observed, not a plan.</p>
                <AsRunTable cells={{ all: observed.all, held: observed.held, slow: observed.slow }} units={units} short />
              </div>
            ) : null}
          </div>
          {/* Each source the printed page holds is named: the terrain splits (published research) and the as-run table (Pace Notes data). */}
          <p className="plan-print-source">{banded ? 'Terrain splits from published research' : observed ? 'Your plan' : 'Your race plan'}{observed ? ' · As run from Pace Notes data' : ''} · splithappens.run/tools/plan</p>
        </div>
        </div>
      ) : null}

      {/* Opening, closing and saving the card change nothing in the plan: none of it is an edit. */}
      {planned && card !== 'unasked' ? (
        <div data-not-edit="">
          <PaceCardSheet open={card === 'open'} onClose={closeCard} model={paceCardModel(goal, banded, city, units)} />
        </div>
      ) : null}
    </div>
  );
}
