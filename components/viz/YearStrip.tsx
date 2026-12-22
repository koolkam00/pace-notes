import type { ReactNode } from 'react';
import ChartFrame from './ChartFrame';
import { AxisTitle } from './FrameHead';
import Axis from './Axis';
import Plot, { Baseline, Gridlines, RefLine } from './Plot';
import Scrubber from './Scrubber.client';
import Annotation from './Annotation';
import { fitClass, placedBox, placeLabels, REF_WIDTH, textWidth, widthClass, type LabelItem, type PlacedLabel } from './labels';
import { extent, linear, pc, yScale } from './scale';

/**
 * A year strip (the redesign spec, section 3.6): one lollipop per edition on a time-scaled axis, so a year with no
 * edition in the data leaves its gap open (no stem), never closed up and never washed (a band would read as a
 * highlight). The editions are the scrubber's only points: dragged, the needle steps from edition to edition across a
 * gap, which stays in view but is never read out. Every stem is quiet: the scrubber's needle is the one signal mark, on
 * the edition the readout names.
 * The years it labels (by default the highest and lowest) keep one label format, lifted on a leader where neighbours
 * crowd them; the label under the needle hides, since the readout says it. The average is a dashed reference, named in
 * the key or (`averageOnLine`) on the line itself. With `gaps`, a year between editions gets a faint tick at its foot.
 * With `grid` the value scale is drawn: labelled gridlines whose labels sit in a gutter at the left, clear of the stems
 * (December 18, 2026: the course pages' strip had years on x and no y scale; the site-ten critique).
 */
export type YearPoint = { year: number; value: number; display: string; side?: string[] };

/** The wide plot a label with no room at the narrowest phone is placed on instead, shown from this width up. */
const WIDE = 600;

/** Whether a placed label's text box crosses a horizontal line at `lineY` (a plot fraction). */
function crosses(l: PlacedLabel, lineY: number, height: number): boolean {
  const size = l.size ?? 14;
  const base = l.y * height + l.dy;
  return base - size * 0.78 - 2 <= lineY * height && lineY * height <= base + size * 0.22 + 2 && textWidth(l.text, size) > 0;
}

/**
 * Year ticks at one regular step (every year up to a 4-year span, then 2, 4 and 5 years), on round years; the first and
 * last years join only when no round year falls inside the span, so the intervals never go irregular.
 */
export function yearTicks(first: number, last: number): number[] {
  const span = last - first;
  const step = span <= 4 ? 1 : span <= 8 ? 2 : span <= 16 ? 4 : 5;
  const out: number[] = [];
  for (let yr = Math.ceil(first / step) * step; yr <= last; yr += step) out.push(yr);
  return out.length >= 2 ? out : [...new Set([first, ...out, last])].sort((a, b) => a - b);
}

/**
 * The years either side of the first and last editions on a time-scaled axis: 0.6 of a year, or, where the first or
 * last year is a tick, enough for its label to sit centred under it at the narrowest phone.
 */
export function yearPad(first: number, last: number): number {
  const ticks = yearTicks(first, last);
  if (!ticks.includes(first) && !ticks.includes(last)) return 0.6;
  const half = textWidth('2000', 12, 500) / 2 + 2;
  return Math.max(0.6, (half * (last - first)) / (REF_WIDTH - 2 * half));
}

/** A year with results that has no value on the strip (a course page's edition that is not counted): a hollow mark at the foot, a scrub point whose readout names it. */
export type HollowYear = { year: number; display: string };
/** A labelled gridline of the value scale ("20%"). */
export type GridTick = { value: number; label: string };
type LayoutProps = { editions: YearPoint[]; selected?: number; valueDomain?: [number, number]; average?: number; height: number; extremeLabel?: (p: YearPoint) => string; labelled?: number[]; gaps?: string; hollow?: HollowYear[]; grid?: GridTick[] };

/** The px a value scale's labels take at the plot's left, so no stem stands in them. */
const GRID_GUTTER = 38;

/** The strip's scales, scrub points and placed labels (shared by the chart and stripLabels). */
function layout({ editions, selected, valueDomain, average, height, extremeLabel, labelled, gaps, hollow = [], grid }: LayoutProps) {
  const sorted = [...editions].sort((a, b) => a.year - b.year);
  const open = hollow.filter((h) => !sorted.some((e) => e.year === h.year));
  const first = Math.min(sorted[0].year, ...open.map((h) => h.year)), last = Math.max(sorted[sorted.length - 1].year, ...open.map((h) => h.year));
  const pad = yearPad(first, last);
  // With a value scale, the years start a gutter in from the left (at the narrowest phone), where its labels sit.
  const g = GRID_GUTTER / REF_WIDTH;
  const padLeft = grid?.length ? Math.max(pad, (g * (last - first + pad)) / (1 - g)) : pad;
  const x = linear([first - padLeft, last + pad]);
  const [lo, hi] = valueDomain ?? [0, extent(sorted.map((e) => e.value))[1]];
  const y = yScale(lo, hi, { top: 0.22 });
  const maxI = sorted.reduce((b, e, i) => (e.value > sorted[b].value ? i : b), 0);
  const minI = sorted.reduce((b, e, i) => (e.value < sorted[b].value ? i : b), 0);
  const sel = Math.max(0, sorted.findIndex((e) => e.year === selected));
  // The editions are the only scrub points: the needle snaps edition to edition, across a year with no edition (round
  // 6: a stop on a gap year read out three empty values in the middle of the page's signature interaction). `gaps`
  // marks those years with a faint tick at the foot, and nothing more.
  // A hollow year (since November 19, 2026) is a scrub point too: its readout names it, and it has no value.
  const years = [...sorted.map((e) => e.year), ...open.map((h) => h.year)].sort((a, b) => a - b);
  const missing = gaps ? Array.from({ length: last - first + 1 }, (_, k) => first + k).filter((yr) => !years.includes(yr)) : [];
  const scrubOf = (year: number) => years.indexOf(year);
  const textOf = extremeLabel ?? ((p: YearPoint) => `${p.year}`);
  const named = new Set(labelled ?? [sorted[maxI].year, sorted[minI].year]);
  // A labelled year may sit low among taller neighbours: its label then rises above the tallest dot within its width (at
  // the narrowest phone) on a leader down to its own dot, so it is never lost between the stems. The average's line,
  // when it would run through the label, is cleared the same way (the leader crosses it instead).
  const lifted = (i: number) => {
    const half = (textWidth(textOf(sorted[i]), 13) / 2 + 8) / REF_WIDTH;
    const top = Math.min(y(sorted[i].value), ...sorted.filter((e, j) => j !== i && Math.abs(x(e.year) - x(sorted[i].year)) < half).map((e) => y(e.value) - 6 / height));
    const avg = average !== undefined ? y(average) : null;
    const raised = avg !== null && avg < top + 4 / height && avg > top - 26 / height ? Math.min(top, avg - 4 / height) : top;
    // Never so high that the text's full line box (a font's ascent, not just its figures) leaves the plot.
    return Math.max(raised, (9 + 13) / height);
  };
  const itemOf = (i: number): LabelItem => ({ id: `e${i}`, text: textOf(sorted[i]), x: x(sorted[i].year), y: lifted(i), priority: i === sel ? 2 : 3, size: 13, gap: 9, prefer: 'above', only: 'above', at: scrubOf(sorted[i].year), under: i === sel });
  const items = sorted.map((e, i) => (named.has(e.year) ? i : -1)).filter((i) => i >= 0).map(itemOf);
  // Labels keep clear of the dots and the stems, and every label but the one it sits on keeps clear of the needle where
  // the strip opens (that one hides there). Of the average's dashed line too; a label with nowhere else to go may sit on
  // that line, which then breaks under it (a knockout halo), so the line never runs through the text.
  const avoid = sorted.map((e) => ({ x: x(e.year), y: y(e.value), r: 5 }));
  const stems = sorted.map((e) => ({ x0: x(e.year), x1: x(e.year), y0: y(e.value), y1: 1, pad: 2 }));
  const needle = { x0: x(sorted[sel].year), x1: x(sorted[sel].year), y0: 0, y1: 1, pad: 4 };
  const averageBox = average !== undefined ? { x0: 0, x1: 1, y0: y(average), y1: y(average), pad: 2 } : null;
  const place = (list: LabelItem[], boxes: { x0: number; x1: number; y0: number; y1: number; pad?: number }[], width?: number) => {
    const clear = averageBox ? placeLabels(list, { height, width, avoid, boxes: [...boxes, averageBox] }) : null;
    return clear && clear.every((l) => l.minWidth !== null) ? clear
      : placeLabels(list, { height, width, avoid, boxes }).map((l) => (averageBox && l.minWidth !== null && crosses(l, y(average!), height) ? { ...l, knockout: true } : l));
  };
  const own = place(items.filter((it) => it.under), stems);
  const taken = [...stems, needle, ...own.filter((l) => l.minWidth !== null).map((l) => placedBox(l, height))];
  const narrow = place(items.filter((it) => !it.under), taken);
  // A label with no room at the narrowest phone tries again on a wide plot and shows from that width up (gaps only grow
  // with the width, so a spot clear there is clear wider).
  const dropped = items.filter((it) => narrow.some((l) => l.id === it.id && l.minWidth === null));
  const wide = dropped.length ? place(dropped, [...taken, ...narrow.filter((l) => l.minWidth !== null).map((l) => placedBox(l, height))], WIDE).map((l) => (l.minWidth === null ? l : { ...l, minWidth: WIDE })) : [];
  const placed = [...own, ...narrow.map((l) => wide.find((w) => w.id === l.id) ?? l)];
  return { sorted, first, last, x, y, maxI, minI, sel, scrubOf, placed, years, missing, open };
}

/**
 * Where each labelled year's label lands for a given opening edition: its year and the narrowest plot width it shows
 * from (0 everywhere, null nowhere; the label of the opening edition hides under the needle, the readout says it). For
 * a page choosing which edition its strip opens on, so the years a sentence names are on the strip.
 */
export function stripLabels(props: LayoutProps): { year: number; minWidth: number | null; under: boolean }[] {
  const { sorted, placed } = layout(props);
  return placed.map((l) => ({ year: sorted[Number(l.id.slice(1))].year, minWidth: l.minWidth, under: !!l.under }));
}

export default function YearStrip({ editions, selected, sideLabels = [], valueDomain, average, averageLabel = 'Average', averageOnLine = false, gaps, hollow, label, values, height = 160, heightMd = 200, extremeLabel, labelled, signal = false, grid, axisTitle, hollowKey, direct = false }: {
  editions: YearPoint[]; selected?: number; sideLabels?: string[]; valueDomain?: [number, number]; average?: number; averageLabel?: string;
  /** Name the average on its own line (its right end, else its left, clear of every stem that crosses it), not in a key. */
  averageOnLine?: boolean;
  /**
   * Mark each year with no edition with a faint tick at its foot ("not in the data", the gap's meaning), so a year
   * missing from the data never reads as nothing at all. The needle steps across it: only editions are scrub points.
   */
  gaps?: string;
  /** Years with results and no value (an edition that is not counted): a hollow mark at the foot, named in the readout by `display`. */
  hollow?: HollowYear[];
  /** No key at all: the average is named on its line at the narrowest width that has room for it, and the first dash of a
   *  year not counted carries `hollowKey` over it where a stretch without stems has room (its readout names it in any case). */
  direct?: boolean;
  /** Name those years in the key ("Not counted"): they are then drawn as a quiet dash at the foot, not a hollow dot, so
   *  an open ring stays the reader's own mark (the site-ten spec, section 0.2; December 19, 2026). */
  hollowKey?: string;
  label: string; values?: ReactNode; height?: number; heightMd?: number;
  /** The selected edition is the reading a sentence accents: its stem and dot in signal (ink once the needle leaves it,
   * when a signal dot rides the needle's edition instead), so the orange word lands on an orange mark. */
  signal?: boolean;
  /** The label on the labelled editions ("2022 · 45%"). */
  extremeLabel?: (p: YearPoint) => string;
  /** The years to label; default the highest and lowest editions. */
  labelled?: number[];
  /** The value scale: labelled gridlines (3 to 5 with the baseline), their labels in a gutter at the plot's left. */
  grid?: GridTick[];
  /** The value axis's title in words, above the plot. */
  axisTitle?: ReactNode;
}) {
  const { sorted, first, last, x, y, maxI, minI, sel, scrubOf, placed, years, missing, open } = layout({ editions, selected, valueDomain, average, height, extremeLabel, labelled, gaps, hollow, grid });
  const hollowOf = new Map(open.map((h) => [h.year, h.display]));
  const byYear = new Map(sorted.map((e) => [e.year, e]));
  // The average's own label, on its line at the narrowest phone plot: at the right end, else the left, never across a
  // stem that rises through it (an edition above the average), the needle where the strip opens or another label.
  const spotAt = (plotW: number) => {
    if (!averageOnLine || average === undefined) return null;
    // Measured on the narrowest plot (a 195 px screen): clear of the needle and the stems there, it is clear wider too.
    const ay = y(average), w = (textWidth(averageLabel, 13, 500) + 6) / plotW;
    const boxes = placed.filter((l) => l.minWidth !== null).map((l) => placedBox(l, height));
    const needleX = x(sorted[sel].year);
    const clear = (x0: number) => {
      const x1 = x0 + w, y0 = ay - 18 / height, y1 = ay - 2 / height;
      if (x0 < 0 || x1 > 1 || y0 < 0) return false;
      if (needleX > x0 - 6 / REF_WIDTH && needleX < x1 + 6 / REF_WIDTH) return false;
      if (sorted.some((e) => x(e.year) > x0 - 5 / REF_WIDTH && x(e.year) < x1 + 5 / REF_WIDTH && y(e.value) - 5 / height < y1)) return false;
      return !boxes.some((b) => b.x0 < x1 && x0 < b.x1 && b.y0 < y1 && y0 < b.y1);
    };
    // With a value scale the left end is the gridlines' labels' (the line starts past them too).
    const left = direct && grid?.length ? GRID_GUTTER / plotW : 0;
    for (const x0 of [1 - w, left, ...Array.from({ length: 24 }, (_, k) => 1 - w - ((k + 1) * (1 - w - left)) / 25)]) if (x0 >= left && clear(x0)) return { x0, right: x0 === 1 - w, cls: '', knockout: false };
    return null;
  };
  const avgSpot = (() => {
    const narrow = spotAt(160);
    if (narrow || !direct || average === undefined || !averageOnLine) return narrow;
    // The narrowest plot it fits, and hidden below that; where stems stand in the way at every width, the right end of
    // the line on a halo of the page, from a phone's plot up.
    for (const w of [240, 288, 320]) { const s = spotAt(w); if (s) return { ...s, cls: fitClass(w) }; }
    return { x0: 1, right: true, cls: fitClass(288), knockout: true };
  })();
  // The first dash whose neighbours leave room over it carries the words for all of them.
  const hollowSpot = (() => {
    if (!direct || !hollowKey || !open.length) return null;
    const px = textWidth(hollowKey, 12, 500) + 6;
    for (const W of [200, 288, 320, 480, 600]) for (const h of open) for (const anchor of ['middle', 'start', 'end'] as const) {
      const at = x(h.year), w = px / W, x0 = anchor === 'middle' ? at - w / 2 : anchor === 'start' ? at - 5 / W : at - w + 5 / W, x1 = x0 + w;
      if (x0 < 0 || x1 > 1) continue;
      if (sorted.some((e) => x(e.year) > x0 - 4 / W && x(e.year) < x1 + 4 / W)) continue;
      return { x: at, anchor, cls: W === 200 ? '' : fitClass(W) };
    }
    return null;
  })();
  const plot = (
    <Plot>
      {grid?.length ? <Gridlines max={grid.length} lines={grid.map((t) => ({ y: y(t.value), label: t.label }))} /> : null}
      {average !== undefined ? (grid?.length ? <line className="ref-line is-dashed" x1={pc(x(first - 0.5))} x2="100%" y1={pc(y(average))} y2={pc(y(average))} /> : <RefLine y={y(average)} dashed />) : null}
      {missing.map((yr) => <rect key={`gap${yr}`} className="gap-tick" x={pc(x(yr))} width={1} transform="translate(-0.5 0)" y={pc(1 - 5 / height)} height={pc(5 / height)} />)}
      {open.map((h) => (hollowKey
        ? <rect key={`h${h.year}`} className="m-stub" x={pc(x(h.year))} width={9} height={2} rx={1} transform="translate(-4.5 -1)" y={pc(1 - 7 / height)} />
        : <circle key={`h${h.year}`} className="m-hollow" cx={pc(x(h.year))} cy={pc(1 - 6 / height)} r={4} />))}
      {hollowSpot ? <text className={`tick strip-foot-label${hollowSpot.cls ? ` ${hollowSpot.cls}` : ''}`} x={pc(hollowSpot.x)} y={pc(1 - 14 / height)} dx={hollowSpot.anchor === 'start' ? -5 : hollowSpot.anchor === 'end' ? 5 : 0} textAnchor={hollowSpot.anchor}>{hollowKey}</text> : null}
      {sorted.map((e, i) => {
        const top = y(e.value);
        const mark = signal && i === sel ? 'm-signal is-reading' : 'm-context';
        return (
          <g key={e.year}>
            <rect className={mark} x={pc(x(e.year))} width={2} transform="translate(-1 0)" y={pc(top)} height={pc(1 - top)} />
            <circle className={mark} cx={pc(x(e.year))} cy={pc(top)} r={4.5} />
          </g>
        );
      })}
      {placed.filter((l) => l.minWidth !== null && l.dy < 0).map((l) => {
        const i = Number(l.id.slice(1));
        const dotTop = y(sorted[i].value) - 6 / height;
        const from = l.y + (l.dy + 3) / height;
        return dotTop - from > 4 / height
          ? <rect key={`ld-${l.id}`} className={['leader', l.under ? 'is-under' : '', widthClass(l.minWidth)].filter(Boolean).join(' ')} data-scrub-i={l.at} x={pc(l.x)} width={1} transform="translate(-0.5 0)" y={pc(from)} height={pc(dotTop - from)} /> : null;
      })}
      <Annotation labels={placed} />
      {avgSpot ? <text className={['viz-label is-quiet is-sm', avgSpot.knockout ? 'is-knockout' : '', avgSpot.cls].filter(Boolean).join(' ')} x={pc(avgSpot.right ? 1 : avgSpot.x0)} y={pc(y(average!))} dy={-6} textAnchor={avgSpot.right ? 'end' : 'start'}>{averageLabel}</text> : null}
      <Baseline />
    </Plot>
  );
  const axis = <Axis centred ticks={yearTicks(first, last).map((yr) => ({ x: x(yr), label: String(yr) }))} />;
  const points = {
    x: years.map((yr) => x(yr)),
    keys: years.map((yr) => String(yr)),
    values: years.map((yr) => byYear.get(yr)?.display ?? hollowOf.get(yr) ?? '—'),
    side: sideLabels.map((l, k) => ({ label: l, values: years.map((yr) => (hollowOf.has(yr) ? '—' : byYear.get(yr)?.side?.[k] ?? '—')) })),
    ...(signal ? { dot: years.map((yr) => { const e = byYear.get(yr); return e ? y(e.value) : NaN; }) } : {}),
  };
  return (
    <ChartFrame className="year-strip" label={label} height={height} heightMd={heightMd}
      scrub={<Scrubber points={points} initial={scrubOf(sorted[sel].year)} detents={[...new Set([maxI, minI, sel])].map((i) => scrubOf(sorted[i].year))} label={label} stepName="edition" title={axisTitle ? <AxisTitle>{axisTitle}</AxisTitle> : undefined} axis={axis}>{plot}</Scrubber>}
      keys={direct ? [] : [...(average !== undefined && !avgSpot ? [{ label: averageLabel, mark: 'dash' as const }] : []), ...(hollowKey && open.length ? [{ label: hollowKey, mark: 'stub' as const }] : [])]}
      values={values}
    />
  );
}
