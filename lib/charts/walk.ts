/**
 * The readout of a Top 100 chart's page (the site-ten spec, sections 0.5 and 4): the marks a reader can step through
 * and what the readout says at each. Derived from the chart's spec and its page words (lib/charts/page-words.ts), mark
 * for mark with its table twin (lib/charts/table.ts: mark i is row i; a line chart's marks are its main series' points,
 * each a row of the table), so the readout, the drawing and the table never disagree; no number is typed here.
 * scripts/verify-charts.cjs recounts every line of it from the chart's file.
 *
 * A mark's readout is a label (what is selected), a figure with its unit, and one comparison line:
 * - a histogram of counts: the next bar's count ("10,679 in the next minute"). The sentence above says how many times one
 *   is the other, so the line leaves the ratio out (until December 22, 2026, round 3, it read "1.73× the 10,679 of the
 *   next minute", the headline's number a second time in a phrase a reader had to work out);
 * - a dumbbell, a range or a line chart with a second series: the row's other value, as the chart draws it (a range
 *   with a middle half names that, else its two ends);
 * - any other chart with exactly one signal mark: that mark's figure and name, while the reader is on another mark;
 *   and on the signal mark itself, where the chart draws exactly one mark in ink (the comparator its sentence names),
 *   that ink mark's figure and name ("7.3% at the 90th percentile").
 * The line's number takes the signal ink only where it is the headline's own reading (`lit`; December 22, 2026: until
 * then every comparison was orange, so chart 3 lit 18.4% beside the orange 8.7% bar). While the takeaway's guard does
 * not hold the spec carries no signal mark (lib/charts/neutral.ts), and `plain` leaves the comparison line out as well:
 * a fallback states no reading in any slot (AGENTS rule 13).
 *
 * No readout where it would only repeat what is printed (December 22, 2026): bars and columns, six or fewer, each with
 * its name and value drawn on it, and a big figure's bars. Forms whose marks have no reading order on the page (a
 * waffle, a heatmap, a beeswarm, a scatter, a stack or a pyramid) have none either; their table holds every number.
 */
import { fmt } from './fmt';
import { typeset } from './typo';
import { markName, otherWords, type PageWords } from './page-words';
import { binEdges, cell, figureRow, lineXs, stopNames } from './table';
import type { Axis, BigSpec, ChartSpec, Fmt, LinesSpec, Series, Tone } from './spec';
import type { UnitSystem } from '@/lib/units';

export type WalkMark = {
  label: string;
  figure: string;
  unit?: string;
  /** The comparison line: `lead` is its leading number (a range's two ends), `before` the words that open it, `lit` whether the number is the headline's reading. */
  cmp?: { before?: string; lead: string; rest: string; lit?: boolean };
};

export type Walk = {
  /** What one step is, in the singular, for the steppers' names ("Previous minute"). */
  step: string;
  /** The mark the readout opens on: the one the takeaway is about, where the spec marks one. */
  start: number;
  marks: WalkMark[];
  /** Marks stacked down the page (rows): a tap picks one, a drag scrolls the page. */
  rows?: boolean;
};

const at = (a: Axis, v: number, units: UnitSystem) => (a.cats ? a.cats[Math.round(v)] ?? String(v) : fmt(v, a.fmt, units));
const TIME: Fmt[] = ['hm', 'hms'];

/** Columns up to this many, each drawn with its name and value, take no readout. */
export const PRINTED_MAX = 6;
/**
 * The same for bars in rows, which have room for a name and a value on every line: up to twelve (December 23, 2026; six
 * until then, and chart 64 printed one figure in its sentence, its readout and its bar).
 */
export const BARS_PRINTED_MAX = 12;

/**
 * The series a line chart's readout follows: the signal line that is a line of its own (three points or more), else the
 * longest. A signal line laid over part of another one (the lit ages of chart 12) is an accent: the readout follows the
 * line under it, whole (December 22, 2026: it stepped through the five lit points alone and compared them with themselves).
 */
export function mainSeries(spec: LinesSpec): Series {
  const lines = spec.series.filter((s) => s.points.length >= 3);
  const lit = lines.find((s) => s.tone === 'signal');
  const under = lit && lines.find((s) => s !== lit && s.points.length > lit.points.length && lit.points.every(([x, y]) => s.points.some((p) => p[0] === x && p[1] === y)));
  return under ?? lit ?? [...(lines.length ? lines : spec.series)].sort((a, b) => b.points.length - a.points.length)[0];
}

/** The one signal mark of a list, or −1 when none or several carry the signal. */
const oneOf = (tones: (Tone | undefined)[], tone: Tone) => {
  const lit = tones.map((t, i) => (t === tone ? i : -1)).filter((i) => i >= 0);
  return lit.length === 1 ? lit[0] : -1;
};
const oneSignal = (tones: (Tone | undefined)[]) => oneOf(tones, 'signal');

/** The comparison line of a single-valued mark: the signal mark's figure and name, from any other mark. */
const against = (marks: WalkMark[], names: string[], tones: (Tone | undefined)[], words: PageWords, isReading: (t: string) => boolean): WalkMark[] => {
  const lit = oneSignal(tones), ink = oneOf(tones, 'ink');
  if (lit < 0 || !words.read?.other) return marks;
  const other = (k: number) => ({ lead: marks[k].figure, rest: ` ${otherWords(words, names[k])}`, ...(k === lit && isReading(marks[k].figure) ? { lit: true } : {}) });
  return marks.map((m, i) => (i !== lit ? { ...m, cmp: other(lit) } : ink >= 0 ? { ...m, cmp: other(ink) } : m));
};

/** Whether a big figure's bars are in its own measure, one of them the figure: the page then draws the bars alone, not the figure again. */
export const bigInBars = (spec: BigSpec) => !!spec.compare && spec.compare.length >= 2 && !figureRow(spec);

/**
 * `words` are the chart's page words, `reading` the headline's accent (its one *…* phrase), which decides whether a
 * comparison's number is the reading; null for a chart with no readout.
 */
export function walkOf(raw: ChartSpec, units: UnitSystem, words: PageWords, { plain = false, reading = '' }: { plain?: boolean; reading?: string } = {}): Walk | null {
  const spec = typeset(raw);
  const f = (v: number, k: Fmt) => cell(v, k, units);
  const say = words.read;
  // The number standing on its own in the accent: "1.73×" in "1.73×", never "3%" in "33%".
  const isReading = (t: string) => !!reading && reading.replace(/[()]/g, '').split(/\s+/).includes(t);
  const name = (n: string) => markName(words, n);
  const need = () => { if (!say) throw new Error('A chart with a readout needs its phrases (lib/charts/page-words.ts).'); return say; };
  const done = (w: Walk): Walk => (plain ? { ...w, marks: w.marks.map(({ label, figure, unit }) => ({ label, figure, unit })) } : w);
  switch (spec.form) {
    case 'histogram': {
      const bins = spec.bins, r = need();
      const width = bins[0].x1 - bins[0].x0;
      const minute = TIME.includes(spec.x.fmt) && width === 60;
      const counts = spec.y.fmt === 'count';
      const names = binEdges(spec, units).map(([from, to]) => (minute || (spec.x.fmt === 'int' && width === 1) ? from : `${from} to ${to}`));
      const marks: WalkMark[] = bins.map((b, i) => {
        const next = bins[i + 1];
        return {
          label: name(names[i]), figure: f(b.v, spec.y.fmt), unit: r.unit,
          ...(counts && next ? { cmp: { lead: f(next.v, 'count'), rest: ` ${r.other}` } } : {}),
        };
      });
      // It opens on the first bar the sentence lights; with none lit, on the bar the drawing's reference line crosses.
      const lit = bins.findIndex((b) => b.tone === 'signal');
      const ref = spec.refs?.find((rf) => rf.axis === 'x')?.value;
      const crossed = ref === undefined ? -1 : bins.findIndex((b) => ref >= b.x0 && ref < b.x1);
      return done({ step: minute ? 'minute' : 'bar', start: Math.max(0, lit >= 0 ? lit : crossed), marks });
    }
    case 'columns': {
      if (spec.cols.length <= PRINTED_MAX) return null;
      const r = need(), names = spec.cols.map((c) => c.label);
      const marks: WalkMark[] = spec.cols.map((c) => ({ label: name(c.label), figure: f(c.value, spec.fmt), unit: r.unit }));
      const first = spec.cols.findIndex((c) => c.tone === 'signal');
      return done({ step: 'column', start: Math.max(0, first), marks: against(marks, names, spec.cols.map((c) => c.tone), words, isReading) });
    }
    case 'bars': {
      if (spec.rows.length <= BARS_PRINTED_MAX) return null;
      const r = need(), names = spec.rows.map((q) => q.label);
      const marks: WalkMark[] = spec.rows.map((q) => ({ label: name(q.label), figure: f(q.value, spec.fmt), unit: r.unit }));
      const first = spec.rows.findIndex((q) => q.tone === 'signal');
      return done({ step: 'bar', start: Math.max(0, first), marks: against(marks, names, spec.rows.map((q) => q.tone), words, isReading), rows: true });
    }
    case 'dumbbell': {
      const r = need();
      const marks: WalkMark[] = spec.rows.map((q) => ({ label: name(q.label), figure: f(q.b, spec.fmt), unit: r.unit, cmp: { lead: f(q.a, spec.fmt), rest: ` ${r.other}` } }));
      // Of several signal rows it opens on the one with the widest gap, the row the sentence is surest to speak of (chart 86).
      const wide = spec.rows.map((q) => (q.tone === 'signal' ? Math.abs(q.b - q.a) : -1));
      return done({ step: 'row', start: wide.indexOf(Math.max(...wide)), marks, rows: true });
    }
    case 'range': {
      const r = need();
      const marks: WalkMark[] = spec.rows.map((q) => {
        const half = q.q1 !== undefined && q.q3 !== undefined;
        return {
          label: name(q.label), figure: f(q.mid, spec.fmt), unit: r.unit,
          cmp: { before: r.before, lead: `${f(half ? q.q1! : q.lo, spec.fmt)} to ${f(half ? q.q3! : q.hi, spec.fmt)}`, rest: r.other ? ` ${r.other}` : '' },
        };
      });
      return done({ step: 'row', start: Math.max(0, spec.rows.findIndex((q) => q.tone === 'signal')), marks, rows: true });
    }
    case 'lines': {
      const r = need(), main = mainSeries(spec);
      const xs = lineXs(spec), names = stopNames(spec, xs, units, words);
      // The second series the line names: the first other line of its own with a value at the same x, an ink one before a quiet one.
      const own = (s: Series) => !s.points.every(([x, y]) => main.points.some((p) => p[0] === x && p[1] === y));
      const others = r.other ? spec.series.filter((s) => s !== main && s.points.length >= 3 && own(s)).sort((a, b) => Number(b.tone === 'ink') - Number(a.tone === 'ink')) : [];
      const marks: WalkMark[] = main.points.map(([x, y]) => {
        const other = others.map((s) => ({ s, p: s.points.find((q) => q[0] === x) })).find((o) => o.p);
        return {
          label: name(names[xs.indexOf(x)]), figure: f(y, spec.y.say ?? spec.y.fmt), unit: r.unit,
          ...(other?.p ? { cmp: { lead: f(other.p[1], spec.y.say ?? spec.y.fmt), rest: ` ${otherWords(words, other.s.label)}` } } : {}),
        };
      });
      // It opens where the takeaway points: the x its words give, that of the signal note that prints the reading, of
      // another signal note or of a single signal point, else the line's end.
      const lit = (spec.notes ?? []).filter((nt) => nt.tone === 'signal' && nt.x !== undefined);
      const point = spec.series.find((se) => se !== main && se.tone === 'signal' && se.points.length === 1)?.points[0][0];
      const open = r.start ?? (lit.find((nt) => nt.value !== undefined && nt.fmt && isReading(f(nt.value, nt.fmt))) ?? lit[0])?.x ?? point;
      const startAt = open === undefined ? -1 : main.points.findIndex((p) => p[0] === open);
      return done({ step: 'point', start: startAt >= 0 ? startAt : marks.length - 1, marks });
    }
    default:
      return null;
  }
}

/** The headline's accent: its one *…* phrase. */
export const accentOf = (headline: string) => /\*([^*]+)\*/.exec(headline)?.[1] ?? '';

/** A mark's readout as one sentence: the slider's value text. */
export const walkText = (m: WalkMark) => `${m.label}: ${m.figure}${m.unit ? ` ${m.unit}` : ''}${m.cmp ? `. ${m.cmp.before ? `${m.cmp.before} ` : ''}${m.cmp.lead}${m.cmp.rest}` : ''}`;
