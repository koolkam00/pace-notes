/**
 * What a chart's page shows, decided in one place so the page and scripts/verify-charts.cjs cannot disagree: the words
 * (lib/charts/registry.ts), the spec the chart and its table are drawn from, and the share card the page links.
 * While the takeaway's guard holds these are the chart's own. While it does not, every slot falls back (AGENTS rule
 * 13): the words are the neutral title and the fallback sentence, the spec carries no mark of the reading
 * (lib/charts/neutral.ts) and there is no card to link, since scripts/build-chart-cards.cjs withdraws it.
 */
import { neutralSpec } from './neutral';
import { CHART_TEXT, chartWords, type ChartWords } from './registry';
import type { ChartSpec } from './spec';
import type { CatalogItem, ChartFile } from './types';

export type ChartPageState = {
  words: ChartWords;
  /** The spec of the drawing and of its table twin. */
  plot: ChartSpec;
  /**
   * The spec of the drawing on the page: `plot`, with the chart's page labels in place of its notes where its words
   * give them (ChartText.pageNotes). Bins, rows and series are `plot`'s, so the readout's marks and rings are the same.
   */
  drawing: ChartSpec;
  /** The address of the share card ("Save image"), or null when the card is withdrawn. */
  card: string | null;
};

/**
 * The canvases a chart's page lays its drawing out on (units wide), one for each width its plot takes; CSS shows one
 * (app/styles/components/chart-frame.css). The kit's type is 14 and 15 units, so a tick reads at 12 to 15 px on each:
 *   phone   384   under 480 px of plot
 *   mid     560   480 to 679 px of plot: a small tablet, or a window under 1180 px with the words beside the plot
 *   wide    800   from 680 px of plot: a tablet, where it fills the page, and a desktop, beside the words
 * December 22, 2026 (round 3): until then a tablet scaled the phone's drawing up to 560 px in a column of its own, so
 * its type stood at 20 px and the frame lined up with nothing above it.
 */
export const PAGE_CANVAS = [{ name: 'phone', w: 384 }, { name: 'mid', w: 560 }, { name: 'wide', w: 800 }] as const;

export const chartCardPath = (number: number) => `/charts/cards/${number}.png`;

export function chartPageState(item: CatalogItem, file: ChartFile): ChartPageState {
  const words = chartWords(item, file);
  const own = CHART_TEXT[item.slug]?.neutralPlot;
  const fallen = own ? own(file.plot, file.values) : file.plot;
  const plot = words.guard ? file.plot : neutralSpec(fallen);
  const notes = words.guard ? CHART_TEXT[item.slug]?.pageNotes?.(file.plot, file.values) : undefined;
  return { words, plot, drawing: notes ? { ...plot, notes } : plot, card: words.guard ? chartCardPath(item.number) : null };
}
