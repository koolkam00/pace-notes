/**
 * The site menu's words (components/SiteNav.tsx; the site-ten spec, section 9): the five places in the order of a
 * runner's jobs, the six smaller links under them, and the grey hint beside each place in the phone menu.
 *
 * The hints' figures are counted here from the files the pages themselves read, never typed: the races with a
 * page, the chapters, the charts and the tools. The planner's and the runner search's hints are words that say what the
 * page gives (December 23, 2026: the search had the marathon analyses' finish count, and it searches half marathons and
 * uncounted editions too). Each figure counts what its page lists, with a runner's noun: "races" is the number of races /courses links to (the home row for Courses gives the same figure and
 * noun; both said "race pages" until December 22, 2026, which is how a site's maker counts them), and "tools" is the number of rows on /tools (lib/index/rows.ts toolRows: the
 * registered tools shown, "Compare your finish", the two pace charts and the goal pages), not the registry's length.
 * Server only (menuHints reads public/data); the root layout passes the hints to the header as words. scripts/verify-menu.cjs recounts each figure from the files
 * and reads it back from the built pages.
 */
import { CHAPTERS } from './chapters';
import { CATALOG } from './charts-server';
import { count } from './nuggets/format';
import { racePages } from './races-server';
import { toolRows } from './index/rows';

import type { MenuPlace } from './menu-places';

export type { MenuPlace };
export type MenuHints = Record<MenuPlace, string>;

/** One thing or several: "1 race", "63 races". */
const some = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`;

let hints: MenuHints | null = null;

/** The hint beside each of the five places, read at build time (once: the root layout asks on every page). */
export function menuHints(): MenuHints {
  return hints ??= {
    plan: 'Splits and a pace card',
    runners: 'Search results by name',
    courses: some(racePages().length, 'race', 'races'),
    research: `${some(CHAPTERS.length, 'chapter', 'chapters')}, ${some(CATALOG.length, 'chart', 'charts')}`,
    tools: some(toolRows().length, 'tool', 'tools'),
  };
}
