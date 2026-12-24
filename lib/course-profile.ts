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

/** The climb in metres between two places: the rises of the profile read every 0.5 km, so two profiles are read alike. */
export function climbOver(p: CourseProfile, fromKm: number, toKm: number): number {
  const n = Math.max(1, Math.round((toKm - fromKm) / 0.5));
  let sum = 0, last = elevationAt(p, fromKm);
  for (let i = 1; i <= n; i += 1) { const m = elevationAt(p, fromKm + ((toKm - fromKm) * i) / n); sum += Math.max(0, m - last); last = m; }
  return sum;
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

/**
 * A grade in words with the stretch it covers: "up 1.3% over the last mile", "down 1.4% over the last km" or "level over
 * the last mile". The stretch is named, and shaded on the profile, because it ends at the place: at a summit "climbing
 * 1.3%" beside a line already falling read as wrong (the site-ten review, round 3; December 22, 2026).
 */
export function gradeWords(grade: number, units: UnitSystem): string {
  return `${Math.abs(grade) < LEVEL_PCT ? 'level' : `${grade > 0 ? 'up' : 'down'} ${Math.abs(grade).toFixed(1)}%`} over the last ${units === 'mi' ? 'mile' : 'km'}`;
}

/** How far over the course's median height, in feet, its highest late mile must stand for the instrument to open there. */
export const OPEN_RISE_FT = 50;
/** The whole miles that count as "late": past halfway and more than two miles from the finish. */
const OPEN_MILES: [number, number] = [14, 24];

/**
 * The place the instrument opens on, a whole mile where the ground does something: the highest mile mark from 14 to 24 (the
 * first of equals) where it stands 50 ft or more over the course's median height and its own mile is not level; else the
 * end of the steepest mile, up or down, from mile 2 to 24 (the first of equals); else, on a course whose every one of those miles
 * is level (Chicago), the start. Until December 23, 2026 the second choice was mile 13, whatever it was like: London, Berlin
 * and Prague opened on "level over the last mile", and Chicago's ring stood against its start mark (the site-ten review,
 * round 5). Until December 22 it was the top of the steepest late mile, or the highest late sample (round 2).
 */
export function openingKm(p: CourseProfile): number {
  const at = (mile: number) => elevationAt(p, mile * KM_PER_MILE);
  const steep = (mile: number) => Math.abs(gradeBehind(p, mile * KM_PER_MILE, KM_PER_MILE) ?? 0);
  const sorted = [...p.m].sort((a, b) => a - b), median = sorted[sorted.length >> 1];
  let high = OPEN_MILES[0], most = 2;
  for (let mile = OPEN_MILES[0] + 1; mile <= OPEN_MILES[1]; mile += 1) if (at(mile) > at(high) + 1e-9) high = mile;
  if (at(high) - median >= OPEN_RISE_FT * M_PER_FT && steep(high) >= LEVEL_PCT) return high * KM_PER_MILE;
  for (let mile = 3; mile <= OPEN_MILES[1]; mile += 1) if (steep(mile) > steep(most)) most = mile;
  return steep(most) >= LEVEL_PCT ? most * KM_PER_MILE : 0;
}

/**
 * The instrument's places in the reader's unit: the start (0), every whole mile (1 to 26) or kilometre (1 to 42), and the
 * finish, one past the last whole one. Whole marks only, as a course is signed: until December 22, 2026 a place was a tenth
 * ("Mile 20.8"), which no runner has seen on a road (the site-ten review, round 2).
 */
export const lastPlace = (units: UnitSystem) => (units === 'mi' ? 27 : 43);
/** A place as km along the marathon distance; the last place is the finish itself. */
export function placeKm(place: number, units: UnitSystem): number {
  return place >= lastPlace(units) ? MARATHON_KM : place * (units === 'mi' ? KM_PER_MILE : 1);
}
/** The nearest place to a distance in km: the finish from halfway between the last whole mark and it. */
export function placeAt(km: number, units: UnitSystem): number {
  const last = lastPlace(units);
  if (km > (placeKm(last - 1, units) + MARATHON_KM) / 2) return last;
  return clamp(Math.round(km / (units === 'mi' ? KM_PER_MILE : 1)), 0, last - 1);
}
/** A place's distance as a slider's value: 21, or 26.2 (42.2) at the finish. */
export const placeValue = (place: number, units: UnitSystem) => (place >= lastPlace(units) ? (units === 'mi' ? 26.2 : 42.2) : place);

/** A height in whole feet or metres with a true minus sign: "1,281", "−13". */
export function heightText(metres: number, units: UnitSystem): string {
  const v = Math.round(units === 'mi' ? metres / M_PER_FT : metres) || 0;
  return `${v < 0 ? '−' : ''}${Math.abs(v).toLocaleString('en-US')}`;
}

/**
 * What the readout says of one place: what it reads there ("Elevation at mile 21", "Elevation at km 33"), the height, the
 * unit and, on a profile with grades, the grade over the mile (kilometre) that ends there, in words. None at the start,
 * and none at the finish, whose last stretch is not a whole mile.
 */
export function placeReading(p: CourseProfile, place: number, units: UnitSystem, graded: boolean): { label: string; value: string; unit: string; grade: string | null; spoken: string } {
  const km = placeKm(place, units), finish = place >= lastPlace(units);
  const label = `Elevation at ${place <= 0 ? 'the start' : finish ? 'the finish' : `${units === 'mi' ? 'mile' : 'km'} ${place}`}`;
  const value = heightText(elevationAt(p, km), units);
  const g = graded && !finish ? gradeBehind(p, km, units === 'mi' ? KM_PER_MILE : 1) : null;
  const grade = g === null ? null : gradeWords(g, units);
  return { label, value, unit: units === 'mi' ? 'ft' : 'm', grade, spoken: `${label}: ${value} ${units === 'mi' ? 'feet' : 'metres'}${grade ? `, ${grade}` : ''}` };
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
