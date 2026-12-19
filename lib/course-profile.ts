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

/** Half the stretch a grade is measured over, in km: the grade at a place is the rise over the kilometre around it. */
export const GRADE_HALF_KM = 0.5;
/** Under this many percent either way a place reads "level". */
export const LEVEL_PCT = 0.5;

/** The grade at a place in percent, to a tenth: the rise from 0.5 km before it to 0.5 km after (less at either end) over that run. */
export function gradeAt(p: CourseProfile, km: number): number {
  const a = Math.max(0, km - GRADE_HALF_KM), b = Math.min(MARATHON_KM, km + GRADE_HALF_KM);
  const run = ((b - a) * p.len) / MARATHON_KM * 1000;
  return Math.round(((elevationAt(p, b) - elevationAt(p, a)) / run) * 1000) / 10;
}

/** A grade in words: "climbing 2.8%", "dropping 1.4%" or "level". */
export function gradeWords(grade: number): string {
  return Math.abs(grade) < LEVEL_PCT ? 'level' : `${grade > 0 ? 'climbing' : 'dropping'} ${Math.abs(grade).toFixed(1)}%`;
}

/**
 * The place the instrument opens on: the route's highest point in its second half (the first of equals), in km along
 * the marathon distance, on the profile's own samples.
 */
export function openingKm(p: CourseProfile): number {
  let best = -Infinity, at = MARATHON_KM / 2;
  for (let i = 0; i < p.m.length; i += 1) {
    const km = Math.min(MARATHON_KM, (i * p.step * MARATHON_KM) / p.len);
    if (km < MARATHON_KM / 2) continue;
    if (p.m[i] > best) { best = p.m[i]; at = km; }
  }
  return at;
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

/** What the readout says of one place: its name, its height, the unit and, on a profile with grades, the grade in words. */
export function placeReading(p: CourseProfile, place: number, units: UnitSystem, graded: boolean): { label: string; value: string; unit: string; grade: string | null; spoken: string } {
  const km = placeKm(place, units);
  const label = place <= 0 ? 'Start' : place >= lastPlace(units) ? 'Finish' : units === 'mi' ? `Mile ${(place / 10).toFixed(1)}` : `${(place / 10).toFixed(1)} km`;
  const value = heightText(elevationAt(p, km), units);
  const grade = graded ? gradeWords(gradeAt(p, km)) : null;
  return { label, value, unit: units === 'mi' ? 'ft' : 'm', grade, spoken: `${label}, ${value} ${units === 'mi' ? 'feet' : 'metres'}${grade ? `, ${grade}` : ''}` };
}

/** The steps a height scale may count in, in feet and in metres. */
const SCALE_STEPS: Record<UnitSystem, number[]> = { mi: [100, 200, 250, 500, 1000, 2000, 2500, 5000], km: [25, 50, 100, 200, 250, 500, 1000, 2000] };

/**
 * The profile's height scale in the reader's unit: the shortest scale of two or three equal steps that holds the whole
 * profile, never shorter than 200 ft or 50 m, so a flat course draws flat. Returns the labelled values from the foot up.
 */
export function heightScale(p: CourseProfile, units: UnitSystem): number[] {
  const per = units === 'mi' ? M_PER_FT : 1;
  const lo = Math.min(...p.m) / per, hi = Math.max(...p.m) / per;
  let best: number[] | null = null;
  for (const step of SCALE_STEPS[units]) {
    for (const n of [2, 3]) {
      const foot = Math.floor(lo / step) * step;
      if (foot + step * n < hi) continue;
      if (!best || step * n < best[best.length - 1] - best[0]) best = Array.from({ length: n + 1 }, (_, i) => foot + i * step);
    }
  }
  if (!best) { const foot = Math.floor(lo); return [foot, (foot + Math.ceil(hi)) / 2, Math.ceil(hi)]; }
  return best;
}

/** A scale value in metres. */
export const scaleMetres = (v: number, units: UnitSystem) => (units === 'mi' ? v * M_PER_FT : v);
