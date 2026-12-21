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
  /** Columns from a baseline (a histogram, a few columns). `needle` and `ring` are positions along the columns, 0 to 1. */
  | { kind: 'cols'; values: number[]; tones: GlyphTone[]; needle?: number; ring?: number }
  /** Rows of bars from the left edge; with a negative value they grow either way from a zero line. */
  | { kind: 'bars'; values: number[]; tones: GlyphTone[] }
  /** Rows of parts laid end to end, each row to the same scale (1 = the full width). */
  | { kind: 'stack'; rows: number[][]; tones: GlyphTone[] }
  /** `total` squares, the first parts lit in order, the rest unlit. */
  | { kind: 'units'; total: number; cols: number; parts: { n: number; tone: GlyphTone }[] }
  | { kind: 'dumbbell'; rows: { a: number; b: number; tone: GlyphTone }[]; min: number; max: number }
  /** `caps` closes each span with an end mark (a bracket: a range from a low to a high). */
  | { kind: 'range'; rows: { lo: number; mid: number; hi: number; tone: GlyphTone }[]; min: number; max: number; caps?: boolean }
  /** A fan that opens from one point (`from`, a fraction of the width, at the value `at`) to a span at the right edge:
   *  `lo` to `hi`, with `mid` between them. The span at the edge is the one toned mark. */
  | { kind: 'fan'; from: number; at: number; lo: number; mid: number; hi: number; y: [number, number]; tone: GlyphTone }
  /** Lines in data coordinates. `zero` draws a rule at that y; `ticks` are x positions marked on the baseline. */
  | { kind: 'lines'; series: { points: [number, number][]; tone: GlyphTone; area?: boolean }[]; x: [number, number]; y: [number, number]; zero?: number; ticks?: number[] }
  /** Rows of dots along one axis; `ref` is a rule at that value. */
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

/**
 * A Top 100 chart's glyph: the marks of the spec its page draws (lib/charts/page.ts: the chart's own while its guard
 * holds, the neutral one otherwise, which has no signal tone), with nothing added and nothing left out but the words.
 * Never null today (a figure alone is one quiet bar); the type keeps null for a form with nothing to draw.
 */
export function chartGlyph(spec: ChartSpec): Glyph | null {
  switch (spec.form) {
    case 'bars':
      return { kind: 'bars', values: spec.rows.map((r) => r.value), tones: spec.rows.map((r) => glyphTone(r.tone)) };
    case 'big':
      // The glyph is the comparison under the figure. A figure alone (a count, in the fallback state) is one quiet bar
      // the length of the box, so its row keeps the shape of every other row: no reading is marked (December 19, 2026:
      // the one row of a hundred without a glyph left a hole in the list).
      if (!spec.compare?.length) return { kind: 'bars', values: [spec.value], tones: ['quiet'] };
      return { kind: 'bars', values: (spec.compare ?? []).map((c) => c.value), tones: (spec.compare ?? []).map((c) => glyphTone(c.tone)) };
    case 'columns':
      return { kind: 'cols', values: spec.cols.map((c) => c.value), tones: spec.cols.map((c) => glyphTone(c.tone)) };
    case 'histogram':
      return { kind: 'cols', values: spec.bins.map((b) => b.v), tones: spec.bins.map((b) => glyphTone(b.tone)) };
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
      const zero = spec.refs?.find((r) => r.axis === 'y');
      return { kind: 'lines', series: spec.series.map((s) => ({ points: s.points, tone: glyphTone(s.tone), ...(s.area ? { area: true } : {}) })), x: span(spec.x), y: span(spec.y),
        ...(zero ? { zero: zero.value } : {}) };
    }
    case 'multiples':
      return { kind: 'lines', series: spec.panels.flatMap((p) => p.series.map((s) => ({ points: s.points, tone: glyphTone(s.tone) }))), x: span(spec.x), y: span(spec.y) };
    case 'ridgeline':
      return { kind: 'lines', series: spec.rows.map((r) => ({ points: r.points, tone: glyphTone(r.tone) })), x: span(spec.x),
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
    case 'cols': case 'bars': return n(glyph.tones);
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
