/**
 * The readout of a Top 100 chart's page (the site-ten spec, sections 0.5 and 4): the marks a reader can step through
 * and what the readout says at each. Derived from the chart's spec alone, mark for mark with its table twin
 * (lib/charts/table.ts: mark i is row i; a line chart's marks are its main series' points, each a row of the table; a
 * big figure's marks are its comparison bars, the rows after the figure's own), so
 * the readout, the drawing and the table never disagree; no number is typed here. scripts/verify-charts.cjs recounts every line of it from the chart's file.
 *
 * A mark's readout is a label (what is selected), a figure with its unit, and one comparison line whose leading number
 * the page sets in the signal ink:
 * - a histogram of counts: how many times the next bar's count this bar holds ("1.73× the 10,679 of the next minute"),
 *   the two displayed counts divided;
 * - a dumbbell, a range or a line chart with a second series: the row's other value, as the chart draws it;
 * - any other chart with exactly one signal mark: that mark's figure and name, while the reader is on another mark;
 *   and on the signal mark itself, where the chart draws exactly one mark in ink (the comparator its sentence names),
 *   that ink mark's figure and name ("7.3% · 90th"), so the readout it opens on is never a bare figure.
 * While the takeaway's guard does not hold the spec carries no signal mark (lib/charts/neutral.ts), and `plain` leaves
 * the comparison line out as well: a fallback states no reading in any slot (AGENTS rule 13).
 *
 * A big figure with comparison bars of its own measure, one of them the figure, steps through the bars; the page then
 * leaves the figure to the readout (components/charts/grid.tsx).
 *
 * Forms whose marks have no reading order on the page (a waffle, a heatmap, a beeswarm, a scatter, a big figure whose
 * bars are another measure, a stack or a pyramid) return null: their page shows the frame without a readout, and their table holds every number.
 */
import { fmt } from './fmt';
import { typeset } from './typo';
import type { Axis, BigSpec, ChartSpec, Fmt, LinesSpec, Series, Tone } from './spec';
import type { UnitSystem } from '@/lib/units';

export type WalkMark = {
  label: string;
  figure: string;
  unit?: string;
  /** The comparison line: `lead` is its leading number. */
  cmp?: { lead: string; rest: string };
};

export type Walk = {
  /** What one step is, in the singular, for the steppers' names ("Previous minute"). */
  step: string;
  /** The mark the readout opens on: the one the takeaway is about, where the spec marks one. */
  start: number;
  marks: WalkMark[];
  /** The value axis's title in words, set above the plot in place of the title in the drawing's gutter. */
  axis?: string;
  /** Marks stacked down the page (rows): a tap picks one, a drag scrolls the page. */
  rows?: boolean;
};

const at = (a: Axis, v: number, units: UnitSystem) => (a.cats ? a.cats[Math.round(v)] ?? String(v) : fmt(v, a.fmt, units));
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const TIME: Fmt[] = ['hm', 'hms'];

/** The value axis's title as a phrase: a share named by what it is a share of ("of pairs") says so. */
const axisWords = (a: Axis) => (a.title ? cap(/^of\b/.test(a.title) && (a.fmt === 'share' || a.fmt === 'share1') ? `share ${a.title}` : a.title) : undefined);

/** The series a line chart's readout follows: the signal line that is a line (three points or more), else the longest. */
export function mainSeries(spec: LinesSpec): Series {
  const lines = spec.series.filter((s) => s.points.length >= 3);
  return lines.find((s) => s.tone === 'signal') ?? [...(lines.length ? lines : spec.series)].sort((a, b) => b.points.length - a.points.length)[0];
}

/** The x values a line chart's readout steps through: the main series' own points, in order. */
export const lineStops = (spec: LinesSpec): number[] => mainSeries(spec).points.map((p) => p[0]);

/** The one signal mark of a list, or −1 when none or several carry the signal. */
const oneOf = (tones: (Tone | undefined)[], tone: Tone) => {
  const lit = tones.map((t, i) => (t === tone ? i : -1)).filter((i) => i >= 0);
  return lit.length === 1 ? lit[0] : -1;
};
const oneSignal = (tones: (Tone | undefined)[]) => oneOf(tones, 'signal');

/** The comparison line of a single-valued mark: the signal mark's figure and name, from any other mark. */
const against = (marks: WalkMark[], tones: (Tone | undefined)[]): WalkMark[] => {
  const lit = oneSignal(tones), ink = oneOf(tones, 'ink');
  if (lit < 0) return marks;
  const other = (k: number) => ({ lead: marks[k].figure, rest: ` · ${marks[k].label}` });
  return marks.map((m, i) => (i !== lit ? { ...m, cmp: other(lit) } : ink >= 0 ? { ...m, cmp: other(ink) } : m));
};

/** Whether a big figure's comparison bars can be stepped through: two or more, in the figure's own measure, one of them the figure. */
export const bigSteps = (spec: BigSpec) => !!spec.compare && spec.compare.length >= 2 && (spec.compareFmt ?? spec.fmt) === spec.fmt && spec.compare.some((c) => c.value === spec.value);

export function walkOf(raw: ChartSpec, units: UnitSystem = 'mi', plain = false): Walk | null {
  const spec = typeset(raw);
  const f = (v: number, k: Fmt) => fmt(v, k, units);
  const done = (w: Walk): Walk => (plain ? { ...w, marks: w.marks.map(({ label, figure, unit }) => ({ label, figure, unit })) } : w);
  switch (spec.form) {
    case 'histogram': {
      const bins = spec.bins;
      const width = bins[0].x1 - bins[0].x0;
      const minute = TIME.includes(spec.x.fmt) && width === 60;
      const counts = spec.y.fmt === 'count';
      const noun = minute ? 'minute' : 'bar';
      const range = (b: { x0: number; x1: number }) => `${at(spec.x, b.x0, units)} to ${at(spec.x, b.x1, units)}`;
      const label = (b: { x0: number; x1: number }) => (minute && spec.y.title === 'finishes' ? `Finished in ${at(spec.x, b.x0, units)}`
        : spec.x.fmt === 'int' && width === 1 ? `${spec.x.title ?? 'At'} ${at(spec.x, b.x0, units)}` : range(b));
      const marks: WalkMark[] = bins.map((b, i) => {
        const next = bins[i + 1];
        return {
          label: label(b), figure: f(b.v, spec.y.fmt), unit: spec.y.title,
          ...(counts && next && next.v > 0 ? { cmp: { lead: `${(b.v / next.v).toFixed(2)}×`, rest: ` the ${f(next.v, 'count')} of the next ${noun}` } } : {}),
        };
      });
      const first = bins.findIndex((b) => b.tone === 'signal');
      return done({
        step: noun, start: Math.max(0, first), marks: counts ? marks : against(marks, bins.map((b) => b.tone)),
        axis: minute && spec.y.title === 'finishes' ? 'Finishes in each minute' : axisWords(spec.y),
      });
    }
    case 'columns': {
      const marks: WalkMark[] = spec.cols.map((c) => ({ label: c.label, figure: f(c.value, spec.fmt) }));
      const first = spec.cols.findIndex((c) => c.tone === 'signal');
      return done({ step: 'column', start: Math.max(0, first), marks: against(marks, spec.cols.map((c) => c.tone)), axis: axisWords(spec.y) });
    }
    case 'bars': {
      const marks: WalkMark[] = spec.rows.map((r) => ({ label: r.label, figure: f(r.value, spec.fmt), unit: spec.x.title }));
      const first = spec.rows.findIndex((r) => r.tone === 'signal');
      return done({ step: 'bar', start: Math.max(0, first), marks: against(marks, spec.rows.map((r) => r.tone)), rows: true });
    }
    case 'big': {
      if (!bigSteps(spec)) return null;
      const cmp = spec.compare!;
      const marks: WalkMark[] = cmp.map((c) => ({ label: c.label, figure: f(c.value, spec.fmt) }));
      return done({ step: 'bar', start: cmp.findIndex((c) => c.value === spec.value), marks: against(marks, cmp.map((c) => c.tone)), rows: true });
    }
    case 'dumbbell': {
      const marks: WalkMark[] = spec.rows.map((r) => ({ label: r.label, figure: f(r.b, spec.fmt), unit: spec.b, cmp: { lead: f(r.a, spec.fmt), rest: ` ${spec.a}` } }));
      return done({ step: 'row', start: Math.max(0, spec.rows.findIndex((r) => r.tone === 'signal')), marks, rows: true });
    }
    case 'range': {
      const ends = spec.legend.lo && spec.legend.hi ? `, ${spec.legend.lo} to ${spec.legend.hi}` : '';
      const marks: WalkMark[] = spec.rows.map((r) => ({
        label: r.label, figure: f(r.mid, spec.fmt), unit: spec.legend.mid || undefined, cmp: { lead: f(r.lo, spec.fmt), rest: ` to ${f(r.hi, spec.fmt)}${ends}` },
      }));
      return done({ step: 'row', start: Math.max(0, spec.rows.findIndex((r) => r.tone === 'signal')), marks, rows: true });
    }
    case 'lines': {
      const main = mainSeries(spec);
      // The second series the line names: the first other line with a value at the same x, an ink one before a quiet one.
      const others = spec.series.filter((s) => s !== main && s.points.length >= 3).sort((a, b) => Number(b.tone === 'ink') - Number(a.tone === 'ink'));
      const marks: WalkMark[] = main.points.map(([x, y]) => {
        const other = others.map((s) => ({ s, p: s.points.find((q) => q[0] === x) })).find((o) => o.p);
        return {
          label: `${spec.x.title && !spec.x.cats ? `${spec.x.title} ` : ''}${at(spec.x, x, units)}`, figure: f(y, spec.y.fmt), unit: main.label,
          ...(other?.p ? { cmp: { lead: f(other.p[1], spec.y.fmt), rest: ` ${other.s.label}` } } : {}),
        };
      });
      // It opens where the takeaway points: the x of a signal point laid over the line or of the signal note, else the
      // line's end (its label).
      const accent = spec.series.find((se) => se !== main && se.tone === 'signal')?.points[0]?.[0] ?? spec.notes?.find((nt) => nt.tone === 'signal' && nt.x !== undefined)?.x;
      const startAt = accent === undefined ? -1 : main.points.findIndex((p) => p[0] === accent);
      return done({ step: 'point', start: startAt >= 0 ? startAt : marks.length - 1, marks });
    }
    default:
      return null;
  }
}

/** A mark's readout as one sentence: the slider's value text. */
export const walkText = (m: WalkMark) => `${m.label}: ${m.figure}${m.unit ? ` ${m.unit}` : ''}${m.cmp ? `. ${m.cmp.lead}${m.cmp.rest}` : ''}`;
