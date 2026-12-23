/**
 * Everything a course page (/courses/<slug>) prints, read at build time from published files only: the story summaries
 * (courses.json, archetypes.json, course-geometry.json), the course chooser's rows (tools/course-goal.json), the tools'
 * and analyses' scopes (the course comparison's from its all-finisher file), the duplicate-edition screen, the marathon
 * cohort's manifest (each edition's counted finishes, tier and reviewed race date) and, for each edition's scheduled
 * start and the supplied route's 5 km sections, the checksum-verified runner-context shards, whose manifest must be the
 * exact one the story data was built from. Every field is printed as published; nothing is re-derived from the
 * records. The page's sentences are nuggets (lib/nuggets/courses.ts) built from this model.
 * `scripts/verify-courses.cjs` recounts each figure from the files on its own and checks the built pages (docs/SEO.md,
 * "Course pages").
 *
 * Two kinds of page since the combined release (November 14, 2026). A course with a summary in courses.json (an edition
 * of 100 counted finishes) has the full page; its readings across editions each need three (lib/nuggets/courses.ts). A
 * kept course with no counted edition (`courseLists`) has a page that lists its editions with their tiers and states
 * no pooled figure.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import release from '@/analysis/release.json';
import { getCourseNames } from './course-data';
import { raceFileByLabel, racePages } from './races-server';
import { timingClass } from './tiers';
import { copyEditions, isCopyEdition } from './duplicate-editions';
import type { Archetypes, CourseGeometry, Courses, CourseSummary, InsightsManifest, WeatherEdition } from './insights';
import { getCohortManifest, getInsightsManifest, listedEditions, readInsight, type CohortManifest, type ListedEdition } from './insights-server';
import type { CourseContext, CourseGoal, CourseGoalRow, PaceBandIndex } from './tools/data';
import { courseSlug } from './tools/links';
import { courseGoalReason, screenedReason, tooFewEditions } from './tools/plan';
import { qualifyingKeyForCity } from './tools/qualifying';
import { TERRAIN_FILE, type TerrainIndex } from './tools/terrain-data';
import { underWater } from './terrain-reading';
import { climbOver, MARATHON_KM, openingKm, type CourseProfile } from './course-profile';

/** The five goals a course page tabulates (whole minutes): the goal pages' 3:00 to 5:00. */
export const COURSE_GOALS = [180, 210, 240, 270, 300] as const;
export const MAX_TITLE = 60;
export const MAX_DESCRIPTION = 155;
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// ---------- Pure helpers (scripts/verify-courses.cjs tests these on hand-made fixtures) ----------

export const count = (n: number) => n.toLocaleString('en-US');
/** A share as the page prints it: one decimal, e.g. 0.2181 → "21.8%". */
export const pct = (share: number) => `${(share * 100).toFixed(1)}%`;
/** Elapsed time in whole seconds, always with hours: 13111 → "3:38:31". */
export function clock(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
/**
 * A finish time to the minute, floored as a race clock reads it (14376 s, 3:59:36 → "3:59"): a median a few seconds under
 * a round time never states the wrong side of it.
 */
export function finishMinute(seconds: number): string {
  const m = Math.floor(seconds / 60);
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}
/** A duration under an hour: 565 → "9:25". */
export function minutes(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
/** A goal in whole minutes: 210 → "3:30". */
export const goalText = (goal: number) => `${Math.floor(goal / 60)}:${String(goal % 60).padStart(2, '0')}`;
/** A race date as the edition table prints it (the year has its own column): "2018-04-16" → "Apr 16". */
export const shortDate = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1].slice(0, 3)} ${Number(iso.slice(8, 10))}`;
/**
 * The coolest-against-warmest pairing, only when the two editions' start temperatures are at least the screen's minimum
 * gap apart (weather.pairs.min_gap_c, 5 °C): closer editions are no real contrast, and the pairing would invite a causal
 * reading. Null otherwise.
 */
export function hotCoolShown<T extends { hot: { temp: number }; cool: { temp: number } }>(entry: T | undefined | null, minGap: number): T | null {
  if (!entry || !Number.isFinite(minGap)) return null;
  return Math.round((entry.hot.temp - entry.cool.temp) * 10) / 10 >= minGap ? entry : null;
}

/**
 * Search title: "{race}: Elevation, Pacing and Finish Times", or "… Pacing and Finish Times by Year" where the page prints
 * no elevation (`hasElevation` false: no supplied route, or a profile that reads the water under a bridge, whose climb no
 * page prints); the brand when it fits.
 */
export function courseTitle(race: string, hasElevation: boolean): string {
  const branded = `${race}: ${hasElevation ? 'Elevation, Pacing and Finish Times' : 'Pacing and Finish Times by Year'} | Pace Notes`;
  return branded.length <= MAX_TITLE ? branded : branded.replace(/ \| Pace Notes$/, '');
}

/**
 * Search description from the same figures the page prints: richest wording first, clauses dropped while the text would
 * run past 155 characters. The editions and years are the ones that make up the finishes (`counted`), as on the page.
 * The elevation clause only where the page prints the route's elevation (`hasElevation`, as for the title).
 */
export function courseDescription(race: string, total: { finishes: number; editions: number; years: number[] }, hasElevation: boolean, hasWeather: boolean): string {
  const years = total.years.length ? [Math.min(...total.years), Math.max(...total.years)] : null;
  const span = total.editions === 1 && years ? ` in its ${years[0]} edition` : ` across ${count(total.editions)} editions${years && years[0] !== years[1] ? ` (${years[0]}–${years[1]})` : ''}`;
  const lead = hasElevation ? `${race} elevation profile, finish times by year and how` : `${race} finish times by year and how`;
  const variants = [span, ''].flatMap((spanText) => [hasWeather, false].flatMap((weather) => [true, false].map((recorded) =>
    `${lead} ${count(total.finishes)}${recorded ? ' recorded' : ''} finishes paced each 5 km${spanText}${weather ? ', with race-morning weather' : ''}.`)));
  return variants.find((text) => text.length <= MAX_DESCRIPTION) ?? variants[variants.length - 1];
}

/**
 * The editions whose finishes make up a course total: every edition with a row, plus the editions under 100 finishes that
 * the total also counts (Amsterdam 2023's 14). Their finishes must add up to the total exactly, or this throws and the
 * build stops: a page never says the total came from editions that do not account for it.
 */
export function countedEditions(city: string, total: number, rows: { year: number; n: number }[], small: { year: number; n: number }[]): { editions: number; years: number[] } {
  const sum = [...rows, ...small].reduce((t, e) => t + e.n, 0);
  if (sum !== total) throw new Error(`${city}: its editions add up to ${sum} finishes, not the course total of ${total}.`);
  const years = [...rows, ...small].map((e) => e.year).sort((a, b) => a - b);
  if (new Set(years).size !== years.length) throw new Error(`${city}: an edition is counted twice.`);
  return { editions: years.length, years };
}

// ---------- Editions: the cohort's counts, tiers and race dates; the runner context's starts and 5 km sections ----------

export type TerrainSection = { start_km: number; end_km: number; gain_m: number; loss_m: number; net_m: number };
export type EditionContext = {
  /** Counted finishes (zero for an edition that is not counted). */
  eligible: number;
  /** The race date: the weather record's, else the cohort's reviewed date. */
  date: string | null; start: string | null; terrain: TerrainSection[] | null;
  /** The weather record's own flag: false when the data producer's race date and scheduled start were not independently verified. */
  startVerified: boolean | null;
  /** The weather record's source and its documentation page (Open-Meteo's historical weather archive today). */
  source: { name: string; url: string } | null;
  /** The release's verification tier code of the edition, its weaker-source mark and its timing basis text (null where the cohort manifest states none). */
  tier: string; weakerSource: boolean; timingBasis: string | null;
  /** Counted, kept for an own-record view, or giving recorded times only. */
  use: ListedEdition['use'];
};
/** The runner-context manifest's fields a course page checks and reads. */
export type ContextManifest = {
  schema_version: number; release_tag: string; input_as_of: string;
  /** The marathon cohort the context was built on (the fields keep the names they had while it named the runner lookup). */
  runner_manifest_sha256: string; runner_manifest_as_of: string;
  /** One file per counted edition with peers, weather or terrain, keyed by the cohort manifest's edition index. */
  editions: Record<string, { file: string; bytes: number; sha256: string }>;
};

const DATA = () => path.join(process.cwd(), 'public/data');
const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const editionKey = (city: string, year: number) => `${city}|${year}`;
let contexts: Map<string, EditionContext> | undefined;

const UNBOUND = 'Course pages need runner context built from the same marathon cohort as the story data.';

/**
 * The runner-context manifest, checked against the marathon cohort it must be built on (the adopted release, the
 * cohort manifest's hash and timestamps, files listed for counted editions only) and bound to the exact context the
 * story data was built from: its SHA-256 must be the one the insights manifest and the course geometry record. Context
 * rebuilt from the same cohort passes every other check, so without that hash the pages would print its starts, weather
 * sources and sections beside story figures built from the context before it. Throws otherwise.
 *
 * Until November 14, 2026 the context listed one file for every edition of the runner lookup. It now lists a file only
 * for a counted edition with peers, weather or terrain (lead ruling D24.8): an edition without one is not an error.
 */
export function boundContextManifest(contextBytes: Buffer, cohortBytes: Buffer, story: Pick<InsightsManifest, 'release_tag' | 'input_as_of' | 'runner_manifest_sha256' | 'runner_manifest_as_of' | 'context_manifest_sha256'>, geometryContextSha: string | undefined): ContextManifest {
  const cohortSha = sha256(cohortBytes);
  let manifest: ContextManifest, cohort: CohortManifest;
  try {
    manifest = JSON.parse(contextBytes.toString()) as ContextManifest;
    cohort = JSON.parse(cohortBytes.toString()) as CohortManifest;
  } catch {
    throw new Error(UNBOUND);
  }
  const counted = new Set((cohort?.editions ?? []).flatMap((e, i) => (e.use === 'counted' ? [String(i)] : [])));
  const valid = manifest?.schema_version === 1 && manifest.release_tag === release.tag && manifest.release_tag === cohort.release_tag
    && manifest.runner_manifest_sha256 === cohortSha && manifest.input_as_of === cohort.input_as_of && manifest.runner_manifest_as_of === cohort.as_of
    && !!manifest.editions && typeof manifest.editions === 'object' && !Array.isArray(manifest.editions)
    && Object.entries(manifest.editions).every(([index, meta]) => counted.has(index) && typeof meta?.file === 'string' && /^editions\/[a-z0-9]+(-[a-z0-9]+)*\.json\.gz$/.test(meta.file)
      && Number.isInteger(meta.bytes) && meta.bytes > 0 && /^[a-f0-9]{64}$/.test(meta.sha256));
  if (!valid) throw new Error(UNBOUND);
  if (story.release_tag !== manifest.release_tag || story.runner_manifest_sha256 !== cohortSha || story.input_as_of !== manifest.input_as_of || story.runner_manifest_as_of !== manifest.runner_manifest_as_of) throw new Error(UNBOUND);
  const contextSha = sha256(contextBytes);
  if (story.context_manifest_sha256 !== contextSha || geometryContextSha !== contextSha) {
    throw new Error('Course pages need the runner context the story data was built from: the runner-context manifest is not the one the insights manifest records. Rebuild the story data after the runner context.');
  }
  return manifest;
}

/**
 * Every edition with written records, by "city|year": its counted finishes, tier, use and reviewed race date from the
 * marathon cohort's manifest and, where the runner context lists a shard for it (a counted edition with peers, weather
 * or terrain), its scheduled start, weather source and supplied-route sections, each shard checked against its manifest
 * (bytes and SHA-256), which must be the exact one the story data was built from (`boundContextManifest`). An edition
 * without a shard has no start, source or sections. Copy editions are never read. About a second, once per build process.
 */
export function editionContexts(): Map<string, EditionContext> {
  if (contexts) return contexts;
  const cohortBytes = fs.readFileSync(path.join(process.cwd(), 'analysis/marathon-cohort/manifest.json'));
  const { manifest: cohort, sha256: cohortSha } = getCohortManifest();
  if (sha256(cohortBytes) !== cohortSha) throw new Error('The marathon cohort manifest changed while it was read.');
  const geometry = readInsight<{ context_manifest_sha256?: string }>('course-geometry.json');
  const manifest = boundContextManifest(fs.readFileSync(path.join(DATA(), 'runner-context/manifest.json')), cohortBytes, getInsightsManifest(), geometry.context_manifest_sha256);
  const copies = copyEditions();
  const found = new Map<string, EditionContext>();
  for (const e of listedEditions()) {
    if (isCopyEdition(e, copies)) continue;
    found.set(editionKey(e.city, e.year), { eligible: e.eligible, date: e.raceDate, start: null, terrain: null, startVerified: null, source: null, tier: e.tier, weakerSource: e.weakerSource, timingBasis: e.timingBasis, use: e.use });
  }
  cohort.editions.forEach((edition, index) => {
    const meta = manifest.editions[String(index)];
    const entry = found.get(editionKey(edition.city, edition.year));
    if (!meta || !entry) return;
    const bytes = fs.readFileSync(path.join(DATA(), 'runner-context', meta.file));
    if (bytes.length !== meta.bytes || sha256(bytes) !== meta.sha256) throw new Error(`Runner context shard changed after its manifest was written: ${meta.file}`);
    const shard = JSON.parse(zlib.gunzipSync(bytes).toString());
    if (shard.edition?.index !== index || shard.edition?.city !== edition.city || shard.edition?.year !== edition.year || shard.eligible_n !== edition.eligible) throw new Error(`Runner context shard ${meta.file} is for another edition.`);
    const sections: TerrainSection[] | null = Array.isArray(shard.terrain?.sections) && shard.terrain.sections.length === 9
      ? shard.terrain.sections.map(({ start_km, end_km, gain_m, loss_m, net_m }: TerrainSection) => ({ start_km, end_km, gain_m, loss_m, net_m })) : null;
    const w = shard.weather;
    // Where the cohort's date came from the weather record, the two must be the same day.
    if (typeof w?.date === 'string' && edition.race_date && w.date !== edition.race_date) throw new Error(`Runner context shard ${meta.file} dates ${edition.city} ${edition.year} on another day than the marathon cohort.`);
    Object.assign(entry, {
      date: w?.date ?? entry.date, start: w?.scheduled_start ?? null, terrain: sections,
      startVerified: typeof w?.start_time_independently_verified === 'boolean' ? w.start_time_independently_verified : null,
      source: typeof w?.source === 'string' && typeof w?.documentation_url === 'string' && /^https:\/\//.test(w.documentation_url) ? { name: w.source, url: w.documentation_url } : null,
    });
  });
  contexts = found;
  return found;
}

// ---------- The page model ----------

/** One counted edition with a row (100 finishes or more); `tier` is the release's verification tier code of the edition. */
export type EditionRow = { year: number; n: number; median_s: number; slowdown: number; temp: number | null; date: string | null; tier: string; weakerSource: boolean; timingBasis: string | null };
/**
 * One edition of a course as the release holds it, counted or not: the year, how the site uses it and the release's
 * codes of its tier, split tier and timing basis. A page that names an edition draws its labels from these (lead
 * decisions D3, D5 and D16) with the shared `EditionTags`. The timing basis is null where the release states none and
 * for an edition without a cohort file.
 */
export type ListedRow = { year: number; use: ListedEdition['use']; tier: string; weakerSource: boolean; splitTier: string; timingBasis: string | null; results: number;
  /** The race directory's timing class of the edition (lib/tiers.ts TIMING_CLASSES), which every edition has, with a cohort file or not. */
  timing: string };
export type WeatherRow = WeatherEdition & { start: string | null };
/** A goal's row on this course, and the share that made it across the other courses with rows (`every`, pooled by finishes; this course left out). */
export type GoalLine = { goal: number; row: CourseGoalRow | null; reason: string | null; every: GoalPooled | null };
export type GoalPooled = { under: number; n: number; courses: number };

/** The fewest finishes a pooled goal group needs before a page compares a course with it. */
export const POOLED_MIN_N = 100;

/**
 * The finishes on a goal's pace at 20K pooled over a set of courses (the course chooser's rows for courses with enough
 * editions, each row's finishes under the goal recovered from its share and count): a course page passes the other
 * courses, so it sets its own row against the share that made the goal elsewhere. Null below 100 finishes.
 */
export function pooledGoal(rows: Pick<CourseGoalRow, 'city' | 'goal' | 'n' | 'under'>[], goal: number, cities: Set<string>): GoalPooled | null {
  const kept = rows.filter((r) => r.goal === goal && cities.has(r.city));
  const n = kept.reduce((a, r) => a + r.n, 0);
  if (n < POOLED_MIN_N) return null;
  const under = kept.reduce((a, r) => a + Math.round(r.under * r.n), 0);
  return { under: under / n, n, courses: kept.length };
}
/** The most a stretch's supplied climb may differ from the corrected profile's before the two are two courses to a reader. */
export const PROFILE_PART = 0.2;
/**
 * Whether the supplied route and the corrected profile the page's top draws part on the course's biggest climb: the
 * climb of the 5K (or the pair) the elevation heading names, read off the two profiles alike (both every 0.5 km of the
 * marathon distance), more than a fifth apart. Then the page draws no #elevation and prints no climb by 5K: Madrid's
 * first 5K climbed 189 ft at the top of the page and 272 ft below it (December 23, 2026). Never on a course without a
 * corrected profile, whose top draws the supplied one.
 */
export function profilesPart(page: Pick<CoursePageData, 'city' | 'slug' | 'geometry' | 'terrain'>): boolean {
  const g = page.geometry, t = page.terrain, inst = courseInstrument(page);
  if (!g || !t || inst?.source !== 'corrected') return false;
  const [from, to] = biggestClimb(t);
  const a = from * 5, b = Math.min(MARATHON_KM, to * 5 + 5);
  const own = climbOver({ m: g.elevation_m, step: g.elevation_step_km, len: g.distance_km }, a, b), corrected = climbOver(inst.profile, a, b);
  return Math.abs(own - corrected) > PROFILE_PART * corrected;
}
/** Two neighbouring 5K climbs within 10% of each other are one stretch: the heading names the pair, never a near tie. */
export const CLIMB_TIE = 0.9;
/** The 5K section with the most climbing, or it and its neighbour where that climbs nearly as much: the first and last section. */
export function biggestClimb(t: TerrainSection[]): [number, number] {
  const i = t.reduce((b, s, j) => (s.gain_m > t[b].gain_m ? j : b), 0);
  const next = [i - 1, i + 1].filter((j) => j >= 0 && j < t.length).reduce((b, j) => (b < 0 || t[j].gain_m > t[b].gain_m ? j : b), -1);
  return next >= 0 && t[next].gain_m >= CLIMB_TIE * t[i].gain_m ? [Math.min(i, next), Math.max(i, next)] : [i, i];
}
type HotCool = Courses['weather']['hot_cool'][number];
/** One course on the strip of every course: its sustained-slowdown share from courses.json, as its own page prints it. */
export type FieldCourse = { city: string; slug: string; display: string; slowdown: number; editions: number; finishes: number };
/** A course whose pacing fingerprint sits near this one's: its curve (each section against its own average) for the sparkline. */
export type ShapeNeighbour = FieldCourse & { curve: number[]; distance: number };

export type CoursePageData = {
  city: string; slug: string; race: string; display: string;
  summary: CourseSummary;
  /** The 5 km sections as the story data names them ("0–5" … "40–42.2"), the order of every per-section field. */
  sections: string[];
  geometry: CourseGeometry | null;
  /** The course chooser's context for this course: the supplied route's section sums and the downhill-opening flag. */
  context: CourseContext | null;
  editions: EditionRow[];
  /** Every edition of the race with written records in the release, counted or not, by year, each with its tier code. */
  listed: ListedRow[];
  /**
   * The editions whose finishes make up `summary.finishes` (`countedEditions`), which a sentence printing the total names.
   * `summary.editions` and `summary.years` are the editions with a row, over which the medians and shares are averaged.
   */
  counted: { editions: number; years: number[] };
  terrain: TerrainSection[] | null;
  weather: WeatherRow[];
  hotCool: HotCool | null;
  types: { finishes: number; editions: number; shares: number[] } | null;
  archetypes: { name: string; slug: string; share: number; profile: number[] }[];
  /**
   * Each pacing type's share across the other courses with 5K splits (this one left out, their shares pooled by
   * finishes), the set a course is compared with (critic round 4: a pool that held the course itself understated every
   * gap); `courses` counts them. Null without a mix of its own.
   */
  typesElsewhere: { shares: number[]; courses: number } | null;
  goals: GoalLine[];
  /** Why the course has no goal rows at all (every edition screened out), else null. */
  goalsScreened: string | null;
  /** Whether the pace band (and so the split check's course preset) publishes this course. */
  band: boolean;
  qualifyingKey: string | null;
  /** The one height scale every course page draws its elevation on: the largest relief of any course page's route, rounded up to 50 m. */
  relief: number;
  /** Every course, for the strip on each page (the same courses.json share each course page leads with). */
  field: FieldCourse[];
  /** The courses whose fingerprints sit nearest this one's (five or more editions), nearest first; empty without a shape. */
  shapedLike: ShapeNeighbour[];
  /** Every course's pace by section against its own average (for the rows' sparklines), where it has a shape. */
  allCurves: { city: string; curve: number[] }[];
};

/** Read one optional insight file; null when it is not in this build. */
function optional<T>(name: string): T | null {
  return getInsightsManifest().files[name] ? readInsight<T>(name) : null;
}

/** A sponsor's name a route file puts before the race's own ("PZU Warsaw Marathon"): every page names the race plainly. */
export const SPONSOR_PREFIX = /^PZU\s+/;
/**
 * The course's own race name from the data: the supplied route's race, else the course summary's, else the city plus
 * " Marathon", without a sponsor's name in front, as every other course is titled ("Berlin Marathon", not "BMW …").
 */
export function raceName(city: string, geometry?: CourseGeometry | null, summary?: { race?: string } | null): string {
  return (geometry?.race || summary?.race || `${city} Marathon`).replace(SPONSOR_PREFIX, '');
}

/** How a page names a city in prose: New York's race is the New York City Marathon. */
export const displayCity = (city: string) => (city === 'New York' ? 'New York City' : city);

/** The fewest editions a course needs before its fingerprint is compared with another's ("Shaped like …"). */
export const SHAPE_MIN_EDITIONS = 5;

/**
 * The courses whose fingerprints (each section's pace against its own average, minus the typical course's) sit nearest
 * a course's, by Euclidean distance over the nine sections; only courses with a shape and five or more editions, nearest
 * first, the first `limit`. Empty when the course has no shape of its own.
 */
export function nearestShapes<T extends { city: string; editions: number; deviation?: number[] }>(courses: T[], city: string, limit = 3): (T & { distance: number })[] {
  const self = courses.find((c) => c.city === city);
  if (!self?.deviation || self.deviation.length !== 9) return [];
  return courses
    .filter((c) => c.city !== city && c.deviation?.length === 9 && c.editions >= SHAPE_MIN_EDITIONS)
    .map((c) => ({ ...c, distance: Math.sqrt(c.deviation!.reduce((sum, d, i) => sum + (d - self.deviation![i]) ** 2, 0)) }))
    .sort((a, b) => a.distance - b.distance || a.city.localeCompare(b.city))
    .slice(0, limit);
}

/** The shared elevation scale: the largest relief (highest point less lowest) of the routes given, rounded up to 50 m. */
export function sharedRelief(routes: { min_m: number; max_m: number }[]): number {
  const most = Math.max(0, ...routes.map((g) => g.max_m - g.min_m));
  return Math.max(50, Math.ceil(most / 50) * 50);
}

/**
 * The editions a page never names as a range end: those the edition policy of the adopted release does not count (the
 * marathon cohort's own-record editions and every edition it lists without a file), and the duplicate-edition screen's
 * copies. Keys are "city|year". Until November 14, 2026 the list was read from the course-profile pack's copy of the
 * policy; the cohort manifest is the list every story figure was built on. scripts/nuggets/courses.cjs recounts it
 * from the published policy list (public/data/edition-policy.json).
 */
export function heldEditions(): Set<string> {
  const held = listedEditions().filter((e) => e.use !== 'counted').map((e) => editionKey(e.city, e.year));
  return new Set([...held, ...copyEditions().map((c) => editionKey(c.city, c.year))]);
}

/**
 * A course's editions as the release holds them, by year. Each carries the codes the shared tier labels are drawn from
 * (components/ui/TierTag.tsx `EditionTags`; the words are lib/tiers.ts and no page writes one).
 */
function listedRows(city: string): ListedRow[] {
  // The recorded results of each edition are the race directory's (public/data/races/race/<slug>.json), which lists the
  // same live editions; the two lists must agree year for year, or the build stops (November 19, 2026).
  const race = raceFileByLabel(city);
  if (!race) throw new Error(`${city} has a course page but no page in the race directory (public/data/races/pages.json).`);
  const results = new Map(race.editions.filter((e) => e.review !== 'copy').map((e) => [e.year, e]));
  const rows = listedEditions().filter((e) => e.city === city).map(({ year, use, tier, weakerSource, splitTier, timingBasis }) => {
    const own = results.get(year);
    if (!own || own.tier !== tier || own.use !== (use === 'other' ? 'recorded_times_only' : use) || own.split_tier !== splitTier || (timingBasis !== null && timingClass(timingBasis) !== own.timing)) throw new Error(`${city} ${year}: the race directory and the marathon cohort disagree on this edition.`);
    return { year, use, tier, weakerSource, splitTier, timingBasis, results: own.results, timing: own.timing };
  });
  if (rows.length !== results.size) throw new Error(`${city}: the race directory lists ${results.size} editions, the marathon cohort ${rows.length}.`);
  return rows;
}

/**
 * A kept course page with no counted edition (lead decision D15: its address stays): the race, and its editions with
 * their tiers. It has no summary, so the page states no pooled figure, no reading and no comparison.
 */
export type CourseList = { city: string; slug: string; race: string; display: string; listed: ListedRow[] };

let pages: Map<string, CoursePageData> | undefined;
let lists: Map<string, CourseList> | undefined;

/**
 * The course pages that only list their editions, keyed by slug: each course with a page (`getCourseNames`) and no
 * summary in courses.json, which is a kept course with no counted edition of 100 finishes. The race is named from its
 * latest edition in the marathon cohort.
 */
export function courseLists(): Map<string, CourseList> {
  if (lists) return lists;
  const summaries = new Set(readInsight<Courses>('courses.json').courses.map((c) => c.city));
  const { manifest } = getCohortManifest();
  const built = new Map<string, CourseList>();
  for (const city of getCourseNames()) {
    if (summaries.has(city)) continue;
    const named = manifest.editions.filter((e) => e.city === city && e.race).sort((a, b) => a.year - b.year).at(-1);
    built.set(courseSlug(city), { city, slug: courseSlug(city), race: raceName(city, null, named ? { race: named.race } : null), display: displayCity(city), listed: listedRows(city) });
  }
  lists = built;
  return built;
}

export const courseList = (slug: string): CourseList | null => courseLists().get(slug) ?? null;

/**
 * The slugs of every course page, full or list-only, checked against the race directory's course pages
 * (public/data/races/pages.json, page type `course`): the two must be one set, label for label and slug for slug, or the
 * build stops (November 19, 2026). The 27 kept slugs are among them (KEPT_COURSE_PAGES).
 */
export function courseRouteSlugs(): string[] {
  const ours = new Map([...coursePages().values(), ...courseLists().values()].map((p) => [p.slug, p.city]));
  const theirs = new Map(racePages().filter((p) => p.page === 'course').map((p) => [p.slug, p.label]));
  const same = ours.size === theirs.size && [...ours].every(([slug, city]) => theirs.get(slug) === city);
  if (!same) throw new Error(`The course pages (${[...ours.keys()].sort().join(', ')}) are not the race directory's (${[...theirs.keys()].sort().join(', ')}).`);
  return [...ours.keys()];
}

/** Every full course page's data (a course with a summary in courses.json), keyed by slug, built once per process. */
export function coursePages(): Map<string, CoursePageData> {
  if (pages) return pages;
  const courses = readInsight<Courses>('courses.json');
  // A course with a page and no summary lists its editions only (`courseLists`).
  const names = getCourseNames().filter((city) => courses.courses.some((c) => c.city === city));
  const geometry = readInsight<{ courses: CourseGeometry[] }>('course-geometry.json').courses;
  const archetypes = readInsight<Archetypes>('archetypes.json');
  const goal = optional<CourseGoal>('tools/course-goal.json');
  const band = optional<PaceBandIndex>('tools/pace-band.json');
  const all = editionContexts();
  const bandSlugs = new Set((band?.scopes ?? []).map((s) => s.slug));
  const routes = geometry.filter((g) => names.includes(g.city));
  const relief = sharedRelief(routes);
  const field: FieldCourse[] = courses.courses.filter((c) => names.includes(c.city))
    .map((c) => ({ city: c.city, slug: courseSlug(c.city), display: displayCity(c.city), slowdown: c.slowdown, editions: c.editions, finishes: c.finishes }));
  const allCurves = courses.courses.filter((c) => names.includes(c.city) && c.curve?.length === 9).map((c) => ({ city: c.city, curve: c.curve! }));
  // The courses whose goal rows a page shows (enough editions), whose rows pool into every course's share per goal.
  const goalCities = new Set((goal?.courses ?? []).filter((c) => names.includes(c.city) && c.editions >= (goal?.min_editions ?? Infinity)).map((c) => c.city));
  // Each course is set against the others: its own rows are left out of the pool it is compared with.
  const pooledFor = (city: string) => new Map<number, GoalPooled | null>(COURSE_GOALS.map((g) => [g, goal ? pooledGoal(goal.rows, g, new Set([...goalCities].filter((c) => c !== city))) : null]));
  /** The other courses' pacing-type shares, pooled by finishes. */
  const typesElsewhere = (city: string) => {
    const others = archetypes.courses.filter((c) => c.city !== city);
    const n = others.reduce((a, c) => a + c.finishes, 0);
    return n ? { shares: archetypes.archetypes.map((_, i) => others.reduce((a, c) => a + c.shares[i] * c.finishes, 0) / n), courses: others.length } : null;
  };
  const built = new Map<string, CoursePageData>();
  for (const city of names) {
    const summary = courses.courses.find((c) => c.city === city);
    if (!summary) throw new Error(`courses.json has no summary for ${city}.`);
    const slug = courseSlug(city);
    const route = routes.find((g) => g.city === city) ?? null;
    const cells = courses.years.cells.filter((c) => c.city === city).sort((a, b) => a.year - b.year);
    const editions = cells.map((c) => {
      const edition = all.get(editionKey(city, c.year));
      // A row is a counted edition's: anything else in courses.json would be a figure the edition policy does not allow.
      if (edition?.use !== 'counted') throw new Error(`courses.json has a row for ${city} ${c.year}, which the marathon cohort does not count.`);
      return { year: c.year, n: c.n, median_s: c.median_s, slowdown: c.slowdown, temp: c.temp, date: edition.date, tier: edition.tier, weakerSource: edition.weakerSource, timingBasis: edition.timingBasis };
    });
    const listed = new Set(cells.map((c) => c.year));
    // The editions under 100 finishes (no row) that the course total also counts: the city's other counted editions.
    const smallEditions = [...all].filter(([key, ctx]) => key.startsWith(`${city}|`) && ctx.eligible > 0 && !listed.has(Number(key.split('|')[1])))
      .map(([key, ctx]) => ({ year: Number(key.split('|')[1]), n: ctx.eligible })).sort((a, b) => a.year - b.year);
    const counted = countedEditions(city, summary.finishes, cells, smallEditions);
    const terrains = cells.map((c) => all.get(editionKey(city, c.year))?.terrain).filter((t): t is TerrainSection[] => !!t);
    // Every edition of a city has the same supplied current route; show its sections only when the shards agree.
    const terrain = route && terrains.length && terrains.every((t) => JSON.stringify(t) === JSON.stringify(terrains[0])) ? terrains[0] : null;
    const weather = courses.weather.editions.filter((e) => e.city === city).sort((a, b) => a.year - b.year)
      .map((e) => ({ ...e, start: all.get(editionKey(city, e.year))?.start ?? null }));
    const types = archetypes.courses.find((c) => c.city === city) ?? null;
    const context = goal?.courses.find((c) => c.city === city) ?? null;
    // Too few editions for any goal: one sentence instead of five rows saying the same thing.
    const fewEditions = goal && context && context.editions < goal.min_editions ? tooFewEditions(context.editions, goal.min_editions) : null;
    const pooled = pooledFor(city);
    const goals: GoalLine[] = goal && context && !fewEditions ? COURSE_GOALS.map((g) => {
      const row = goal.rows.find((r) => r.city === city && r.goal === g) ?? null;
      const every = pooled.get(g) ?? null;
      if (row) return { goal: g, row, reason: null, every };
      const gap = goal.unavailable.find((u) => u.city === city && u.goal === g);
      return { goal: g, row: null, reason: gap ? courseGoalReason(gap.reason, goal.min_editions) : 'No row is published for this goal.', every };
    }) : [];
    const near = nearestShapes(courses.courses.filter((c) => names.includes(c.city)), city);
    built.set(slug, {
      city, slug, race: raceName(city, route, summary), display: displayCity(city),
      summary, sections: courses.sections, counted, geometry: route, context, editions, listed: listedRows(city), terrain, weather,
      hotCool: hotCoolShown(courses.weather.hot_cool.find((h) => h.city === city), courses.weather.pairs.min_gap_c),
      types: types ? { finishes: types.finishes, editions: types.editions, shares: types.shares } : null,
      archetypes: archetypes.archetypes.map(({ name, slug: s, share, profile }) => ({ name, slug: s, share, profile })),
      typesElsewhere: types ? typesElsewhere(city) : null,
      goals,
      goalsScreened: goal && !context ? screenedReason(city, goal.screens) : fewEditions,
      band: bandSlugs.has(slug),
      qualifyingKey: qualifyingKeyForCity(city),
      relief, field, allCurves,
      shapedLike: near.map((c) => ({ city: c.city, slug: courseSlug(c.city), display: displayCity(c.city), slowdown: c.slowdown, editions: c.editions, finishes: c.finishes, curve: c.curve ?? [], distance: c.distance })),
    });
  }
  pages = built;
  return built;
}

export const coursePage = (slug: string): CoursePageData | null => coursePages().get(slug) ?? null;

/**
 * A route's climb and descent as every course surface prints them: the sums of its nine supplied 5 km sections (the
 * runner-context shards; the course chooser's totals and the runner view's), rounded to 0.1 m, so the whole route never
 * climbs less than one of its 5Ks and a course reads the same climb on its page, on /courses, in the course chooser and
 * in a runner's race report. The drawn profile (course-geometry.json) keeps the shape and the shared height scale; its
 * own total stands in only where a route has no agreed sections (`key` "geo").
 */
export function routeClimb(page: Pick<CoursePageData, 'terrain' | 'geometry'>): { gain_m: number; loss_m: number; key: 'route' | 'geo' } | null {
  const t = page.terrain;
  const tenth = (v: number) => Math.round(v * 10) / 10;
  if (t && t.length === 9) return { gain_m: tenth(t.reduce((a, x) => a + x.gain_m, 0)), loss_m: tenth(t.reduce((a, x) => a + x.loss_m, 0)), key: 'route' };
  return page.geometry ? { gain_m: page.geometry.gain_m, loss_m: page.geometry.loss_m, key: 'geo' } : null;
}

/**
 * The route instrument at the top of a course page (the site-ten spec, section 7): the route's outline with the
 * distance of each of its points, and the elevation profile the reader scrubs. The profile is the corrected, audited one
 * (tools/course-terrain.json, on the official distance axis) where the course has one, and grades are read only from
 * it; any other course draws its route file's own profile, without grades, unless that profile reads the water under a
 * bridge (lib/terrain-reading.ts), in which case the course has no instrument. Null without a route. Context only:
 * nothing here adjusts a time or a figure (AGENTS rules 6 and 7).
 */
export type CourseInstrumentData = {
  route: [number, number][]; routeKm: number[]; routeLen: number;
  profile: CourseProfile; source: 'corrected' | 'route';
  /** Where it opens (openingKm): a whole mile, in km along the marathon distance. */
  openKm: number;
};
export function courseInstrument(page: Pick<CoursePageData, 'city' | 'slug' | 'geometry'>): CourseInstrumentData | null {
  const g = page.geometry;
  if (!g || g.route.length < 2 || g.route_km.length !== g.route.length) return null;
  const corrected = optional<TerrainIndex>(TERRAIN_FILE)?.courses.find((c) => c.slug === page.slug)?.strip ?? null;
  if (!corrected && underWater(page.city, g.elevation_m, g.elevation_step_km)) return null;
  const profile: CourseProfile = corrected ? { m: corrected.m, step: corrected.step_km, len: 42.195 } : { m: g.elevation_m, step: g.elevation_step_km, len: g.distance_km };
  return { route: g.route, routeKm: g.route_km, routeLen: g.distance_km, profile, source: corrected ? 'corrected' : 'route', openKm: openingKm(profile) };
}
