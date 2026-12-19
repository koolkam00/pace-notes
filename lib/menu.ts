/**
 * The site menu's words (components/SiteNav.tsx; the site-ten spec, section 9): the five places in the order of a
 * runner's jobs, the six smaller links under them, and the grey hint beside each place in the phone menu.
 *
 * The hints' figures are counted here from the files the pages themselves read, never typed: the finishes behind every
 * analysis, the races with a page, the chapters, the charts and the tools. Server only (menuHints reads public/data);
 * the root layout passes the hints to the header as words. scripts/verify-menu.cjs recounts each figure from the files
 * and reads it back from the built pages.
 */
import { CHAPTERS } from './chapters';
import { CATALOG } from './charts-server';
import { getInsightsManifest } from './insights-server';
import { count } from './nuggets/format';
import { racePages } from './races-server';
import { TOOLS } from './tools/registry';

export type MenuPlace = 'plan' | 'runners' | 'courses' | 'research' | 'tools';
export type MenuHints = Record<MenuPlace, string>;

/** One thing or several: "1 race", "63 races". */
const some = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`;

/** The hint beside each of the five places, read at build time. */
export function menuHints(): MenuHints {
  return {
    plan: 'Splits and a pace card',
    runners: some(getInsightsManifest().analysis_n, 'finish', 'finishes'),
    courses: some(racePages().length, 'race', 'races'),
    research: `${some(CHAPTERS.length, 'chapter', 'chapters')}, ${some(CATALOG.length, 'chart', 'charts')}`,
    tools: some(TOOLS.length, 'calculator', 'calculators'),
  };
}
