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
import { CHAPTERS, chapterNumber, placeOf } from './chapters';
import { CATALOG, readChart } from './charts-server';
import { chartPageState } from './charts/page';
import { fmt } from './charts/fmt';
import type { ChartSpec } from './charts/spec';
import { THEME_NAMES, type CatalogItem, type ChartFile } from './charts/types';
import { HALF_CARD_CHIP, HALF_CARD_DISTANCE } from './charts/text/half';
import { coursePage, courseInstrument, type CoursePageData } from './course-page';
import { KM_PER_MILE, MARATHON_KM, heightScale, scaleMetres } from './course-profile';
import { chapterGlyph } from './index/rows';
import type { Glyph } from './index/glyph';
import { getNugget } from './nuggets';
import type { Nugget, NuggetFigure } from './nuggets/types';
import { STORIES, storyPublished, type StoryDefinition } from './stories';

export const SHARE_HOST = 'splithappens.run';

/** The figure as the card sets it: the number large, the words that belong to it small beside it. */
export type ShareFigure = { big: string; small?: string; /** A phrase, not a number: set smaller, on up to two lines. */ words?: boolean };

export type ShareArt =
  | { kind: 'chart'; spec: ChartSpec; label: string }
  | { kind: 'glyph'; glyph: Glyph }
  /** The route's outline (points in its own box, 0 to 1, with the box's width over its height) above the elevation
   *  profile (x along the distance, y from the foot of the height scale, both 0 to 1). */
  | { kind: 'course'; route: [number, number][]; ratio: number; profile: [number, number][]; ends: [string, string] };

export type ShareCardModel = {
  /** "charts/12", "stories/round-numbers", "courses/boston": the card's name in file paths and stamps. */
  id: string;
  /** The page the card is of. */
  page: string;
  kicker: string;
  figure: ShareFigure;
  /** The sentence that completes the figure; at most one *…* span, set in italics. */
  sentence: string;
  /** Scope chips a figure must carry wherever it is shown (the half pages' linked figures). */
  chips: string[];
  art: ShareArt | null;
  /** Public paths of the two images; `tall` is null for a card with one shape. */
  wide: string;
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
 *              takes its value too; a gridline that would run through the bar's label is left out
 *
 * Nothing is added that the spec does not hold: every label is a value or a word of the spec.
 */
export function cardSpec(plot: ChartSpec, figure?: ShareFigure): ChartSpec | null {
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
    return {
      ...plot,
      y: { ...plot.y, ticks: plot.y.ticks?.filter((t) => !(t > bin.v && t - bin.v < span * 0.14)) },
      notes: [
        { x: (bin.x0 + bin.x1) / 2, y: bin.v, text: plot.y.title ? `{v} ${plot.y.title}` : '{v}', value: bin.v, fmt: 'count', tone: 'signal', dy: -12 },
        ...plot.bins.filter((b) => b.tone === 'ink').map((b) => ({ x: b.x0, y: b.v, text: '{v}', value: b.v, fmt: 'count' as const, tone: 'ink' as const, anchor: 'start' as const, dy: -19 })),
      ],
    };
  }
  return plot;
}

/** A Top 100 chart's card, or null while its takeaway's guard fails (the chart is in the fallback state). */
export function chartShareCard(item: CatalogItem, file: ChartFile = readChart(item.slug)): ShareCardModel | null {
  const { words, plot } = chartPageState(item, file);
  if (!words.guard) return null;
  const said = accentSentence(words.headline);
  if (!said) return null;
  const figure = accentFigure(said.accent);
  const spec = cardSpec(plot, figure);
  return {
    id: `charts/${item.number}`, page: `/charts/${item.number}`, kicker: `${THEME_NAMES[item.theme]} · No. ${item.number} of ${CATALOG.length}`,
    figure, sentence: said.sentence, chips: [], art: spec ? { kind: 'chart', spec, label: words.plain } : null,
    wide: chartWide(item.number), tall: chartTall(item.number),
  };
}

/** A nugget's figure as the card sets it: "%" and "×" stay on the number, any other unit is the small words. */
function nuggetFigure(f: NuggetFigure): ShareFigure {
  const unit = (f.unit ?? '').trim();
  if (!unit || unit === '%' || unit === '×') return { big: `${f.value}${unit}` };
  return { big: f.value, small: unit };
}

/**
 * The picture of a story's figure, where one reads without labels beside it: squares counted from the figure the card
 * prints ("47%" lights 47 of 100; "17 of 53" lights 17 of 53), else the chapter's glyph when the story's nugget is the
 * chapter's lead and the glyph is a histogram with its reading lit (lib/index/rows.ts draws it and
 * scripts/verify-index.cjs recounts it), else none: a glyph of unnamed lines or columns says nothing at card size.
 */
export function storyArt(nugget: Nugget): ShareArt | null {
  const f = nugget.figure;
  if (!f) return null;
  const unit = (f.unit ?? '').trim();
  if (unit === '%' && /^\d{1,3}$/.test(f.value) && Number(f.value) <= 100) return { kind: 'glyph', glyph: { kind: 'units', total: 100, cols: 10, parts: [{ n: Number(f.value), tone: 'signal' }] } };
  const of = /^of (\d{1,3})$/.exec(unit);
  if (of && /^\d{1,3}$/.test(f.value) && Number(f.value) <= Number(of[1])) {
    const total = Number(of[1]);
    return { kind: 'glyph', glyph: { kind: 'units', total, cols: Math.ceil(Math.sqrt(total * 2)), parts: [{ n: Number(f.value), tone: 'signal' }] } };
  }
  const lead = CHAPTERS.find((c) => c.lead === nugget.id);
  const glyph = lead ? chapterGlyph(lead) : null;
  return glyph && glyph.kind === 'cols' && glyph.values.length >= 20 && glyph.tones.includes('signal') ? { kind: 'glyph', glyph } : null;
}

export const storyWide = (slug: string) => `/og/stories/${slug}.png`;
export const storyTall = (slug: string) => `/share/stories/${slug}.png`;

/**
 * A story's card: the figure and key of the page's nugget, under its chapter. Null while the story is not published, its
 * nugget's guard fails, or the nugget has no figure and key to print.
 */
export function storyShareCard(story: StoryDefinition): ShareCardModel | null {
  if (!storyPublished(story)) return null;
  const page = `/stories/${story.slug}`;
  const place = placeOf(page);
  if (!place || !('page' in place)) return null;
  const nugget = getNugget(place.page.nugget);
  if (!nugget.guard || !nugget.figure || !nugget.key) return null;
  return {
    id: `stories/${story.slug}`, page, kicker: `${place.chapter.title} · Chapter ${chapterNumber(place.chapter)}`,
    figure: nuggetFigure(nugget.figure), sentence: `${nugget.key}.`,
    // A half story's figures follow records linked by name through unverified half results: the card says so, as the
    // "From the half" cards do (AGENTS rule 4).
    chips: story.source === 'half' ? [HALF_CARD_CHIP, HALF_CARD_DISTANCE] : [],
    art: storyArt(nugget), wide: storyWide(story.slug), tall: storyTall(story.slug),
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
  return { kind: 'course', route, ratio: r4(w / h), profile, ends: ['Start', `Finish, ${(MARATHON_KM / KM_PER_MILE).toFixed(1)} mi`] };
}

/** A course page's card: its sustained-slowdown share with the hero's own key. Null for a course with no share to print. */
export function courseShareCard(page: CoursePageData): ShareCardModel | null {
  const reading = getNugget('course.slowdown', { city: page.city });
  if (!reading.figure || !reading.key) return null;
  return {
    id: `courses/${page.slug}`, page: `/courses/${page.slug}`, kicker: page.race,
    figure: nuggetFigure(reading.figure), sentence: `${reading.key}.`, chips: [], art: courseArt(page), wide: courseWide(page.slug), tall: courseTall(page.slug),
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

const present = (image: string) => fs.existsSync(path.join(process.cwd(), 'public', image));

/**
 * What a page's share row shows: the picture a link to the page carries (`preview`, 1200 × 630) and the image "Save
 * image" hands over (`save`: the portrait card where there is one). Null when the card is withdrawn or not drawn yet,
 * so a page never links an image that is not in the build.
 */
export function shareImages(pagePath: string): { preview: string; save: string; name: string; alt: string; portrait: boolean } | null {
  const card = shareCardFor(pagePath);
  if (!card || !present(card.wide)) return null;
  const tall = card.tall && present(card.tall) ? card.tall : null;
  const figure = `${card.figure.big}${card.figure.small ? ` ${card.figure.small}` : ''}`;
  return { preview: card.wide, save: tall ?? card.wide, portrait: !!tall, name: `pace-notes-${card.id.replace(/\//g, '-')}.png`, alt: [`${figure} ${card.sentence.replace(/\*/g, '')}`, ...card.chips.map((c) => `${c}.`)].join(' ') };
}
