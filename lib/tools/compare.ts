/**
 * Compare your finish (/tools/compare): one finish time placed among the recorded marathon finishes of a group.
 *
 * The data is public/data/compare (analysis/build_compare.py): whole-minute counts of finish times per group, a group
 * being a race (or every race), a recorded sex (or everyone) and a recorded age band (or all ages). Bin m holds m:00
 * to m:59, so "faster than a 4:00" is every bin before minute 240 and the rest of the group is "4:00 or slower". A time
 * with seconds is compared at its whole minute. Shares are observed shares of finishes, never a forecast.
 *
 * Pure functions only (the page reads the files; scripts/verify-compare.cjs recounts every figure from the cohort).
 */

export type CompareSex = 'all' | 'women' | 'men';
export const COMPARE_SEXES: readonly CompareSex[] = ['all', 'women', 'men'];
export const COMPARE_AGES = ['all', '18-29', '30-39', '40-49', '50-59', '60-69', '70-89'] as const;
export type CompareAge = (typeof COMPARE_AGES)[number];

/** One group's finishes: `bins[i]` is minute first_minute + i; `after` is every finish past the last bin. */
export interface CompareDist { n: number; after: number; bins: number[] }
export interface CompareRace { id: string; race: string; city: string; editions: number; counts: number[][]; sha256?: string }
export interface CompareCourses { min_editions: number; races: string[]; rows: [number, number, number, number][] }
/** public/data/compare/all.json. `counts[sex][age]` (and each race's) counts every group, published or not. */
export interface CompareAll {
  first_minute: number; last_minute: number; min_group: number; sexes: string[]; ages: string[];
  counts: number[][]; groups: Record<string, CompareDist>; races: CompareRace[]; courses: CompareCourses;
}
export interface CompareRaceFile { id: string; groups: Record<string, CompareDist> }
export interface CompareIndex {
  family: 'compare'; release_tag: string; input_as_of: string; cohort_manifest_sha256: string; analysis_n: number;
  first_minute: number; last_minute: number; min_group: number;
  files: Record<string, { sha256: string; bytes: number }>;
}

export const COMPARE_DIR = 'compare';
export const COMPARE_ALL = 'all.json';
export const compareRacePath = (id: string) => `races/${id}.json`;
/** The first bin of every file: 1:30, the quickest time the field takes. */
export const COMPARE_FIRST_MINUTE = 90;
/** The picture runs from 2:00 to 7:00; finishes outside it are counted, not drawn. */
export type Drawn = readonly [number, number];
export const DRAWN: Drawn = [120, 420];
/**
 * A group with more than WIDE_SHARE in a hundred of its finishes from 7:00 on is drawn to 8:00, the last minute the
 * files carry (and the slowest time the field takes), so its picture does not stop on a cliff.
 */
export const DRAWN_WIDE: Drawn = [120, 480];
export const WIDE_SHARE = 3;
/** The neighbours each side of the typed time, in minutes. */
export const NEIGHBOUR_MIN = 5;

export const groupKey = (sex: string, age: string) => `${sex}.${age}`;
export const isSex = (v: string): v is CompareSex => (COMPARE_SEXES as readonly string[]).includes(v);
export const isAge = (v: string): v is CompareAge => (COMPARE_AGES as readonly string[]).includes(v);

/** A group's count from a counts table (`counts[sex][age]`). */
export function countOf(counts: number[][], sex: CompareSex, age: CompareAge): number {
  return counts[COMPARE_SEXES.indexOf(sex)]?.[COMPARE_AGES.indexOf(age)] ?? 0;
}

/** Finishes in the minutes before `minute` (strictly faster than minute:00). */
export function fasterCount(dist: CompareDist, minute: number, first = COMPARE_FIRST_MINUTE): number {
  const end = Math.max(0, Math.min(dist.bins.length, minute - first));
  let sum = 0;
  for (let i = 0; i < end; i++) sum += dist.bins[i];
  return sum;
}

/**
 * A count as a whole percentage of n, half up, in integers. `bound` says when the whole number hides a remainder at an
 * end: "over 99%" for a share that rounds to 100 but is not all of the group, "under 1%" for one that rounds to 0 but
 * is not none.
 */
export interface WholePct { value: number; bound: 'over' | 'under' | null }
export function wholePct(count: number, n: number): WholePct {
  const value = Math.floor((200 * count + n) / (2 * n));
  if (value >= 100 && count < n) return { value: 99, bound: 'over' };
  if (value <= 0 && count > 0) return { value: 1, bound: 'under' };
  return { value, bound: null };
}
/** "59%", "over 99%", "under 1%": the one form of a share, on a label and after "faster than" alike. */
export const pctWords = (p: WholePct) => `${p.bound ? `${p.bound} ` : ''}${p.value}%`;
export const samePct = (a: WholePct, b: WholePct) => a.value === b.value && a.bound === b.bound;
/** The other side of a displayed share, so the two on screen add up: "over 99%" leaves "under 1%". */
export const restOf = (p: WholePct): WholePct => ({ value: 100 - p.value, bound: p.bound === 'over' ? 'under' : p.bound === 'under' ? 'over' : null });

/** The whole minute a time is compared at. */
export const minuteOf = (seconds: number) => Math.floor(seconds / 60);
/** "4:00", "3:59": a whole minute as a clock. */
export const clock = (minute: number) => `${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, '0')}`;

export interface Standing { minute: number; n: number; faster: number; slower: number; pct: WholePct; rest: WholePct }
/** Where minute:00 stands in a group: the finishes faster, the finishes that time or slower, and the displayed shares. */
export function standing(dist: CompareDist, minute: number): Standing {
  const faster = fasterCount(dist, minute), slower = dist.n - faster, pct = wholePct(slower, dist.n);
  return { minute, n: dist.n, faster, slower, pct, rest: restOf(pct) };
}

/** The whole minute of the finish ranked ceil(p% of n) from the first (nearest rank), or null when it lies past the bins. */
export function minuteAtPct(dist: CompareDist, pct: number, first = COMPARE_FIRST_MINUTE): number | null {
  const rank = Math.max(1, Math.floor((pct * dist.n + 99) / 100));
  let seen = 0;
  for (let i = 0; i < dist.bins.length; i++) { seen += dist.bins[i]; if (seen >= rank) return first + i; }
  return null;
}
/** The minutes a group's picture runs over: 2:00 to 7:00, or to 8:00 for a group with many finishes from 7:00 on. */
export function drawnOf(dist: CompareDist, first = COMPARE_FIRST_MINUTE): Drawn {
  return 100 * (dist.n - fasterCount(dist, DRAWN[1], first)) > WIDE_SHARE * dist.n ? DRAWN_WIDE : DRAWN;
}

/** The share the bracket under the axis spans, the 25th to the 75th percentile: "Middle 50% of finishes" (never "half", which on this site is a race). */
export const MIDDLE_SHARE = 50;
/** The bracket: the 25th, 50th and 75th percentile minutes, or null when one cannot be drawn inside the picture. */
export function middleHalf(dist: CompareDist, drawn: Drawn = drawnOf(dist)): { q25: number; q50: number; q75: number } | null {
  const [q25, q50, q75] = [25, 50, 75].map((p) => minuteAtPct(dist, p));
  if (q25 === null || q50 === null || q75 === null || q25 < drawn[0] || q75 >= drawn[1]) return null;
  return { q25, q50, q75 };
}

/** Finishes counted but outside the picture: before 2:00, and from the picture's last minute (7:00, or 8:00) on. */
export function undrawn(dist: CompareDist, drawn: Drawn = drawnOf(dist), first = COMPARE_FIRST_MINUTE): { before: number; after: number } {
  const before = fasterCount(dist, drawn[0], first);
  return { before, after: dist.n - fasterCount(dist, drawn[1], first) };
}

/** The line under the picture: how many finishes it leaves out, in one count when both ends hold some; null when it leaves out none. */
export function undrawnWords(out: { before: number; after: number }, drawn: Drawn): string | null {
  const n = out.before + out.after;
  if (!n) return null;
  const where = out.before && out.after ? `outside ${clock(drawn[0])} to ${clock(drawn[1])}` : out.after ? `from ${clock(drawn[1])} on` : `before ${clock(drawn[0])}`;
  return `Also counted: ${n.toLocaleString('en-US')} ${n === 1 ? 'finish' : 'finishes'} ${where}.`;
}

/**
 * The picture's columns: the drawn minutes summed in steps of 1, 5 or 10 minutes, so a small group still reads as a
 * shape. The step is the smallest whose tallest column holds at least MIN_PEAK finishes (10 minutes otherwise).
 */
export const STEPS: readonly number[] = [1, 5, 10];
export const MIN_PEAK = 60;
export function columns(dist: CompareDist, drawn: Drawn = drawnOf(dist), first = COMPARE_FIRST_MINUTE): { step: number; values: number[]; peak: number } {
  let out = { step: 10, values: [] as number[], peak: 0 };
  for (const step of STEPS) {
    const values: number[] = [];
    for (let m = drawn[0]; m < drawn[1]; m += step) {
      let sum = 0;
      for (let k = m; k < m + step; k++) sum += dist.bins[k - first] ?? 0;
      values.push(sum);
    }
    out = { step, values, peak: Math.max(...values) };
    if (out.peak >= MIN_PEAK) break;
  }
  return out;
}

/** What one column holds, after "Finishes in each": "minute", "5-minute span". */
export const stepWords = (step: number) => (step === 1 ? 'minute' : `${step}-minute span`);
/** The picture's title, on the page and on the saved image: what a column's height counts. */
export const axisTitle = (step: number) => `Finishes in each ${stepWords(step)}`;

/** The top gridline stands at least this far up the tallest column, so no part of the picture is without a scale. */
export const GRID_REACH = 0.65;
/**
 * The labelled gridlines under a peak: two on a round step (1, 2, 2.5 or 5 times a power of ten, whole counts only)
 * when the second reaches GRID_REACH of the peak, otherwise three.
 */
export function gridlines(peak: number): number[] {
  if (peak < 2) return peak >= 1 ? [1] : [];
  const stepFor = (lines: number) => {
    let best = 0;
    for (let pow = 1; pow * lines <= peak; pow *= 10) for (const k of [1, 2, 2.5, 5]) if (Number.isInteger(k * pow) && lines * k * pow <= peak) best = k * pow;
    return best;
  };
  const two = stepFor(2), three = stepFor(3);
  return 2 * two >= GRID_REACH * peak || 3 * three <= 2 * two ? [two, 2 * two] : [three, 2 * three, 3 * three];
}
/** Whether the last eighth of the picture stands as high as a gridline, so the labels there would sit on the columns. */
export const crowdedEnd = (values: number[], lines: number[]) => values.slice(-Math.ceil(values.length / 8)).some((v) => v > lines[0]);

const AGE_WORDS: Record<CompareAge, string> = { all: 'all ages', '18-29': '18 to 29', '30-39': '30 to 39', '40-49': '40 to 49', '50-59': '50 to 59', '60-69': '60 to 69', '70-89': '70 and over' };
const SEX_WORDS: Record<CompareSex, string> = { all: 'everyone', women: 'women', men: 'men' };
export const ageWords = (age: CompareAge) => AGE_WORDS[age];
export const sexWords = (sex: CompareSex) => SEX_WORDS[sex];
const agesWords = (age: CompareAge) => (age === 'all' ? AGE_WORDS[age] : `ages ${AGE_WORDS[age]}`);
/** The group in the "Compared with" row: over every race, one line in parts that never break inside ("All races", "· women", "· ages 40 to 49"). */
export const groupParts = (sex: CompareSex, age: CompareAge): string[] => ['All races', `· ${SEX_WORDS[sex]}`, `· ${agesWords(age)}`];
/** The second line under a chosen race's name: "Women, ages 40 to 49", "Everyone, all ages". */
export const whoLine = (sex: CompareSex, age: CompareAge) => `${SEX_WORDS[sex][0].toUpperCase()}${SEX_WORDS[sex].slice(1)}, ${agesWords(age)}`;
/** What follows "of {n} recorded": "marathon finishes", "Boston Marathon finishes by women aged 40 to 49". */
export const groupFinishes = (race: string | null, sex: CompareSex, age: CompareAge) => `${race ?? 'marathon'} ${finishesBy(sex, age)}`;
/** "finishes", "finishes by women aged 40 to 49"; with `one`, "finish by women aged 40 to 49". */
function finishesBy(sex: CompareSex, age: CompareAge, one = false): string {
  const who = sex === 'all' ? (age === 'all' ? '' : ' by runners') : ` by ${SEX_WORDS[sex]}`;
  return `${one ? 'finish' : 'finishes'}${who}${age === 'all' ? '' : ` aged ${AGE_WORDS[age]}`}`;
}

/**
 * The same time in the wider group, for a comparison narrower than every finish: a race's group against the same sex
 * and age across every race, and a sex or age across every race against everyone. Null when that group is not
 * published or the share is at an end of the scale.
 */
export function widerLine(all: Pick<CompareAll, 'groups'>, inRace: boolean, sex: CompareSex, age: CompareAge, minute: number): string | null {
  if (!inRace && sex === 'all' && age === 'all') return null;
  const dist = all.groups[inRace ? groupKey(sex, age) : groupKey('all', 'all')];
  if (!dist) return null;
  const { pct } = standing(dist, minute);
  if (pct.bound || pct.value <= 0 || pct.value >= 100) return null;
  return `${inRace ? 'Across all races' : 'Among everyone'}, the same ${clock(minute)} is ahead of ${pctWords(pct)} of ${inRace ? finishesBy(sex, age) : 'finishes'}.`;
}

/**
 * The answer when no finish of the group is faster than minute:00, in place of a share: a half marathon's time typed here
 * would otherwise be "faster than" the whole group. "This fast" is said only when the group has no finish in that minute
 * either; with one there, the sentence names the minute. Null when any finish is faster (an exact count, not a rounded share).
 */
export function noneFaster(dist: CompareDist, minute: number, race: string | null, sex: CompareSex, age: CompareAge, first = COMPARE_FIRST_MINUTE): string | null {
  if (fasterCount(dist, minute, first) > 0) return null;
  const who = !race && sex === 'all' && age === 'all' ? 'marathon' : `${race ? `${race} ` : ''}${finishesBy(sex, age, true)}`;
  return `No recorded ${who} is ${dist.bins[minute - first] ? `faster than ${clock(minute)}` : 'this fast'}.`;
}

/**
 * The sentence at an end of the scale, where no two races can be told apart and the wider group says nothing: the
 * finishes of the chosen group on the time's shorter side, counted. Null when none is faster (noneFaster answers that).
 */
export function endLine(dist: CompareDist, minute: number, race: string | null, sex: CompareSex, age: CompareAge): string | null {
  const { faster, slower } = standing(dist, minute);
  if (!faster) return null;
  const slow = slower <= faster, n = slow ? slower : faster;
  return `${n ? n.toLocaleString('en-US') : 'No'} recorded ${race ? `${race} ` : ''}${finishesBy(sex, age, n < 2)} ${slow ? `took ${clock(minute)} or longer` : `${n === 1 ? 'was' : 'were'} faster than ${clock(minute)}`}.`;
}

export interface CourseLine { hi: { city: string; pct: WholePct }; lo: { city: string; pct: WholePct } }
/**
 * The course line at a whole minute: the race where the time is ahead of the largest share of that race's finishes and
 * the race where it is ahead of the smallest. Shown only while the two displayed shares differ and neither is at an
 * end of the scale (otherwise there is nothing to tell apart, and the line is left out).
 */
export function courseLine(all: Pick<CompareAll, 'courses' | 'races' | 'first_minute'>, minute: number): CourseLine | null {
  const row = all.courses.rows[minute - all.first_minute];
  if (!row) return null;
  const race = (i: number) => all.races.find((r) => r.id === all.courses.races[i]);
  const hi = race(row[0]), lo = race(row[2]);
  if (!hi || !lo || hi === lo) return null;
  const a = wholePct(row[1], hi.counts[0][0]), b = wholePct(row[3], lo.counts[0][0]);
  if (a.bound || b.bound || a.value <= b.value || a.value >= 100 || b.value <= 0) return null;
  return { hi: { city: hi.city, pct: a }, lo: { city: lo.city, pct: b } };
}
