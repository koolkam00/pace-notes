/**
 * Nuggets for the analyses and /slowdown's beats (WP3; the redesign spec, section 5). Every headline number and every
 * directional word on these pages comes from here, read from the verified files at build, with a guard for what the
 * sentence asserts and a neutral fallback. Each builder has a pure `…From(data)` twin so scripts/verify-nuggets.cjs
 * (through scripts/nuggets/analyses.cjs) can recount it independently and render every fallback on fixtures.
 *
 * No literal selectors: bands, sections, courses and editions are chosen by argmin or argmax of the nugget's own
 * values, by the band definitions in the data (upper edges, temperature bounds), or by order, never by a name or index.
 */
import { getAllFinisherContextStart } from '@/lib/all-finisher-context-server';
import { bandWords, type AllFinisherGroup } from '@/lib/all-finisher-context';
import { EXAMPLE_PROFILE } from '@/lib/analysis-profile';
import { getCheckpointCurve, getCheckpointDefault, getCityData, getTerrainDefault, terrainSections, type CushionPoint, type TerrainSection } from '@/lib/analysis-server';
import { readInsight } from '@/lib/insights-server';
import type { Kick } from '@/lib/insights';
import { percentUnder } from '@/lib/personalized';
import type { CityData, Distribution, PersonalCohort } from '@/lib/personalized-types';
import { getStudyEvidence } from '@/lib/research-data';
import { MARATHON_SECTION_ENDS } from '@/lib/section-labels';
import { terrainReading } from '@/lib/terrain-reading';
import { getWeatherEvidence } from '@/lib/weather-data';
import { medianChange, slowingPair } from '@/lib/weather-display';
import type { WeatherCandidate } from '@/lib/weather-types';
import { MARATHON_KM, distance, paceValue, type UnitSystem } from '@/lib/units';
import { clock, count, countWord, delta, hm, ms, pct, sectionLabel, spokenPct, spokenTime, temp } from './format';
import { capitalize, shareFigure, type Builder } from './build';
import type { Nugget, NuggetFigure } from './types';

const GOAL = EXAMPLE_PROFILE.goal;
const both = (f: (u: UnitSystem) => string) => ({ mi: f('mi'), km: f('km') });
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** Section i of the nine (0–5K … 40K–finish). */
const section = (i: number) => sectionLabel(i ? MARATHON_SECTION_ENDS[i - 1] : 0, MARATHON_SECTION_ENDS[i]);
/** A course's display name. */
export const courseName = (city: string) => (city === 'New York' ? 'New York City' : city);
/**
 * How much slower pace a is than pace b (seconds per km), in whole seconds per mile or km: the difference of the two
 * paces as paceLabel prints them (9:50/mi less 9:09/mi is 41), never the raw gap rounded (40).
 */
const paceGap = (a: number, b: number, u: UnitSystem) => Math.round(paceValue(a, u)) - Math.round(paceValue(b, u));
/** A gap in words: "25 seconds a mile", "15 seconds a kilometer". */
const gapWords = (s: number, u: UnitSystem) => `${s} seconds a ${u === 'mi' ? 'mile' : 'kilometer'}`;
/** One decimal, en-US. */
const one = (v: number) => (Math.round(v * 10) / 10).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

// ---------- Chapter 02 · starting pace ----------

type BankBand = Kick['bank']['bands'][number];
/**
 * What a fast opening gave back from 5K on, as a multiple of what it banked by 5K, in words: "almost three times",
 * "more than twice", or "more than" below one and a half. The receipt under the H1 carries the two times (round 6:
 * the H1 and the receipt said 2:44 and 5:06 twice, so the H1 gives the meaning).
 */
export function gaveBackWords(open_s: number, finish_s: number): string {
  const r = (finish_s - open_s) / -open_s;
  const n = Math.round(r);
  if (!(r > 1) || n < 2) return 'more than';
  return `${r < n ? 'almost' : 'more than'} ${n === 2 ? 'twice' : `${countWord(n)} times`}`;
}
/** The fastest opening band (argmin of its banked time), what it banked, where it finished, and its sustained slowdowns. */
export function kickBankFrom(bands: BankBand[]): Nugget {
  const fastest = bands.filter((b) => b.n >= 100).reduce<BankBand | null>((a, b) => (!a || b.open_s < a.open_s ? b : a), null);
  const ok = !!fastest && fastest.open_s < 0 && fastest.finish_s > 0;
  const said = bandWords(fastest?.label ?? '');
  return {
    id: 'kick.bank', page: '/analyses/starting-pace', denominator: 'kick', term: '/methodology#sustained-slowdown',
    values: fastest ? { band: fastest.label, n: fastest.n, open_s: fastest.open_s, after20_s: fastest.after20_s, finish_s: fastest.finish_s, slowdown: fastest.slowdown, expected: fastest.expected } : {},
    guard: ok,
    // The meaning, in words; the receipt under it adds up the two times (banked by 5K, behind at the finish).
    headline: `A first 5K ${said} gave back *${ok ? gaveBackWords(fastest!.open_s, fastest!.finish_s) : 'more than'}* what it banked.`,
    fallback: 'How a fast first 5K finished, against the same pace.',
    // The figure is the receipt's result as it prints it ("5:06 behind"); the key is the finding in two phone lines,
    // and it names whom the finish was behind (runners of the same 5–20K pace), because it is read away from the page,
    // on home and the contents (round 5).
    figure: fastest ? { value: ms(fastest.finish_s), sr: `${spokenTime(Math.abs(fastest.finish_s))} ${fastest.finish_s > 0 ? 'behind' : 'ahead'}`, spoken: spokenTime(Math.abs(fastest.finish_s)) } : null,
    key: `${fastest && fastest.finish_s < 0 ? 'ahead of' : 'behind'} same-pace runners at the finish, after a first 5K ${said}`,
  };
}

type CurvePoint = Kick['bank']['curve'][number];
/** A one-point opening bin in words: lo = 2 → "2–3% slower", lo = −3 → "2–3% faster", lo = −1 → "within 1% of even". */
export function openingWords(lo: number): string {
  if (lo >= 0) return `${lo}–${lo + 1}% slower`;
  if (lo + 1 <= 0) return `${Math.abs(lo + 1)}–${Math.abs(lo)}% faster`;
  return 'within 1% of even';
}
/** How close to the best bin's finish a neighbouring bin must be to share its plateau, in seconds. */
export const PLATEAU_S = 10;
/**
 * The opening bins that finished best against the same pace: the bin with the best average finish (argmin of finish_s)
 * and every neighbouring 1% bin, run unbroken, within PLATEAU_S of it. A one-second winner on a flat stretch is a near
 * tie, so the sentence names the band and how close it is ("A first 5K 1–4% slower than the pace that followed finished
 * best, all within 6 seconds of each other"), never one bin. The guard holds while the band is on the slower side and
 * ahead of the same pace.
 */
export function sweetBand(curve: CurvePoint[]): { best: CurvePoint; from: number; to: number; spread: number; bins: CurvePoint[] } | null {
  const usable = curve.filter((c) => c.n >= 100).sort((a, b) => a.lo - b.lo);
  const best = usable.reduce<CurvePoint | null>((a, b) => (!a || b.finish_s < a.finish_s ? b : a), null);
  if (!best) return null;
  const i = usable.indexOf(best);
  const near = (c: CurvePoint | undefined, prev: CurvePoint) => !!c && Math.abs(c.lo - prev.lo) === 1 && c.finish_s - best.finish_s <= PLATEAU_S;
  let a = i, b = i;
  while (near(usable[a - 1], usable[a])) a -= 1;
  while (near(usable[b + 1], usable[b])) b += 1;
  const bins = usable.slice(a, b + 1);
  return { best, from: bins[0].lo, to: bins[bins.length - 1].lo + 1, spread: Math.max(...bins.map((c) => c.finish_s)) - best.finish_s, bins };
}
export function kickSweetSpotFrom(curve: CurvePoint[]): Nugget {
  const band = sweetBand(curve);
  const best = band?.best ?? null;
  const words = band ? (band.bins.length > 1 && band.from >= 0 ? `${band.from}–${band.to}% slower` : openingWords(band.from)) : '';

  return {
    id: 'kick.sweetspot', page: '/analyses/starting-pace#sweet-spot', denominator: 'kick',
    values: band && best ? { lo: band.from, hi: band.to, best_lo: best.lo, spread_s: band.spread, bins: band.bins.length, n: best.n, finish_s: best.finish_s, after20_s: best.after20_s, slowdown: best.slowdown } : {},
    guard: !!band && !!best && band.from >= 0 && best.lo > 0 && band.bins.every((c) => c.finish_s < 0),
    // Short: the band only, against the 5–20K pace it is measured on ("the rest" read as the rest of the field, critic
    // round 5); the washed band on the curve shows how flat its top is.
    // An observed average, said as one (December 19, 2026: "Best: a first 5K …" read as advice; rule 12).
    headline: `Best average finish: a first 5K *${words}* than the next 15K.`,
    fallback: best ? `The best average finish went with a first 5K ${openingWords(best.lo)} than the pace that followed.` : 'The finish against the same pace, by first 5K.',
    figure: best ? { value: delta(best.finish_s), sr: `${spokenTime(Math.abs(best.finish_s))} ${best.finish_s < 0 ? 'ahead' : 'behind'}` } : null,
  };
}

// ---------- Chapter 02 · downhill starts ----------

type OpeningBand = { id: string; label: string; lower?: number | null; upper?: number | null };
/** The opening bands more than 5% faster than the pace that followed: those whose faster edge is at most −5. */
const fastBands = (bands: OpeningBand[]) => bands.filter((b) => typeof b.upper === 'number' && b.upper <= -5).map((b) => b.id);

/**
 * The findings that are nulls (round 6): their accent is set in ink italic, never the signal, so a null looks null
 * (AnalysisShell and the race-day weather tabs read this; verify-ten-analyses checks the rendered H1s).
 */
export const NULL_FINDINGS: readonly string[] = ['downhill.opening', 'weather.wind'];

/** The share of finishes that opened more than 5% fast, downhill-start courses against the rest. */
export function downhillOpeningFrom(groups: AllFinisherGroup[], bands: OpeningBand[]): Nugget {
  const fast = new Set(fastBands(bands));
  const share = (terrain: 'downhill' | 'other') => {
    const rows = groups.filter((g) => g.terrain === terrain);
    const total = rows.reduce((s, g) => s + g.n, 0);
    return { share: total ? rows.filter((g) => fast.has(g.opening ?? '')).reduce((s, g) => s + g.n, 0) / total : NaN, total, courses: rows.reduce((m, g) => Math.max(m, g.city_n), 0) };
  };
  const a = share('downhill'), b = share('other');
  const ok = finite(a.share) && finite(b.share) && a.total >= 100 && b.total >= 100 && Math.abs(a.share - b.share) < 0.02;
  return {
    id: 'downhill.opening', page: '/analyses/downhill-start', denominator: 'eligible',
    values: { downhill: a.share, other: b.share, downhill_n: a.total, other_n: b.total, courses: a.courses, bands: fast.size },
    guard: ok,
    headline: 'A downhill start didn’t mean *more fast starts*.',
    fallback: `${pct(a.share)} of downhill-start finishes ran the first 5K more than 5% faster than the next 15K; elsewhere ${pct(b.share)}.`,
    // One number when both sides round to it (the finding is that they match), else the pair.
    figure: !finite(a.share) ? null : pct(a.share) === pct(b.share)
      ? { value: pct(a.share).replace('%', ''), unit: '%', sr: `${spokenPct(a.share)} on downhill-start courses and elsewhere`, spoken: spokenPct(a.share) }
      : { value: `${pct(a.share).replace('%', '')} · ${pct(b.share).replace('%', '')}`, unit: '%', sr: `${spokenPct(a.share)} on downhill-start courses, ${spokenPct(b.share)} elsewhere`, spoken: `${spokenPct(a.share)} and ${spokenPct(b.share)}` },
    // A null reads as one: the key says the share was the same either way.
    // A subject and the null said plainly (round 6: "opened over 5% fast, downhill start or not" had neither),
    // and what "fast" is measured against (December 23, 2026: "opened over 5% fast" named no comparison).
    key: pct(a.share) === pct(b.share) ? 'of finishes ran the first 5K over 5% faster than the next 15K, downhill start or not' : 'of finishes ran the first 5K over 5% faster than the next 15K: downhill-start courses · every other course',
  };
}

/**
 * The downhill-start courses, from the data: the course of every edition the downhill groups hold, by the edition's label
 * (December 23, 2026: read off the courses table, which leaves out a course with too few editions for a row of its own, it
 * named two of the three the figure counts, so the page's dek fell back).
 */
export function downhillCourses(groups: Pick<AllFinisherGroup, 'terrain' | 'edition_indices'>[], editions: { index: number; city: string }[]): string[] {
  const down = new Set(groups.filter((g) => g.terrain === 'downhill').flatMap((g) => g.edition_indices ?? []));
  return [...new Set(editions.filter((e) => down.has(e.index)).map((e) => e.city))].sort((a, b) => a.localeCompare(b, 'en'));
}

/** Two shares "differ" from 2 whole percentage points; within a point or so they are the same. */
export const BAND_GAP = 2;
/** "Slightly fewer": at most this many whole points fewer in any band. */
export const BAND_SLIGHT = 5;

/**
 * Band by band, the pattern across every opening band, never its widest gap (critic round 4: picking the band with the
 * widest gap sold the best case of a near-null). The H2 says "similar or slightly fewer" while no band has 2 or more
 * points more sustained slowdowns on the downhill-start courses, none has more than 5 points fewer, and at least one
 * has 2 or more fewer; "about the same" while every band is within a point or so. `fewer` and `more` count the bands
 * 2 points or more apart each way, for the chart's spoken label.
 */
export function downhillBandsFrom(groups: AllFinisherGroup[], bands: OpeningBand[]): Nugget {
  const pairs = bands.map((band) => ({ band, down: groups.find((g) => g.terrain === 'downhill' && g.opening === band.id), other: groups.find((g) => g.terrain === 'other' && g.opening === band.id) }))
    .filter((p) => p.down && p.other && p.down.n >= 100 && p.other.n >= 100);
  const gaps = pairs.map((p) => Math.round(p.other!.slowdown_pct) - Math.round(p.down!.slowdown_pct));
  const fewer = gaps.filter((g) => g >= BAND_GAP).length;
  const more = gaps.filter((g) => g <= -BAND_GAP).length;
  const total = pairs.length;
  const widest = gaps.length ? Math.max(...gaps) : NaN;
  const pattern = total < 3 || more > 0 || !(widest <= BAND_SLIGHT) ? null : fewer > 0 ? 'fewer' : 'same';
  return {
    id: 'downhill.bands', page: '/analyses/downhill-start#by-band', denominator: 'eligible', term: '/methodology#sustained-slowdown',
    values: { fewer, more, total, widest },
    guard: pattern !== null,
    headline: pattern === 'same' ? 'Band by band, downhill starts had *about the same* sustained slowdowns.'
      : 'Band by band, downhill starts had *similar or slightly fewer* sustained slowdowns.',
    fallback: 'Sustained slowdown by first-5K pace: downhill starts and the rest.',
    figure: null,
  };
}

// ---------- Chapter 03 · pacing pattern ----------

/** Finishes near the goal against even goal pace: the fastest and slowest 5K, and the first section slower than even. */
export function patternFrom(paces: number[], goal = GOAL): Nugget {
  const even = (goal * 60) / MARATHON_KM;
  const ok0 = paces.length === MARATHON_SECTION_ENDS.length && paces.every(finite);
  const fast = ok0 ? paces.reduce((b, p, i) => (p < paces[b] ? i : b), 0) : -1;
  const slow = ok0 ? paces.reduce((b, p, i) => (p > paces[b] ? i : b), 0) : -1;
  const turn = ok0 ? paces.findIndex((p, i) => i > fast && p > even) : -1;
  const ok = ok0 && paces[fast] < even && even < paces[slow] && fast < slow && turn > 0;
  const late = (u: UnitSystem) => paceGap(paces[slow], even, u);
  return {
    id: 'pattern.profile', page: '/analyses/pacing-pattern', denominator: 'eligible',
    values: ok0 ? { goal_min: goal, even_s: even, fast_i: fast, slow_i: slow, turn_i: turn, fast_s: paces[fast], slow_s: paces[slow] } : {},
    guard: ok,
    // In words a runner says ("25 seconds a mile"); the page's dek says where the slowing began and peaked.
    headline: both((u) => `Near ${hm(goal)}, finishes ran ${gapWords(paceGap(even, paces[fast], u), u)} fast early and *${late(u)} slow* late.`),
    fallback: `How finishes near ${hm(goal)} paced each 5K, against even ${hm(goal)} pace.`,
    // The figure is the H1's late number (how far the slowest 5K ran behind even pace), never the slowest 5K's name: that
    // 35–40K is the slowest 5K is true on almost every course, so the name alone teaches nothing.
    figure: ok ? { value: String(late('mi')), unit: '\u00a0s/mi', sr: gapWords(late('mi'), 'mi') } : null,
    ...(ok ? { figureKm: { value: String(late('km')), unit: '\u00a0s/km', sr: gapWords(late('km'), 'km') } } : {}),
    key: `slower than even pace at ${ok ? section(slow) : ''}, for finishes near ${hm(goal)}`,
  };
}

// ---------- Chapter 04 · checkpoint ----------

/** Of finishes on even goal pace at the mat (the band holding it), the share that got under the goal. */
export function checkpointUnderFrom(row: { n: number; elapsed: number; finish: number[] } | null, share: number, goal = GOAL, mat = 30): Nugget {
  const ok = !!row && row.n >= 100 && finite(share);
  return {
    id: 'checkpoint.under', page: '/analyses/checkpoint', denominator: 'eligible',
    values: { goal_min: goal, mat_km: mat, band_min: row?.elapsed ?? NaN, n: row?.n ?? NaN, share, median_s: row?.finish[1] ?? NaN },
    guard: ok && share < 0.5,
    headline: `On even ${hm(goal)} pace at ${mat}K, only *${pct(share)}* got under ${hm(goal)}.`,
    fallback: `On even ${hm(goal)} pace at ${mat}K, ${pct(share)} of finishes got under ${hm(goal)}.`,
    // The key is the finding; the group's 2-minute band at the mat is the page's (no other key names this goal at this
    // mat, which verify-nuggets checks).
    figure: shareFigure(share), key: `of finishes on even ${hm(goal)} pace at ${mat}K still got under ${hm(goal)}`,
  };
}

/** The 30K split from which half the finishes got under the goal (interpolated between bands), against even pace. */
export function cushionAt(curve: CushionPoint[]): number {
  for (let i = 0; i + 1 < curve.length; i++) {
    const a = curve[i], b = curve[i + 1];
    if (a.share >= 0.5 && b.share < 0.5 && b.elapsed - a.elapsed === 2) return a.elapsed + 1 + ((a.share - 0.5) / (a.share - b.share)) * 2;
  }
  return NaN;
}
export function checkpointCushionFrom(curve: CushionPoint[], goal = GOAL, mat = 30): Nugget {
  const even = (goal * mat) / MARATHON_KM;
  const at = cushionAt(curve);
  const ahead = even - at;
  const minutes = Math.round(ahead);
  return {
    id: 'checkpoint.cushion', page: '/analyses/checkpoint#cushion', denominator: 'eligible',
    values: { goal_min: goal, mat_km: mat, even_min: even, half_at_min: at, ahead_min: ahead },
    guard: finite(at) && minutes >= 1,
    // "About half": the 50% point is interpolated between 2-minute bands, and the readout opens on the band holding it.
    headline: `About half made ${hm(goal)} from *${countWord(minutes)} ${minutes === 1 ? 'minute' : 'minutes'}* ahead of pace at ${mat}K.`,
    fallback: `At ${mat}K, the share that got under ${hm(goal)}, by split.`,
    figure: finite(at) ? { value: clock(at * 60).replace(/:\d\d$/, ''), sr: `${spokenTime(at * 60)} at ${mat}K` } : null,
  };
}

// ---------- Chapter 05 · where time is gained ----------

/** Finishes just over the goal against just under it, section by section: the gap at the finish and its share after 20K. */
export function sectionsSplitFrom(near: { below: { durations: number[]; n: number }; above: { durations: number[]; n: number } } | null, goal = GOAL): Nugget {
  const d = near ? near.above.durations.map((a, i) => a - near.below.durations[i]) : [];
  const total = d.reduce((s, v) => s + v, 0);
  const after = d.filter((_, i) => MARATHON_SECTION_ENDS[i] > 20).reduce((s, v) => s + v, 0);
  const share = total > 0 ? after / total : NaN;
  const widest = d.length ? d.reduce((b, v, i) => (v > d[b] ? i : b), 0) : -1;
  const distance = (MARATHON_KM - 20) / MARATHON_KM;
  const ok = !!near && near.below.n >= 100 && near.above.n >= 100 && d.length === MARATHON_SECTION_ENDS.length && total > 0;
  return {
    id: 'sections.split', page: '/analyses/where-time-is-gained', denominator: 'eligible',
    values: { goal_min: goal, gap_s: total, after20_s: after, share, widest_i: widest, widest_s: d[widest] ?? NaN, below_n: near?.below.n ?? NaN, above_n: near?.above.n ?? NaN },
    guard: ok && share > distance,
    // Who comes first, then the share (December 23, 2026: "66% of the 4:51 gap" opened on a gap nobody had been told of);
    // the page's dek says whose gap it is and how wide.
    headline: `Just missing ${hm(goal)}: *${pct(share)}* of the gap opened after 20K.`,
    fallback: `Just under and just over ${hm(goal)}: ${ms(total)} apart at the finish, section by section.`,
    // The figure is where the gap opened (the H1's accent), not its size: two neighbouring five-minute bands are always
    // about five minutes apart, so the size alone teaches nothing.
    figure: ok ? shareFigure(share) : null,
    key: `of the ${ms(total)} between finishes just under and just over ${hm(goal)} opened after 20K`,
  };
}

// ---------- Chapter 06 · finish-time context ----------

/**
 * The shares of finishes under the goal and the next two lower half-hours. The finding is the lowest mark's: how few
 * finishes are under it ("Only 5% of finishes were under 3:00"). The share under the goal itself is chapter 01's
 * (more than half took over four hours), so this page does not lead with it. The guard holds while the shares fall from
 * mark to mark and fewer than one in ten finishes are under the lowest.
 */
export function targetContextFrom(cohort: Pick<PersonalCohort, 'cdf' | 'cdf_min' | 'n'> | null, goal = GOAL): Nugget {
  const marks = [goal, Math.ceil(goal / 30) * 30 - 30, Math.ceil(goal / 30) * 30 - 60];
  const shares = marks.map((m) => (cohort ? (percentUnder(cohort as Distribution, m) ?? NaN) / 100 : NaN));
  const ok = !!cohort && cohort.n >= 100 && shares.every(finite) && shares[0] > shares[1] && shares[1] > shares[2] && shares[2] < 0.1;
  return {
    id: 'target.context', page: '/analyses/finish-time-context', denominator: 'eligible',
    values: { goal_min: goal, mark2_min: marks[1], mark3_min: marks[2], share: shares[0], share2: shares[1], share3: shares[2], n: cohort?.n ?? NaN },
    guard: ok,
    headline: `Only *${pct(shares[2])}* of finishes were under ${hm(marks[2])}.`,
    fallback: `Finishes under ${hm(goal)}, ${hm(marks[1])} and ${hm(marks[2])}.`,
    // The card names the comparison that makes the share a finding: how far it falls from the goal's own share.
    figure: shareFigure(shares[2]), key: `of finishes were under ${hm(marks[2])}, against ${pct(shares[0])} under ${hm(goal)}`,
  };
}

// ---------- Chapter 07 · age ----------

export type AgeRow = { age: string; pooled: number; pooledN: number; same: number; sameN: number };
/** Age groups (the cohorts by age with 100 or more finishes), pooled and near the goal finish. */
export function ageRows(data: CityData, goal = GOAL): AgeRow[] {
  const bucket = String(Math.round(goal / 15) * 15);
  return Object.values(data.cohorts).filter((c) => c.age !== 'all' && c.gender === 'all' && c.prior === 'all')
    .map((c) => ({ age: c.age, pooled: c.retention, pooledN: c.n, same: c.profiles[bucket]?.retention ?? NaN, sameN: c.profiles[bucket]?.n ?? 0 }))
    .filter((r) => r.pooledN >= 100 && r.sameN >= 100 && finite(r.pooled) && finite(r.same))
    .sort((a, b) => parseInt(a.age, 10) - parseInt(b.age, 10));
}
/** The second 20K's slowing near the goal across the age groups, in whole percent: "7–8", or "7" when both ends round alike. */
function sameRange(rows: AgeRow[]): string {
  const lo = Math.round(Math.min(...rows.map((r) => r.same))), hi = Math.round(Math.max(...rows.map((r) => r.same)));
  return lo === hi ? String(lo) : `${lo}–${hi}`;
}
export function ageRetentionFrom(rows: AgeRow[], goal = GOAL): Nugget {
  const lo = rows.reduce<AgeRow | null>((a, b) => (!a || b.pooled < a.pooled ? b : a), null);
  const hi = rows.reduce<AgeRow | null>((a, b) => (!a || b.pooled > a.pooled ? b : a), null);
  const pooled = lo && hi ? hi.pooled - lo.pooled : NaN;
  const same = rows.length ? Math.max(...rows.map((r) => r.same)) - Math.min(...rows.map((r) => r.same)) : NaN;
  const older = !!lo && !!hi && parseInt(hi.age, 10) > parseInt(lo.age, 10);
  // A U: the least slowing at a middle age, both the youngest and the oldest group a point or more above it.
  const first = rows[0], last = rows[rows.length - 1];
  const both = !!lo && rows.length >= 3 && lo !== first && lo !== last && first.pooled - lo.pooled >= 1 && last.pooled - lo.pooled >= 1;
  const fallback = 'How the second 20K changed with age, pooled and at the same finish time.';
  return {
    id: 'age.retention', page: '/analyses/age-and-pacing', denominator: 'eligible',
    values: { groups: rows.length, pooled_lo_age: lo?.age ?? '', pooled_hi_age: hi?.age ?? '', pooled_spread: pooled, same_spread: same, goal_min: goal, u_shape: both ? 1 : 0 },
    guard: rows.length >= 2 && older && same <= 1.5 && same < pooled / 2,
    // 2026-12-24: the pooled range the figure gives is stated, never that age did not matter: this line pools women and
    // men, whose own medians near the goal move with age in opposite directions, and late slowing still differed by age
    // at matched finish times. The pooled shape (u_shape) is the page's dek. No rows, no range: the fallback stands.
    headline: rows.length ? `Near ${hm(goal)}, every age group slowed *${sameRange(rows)}%* over the second 20K.` : fallback,
    fallback,
    // Not the spread (a null drawn as a big number), but what every age group near the goal did: its second 20K ran
    // this much slower than its first, the same few percent whatever the age.
    figure: rows.length ? { value: sameRange(rows), unit: '%', sr: `${sameRange(rows).replace('–', ' to ')} percent slower`, spoken: `${sameRange(rows).replace('–', ' to ')} percent` } : null,
    key: `slower over the second 20K than the first, in every age group near ${hm(goal)}`,
  };
}

// ---------- Chapter 08 · courses ----------

/** The courses a cross-course extreme may name: 100 or more finishes over three or more editions. */
export const comparableCourses = (groups: AllFinisherGroup[]) => groups.filter((c) => c.n >= 100 && c.edition_n >= 3 && finite(c.slowdown_pct));
function courseRange(groups: AllFinisherGroup[]) {
  const list = comparableCourses(groups);
  const lo = list.reduce<AllFinisherGroup | null>((a, b) => (!a || b.slowdown_pct < a.slowdown_pct ? b : a), null);
  const hi = list.reduce<AllFinisherGroup | null>((a, b) => (!a || b.slowdown_pct > a.slowdown_pct ? b : a), null);
  return { list, lo, hi, l: lo ? lo.slowdown_pct / 100 : NaN, h: hi ? hi.slowdown_pct / 100 : NaN };
}
export function coursesCompareFrom(groups: AllFinisherGroup[]): Nugget {
  const { list, lo, hi, l, h } = courseRange(groups);
  return {
    id: 'courses.compare', page: '/analyses/course-comparison', denominator: 'course', term: '/methodology#sustained-slowdown',
    values: { lo: l, hi: h, courses: list.length, lo_course: lo?.label ?? '', hi_course: hi?.label ?? '' },
    guard: list.length >= 2 && h / l > 1.5,
    // The accent is the high end, the card's one orange dot (its readout opens there); the low end is named in ink.
    headline: `Sustained slowdown ran from ${pct(l)} to *${pct(h)}*, course by course.`,
    fallback: `Sustained slowdown across ${count(list.length)} courses.`,
    // The card into this page (and its contents row) shows the range the page opens on, its two ends in whole percent,
    // so the number a reader taps is the number the page's H1 then gives (round 6: a ratio on the card, "2.4×", was a
    // figure the page never showed). The story card before it carries its own share, so the range is not repeated.
    figure: list.length >= 2 && l > 0 ? { value: `${pct(l).replace('%', '')}–${pct(h).replace('%', '')}`, unit: '%', sr: `${pct(l).replace('%', '')} to ${spokenPct(h)}` } : null,
    key: 'sustained slowdown, course by course',
  };
}

/**
 * The data-chosen course's climbing 5K against the same 5K on every course combined, near the goal (terrainReading in
 * lib/terrain-reading.ts): how much slower it ran than the same stretch elsewhere, never the race's own late slowing
 * (35–40K is the slowest 5K near 4:00 on almost every course, hill or none).
 */
export function terrainClimbFrom(city: string, sections: TerrainSection[] | null, goal = GOAL): Nugget {
  const ok0 = !!sections && sections.length === MARATHON_SECTION_ENDS.length && sections.every((s) => finite(s.pace) && finite(s.vs));
  const reading = ok0 ? terrainReading(sections!.map((s) => s.gain), sections!.map((s) => s.vs)) : null;
  const name = courseName(city);
  const at = reading ? section(reading.i) : '';
  const r = reading ? Math.round(reading.vs) : NaN;
  return {
    id: 'terrain.climb', page: '/analyses/hills-and-pacing', denominator: 'eligible',
    values: reading ? { city, goal_min: goal, climb_i: reading.i, climb_m: reading.gain, vs: reading.vs, own_pct: sections![reading.i].pct } : { city, goal_min: goal },
    guard: !!reading && reading.slower,
    // One clause; the setup (finishes near the goal, each 5K against the same 5K on every course) is the page's dek.
    headline: `${name}’s ${at} climb ran *${r}% slower* than elsewhere.`,
    fallback: `Where ${name} climbs, against the same 5Ks elsewhere.`,
    figure: reading && reading.slower ? { value: String(r), unit: '%', sr: `${r} percent slower`, spoken: `${r} percent` } : null,
    key: `slower than the same 5K elsewhere, on ${name}’s ${at} climb`,
  };
}

// ---------- Chapter 09 · weather ----------

/** A start-temperature band in the reader's units: "41–50°F", "below 41°F", "68°F or warmer". */
export function tempBand(g: Pick<AllFinisherGroup, 'lower_c' | 'upper_c'>, u: UnitSystem): string {
  if (g.lower_c == null) return `below ${temp(g.upper_c!, u)}`;
  if (g.upper_c == null) return `${temp(g.lower_c, u)} or warmer`;
  return `${temp(g.lower_c, u).replace(/°[CF]$/, '')}–${temp(g.upper_c, u)}`;
}
/** A band as a figure: "41–50" with its unit, or "<41" and "68+" for an open band. */
function bandFigure(g: Pick<AllFinisherGroup, 'lower_c' | 'upper_c'>, u: UnitSystem): NuggetFigure {
  const unit = u === 'mi' ? '°F' : '°C';
  const n = (c: number) => temp(c, u).replace(/°[CF]$/, '');
  const value = g.lower_c == null ? `<${n(g.upper_c!)}` : g.upper_c == null ? `${n(g.lower_c)}+` : `${n(g.lower_c)}–${n(g.upper_c)}`;
  // The degree sign stays on the number, as the page sets it ("41–50°F"), never apart as a unit.
  return { value: `${value}${unit}`, sr: tempBand(g, u).replace('°F', ' degrees Fahrenheit').replace('°C', ' degrees Celsius') };
}
/** The start-temperature band with the fewest sustained slowdowns (five or more editions), against the coldest band. */
export function weatherStartFrom(groups: AllFinisherGroup[]): Nugget {
  const bands = groups.filter((g) => g.edition_n >= 5 && g.n >= 100 && finite(g.slowdown_pct));
  const low = bands.reduce<AllFinisherGroup | null>((a, b) => (!a || b.slowdown_pct < a.slowdown_pct ? b : a), null);
  const coldest = bands.reduce<AllFinisherGroup | null>((a, b) => (!a || (b.upper_c ?? Infinity) < (a.upper_c ?? Infinity) ? b : a), null);
  const ok = !!low && !!coldest && low !== coldest;
  return {
    id: 'weather.start', page: '/analyses/race-day-weather', denominator: 'course', term: '/methodology#sustained-slowdown',
    values: { band: low?.id ?? '', lower_c: low?.lower_c ?? NaN, upper_c: low?.upper_c ?? NaN, slowdown: low ? low.slowdown_pct / 100 : NaN, bands: bands.length },
    guard: ok,
    // The band first; "the coolest start wasn't the steadiest" is the tab's dek.
    headline: both((u) => `*${low ? tempBand(low, u) : ''}* starts had the fewest sustained slowdowns.`),
    fallback: 'Sustained slowdown by start temperature.',
    // The band is the figure (the H1's accent), in the reader's units; its share is on the page's chart.
    figure: low ? bandFigure(low, 'mi') : null,
    ...(low ? { figureKm: bandFigure(low, 'km') } : {}),
    key: 'the start temperature with the fewest sustained slowdowns',
  };
}

/** A wind speed (m/s in the data) in the reader's units: "10 mph", "16 km/h". */
export const windWords = (mps: number, u: UnitSystem) => `${Math.round(mps * (u === 'mi' ? 2.2369362920544 : 3.6))} ${u === 'mi' ? 'mph' : 'km/h'}`;
/** A temperature rise (°C in the data) in the reader's units: "11°F", "6°C". */
export const riseWords = (c: number, u: UnitSystem) => `${(u === 'mi' ? c * 1.8 : c).toFixed(0)}°${u === 'mi' ? 'F' : 'C'}`;
/**
 * Warming over the first four hours: the larger rise went with more second-20K slowing (an interval above zero). Said in
 * the percent a runner knows (round 6: "points" is a statistician's unit): the median race's second 20K ran `base`%
 * slower than the first, and the estimate (percentage points) on top of it is the larger rise's "about N%". The card
 * draws the same two numbers on the scale it shares with Wind.
 */
export function weatherWarmingFrom(c: WeatherCandidate | undefined, base: number): Nugget {
  const pair = c ? slowingPair(c, base) : null;
  const was = Math.round(base), now = pair ? Math.round(pair.with) : NaN;
  const ok = !!c && c.status === 'ready' && c.takeaway_type === 'association' && c.effect.low > 0 && Number.isFinite(base) && now > was;
  return {
    id: 'weather.warming', page: '/analyses/race-day-weather#warming', denominator: 'course',
    values: c ? { q25: c.exposure.q25, q75: c.exposure.q75, estimate: c.effect.estimate, low: c.effect.low, high: c.effect.high, base } : {},
    guard: ok,
    // "On a morning that…, the second 20K ran": the morning and the slowing side by side, never one causing the other.
    headline: both((u) => `On a morning that warmed ${riseWords(c?.exposure.q75 ?? NaN, u)} instead of ${riseWords(c?.exposure.q25 ?? NaN, u)}, the second 20K ran *about ${now}%* slower, not ${was}%.`),
    fallback: 'Warming through the race, and the second 20K.',
    figure: ok ? { value: String(now), unit: '%', sr: `about ${now}%` } : null,
  };
}
/** Wind at the start: a precise null, the whole interval inside ±1 point. Said as the warming tab says its result. */
export function weatherWindFrom(c: WeatherCandidate | undefined): Nugget {
  const ok = !!c && c.status === 'ready' && c.takeaway_type === 'precise_null' && Math.abs(c.effect.low) < 1 && Math.abs(c.effect.high) < 1;
  return {
    id: 'weather.wind', page: '/analyses/race-day-weather#wind', denominator: 'course',
    values: c ? { q25: c.exposure.q25, q75: c.exposure.q75, estimate: c.effect.estimate, low: c.effect.low, high: c.effect.high } : {},
    guard: ok,
    // A null: its accent is ink italic (NULL_FINDINGS). The card's two equal grey bars are its figure.
    headline: both((u) => `With a ${windWords(c?.exposure.q75 ?? NaN, u)} wind at the start instead of ${windWords(c?.exposure.q25 ?? NaN, u)}, the second 20K ran *about the same*.`),
    fallback: 'Wind at the start, and the second 20K.',
    figure: c ? { value: '≈ 0', sr: 'about the same' } : null,
  };
}

// ---------- Chapter 11 · the next one ----------

type Recurrence = Kick['recurrence'];
export function kickRecurrenceFrom(r: Recurrence): Nugget {
  const after = r.after_slowdown;
  const observed = after?.observed ?? NaN, expected = after?.expected ?? NaN;
  return {
    id: 'kick.recurrence', page: '/analyses/finding-improvement#next-race', denominator: 'kick', term: '/methodology#sustained-slowdown',
    values: { observed, expected, pairs: after?.pairs ?? NaN, none_observed: r.after_none?.observed ?? NaN, none_pairs: r.after_none?.pairs ?? NaN },
    guard: !!after && after.pairs >= 100 && observed > expected,
    headline: `After a sustained slowdown, *${pct(observed)}* of next races had another.`,
    fallback: `After a sustained slowdown, ${pct(observed)} of next races had one too; ${pct(expected)} was typical.`,
    figure: shareFigure(observed), key: `had another sustained slowdown in the next race (${pct(expected)} typical)`,
  };
}

/** Two stretches' minutes within this share of the larger are "as much time" (December 23, 2026: "more" was said of 3 seconds). */
export const GAINS_NEAR = 0.05;

/**
 * Improving finishes near the goal: the share of their gain found from 30K to the finish, against its share of the
 * distance. The H1 gives the meaning (round 6: it and the receipt both said 44%): as much time found after 30K as in the
 * 20K before it, or more, a stretch of more than half the race. The share is the receipt's result and the card's figure.
 */
export function gainsFinalFrom(row: { values: number[]; total: number; n: number } | null, goal = GOAL): Nugget {
  const share = row && row.total > 0 ? row.values[2] / row.total : NaN;
  const stretch = (MARATHON_KM - 30) / MARATHON_KM;
  const middle = row?.values[1] ?? NaN, final = row?.values[2] ?? NaN;
  const even = Math.abs(final - middle) <= GAINS_NEAR * Math.max(final, middle);
  return {
    id: 'gains.final', page: '/analyses/finding-improvement', denominator: 'eligible',
    values: row ? { goal_min: goal, open_min: row.values[0], middle_min: row.values[1], final_min: row.values[2], total_min: row.total, share, n: row.n } : {},
    guard: !!row && row.n >= 100 && row.values.length === 3 && share > stretch && (even || final > middle),
    // The stretch as a distance against its share of the race is the page's dek; the share itself is the receipt's.
    headline: even ? `Near ${hm(goal)}, improving finishes found *as much time after 30K* as in the 20K before it.`
      : `Near ${hm(goal)}, improving finishes found *more time after 30K* than in the 20K before it.`,
    fallback: `Where improving finishes near ${hm(goal)} found their time.`,
    // "Of the minutes", never "of the time": read first as "44% of the time" (how often), it said something else.
    figure: shareFigure(share), key: 'of the minutes improving finishes gained came after 30K',
  };
}

// ---------- /slowdown ----------

/** Sustained slowdown by earlier recorded best: the fastest and slowest bands, when it rises band by band. */
export function slowdownHistoryFrom(rows: { label: string; value: number; n: number }[]): Nugget {
  const usable = rows.filter((r) => r.n >= 100 && finite(r.value));
  const first = usable[0], last = usable[usable.length - 1];
  const rising = usable.length >= 2 && usable.every((r, i) => !i || r.value > usable[i - 1].value);
  return {
    id: 'slowdown.history', page: '/slowdown#history', denominator: 'eligible', term: '/methodology#sustained-slowdown',
    values: first ? { first: first.label, first_share: first.value / 100, last: last.label, last_share: last.value / 100, bands: usable.length } : {},
    guard: rising,
    // One clause with a subject (critic round 4: "the slower the earlier best" was clipped); the accent is the slowest
    // band's share, the end the gradient rises to. The columns name each band ("Under 3:00" … "4:00+").
    headline: first ? `Runners with slower earlier bests had more sustained slowdowns: ${pct(first.value / 100)} to *${pct(last.value / 100)}*.` : '',
    fallback: 'Sustained slowdown by earlier recorded best.',
    figure: last ? shareFigure(last.value / 100) : null,
  };
}

// ---------- The registered builders, reading the verified files ----------

const allCourses = () => getCityData(EXAMPLE_PROFILE.city).cohorts['all|all|all'] ?? null;
const af = () => getAllFinisherContextStart();
const weather = (id: WeatherCandidate['id']) => getWeatherEvidence().candidates.find((c) => c.id === id);

export const ANALYSIS_NUGGETS: Record<string, Builder> = {
  'kick.bank': () => kickBankFrom(readInsight<Kick>('kick.json').bank.bands ?? []),
  'kick.sweetspot': () => kickSweetSpotFrom(readInsight<Kick>('kick.json').bank.curve ?? []),
  'downhill.opening': () => downhillOpeningFrom(af().initial.downhill, af().opening_bands),
  'downhill.bands': () => downhillBandsFrom(af().initial.downhill, af().opening_bands),
  'pattern.profile': () => patternFrom((allCourses()?.profiles[String(GOAL)]?.pace ?? []).map((p) => p[1])),
  'checkpoint.under': () => {
    const row = getCheckpointDefault();
    return checkpointUnderFrom(row, row ? (percentUnder(row, GOAL) ?? NaN) / 100 : NaN);
  },
  'checkpoint.cushion': () => checkpointCushionFrom(getCheckpointCurve()),
  'sections.split': () => sectionsSplitFrom(allCourses()?.near.find((n) => n.target === GOAL) ?? null),
  'target.context': () => targetContextFrom(allCourses()),
  'age.retention': () => ageRetentionFrom(ageRows(getCityData(EXAMPLE_PROFILE.city))),
  'courses.compare': () => coursesCompareFrom(af().initial.courses),
  'terrain.climb': () => { const { city } = getTerrainDefault(); return terrainClimbFrom(city, terrainSections(getCityData(city))); },
  'weather.start': () => weatherStartFrom(af().initial.weather),
  'weather.warming': () => weatherWarmingFrom(weather('warming'), medianChange(getWeatherEvidence().editions)),
  'weather.wind': () => weatherWindFrom(weather('wind')),
  'kick.recurrence': () => kickRecurrenceFrom(readInsight<Kick>('kick.json').recurrence),
  'gains.final': () => gainsFinalFrom(allCourses()?.gains[String(GOAL)] ?? null),
  'slowdown.history': () => {
    const chart = getStudyEvidence()?.figures.find((f) => f.id === 'history')?.charts[0];
    return slowdownHistoryFrom((chart?.rows ?? []).map((r) => ({ label: String(r.label), value: Number(r.value), n: Number(r.n_value) })));
  },
};

