/**
 * The home page's figures (server only; the site-ten spec, section 1). Every number the page prints is computed here
 * from a data file, and scripts/verify-home.cjs recounts each one from the raw files with its own code:
 *
 * - the count in the dek: the eligible finishes of the site.totals nugget;
 * - the pace in the button: an even pace for the example goal over the marathon distance;
 * - the "Plan a race" row: the same pace, in the visitor's units ("9:09 per mile for 4:00"; December 22, 2026, review
 *   round 3: it counted the 28 courses the form offers, three rows over the 63 races the Courses row then gave, and nothing
 *   said why the two differ);
 * - the "Find a runner" row: the year of the earliest race the name search holds, over "first year of results"
 *   (runners/editions.json.gz; December 22, 2026: the row repeated the count of the title and the dek; December 23, 2026,
 *   review round 4: "since 1972" over "race results" read back to front; round 5: over "earliest results" the bare year read as a count);
 * - "finish after 4:00": one minus the finishes in the minutes before that goal (finish-times.json, one-minute bins),
 *   over every eligible finish;
 * - the marathons /courses lists (the race directory, public/data/races/summary.json): the count its search box gives on
 *   its first screen, "804 marathons", and the menu's Courses row (December 23, 2026, review round 5: the row said 63 races,
 *   those with a page of their own, a number a visitor who followed it never saw)
 *   and the chapters (lib/chapters.ts);
 * - the finding: chart 1 of the catalog, its ratio and its own bars, shown only while the chart's guard holds;
 * - the replay's still: the edition and the moment of the replay.back nugget (the first finish, and how far the back of
 *   the whole field had come).
 */
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { CHAPTERS } from '@/lib/chapters';
import { CATALOG, readChart } from '@/lib/charts-server';
import { chartWords } from '@/lib/charts/registry';
import { THEME_NAMES } from '@/lib/charts/types';
import { displayCity } from '@/lib/course-page';
import { insightFileVersion, readInsight } from '@/lib/insights-server';
import type { ReplayIndex } from '@/lib/insights';
import { getNugget } from '@/lib/nuggets';
import { raceSummary } from '@/lib/races-server';
import { decodeEditions, type EditionsFile } from '@/lib/runner-search';
import { GOAL_HINT, PLAN_GOAL_MAX_S, PLAN_GOAL_MIN_S } from '@/lib/tools/plan';
import { KM_PER_MILE, MARATHON_KM, type UnitSystem } from '@/lib/units';

/** The example goal the page opens on, in seconds: the planner's own example (4:00). */
export const HOME_GOAL_S = 4 * 3600;

const two = (n: number) => String(n).padStart(2, '0');
/** 14400 → "4:00"; 13500 → "3:45". Whole minutes only. */
export const goalLabel = (seconds: number) => `${Math.floor(seconds / 3600)}:${two(Math.round((seconds % 3600) / 60))}`;
/** An even pace for a marathon goal, "9:09" (per mile) or "5:41" (per km): the seconds rounded once. */
export function evenPace(goalSeconds: number, units: UnitSystem): string {
  const s = Math.round((goalSeconds / MARATHON_KM) * (units === 'mi' ? KM_PER_MILE : 1));
  return `${Math.floor(s / 60)}:${two(s % 60)}`;
}

/**
 * The home form's words for a goal it does not send, each led by its reason (December 23, 2026, review round 4: one
 * sentence held both, so 1:00, a time it had read, was told how to type a time): a time it read outside the planner's
 * range ("Goals run from 1:30 to 8:00."), and text it cannot read as a time (the planner's hint, "Type a time like 3:45 or 345.").
 */
export const HOME_GOAL_PROBLEMS = {
  range: `Goals run from ${goalLabel(PLAN_GOAL_MIN_S)} to ${goalLabel(PLAN_GOAL_MAX_S)}.`,
  unread: `${GOAL_HINT}.`,
} as const;

export type HomeFinding = {
  number: number; total: number; theme: string; href: string;
  /** "1.73" (the × is drawn beside it). */
  ratio: string;
  /** The round time the pair of minutes meets at, "3:00". */
  mark: string;
  before: number; after: number;
  /** The chart's own one-minute bars: seconds at each edge and the finishes between. */
  bins: { x0: number; x1: number; v: number }[];
  /** Four labelled times under the bars, first to last edge. */
  ticks: { at: number; label: string }[];
};

export type HomeReplayStill = {
  slug: string; file: string; version: string; race: string; first_s: number; last_s: number;
  /** How far the back of the whole field had come at the first finish, km, and the last whole mile or kilometre it had passed. */
  back_km: number; back: { mi: string; km: string };
};

export type HomeFigures = {
  finishes: number;
  goal: string;
  pace: { mi: string; km: string };
  /** The share of eligible finishes after the example goal, 0–1. */
  after: number;
  /** The year of the earliest race in the name search. */
  earliest: number;
  /** The marathons /courses lists: its search box's count. */
  races: number;
  chapters: number;
  finding: HomeFinding | null;
  replay: HomeReplayStill | null;
};

type FinishTimes = { analysis_n: number; histogram: { minute: number; all: number }[] };

function finding(): HomeFinding | null {
  const item = CATALOG.find((c) => c.number === 1);
  if (!item) return null;
  const file = readChart(item.slug);
  // The frame states the chart's reading, so it stands only while the chart's own guard holds (rule 13): otherwise the
  // page leaves the whole frame out.
  if (!chartWords(item, file).guard) return null;
  const before = Number(file.values.before), after = Number(file.values.after), ratio = Number(file.values.ratio);
  const bins = ((file.plot as unknown as { bins?: { x0: number; x1: number; v: number }[] }).bins ?? []).map(({ x0, x1, v }) => ({ x0, x1, v }));
  const i = bins.findIndex((b, k) => b.v === before && bins[k + 1]?.v === after && bins[k + 1].x0 === b.x1);
  if (i < 0 || !(after > 0) || Math.abs(before / after - ratio) > 1e-6) return null;
  const first = bins[0].x0, last = bins[bins.length - 1].x1;
  return {
    number: item.number, total: CATALOG.length, theme: THEME_NAMES[item.theme], href: `/charts/${item.number}`,
    ratio: ratio.toFixed(2), mark: goalLabel(bins[i].x1), before, after, bins,
    ticks: [0, 1, 2, 3].map((k) => { const at = first + ((last - first) * k) / 3; return { at, label: goalLabel(at) }; }),
  };
}

function replayStill(): HomeReplayStill | null {
  const back = getNugget('replay.back');
  const km = Number(back.values.back_km);
  const edition = readInsight<ReplayIndex>('replay.json').editions.find((e) => e.slug === back.values.slug);
  if (!edition || !Number.isFinite(km) || !(edition.first_finish_s > 0)) return null;
  const first = edition.moments?.first_finish_s ?? edition.first_finish_s;
  return {
    slug: edition.slug, file: edition.file, version: insightFileVersion(edition.file), race: `${displayCity(edition.city)} ${edition.year}`, first_s: first, last_s: edition.last_finish_s,
    back_km: km, back: { mi: `mile ${Math.floor(km / KM_PER_MILE)}`, km: `${Math.floor(km)} km` },
  };
}

/** The year of the earliest race the name search lists. */
function earliestRace(): number {
  const file = path.join(process.cwd(), 'public/data/runners/editions.json.gz');
  const years = decodeEditions(JSON.parse(gunzipSync(fs.readFileSync(file)).toString('utf8')) as EditionsFile).map((e) => e.year);
  return years.reduce((a, b) => Math.min(a, b));
}

export function homeFigures(): HomeFigures {
  const totals = getNugget('site.totals');
  const finishes = Number(totals.values.finishes);
  const times = readInsight<FinishTimes>('finish-times.json');
  if (times.analysis_n !== finishes) throw new Error('The home page: the finish-time histogram and the site totals count different finishes.');
  const sooner = times.histogram.filter((b) => b.minute * 60 < HOME_GOAL_S).reduce((sum, b) => sum + b.all, 0);
  return {
    finishes,
    goal: goalLabel(HOME_GOAL_S),
    pace: { mi: evenPace(HOME_GOAL_S, 'mi'), km: evenPace(HOME_GOAL_S, 'km') },
    after: 1 - sooner / finishes,
    earliest: earliestRace(),
    races: raceSummary().races.total.n,
    chapters: CHAPTERS.length,
    finding: finding(),
    replay: replayStill(),
  };
}
