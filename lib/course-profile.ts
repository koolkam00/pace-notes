/**
 * The course page's route instrument (components/course/CourseInstrument.client.tsx; the site-ten spec, section 7):
 * the numbers behind one place on a course. Pure functions over a route's elevation profile, shared by the server (the
 * place the instrument opens on) and the browser (the readout as the reader scrubs), and recounted from the data files
 * by scripts/verify-courses.cjs.
 *
 * Elevation here is context (AGENTS rules 6 and 7): it describes the route and adjusts no time, goal or figure.
 */
import type { UnitSystem } from './units';

/** The marathon distance every place on the instrument is measured along, in km. */
export const MARATHON_KM = 42.195;
export const KM_PER_MILE = 1.609344;
const M_PER_FT = 0.3048;

/**
 * A route's elevation in metres every `step` km from the start. `len` is the length of the profile's own distance
 * axis that the marathon distance maps onto: 42.195 for a corrected profile (the terrain file puts it on the official
 * axis), the route file's own length for a supplied one.
 */
export type CourseProfile = { m: number[]; step: number; len: number };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The elevation in metres at a place `km` along the marathon distance: linear between samples, the last sample held to the finish. */
export function elevationAt(p: CourseProfile, km: number): number {
  const i = Math.min(p.m.length - 1, (clamp(km, 0, MARATHON_KM) * p.len) / MARATHON_KM / p.step);
  const a = Math.floor(i), b = Math.min(p.m.length - 1, a + 1);
  return p.m[a] + (p.m[b] - p.m[a]) * (i - a);
}

/** Under this many percent either way a stretch reads "level". */
export const LEVEL_PCT = 0.5;

/**
 * The grade behind a place in percent, to a tenth: the rise over the `stretchKm` that end at it (the mile, or the
 * kilometre, the steppers move by; from the start where the place is nearer than that), over that run. Null at the
 * start itself. Until December 19, 2026 the grade was the rise over the kilometre centred on the place, which read
 * "level" on a crest and disagreed with the two heights a reader saw a step apart (the site-ten review, round 1).
 */
export function gradeBehind(p: CourseProfile, km: number, stretchKm: number): number | null {
  const b = clamp(km, 0, MARATHON_KM), a = Math.max(0, b - stretchKm);
  if (b - a < 1e-9) return null;
  const run = ((b - a) * p.len) / MARATHON_KM * 1000;
  return Math.round(((elevationAt(p, b) - elevationAt(p, a)) / run) * 1000) / 10;
}

/** A grade in words: "climbing 2.8%", "dropping 1.4%" or "level". */
export function gradeWords(grade: number): string {
  return Math.abs(grade) < LEVEL_PCT ? 'level' : `${grade > 0 ? 'climbing' : 'dropping'} ${Math.abs(grade).toFixed(1)}%`;
}

/**
 * The place the instrument opens on, in km along the marathon distance, on the profile's own samples: the route's
 * highest point in its second half (the first of equals; the site-ten spec, section 7). On a profile with grades
 * (`graded`) whose second half has a mile that climbs (0.5% or more, so the readout says "climbing"), it opens on the
 * top of the steepest such mile instead (the sample at or past halfway whose mile behind it rises most; the first of
 * equals), so the first readout shows the course's late climb as a climb. A departure from the spec's "highest late
 * point", made on December 19, 2026 (the site-ten review, round 1): a crest can follow a flat stretch and read "level".
 */
export function openingKm(p: CourseProfile, graded = false): number {
  let best = -Infinity, at = MARATHON_KM / 2, steep = 0, steepAt: number | null = null;
  for (let i = 0; i < p.m.length; i += 1) {
    const km = Math.min(MARATHON_KM, (i * p.step * MARATHON_KM) / p.len);
    if (km < MARATHON_KM / 2) continue;
    if (p.m[i] > best) { best = p.m[i]; at = km; }
    const rise = elevationAt(p, km) - elevationAt(p, km - KM_PER_MILE);
    if (rise > steep + 1e-9) { steep = rise; steepAt = km; }
  }
  if (!graded || steepAt === null) return at;
  // The place is shown to a tenth of a mile: the grade the page will print there decides.
  const shown = (Math.min(262, Math.round((steepAt / KM_PER_MILE) * 10)) / 10) * KM_PER_MILE;
  const g = gradeBehind(p, Math.min(MARATHON_KM, shown), KM_PER_MILE);
  return g !== null && g >= LEVEL_PCT ? steepAt : at;
}

/** The instrument's places, in tenths of the reader's unit: 0 … 262 (26.2 miles) or 0 … 422 (42.2 km), the last the finish. */
export const lastPlace = (units: UnitSystem) => (units === 'mi' ? 262 : 422);
/** A place (tenths of a mile or of a km) as km along the marathon distance; the last place is the finish itself. */
export function placeKm(place: number, units: UnitSystem): number {
  return place >= lastPlace(units) ? MARATHON_KM : (place / 10) * (units === 'mi' ? KM_PER_MILE : 1);
}
/** The nearest place to a distance in km. */
export function placeAt(km: number, units: UnitSystem): number {
  return clamp(Math.round((km / (units === 'mi' ? KM_PER_MILE : 1)) * 10), 0, lastPlace(units));
}

/** A height in whole feet or metres with a true minus sign: "1,281", "−13". */
export function heightText(metres: number, units: UnitSystem): string {
  const v = Math.round(units === 'mi' ? metres / M_PER_FT : metres) || 0;
  return `${v < 0 ? '−' : ''}${Math.abs(v).toLocaleString('en-US')}`;
}

/**
 * What the readout says of one place: its name, its height, the unit and, on a profile with grades, the grade over the
 * mile (kilometre) behind it in words, with the stretch named ("climbing 1.3% over this mile": the mile that ends at the place; "from the start"
 * where the place is nearer the start than that).
 */
export function placeReading(p: CourseProfile, place: number, units: UnitSystem, graded: boolean): { label: string; value: string; unit: string; grade: string | null; spoken: string } {
  const km = placeKm(place, units);
  const label = place <= 0 ? 'Start' : place >= lastPlace(units) ? 'Finish' : units === 'mi' ? `Mile ${(place / 10).toFixed(1)}` : `${(place / 10).toFixed(1)} km`;
  const value = heightText(elevationAt(p, km), units);
  const g = graded ? gradeBehind(p, km, units === 'mi' ? KM_PER_MILE : 1) : null;
  const grade = g === null ? null : `${gradeWords(g)} ${place < 10 ? 'from the start' : units === 'mi' ? 'over this mile' : 'over this km'}`;
  return { label, value, unit: units === 'mi' ? 'ft' : 'm', grade, spoken: `${label}, ${value} ${units === 'mi' ? 'feet' : 'metres'}${grade ? `, ${grade}` : ''}` };
}

/** The steps a height scale may count in, in feet and in metres. */
const SCALE_STEPS: Record<UnitSystem, number[]> = { mi: [250, 500, 1000, 2000, 2500, 5000], km: [50, 100, 200, 250, 500, 1000, 2000] };
/** The shortest span a height scale may have: 500 ft or 150 m, the same on every course. */
export const MIN_SCALE_SPAN: Record<UnitSystem, number> = { mi: 500, km: 150 };

/**
 * The profile's height scale in the reader's unit: from a round foot at or under the profile's lowest point, the
 * shortest scale of two or three equal steps that holds the whole profile and spans 500 ft (150 m) or more. Every
 * course whose relief fits that span is drawn on the same one, so a flat course draws flat and two course pages can be
 * compared by eye (until December 19, 2026 the floor was 200 ft or 50 m, and Berlin's 240 ft of climbing filled its plot
 * as Boston's 817 ft did; the site-ten review, round 1). Returns the labelled values from the foot up. The share card
 * draws its profile on the same scale (lib/share-card.ts), filled from its foot whatever the foot is.
 */
export function heightScale(p: CourseProfile, units: UnitSystem): number[] {
  const per = units === 'mi' ? M_PER_FT : 1;
  const lo = Math.min(...p.m) / per, hi = Math.max(...p.m) / per;
  let best: number[] | null = null;
  for (const step of SCALE_STEPS[units]) {
    for (const n of [2, 3]) {
      const foot = Math.floor(lo / step) * step;
      if (step * n < MIN_SCALE_SPAN[units] || foot + step * n < hi) continue;
      if (!best || step * n < best[best.length - 1] - best[0]) best = Array.from({ length: n + 1 }, (_, i) => foot + i * step);
    }
  }
  if (!best) { const foot = Math.floor(lo); return [foot, (foot + Math.ceil(hi)) / 2, Math.ceil(hi)]; }
  return best;
}

/** A scale value in metres. */
export const scaleMetres = (v: number, units: UnitSystem) => (units === 'mi' ? v * M_PER_FT : v);
