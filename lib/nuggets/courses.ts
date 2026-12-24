/**
 * Nuggets for /courses and the course pages (WP5; the redesign spec, sections 5 and 7.10). Course-level numbers on these
 * pages come from courses.json through the course page model (lib/course-page.ts), so a dot on the index matches its
 * course page and a screen never mixes in the all-finisher evidence (section 3.10).
 *
 * The course nuggets take `ctx.city` (CONTEXT_NUGGETS in index.ts). Each reads only its own course's published fields;
 * comparisons across courses filter to three or more editions (section 3.10), and a range end is never an edition the
 * source policy holds or the duplicate-edition screen copies. scripts/nuggets/courses.cjs recounts every one from the raw
 * files for every course, and checks that its guard and sentence follow.
 */
import { biggestClimb, courseInstrument, coursePage, coursePages, displayCity, finishMinute, heldEditions, profilesPart, type CoursePageData } from '@/lib/course-page';
import { racePageByLabel, racePages, raceFile, raceFileByLabel, raceSummary } from '@/lib/races-server';
import type { RaceFile, RacePage } from '@/lib/races-types';
import { readInsight } from '@/lib/insights-server';
import type { Archetypes, Courses } from '@/lib/insights';
import { elevationAt } from '@/lib/course-profile';
import { courseSlug } from '@/lib/tools/links';
import { underWater } from '@/lib/terrain-reading';
import { count, countWord, pct, sectionLabel, temp } from './format';
import { yearSpans } from './years';
import { shareFigure, type Builder } from './build';
import type { Nugget, NuggetContext, NuggetFigure, UnitsAware } from './types';
import { inRace, raceNoun, TheRace, theRace } from '@/lib/race-names';

/** A course nugget: the figure in kilometre units too, where the figure is an elevation. */
export type CourseNugget = Nugget & { figureKm?: NuggetFigure };

const TERM = '/methodology#sustained-slowdown' as const;
/** The 5 km sections in order, as the data names them ("0–5" … "40–42.2"), with their mats. */
const SECTION_KM: readonly [number, number][] = [[0, 5], [5, 10], [10, 15], [15, 20], [20, 25], [25, 30], [30, 35], [35, 40], [40, 42.195]];
/** At least three editions for a course to stand at either end of a cross-course comparison (section 3.10). */
export const MIN_EDITIONS = 3;
/**
 * The first 5K "drops" or "climbs" from 30 m net either way, and a 5K section is "the biggest climb" from 30 m (about
 * 100 ft) of ascent: a start 10 m lower at 5K is no identity a runner would name (critic round 2), and on a flat course
 * the steepest 5K's 18 m is no climb, and a heading about it beside a slow 5K would read as its cause.
 */
export const NET_MIN_M = 30;
export const CLIMB_MIN_M = 30;
/**
 * A route profile from a terrain model records the water under a bridge, not its deck (lib/terrain-reading.ts): where it
 * does, its climbs are not ranked and its start is not described: the sections still give each 5K's numbers, but no
 * heading names a biggest climb or a drop the bridges hide.
 */
export function profileUnderWater(page: CoursePageData | null): boolean {
  const g = page?.geometry;
  return !!g && underWater(page.city, g.elevation_m, g.elevation_step_km);
}
/** The 40K–finish section is 2.2 km, not a 5K: its words say "stretch". */
const stretchOf = (i: number) => (i === SECTION_KM.length - 1 ? 'stretch' : '5K');
/**
 * The glance's rows say only what sets a course apart: a 5K section "parts" from the typical course from 3 points of
 * pace against the course's own average (2 points sets nothing apart).
 */
export const SIGNATURE_MIN = 3;
/** A pacing type's share differs from every course's from 3 percentage points. */
export const TYPE_GAP = 0.03;
/**
 * The cohort a course page's medians and finish counts are of: the finishes with all splits (courses.json), fewer and
 * quicker than every finish the race's results list holds (lead decision D46, November 20, 2026). Said once per section,
 * in the readout beside its count ("28,702 finishes with all splits") and in the table's heads; until December 22, 2026
 * every #finish-times sentence opened on it, which put a qualifier where the finding goes (the site-ten review, round 3).
 */
export const FINISHES_ALL_SPLITS = 'Finishes with all splits';

/** A median finish "moved" from 60 seconds. */
export const MOVED_S = 60;
/**
 * Medians that spread less than six minutes are a steady course, said as such ("Every median finish within 4 minutes"),
 * not as a range whose ends would read as a swing (the line draws them on a 20-minute scale, flat).
 */
export const STEADY_S = 6 * 60;
/** The goal a course page leads with (whole minutes): the planner's default. */
export const LEAD_GOAL = 240;

const ft = (m: number) => Math.round(Math.abs(m) / 0.3048).toLocaleString('en-US');
const metres = (m: number) => Math.round(Math.abs(m)).toLocaleString('en-US');
const goalText = (goal: number) => `${Math.floor(goal / 60)}:${String(goal % 60).padStart(2, '0')}`;
const both = (f: (u: 'mi' | 'km') => string): UnitsAware<string> => ({ mi: f('mi'), km: f('km') });
const sectionOf = (i: number) => (SECTION_KM[i] ? sectionLabel(...SECTION_KM[i]) : '—');

function pageFor(ctx?: NuggetContext): CoursePageData | null {
  return ctx?.city ? coursePage(courseSlug(ctx.city)) : null;
}

// ---------- /courses ----------

/**
 * The index's count: every marathon the list holds (the race directory's summary.json `races.total`, since November 19,
 * 2026; until then the count of course pages, "27 city marathons, each with its own page"). Its figure is that count
 * (round 4: every card in the chain carries a number, and the card into a list promises what the list holds), never a
 * share across courses, which is course-comparison's alone. scripts/nuggets/courses.cjs recounts it from directory.json.
 */
function coursesIndex(): Nugget {
  const n = raceSummary().races.total.n;
  return {
    id: 'courses.index', page: '/courses', denominator: 'course', values: { races: n }, guard: n > 0,
    headline: `*${count(n)}* marathons, each with its years and recorded results.`,
    fallback: 'Marathons, each with its years and recorded results.',
    figure: n > 0 ? { value: count(n), sr: `${count(n)} marathons`, spoken: count(n) } : null,
    key: 'marathons with recorded results',
  };
}

/** The races with a page of their own (pages.json), the heading over the list of pages on /courses. */
function coursesPages(): Nugget {
  const n = racePages().length;
  return {
    id: 'courses.pages', page: '/courses#pages', denominator: 'course', values: { pages: n }, guard: n > 0,
    headline: n === 1 ? 'One has a page of its own.' : `${count(n)} have a page of their own.`,
    fallback: 'Races with a page of their own.',
    figure: null,
  };
}

// ---------- A results page (/courses/<slug>, page type `results`) and the race file of any page ----------

/** The results page of a race label, or null (a course page, a row, or no race). */
function resultsFor(ctx?: NuggetContext): { page: RacePage; race: RaceFile } | null {
  const page = ctx?.city ? racePageByLabel(ctx.city) : null;
  return page && page.page === 'results' ? { page, race: raceFile(page.slug) } : null;
}

/** A results page's dek: its live editions and their span (pages.json), a count that states no reading. */
function raceEditions(ctx?: NuggetContext): Nugget {
  const found = resultsFor(ctx);
  const n = found?.page.editions ?? 0;
  const [first, last] = found?.page.years ?? [NaN, NaN];
  const span = first === last ? `in ${first}` : `${first}–${last}`;
  return {
    id: 'race.editions', page: `/courses/${found?.page.slug ?? ''}`, denominator: 'none', values: { editions: n, first, last }, guard: n > 0,
    headline: n === 1 ? `One edition, ${span}` : `${count(n)} editions, ${span}`,
    fallback: 'Editions with recorded results.',
    figure: null,
  };
}

/**
 * A results page's reading: the race file's "median finish in a typical verified year" (docs/RACES.md rule 11), stated
 * only where the file gives one and its years share one timing class (gun or unstated years beside chip years are not
 * like for like). Floored to the minute, as a race clock reads. Otherwise the neutral count of race.editions.
 */
function raceReading(ctx?: NuggetContext): Nugget {
  const found = resultsFor(ctx);
  const r = found?.race.reading ?? null;
  const classes = r ? Object.keys(r.timing) : [];
  // The verified years behind the reading, by tier: a weaker-source stamp always carries the words "weaker source" (review
  // m1, November 20, 2026). The years must be the reading's own, so a file whose count disagrees states no reading.
  const years = readingYears(found?.race);
  const guard = !!r && r.editions >= MIN_EDITIONS && classes.length === 1 && r.median_s > 0 && years.verified + years.weaker === r.editions;
  const editions = raceEditions(ctx);
    return {
    id: 'race.reading', page: `/courses/${found?.page.slug ?? ''}`, denominator: 'none',
    values: { median_s: r?.median_s ?? NaN, editions: r?.editions ?? 0, timing_classes: classes.length, verified: years.verified, weaker: years.weaker },
    guard,
    headline: r ? `In a typical year, the median finish was *${finishMinute(r.median_s)}*.` : '',
    fallback: editions.guard ? String(editions.headline) : String(editions.fallback),
    figure: guard && r ? { value: finishMinute(r.median_s), sr: `${finishMinute(r.median_s)}`, spoken: finishMinute(r.median_s) } : null,
    key: 'median finish in a typical year',
  };
}

/**
 * The verified years a results page's reading rests on (docs/RACES.md rule 11: the badge-verified editions of the
 * finish-time universe with 100 finishes and a median), counted by tier: plainly verified and verified against a weaker
 * source.
 */
export function readingYears(race: RaceFile | null | undefined): { verified: number; weaker: number } {
  const used = (race?.editions ?? []).filter((e) => e.review !== 'copy' && (e.tier === 'stamped' || e.tier === 'stamped_weaker_source') && e.in_universe && typeof e.median_s === 'number' && typeof e.finishes === 'number' && e.finishes >= 100);
  return { verified: used.filter((e) => e.tier === 'stamped').length, weaker: used.filter((e) => e.tier === 'stamped_weaker_source').length };
}

/**
 * The heading over a results page's line: how far the verified years' medians ran (the reading's lowest and highest), to
 * the minute, under the reading's guard and a spread of a minute or more. Otherwise a plain caption. Where only some of
 * the race's years carry the reading it says how many ("Across 3 of its 5 years"); their status is the badge in the
 * page's meta line, said once (December 22, 2026, the site-ten review, round 3: until then both sentences spelled out
 * the tier, "a typical year (verified, weaker source)", in the largest words of the page).
 */
function raceRange(ctx?: NuggetContext): Nugget {
  const found = resultsFor(ctx);
  const r = found?.race.reading ?? null;
  const reading = raceReading(ctx);
  const guard = reading.guard && !!r && r.highest_s - r.lowest_s >= MOVED_S && finishMinute(r.lowest_s) !== finishMinute(r.highest_s);
  return {
    id: 'race.range', page: `/courses/${found?.page.slug ?? ''}#finish-times`, denominator: 'none',
    values: { lowest_s: r?.lowest_s ?? NaN, highest_s: r?.highest_s ?? NaN, editions: r?.editions ?? 0 },
    guard,
    headline: r ? `Across ${r.editions === found?.page.editions ? `its ${count(r.editions)}` : `${count(r.editions)} of its ${count(found?.page.editions ?? 0)}`} years, the median finish ran from *${finishMinute(r.lowest_s)} to ${finishMinute(r.highest_s)}*.` : '',
    fallback: 'Median finish by year.',
    figure: null,
  };
}

/**
 * Where a race file holds two series under one label (Warsaw: plan decision D29), the sentence that names them, with
 * their years, wherever the page states a reading across years. Null-safe: no series, no claim.
 */
function courseSeries(ctx?: NuggetContext): Nugget {
  const race = ctx?.city ? raceFileByLabel(ctx.city) : null;
  const series = race?.series ?? [];
  const guard = series.length >= 2;
  const named = series.map((s) => `the ${s.name}, ${s.first_year === s.last_year ? s.first_year : `${s.first_year}–${s.last_year}`}`);
  const list = named.length > 1 ? `${named.slice(0, -1).join(', ')}, and ${named[named.length - 1]}` : named[0] ?? '';
  return {
    id: 'course.series', page: `/courses/${race?.slug ?? ''}`, denominator: 'none', values: { series: series.length },
    guard,
    headline: guard ? `This page holds ${series.length === 2 ? 'two' : count(series.length)} races: ${list}.` : '',
    fallback: 'One race.',
    figure: null,
  };
}

// ---------- A course page ----------

/**
 * The line under a course hero for a race with results in years that are not counted (review M9, November 20, 2026: a
 * Frankfurt 2024 runner read "2 counted editions, 2018–2019" and thought the year missing): the years, said to be the
 * ones the strip above draws as dashes ("2012 and 2013, not counted", after "Dashes: " under a strip). The page links it to the edition
 * table, which gives each year's tier (until December 22, 2026 the line counted the tiers too, and never said the words
 * the dashes needed). A course whose every edition with results is counted has no such line.
 */
function courseAlso(ctx?: NuggetContext): Nugget {
  const page = pageFor(ctx);
  const other = (page?.listed ?? []).filter((l) => l.use !== 'counted');
  const guard = !!page && other.length > 0;
  return {
    id: 'course.also', page: `/courses/${page?.slug ?? ''}`, denominator: 'none',
    values: { editions: other.length, first: other[0]?.year ?? NaN, last: other[other.length - 1]?.year ?? NaN },
    guard,
    headline: guard ? `${yearSpans(other.map((l) => l.year))}, not counted.` : '',
    fallback: 'Editions with results.',
    figure: null,
  };
}


/**
 * The line under the hero's sentence (review round 2, December 22, 2026: the first figure a visitor meets had nothing to
 * be read against): where the course's share sits among the other courses #slowdown compares it with, those with three
 * or more counted editions (course.among's own count), "Lower than 19 of 24 other courses we compare." Only for a course with
 * three editions itself; under the guard the line is left out.
 */
function courseStanding(ctx?: NuggetContext): Nugget {
  const page = pageFor(ctx);
  const among = courseAmong(ctx);
  const { higher, lower, courses: n, editions, middle } = among.values as Record<string, number>;
  const guard = among.guard && editions >= MIN_EDITIONS;
  const count = Math.max(higher, lower), side = higher >= lower ? 'Lower' : 'Higher';
  return {
    id: 'course.standing', page: `/courses/${page?.slug ?? ''}`, denominator: 'course',
    values: { higher, lower, courses: n, editions, middle },
    guard,
    headline: middle ? `Near the middle of the ${n + 1} courses we compare.` : `${side} than ${count === n ? `all ${n} other` : `${count} of ${n} other`} courses we compare.`,
    fallback: 'One course of several.',
    figure: null,
  };
}

/**
 * The words under a course hero's figure, up to the term: the figure averages the editions' shares, so with three or
 * more editions they name an average year (plain words for the average edition); with two, the average of the two;
 * with one, its year (no averaging happened). course.slowdown's key is these words and the term.
 */
export function heroKeyLead(editions: number, year: number | undefined): string {
  return editions === 1 ? `of finishes in ${year} had a` : editions === 2 ? 'of finishes, averaged over its two years, had a' : 'of finishes in an average year had a';
}

/** The fewest race mornings #weather draws: two or three dots say nothing a sentence would not. */
export const WEATHER_MIN_MORNINGS = 3;

/** Whether a course page shows #weather: the warmest and coolest mornings 5 °C or more apart, over three or more. */
export const weatherShown = (page: CoursePageData | null) => !!page?.hotCool && page.weather.length >= WEATHER_MIN_MORNINGS;

/**
 * The edition the hero accents (course.slowdown's high end), when its sentence shows: every other section of the page
 * leaves it out of its own sentence and never opens its chart on it, so a reader who scrolls the whole page learns one
 * fact per section, not one edition three times (critic round 5).
 */
export function heroYear(ctx?: NuggetContext): number | null {
  const n = courseSlowdown(ctx);
  return n.guard ? Number(n.values.hi_year) : null;
}

/**
 * The hero: the share of finishes with a sustained slowdown in the average edition (summary.slowdown averages the
 * editions' shares, so the words name the average edition, never a share pooled over every finish), and how far it ran
 * edition by edition. Where the high end was also the course's warmest (or coolest) race morning and the page shows
 * #weather, the sentence says so once, here ("and 54% (2016), its warmest morning"), and #weather compares the other
 * mornings.
 */
function courseSlowdown(ctx?: NuggetContext): Nugget {
  const page = pageFor(ctx);
  const s = page?.summary;
  const city = raceNoun(page?.display ?? ctx?.city ?? 'This course');
  const share = s?.slowdown ?? NaN;
  const [lo, hi] = s?.slowdown_range ?? [NaN, NaN];
  const [loYear, hiYear] = s?.slowdown_range_years ?? [NaN, NaN];
  const held = heldEditions();
  const named = (year: number) => !!page && !held.has(`${page.city}|${year}`);
  const guard = !!s && Number.isFinite(share) && s.editions >= 2 && pct(lo) !== pct(hi) && lo < hi && named(loYear) && named(hiYear);
  const years = s?.years ?? [];
  // Every kept year that prints an end's share is named with it, as the median heading names its ends; past three, the first
  // and how many more (December 23, 2026: "45% (2013)" at Rotterdam left out 2018, which prints 45% too).
  const yearsAt = (v: number) => (page?.editions ?? []).filter((e) => named(e.year) && pct(e.slowdown) === pct(v)).map((e) => e.year);
  const yearsText = (v: number) => { const ys = yearsAt(v); return ys.length > 3 ? `${ys[0]} and ${ys.length - 1} other years` : yearList(ys); };
  // The high end's morning, against every other morning the policy keeps (strictly warmer or cooler than all of them).
  const mornings = weatherShown(page) ? page!.weather.filter((e) => named(e.year)) : [];
  const own = mornings.find((e) => e.year === hiYear);
  const rest = mornings.filter((e) => e.year !== hiYear);
  const end = guard && own && rest.length && yearsAt(hi).length === 1 ? (rest.every((e) => e.temp < own.temp) ? 'warmest' : rest.every((e) => e.temp > own.temp) ? 'coolest' : '') : '';
  return {
    id: 'course.slowdown', page: `/courses/${courseSlug(page?.city ?? city)}`, denominator: 'course', term: TERM,
    values: { city: page?.city ?? city, share, lo, hi, lo_year: loYear, hi_year: hiYear, editions: s?.editions ?? 0, morning: end === 'warmest' ? 1 : end === 'coolest' ? -1 : 0 },
    guard,
    headline: `Edition by edition, between ${pct(lo)} (${yearsText(lo)}) and *${pct(hi)}* (${yearsText(hi)})${end ? `, its ${end} morning` : ''}.`,
    fallback: years.length > 1 ? `Every ${city} edition, ${years[0]} to ${years[years.length - 1]}.` : years.length ? `The ${years[0]} edition.` : `${city}, edition by edition.`,
    figure: shareFigure(share), key: `${heroKeyLead(s?.editions ?? 0, years[0])} sustained slowdown`,
  };
}

/**
 * The net change over the first 5 km, read off the one profile the hero draws, at 5.000 km of the marathon distance: the
 * corrected one the planner's splits use wherever the course has one (AGENTS rule 7 keeps the planner off the supplied
 * route, so the page moves to the planner's: until December 22, 2026 Boston's page said 238 ft and its planner 235 ft),
 * else the route file's (December 24, 2026: until then the supplied first section, 129 ft at Oslo where the profile over
 * it rises 130). The supplied section stands in only where a course draws no profile.
 */
export function firstFiveNet(page: CoursePageData | null): number {
  const inst = page ? courseInstrument(page) : null;
  if (inst) return elevationAt(inst.profile, 5) - elevationAt(inst.profile, 0);
  return page?.terrain?.[0]?.net_m ?? NaN;
}

/**
 * At a glance (1): the net change over the first 5K (firstFiveNet), said only from 30 m either way (a flat start
 * sets no course apart) and never on a profile that reads the water under a bridge. Net, not climb: the elevation
 * section gives each 5K's climb.
 */
function courseStart(ctx?: NuggetContext): CourseNugget {
  const page = pageFor(ctx);
  const net = firstFiveNet(page);
  const has = Number.isFinite(net);
  const guard = has && Math.abs(net) >= NET_MIN_M && !profileUnderWater(page);
  const word = net < 0 ? 'lower' : 'higher';
  const unit = (u: 'mi' | 'km') => (u === 'mi' ? `${ft(net)}\u00a0ft` : `${metres(net)}\u00a0m`);
  return {
    id: 'course.start', page: `/courses/${page?.slug ?? ''}#at-a-glance`, denominator: 'none',
    values: { net_m: net },
    guard,
    headline: both((u) => `The first 5K ends *${unit(u)}* ${word} than it starts.`),
    fallback: has ? 'The first 5K is flat.' : 'The first 5K.',
    figure: guard ? { value: ft(net), unit: 'ft', sr: `${ft(net)} feet` } : null,
    figureKm: guard ? { value: metres(net), unit: 'm', sr: `${metres(net)} metres` } : undefined,
    key: `${word} at 5K than at the start`,
  };
}

/** The section most courses slow most in, and how many share it (courses with a pacing shape). */
export function slowestTally(summaries: { slowest_section?: string }[]): { modal: string | null; k: number; n: number; counts: Map<string, number> } {
  const counts = new Map<string, number>();
  for (const s of summaries) if (s.slowest_section) counts.set(s.slowest_section, (counts.get(s.slowest_section) ?? 0) + 1);
  const n = [...counts.values()].reduce((a, b) => a + b, 0);
  const modal = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
  return { modal, k: modal ? counts.get(modal)! : 0, n, counts };
}

/**
 * How many courses share the usual slowest section, in words where the count adds nothing (round 6: a page that named
 * 25 of 27 here, 26 in its pacing key, 24 in its slowdown H2 and 23 in its goals key read as a miscount). The exact
 * tally is in All numbers.
 */
export function onCourses(k: number, n: number): string {
  if (k === n) return 'every course';
  if (k / n >= 0.85) return 'nearly every course';
  if (k / n > 0.5) return 'most courses';
  return `${k} of ${n} courses`;
}

/**
 * At a glance (2): the median finisher's slowest 5K, said only where it is not the section most courses slow most in
 * (a slowest 5K like nearly every other course's sets nothing apart).
 */
function courseLate(ctx?: NuggetContext): Nugget {
  const page = pageFor(ctx);
  const sections = readInsight<Courses>('courses.json').sections;
  const slowest = page?.summary.slowest_section;
  const i = slowest ? sections.indexOf(slowest) : -1;
  const { modal, counts, n } = slowestTally([...coursePages().values()].map((p) => p.summary));
  const m = modal ? sections.indexOf(modal) : -1;
  const k = modal ? (counts.get(modal) ?? 0) : 0;
  const guard = i >= 0 && m >= 0 && n >= 3 && slowest !== modal;
  const name = sectionOf(i), usual = sectionOf(m);
  const display = TheRace(page?.display ?? 'This course'), mid = theRace(page?.display ?? 'This course');
  // A course of fewer editions says how many before it is set beside the others, as its slowdown H2 does (October 22,
  // 2026: Auckland's slowest 5K, on two editions, read like every other course's).
  const editions = page?.summary.editions ?? 0;
  // "Counted" since November 20, 2026 (review M9): the editions are the counted ones (/methodology#edition-tiers).
  const from = editions > 0 && editions < MIN_EDITIONS ? `From its ${countWord(editions)} ${editions === 1 ? 'counted edition' : 'counted editions'}, ` : '';
  // The row's figure is how much slower than its own average the slowest section runs: a reading, not a section name.
  const v = page?.summary.curve?.length === 9 && i >= 0 ? page.summary.curve[i] : NaN;
  const by = Math.round(Math.abs(v));
  return {
    id: 'course.late', page: `/courses/${page?.slug ?? ''}#at-a-glance`, denominator: 'shape',
    values: { section: slowest ?? '', modal: modal ?? '', k, n, pace: v },
    guard,
    headline: `${from}${from ? mid : display}’s slowest ${stretchOf(i)} is *${name}*; on ${onCourses(k, n)} it’s ${usual}.`,
    fallback: i >= 0 && m >= 0 ? `${display}’s slowest ${stretchOf(i)} is ${name}, as on ${onCourses(k, n)}.` : i >= 0 ? `${display}’s slowest ${stretchOf(i)} is ${name}.` : 'Where the median finish slowed most.',
    figure: i >= 0 && Number.isFinite(v) && v > 0 ? { value: `${by}%`, unit: ' slower', sr: `${by}% slower` } : null,
    // The baseline named (critic round 4: "than average" beside the hills page's "than elsewhere" read as one number). Two
    // sentences since December 22, 2026 (one ran four clauses): the course's own section, then the other courses', counted
    // without this one.
    key: `than its average pace at ${name}, ${mid}’s slowest ${stretchOf(i)}. On ${onCourses(k, n - 1).replace(/(every )(course)/, '$1other $2').replace(/courses$/, 'other courses')} the slowest is ${usual}.`,
  };
}

/**
 * At a glance (3): the 5K section where the course's pacing parts most from the typical course's (each against its own
 * average pace), said from 3 points apart on a course with three or more editions, as one figure: "London runs 3%
 * quicker than the typical course over the first 5K." Where no section parts that far, the course "paces much like the
 * typical course", which the glance says alone when nothing else sets the course apart.
 */
function courseSignature(ctx?: NuggetContext): Nugget {
  const page = pageFor(ctx);
  const s = page?.summary;
  const data = readInsight<Courses>('courses.json');
  const i = s?.signature_section ? data.sections.indexOf(s.signature_section) : -1;
  const curve = s?.curve?.length === 9 ? s.curve : null;
  const here = curve && i >= 0 ? curve[i] : NaN, typical = i >= 0 ? (data.typical_curve[i] ?? NaN) : NaN;
  const pts = s?.signature_points ?? NaN;
  const solid = !!s && !!curve && s.editions >= MIN_EDITIONS && Number.isFinite(pts) && Number.isFinite(here) && Number.isFinite(typical);
  const guard = solid && Math.abs(pts) >= SIGNATURE_MIN;
  const display = TheRace(page?.display ?? 'This course'), mid = theRace(page?.display ?? 'This course');
  const name = sectionOf(i);
  // The figure is how far the section parts from the typical course's: the difference of the two curves, rounded once
  // (2026-12-23, the finishing pass). It was the difference of two whole percentages, so that three printed numbers added
  // up; those two are no longer printed, the tables give one decimal, and Dubai's 12.56 less 9.378 read 4% for a gap of
  // 3.18. Never from the one-decimal values either (Austin's -3.41 would read -3.5). 3 points apart rounds to at least 3.
  const apart = Math.round(here - typical);
  // One figure in runner words (critic round 4: the two percentages and their difference read as three numbers on one
  // screen): how far the section parts from the typical course's, each against its own average pace. The two
  // percentages behind it are in the tables, to one decimal.
  const place = i === 0 ? 'over the first 5K' : i === SECTION_KM.length - 1 ? 'from 40K to the finish' : i > 0 ? `from ${SECTION_KM[i][0]}K to ${SECTION_KM[i][1]}K` : '';
  const side = apart > 0 ? 'slower' : 'quicker';
  return {
    id: 'course.signature', page: `/courses/${page?.slug ?? ''}#at-a-glance`, denominator: 'shape',
    values: { section: s?.signature_section ?? '', here, typical, points: pts, apart, editions: s?.editions ?? 0, typical_like: solid && Math.abs(pts) < SIGNATURE_MIN ? 1 : 0 },
    guard,
    headline: `${display} runs *${Math.abs(apart)}% ${side}* than the typical course ${place}.`,
    fallback: solid ? `${display} paces *much like the typical course*, 5K by 5K.` : 'Its pacing, 5K by 5K.',
    figure: guard ? { value: `${Math.abs(apart)}%`, unit: ` ${side}`, sr: `${Math.abs(apart)}% ${side}` } : null,
    key: solid ? `than on the typical course, at ${name}` : undefined,
  };
}

/** The trend compares the first three editions with the last three: six or more editions, so the two never overlap. */
export const TREND_EDITIONS = 3;
/** The median finish "got quicker" (or slower) from five minutes between the two sets' averages. */
export const TREND_S = 5 * 60;

const floorMinute = (s: number) => finishMinute(s);
const ceilMinute = (s: number) => finishMinute(Math.ceil(s / 60) * 60);
/** Years as a list: "2016", "2016 and 2018", "2015, 2016 and 2018". */
const yearList = (ys: number[]) => (ys.length > 1 ? `${ys.slice(0, -1).join(', ')} and ${ys[ys.length - 1]}` : String(ys[0] ?? ''));

/**
 * #finish-times: what the hero has not told (critic round 5: the hero's readout already gives its year's median). With
 * six or more editions whose first three and last three average five minutes or more apart, the trend ("The median
 * Boston finish got 11 minutes quicker, first three editions to last three."); medians that spread under six
 * minutes, the window every one fell in, its ends rounded outward ("Every median finish fell between 4:10 and 4:16.");
 * (the minutes are those between the two printed averages, which the chart draws);
 * otherwise the range, low end first, accenting the end that is not the hero's edition. A range end another edition
 * shares to the minute names both years. The line opens on the accented end, or on the latest edition other than the
 * hero's. Each named end is a year the source policy neither holds nor copies. Clock times are floored to the minute, as
 * a race clock reads (3:59:36 is 3:59, never 4:00). Two editions: first to latest.
 */
function courseTimes(ctx?: NuggetContext): Nugget {
  const page = pageFor(ctx);
  const eds = page?.editions ?? [];
  const at = (e: { median_s: number }) => finishMinute(e.median_s);
  const held = heldEditions();
  const named = eds.filter((e) => !!page && !held.has(`${page.city}|${e.year}`));
  const lo = named.length ? named.reduce((a, b) => (b.median_s < a.median_s ? b : a)) : undefined;
  const hi = named.length ? named.reduce((a, b) => (b.median_s > a.median_s ? b : a)) : undefined;
  const first = eds[0], last = eds[eds.length - 1];
  const spread = lo && hi ? hi.median_s - lo.median_s : NaN;
  const guard = eds.length >= 3 && !!lo && !!hi && spread >= MOVED_S && at(lo) !== at(hi);
  const hero = heroYear(ctx);
  // The year #weather accents (its warmer morning, told as two facts): this sentence never accents it too.
  const weatherYear = Number(courseWeather(ctx).values.accent_year);
  const k = TREND_EDITIONS;
  const mean = (a: typeof named) => a.reduce((sum, e) => sum + e.median_s, 0) / a.length;
  const drift = named.length >= 2 * k ? mean(named.slice(-k)) - mean(named.slice(0, k)) : NaN;
  const trend = guard && Math.abs(drift) >= TREND_S;
  const steady = guard && !trend && spread < STEADY_S;
  // The range's accent: the low end, unless another section accents its edition (the hero's, or #weather's warmer
  // morning), then the high end, else neither.
  const free = (e: { year: number }) => e.year !== hero && e.year !== weatherYear;
  const accent = guard && !trend && !steady && lo && hi ? [lo, hi].find(free) : undefined;
  const other = accent && lo && hi ? (accent === lo ? hi : lo) : undefined;
  const ranged = guard && !trend && !steady;
  // The line opens on the accented end, else on the latest edition other than the hero's.
  const opening = accent ?? [...named].reverse().find((e) => e.year !== hero) ?? last;
  const yearsAt = (end: { median_s: number }) => named.filter((e) => at(e) === at(end)).map((e) => e.year);
  const endText = (end: { median_s: number }) => (end === accent ? `*${at(end)}*` : at(end)) + ` in ${yearList(yearsAt(end))}`;
  // The two sets' averages are drawn and printed on the chart, so the minutes between them are the printed ones' (floored
  // to the minute as every clock time here): New York City's 4:19 and 4:24 are 5 minutes apart, not the 6 the unrounded
  // averages round to (December 23, 2026, review round 4).
  const early = trend ? mean(named.slice(0, k)) : NaN, late = trend ? mean(named.slice(-k)) : NaN;
  const minutes = Math.abs(Math.floor(late / 60) - Math.floor(early / 60));
  const name = raceNoun(page?.display ?? '');
  return {
    id: 'course.times', page: `/courses/${page?.slug ?? ''}#finish-times`, denominator: 'course',
    values: {
      lo_year: lo?.year ?? NaN, lo_s: lo?.median_s ?? NaN, hi_year: hi?.year ?? NaN, hi_s: hi?.median_s ?? NaN, editions: eds.length,
      steady: steady ? 1 : 0, trend: trend ? 1 : 0, drift_s: drift, early_s: early, late_s: late,
      early_from: trend ? named[0].year : NaN, early_to: trend ? named[k - 1].year : NaN, late_from: trend ? named[named.length - k].year : NaN, late_to: trend ? named[named.length - 1].year : NaN,
      accent_year: accent?.year ?? NaN,
      // The end the line labels: the other end the range names (with no accent, the low end; the line opens on the latest).
      other_year: ranged && lo && hi ? (other ?? lo).year : NaN, open_year: opening?.year ?? NaN, hero_year: hero ?? NaN,
    },
    guard,
    // The medians are of the finishes with all splits (courses.json), not of every finish the results list holds (lead
    // decision D46: Los Angeles 2023 is 5:06 here and 5:17 on the race's list): the readout says so beside its count.
    headline: !lo || !hi ? ''
      : trend ? `The median ${name} finish got *${minutes} minutes ${drift < 0 ? 'quicker' : 'slower'}*, first three editions to last three.`
        : steady ? `Every median ${name} finish fell between ${floorMinute(lo.median_s)} and ${ceilMinute(hi.median_s)}.`
          : `The median ${name} finish ranged from ${endText(lo)} to ${endText(hi)}.`,
    // Within a minute the median "held"; two editions read first to latest.
    fallback: eds.length >= 3 && lo && hi
      ? (at(lo) === at(hi) ? `The median ${name} finish was *${at(lo)}* in every edition.` : `The median ${name} finish held within a minute: ${at(lo)} to *${at(hi)}*.`)
      : eds.length === 2
        ? (at(first) === at(last) ? `The median ${name} finish was *${at(first)}* in both ${first.year} and ${last.year}.` : `The median ${name} finish was ${at(first)} in ${first.year}, *${at(last)}* in ${last.year}.`)
        : first ? `The median ${name} finish in ${first.year}: *${at(first)}*.` : 'Finish times by year.',
    figure: null,
  };
}

/**
 * #elevation: the 5K section with the most climbing on the supplied route. Where its neighbour climbs within 10% of it,
 * the two are one stretch ("25–35K: 333 ft"), both washed, so the heading never names a winner by a few metres. A
 * profile that reads the water under a bridge ranks no climb (profileUnderWater), nor does one that parts from the
 * corrected profile the page's top draws on that very climb (profilesPart; December 23, 2026).
 */
function courseClimb(ctx?: NuggetContext): Nugget {
  const page = pageFor(ctx);
  const t = page?.terrain ?? null;
  const i = t ? t.reduce((b, s, j) => (s.gain_m > t[b].gain_m ? j : b), 0) : -1;
  const top = t && i >= 0 ? t[i].gain_m : NaN;
  const wet = profileUnderWater(page), parts = !!page && profilesPart(page);
  const guard = Number.isFinite(top) && top >= CLIMB_MIN_M && !wet && !parts;
  const [from, to] = guard && t ? biggestClimb(t) : [i, i];
  const gain = guard && to > from ? t![from].gain_m + t![to].gain_m : top;
  const name = from >= 0 ? sectionLabel(SECTION_KM[from][0], SECTION_KM[to][1]) : '—';
  const unit = (u: 'mi' | 'km', m = gain) => (u === 'mi' ? `${ft(m)}\u00a0ft` : `${metres(m)}\u00a0m`);
  return {
    id: 'course.climb', page: `/courses/${page?.slug ?? ''}#elevation`, denominator: 'none',
    values: { section: from, section_to: to, gain_m: gain, under_water: wet ? 1 : 0, profiles_part: parts ? 1 : 0 },
    guard,
    headline: both((u) => `The biggest climb is *${name}*: ${unit(u)}.`),
    fallback: both((u) => (wet || parts ? 'The route, start to finish.' : Number.isFinite(top) ? `No ${stretchOf(i)} climbs more than ${unit(u, top)}.` : 'The route, start to finish.')),
    figure: null,
  };
}

/** #pacing: the pacing type whose share differs most from every course's. */
function courseTypes(ctx?: NuggetContext): Nugget {
  const page = pageFor(ctx);
  // The other courses with 5K splits, their shares pooled by finishes (this course left out of the set it is compared
  // with); the key under the rows names how many.
  const across = page?.typesElsewhere?.courses ?? readInsight<Archetypes>('archetypes.json').courses.length - 1;
  const shares = page?.types?.shares ?? [];
  const all = page?.archetypes ?? [];
  const elsewhere = page?.typesElsewhere?.shares ?? [];
  let i = -1;
  shares.forEach((v, j) => { if (all[j] && Number.isFinite(elsewhere[j]) && (i < 0 || Math.abs(v - elsewhere[j]) > Math.abs(shares[i] - elsewhere[i]))) i = j; });
  const here = i >= 0 ? shares[i] : NaN, every = i >= 0 ? elsewhere[i] : NaN;
  const guard = i >= 0 && Math.abs(here - every) >= TYPE_GAP;
  // The type's name in lower case mid-sentence ("Fewer early drifters here").
  const name = i >= 0 ? `${all[i].name.toLowerCase()}s` : '';
  return {
    id: 'course.types', page: `/courses/${page?.slug ?? ''}#pacing`, denominator: 'shape',
    values: { type: i >= 0 ? all[i].slug : '', here, every, courses: across },
    guard,
    // The comparator once, without its count (the key under the rows names the set).
    headline: `${here > every ? 'More' : 'Fewer'} *${name}* here: ${pct(here)}, against ${pct(every)} elsewhere.`,
    // TYPE_GAP is percentage points (critic round 5: "within 3% of its share" read as a relative 3%).
    fallback: page?.types ? `Paced much like the other courses: every type within ${Math.round(TYPE_GAP * 100)} points of its share on the other courses.` : `No pacing types for ${theRace(page?.display ?? 'this course')}.`,
    figure: null,
  };
}

/**
 * #slowdown's finding, over the strip of every course: how far the courses with three or more editions run, lowest to
 * highest, each named, and where this course sits ("Across 20 courses, sustained slowdowns run from 20% in Valencia to
 * 53% in Los Angeles. Boston sits at 23%."). A course that is itself an end is named there alone. A course with fewer
 * editions is not one of the set, so it says how many years its share is from. The scope is the count, which leaves out
 * the strip's small dots. The count of courses above and below stays in the values: it is the hero's line
 * (course.standing), which the heading had repeated two screens on until December 22, 2026 (the site-ten review, round 3).
 * "Near the middle" is within MIDDLE_SPREAD of as many above as below.
 */
export const MIDDLE_SPREAD = 2;
function courseAmong(ctx?: NuggetContext): Nugget {
  const page = pageFor(ctx);
  const s = page?.summary;
  const others = [...coursePages().values()].map((p) => p.summary).filter((o) => o.city !== s?.city && o.editions >= MIN_EDITIONS);
  // Counted on the shares as printed (October 21, 2026: Valencia's 19.9% was "lower than all" beside Hamburg's 20.2%,
  // both printed 20%): a course that prints the same share is neither above nor below.
  const printed = (v: number) => Number(pct(v).replace('%', ''));
  const higher = s ? others.filter((o) => printed(o.slowdown) > printed(s.slowdown)).length : 0;
  const lower = s ? others.filter((o) => printed(o.slowdown) < printed(s.slowdown)).length : 0;
  const n = others.length;
  const solid = !!s && s.editions >= MIN_EDITIONS;
  const middle = solid && Math.abs(higher - lower) <= MIDDLE_SPREAD;
  const fewer = higher >= lower;
  const count = fewer ? higher : lower;
  const guard = !!s && s.editions >= 1 && n >= 5 && (middle || count > 0);
  const name = TheRace(page?.display ?? 'This course');
  const share = pct(s?.slowdown ?? NaN);
  // The set the heading's range is over: the same courses the hero's line counts, and this one where it is of them.
  const set = solid && s ? [...others, s] : others;
  const end = (dir: 1 | -1) => set.reduce<(typeof set)[number] | undefined>((a, b) => (a && (b.slowdown - a.slowdown) * dir >= 0 ? a : b), undefined);
  const lo = end(1), hi = end(-1);
  // This course is an end where it prints an end's share, so no other course is named for a share it has too.
  const isLow = solid && !!s && !!lo && printed(s.slowdown) === printed(lo.slowdown), isHigh = solid && !!s && !!hi && printed(s.slowdown) === printed(hi.slowdown);
  // The accent never breaks across lines ("20% in Valencia" stays together).
  const nb = (t: string) => t.replace(/ /g, '\u00a0');
  const at = (o: (typeof set)[number] | undefined, own: boolean) => (own ? `*${nb(`${share} ${inRace(page?.display ?? 'this course')}`)}*` : o ? `${pct(o.slowdown)} ${inRace(displayCity(o.city))}` : '');
  const range = `Across ${set.length}${solid ? '' : ' other'} courses, sustained slowdowns run from ${at(lo, isLow)} to ${at(hi, isHigh)}.`;
  // A course outside the set may print a share outside the set's range: the sentence says so, rather than "from 20% to 53%"
  // and "sits at 18%" in one breath (December 23, 2026).
  const beyond = solid || !s || !lo || !hi ? '' : printed(s.slowdown) < printed(lo.slowdown) ? 'lower' : printed(s.slowdown) > printed(hi.slowdown) ? 'higher' : '';
  return {
    id: 'course.among', page: `/courses/${page?.slug ?? ''}#slowdown`, denominator: 'course',
    values: { share: s?.slowdown ?? NaN, higher, lower, courses: n, editions: s?.editions ?? 0, middle: middle ? 1 : 0, set: set.length, lowest: lo?.slowdown ?? NaN, highest: hi?.slowdown ?? NaN },
    guard,
    headline: isLow || isHigh ? range : `${range} ${name}${solid ? '' : `, from ${s?.editions === 1 ? 'one year' : `${countWord(s?.editions ?? 0)} years`},`} ${beyond ? `is ${beyond} still at` : 'sits at'} *${share}*.`,
    fallback: `${name} beside every course.`,
    figure: null,
  };
}

/**
 * A course's goal share "parts" from the other courses' from 2 points apart as the page prints them (critic round 5: the
 * rule ran on unrounded shares, so "12%, about the same" sat over a ring drawn at 15%); within one printed point the two
 * are about the same.
 */
export const GOAL_GAP_MIN = 2;

/**
 * #goals: of finishes on the lead goal's pace through 20K here (their 5–20K pace within 2% of it), the share that made
 * the goal (the denominator said first), against the same share across the other courses (their rows pooled by
 * finishes, lib/course-page.ts pooledGoal), so a runner can tell a hard course from a kind one. Both shares are said,
 * except within one printed point, where the two are "about the same".
 */
function courseGoal(ctx?: NuggetContext): Nugget {
  const page = pageFor(ctx);
  const line = page?.goals.find((g) => g.goal === LEAD_GOAL) ?? null;
  const row = line?.row ?? null;
  const every = line?.every ?? null;
  const guard = !!row && row.n >= 100;
  const g = goalText(LEAD_GOAL);
  // The gap between the two shares as printed (pct), so the words never disagree with the figures beside them.
  const printed = (v: number) => Number(pct(v).replace('%', ''));
  const gap = row && every ? Math.abs(printed(row.under) - printed(every.under)) : 0;
  // Against the other courses (this one left out of the pool), named once without their count: the key names the set.
  const against = !every ? '' : gap >= GOAL_GAP_MIN ? `, against ${pct(every.under)} elsewhere` : ', about the same as elsewhere';
  return {
    id: 'course.goal', page: `/courses/${page?.slug ?? ''}#goals`, denominator: 'tool',
    values: { goal: LEAD_GOAL, under: row?.under ?? NaN, n: row?.n ?? 0, every: every?.under ?? NaN, every_n: every?.n ?? 0, every_courses: every?.courses ?? 0 },
    guard,
    headline: `Of ${raceNoun(page?.display ?? '')} finishes on ${g} pace through 20K, *${pct(row?.under ?? NaN)}* made ${g}${against}.`,
    fallback: page?.goals.length ? `Goal times from 3:00 to 5:00 on ${theRace(page.display)}.` : `No goal times for ${theRace(page?.display ?? 'this course')}.`,
    figure: row ? shareFigure(row.under) : null,
  };
}

/**
 * #weather: the warmest and coolest race mornings other than the hero's edition (critic round 5: the hero already tells
 * that year's share and its start; where it was the warmest or coolest morning, the hero says so once), at least the
 * screen's gap apart (5 °C). A share both mornings round to is said once; any other pair is told as two facts, with
 * no word on whether they are alike or apart (until December 22, 2026 shares under five points apart read "had about the
 * same share": the one heading that said nothing, over two dots it did not name; the site-ten review, round 3). Where the hero called its edition the warmest or coolest morning, the sentence opens "Apart from
 * {year}". Where the other mornings are closer than the screen's gap, the guard fails and the page leaves #weather out
 * (round 6: a temperature span is not a finding). Held and copied editions are never named.
 */
function courseWeather(ctx?: NuggetContext): Nugget {
  const page = pageFor(ctx);
  const w = page?.weather ?? [];
  const lo = w.length ? Math.min(...w.map((e) => e.temp)) : NaN, hi = w.length ? Math.max(...w.map((e) => e.temp)) : NaN;
  const held = heldEditions();
  const hero = heroYear(ctx);
  const pool = w.filter((e) => !!page && !held.has(`${page.city}|${e.year}`) && e.year !== hero);
  // Ties go to the later edition. (The published pair, Python's max over the years in order, keeps the earlier; only the
  // year named can differ, never the 5 °C gate.)
  const hot = pool.length ? pool.reduce((a, b) => (b.temp >= a.temp ? b : a)) : null;
  const cool = pool.length ? pool.reduce((a, b) => (b.temp <= a.temp ? b : a)) : null;
  const minGap = readInsight<Courses>('courses.json').weather.pairs.min_gap_c;
  const apartC = hot && cool ? Math.round((hot.temp - cool.temp) * 10) / 10 : NaN;
  // The warmest and coolest mornings each stand alone at their printed temperature, in both units: where another morning
  // in the pool prints the same (October 22, 2026: Warsaw's 2015, 2019 and 2021 all at 58°F, with 24%, 35% and 36%;
  // Copenhagen's 2015 and 2025 both at 48°F, with 31% and 19%), the pair rests on a difference no reader can see, so the
  // page leaves #weather out, as it does for mornings too close to compare.
  const alone = (e: (typeof pool)[number]) => (['mi', 'km'] as const).every((u) => pool.filter((o) => temp(o.temp, u) === temp(e.temp, u)).length === 1);
  const guard = weatherShown(page) && !!hot && !!cool && hot.year !== cool.year && apartC >= minGap && alone(hot) && alone(cool);
  const same = guard && pct(hot!.slowdown) === pct(cool!.slowdown);
  // Where the hero's edition, left out of the pool, was as warm as the warmest morning the section names or as cool as
  // the coolest (the hero's "its warmest morning", or a tie: October 21, 2026, Frankfurt 2019 and 2022 both at 57°F), the
  // section says it leaves that year out ("Apart from 2022, …"), so it never seems to deny what the hero has just shown
  // (round 6: "warm or cool, about the same share" under a hero whose worst year was its warmest).
  const heroMorning = w.find((e) => e.year === hero);
  const named = guard && !!heroMorning && (heroMorning.temp >= hot!.temp || heroMorning.temp <= cool!.temp);
  const lead = (rest: string) => (named ? `Apart from ${hero}, ${rest.charAt(0).toLowerCase()}${rest.slice(1)}` : rest);
  // The sentence says why these two years (December 23, 2026, review round 4: a bare pair of years read as a trend, or as
  // picked at random): they are the warmest and coldest starts. Only where no other morning on the chart, a held edition's
  // among them, is as warm or as cold; else the two are told by their temperatures alone.
  const ends = guard && w.every((e) => e.year === hero || e.year === hot!.year || e.year === cool!.year || (e.temp < hot!.temp && e.temp > cool!.temp));
  const share = (e: { slowdown: number }) => pct(e.slowdown);
  return {
    id: 'course.weather', page: `/courses/${page?.slug ?? ''}#weather`, denominator: 'course',
    values: guard ? { hot_year: hot!.year, hot_temp: hot!.temp, hot_share: hot!.slowdown, cool_year: cool!.year, cool_temp: cool!.temp, cool_share: cool!.slowdown, editions: w.length, hero_year: hero ?? NaN, apart: named ? 1 : 0, ends: ends ? 1 : 0,
      // The warmer morning's start is the accent, and its dot the chart's one orange mark.
      accent_year: hot!.year }
      : { editions: w.length, coolest: lo, warmest: hi, hero_year: hero ?? NaN, accent_year: NaN },
    guard,
    // Two mornings whose shares round alike say the share once: the point is that it did not move.
    headline: !guard ? '' : ends ? both((u) => {
      const [h, c] = [`*${temp(hot!.temp, u)}* in ${hot!.year}`, `${temp(cool!.temp, u)} in ${cool!.year}`];
      if (same) return lead(`The warmest start, ${h}, and the coldest, ${c}: the same ${share(hot!)} had a sustained slowdown.`);
      return named ? `Apart from ${hero}, the warmest start was ${h}: ${share(hot!)} had a sustained slowdown. The coldest was ${c}: ${share(cool!)}.`
        : `The warmest start, ${h}: ${share(hot!)} had a sustained slowdown. The coldest, ${c}: ${share(cool!)}.`;
    }) : both((u) => lead(same
      ? `At *${temp(hot!.temp, u)}* in ${hot!.year} and at ${temp(cool!.temp, u)} in ${cool!.year}, the same ${pct(hot!.slowdown)} had a sustained slowdown.`
      : `At *${temp(hot!.temp, u)}* in ${hot!.year}, ${pct(hot!.slowdown)} had a sustained slowdown. At ${temp(cool!.temp, u)} in ${cool!.year}, ${pct(cool!.slowdown)}.`)),
    fallback: both((u) => w.length >= 2 ? `Race mornings from ${temp(lo, u)} to ${temp(hi, u)}.` : w.length ? `One race morning: ${temp(lo, u)} at the start.` : 'Race mornings.'),
    figure: null,
  };
}

export const COURSE_NUGGETS: Record<string, Builder> = {
  'courses.index': coursesIndex,
  'courses.pages': coursesPages,
  'race.editions': raceEditions,
  'race.reading': raceReading,
  'race.range': raceRange,
  'course.series': courseSeries,
  'course.also': courseAlso,
  'course.slowdown': courseSlowdown,
  'course.standing': courseStanding,
  'course.start': courseStart,
  'course.late': courseLate,
  'course.signature': courseSignature,
  'course.times': courseTimes,
  'course.climb': courseClimb,
  'course.types': courseTypes,
  'course.among': courseAmong,
  'course.goal': courseGoal,
  'course.weather': courseWeather,
};

/** The nuggets a course page builds with its city (index.ts CONTEXT_NUGGETS). */
export const COURSE_CONTEXT_NUGGETS = ['course.also', 'course.slowdown', 'course.standing', 'course.start', 'course.late', 'course.signature', 'course.times', 'course.climb', 'course.types', 'course.among', 'course.goal', 'course.weather'] as const;

/** The nuggets a results page builds with its race label, and the series line any race page builds (index.ts CONTEXT_NUGGETS). */
export const RACE_CONTEXT_NUGGETS = ['race.editions', 'race.reading', 'race.range', 'course.series'] as const;
