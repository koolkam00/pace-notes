/**
 * The figure cards of pages that are not a chart, a story or a course page (the site-ten spec, section 6; December 22,
 * 2026: a link to /half, /finish-times, a tool or a race with finish times alone showed its title on an empty ground).
 * Server only. As in lib/share-card.ts, no figure is typed here and each card stands under the guard of the reading its
 * page states: while the guard fails there is no card, and scripts/build-og-images.cjs draws the page's title card at
 * the same path. scripts/verify-share.cjs recounts the figures from their files.
 *
 *   pageShareCards()     /finish-times, /research and the tools with a reading: wide only (their share rows, where they
 *                        have one, draw or save something else)
 *   resultsShareCard()   a race with finish times alone (/courses/<slug>, page type `results`): the median finish of its
 *                        latest verified year, over the verified years' medians; wide only, so its row saves no image
 *   halfShareCards()     the "From the half" cards: public/charts/cards/half-<…>.png (1080 x 1350), and /half's link image
 */
import fs from 'node:fs';
import path from 'node:path';
import { halfCardWords } from './charts/text/half';
import type { Axis, ChartSpec, Tone } from './charts/spec';
import { getHalfManifest, halfPublished, readHalf } from './half-server';
import { readInsight } from './insights-server';
import type { FinishTimes } from './insights';
import { getNugget } from './nuggets';
import { pct } from './nuggets/format';
import type { Nugget } from './nuggets/types';
import { raceFile, resultsPages } from './races-server';
import { raceDisplayName, type RaceEdition } from './races-types';
import { accentFigure, accentSentence, cardSpec, nuggetFigure, storyShareCard, wideSpec, wideUnits, type CardWide, type ShareArt, type ShareCardModel } from './share-card';
import { STORIES } from './stories';
import { cellOf } from './tools/pace-band-data';
import { clock, columns, minuteAtPct, standing, type Drawn } from './tools/compare';
import { readCompare } from './tools/compare-server';
import type { CourseGoal, PaceBandShard } from './tools/data';

const chart = (label: string, spec: ChartSpec, wide?: CardWide): ShareArt => ({ kind: 'chart', label, spec, wide: wideSpec(spec, wide), wideUnits: wide?.w ?? wideUnits(spec) });
const v = (n: Nugget, key: string) => Number(n.values[key]);
/** The time a compare card's needle stands at: the page's own opening time. */
export const COMPARE_MINUTE = 240;

type PageCard = Pick<ShareCardModel, 'kicker' | 'figure' | 'sentence' | 'art'>;
const holds = (n: Nugget): n is Nugget & { figure: NonNullable<Nugget['figure']> } => n.guard && !!n.figure;

/** Five-minute bins of a count per minute that starts at `lo`; `lit` names the bins in the signal. */
function crowd(counts: number[], lo: number, from: number, to: number, lit: (minute: number) => boolean) {
  return Array.from({ length: Math.floor((to - from) / 5) }, (_, i) => {
    const m = from + i * 5;
    return { x0: m * 60, x1: (m + 5) * 60, v: counts.slice(m - lo, m + 5 - lo).reduce((a, b) => a + b, 0), tone: (lit(m) ? 'signal' : 'quiet') as Tone };
  });
}
const over = (bins: { v: number }[]): Axis => ({ min: 0, max: Math.max(...bins.map((b) => b.v)) * 1.14, fmt: 'count', ticks: [] });

const PAGE_CARD: Record<string, () => PageCard | null> = {
  '/finish-times': () => {
    const n = getNugget('field.median');
    if (!holds(n)) return null;
    const { histogram } = readInsight<FinishTimes>('finish-times.json');
    const median = v(n, 'median_min');
    const bins = crowd(histogram.map((h) => h.all), histogram[0].minute, 120, 420, (m) => median >= m && median < m + 5);
    return {
      kicker: 'Marathon finish times', figure: nuggetFigure(n.figure), sentence: 'was the median marathon finish: half of finishes took longer.',
      art: chart('Marathon finishes by finish time, the median marked', {
        form: 'histogram', bins, x: { min: 7200, max: 25200, fmt: 'hm', ticks: [10800, 14400, 18000, 21600] }, y: over(bins),
        notes: [{ x: median * 60, y: bins.find((b) => b.tone === 'signal')!.v, text: 'median', tone: 'signal', anchor: 'start', dx: 8, dy: -8 }],
      }),
    };
  },
  '/research': () => {
    const n = getNugget('site.totals');
    if (!holds(n)) return null;
    const { editions } = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'analysis/marathon-cohort/manifest.json'), 'utf8')) as { editions: { year: number; use: string; eligible: number }[] };
    const first = v(n, 'first_year'), last = v(n, 'last_year');
    const cols = Array.from({ length: last - first + 1 }, (_, i) => ({ label: String(first + i), tone: 'ink2' as Tone, value: editions.filter((e) => e.use === 'counted' && e.year === first + i).reduce((a, e) => a + e.eligible, 0) }));
    if (cols.reduce((a, c) => a + c.value, 0) !== v(n, 'finishes')) throw new Error('The /research card’s years do not add up to the site’s finishes.');
    return {
      kicker: 'Research', figure: nuggetFigure(n.figure), sentence: `finishes from ${v(n, 'cities')} marathons, ${first} to ${last}, mat by mat.`,
      art: chart('Marathon finishes read, by race year', { form: 'columns', cols, fmt: 'count', values: 'none', y: { min: 0, max: Math.max(...cols.map((c) => c.value)), fmt: 'count', ticks: [] } }),
    };
  },
  '/tools/compare': () => {
    const { groups, first_minute } = readCompare(), all = groups['all.all'];
    if (!all) return null;
    const at = standing(all, COMPARE_MINUTE), from = 120, to = 420;
    const { values, step } = columns(all, [from, to] as Drawn, first_minute);
    const bins = values.map((value, i) => ({ x0: (from + i * step) * 60, x1: (from + (i + 1) * step) * 60, v: value, tone: (from + i * step >= COMPARE_MINUTE ? 'signal' : 'quiet') as Tone }));
    if (at.pct.bound || minuteAtPct(all, 50, first_minute) === null) return null;
    return {
      kicker: 'Compare your finish', figure: { big: `${at.pct.value}%` }, sentence: `of marathon finishes came in behind a ${clock(COMPARE_MINUTE)}. Where does yours sit?`,
      art: chart(`Marathon finishes by finish time, with a needle at ${clock(COMPARE_MINUTE)}`, {
        form: 'histogram', bins, x: { min: from * 60, max: to * 60, fmt: 'hm', ticks: [10800, 14400, 18000, 21600] }, y: over(bins),
        refs: [{ axis: 'x', value: COMPARE_MINUTE * 60, label: clock(COMPARE_MINUTE), tone: 'signal' }],
      }, { xTicks: [10800, 18000] }),
    };
  },
  '/tools/split-check': () => {
    const n = getNugget('splitcheck.share');
    if (!holds(n)) return null;
    const { groups } = readInsight<PaceBandShard>('tools/pace-band/all/all.json');
    const at = v(n, 'minute');
    const points = Array.from({ length: 41 }, (_, i) => 160 + i * 5).flatMap((m) => { const c = cellOf(groups.all, m), slow = cellOf(groups.slowdown, m); const sd = c ? c.sd ?? (slow ? slow.n / c.n : NaN) : NaN; return c && c.n >= 100 && Number.isFinite(sd) ? [[m * 60, sd] as [number, number]] : []; });
    return {
      kicker: 'Split check', figure: nuggetFigure(n.figure), sentence: `of finishes from ${clock(at - 5)} to ${clock(at - 1)} had a sustained slowdown. Check your own splits.`,
      art: chart('Share of finishes with a sustained slowdown, by finish time', {
        form: 'lines',
        series: [{ label: 'All finishes', points, tone: 'ink', labelAt: 'none' }, { label: 'The example', points: [[at * 60, v(n, 'sd')]], tone: 'signal', dots: true, labelAt: 'none' }],
        x: { min: points[0][0], max: points[points.length - 1][0], fmt: 'hm', ticks: [10800, 14400, 18000, 21600] }, y: { min: 0, max: Math.max(...points.map((p) => p[1])) * 1.1, fmt: 'share', ticks: [0, 0.25, 0.5] },
        notes: [{ x: at * 60, y: v(n, 'sd'), text: '{v}', value: v(n, 'sd'), fmt: 'share', tone: 'signal', anchor: 'start', dx: 8, dy: 14 }],
      }),
    };
  },
  '/tools/projector': () => {
    const n = getNugget('projector.range');
    if (!holds(n)) return null;
    const goal = v(n, 'goal'), band = v(n, 'band'), lo = Math.floor(v(n, 'p10') / 60), hi = Math.ceil(v(n, 'p90') / 60);
    return {
      kicker: 'Race-day projector', figure: { big: String(v(n, 'spread')), small: 'minutes' }, sentence: `apart at the finish: the middle 80% of those on course for ${clock(band / 60)}–${clock(goal)} at ${v(n, 'mat')}K.`,
      art: chart('Where finishes on course for one time at one mat ended', {
        form: 'range', fmt: 'hm', legend: { lo: clock(lo), mid: 'median', hi: clock(hi) },
        rows: [{ label: '', lo: v(n, 'p10'), mid: v(n, 'p50'), hi: v(n, 'p90'), tone: 'signal' }], x: { min: (lo - 3) * 60, max: (hi + 3) * 60, fmt: 'hm', ticks: [goal * 60, (goal + 15) * 60, (goal + 30) * 60] },
      }),
    };
  },
  '/tools/weather-match': () => {
    const n = getNugget('weathermatch.mornings');
    if (!holds(n)) return null;
    const f = (c: number) => Math.round(c * 1.8 + 32), ref = v(n, 'ref_c');
    return {
      kicker: 'Weather match', figure: nuggetFigure(n.figure), sentence: `of finishes at ${clock(v(n, 'goal'))} pace had a sustained slowdown on ${f(v(n, 'c'))}°F mornings. On ${f(ref - 2)}–${f(ref + 2)}°F ones, ${pct(v(n, 'ref_sd'))} did.`,
      art: chart('Share of finishes with a sustained slowdown, on warm and on cool mornings', {
        form: 'bars', fmt: 'share', x: { min: 0, max: v(n, 'sd'), fmt: 'share' },
        rows: [{ label: `${f(v(n, 'c'))}°F`, value: v(n, 'sd'), tone: 'signal' }, { label: `${f(ref - 2)}–${f(ref + 2)}°F`, value: v(n, 'ref_sd'), tone: 'ink2' }],
      }),
    };
  },
  '/tools/course-chooser': () => {
    const n = getNugget('plan.goal');
    if (!holds(n)) return null;
    const goal = v(n, 'goal'), rows = readInsight<CourseGoal>('tools/course-goal.json').rows.filter((r) => r.goal === goal);
    return {
      kicker: 'Course chooser', figure: nuggetFigure(n.figure), sentence: `of finishes on ${clock(goal)} pace through 20K made ${clock(goal)}. The share differs by course.`,
      art: chart(`Share of finishes on ${clock(goal)} pace through 20K that made it, one dot a course`, {
        form: 'strip', r: 6, groups: [{ label: 'Courses', dots: rows.map((r) => ({ v: r.under, tone: 'ink2' as Tone })) }],
        x: { min: 0, max: Math.max(...rows.map((r) => r.under)) * 1.08, fmt: 'share', ticks: [0, 0.1, 0.2], title: 'one dot a course' },
        notes: [{ x: v(n, 'under'), row: 0, text: 'all {v}', value: v(n, 'under'), fmt: 'share', tone: 'signal', mark: true }],
      }),
    };
  },
};

const wideOf = (page: string) => (page.startsWith('/tools/') ? `/og${page}.png` : `/og/pages${page}.png`);

/** Every page card, in a fixed order: null while its reading's guard fails. */
export function pageShareCards(): { page: string; file: string; card: ShareCardModel | null }[] {
  return Object.entries(PAGE_CARD).map(([page, say]) => {
    const said = say(), file = wideOf(page);
    return { page, file, card: said ? { id: `pages${page}`, page, chips: [], wide: file, tall: null, ...said } : null };
  });
}

/** The verified years a results page's reading rests on (readingYears in lib/nuggets/courses.ts, docs/RACES.md rule 11). */
const verified = (e: RaceEdition): e is RaceEdition & { median_s: number; finishes: number } => e.review !== 'copy' && (e.tier === 'stamped' || e.tier === 'stamped_weaker_source') && !!e.in_universe && typeof e.median_s === 'number' && typeof e.finishes === 'number' && e.finishes >= 100;

/** The fewest years the drawing needs (AGENTS rule 13), as RESULTS_LINE_MIN on the page. */
export const RESULTS_CARD_YEARS = 3;

/**
 * The race's name on its card, where the registry's name opens on a title sponsor or runs past two lines at the card's
 * size ("University of Michigan Health-West Grand Rapids Marathon" took four). Reviewed by hand on December 23, 2026;
 * shown on the card alone, the page and the data keep the registry's name. scripts/verify-share.cjs holds each to words of
 * the registry's name, in their order, and to a race that has a results page.
 */
export const CARD_RACE_NAME: Record<string, string> = {
  'big-cottonwood': 'Big Cottonwood Marathon', 'blue-nose': 'Blue Nose Marathon', 'grand-rapids': 'Grand Rapids Marathon', 'kansas-city': 'Kansas City Marathon',
  'levis-quebec': 'Marathon Lévis-Québec', 'niagara-falls': 'Niagara Falls Marathon', okanagan: 'Okanagan Marathon', quebec: 'Marathon de Québec',
  'queen-city': 'Queen City Marathon', 'twin-cities': 'Twin Cities Marathon', vancouver: 'Vancouver Marathon',
};

/** A race with finish times alone: its latest verified year's median, or null with no such year. */
export function resultsShareCard(slug: string): ShareCardModel | null {
  const race = raceFile(slug), years = race.editions.filter(verified).sort((a, b) => a.year - b.year), last = years[years.length - 1];
  if (!last) return null;
  const at = (s: number) => clock(Math.floor(s / 60));
  // The line stands under the page's reading: three verified years of one timing class.
  const lined = years.length >= RESULTS_CARD_YEARS && getNugget('race.reading', { city: race.label }).guard;
  const s = years.map((e) => e.median_s), pad = Math.max(600, (Math.max(...s) - Math.min(...s)) * 0.6), min = Math.min(...s) - pad, max = Math.max(...s) + pad;
  const ticks = Array.from({ length: 60 }, (_, i) => i * 900).filter((t) => t > min + pad * 0.2 && t < max - pad * 0.2);
  return {
    id: `courses/${slug}`, page: `/courses/${slug}`, kicker: null, name: CARD_RACE_NAME[slug] ?? raceDisplayName(race), figure: { big: at(last.median_s) }, sentence: `was the median finish in ${last.year}.`, chips: [],
    art: lined ? chart(`Median finish by year, ${years[0].year} to ${last.year}`, {
      form: 'lines',
      series: [{ label: 'Median finish', points: years.map((e) => [e.year, e.median_s]), tone: 'ink2', dots: true, labelAt: 'none' }, { label: at(last.median_s), points: [[last.year, last.median_s]], tone: 'signal', dots: true }],
      x: { min: years[0].year, max: last.year, fmt: 'year', ticks: [years[0].year, last.year] }, y: { min, max, fmt: 'hm', ticks: ticks.length > 3 ? ticks.filter((t) => t % 1800 === 0) : ticks },
    }) : null,
    wide: `/og/courses/${slug}.png`, tall: null,
  };
}
export const resultsShareCards = () => [...resultsPages().keys()].map((slug) => ({ slug, file: `/og/courses/${slug}.png`, card: resultsShareCard(slug) }));

/**
 * The "From the half" cards: the finding of /half or of the story from half to full, in the one portrait design
 * (December 22, 2026: they kept the earlier card). A card stands under its words' guard (lib/charts/text/half.ts), and a
 * card of records linked by name keeps both scope labels and says so in its sentence (AGENTS rule 4).
 */
export function halfShareCards(): { slug: string; files: string[]; card: ShareCardModel | null }[] {
  if (!halfPublished('cards.json')) return [];
  getHalfManifest();
  const field = readHalf('field.json'), docs = { field, women: readHalf('women.json'), linked: readHalf('linked.json') };
  return readHalf('cards.json').cards.map((given) => {
    const words = halfCardWords(given, docs), said = accentSentence(words.headline), tall = `/charts/cards/${given.slug}.png`;
    const wide = given.slug === 'half-under-2' ? '/og/pages/half.png' : null, files = wide ? [wide, tall] : [tall];
    if (!words.guard || !said) return { slug: given.slug, files, card: null };
    const base = { id: `cards/${given.slug}`, page: words.page, kicker: words.theme, chips: [words.distance, words.chip].filter((c): c is string => !!c), wide, tall };
    if (given.slug === 'half-under-2') {
      const { lo, counts } = field.minutes, bins = crowd(counts, lo, lo, lo + Math.floor(counts.length / 5) * 5, (m) => m < 120);
      return { slug: given.slug, files, card: { ...base, kicker: 'The half marathon', figure: { big: said.accent }, sentence: 'of half marathon finishes came in under 2:00.',
        art: chart('Half marathon finishes by finish time, those under 2:00 in the signal', {
          form: 'histogram', bins, x: { min: lo * 60, max: bins[bins.length - 1].x1, fmt: 'hm', ticks: [5400, 7200, 9000, 10800] }, y: over(bins),
          notes: [{ x: 7200, y: Math.max(...bins.map((b) => b.v)), text: 'under 2:00', tone: 'signal', anchor: 'end', dx: 0, dy: -9 }],
        }, { xTicks: [5400, 7200, 9000, 10800] }) } };
    }
    if (given.slug === 'half-double') {
      const story = STORIES.find((s) => `/stories/${s.slug}` === words.page), card = story ? storyShareCard(story) : null;
      return { slug: given.slug, files, card: card ? { ...card, id: base.id, wide, tall } : null };
    }
    const spec = cardSpec(words.key ? { ...given.plot, key: words.key } as ChartSpec : given.plot, accentFigure(said.accent));
    return { slug: given.slug, files, card: { ...base, figure: accentFigure(said.accent), sentence: said.sentence, art: spec ? chart(words.plain, spec) : null } };
  });
}
