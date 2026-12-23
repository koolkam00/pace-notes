/**
 * The words of the Top 100 charts: each chart's title and takeaway from lib/charts/text/<module>.ts, rendered with the
 * chart's own values. Pages, the cards (scripts/build-chart-cards.cjs), the nuggets and scripts/verify-charts.cjs all read
 * them through chartWords, so the sentence on the card is the sentence the verifier checked.
 */
import type { CatalogItem, ChartFile, ChartText } from './types';
import { typo } from './typo';
import { PAGE_WORDS, type PageWords } from './page-words';
import { CHARTS_FINISH_TIMES_1_TEXT } from './text/charts_finish_times_1';
import { CHARTS_FINISH_TIMES_2_TEXT } from './text/charts_finish_times_2';
import { CHARTS_PACING_1_TEXT } from './text/charts_pacing_1';
import { CHARTS_PACING_2_TEXT } from './text/charts_pacing_2';
import { CHARTS_RACING_1_TEXT } from './text/charts_racing_1';
import { CHARTS_RACING_2_TEXT } from './text/charts_racing_2';
import { CHARTS_COURSES_1_TEXT } from './text/charts_courses_1';
import { CHARTS_COURSES_2_TEXT } from './text/charts_courses_2';
import { CHARTS_PEOPLE_1_TEXT } from './text/charts_people_1';
import { CHARTS_PEOPLE_2_TEXT } from './text/charts_people_2';
import { CHARTS_TRENDS_1_TEXT } from './text/charts_trends_1';
import { CHARTS_TRENDS_2_TEXT } from './text/charts_trends_2';
import { CHARTS_MORE_TEXT } from './text/charts_more';
import { PAGE_HEADS } from './text/page-heads';

export const CHART_TEXT: Record<string, ChartText> = {};
for (const group of [CHARTS_FINISH_TIMES_1_TEXT, CHARTS_FINISH_TIMES_2_TEXT, CHARTS_PACING_1_TEXT, CHARTS_PACING_2_TEXT, CHARTS_RACING_1_TEXT, CHARTS_RACING_2_TEXT, CHARTS_COURSES_1_TEXT, CHARTS_COURSES_2_TEXT, CHARTS_PEOPLE_1_TEXT, CHARTS_PEOPLE_2_TEXT, CHARTS_TRENDS_1_TEXT, CHARTS_TRENDS_2_TEXT, CHARTS_MORE_TEXT]) {
  for (const [slug, text] of Object.entries(group)) {
    if (CHART_TEXT[slug]) throw new Error(`Chart words for ${slug} are registered twice.`);
    CHART_TEXT[slug] = text;
  }
}

export type ChartWords = {
  /** The title (the guard holds), or the chart's neutral title: a fallback states no reading in any slot. */
  title: string;
  /** The takeaway with its one *…* accent (the guard holds), or the neutral fallback. */
  headline: string;
  /** The takeaway without the accent marks: the chart's accessible name and the start of its description. */
  plain: string;
  fallback: string;
  /**
   * The page's own headline, one claim with one figure and one *…* accent, and the line under it with the second figure
   * and the conditions (lib/charts/text/page-heads.ts); the takeaway itself where the chart has none of its own, and the
   * fallback sentence alone while the guard does not hold.
   */
  lead: string;
  dek?: string;
  description: string;
  /**
   * Whether the takeaway's guard holds on the chart's values. When it does not, every slot falls back: the title is the
   * neutral one, the takeaway the fallback sentence, the chart is drawn without its reading (lib/charts/neutral.ts) and
   * the share card is withdrawn (scripts/build-chart-cards.cjs draws none and no page links one).
   */
  guard: boolean;
  /** The words the page sets around the plot: its axis title, its table's columns, its readout's phrases. */
  page: PageWords;
};

const plainOf = (text: string) => text.replace(/\*/g, '');

/**
 * A linked chart's takeaway read on its values on high-confidence links alone (ChartFile.high_links), beside the
 * published one: the sentence is the takeaway only while the chart's own guard holds on both sets of values (the same
 * guard, never another), else the neutral fallback; `guard` says whether it holds on high links alone. Null for a chart
 * that follows no linked records, or when too few high links were left to count it.
 */
export function highLinksReading(item: CatalogItem, file: ChartFile): { guard: boolean; plain: string } | null {
  const text = CHART_TEXT[item.slug];
  if (!text) throw new Error(`No words registered for chart ${item.slug}.`);
  if (!file.high_links || file.high_links.values === null) return null;
  const published = text.takeaway(file.values), high = text.takeaway(file.high_links.values);
  return { guard: high.guard, plain: plainOf(typo(published.guard && high.guard ? high.headline : high.fallback)) };
}

export function chartWords(item: CatalogItem, file: ChartFile): ChartWords {
  const text = CHART_TEXT[item.slug];
  if (!text) throw new Error(`No words registered for chart ${item.slug}.`);
  const own = PAGE_WORDS[item.slug];
  if (!own) throw new Error(`No page words for chart ${item.slug} (lib/charts/page-words.ts).`);
  const t = text.takeaway(file.values);
  const page = t.guard ? own : { ...own, ...own.plain };
  const fallback = typo(t.fallback);
  const headline = t.guard ? typo(t.headline) : fallback;
  const plain = plainOf(headline);
  // Without its guard a chart takes its neutral title; one that has none yet is named by its fallback sentence (the
  // verifier refuses that state, so it never ships).
  const title = typo(t.guard ? text.title : text.neutral ?? t.fallback.replace(/\.$/, ''));
  const head = t.guard ? PAGE_HEADS[item.slug]?.(file.values) : undefined;
  return { title, headline, plain, fallback, lead: head ? typo(head.headline) : headline, ...(head?.dek ? { dek: typo(head.dek) } : {}), description: t.guard && text.description ? typo(text.description(file.values)) : plain, guard: t.guard, page: { ...page, axis: typo(page.axis) } };
}
