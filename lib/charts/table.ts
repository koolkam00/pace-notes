/**
 * The All numbers twin of a Top 100 chart: the plotted numbers as a table, derived from the spec so the table never
 * disagrees with the chart. Long series (a minute-by-minute histogram) are listed at the chart's own resolution.
 */
import { fmt } from './fmt';
import { typeset } from './typo';
import { UNIT_FMTS, type Axis, type BigSpec, type ChartSpec, type Fmt, type HistogramSpec, type LinesSpec, type Series, type StripSpec } from './spec';
import { shortRace } from '@/lib/race-names';
import type { UnitSystem } from '@/lib/units';
import type { PageWords } from './page-words';

export type ChartTable = { columns: { key: string; label: string; text?: boolean }[]; rows: string[][] };

const at = (a: Axis, v: number, units: UnitSystem) => (a.cats ? a.cats[Math.round(v)] ?? String(v) : fmt(v, a.fmt, units));

/**
 * The name of each stop of a line chart, in the order of its x values. Three names the plain format would get wrong
 * (December 22, 2026): a point drawn at the middle of its minute belongs to that minute (2:59:30 is 2:59, not 3:00);
 * stops half a minute apart keep their seconds ("+4:30" beside "+4:00", not "+5 min" twice); and a stop the axis leaves
 * unnamed, or draws past its last tick, takes the name the chart's words give it (PageWords.stops).
 */
export function stopNames(spec: LinesSpec, xs: number[], units: UnitSystem = 'mi', words?: PageWords): string[] {
  if (words?.stops && words.stops.length === xs.length) return words.stops;
  const a = spec.x;
  if (!a.cats && a.fmt === 'hm') return xs.map((x) => fmt(x - (((x % 60) + 60) % 60), 'hm', units));
  if (!a.cats && a.fmt === 'dmins' && xs.some((x) => x % 60 !== 0)) return xs.map((x) => fmt(x, 'delta', units));
  return xs.map((x) => at(a, x, units));
}

/**
 * The series of a line chart that hold numbers of their own: a series standing at one x (a marked point, a bracket) or
 * lying wholly on a longer one (a lit stretch) is a mark of the drawing and takes no column (December 23, 2026: chart
 * 72's table had two columns of one number each). Age or time bands stand in their own order, whatever order they are
 * drawn in.
 */
export function ownSeries(spec: LinesSpec): Series[] {
  const has = (o: Series, [x, y]: [number, number]) => o.points.some((q) => q[0] === x && q[1] === y);
  const own = spec.series.filter((s) => new Set(s.points.map((p) => p[0])).size > 1
    && !spec.series.some((o) => o.points.length > s.points.length && s.points.every((p) => has(o, p))));
  const from = (s: Series) => Number(/^(\d+)(?::\d\d)?–/.exec(s.label)?.[1] ?? NaN);
  return own.every((s) => from(s) >= 0) ? [...own].sort((a, b) => from(a) - from(b)) : own;
}

/**
 * The two edges of every bin of a histogram. Where an edge is not whole in the axis's own format it prints in full
 * (December 23, 2026: chart 82's 2:30 steps read "−5 min to −2 min", chart 91's 2.5-point ones "+15% to +18%").
 */
export function binEdges(spec: HistogramSpec, units: UnitSystem = 'mi'): [string, string][] {
  const a = spec.x, xs = spec.bins.flatMap((b) => [b.x0, b.x1]);
  const whole = (v: number, unit: number) => Math.abs(v / unit - Math.round(v / unit)) < 1e-6;
  const name = (v: number) => {
    if (!a.cats && a.fmt === 'dmins' && !xs.every((x) => whole(x, 60))) return fmt(v, 'delta', units);
    if (!a.cats && a.fmt === 'dpct' && !whole(v, 0.01)) return fmt(v, 'dpct1', units);
    return at(a, v, units);
  };
  return spec.bins.map((b) => [name(b.x0), name(b.x1)]);
}

/** A value as the table and the readout print it: a share above nothing never reads 0% (chart 74, December 23, 2026). */
export const cell = (v: number, k: Fmt, units: UnitSystem = 'mi') => {
  const text = fmt(v, k, units);
  return v > 0 && k.startsWith('share') && /^0(\.0+)?%$/.test(text) ? (v < 0.001 ? 'under 0.1%' : 'under 1%') : text;
};

/** Every x of a line chart, in order: its table's rows. */
export const lineXs = (spec: LinesSpec): number[] => [...new Set(ownSeries(spec).flatMap((s) => s.points.map((p) => p[0])))].sort((a, b) => a - b);

/** `words`: the chart's page words (lib/charts/page-words.ts), which name the columns by what they hold. */
export function tableOf(raw: ChartSpec, units: UnitSystem = 'mi', words?: PageWords): ChartTable {
  const spec = typeset(raw);
  const GROUP = words?.group ?? 'Group', VALUE = words?.value ?? 'Value';
  const f = (v: number, k: Fmt) => cell(v, k, units);
  switch (spec.form) {
    case 'bars':
      return { columns: [{ key: 'label', label: GROUP, text: true }, { key: 'value', label: VALUE }], rows: spec.rows.map((r) => [r.label, f(r.value, spec.fmt)]) };
    case 'dumbbell':
      return { columns: [{ key: 'label', label: GROUP, text: true }, { key: 'a', label: spec.a }, { key: 'b', label: spec.b }], rows: spec.rows.map((r) => [r.label, f(r.a, spec.fmt), f(r.b, spec.fmt)]) };
    case 'range': {
      const heads = spec.heads ?? spec.legend;
      return {
        columns: [{ key: 'label', label: GROUP, text: true }, { key: 'lo', label: heads.lo }, { key: 'mid', label: heads.mid }, { key: 'hi', label: heads.hi }],
        rows: spec.rows.map((r) => [r.label, f(r.lo, spec.fmt), f(r.mid, spec.fmt), f(r.hi, spec.fmt)]),
      };
    }
    case 'slope':
      return { columns: [{ key: 'label', label: GROUP, text: true }, { key: 'a', label: spec.left }, { key: 'b', label: spec.right }], rows: spec.rows.map((r) => [r.label, f(r.a, spec.fmt), f(r.b, spec.fmt)]) };
    case 'pyramid':
      return { columns: [{ key: 'label', label: GROUP, text: true }, { key: 'l', label: spec.left }, { key: 'r', label: spec.right }], rows: spec.rows.map((r) => [r.label, f(r.left, spec.fmt), f(r.right, spec.fmt)]) };
    case 'stacked':
      return { columns: [{ key: 'label', label: GROUP, text: true }, ...spec.parts.map((p, k) => ({ key: `p${k}`, label: p.label }))], rows: spec.rows.map((r) => [r.label, ...r.parts.map((p) => f(p, spec.fmt))]) };
    case 'columns':
      return { columns: [{ key: 'label', label: GROUP, text: true }, { key: 'value', label: VALUE }], rows: spec.cols.map((c) => [c.label, f(c.value, spec.fmt)]) };
    case 'histogram': {
      const edges = binEdges(spec, units);
      return {
        columns: [{ key: 'from', label: 'From', text: true }, { key: 'to', label: 'To', text: true }, { key: 'v', label: spec.y.head ?? spec.y.title ?? 'Value' }],
        rows: spec.bins.map((b, i) => [...edges[i], f(b.v, spec.y.say ?? spec.y.fmt)]),
      };
    }
    case 'lines': {
      const xs = lineXs(spec), names = stopNames(spec, xs, units, words), own = ownSeries(spec);
      return {
        columns: [{ key: 'x', label: spec.x.head ?? spec.x.title ?? 'At', text: true }, ...own.map((s, k) => ({ key: `s${k}`, label: s.label }))],
        rows: xs.map((x, i) => [names[i], ...own.map((s) => { const p = s.points.find((q) => q[0] === x); return p ? f(p[1], spec.y.say ?? spec.y.fmt) : '—'; })]),
      };
    }
    case 'scatter':
      return {
        // A row's name is what its point is, as the builder grouped it; a chart that names none has no such column.
        columns: [...(spec.called ? [{ key: 'label', label: spec.called, text: true }] : []), { key: 'x', label: spec.x.head ?? spec.x.title ?? 'x' }, { key: 'y', label: spec.y.head ?? spec.y.title ?? 'y' }],
        rows: spec.points.map((p) => [...(spec.called ? [p.called ?? ''] : []), f(p.x, spec.x.say ?? spec.x.fmt), f(p.y, spec.y.say ?? spec.y.fmt)]),
      };
    case 'heatmap':
      return { columns: [{ key: 'row', label: spec.rowTitle ?? '', text: true }, ...spec.cols.map((c, j) => ({ key: `c${j}`, label: c }))], rows: spec.rows.map((r, i) => [r, ...spec.cells[i].map((v) => (v === null ? '—' : f(v, spec.fmt)))]) };
    case 'waffle':
      return { columns: [{ key: 'label', label: GROUP, text: true }, { key: 'share', label: words?.value ?? 'Share' }], rows: [...spec.parts.map((p) => [p.label, f(p.share, 'share1')]), ...(spec.rest ? [[spec.rest, f(1 - spec.parts.reduce((t, p) => t + Math.round(p.share * 1000) / 1000, 0), 'share1')]] : [])] };
    case 'big':
      return { columns: [{ key: 'label', label: GROUP, text: true }, { key: 'value', label: VALUE }], rows: [...(figureRow(spec) ? [[spec.caption, f(spec.value, spec.fmt)]] : []), ...(spec.compare ?? []).map((c) => [c.label, f(c.value, spec.compareFmt ?? spec.fmt)])] };
    case 'flow':
      return { columns: [{ key: 'from', label: spec.leftTitle, text: true }, ...spec.right.map((r, j) => ({ key: `r${j}`, label: `${spec.rightTitle}: ${r}` }))], rows: spec.left.map((l, i) => [l, ...spec.flows[i].map((v) => f(v, 'share1'))]) };
    case 'strip':
      return {
        columns: [...(spec.called ? [{ key: 'label', label: spec.called, text: true }] : []), ...(grouped(spec) ? [{ key: 'group', label: GROUP, text: true }] : []), { key: 'v', label: spec.x.head ?? spec.x.title ?? 'Value' }],
        rows: spec.groups.flatMap((g) => dotsListed(g.dots).map((d) => [...(spec.called ? [d.called ?? ''] : []), ...(grouped(spec) ? [g.label] : []), f(d.v, spec.x.say ?? spec.x.fmt)])),
      };
    case 'multiples': {
      const xs = [...new Set(spec.panels.flatMap((p) => p.series[0]?.points.map((q) => q[0]) ?? []))].sort((a, b) => a - b);
      return { columns: [{ key: 'panel', label: 'Panel', text: true }, ...xs.map((x, k) => ({ key: `x${k}`, label: at(spec.x, x, units) }))], rows: spec.panels.map((p) => [p.label, ...xs.map((x) => { const q = p.series[0]?.points.find((pt) => pt[0] === x); return q ? f(q[1], spec.y.fmt) : '—'; })]) };
    }
    case 'ridgeline': {
      // A density's peak and its spread read better than every sample point: the x where each row peaks.
      return { columns: [{ key: 'label', label: GROUP, text: true }, { key: 'peak', label: 'Peak at' }], rows: spec.rows.map((r) => { const top = r.points.reduce((a, b) => (b[1] > a[1] ? b : a), r.points[0]); return [r.label, at(spec.x, top[0], units)]; }) };
    }
  }
}

/**
 * A strip's rows. Where its data lists the dots A to Z by race, the one race whose key is not its name takes its place by
 * the name shown (December 24, 2026: chart 41's table had the Marine Corps after Paris, where its key sorts). Dots in any
 * other order, by value for one, keep it, and the drawing keeps the file's order always.
 */
function dotsListed(dots: StripSpec['groups'][number]['dots']) {
  const renamed = shortRace('Washington'), az = (a: string, b: string) => a.localeCompare(b, 'en');
  const names = dots.map((d) => d.called ?? ''), rest = names.filter((n) => !n.startsWith(renamed));
  return rest.length > 2 && rest.length < names.length && rest.every((n, i) => n && (!i || az(rest[i - 1], n) <= 0))
    ? [...dots].sort((a, b) => az(a.called ?? '', b.called ?? '')) : dots;
}

/** Whether a strip's rows need their group's name: only where a dot's own does not tell it apart (chart 41's editions, once for each age group). */
const grouped = (spec: StripSpec) => { const names = spec.groups.flatMap((g) => g.dots.map((d) => d.called)); return !spec.called || new Set(names).size < names.length; };

/**
 * Whether a big figure takes a row of its own: not where one of its bars is the figure (a table's rows are its marks;
 * until December 22, 2026 the first bar stood there twice, once under the figure's caption).
 */
export const figureRow = (spec: BigSpec) => !(spec.compare ?? []).some((c) => c.value === spec.value && (spec.compareFmt ?? spec.fmt) === spec.fmt);

/** Whether a spec shows a pace, a distance or a temperature (drawn once per unit system). */
export function unitAware(spec: ChartSpec): boolean {
  const fmts: Fmt[] = [];
  const walk = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if ((k === 'fmt' || k === 'compareFmt' || k === 'gap' || k === 'say') && typeof x === 'string') fmts.push(x as Fmt); else walk(x); }
  };
  walk(spec);
  return fmts.some((f) => UNIT_FMTS.includes(f));
}
