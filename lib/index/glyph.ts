/**
 * The index row's glyph (the site-ten spec, section 5): a 96 × 48 picture at the right of a row on /tools, /research and
 * /charts, drawn from the row's own data. A glyph is data, not a drawing: the raw values of the file the row reads (a
 * chart's spec, a nugget's values, a tool's file) and a tone for each mark. components/ui/IndexGlyph.tsx turns it into
 * marks; scripts/verify-index.cjs recounts every glyph from the files with its own code and counts the marks drawn.
 *
 * Tones: `signal` is the reading (the mark the row's own guard stands behind; a row without its guard has none), `ink`
 * the comparison, `quiet` the context. No label, no axis, no number: the row's line says the figure.
 */
import type { ChartSpec, Tone } from '@/lib/charts/spec';

export type GlyphTone = 'signal' | 'ink' | 'quiet';

export type Glyph =
  /** Columns from a baseline (a histogram, a few columns), to a scale that ends at `max` (the chart's own axis) when it
   *  is given. `needle` and `ring` are positions along the columns, 0 to 1; a needle is ink unless it has a tone. */
  | { kind: 'cols'; values: number[]; tones: GlyphTone[]; max?: number; needle?: number; needleTone?: GlyphTone; ring?: number }
  /** Rows of bars from the left edge; with a negative value they grow either way from a zero line. */
  | { kind: 'bars'; values: number[]; tones: GlyphTone[]; /** A rule in ink at that value (the middle bar of a drawing with no reading). */ ref?: number }
  /** Rows of parts laid end to end, each row to the same scale (1 = the full width). */
  | { kind: 'stack'; rows: number[][]; tones: GlyphTone[] }
  /** `total` squares, the first parts lit in order, the rest unlit. */
  | { kind: 'units'; total: number; cols: number; parts: { n: number; tone: GlyphTone }[] }
  /** Two ends a row. `base` draws the axis under the rows, with a mark at each of its ends. */
  | { kind: 'dumbbell'; rows: { a: number; b: number; tone: GlyphTone }[]; min: number; max: number; base?: boolean }
  /** `caps` closes each span with an end mark (a bracket: a range from a low to a high). */
  | { kind: 'range'; rows: { lo: number; mid: number; hi: number; tone: GlyphTone }[]; min: number; max: number; caps?: boolean }
  /** A fan that opens from one point (`from`, a fraction of the width, at the value `at`) to a span at the right edge:
   *  `lo` to `hi`, with `mid` between them. The span at the edge is the one toned mark. */
  | { kind: 'fan'; from: number; at: number; lo: number; mid: number; hi: number; y: [number, number]; tone: GlyphTone }
  /** Lines in data coordinates. `zero` draws a rule at that y; `ticks` are x positions marked on the baseline; `dots`
   *  marks each point of a series. */
  | { kind: 'lines'; series: { points: [number, number][]; tone: GlyphTone; area?: boolean; dots?: boolean }[]; x: [number, number]; y: [number, number]; zero?: number; ticks?: number[] }
  /** Rows of filled dots along one axis; `ref` is a rule at that value. Dots that would overlap stand above and below one
   *  another (December 22, 2026: on one line nineteen races read as a smear; a ring always means "you"). */
  | { kind: 'dots'; rows: { v: number; tone: GlyphTone }[][]; min: number; max: number; ref?: number }
  | { kind: 'points'; points: { x: number; y: number; tone: GlyphTone }[]; x: [number, number]; y: [number, number] }
  /** A grid of cells shaded by value over `domain`; `lit` cells ([row, col]) carry the reading. */
  | { kind: 'cells'; cells: (number | null)[][]; domain: [number, number]; lit: [number, number][] }
  | { kind: 'pyramid'; rows: { left: number; right: number; toneLeft: GlyphTone; toneRight: GlyphTone }[]; max: number }
  /** A wristband: cuts at fractions of its length, and an open ring (the half) at another. */
  | { kind: 'band'; cuts: number[]; ring: number }
  /** Marks along one axis. */
  | { kind: 'ticks'; at: number[]; min: number; max: number };

export const glyphTone = (tone: Tone | undefined): GlyphTone => (tone === 'signal' ? 'signal' : tone === 'ink' || tone === 'ink2' ? 'ink' : 'quiet');

const span = (axis: { min: number; max: number; invert?: boolean }): [number, number] => (axis.invert ? [axis.max, axis.min] : [axis.min, axis.max]);

/** The marks of a chart that has two or more readings in one drawing (chart 7: each round birthday), which keep them all. */
const SEVERAL_READINGS = new Set(['big-birthday-bulge']);

/** Where a line's axis runs: the extent of its points, in the direction the chart draws it. */
const extent = (series: { points: [number, number][] }[], invert?: boolean): [number, number] => {
  const xs = series.flatMap((s) => s.points.map((p) => p[0])), lo = Math.min(...xs), hi = Math.max(...xs);
  return invert ? [hi, lo] : [lo, hi];
};

/**
 * The charts of two ends whose reading is the first one: chart 2's figure is women's 21%, so the women's end is the
 * filled orange one and the men's the open grey one (December 23, 2026: the orange stood on the men's).
 */
export const READING_FIRST: ReadonlySet<string> = new Set(['women-slow-down-less']);

/**
 * A Top 100 chart's glyph: the marks of the spec its page draws (lib/charts/page.ts: the chart's own while its guard
 * holds, the neutral one otherwise), with nothing added and nothing left out but the words. The tones are the chart's
 * own, set for a picture this small (December 22, 2026):
 *
 * - One orange mark, or one group of marks side by side. A chart that tones every row (81: each of eight races) lights
 *   the first; a chart whose reading is drawn in ink with no orange (53) lights that mark. Chart 7 keeps its four ages.
 * - Without its guard a chart has no orange. Two bars keep the ink and grey of their page (December 24, 2026: chart 33
 *   had them the other way round); a list of races has its middle value marked in ink, and pairs of years each later end,
 *   so the picture is not mute (December 22, 2026). A few categories (chart 23's three) stand as their page draws them,
 *   with no rule: a median of three counts is no reference, and the page has none (December 24, 2026).
 *
 * Null for a form with nothing to compare (a figure alone): a block of colour is not a picture.
 */
export function chartGlyph(spec: ChartSpec, { held = true, slug = '' }: { held?: boolean; slug?: string } = {}): Glyph | null {
  const drawn = drawnFrom(spec);
  if (!drawn) return null;
  // The filled end is the reading's: the chart's first end where the reading is on it.
  const glyph: Glyph = READING_FIRST.has(slug) && drawn.kind === 'dumbbell' ? { ...drawn, rows: drawn.rows.map((r) => ({ ...r, a: r.b, b: r.a })) } : drawn;
  if (!held) return glyph.kind === 'bars' && glyph.values.length < LIST_FROM ? glyph : referenced(quieted(glyph));
  return shareOfWhole(spec) ?? (SEVERAL_READINGS.has(slug) ? glyph : oneReading(glyph));
}

/**
 * Two shares of which the other is too small to draw beside the reading (chart 74: under a pixel, so the picture was one
 * orange block): the reading as its part of the whole, one bar split in two (December 23, 2026).
 */
function shareOfWhole(spec: ChartSpec): Glyph | null {
  if (spec.form !== 'columns' || spec.fmt !== 'share' || spec.cols.length !== 2) return null;
  const read = spec.cols.find((c) => c.tone === 'signal'), other = spec.cols.find((c) => c.tone !== 'signal');
  if (!read || !other || other.value >= read.value / 96) return null;
  return { kind: 'stack', rows: [[read.value, 1 - read.value]], tones: ['signal', 'quiet'] };
}

const quiet = <T extends { tone: GlyphTone }>(marks: T[]): T[] => marks.map((m) => ({ ...m, tone: 'quiet' as GlyphTone }));
function quieted(g: Glyph): Glyph {
  switch (g.kind) {
    case 'cols': case 'bars': return { ...g, tones: g.tones.map(() => 'quiet' as GlyphTone), ...(g.kind === 'cols' && g.needle !== undefined ? { needleTone: 'quiet' as GlyphTone } : {}) };
    case 'dumbbell': return { ...g, rows: quiet(g.rows) };
    case 'range': return { ...g, rows: quiet(g.rows) };
    case 'lines': return { ...g, series: quiet(g.series) };
    case 'dots': return { ...g, rows: g.rows.map((row) => quiet(row)) };
    case 'points': return { ...g, points: quiet(g.points) };
    case 'pyramid': return { ...g, rows: g.rows.map((r) => ({ ...r, toneLeft: 'quiet' as GlyphTone, toneRight: 'quiet' as GlyphTone })) };
    case 'cells': return { ...g, lit: [] };
    // The parts of a whole keep the tones that tell them apart; the neutral spec already has no orange one.
    default: return g;
  }
}
/** The middle one of a list of values (the lower of the two middle ones of an even list), by its place in the list. */
const middle = (values: number[]) => values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v)[Math.floor((values.length - 1) / 2)].i;
/** From this many bars a drawing is a list (one bar a race), with a middle value to mark; under it, a few categories. */
const LIST_FROM = 6;
function referenced(g: Glyph): Glyph {
  switch (g.kind) {
    case 'bars': {
      const sorted = [...g.values].sort((a, b) => a - b), m = sorted.length >> 1;
      return { ...g, ref: sorted.length % 2 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2 };
    }
    case 'dumbbell': return { ...g, rows: g.rows.map((row) => ({ ...row, tone: 'ink' as GlyphTone })) };
    case 'dots': return { ...g, rows: g.rows.map((row) => { const at = middle(row.map((d) => d.v)); return row.map((d, i) => (i === at ? { ...d, tone: 'ink' as GlyphTone } : d)); }) };
    default: return g;
  }
}
function oneReading(g: Glyph): Glyph {
  if (g.kind !== 'bars' && g.kind !== 'cols') return g;
  if (g.tones.length > 1 && g.tones.every((t) => t === 'signal')) return { ...g, tones: g.tones.map((_, i) => (i ? 'quiet' : 'signal') as GlyphTone) };
  const ink = g.tones.filter((t) => t === 'ink').length;
  if (signalMarks(g) === 0 && ink === 1) return { ...g, tones: g.tones.map((t) => (t === 'ink' ? 'signal' : t)) };
  return g;
}

function drawnFrom(spec: ChartSpec): Glyph | null {
  switch (spec.form) {
    case 'bars':
      return { kind: 'bars', values: spec.rows.map((r) => r.value), tones: spec.rows.map((r) => glyphTone(r.tone)) };
    case 'big':
      // The glyph is the comparison under the figure.
      if (!spec.compare?.length) return null;
      return { kind: 'bars', values: spec.compare.map((c) => c.value), tones: spec.compare.map((c) => glyphTone(c.tone)) };
    case 'columns':
      // Two values are two bars, as every other chart of two (December 23, 2026).
      if (spec.cols.length === 2) return { kind: 'bars', values: spec.cols.map((c) => c.value), tones: spec.cols.map((c) => glyphTone(c.tone)) };
      return { kind: 'cols', values: spec.cols.map((c) => c.value), tones: spec.cols.map((c) => glyphTone(c.tone)), max: spec.y.max };
    case 'histogram': {
      // A value the chart marks along its axis (a median, a mark on the clock) is the needle.
      const ref = spec.refs?.find((r) => r.axis === 'x'), from = spec.bins[0]?.x0, to = spec.bins[spec.bins.length - 1]?.x1;
      return { kind: 'cols', values: spec.bins.map((b) => b.v), tones: spec.bins.map((b) => glyphTone(b.tone)),
        ...(ref && to > from ? { needle: (ref.value - from) / (to - from), needleTone: glyphTone(ref.tone) } : {}) };
    }
    case 'stacked':
      return { kind: 'stack', rows: spec.rows.map((r) => r.parts), tones: spec.parts.map((p) => glyphTone(p.tone)) };
    case 'waffle':
      return { kind: 'units', total: 100, cols: 10, parts: spec.parts.map((p) => ({ n: Math.round(p.share * 100), tone: glyphTone(p.tone) })) };
    case 'dumbbell':
      return { kind: 'dumbbell', rows: spec.rows.map((r) => ({ a: r.a, b: r.b, tone: glyphTone(r.tone) })), min: spec.x.min, max: spec.x.max };
    case 'slope':
      return { kind: 'lines', series: spec.rows.map((r) => ({ points: [[0, r.a], [1, r.b]] as [number, number][], tone: glyphTone(r.tone) })), x: [0, 1],
        y: spec.y ? span(spec.y) : [Math.min(...spec.rows.flatMap((r) => [r.a, r.b])), Math.max(...spec.rows.flatMap((r) => [r.a, r.b]))] };
    case 'range':
      return { kind: 'range', rows: spec.rows.map((r) => ({ lo: r.lo, mid: r.mid, hi: r.hi, tone: glyphTone(r.tone) })), min: spec.x.min, max: spec.x.max };
    case 'lines': {
      // From the first point to the last (the chart's axis leaves room for its labels, which a glyph has none of), over
      // the chart's reference line, or its zero; a short series the chart draws with a point at each value keeps them.
      const ref = spec.refs?.find((r) => r.axis === 'y'), zero = ref ? ref.value : spec.y.min === 0 && !spec.y.invert ? 0 : undefined;
      return { kind: 'lines', series: spec.series.map((s) => ({ points: s.points, tone: glyphTone(s.tone), ...(s.area ? { area: true } : {}), ...(s.dots && s.points.length > 1 && s.points.length <= 6 ? { dots: true } : {}) })),
        x: extent(spec.series, spec.x.invert), y: span(spec.y), ...(zero !== undefined ? { zero } : {}) };
    }
    case 'multiples': {
      const series = spec.panels.flatMap((p) => p.series.map((s) => ({ points: s.points, tone: glyphTone(s.tone) })));
      return { kind: 'lines', series, x: extent(series, spec.x.invert), y: span(spec.y) };
    }
    case 'ridgeline':
      return { kind: 'lines', series: spec.rows.map((r) => ({ points: r.points, tone: glyphTone(r.tone) })), x: extent(spec.rows, spec.x.invert),
        y: [0, Math.max(...spec.rows.flatMap((r) => r.points.map((p) => p[1])))] };
    case 'scatter':
      return { kind: 'points', points: spec.points.map((p) => ({ x: p.x, y: p.y, tone: glyphTone(p.tone) })), x: span(spec.x), y: span(spec.y) };
    case 'strip': {
      const ref = spec.refs?.find((r) => r.axis === 'x');
      return { kind: 'dots', rows: spec.groups.map((g) => g.dots.map((d) => ({ v: d.v, tone: glyphTone(d.tone) }))), min: spec.x.min, max: spec.x.max, ...(ref ? { ref: ref.value } : {}) };
    }
    case 'heatmap':
      return { kind: 'cells', cells: spec.cells, domain: spec.domain, lit: spec.highlight ?? [] };
    case 'flow':
      return { kind: 'cells', cells: spec.flows, domain: [0, Math.max(...spec.flows.flat())], lit: spec.highlight ?? [] };
    case 'pyramid':
      return { kind: 'pyramid', rows: spec.rows.map((r) => ({ left: r.left, right: r.right, toneLeft: glyphTone(r.toneLeft ?? r.tone), toneRight: glyphTone(r.toneRight ?? r.tone) })), max: spec.max };
  }
}

/** How many marks of a glyph carry the signal tone (the verifier holds a row without its guard to none). */
export function signalMarks(glyph: Glyph): number {
  const n = (tones: GlyphTone[]) => tones.filter((t) => t === 'signal').length;
  switch (glyph.kind) {
    case 'cols': return n(glyph.tones) + (glyph.needleTone === 'signal' ? 1 : 0);
    case 'bars': return n(glyph.tones);
    case 'stack': return glyph.rows.reduce((a, row) => a + row.filter((v, i) => v > 0 && glyph.tones[i] === 'signal').length, 0);
    case 'units': return glyph.parts.filter((p) => p.tone === 'signal' && p.n > 0).length;
    case 'dumbbell': case 'range': return n(glyph.rows.map((r) => r.tone));
    case 'lines': return n(glyph.series.map((s) => s.tone));
    case 'dots': return n(glyph.rows.flat().map((d) => d.tone));
    case 'points': return n(glyph.points.map((p) => p.tone));
    case 'cells': return glyph.lit.length;
    case 'pyramid': return n(glyph.rows.flatMap((r) => [r.toneLeft, r.toneRight]));
    case 'fan': return glyph.tone === 'signal' ? 1 : 0;
    case 'band': case 'ticks': return 0;
  }
}

/** How many races, bars or pairs a drawing shows, for a row that says no more than that. */
export const glyphMarks = (g: Glyph): number => (g.kind === 'bars' || g.kind === 'cols' ? g.values.length : g.kind === 'dots' ? g.rows.flat().length : g.kind === 'dumbbell' || g.kind === 'range' ? g.rows.length : 0);
