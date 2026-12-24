/**
 * The planner's splits table, its pace card and the ground under each stretch (the site-ten redesign, December 18, 2026).
 * Pure, so the planner, the pace card and scripts/verify-tools.cjs share one rule.
 *
 * - The rows are the band's own (lib/tools/stretch-paces.ts): each timing mat with the 5K stretch before it, or each mile
 *   (or km) with that mile, then the finish with the last stretch. A row's clock is the band's elapsed time there (on
 *   terrain the rounded terrain time, at even pace the even-pace time rounded the same way; the finish is the goal), and
 *   its pace is its stretch's (stretch-paces.ts: on terrain the stretch's time over its distance, at even pace the goal's
 *   even pace). Halfway is a clock only: it ends no stretch, so it has no pace and no ground.
 * - The ground is the corrected route profile the terrain splits were spread over (tools/course-terrain.json `strip`,
 *   every 0.5 km of the official axis from the start to 42 km): a stretch's sliver is that profile between its two ends
 *   on the course's one vertical scale, and its net figure is the profile's height at its end less the height at its
 *   start. The profile stops at 42 km, so the last stretch ends there. Only a course with terrain splits has one
 *   (rule 7: never an uncorrected supplied profile); it is context for the eye and changes no time.
 */
import { HALF_KM, MARATHON_KM, perUnit } from '@/lib/tools/pace';
import { fiveKStretches, unitStretches, type Stretch } from '@/lib/tools/stretch-paces';
import { terrainElapsed } from '@/lib/tools/terrain-band';
import type { TerrainCourse, TerrainStrip } from '@/lib/tools/terrain-data';
import { fmtGoal } from '@/lib/tools/pace-band-data';
import { formatDuration } from '@/lib/tools/time';
import { METRES_PER_FOOT, type UnitSystem } from '@/lib/units';
import { shortRace } from '@/lib/race-names';

/** One row of the splits: where it is, the clock there, and the stretch that ends at it (none at halfway). */
export interface SplitLine {
  /** "5K" … "40K", "Half", "Finish"; in the unit rows "1" … "26" (or "42") and "Finish". */
  name: string;
  km: number;
  /** Elapsed time on the band here, whole seconds. */
  clock: number;
  /** The stretch that ends here: its start (km) and its pace (seconds per km); null at halfway. */
  fromKm: number | null;
  pace: number | null;
  half: boolean;
  finish: boolean;
}

const line = (name: string, s: Stretch, clock: number, finish: boolean): SplitLine => ({ name, km: s.toKm, clock, fromKm: s.fromKm, pace: s.pace, half: false, finish });

/** The ten timing points: 5K to 40K with halfway between 20K and 25K, then the finish. */
export function matLines(goal: number, terrain: TerrainCourse | null): SplitLine[] {
  const out: SplitLine[] = [];
  let clock = 0;
  fiveKStretches(goal, terrain).forEach((s, i, all) => {
    clock += s.time;
    const finish = i === all.length - 1;
    out.push(line(finish ? 'Finish' : `${s.toKm}K`, s, finish ? goal : clock, finish));
    if (s.toKm === 20) out.push({ name: 'Half', km: HALF_KM, clock: terrain ? terrainElapsed(goal, terrain, HALF_KM) : Math.round(goal / 2), fromKm: null, pace: null, half: true, finish: false });
  });
  return out;
}

/** Every whole mile (or km), then the finish with the last part of one. */
export function unitLines(goal: number, terrain: TerrainCourse | null, units: UnitSystem): SplitLine[] {
  let clock = 0;
  return unitStretches(goal, terrain, units).map((s, i, all) => {
    clock += s.time;
    const finish = i === all.length - 1;
    return line(finish ? 'Finish' : String(i + 1), s, finish ? goal : clock, finish);
  });
}

/** A row's pace as the table and the card print it: minutes and seconds per mile or km, no unit ("8:54"). */
export const linePace = (l: SplitLine, units: UnitSystem) => (l.pace === null ? '' : formatDuration(perUnit(l.pace, units)));
/** A row's clock ("27:40", "1:24:34"). */
export const lineClock = (l: SplitLine) => formatDuration(l.clock);

/** The profile's height (metres) at a distance, between its samples in a straight line; past its last sample, that sample. */
export function groundAt(strip: TerrainStrip, km: number): number {
  const last = strip.m.length - 1;
  const i = Math.min(last, Math.max(0, km / strip.step_km));
  const a = Math.floor(i), b = Math.min(last, a + 1);
  return strip.m[a] + (strip.m[b] - strip.m[a]) * (i - a);
}

/** A stretch's net climb (metres, negative downhill): the profile at its end less the profile at its start. */
export const groundNet = (strip: TerrainStrip, fromKm: number, toKm: number) => groundAt(strip, toKm) - groundAt(strip, fromKm);

/** The net figure as printed: whole feet or metres with its sign ("−235 ft", "+20 ft", "0 m"). */
export function netLabel(metres: number, units: UnitSystem): string {
  const v = Math.round(units === 'mi' ? metres / METRES_PER_FOOT : metres);
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)} ${units === 'mi' ? 'ft' : 'm'}`;
}

/**
 * A stretch's sliver in a w × h box: the profile from its start to its end, left to right, with every stretch of the
 * course on one vertical scale (the profile's lowest point 2 px above the box's foot, its highest 2 px under the top).
 * Returns the line and the closed area under it, as SVG path data.
 */
export function groundSliver(strip: TerrainStrip, fromKm: number, toKm: number, w: number, h: number): { line: string; area: string } {
  const end = Math.min(toKm, (strip.m.length - 1) * strip.step_km);
  const span = Math.max(1e-6, toKm - fromKm);
  const y = (m: number) => h - 2 - ((m - strip.min) / Math.max(1e-6, strip.max - strip.min)) * (h - 4);
  const at: number[] = [fromKm];
  for (let k = Math.ceil(fromKm / strip.step_km + 1e-9) * strip.step_km; k < end - 1e-9; k += strip.step_km) at.push(k);
  at.push(end);
  const pts = at.map((k) => `${(((k - fromKm) / span) * w).toFixed(1)} ${y(groundAt(strip, k)).toFixed(1)}`);
  const d = `M${pts.join('L')}`;
  const lastX = (((end - fromKm) / span) * w).toFixed(1);
  return { line: d, area: `${d}L${lastX} ${h}L0 ${h}Z` };
}

/** The height of a mile's ground bar's box, with its zero line at the middle. */
export const GROUND_BAR_H = 40;
/**
 * A mile's (or km's) net climb as a bar in a 44 × 40 box: up from the middle for a climb, down for a drop, its length
 * the net over the list's largest (`most`, up or down), so the rows compare. A net that prints as 0 has no bar.
 */
export function groundBar(net: number, most: number): string {
  const y = GROUND_BAR_H / 2, h = (Math.abs(net) / Math.max(1e-6, most)) * (y - 1);
  return h < 0.3 ? '' : `M14 ${y}V${(net > 0 ? y - h : y + h).toFixed(1)}H30V${y}Z`;
}

/** The pace card's content: everything the image prints, already formatted (lib/tools/pace-card.ts draws it). */
export interface PaceCardModel {
  /** "Boston · 4:00", or the goal alone on all courses. */
  title: string;
  /** The goal's average pace in the card's units ("9:09") and the unit ("mi" or "km"). */
  average: string;
  unit: 'mi' | 'km';
  /** Even pace: every row runs at the average, so no row repeats it (its `pace` is empty) and the clocks take the room. */
  even: boolean;
  rows: { name: string; pace: string; clock: string; half: boolean; finish: boolean }[];
}

export function paceCardModel(goal: number, terrain: TerrainCourse | null, city: string | null, units: UnitSystem): PaceCardModel {
  const unit = units === 'mi' ? 'mi' : 'km';
  return {
    title: city ? `${shortRace(city)} · ${fmtGoal(goal)}` : fmtGoal(goal),
    average: formatDuration(perUnit(goal / MARATHON_KM, units)),
    unit,
    even: !terrain,
    rows: matLines(goal, terrain).map((l) => ({ name: l.name, pace: terrain ? linePace(l, units) : '', clock: lineClock(l), half: l.half, finish: l.finish })),
  };
}

/** The card in words, every row: the image's text alternative. */
export function paceCardAlt(model: PaceCardModel): string {
  const per = `per ${model.unit === 'mi' ? 'mile' : 'km'}`;
  const rows = model.rows.map((r) => (r.pace ? `${r.name}, ${r.pace} ${per}, ${r.clock}` : `${r.name}, ${r.clock}`));
  return `Pace card, ${model.title.replace(' · ', ', ')}. Average ${model.average} ${per}. ${rows.join('. ')}.`;
}
