/**
 * The marks a reader can pick in the sentence of chart 1 (the site-ten spec, section 0.5, and its drawing s4; added
 * December 22, 2026): the same 30 one-minute bars, 20 before the mark and 10 after, around 3:00, 3:30, 4:00, 4:30 and
 * 5:00. The counts are `histogram` of public/data/insights/finish-times.json, every eligible finish by its whole finish
 * minute, which holds the chart file's own bins (scripts/verify-charts.cjs checks that, and recounts every window from
 * the marathon cohort).
 *
 * Each mark has its own guard (AGENTS rule 13). 3:00 is the chart's: its file, its words, its card. Another mark states
 * its ratio only when the minute after holds 100 finishes or more, the minute before holds over 1.1 times as many, and
 * no other minute of its 30 falls as sharply to the next; else it takes the neutral sentence and a drawing with no mark
 * of a reading, as any chart in the fallback state does.
 */
import { neutralSpec } from './neutral';
import type { ChartPageState } from './page';
import type { HistogramSpec } from './spec';
import type { ChartFile } from './types';

export const MARK_CHART = 'minute-before-the-hour';
export const MARKS = [180, 210, 240, 270, 300] as const;
export type MinuteCount = { minute: number; all: number };
export const markLabel = (minute: number) => `${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, '0')}`;

export type MarkState = {
  mark: string;
  guard: boolean;
  /** The sentence with its one *…* accent, or the neutral one. */
  headline: string;
  plot: HistogramSpec;
  drawing: HistogramSpec;
};

/** The window around a mark: its 30 bars, the ratio of the pair, and whether the pair is the window's sharpest fall. */
export function markWindow(histogram: MinuteCount[], mark: number) {
  const at = new Map(histogram.map((h) => [h.minute, h.all]));
  const counts = Array.from({ length: 30 }, (_, i) => at.get(mark - 20 + i) ?? 0);
  const falls = counts.slice(0, -1).map((v, i) => (counts[i + 1] > 0 ? v / counts[i + 1] : 0));
  const before = counts[19], after = counts[20], ratio = falls[19];
  return { counts, before, after, ratio, guard: after >= 100 && ratio > 1.1 && falls.every((r, i) => i === 19 || r < ratio) };
}

/** Every mark's state for the page: 3:00 as the chart's own, the others built from the minute counts. */
export function markStates(file: ChartFile, own: ChartPageState, histogram: MinuteCount[], notes: (plot: ChartFile['plot'], values: ChartFile['values']) => HistogramSpec['notes']): MarkState[] {
  return MARKS.map((mark) => {
    const label = markLabel(mark);
    if (mark === 180) return { mark: label, guard: own.words.guard, headline: own.words.headline, plot: own.plot as HistogramSpec, drawing: own.drawing as HistogramSpec };
    const { counts, ratio, guard } = markWindow(histogram, mark);
    const start = (mark - 20) * 60, top = Math.max(...counts), step = top > 24000 ? 10000 : 5000;
    const plot: HistogramSpec = {
      ...(file.plot as HistogramSpec), notes: undefined,
      bins: counts.map((v, i) => ({ x0: start + i * 60, x1: start + (i + 1) * 60, v, tone: i === 19 ? 'signal' as const : i === 20 ? 'ink' as const : 'quiet' as const })),
      x: { min: start, max: start + 1800, fmt: 'hm', ticks: [0, 600, 1200, 1800].map((s) => start + s) },
      y: { ...(file.plot as HistogramSpec).y, max: Math.ceil(top / step) * step, ticks: Array.from({ length: Math.ceil(top / step) + 1 }, (_, i) => i * step) },
    };
    if (!guard) {
      const plain = neutralSpec(plot) as HistogramSpec;
      return { mark: label, guard, headline: `Finishes minute by minute around ${label}.`, plot: plain, drawing: plain };
    }
    return { mark: label, guard, headline: `The minute before ${label} holds *${ratio.toFixed(2)}×* the finishes of the minute after it.`, plot, drawing: { ...plot, notes: notes(plot, file.values) } };
  });
}
