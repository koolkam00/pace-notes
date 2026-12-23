/**
 * The index rows of /tools, /research and /charts (server only; the site-ten spec, section 5): for each row its line,
 * with the figure it states, and its glyph (lib/index/glyph.ts). Every number is read here from a data file or from the
 * tool's own constants; none is typed. scripts/verify-index.cjs recounts each line and each glyph from the raw files
 * with its own code.
 *
 * A row states a reading only under that reading's own guard (AGENTS rule 13): a chapter whose lead nugget's guard
 * fails keeps its neutral figure and has no glyph; a chart whose guard fails shows its fallback sentence, with no
 * figure picked out, and its neutral drawing, which has no signal mark.
 */
import fs from 'node:fs';
import path from 'node:path';
import { EXAMPLE_PROFILE } from '@/lib/analysis-profile';
import { CHAPTERS, type Chapter } from '@/lib/chapters';
import { CATALOG, chartHref, readChart } from '@/lib/charts-server';
import { chartPageState } from '@/lib/charts/page';
import type { ChartTheme } from '@/lib/charts/types';
import { readHalf } from '@/lib/half-server';
import { getInsightsManifest, readInsight } from '@/lib/insights-server';
import { getNugget, type NuggetId } from '@/lib/nuggets';
import { hm, pct } from '@/lib/nuggets/format';
import type { Positions } from '@/lib/insights';
import type { LinkedAge } from '@/lib/nuggets/linked';
import { readLinked } from '@/lib/linked-server';
import type { CourseGoal, PaceBandShard } from '@/lib/tools/data';
import { HALF_KM, MARATHON_KM, MATS_KM } from '@/lib/tools/pace';
import { cellOf } from '@/lib/tools/pace-band-data';
import { GOAL_PAGE_MINUTES, HALF_CHART, MARATHON_CHART, goalLabel, goalPagePath } from '@/lib/tools/pace-chart';
import { plannerCourses } from '@/lib/tools/plan-courses';
import { PREDICTOR_EXAMPLE, marathonRange } from '@/lib/tools/predictor';
import { STANDARDS } from '@/lib/tools/qualifying';
import { TOOLS, toolHref, type ToolGroup } from '@/lib/tools/registry';
import { SPLIT_EXAMPLE } from '@/lib/tools/splits';
import { TERRAIN_FILE, type TerrainIndex, type TerrainStrip } from '@/lib/tools/terrain-data';
import { KM_PER_MILE } from '@/lib/units';
import { neutralSpec } from '@/lib/charts/neutral';
import { typo } from '@/lib/charts/typo';
import { CHART_LINES, NEUTRAL_LINES } from './chart-lines';
import { chartGlyph, glyphMarks, type Glyph, type GlyphTone } from './glyph';

/** A row's line: plain words, with the figure (`b`) set in ink. Only a figure that is a result of the data is one: a
 *  count of courses, goals or mats is part of the sentence (December 22, 2026). */
export type LinePart = string | { b: string };
export type IndexLine = LinePart[];
/** A line in both unit systems when its figure depends on them (a pace); `km` is absent otherwise. */
export type UnitLine = { mi: IndexLine; km?: IndexLine };

export const lineText = (line: IndexLine) => line.map((p) => (typeof p === 'string' ? p : p.b)).join('');

/** The example goal, whole minutes (4:00): the analyses' and the tools' example. */
const GOAL = EXAMPLE_PROFILE.goal;
const g = hm(GOAL);

type FinishTimes = { analysis_n: number; histogram: { minute: number; all: number }[]; marks: { minutes: number; minute_before: number }[] };
type Courses = { typical_curve: number[]; courses: { city: string; curve?: number[]; shape_editions?: number }[] };
type Archetypes = { archetypes: { name: string; share: number }[] };

const optional = <T,>(name: string): T | null => {
  try { return getInsightsManifest().files[name] ? readInsight<T>(name) : null; } catch { return null; }
};
const finishTimes = () => readInsight<FinishTimes>('finish-times.json');
const clock = (seconds: number) => { const s = Math.round(seconds); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** The finish-time histogram in bins of `step` minutes from `from` to `to` (whole bins only). */
export function fieldBins(from = 120, to = 420, step = 6): number[] {
  const out = new Array<number>((to - from) / step).fill(0);
  for (const bin of finishTimes().histogram) if (bin.minute >= from && bin.minute < to) out[Math.floor((bin.minute - from) / step)] += bin.all;
  return out;
}
const FIELD = { from: 120, to: 420, step: 6 };

// ---------------------------------------------------------------- Tools ----------------------------------------------------------------

export type ToolRow = { key: string; href: string; title: string; group: ToolGroup; line: UnitLine; glyph: Glyph | null };

/** "Compare your finish" opens the percentile page once it is built; until then the finish-time page it grows from. */
export const compareHref = () => (fs.existsSync(path.join(process.cwd(), 'app/tools/compare')) ? '/tools/compare' : '/finish-times');

/** The share of eligible finishes slower than the example goal (finish-times.json, one-minute bins), 0 to 1. */
export function shareAfterGoal(): number {
  const t = finishTimes();
  let before = 0;
  for (const bin of t.histogram) if (bin.minute < GOAL) before += bin.all;
  return (t.analysis_n - before) / t.analysis_n;
}

/** The terrain course with the most climb: the profile the planner's row draws. */
export function steepestProfile(): { slug: string; strip: TerrainStrip } | null {
  const index = optional<TerrainIndex & { courses: { slug: string; smoothed_gain_m: number; strip?: TerrainStrip }[] }>(TERRAIN_FILE);
  const withStrip = (index?.courses ?? []).filter((c) => c.strip?.m?.length);
  if (!withStrip.length) return null;
  const top = withStrip.reduce((a, b) => (b.smoothed_gain_m > a.smoothed_gain_m ? b : a));
  return { slug: top.slug, strip: top.strip! };
}

/** The split check's example race as section paces, each a percentage off the race's average pace (positive is slower). */
export function exampleSections(): number[] {
  const t = SPLIT_EXAMPLE.split(',').map((s) => s.split(':').reduce((a, b) => a * 60 + Number(b), 0));
  const km = [...MATS_KM, MARATHON_KM];
  const average = t[t.length - 1] / MARATHON_KM;
  return t.map((at, i) => ((at - (i ? t[i - 1] : 0)) / (km[i] - (i ? km[i - 1] : 0)) / average - 1) * 100);
}


function toolLine(slug: string, short: string): { line: UnitLine; glyph: Glyph | null } {
  switch (slug) {
    case 'plan': {
      const top = steepestProfile();
      return {
        line: { mi: [`Splits and a pace card for your goal on ${plannerCourses().length} courses`] },
        glyph: top ? {
          kind: 'lines', series: [{ points: top.strip.m.map((m, i) => [i * top.strip.step_km, m] as [number, number]), tone: 'ink', area: true }],
          x: [0, MARATHON_KM], y: [top.strip.min, top.strip.max], ticks: [...MATS_KM],
        } : null,
      };
    }
    case 'course-chooser': {
      const rows = (optional<CourseGoal>('tools/course-goal.json')?.rows ?? []).filter((r) => r.goal === GOAL);
      if (rows.length < 2) return { line: { mi: [short] }, glyph: null };
      const shares = rows.map((r) => r.under), lo = Math.min(...shares), hi = Math.max(...shares);
      const at = (share: number) => rows.find((r) => r.under === share)!.city;
      return {
        // What the tool is for, then its two ends by name (December 23, 2026: a bare range said neither).
        line: { mi: [`Of finishes on ${g} pace through 20K, `, { b: pct(hi) }, ` made it in ${at(hi)}, `, { b: pct(lo) }, ` in ${at(lo)}`] },
        // Every course a dot; the highest share the line names is lit.
        glyph: { kind: 'dots', rows: [shares.map((v) => ({ v, tone: (v === hi ? 'signal' : 'quiet') as GlyphTone }))], min: 0, max: hi },
      };
    }
    case 'pace-band':
      return {
        line: { mi: ['A wristband to print with every 5K time'] },
        glyph: { kind: 'band', cuts: MATS_KM.map((km) => km / MARATHON_KM), ring: HALF_KM / MARATHON_KM },
      };
    case 'predictor': {
      const range = marathonRange(HALF_KM, PREDICTOR_EXAMPLE.seconds);
      return {
        line: { mi: [`A marathon range from a recent race, such as a ${hm(PREDICTOR_EXAMPLE.seconds / 60)} half`] },
        // A bracket the width of the glyph: the low and the high of the range, and its middle.
        glyph: { kind: 'range', rows: [{ lo: range.low, mid: range.median, hi: range.high, tone: 'ink' }], min: range.low, max: range.high, caps: true },
      };
    }
    case 'weather-match': {
      const n = getNugget('weathermatch.mornings');
      const v = n.values as { sd?: number; ref_sd?: number };
      const ok = n.guard && Number.isFinite(v.sd) && Number.isFinite(v.ref_sd);
      return {
        // Both mornings the glyph draws: the warm one's share, and the cool one's beside it.
        line: { mi: ok ? [{ b: pct(v.sd!) }, ` of finishes at ${g} pace had a sustained slowdown on a warm morning, ${pct(v.ref_sd!)} on a cool one`] : [short] },
        glyph: ok ? { kind: 'bars', values: [v.sd!, v.ref_sd!], tones: ['signal', 'ink'] } : null,
      };
    }
    case 'projector': {
      const n = getNugget('projector.range');
      const v = n.values as { goal?: number; mat?: number; band?: number; p10?: number; p50?: number; p90?: number; spread?: number };
      const ok = n.guard && [v.goal, v.mat, v.band, v.p10, v.p50, v.p90, v.spread].every((x) => Number.isFinite(x));
      return {
        // What the tool shows, at the mat its example runner is on; the glyph draws the example's window.
        line: { mi: [Number.isFinite(v.mat) ? `Type your time at ${v.mat}K and see when others with that time finished` : short] },
        // A fan from the mat to the finish: the window is the span at its right edge.
        glyph: ok ? { kind: 'fan', from: v.mat! / MARATHON_KM, at: v.band!, lo: v.p10!, mid: v.p50!, hi: v.p90!, y: [v.band!, v.p90!], tone: 'signal' } : null,
      };
    }
    case 'split-check': {
      // Quicker than the race's average upward, slower downward; the slowest section in ink.
      const sections = exampleSections().map((v) => -v), slowest = Math.min(...sections);
      return {
        line: { mi: ['Type your 5K splits and see where you slowed'] },
        glyph: { kind: 'cols', values: sections, tones: sections.map((v) => (v === slowest ? 'ink' : 'quiet') as GlyphTone) },
      };
    }
    case 'pace-calculator': {
      const pace = (perKm: number) => clock(Math.round((GOAL * 60 / MARATHON_KM) * perKm));
      return {
        line: { mi: [`Pace, time and distance: ${g} is ${pace(KM_PER_MILE)} per mile`], km: [`Pace, time and distance: ${g} is ${pace(1)} per km`] },
        // The example goal at an even pace: distance across, time up, a tick at each mat.
        glyph: { kind: 'lines', series: [{ points: [[0, 0], [MARATHON_KM, GOAL]], tone: 'ink' }], x: [0, MARATHON_KM], y: [0, GOAL], ticks: [...MATS_KM] },
      };
    }
    case 'qualifying': {
      // One race's standards (the first listed) as steps by age, the women's over the men's, level across each age group
      // (December 23, 2026: every race's youngest standards as dots said neither "standard" nor "age"). The open-ended
      // last group is drawn as wide as the one before it.
      const bands = STANDARDS[0].bands, last = bands[bands.length - 1], before = bands[bands.length - 2];
      const end = (b: typeof last) => (b === last ? last.min + (last.min - before.min) : b.max + 1);
      const steps = (of: 'men' | 'women') => bands.flatMap((b) => [[b.min, b[of]], [end(b), b[of]]] as [number, number][]);
      const all = bands.flatMap((b) => [b.men, b.women]);
      return {
        line: { mi: [`Your time against the standards of ${STANDARDS.length} races, for your age`] },
        glyph: { kind: 'lines', series: [{ points: steps('women'), tone: 'quiet' }, { points: steps('men'), tone: 'ink' }], x: [bands[0].min, end(last)], y: [Math.min(...all), Math.max(...all)] },
      };
    }
    default:
      return { line: { mi: [short] }, glyph: null };
  }
}

/**
 * A pace chart's glyph: its half-hour goals as even-pace lines from the start to the finish (distance across, time up),
 * each chart on its own axes, so both fans run the width of the box.
 */
const chartRow = (key: string, href: string, title: string, chart: typeof MARATHON_CHART): ToolRow => ({
  key, href, title, group: 'reference',
  line: { mi: [`Every 5K time for ${chart.goals.length} goals, ${goalLabel(chart.goals[0])} to ${goalLabel(chart.goals[chart.goals.length - 1])}`] },
  glyph: {
    kind: 'lines', series: chart.goals.filter((goal) => goal % 30 === 0).map((goal) => ({ points: [[0, 0], [chart.km, goal]] as [number, number][], tone: 'ink' as GlyphTone })),
    x: [0, chart.km], y: [0, chart.goals[chart.goals.length - 1]], zero: 0,
  },
});

/**
 * "Pace for one goal": the goal pages (/tools/marathon-pace/<goal>), entered at the example goal; each page links the
 * others. Its glyph is that page's two readings of the example goal: the even pace as a level line, and on it a column
 * for each full 5K, the median pace of the finishes just under the goal against the even one, quicker upward (the
 * pace-band family's shard, as the page reads it). Without the shard the row draws nothing.
 */
export function goalPaceRow(): ToolRow {
  const shard = optional<PaceBandShard>('tools/pace-band/all/all.json');
  const run = cellOf(shard?.groups.all, GOAL)?.s50 ?? null;
  const even = (GOAL * 60) / MARATHON_KM;
  const first = GOAL_PAGE_MINUTES[0], last = GOAL_PAGE_MINUTES[GOAL_PAGE_MINUTES.length - 1];
  return {
    key: 'goal-pace', href: goalPagePath(GOAL), title: 'Pace for one goal', group: 'reference',
    line: { mi: [`Even 5K splits beside recorded finishes, for ${GOAL_PAGE_MINUTES.length} goals from ${goalLabel(first)} to ${goalLabel(last)}`] },
    glyph: run && run.length > MATS_KM.length - 1 ? { kind: 'cols', values: run.slice(0, MATS_KM.length).map((v) => even - v), tones: MATS_KM.map(() => 'ink' as GlyphTone) } : null,
  };
}

/** The race tools in the order a runner meets them: pick the race, plan it, pace it, follow it, read it back. */
const RACE_ORDER = ['plan', 'compare', 'course-chooser', 'pace-band', 'predictor', 'weather-match', 'projector', 'split-check'];

/** Every row of /tools: the registered tools whose file is in the verified manifest, "Compare your finish", the two pace charts and the goal pages. */
export function toolRows(): ToolRow[] {
  const manifest = getInsightsManifest();
  const registered: ToolRow[] = TOOLS.filter((t) => !t.file || manifest.files[t.file]).map((t) => ({ key: t.slug, href: toolHref(t), title: t.title, group: t.group, ...toolLine(t.slug, t.short) }));
  const after = shareAfterGoal();
  const bins = fieldBins(FIELD.from, FIELD.to, FIELD.step);
  const compare: ToolRow = {
    key: 'compare', href: compareHref(), title: 'Compare your finish', group: 'race',
    line: { mi: [`${g} is faster than `, { b: pct(after) }, ' of finishes. And yours?'] },
    glyph: { kind: 'cols', values: bins, tones: bins.map((_, i) => (FIELD.from + i * FIELD.step >= GOAL ? 'ink' : 'quiet')), ring: (GOAL - FIELD.from) / (FIELD.to - FIELD.from) },
  };
  const order = (row: ToolRow) => { const i = RACE_ORDER.indexOf(row.key); return i < 0 ? RACE_ORDER.length : i; };
  const race = [...registered.filter((r) => r.group === 'race'), compare].sort((a, b) => order(a) - order(b));
  return [
    ...race,
    ...registered.filter((r) => r.group === 'reference'),
    chartRow('marathon-pace-chart', '/tools/marathon-pace-chart', 'Marathon pace chart', MARATHON_CHART),
    chartRow('half-marathon-pace-chart', '/tools/half-marathon-pace-chart', 'Half marathon pace chart', HALF_CHART),
    goalPaceRow(),
  ];
}

// --------------------------------------------------------------- Chapters ---------------------------------------------------------------

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);
const allFinite = (...v: number[]) => v.every(Number.isFinite);
type HalfLinked = { overall: { under_double_plus_min: Record<string, number> } };
const readHalfLinked = (): HalfLinked | null => {
  try { return readHalf('linked.json') as HalfLinked; } catch { return null; }
};

/**
 * A chapter's glyph, drawn from the values of its lead nugget (and, for a distribution, the file the nugget reads):
 * null while the nugget's guard does not hold, or for a lead this function does not know.
 */
export function chapterGlyph(chapter: Pick<Chapter, 'lead'>): Glyph | null {
  const n = getNugget(chapter.lead);
  if (!n.guard) return null;
  const v = n.values as Record<string, unknown>;
  switch (chapter.lead) {
    case 'field.median': {
      const bins = fieldBins(FIELD.from, FIELD.to, FIELD.step);
      return { kind: 'cols', values: bins, tones: bins.map(() => 'quiet'), needle: (num(v.median_min) - FIELD.from) / (FIELD.to - FIELD.from), needleTone: 'signal' };
    }
    case 'kick.bank': {
      // The gap to same-pace finishes, ahead upward: opened by the first mat, unchanged to 20K (the finishes are matched
      // on their 5–20K pace), and at the finish, which is the reading.
      const open = num(v.open_s), finish = num(v.finish_s);
      return allFinite(open, finish) ? { kind: 'lines', series: [{ points: [[0, 0], [MATS_KM[0], open], [20, open], [MARATHON_KM, finish]], tone: 'ink', dots: true }, { points: [[MARATHON_KM, finish]], tone: 'signal' }], x: [0, MARATHON_KM], y: [Math.max(0, open, finish), Math.min(0, open, finish)], zero: 0 } : null;
    }
    case 'types.top': {
      const shares = readInsight<Archetypes>('archetypes.json').archetypes.map((a) => a.share).sort((a, b) => b - a);
      return { kind: 'cols', values: shares, tones: shares.map((_, i) => (i < 2 ? 'signal' : 'quiet')) };
    }
    case 'checkpoint.under': {
      // Of the finishes on even goal pace at the mat, those under the goal and those over it: chapter 05's bar, so two
      // shares read the same way.
      return Number.isFinite(num(v.share)) ? { kind: 'stack', rows: [[num(v.share), 1 - num(v.share)]], tones: ['signal', 'quiet'] } : null;
    }
    case 'slowdown.onset': return Number.isFinite(num(v.share)) ? { kind: 'stack', rows: [[num(v.share), 1 - num(v.share)]], tones: ['signal', 'quiet'] } : null;
    case 'round.top': {
      // The minutes either side of the mark, from the finish-time histogram: the minute before it is the reading.
      const mark = num(v.minutes), bins = finishTimes().histogram.filter((b) => b.minute >= mark - 20 && b.minute < mark + 20);
      return bins.length === 40 ? { kind: 'cols', values: bins.map((b) => b.all), tones: bins.map((b) => (b.minute === mark - 1 ? 'signal' : b.minute === mark ? 'ink' : 'quiet')) } : null;
    }
    case 'holds.gender': return allFinite(num(v.women), num(v.men)) ? { kind: 'dumbbell', rows: [{ a: num(v.men), b: num(v.women), tone: 'signal' }], min: 0, max: 0.5, base: true } : null;
    case 'courses.named': {
      const courses = readInsight<Courses>('courses.json');
      const curves = courses.courses.map((c) => c.curve).filter((c): c is number[] => Array.isArray(c) && c.length > 0);
      const all = curves.flat();
      return curves.length ? { kind: 'lines', series: curves.map((c) => ({ points: c.map((y, i) => [i, y] as [number, number]), tone: 'quiet' as GlyphTone })), x: [0, curves[0].length - 1], y: [Math.max(...all), Math.min(...all)], zero: 0 } : null;
    }
    // Two bars: the pairs whose warmer year had more sustained slowdowns, and the other pairs.
    case 'weather.pairs': return allFinite(num(v.warmer_more), num(v.total)) ? { kind: 'bars', values: [num(v.warmer_more), num(v.total) - num(v.warmer_more)], tones: ['signal', 'quiet'] } : null;
    case 'years.called': {
      // The fast years at one end and the slow ones at the other, the usual years and those with no verdict between them.
      const parts = [num(v.fast), num(v.usual), num(v.no_verdict), num(v.slow)];
      return allFinite(...parts) ? { kind: 'cols', values: parts, tones: ['signal', 'quiet', 'quiet', 'signal'] } : null;
    }
    case 'splitcheck.share': {
      // The share of finishes with a sustained slowdown by finish time (the pace-band family's windows, quickest
      // first); the reading is the window of the split check's example.
      const all = optional<PaceBandShard>('tools/pace-band/all/all.json')?.groups.all;
      const points = (all?.g ?? []).map((minute, i) => [minute, all!.sd?.[i]] as [number, number | undefined]).filter((p): p is [number, number] => Number.isFinite(p[1]));
      if (points.length < 3 || !allFinite(num(v.minute), num(v.sd))) return null;
      return { kind: 'lines', x: [points[0][0], points[points.length - 1][0]], y: [0, Math.max(...points.map((p) => p[1]))], zero: 0,
        series: [{ points, tone: 'ink' }, { points: [[num(v.minute), num(v.sd)]], tone: 'signal' }] };
    }
    case 'half.extra': {
      // The share of marathons under double the half plus 0, 10, 20 … minutes; the reading is the first, under double.
      if (!num(v.figure_is_share)) return null;
      const steps = Object.entries(readHalfLinked()?.overall.under_double_plus_min ?? {}).map(([k, share]) => [Number(k), share] as [number, number]).sort((a, b) => a[0] - b[0]);
      return steps.length >= 2 && steps[0][0] === 0 ? { kind: 'cols', values: steps.map((s) => s[1]), tones: steps.map((_, i) => (i === 0 ? 'signal' : 'quiet')) } : null;
    }
    default: return null;
  }
}

/**
 * A story's glyph on /stories: its chapter's where the story is the chapter's lead, else its own reading's (December 22,
 * 2026: the list was words alone). Null while the reading's guard does not hold, as for a chapter.
 */
export function storyGlyph(id: NuggetId): Glyph | null {
  const n = getNugget(id), v = n.values as Record<string, unknown>;
  if (!n.guard) return null;
  if (CHAPTERS.some((c) => c.lead === id)) return chapterGlyph({ lead: id });
  switch (id) {
    // The field at the first finish: the finishes not yet at 20K, and the rest.
    case 'replay.first': return Number.isFinite(num(v.share)) ? { kind: 'stack', rows: [[num(v.share), 1 - num(v.share)]], tones: ['signal', 'quiet'] } : null;
    case 'places.gap': {
      // How often the one behind finishes ahead, by the gap at 30K; the reading is its gap's.
      const at = readInsight<Positions>('positions.json').coin_flip['30'];
      return { kind: 'cols', values: at.map((c) => c.share), tones: at.map((c) => (c.gap_lo_s === num(v.gap_lo_s) ? 'signal' : 'quiet')) };
    }
    case 'kick.twins': {
      // Level through 20K, then the median gap at the finish.
      const gap = num(v.median_gap_s);
      return gap > 0 ? { kind: 'lines', series: [{ points: [[0, 0], [MARATHON_KM, 0]], tone: 'quiet' }, { points: [[0, 0], [20, 0], [MARATHON_KM, gap]], tone: 'ink', dots: true }, { points: [[MARATHON_KM, gap]], tone: 'signal' }], x: [0, MARATHON_KM], y: [0, gap] } : null;
    }
    case 'races.faster': {
      const parts = [num(v.faster), num(v.about_the_same), num(v.no_verdict), num(v.slower)];
      return allFinite(...parts) ? { kind: 'cols', values: parts, tones: ['signal', 'quiet', 'quiet', 'quiet'] } : null;
    }
    case 'bests.turn': return allFinite(num(v.share), num(v.shuffled)) ? { kind: 'bars', values: [num(v.share), num(v.shuffled)], tones: ['signal', 'quiet'] } : null;
    case 'age.fifty': {
      // The yearly change at each age, quicker below the line and slower above it.
      const bands = readLinked<LinkedAge>('age.json').data.bands;
      return { kind: 'cols', values: bands.map((b) => b.median_pct_per_year), tones: bands.map((b) => (b.age_from === num(v.age_from) ? 'signal' : 'quiet')) };
    }
    default: return null;
  }
}

export const chapterGlyphs = (): Record<string, Glyph | null> => Object.fromEntries(CHAPTERS.map((c) => [c.id, chapterGlyph(c)]));

/**
 * A reading's line as a plain sentence, where its figure and key leave the reader to decode them (a row reads away from
 * its page): two figures each beside its own noun, a time in words, a comparison that names both its sides. The
 * reading's qualifiers stay. Null for every other reading (the row prints the reading's figure and key), and while the
 * guard does not hold. Read by the chapter's row on /research and by the page's row on /stories and /analyses.
 */
export function nuggetLine(id: NuggetId): IndexLine | null {
  const n = getNugget(id);
  if (!n.guard) return null;
  const v = n.values as Record<string, unknown>;
  switch (id) {
    case 'holds.gender':
      if (!allFinite(num(v.women), num(v.men))) return null;
      return [{ b: pct(num(v.women)) }, ' of recorded women’s finishes had a sustained slowdown, ', { b: pct(num(v.men)) }, ' of men’s, at the same finish times'];
    case 'kick.bank': {
      // The band's own threshold is the chapter's to give (December 23, 2026: three conditions made five lines on a phone).
      // Whom they were behind is said by what the two groups share: finishes are matched on their 5–20K pace
      // (review round 5: "The fastest openers finished … behind others at the same pace" read as a contradiction).
      const s = Math.round(num(v.finish_s)), fastest = /^More than \d+% faster$/.test(String(v.band));
      return s >= 60 && fastest ? ['Runners with the fastest first 5K finished ', { b: `${Math.floor(s / 60)}\u00a0min ${s % 60}\u00a0s` }, ' behind others with the same pace from 5K to 20K'] : null;
    }
    case 'types.top':
      // What the two commonest types are (lib/pacing-type.ts), while they are these two.
      return new Set([v.first, v.second, 'Metronome', 'Gentle fader']).size === 2 ? [{ b: pct(num(v.share)) }, ' of finishes held an even pace or slowed gently'] : null;
    case 'round.top':
      return [{ b: `${num(v.times_after).toFixed(2)}×` }, ` as many finishes in the minute before ${v.mark} as in the minute after`];
    case 'years.called':
      // "Clearly": a fast or a slow year is one whose verdict was called either way.
      return ['In ', { b: pct(num(v.share)) }, ' of race years, runners linked by name were clearly quicker or slower than usual'];
    case 'courses.named':
      return ['Pacing shape alone named the right course for ', { b: pct(num(v.share)) }, ` of races, against ${pct(num(v.chance))} by chance`];
    case 'weather.pairs':
      return ['Of two years on one course, the warmer had more sustained slowdowns in ', { b: `${num(v.warmer_more)} of ${num(v.total)}` }, ' pairs'];
    default: return null;
  }
}
export const chapterLine = (chapter: Pick<Chapter, 'lead'>) => nuggetLine(chapter.lead);
export const chapterLines = (): Record<string, IndexLine | null> => Object.fromEntries(CHAPTERS.map((c) => [c.id, chapterLine(c)]));

// ---------------------------------------------------------------- Charts ----------------------------------------------------------------

export type ChartRow = { number: number; href: string; title: string; theme: ChartTheme; line: IndexLine; glyph: Glyph | null; guard: boolean };

/** The takeaway with its one *…* accent as the row's figure; a fallback sentence has no accent, so no figure. */
export function accentLine(headline: string): IndexLine {
  return headline.split('*').map((part, i) => (i % 2 ? { b: part } : part)).filter((p) => (typeof p === 'string' ? p !== '' : true));
}

/**
 * Every Top 100 chart in series order: its title, one line with its figure (lib/index/chart-lines.ts; a neutral
 * count while its guard does not hold) and the drawing its own page shows (lib/charts/page.ts).
 */
export function chartRows(): ChartRow[] {
  return CATALOG.map((item) => {
    const file = readChart(item.slug), { words, plot } = chartPageState(item, file);
    // A fallback that shows a count in place of its two bars has nothing to draw: the row draws the bars, all quiet.
    const bare = !words.guard && plot.form === 'big' && !plot.compare?.length;
    const glyph = chartGlyph(bare ? neutralSpec(file.plot) : plot, { held: words.guard, slug: item.slug, source: file.plot });
    const neutral = NEUTRAL_LINES[item.slug];
    return { number: item.number, href: chartHref(item.number), title: words.title, theme: item.theme, guard: words.guard,
      line: accentLine(words.guard ? typo(CHART_LINES[item.slug](file.values)) : neutral ? typo(neutral(file.values, glyph ? glyphMarks(glyph) : 0)) : words.headline), glyph };
  });
}
