/**
 * One Top 100 chart as one server SVG: the form named by the spec, drawn on the fixed 340-unit canvas. The svg carries
 * role="img" and the takeaway as its name; the page's All numbers table is its twin.
 */
import type { ChartSpec } from '@/lib/charts/spec';
import { typeset } from '@/lib/charts/typo';
import type { UnitSystem } from '@/lib/units';
import { Big, Flow, Heatmap, Waffle } from './grid';
import { W, keyLayout, type Ctx } from './kit';
import { Bars, Dumbbell, Pyramid, Range, Slope, Stacked, type Drawn } from './rows';
import { Columns, Histogram, Lines, Multiples, Ridgeline, Scatter, Strip } from './xy';

export function draw(spec: ChartSpec, ctx: Ctx): Drawn {
  switch (spec.form) {
    case 'bars': return Bars(spec, ctx);
    case 'dumbbell': return Dumbbell(spec, ctx);
    case 'range': return Range(spec, ctx);
    case 'slope': return Slope(spec, ctx);
    case 'pyramid': return Pyramid(spec, ctx);
    case 'stacked': return Stacked(spec, ctx);
    case 'columns': return Columns(spec, ctx);
    case 'histogram': return Histogram(spec, ctx);
    case 'lines': return Lines(spec, ctx);
    case 'scatter': return Scatter(spec, ctx);
    case 'strip': return Strip(spec, ctx);
    case 'multiples': return Multiples(spec, ctx);
    case 'ridgeline': return Ridgeline(spec, ctx);
    case 'heatmap': return Heatmap(spec, ctx);
    case 'waffle': return Waffle(spec, ctx);
    case 'big': return Big(spec, ctx);
    case 'flow': return Flow(spec, ctx);
  }
}

/**
 * A page's drawing carries no axis title of its own: the page's one title, over the plot, names both axes in words
 * (lib/charts/page-words.ts; December 22, 2026: titles stood above the plot on some charts and centred under it on others).
 */
function untitled(spec: ChartSpec): ChartSpec {
  const s = { ...spec } as Record<string, unknown>;
  for (const k of ['x', 'y']) if (s[k] && typeof s[k] === 'object') s[k] = { ...(s[k] as object), title: undefined };
  return s as unknown as ChartSpec;
}

/** The drawing laid out: its node, its height and where its marks' rings sit, as fractions of the canvas. */
function layout(raw: ChartSpec, units: UnitSystem, fit?: number, bare?: boolean, w: number = W, page = false) {
  const set = typeset(raw);
  const spec = page ? untitled(set) : set;
  // Forms that name their marks directly never take a key; a spec's own key (two encodings) sits above the plot. On a
  // chart's page a range names its marks over the first row instead (rows.tsx Range).
  const ownKey = spec.form === 'stacked' || spec.form === 'dumbbell' || (page && spec.form === 'range') ? { node: null, height: 0 } : keyLayout(spec.key, 14, w);
  const ctx: Ctx = { units, fit: fit ? fit - ownKey.height - 2 : undefined, bare, w, page };
  const drawn = draw(spec, ctx);
  const height = Math.ceil(drawn.height + ownKey.height + 2);
  return { ownKey, drawn, height };
}

/** A mark's ring as fractions of the drawing's box (0 to 1), for the page's readout island (ChartWalk). */
export type RingAt = { x: number; y: number; around?: boolean; from?: number };


/** Where the page's selection ring sits for each mark of lib/charts/walk.ts, or null for a form with none. */
export function chartRings(spec: ChartSpec, units: UnitSystem = 'mi', bare = false, w: number = W, page = false): RingAt[] | null {
  const { ownKey, drawn, height } = layout(spec, units, undefined, bare, w, page);
  if (!drawn.marks) return null;
  const r4 = (n: number) => Math.round(n * 1e4) / 1e4;
  return drawn.marks.map((m) => ({ x: r4(m.x / w), y: r4((m.y + ownKey.height) / height), ...(m.around ? { around: true } : {}), ...(m.from !== undefined ? { from: r4((m.from + ownKey.height) / height) } : {}) }));
}

/** `fit`: the height (units) a fixed frame gives the chart; the card passes it, the page lets the chart take its own. */
export default function ChartSvg({ spec, label, units = 'mi', fit, bare, hidden, w = W, page = false }: {
  spec: ChartSpec; label: string; units?: UnitSystem; fit?: number;
  /** Leave a gutter's axis title out: the page says it in words above the plot. */
  bare?: boolean;
  /** The drawing is presentation only: the page's slider around it carries the name and the value. */
  hidden?: boolean;
  /** The canvas width (units) and whether the drawing is a chart page's (lib/charts/page.ts PAGE_CANVAS); the card's 340 otherwise. */
  w?: number;
  page?: boolean;
}) {
  const { ownKey, drawn, height } = layout(spec, units, fit, bare, w, page);
  return (
    <svg className="cx" viewBox={`0 0 ${w} ${height}`} role={hidden ? undefined : 'img'} aria-label={hidden ? undefined : label} aria-hidden={hidden || undefined} style={{ aspectRatio: `${w} / ${height}` }}>
      {ownKey.node}
      <g transform={ownKey.height ? `translate(0 ${ownKey.height})` : undefined}>{drawn.node}</g>
    </svg>
  );
}
