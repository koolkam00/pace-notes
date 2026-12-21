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
import type { Nugget } from '@/lib/nuggets/types';
import type { CourseGoal, PaceBandShard } from '@/lib/tools/data';
import { HALF_KM, MARATHON_KM, MATS_KM } from '@/lib/tools/pace';
import { CHECKPOINTS, cellOf } from '@/lib/tools/pace-band-data';
import { GOAL_PAGE_MINUTES, HALF_CHART, MARATHON_CHART, goalLabel, goalPagePath } from '@/lib/tools/pace-chart';
import { getCheckpointCurve, getCheckpointDefault } from '@/lib/analysis-server';
import { plannerCourses } from '@/lib/tools/plan-courses';
import { PREDICTOR_EXAMPLE, marathonRange } from '@/lib/tools/predictor';
import { STANDARDS } from '@/lib/tools/qualifying';
import { TOOLS, toolHref, type ToolGroup } from '@/lib/tools/registry';
import { SPLIT_EXAMPLE } from '@/lib/tools/splits';
import { TERRAIN_FILE, type TerrainIndex, type TerrainStrip } from '@/lib/tools/terrain-data';
import { KM_PER_MILE } from '@/lib/units';
import { chartGlyph, type Glyph, type GlyphTone } from './glyph';

/** A row's line: plain words, with the figure (`b`) set in ink. */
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

const reading = (n: Nugget): IndexLine | null => (n.figure && n.key ? [{ b: `${n.figure.value}${n.figure.unit ?? ''}` }, ` ${n.key}`] : null);

function toolLine(slug: string, short: string): { line: UnitLine; glyph: Glyph | null } {
  switch (slug) {
    case 'plan': {
      const top = steepestProfile();
      return {
        line: { mi: ['Splits and a pace card for your goal on ', { b: String(plannerCourses().length) }, ' courses'] },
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
      return {
        line: { mi: [{ b: pct(lo) }, ' to ', { b: pct(hi) }, ` of finishes on ${g} pace made ${g}, course by course`] },
        // The two courses the line names (the lowest and the highest share) in ink, the others quiet.
        glyph: { kind: 'dots', rows: [shares.map((v) => ({ v, tone: (v === lo || v === hi ? 'ink' : 'quiet') as GlyphTone }))], min: 0, max: hi },
      };
    }
    case 'pace-band':
      return {
        line: { mi: ['A wristband to print, with all ', { b: String(MATS_KM.length) }, ' timing mats and the half'] },
        glyph: { kind: 'band', cuts: MATS_KM.map((km) => km / MARATHON_KM), ring: HALF_KM / MARATHON_KM },
      };
    case 'predictor': {
      const range = marathonRange(HALF_KM, PREDICTOR_EXAMPLE.seconds);
      return {
        line: { mi: ['A marathon range from a recent race, such as a ', { b: hm(PREDICTOR_EXAMPLE.seconds / 60) }, ' half'] },
        // A bracket the width of the glyph: the low and the high of the range, and its middle.
        glyph: { kind: 'range', rows: [{ lo: range.low, mid: range.median, hi: range.high, tone: 'ink' }], min: range.low, max: range.high, caps: true },
      };
    }
    case 'weather-match': {
      const n = getNugget('weathermatch.mornings');
      const v = n.values as { sd?: number; ref_sd?: number };
      const line = reading(n);
      return {
        line: { mi: line ?? [short] },
        glyph: n.guard && Number.isFinite(v.sd) && Number.isFinite(v.ref_sd) ? { kind: 'bars', values: [v.sd!, v.ref_sd!], tones: ['signal', 'ink'] } : null,
      };
    }
    case 'projector': {
      const n = getNugget('projector.range');
      const v = n.values as { goal?: number; mat?: number; band?: number; p10?: number; p50?: number; p90?: number; spread?: number };
      const ok = n.guard && [v.goal, v.mat, v.band, v.p10, v.p50, v.p90, v.spread].every((x) => Number.isFinite(x));
      return {
        // The nugget's reading in one short line: the window its finishes ended in, in whole minutes.
        line: { mi: ok ? [`The middle 80% on course for ${hm(v.band! / 60)}–${hm(v.goal!)} at ${v.mat}K finished `, { b: `${v.spread}\u00a0min` }, ' apart'] : [short] },
        // A fan from the mat to the finish: the window is the span at its right edge.
        glyph: ok ? { kind: 'fan', from: v.mat! / MARATHON_KM, at: v.band!, lo: v.p10!, mid: v.p50!, hi: v.p90!, y: [v.band!, v.p90!], tone: 'signal' } : null,
      };
    }
    case 'split-check': {
      // Quicker than the race's average upward, slower downward; the slowest section in ink.
      const sections = exampleSections().map((v) => -v), slowest = Math.min(...sections);
      return {
        line: { mi: ['Your ', { b: String(CHECKPOINTS.length) }, ' mat times afterwards, read 5K by 5K'] },
        glyph: { kind: 'cols', values: sections, tones: sections.map((v) => (v === slowest ? 'ink' : 'quiet') as GlyphTone) },
      };
    }
    case 'pace-calculator': {
      const pace = (perKm: number) => clock(Math.round((GOAL * 60 / MARATHON_KM) * perKm));
      return {
        line: { mi: [`Pace, time and distance: ${g} is `, { b: pace(KM_PER_MILE) }, ' per mile'], km: [`Pace, time and distance: ${g} is `, { b: pace(1) }, ' per km'] },
        // The example goal at an even pace: distance across, time up, a tick at each mat.
        glyph: { kind: 'lines', series: [{ points: [[0, 0], [MARATHON_KM, GOAL]], tone: 'ink' }], x: [0, MARATHON_KM], y: [0, GOAL], ticks: [...MATS_KM] },
      };
    }
    case 'qualifying': {
      const open = STANDARDS.map((s) => s.bands[0]);
      const all = open.flatMap((b) => [b.men, b.women]);
      return {
        line: { mi: ['Your time against the standards of ', { b: String(STANDARDS.length) }, ' races, for your age'] },
        glyph: { kind: 'dots', rows: [open.map((b) => ({ v: b.men, tone: 'ink' as GlyphTone })), open.map((b) => ({ v: b.women, tone: 'ink' as GlyphTone }))], min: Math.min(...all), max: Math.max(...all) },
      };
    }
    default:
      return { line: { mi: [short] }, glyph: null };
  }
}

/**
 * A pace chart's glyph: its half-hour goals as even-pace lines from the start to the finish (distance across, time up),
 * both charts on the marathon's axes, so the half's lines stop halfway across.
 */
const chartTop = Math.max(...MARATHON_CHART.goals, ...HALF_CHART.goals);
const chartRow = (key: string, href: string, title: string, chart: typeof MARATHON_CHART): ToolRow => ({
  key, href, title, group: 'reference',
  line: { mi: [{ b: String(chart.goals.length) }, ` goals from ${goalLabel(chart.goals[0])} to ${goalLabel(chart.goals[chart.goals.length - 1])}, mat by mat`] },
  glyph: {
    kind: 'lines', series: chart.goals.filter((goal) => goal % 30 === 0).map((goal) => ({ points: [[0, 0], [chart.km, goal]] as [number, number][], tone: 'ink' as GlyphTone })),
    x: [0, MARATHON_KM], y: [0, chartTop], zero: 0,
  },
});

/**
 * "Pace for one goal": the goal pages (/tools/marathon-pace/<goal>), entered at the example goal; each page links the
 * others. Its glyph is that page's two readings of the example goal: the even pace as a level line, and over it the
 * median pace of each section among the finishes just under the goal (the pace-band family's shard, as the page reads
 * it), slower downward. Without the shard, the level line alone.
 */
export function goalPaceRow(): ToolRow {
  const shard = optional<PaceBandShard>('tools/pace-band/all/all.json');
  const run = cellOf(shard?.groups.all, GOAL)?.s50 ?? null;
  const even = (GOAL * 60) / MARATHON_KM;
  const n = run?.length ?? CHECKPOINTS.length;
  const all = [even, ...(run ?? [])];
  const first = GOAL_PAGE_MINUTES[0], last = GOAL_PAGE_MINUTES[GOAL_PAGE_MINUTES.length - 1];
  return {
    key: 'goal-pace', href: goalPagePath(GOAL), title: 'Pace for one goal', group: 'reference',
    line: { mi: ['Even 5K splits beside recorded finishes, for ', { b: String(GOAL_PAGE_MINUTES.length) }, ` goals from ${goalLabel(first)} to ${goalLabel(last)}`] },
    glyph: {
      kind: 'lines', x: [0, n - 1], y: [Math.max(...all), Math.min(...all)],
      series: [
        { points: [[0, even], [n - 1, even]], tone: 'quiet' },
        ...(run ? [{ points: run.map((v, i) => [i, v] as [number, number]), tone: 'ink' as GlyphTone }] : []),
      ],
    },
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
      return { kind: 'cols', values: bins, tones: bins.map(() => 'quiet'), needle: (num(v.median_min) - FIELD.from) / (FIELD.to - FIELD.from) };
    }
    case 'kick.bank': {
      // Ahead of same-pace finishes at 20K, behind them at the finish: three known points, time ahead upward.
      const open = num(v.open_s), finish = num(v.finish_s);
      return allFinite(open, finish) ? { kind: 'lines', series: [{ points: [[0, 0], [20, open], [MARATHON_KM, finish]], tone: 'signal' }], x: [0, MARATHON_KM], y: [Math.max(0, open, finish), Math.min(0, open, finish)], zero: 0 } : null;
    }
    case 'types.top': {
      const shares = readInsight<Archetypes>('archetypes.json').archetypes.map((a) => a.share).sort((a, b) => b - a);
      return { kind: 'cols', values: shares, tones: shares.map((_, i) => (i < 2 ? 'signal' : 'quiet')) };
    }
    case 'checkpoint.under': {
      // The curve the checkpoint page scrubs: the share under the goal by the time at the mat, earliest first; the
      // reading is its point at even goal pace.
      const curve = getCheckpointCurve(num(v.mat_km), num(v.goal_min)), at = getCheckpointDefault(num(v.mat_km), num(v.goal_min));
      if (curve.length < 3 || !at || !Number.isFinite(num(v.share))) return null;
      return { kind: 'lines', x: [curve[0].elapsed, curve[curve.length - 1].elapsed], y: [0, 1], zero: 0,
        series: [{ points: curve.map((p) => [p.elapsed, p.share] as [number, number]), tone: 'ink' }, { points: [[at.elapsed, num(v.share)]], tone: 'signal' }] };
    }
    case 'slowdown.onset': return Number.isFinite(num(v.share)) ? { kind: 'stack', rows: [[num(v.share), 1 - num(v.share)]], tones: ['signal', 'quiet'] } : null;
    case 'round.top': {
      // The minutes either side of the mark, from the finish-time histogram: the minute before it is the reading.
      const mark = num(v.minutes), bins = finishTimes().histogram.filter((b) => b.minute >= mark - 20 && b.minute < mark + 20);
      return bins.length === 40 ? { kind: 'cols', values: bins.map((b) => b.all), tones: bins.map((b) => (b.minute === mark - 1 ? 'signal' : b.minute === mark ? 'ink' : 'quiet')) } : null;
    }
    case 'holds.gender': return allFinite(num(v.women), num(v.men)) ? { kind: 'dumbbell', rows: [{ a: num(v.men), b: num(v.women), tone: 'signal' }], min: 0, max: Math.max(num(v.men), num(v.women)) } : null;
    case 'courses.named': {
      const courses = readInsight<Courses>('courses.json');
      const curves = courses.courses.map((c) => c.curve).filter((c): c is number[] => Array.isArray(c) && c.length > 0);
      const all = curves.flat();
      return curves.length ? { kind: 'lines', series: curves.map((c) => ({ points: c.map((y, i) => [i, y] as [number, number]), tone: 'quiet' as GlyphTone })), x: [0, curves[0].length - 1], y: [Math.max(...all), Math.min(...all)], zero: 0 } : null;
    }
    // Two bars: the pairs whose warmer year had more sustained slowdowns, and the other pairs.
    case 'weather.pairs': return allFinite(num(v.warmer_more), num(v.total)) ? { kind: 'bars', values: [num(v.warmer_more), num(v.total) - num(v.warmer_more)], tones: ['signal', 'quiet'] } : null;
    case 'years.called': {
      const parts = [num(v.fast), num(v.slow), num(v.usual), num(v.no_verdict)];
      return allFinite(...parts) ? { kind: 'cols', values: parts, tones: ['signal', 'signal', 'quiet', 'quiet'] } : null;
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

export const chapterGlyphs = (): Record<string, Glyph | null> => Object.fromEntries(CHAPTERS.map((c) => [c.id, chapterGlyph(c)]));

/**
 * A reading's line where it is two figures (the row's line would otherwise open on "21% · 45%" and leave the
 * reader to pair two numbers with two nouns): each figure beside its own noun, with the reading's qualifiers kept.
 * Null for every other reading (the row prints the reading's figure and key), and while the guard does not hold. Read
 * by the chapter's row on /research and by the page's row on /stories.
 */
export function nuggetLine(id: NuggetId): IndexLine | null {
  const n = getNugget(id);
  if (!n.guard || id !== 'holds.gender') return null;
  const v = n.values as Record<string, unknown>;
  if (!allFinite(num(v.women), num(v.men))) return null;
  return [{ b: pct(num(v.women)) }, ' of recorded women’s finishes had a sustained slowdown, ', { b: pct(num(v.men)) }, ' of men’s, at the same finish times'];
}
export const chapterLine = (chapter: Pick<Chapter, 'lead'>) => nuggetLine(chapter.lead);
export const chapterLines = (): Record<string, IndexLine | null> => Object.fromEntries(CHAPTERS.map((c) => [c.id, chapterLine(c)]));

// ---------------------------------------------------------------- Charts ----------------------------------------------------------------

export type ChartRow = { number: number; href: string; title: string; theme: ChartTheme; line: IndexLine; glyph: Glyph | null; guard: boolean };

/** The takeaway with its one *…* accent as the row's figure; a fallback sentence has no accent, so no figure. */
export function accentLine(headline: string): IndexLine {
  return headline.split('*').map((part, i) => (i % 2 ? { b: part } : part)).filter((p) => (typeof p === 'string' ? p !== '' : true));
}

/** Every Top 100 chart in series order: the words and the drawing its own page shows (lib/charts/page.ts). */
export function chartRows(): ChartRow[] {
  return CATALOG.map((item) => {
    const { words, plot } = chartPageState(item, readChart(item.slug));
    return { number: item.number, href: chartHref(item.number), title: words.title, theme: item.theme, line: accentLine(words.headline), glyph: chartGlyph(plot), guard: words.guard };
  });
}
