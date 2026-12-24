import ElevationPace from '@/components/viz/ElevationPace';
import { getNugget } from '@/lib/nuggets';
import { profileUnderWater } from '@/lib/nuggets/courses';
import { sectionLabel } from '@/lib/nuggets/format';
import { courseInstrument, type CoursePageData } from '@/lib/course-page';
import { getCityData, terrainSections } from '@/lib/analysis-server';
import { EXAMPLE_PROFILE } from '@/lib/analysis-profile';
import { hm } from '@/lib/nuggets/format';
import { signedWhole } from '@/lib/terrain-reading';
import { heightScale, KM_PER_MILE, MARATHON_KM, scaleMetres } from '@/lib/course-profile';
import type { UnitSystem } from '@/lib/units';
import { SECTION_BOUNDS } from '@/lib/viz/format';
import ByUnits from '@/components/ui/ByUnits.client';
import { CourseSection, Said } from './Fact';
import { raceNoun } from '@/lib/race-names';

/** A section's pace against the same 5K elsewhere in words, from the whole percent its block shows: "4% slower", "2% quicker", "the same". */
const paceWords = (v: number) => { const r = Math.round(v); return r === 0 ? 'level' : `${Math.abs(r)}% ${r > 0 ? 'slower' : 'quicker'}`; };

/**
 * A stretch between two 5K marks by its name, and, for a reader in miles, by the miles the panel above speaks in: "25–35K,
 * miles 16 to 22" (December 23, 2026, review round 5: the panel opens on "mile 21", and nothing said that this is the same hill).
 */
const stretchLabel = (a: number, b: number, units: UnitSystem) => {
  const mile = (k: number) => Math.round(k / KM_PER_MILE), name = sectionLabel(a, b);
  if (units !== 'mi') return name;
  return `${name}, ${a === 0 ? `the first ${mile(b)} miles` : b > 42 ? `mile ${mile(a)} to the finish` : `miles ${mile(a)} to ${mile(b)}`}`;
};

const climbText = (m: number, units: UnitSystem) => (units === 'mi' ? `${Math.round(m / 0.3048).toLocaleString('en-US')} ft` : `${Math.round(m).toLocaleString('en-US')} m`);

/**
 * Whether a course shows #elevation: a supplied route whose profile does not read the water under a bridge (New York and
 * Dubai: a profile that misstates the climbs is not drawn, and no climb is printed from it), with a climb the heading can
 * name (course.climb: a 5K that climbs 30 m or more, and, on a course with a corrected profile, one the two profiles agree
 * on; profilesPart, December 23, 2026). On a flat course the beat would only say no 5K climbs much and
 * invite reading the late fade every course has as a hill (critic round 4); the hero already gives the route's climb,
 * and "All numbers" each 5K's.
 */
export function elevationShown(page: CoursePageData): boolean {
  if (!page.geometry || profileUnderWater(page)) return false;
  return getNugget('course.climb', { city: page.city }).guard;
}

/** Each 5K's pace near the example finish against the same 5K on every course combined (the hills page's reading), or null. */
function againstEvery(city: string) {
  try {
    return terrainSections(getCityData(city));
  } catch {
    return null;
  }
}

/**
 * "#elevation" (only for a route with a climb): the route's profile on the one height scale every course page shares,
 * the plot only as tall as this course's relief on it, with nine 5K blocks under it, never merged: each 5K's pace near
 * 4:00 against the same 5K on every course combined, the hills page's reading (lib/terrain-reading.ts), so the course
 * page and /analyses/hills-and-pacing tell one story and the late fade every course has is not read as this course's
 * hill. The climb the heading names is washed (two neighbouring climbs named as one stretch wash both), and the readout
 * opens on it ("25–35K, climbing 334 ft"), before the steppers go 5K by 5K. Scrub along the course: the readout leads with
 * the section's climb and gives its pace against all courses combined beside it ("on every course" read as slower than on each of them). The heights are on labelled lines (December 22,
 * 2026, review round 3: the profile had no scale); the route's climb and descent are the hero's and are not repeated here.
 *
 * Since December 19, 2026 (the site-ten review, round 1) the blocks are ink tints, not the blue-to-pink pace ramp (the
 * system has one hue: slower is the quiet fill, quicker and level an outline), their figures carry no "%" (the last
 * block was too narrow for it on a phone, so it alone lost it): a line above them names the measure and its unit, and
 * the readout says it in words ("4% slower").
 *
 * December 23, 2026 (the finishing pass): the strip and the readout say whose pace it is ("9% slower than 4:00 finishes on
 * all courses"), since "At a glance" gives the same 5K another figure, over every finish.
 */
export default function CourseElevation({ page }: { page: CoursePageData }) {
  const { city, display, geometry: g, terrain, relief } = page;
  if (!g || !elevationShown(page)) return null;
  const n = getNugget('course.climb', { city });
  const from = Number(n.values.section), to = Number(n.values.section_to);
  const every = againstEvery(city);
  const vs = every?.map((x) => x.vs) ?? null;
  // The line is the hero's: the corrected profile on its own height scale where the course has one (December 23, 2026: until
  // then the supplied one everywhere, a second Boston under the first), else the route file's, which the hero draws too.
  const inst = courseInstrument(page), corrected = inst?.source === 'corrected' ? inst.profile : null;
  const metres = corrected ? [...corrected.m] : g.elevation_m;
  const km = metres.map((_, i) => (corrected ? i * corrected.step : Math.min(g.distance_km, i * g.elevation_step_km)));
  if (corrected && km[km.length - 1] < MARATHON_KM) { km.push(MARATHON_KM); metres.push(metres[metres.length - 1]); }
  const goal = hm(EXAMPLE_PROFILE.goal);
  // What a 5K's pace is measured against, everywhere it is said: finishes near one time, not every finish.
  const others = `${goal} finishes on all courses`;
  const sectionsFor = (units: UnitSystem) => SECTION_BOUNDS.map(([a, b], i) => ({
    label: stretchLabel(a, b, units), startKm: a, endKm: b, pct: vs ? vs[i] : 0,
    display: vs ? signedWhole(vs[i]) : terrain ? climbText(terrain[i].loss_m, units) : '—',
    climb: terrain ? climbText(terrain[i].gain_m, units) : '—',
    ...(vs ? { said: paceWords(vs[i]) } : {}),
  }));
  // The labelled heights: every 250 ft (100 m), from the line at or under the lowest point to the one at or over the highest.
  const heights = (units: UnitSystem) => {
    if (corrected) return heightScale(corrected, units).map((v) => ({ value: scaleMetres(v, units), label: `${v < 0 ? '−' : ''}${Math.abs(v).toLocaleString('en-US')}` }));
    const step = units === 'mi' ? 250 * 0.3048 : 100, each = units === 'mi' ? 250 : 100;
    const a = Math.floor(Math.min(...metres) / step + 1e-9), b = Math.max(a + 1, Math.ceil(Math.max(...metres) / step - 1e-9));
    return Array.from({ length: b - a + 1 }, (_, k) => ({ value: (a + k) * step, label: `${a + k < 0 ? '−' : ''}${Math.abs((a + k) * each).toLocaleString('en-US')}` }));
  };
  // The washed stretch as the readout's first stop: its climb is the heading's, its pace each 5K's in turn.
  const said = vs && to > from ? [paceWords(vs[from]), paceWords(vs[to])] : null;
  const stretch = (units: UnitSystem) => (to > from ? {
    label: stretchLabel(SECTION_BOUNDS[from][0], SECTION_BOUNDS[to][1], units), climb: climbText(Number(n.values.gain_m), units),
    // Each 5K by its name, then its pace (December 23, 2026, review round 4: "3% slower, then 4% slower than the same 5Ks").
    ...(said ? { said: `${sectionLabel(...SECTION_BOUNDS[from])} ${said[0]}, ${sectionLabel(...SECTION_BOUNDS[to])} ${said[1]}`, after: `${said.includes('level') ? ' against' : ' than'} ${others}` }
      : terrain ? { said: climbText(terrain[from].loss_m + terrain[to].loss_m, units) } : {}),
  } : undefined);
  const chart = (units: UnitSystem) => (
    <ElevationPace km={km} metres={metres} relief={relief} fit heights={heights(units)} title={`Height, ${units === 'mi' ? 'ft' : 'm'}`} stretch={stretch(units)} lead="climb" focus={from} focusTo={to} initial={from}
      readoutKeys={vs ? ['Climbing', `Pace of ${goal} finishes against all courses`] : ['Climbing', 'Descent']}
      against={vs ? others : undefined}
      blocksTitle={vs ? `Pace of ${goal} finishes against all courses, %. Plus is slower.` : undefined}
      sections={sectionsFor(units)}
      label={`${raceNoun(display)}: elevation on the height scale every course shares${vs ? `, with each 5K's pace against ${others}` : ''}`} height={120} heightMd={190} />
  );
  return (
    <CourseSection id="elevation" track="chapter-3" beat="Elevation" title={<Said nugget={n} />}>
      <div className={vs ? undefined : 'course-elevation-plain'}><ByUnits mi={chart('mi')} km={chart('km')} /></div>
    </CourseSection>
  );
}
