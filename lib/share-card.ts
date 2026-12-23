/**
 * The share cards (the site-ten spec, section 6): what a link to a page shows in a message (1200 × 630) and what "Save
 * image" hands over (1080 × 1350 where the page has a portrait card). Server only. A card is the page's own reading and
 * nothing else: a kicker, the figure, the sentence that completes it, the page's drawing and the page's address.
 *
 *   /charts/<n>        the takeaway's accent as the figure and the takeaway as the sentence (lib/charts/registry.ts),
 *                      over the chart's own spec; wide and portrait
 *   /stories/<slug>    the figure and key of the page's nugget (lib/chapters.ts names it), with a picture counted from
 *                      the figure; wide and portrait
 *   /courses/<slug>    the course's sustained-slowdown share and its key (course.slowdown, the course page's first
 *                      reading), with the route over its elevation profile where the course has a route; wide and
 *                      portrait (public/share/courses/<slug>.png, since December 19, 2026, so "Save image" hands over
 *                      the same shape on every page that has a card)
 *
 * No figure is typed here. A card whose reading fails its guard is withdrawn (AGENTS rule 13): `shareCard…` returns
 * null, scripts/build-chart-cards.cjs draws none and removes the image it had, and the page's share row offers no image.
 * scripts/build-chart-cards.cjs draws the cards from these models and stamps each PNG with a hash of its model, so
 * `--check` fails on an image that shows other numbers than the data does.
 */
import fs from 'node:fs';
import path from 'node:path';
import { chapterLine, placeOf } from './chapters';
import { CATALOG, readChart } from './charts-server';
import { chartPageState } from './charts/page';
import { fmt } from './charts/fmt';
import type { Axis, ChartSpec, HistogramSpec } from './charts/spec';
import { THEME_NAMES, type CatalogItem, type ChartFile } from './charts/types';
import { CHART_CARD_TEXT } from './charts/text/cards';
import { MARK_CHART, markStates, type MarkState, type MinuteCount } from './charts/marks';
import { CHART_TEXT } from './charts/registry';
import { readInsight } from './insights-server';
import { STORY_CARD } from './share-stories';
import { HALF_CARD_CHIP, HALF_CARD_DISTANCE } from './charts/text/half';
import { coursePage, courseInstrument, routeClimb, type CoursePageData } from './course-page';
import { KM_PER_MILE, MARATHON_KM, heightScale, scaleMetres } from './course-profile';
import { getNugget } from './nuggets';
import { profileUnderWater } from './nuggets/courses';
import type { NuggetFigure } from './nuggets/types';
import { STORIES, storyPublished, type StoryDefinition } from './stories';

export const SHARE_HOST = 'splithappens.run';

/** The figure as the card sets it: the number large, the words that belong to it small beside it. */
export type ShareFigure = { big: string; small?: string; /** A phrase, not a number: set smaller, on up to two lines. */ words?: boolean };

/** What one chart's wide drawing changes from the general cut (wideSpec): shorter axis words, which ticks and notes stay (by index), its canvas width. */
export type CardWide = { w?: number; xTitle?: string; yTitle?: string; colTitle?: string; xTicks?: number[]; yTicks?: number[]; notes?: number[]; /** Another drawing altogether, where the page's own cannot say the figure this small. */ spec?: ChartSpec };

export type ShareArt =
  /** `wide` is the drawing the 1200 × 630 card shows, cut to what reads at a phone's preview size (wideSpec). */
  | { kind: 'chart'; spec: ChartSpec; label: string; wide?: ChartSpec; /** The canvas width (units) the wide drawing is laid out on: fewer units, larger text. */ wideUnits?: number }
  /** Counted things, one square each, in named parts ("17 faster"). */
  | { kind: 'units'; cols: number; parts: { n: number; tone: 'signal' | 'ink' | 'quiet'; label: string }[] }
  /** The route's outline (points in its own box, 0 to 1, with the box's width over its height) above the elevation
   *  profile (x along the distance, y from the foot of the height scale, both 0 to 1). */
  | { kind: 'course'; route: [number, number][]; ratio: number; profile: [number, number][]; ends: [string, string]; /** The route's climb in words ("249 ft of climb"); null where the profile reads the water under a bridge. */ climb: string | null };

export type ShareCardModel = {
  /** "charts/12", "stories/round-numbers", "courses/boston": the card's name in file paths and stamps. */
  id: string;
  /** The page the card is of. */
  page: string;
  /** The line over the figure, or null where `name` stands there instead. */
  kicker: string | null;
  /** The race's name, set large over the figure (a course card: the first thing a reader needs to know). */
  name?: string;
  figure: ShareFigure;
  /** A second figure under the first, in ink, each with its own name ("21% women", "45% men"). */
  second?: ShareFigure;
  /** The sentence that completes the figure; at most one *…* span, set in italics. */
  sentence: string;
  /** The scope a figure must state wherever it is shown (the half pages' linked figures): one plain line on the card. */
  chips: string[];
  art: ShareArt | null;
  /** Public paths of the two images; `tall` is null for a card with one shape, `wide` for one no link previews. */
  wide: string | null;
  tall: string | null;
};

const NUMBER = String.raw`\d[\d.,:]*[%×]?`;
const LEAD = new RegExp(`^(${NUMBER}(?:\\sto\\s${NUMBER})?)(?:\\s+(.+))?$`);

/**
 * A takeaway's accent as a figure: a number (or a range of two) with the words after it ("23" + "minutes later",
 * "17% to 37%" + "more", "12" + "of 14"), or the phrase itself when it opens on a word ("just before 4:00").
 */
export function accentFigure(accent: string): ShareFigure {
  const m = LEAD.exec(accent);
  return m ? { big: m[1], ...(m[2] ? { small: m[2] } : {}) } : { big: accent, words: true };
}

/** The longest sentence a card prints whole: past it, a takeaway of two statements gives the card its first. */
export const CARD_SENTENCE_MAX = 90;

/**
 * A takeaway split into its accent and the sentence the card prints: the rest when the accent opens it, else all of it.
 * A takeaway longer than CARD_SENTENCE_MAX that is two statements joined by a semicolon, with the accent in the first,
 * gives the card the first statement alone: the words are the takeaway's own and they stand under its guard, the card
 * says less than the page and nothing else, and a link preview's sentence stays readable (December 19, 2026).
 */
export function accentSentence(headline: string): { accent: string; sentence: string } | null {
  const m = /\*([^*]+)\*/.exec(headline);
  if (!m) return null;
  const cut = headline.indexOf('; ');
  const said = cut > m.index && headline.length > CARD_SENTENCE_MAX ? `${headline.slice(0, cut)}.` : headline;
  const sentence = m.index === 0 ? said.slice(m[0].length).trimStart() : said;
  return { accent: m[1], sentence };
}

export const chartWide = (number: number) => `/og/charts/${number}.png`;
export const chartTall = (number: number) => `/charts/cards/${number}.png`;

/**
 * The drawing a chart's card shows: the page's own spec with the same values, set for a picture that is read once and
 * without the page around it (the site-ten spec, section 6: direct labels, one reading in orange).
 *
 *   big        the number is the card's figure already: the card draws the comparison under it as bars (the same values,
 *              labels and tones), or nothing without one
 *   bars       where every bar carries the signal none is singled out: they are drawn in ink and the figure alone is orange
 *   stacked    the signal part stays orange in the rows whose printed value is the card's figure; in the others it is ink
 *   range      a key of the row's marks becomes their names over the first row (the dot, the box, the two ends), and a
 *              note over that row, which restates the figure, gives them its place
 *   histogram  a note that restates the figure in words over the signal bar becomes the bar's own value, and each ink bar
 *              takes its value too; the drawing lifts a value off a gridline
 *
 * Nothing is added that the spec does not hold: every label is a value or a word of the spec.
 *
 * On every form a named axis's first and last place are named (endsNamed): a card has no page around it to say where its
 * axis runs to (the site-ten review, round 4, December 23, 2026).
 */
export function cardSpec(plot: ChartSpec, figure?: ShareFigure): ChartSpec | null {
  const spec = cardForm(plot, figure);
  return spec && endsNamed(spec);
}

/** A line's axis of named places ("5K", "10K", …) prints its first and its last, and the middle one where there is one. */
function endsNamed(spec: ChartSpec): ChartSpec {
  if (spec.form !== 'lines' || !spec.x.cats || !spec.x.ticks) return spec;
  // "40K–finish" and "0–5K" do not fit one phone-wide axis; the last stretch is known by its end.
  const cats = spec.x.cats.map((c) => (c === '40K–finish' ? 'Finish' : c));
  const last = Math.max(...spec.series.flatMap((s) => s.points.map((p) => p[0]))), end = Math.min(spec.x.cats.length - 1, Math.round(last));
  if (spec.x.ticks.includes(0) && spec.x.ticks.includes(end)) return { ...spec, x: { ...spec.x, cats } };
  return { ...spec, x: { ...spec.x, cats, ticks: end % 2 ? [0, end] : [0, end / 2, end] } };
}

function cardForm(plot: ChartSpec, figure?: ShareFigure): ChartSpec | null {
  if (plot.form === 'big') {
    if (!plot.compare?.length) return null;
    const f = plot.compareFmt ?? plot.fmt;
    return { form: 'bars', rows: plot.compare.map((c) => ({ label: c.label, tone: c.tone, value: c.value })), x: { min: 0, max: Math.max(...plot.compare.map((c) => c.value)), fmt: f }, fmt: f };
  }
  if (plot.form === 'bars' && plot.rows.length > 1 && plot.rows.every((r) => r.tone === 'signal')) {
    return { ...plot, rows: plot.rows.map((r) => ({ ...r, tone: 'ink2' as const })) };
  }
  if (plot.form === 'stacked' && figure) {
    const k = plot.parts.findIndex((part) => part.tone === 'signal');
    const lit = k < 0 ? [] : plot.rows.map((r, i) => (fmt(r.parts[k], plot.fmt, 'mi') === figure.big ? i : -1)).filter((i) => i >= 0);
    return lit.length && lit.length < plot.rows.length ? { ...plot, lit } : plot;
  }
  if (plot.form === 'range' && plot.key?.length && !plot.legend.lo && !plot.legend.mid && !plot.legend.hi) {
    const dot = plot.key.find((item) => item.mark === 'dot'), line = plot.key.find((item) => item.mark === 'line'), square = plot.key.find((item) => item.mark === 'square');
    const ends = line ? line.label.split(/–| to /) : [];
    if (!dot || ends.length !== 2 || plot.key.length !== (square ? 3 : 2)) return plot;
    const { key: _key, ...rest } = plot;
    void _key;
    return { ...rest, legend: { lo: ends[0], mid: dot.label, hi: ends[1], ...(square ? { box: square.label } : {}) }, notes: plot.notes?.filter((n) => !(n.row === 0 && (n.dy ?? -10) < 0)) };
  }
  if (plot.form === 'histogram' && figure && plot.y.fmt === 'count' && plot.notes?.length === 1) {
    const note = plot.notes[0];
    const bin = plot.bins.find((b) => b.tone === 'signal' && note.x !== undefined && note.x >= b.x0 && note.x < b.x1 && note.y === b.v);
    const restates = note.tone === 'signal' && note.value !== undefined && note.fmt && note.text !== '{v}' && fmt(note.value, note.fmt, 'mi') === figure.big;
    if (!bin || !restates) return plot;
    const span = plot.y.max - plot.y.min;
    // Where the next bar's value would stand level with this one's, this one's ends at its bar and runs to the left.
    const level = plot.bins.some((b) => b.tone === 'ink' && b.x0 === bin.x1 && bin.v - b.v < span * 0.16);
    // It then runs over the dozen bars before its own, and stands over the tallest of them (December 23, 2026: on the 5:00
    // card it was written across them).
    const at = plot.bins.indexOf(bin), over = level ? Math.max(...plot.bins.slice(Math.max(0, at - 12), at + 1).map((b) => b.v)) : bin.v;
    return {
      ...plot,
      notes: [
        { x: level ? bin.x1 : (bin.x0 + bin.x1) / 2, y: over, text: plot.y.title ? `{v} ${plot.y.title}` : '{v}', value: bin.v, fmt: 'count', tone: 'signal', dy: -12, ...(level ? { anchor: 'end' as const, dx: -4 } : {}) },
        // The next bar's value stands right of the reading's bar, over the bars it runs across (its own and the few after
        // it), and the drawing lifts it off a gridline (December 23, 2026: on the 4:00 card it cut into the orange bar).
        ...plot.bins.flatMap((b, i) => (b.tone !== 'ink' ? [] : [{ x: b.x0, y: Math.max(...plot.bins.slice(i, i + 6).map((q) => q.v)), text: '{v}', value: b.v, fmt: 'count' as const, tone: 'ink' as const, anchor: 'start' as const, dx: 6, dy: -7 }])),
      ],
    };
  }
  // A mean named beside its dots is marked at its own place on the axis, its name under the mark; another note over a
  // dot of that row moves above the row, clear of it.
  if (plot.form === 'strip' && plot.notes?.some((n) => /^average /.test(n.text) && n.value !== undefined)) {
    // The axis ends just past the last dot, so the rows fill the drawing.
    const last = Math.max(...plot.groups.flatMap((g) => g.dots.map((d) => d.v))), end = last + (last - plot.x.min) * 0.12;
    return { ...plot, x: { ...plot.x, max: Math.min(plot.x.max, end), ticks: plot.x.ticks?.filter((t) => t <= end) }, notes: plot.notes.map((n) => (/^average /.test(n.text) && n.value !== undefined ? { ...n, x: n.value, mark: true, anchor: 'middle' as const, dx: 0 } : { ...n, dy: -11 })) };
  }
  // A name set to end at a reference line stops short of the line.
  if (plot.form === 'strip' && plot.refs?.length && plot.notes?.some((n) => n.anchor === 'end')) {
    return { ...plot, notes: plot.notes.map((n) => (n.anchor === 'end' ? { ...n, dx: Math.min(n.dx ?? 0, -6) } : n)) };
  }
  // Two ends that print the same value on one line are named once.
  if (plot.form === 'lines' && plot.notes?.length === 2 && plot.notes.every((n) => n.text === '{v}' && n.value !== undefined && n.fmt)) {
    const [a, b] = plot.notes;
    if (fmt(a.value!, a.fmt!, 'mi') === fmt(b.value!, b.fmt!, 'mi')) return { ...plot, notes: [b] };
  }
  return plot;
}

/** Up to `most` of an axis's ticks: the first, the last and the even steps between them, or the two ends alone. */
function fewer(ticks: number[] | undefined, most: number): number[] | undefined {
  if (!ticks || ticks.length <= most) return ticks;
  const last = ticks.length - 1;
  for (let step = 1; step <= last; step += 1) if (last % step === 0 && last / step < most) return ticks.filter((_, i) => i % step === 0);
  return ticks;
}

/** The rows a small picture keeps: the reading's, its comparison's (ink) and the two ends, then others spread between, at most `most`. */
export function keepRows<R extends { tone?: string }>(rows: R[], most: number): R[] {
  if (rows.length <= most) return rows;
  const keep = new Set<number>();
  const add = (i: number) => { if (keep.size < most) keep.add(i); };
  rows.forEach((r, i) => { if (r.tone === 'signal') add(i); });
  rows.forEach((r, i) => { if (r.tone === 'ink') add(i); });
  add(0); add(rows.length - 1);
  for (let k = 1; keep.size < most && k < most * 2; k += 1) add(Math.round((k * (rows.length - 1)) / (most * 2)));
  return rows.filter((_, i) => keep.has(i));
}

/**
 * The same drawing for the wide card, which a phone shows about 270 px wide in a message (December 22, 2026; a review
 * found its small text unreadable there). It keeps the reading, its comparison and the ends and leaves the rest to the
 * portrait card and the page: a value axis goes where every bar says its own value, any other axis keeps two or three
 * labels, a long list keeps six rows, a grid its highlighted row between the first and the last. Every mark left is the
 * spec's own.
 */
export function wideSpec(plot: ChartSpec, set: CardWide = {}): ChartSpec {
  if (set.spec) return set.spec;
  const cut = trimmed(plot) as ChartSpec & { x?: Axis; y?: Axis; colTitle?: string };
  return {
    ...cut,
    ...(cut.x && (set.xTitle !== undefined || set.xTicks) ? { x: { ...cut.x, ...(set.xTitle !== undefined ? { title: set.xTitle || undefined } : {}), ...(set.xTicks ? { ticks: set.xTicks } : {}) } } : {}),
    ...(cut.y && (set.yTitle !== undefined || set.yTicks) ? { y: { ...cut.y, ...(set.yTitle !== undefined ? { title: set.yTitle || undefined } : {}), ...(set.yTicks ? { ticks: set.yTicks } : {}) } } : {}),
    ...(set.colTitle ? { colTitle: set.colTitle } : {}),
    ...(set.notes ? { notes: cut.notes?.filter((_, i) => set.notes!.includes(i)) } : {}),
  } as ChartSpec;
}

/** 520 px over 260 units draws 14-unit text at 28 px; a grid needs more units for its cells and its legend. */
export const wideUnits = (plot: ChartSpec) => (plot.form === 'waffle' || plot.form === 'heatmap' ? 320 : 260);

function trimmed(plot: ChartSpec): ChartSpec {
  switch (plot.form) {
    case 'bars': return { ...plot, rows: keepRows(plot.rows, 6), ...(plot.rows.length > 6 ? { notes: undefined } : {}) };
    case 'dumbbell': {
      const rows = keepRows(plot.rows, 5);
      // A value printed left of its mark needs room before the row's label ends.
      const low = Math.min(...rows.flatMap((r) => [r.a, r.b])), named = plot.notes?.some((n) => n.anchor === 'end' && n.value !== undefined && n.x !== undefined && n.x <= low + (plot.x.max - plot.x.min) * 0.12);
      return { ...plot, rows, x: { ...plot.x, min: named ? Math.min(plot.x.min, low - (plot.x.max - plot.x.min) * 0.3) : plot.x.min, ticks: fewer(plot.x.ticks, 3) }, notes: plot.notes?.flatMap((n) => { const i = n.row === undefined ? -1 : rows.indexOf(plot.rows[n.row]); return i < 0 ? [] : [{ ...n, row: i }]; }) };
    }
    case 'range': { const rows = keepRows(plot.rows, 5); return { ...plot, rows, x: { ...plot.x, ticks: fewer(plot.x.ticks, 3) }, notes: plot.notes?.flatMap((n) => { const i = n.row === undefined ? -1 : rows.indexOf(plot.rows[n.row]); return i < 0 ? [] : [{ ...n, row: i }]; }) }; }
    case 'columns': return plot.values === 'all' ? { ...plot, y: { ...plot.y, ticks: [], title: undefined } } : { ...plot, y: { ...plot.y, ticks: fewer(plot.y.ticks, 3) } };
    case 'histogram': {
      // Bars that carry their own values need no scale beside them.
      const said = (plot.notes ?? []).filter((n) => n.value !== undefined).length >= 2;
      return { ...plot, x: { ...plot.x, ticks: fewer(plot.x.ticks, 4) }, y: { ...plot.y, ...(said ? { ticks: [], title: undefined } : { ticks: fewer(plot.y.ticks, 3) }) } };
    }
    case 'lines': case 'scatter': return { ...plot, x: { ...plot.x, ticks: fewer(plot.x.ticks ?? plot.x.cats?.map((_, i) => i), 3) }, y: { ...plot.y, ticks: fewer(plot.y.ticks, 3) } };
    case 'strip': return { ...plot, x: { ...plot.x, ticks: fewer(plot.x.ticks, 3) } };
    case 'stacked': return { ...plot, ...(plot.rows.length > 3 ? { rows: [plot.rows[0], plot.rows[plot.rows.length - 1]], lit: plot.lit?.includes(0) ? [0] : plot.lit?.length ? [1] : undefined } : {}) };
    case 'pyramid': return { ...plot, rows: keepRows(plot.rows, 6) };
    case 'heatmap': {
      const lit = (plot.highlight ?? []).map(([r]) => r);
      const rows = plot.rows.map((_, i) => i).filter((i) => lit.includes(i) || i === 0 || i === plot.rows.length - 1);
      return { ...plot, rows: rows.map((i) => plot.rows[i]), cells: rows.map((i) => plot.cells[i]), highlight: (plot.highlight ?? []).map(([r, c]) => [rows.indexOf(r), c]) };
    }
    default: return plot;
  }
}

/** A Top 100 chart's card, or null while its takeaway's guard fails (the chart is in the fallback state). */
export function chartShareCard(item: CatalogItem, file: ChartFile = readChart(item.slug)): ShareCardModel | null {
  const { words, plot } = chartPageState(item, file);
  if (!words.guard) return null;
  const said = accentSentence(words.headline);
  if (!said) return null;
  // The card's own sentence, or the rest of a takeaway that opens on its accent. Both stand under the one guard.
  const own = CHART_CARD_TEXT[item.slug]?.(file.values as Record<string, number | string>);
  const figure = own?.figure ?? accentFigure(said.accent);
  const cut = cardSpec(plot, accentFigure(said.accent)), spec = cut && own?.plot ? own.plot(cut) : cut;
  return {
    id: `charts/${item.number}`, page: `/charts/${item.number}`, kicker: `${THEME_NAMES[item.theme]} · No. ${item.number} of ${CATALOG.length}`,
    figure, sentence: own?.sentence ?? said.sentence, chips: [], art: spec ? { kind: 'chart', spec, label: words.plain, wide: wideSpec(spec, own?.wide), wideUnits: own?.wide?.w ?? wideUnits(spec) } : null,
    wide: chartWide(item.number), tall: chartTall(item.number),
  };
}

/** The states of the marks chart 1's page lets a reader pick (lib/charts/marks.ts), 3:00 first. */
export function chartMarks(item: CatalogItem, file: ChartFile = readChart(item.slug)): MarkState[] {
  if (item.slug !== MARK_CHART) return [];
  return markStates(file, chartPageState(item, file), readInsight<{ histogram: MinuteCount[] }>('finish-times.json').histogram, (p, v) => CHART_TEXT[MARK_CHART].pageNotes?.(p, v));
}

export const markTall = (number: number, mark: string) => `/charts/cards/${number}-${mark.replace(':', '-')}.png`;

/**
 * The portrait card of each mark after 3:00 (December 22, 2026, round 3: "Save image" was there at 3:00 alone and the
 * action row lost it at any other mark). The chart's own card with the mark's bars, ratio and name; null while the
 * mark's guard fails, as any card. Only the page's "Save image" links them: a link to the page previews 3:00's.
 */
export function markShareCards(item: CatalogItem, file: ChartFile = readChart(item.slug), marks: MarkState[] = chartMarks(item, file)): { mark: string; card: ShareCardModel | null }[] {
  return marks.slice(1).map((m) => {
    const base = chartShareCard(item, file), said = m.guard ? accentSentence(m.headline) : null, note = (file.plot as HistogramSpec).notes?.[0];
    if (!base || !said || !note) return { mark: m.mark, card: null };
    const lit = m.plot.bins.findIndex((b) => b.tone === 'signal'), bin = m.plot.bins[lit], top = Math.max(...m.plot.bins.map((b) => b.v));
    const plot: HistogramSpec = { ...m.plot, y: { ...m.plot.y, max: Math.max(m.plot.y.max, top * 1.2) }, notes: [{ ...note, x: (bin.x0 + bin.x1) / 2, y: bin.v, value: bin.v / m.plot.bins[lit + 1].v }] };
    const figure = accentFigure(said.accent), spec = cardSpec(plot, figure)!, own = CHART_CARD_TEXT[item.slug]({ ...file.values, mark: m.mark });
    return { mark: m.mark, card: { ...base, id: `${base.id}-${m.mark.replace(':', '-')}`, figure, sentence: own.sentence, art: { kind: 'chart', spec, label: said.sentence.replace(/\*/g, '') }, wide: null, tall: markTall(item.number, m.mark) } };
  });
}

/** What "Save image" saves at each mark after 3:00: its card, or null while it is withdrawn or not drawn yet. */
export const markImages = (item: CatalogItem, marks: MarkState[]): ({ save: string; name: string } | null)[] => markShareCards(item, undefined, marks)
  .map(({ card }) => (card?.tall && present(card.tall) ? { save: card.tall, name: `pace-notes-${card.id.replace(/\//g, '-')}.png` } : null));

/** A nugget's figure as the card sets it: "%" and "×" stay on the number, any other unit is the small words. */
export function nuggetFigure(f: NuggetFigure): ShareFigure {
  const unit = (f.unit ?? '').trim();
  if (!unit || unit === '%' || unit === '×') return { big: `${f.value}${unit}` };
  return { big: f.value, small: unit };
}

export const storyWide = (slug: string) => `/og/stories/${slug}.png`;
export const storyTall = (slug: string) => `/share/stories/${slug}.png`;

/**
 * A story's card: the figure of the page's nugget, under its chapter, with the sentence and the drawing written for the
 * card (lib/share-stories.ts). Null while the story is not published, its
 * nugget's guard fails, or it has no figure or no card written for it.
 */
export function storyShareCard(story: StoryDefinition): ShareCardModel | null {
  if (!storyPublished(story)) return null;
  const page = `/stories/${story.slug}`;
  const place = placeOf(page);
  if (!place || !('page' in place)) return null;
  const nugget = getNugget(place.page.nugget);
  const own = STORY_CARD[story.slug];
  if (!nugget.guard || !nugget.figure || !own) return null;
  const card = own(nugget);
  return {
    id: `stories/${story.slug}`, page, kicker: chapterLine(place.chapter),
    figure: card.figure ?? nuggetFigure(nugget.figure), ...(card.second ? { second: card.second } : {}), sentence: card.sentence,
    // A half story's figures follow records linked by name through unverified half results: the card says so, as the
    // "From the half" cards do (AGENTS rule 4).
    chips: story.source === 'half' ? [HALF_CARD_DISTANCE, HALF_CARD_CHIP] : [],
    art: card.art.kind === 'chart' ? { ...card.art, wide: wideSpec(card.art.spec, card.wide), wideUnits: card.wide?.w ?? wideUnits(card.art.spec) } : card.art, wide: storyWide(story.slug), tall: storyTall(story.slug),
  };
}

export const courseWide = (slug: string) => `/og/courses/${slug}.png`;
export const courseTall = (slug: string) => `/share/courses/${slug}.png`;

const r4 = (n: number) => Math.round(n * 1e4) / 1e4;

/** The route in its own box and the profile on the course pages' height scale, as the course page's instrument draws them. */
export function courseArt(page: CoursePageData): ShareArt | null {
  const inst = courseInstrument(page);
  if (!inst) return null;
  const xs = inst.route.map((p) => p[0]), ys = inst.route.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(1e-6, Math.max(...xs) - x0);
  const hRaw = Math.max(...ys) - y0, h = Math.max(hRaw, w / 6), off = (h - hRaw) / 2;
  const route = inst.route.map(([x, y]) => [r4((x - x0) / w), r4((y - y0 + off) / h)] as [number, number]);
  const scale = heightScale(inst.profile, 'mi');
  const foot = scaleMetres(scale[0], 'mi'), top = scaleMetres(scale[scale.length - 1], 'mi');
  const profile = inst.profile.m.map((m, i) => [r4(Math.min(1, (i * inst.profile.step) / inst.profile.len)), r4((m - foot) / (top - foot))] as [number, number]);
  if (profile[profile.length - 1][0] < 1) profile.push([1, profile[profile.length - 1][1]]);
  // The route's climb is said in words on every profile, the same sum the course page prints: a height without a figure
  // or a scale says nothing (December 23, 2026, review round 5: only the flat courses had it, and the hilly ones, where it
  // matters most, looked unfinished beside them). Context only, never a reading (AGENTS rule 6).
  const climbed = profileUnderWater(page) ? null : routeClimb(page);
  const climb = climbed ? `${Math.round(climbed.gain_m / 0.3048).toLocaleString('en-US')} ft of climb` : null;
  return { kind: 'course', climb, route, ratio: r4(w / h), profile, ends: ['Start', `Finish, ${(MARATHON_KM / KM_PER_MILE).toFixed(1)} mi`] };
}

/** The fewest editions a course's drawing by year needs (the floor under any reading across editions, AGENTS rule 13). */
export const COURSE_YEARS_MIN = 3;

/**
 * The drawing of a course with no supplied route: its sustained-slowdown share edition by edition, the average year
 * (the card's figure) ruled across. Null under three editions.
 */
export function courseYearsArt(page: CoursePageData): ShareArt | null {
  const share = page.summary?.slowdown, rows = [...page.editions].sort((a, b) => a.year - b.year);
  if (typeof share !== 'number' || rows.length < COURSE_YEARS_MIN) return null;
  const top = Math.max(...rows.map((e) => e.slowdown));
  const spec: ChartSpec = {
    form: 'columns', cols: rows.map((e) => ({ label: String(e.year), value: e.slowdown, tone: 'ink2' as const })), fmt: 'share', values: 'none',
    y: { min: 0, max: top * 1.12, fmt: 'share', ticks: [0, 0.2, 0.4, 0.6].filter((t) => t <= top * 1.12) },
    ref: { axis: 'y', value: share, tone: 'signal' },
  };
  return { kind: 'chart', spec, label: 'Share of finishes with a sustained slowdown, by year', wide: spec, wideUnits: 260 };
}

/** A course page's card: its sustained-slowdown share with the hero's own key. Null for a course with no share to print. */
export function courseShareCard(page: CoursePageData): ShareCardModel | null {
  const reading = getNugget('course.slowdown', { city: page.city });
  if (!reading.figure || !reading.key) return null;
  return {
    id: `courses/${page.slug}`, page: `/courses/${page.slug}`, kicker: null, name: page.race,
    figure: nuggetFigure(reading.figure), sentence: `${reading.key}.`, chips: [], art: courseArt(page) ?? courseYearsArt(page), wide: courseWide(page.slug), tall: courseTall(page.slug),
  };
}

/** The card of a page path, or null for a page that has none. */
export function shareCardFor(pagePath: string): ShareCardModel | null {
  const [section, slug, more] = pagePath.split(/[?#]/)[0].split('/').filter(Boolean);
  if (!slug || more) return null;
  if (section === 'charts') { const item = CATALOG.find((c) => String(c.number) === slug); return item ? chartShareCard(item) : null; }
  if (section === 'stories') { const story = STORIES.find((s) => s.slug === slug); return story ? storyShareCard(story) : null; }
  if (section === 'courses') { const page = coursePage(slug); return page ? courseShareCard(page) : null; }
  return null;
}

/** A card's figure, or both of them, and its sentence as one line of text: its alt text and its stamp. */
export function cardWords(card: ShareCardModel): string {
  const one = (f: ShareFigure) => `${f.big}${f.small ? ` ${f.small}` : ''}`;
  return `${card.name ? `${card.name}: ` : ''}${one(card.figure)}${card.second ? ` and ${one(card.second)}` : ''} ${card.sentence.replace(/\*/g, '')}`;
}

const present = (image: string) => fs.existsSync(path.join(process.cwd(), 'public', image));

/**
 * What a page's share row shows: the picture a link to the page carries (`preview`, 1200 × 630) and the image "Save
 * image" hands over (`save`: the portrait card where there is one). Null when the card is withdrawn or not drawn yet,
 * so a page never links an image that is not in the build.
 */
export function shareImages(pagePath: string): { preview: string; save: string; name: string; alt: string; portrait: boolean } | null {
  const card = shareCardFor(pagePath);
  if (!card?.wide || !present(card.wide)) return null;
  const tall = card.tall && present(card.tall) ? card.tall : null;
  return { preview: card.wide, save: tall ?? card.wide, portrait: !!tall, name: `pace-notes-${card.id.replace(/\//g, '-')}.png`, alt: [cardWords(card), ...card.chips.map((c) => `${c}.`)].join(' ') };
}
