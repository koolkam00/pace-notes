/**
 * Route policy for search engines: the single source used by app/sitemap.ts, page metadata
 * (through lib/seo.tsx) and scripts/verify-seo.cjs. Server-only: it reads the published data files.
 * Every list here is derived from the same registries the pages are built from, so the sitemap
 * cannot name a route that was not built. See docs/SEO.md.
 */
import { STORIES, halfManifest, storyPublished } from './stories';
import { TOOLS } from './tools/registry';
import { VERIFIED_AT } from './tools/qualifying';
import { TEN_ANALYSES, type AnalysisId } from './ten-analyses';
import { getWeatherAnalyses, getWeatherEvidence } from './weather-data';
import { weatherHref } from './weather-catalog';
import { getFastStartStarts } from './fast-start-server';
import { getAllFinisherContextStart } from './all-finisher-context-server';
import { getCourseNames, slugifyCity } from './course-data';
import { racePages } from './races-server';
import { QUESTIONS } from './question-catalog';
import { getExtensions, extensionForQuestion } from './extension-data';
import { getStudyEvidence } from './research-data';
import { PACK_IDS } from './packs';
import { getPersonalSummary } from './personalized-data';
import { getInsightsManifest } from './insights-server';
import { CATALOG as CHART_CATALOG, getChartsManifest } from './charts-server';
import type { ExtraPage } from './seo-pages/types';
import { PACE_PAGES } from './seo-pages/pace';
import { GOAL_PAGE_MINUTES, goalPagePath } from './tools/pace-chart';
import { QUALIFYING_PAGES } from './seo-pages/qualifying';
import { FINISH_TIME_PAGES } from './seo-pages/finish-times';
import { COMPARE_PAGES } from './seo-pages/compare';

const own = (map: Readonly<Record<string, string>>, key: string) => Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined;

/** The one production host. Canonicals, Open Graph URLs, the sitemap and JSON-LD all use it. */
export const SITE_URL = 'https://splithappens.run';

/**
 * Pages that carry `noindex, follow`, have no canonical and stay out of the sitemap. The moved addresses below are noindex
 * too (isNoindex). /your-race is listed here as well as there: verify-seo holds it, with /runners, as a personal page.
 */
export const NOINDEX: readonly string[] = ['/runners', '/your-race', '/request-analysis', '/report'];

// ---------- Moved addresses ----------

/**
 * Addresses that moved, and where each went (the redesign spec, sections 00 and 2.9). Vercel answers each with a 308 from
 * vercel.json, so a visitor there never sees the old page. The noindex stub kept at each (components/MovedPage.tsx) is for
 * the GitHub Pages build, which cannot redirect: it names the new place, links to it and forwards in the browser, keeping
 * the query, and the hash when the target names none (as a 308 does). scripts/verify-seo.cjs checks vercel.json against
 * movedTo() for every stub and keeps every moved address out of the sitemap and out of the site's own links.
 *
 * The research archive (/packs and every /packs/<id>) closed on October 17, 2026 (section 00, cut 1): its data files stay
 * published under public/data/packs and are listed at /methodology#downloads.
 */
const MOVED: Readonly<Record<string, string>> = {
  '/htw': '/slowdown',
  '/packs/smyth_htw': '/slowdown',
  '/packs': '/methodology#downloads',
  '/research/personalized': '/research',
};

/**
 * Moved addresses with no 308: /your-race forwards old #guide-* links in the browser, and a redirect would drop the hash
 * before the page could read it. Its stub is the page.
 */
export const FORWARD_ONLY: Readonly<Record<string, string>> = { '/your-race': '/research' };

/** Where a moved address went (a path, possibly with a #tab or #section), or null for a page that did not move. */
export function movedTo(path: string): string | null {
  assertCleanPath(path);
  const fixed = own(MOVED, path) ?? own(FORWARD_ONLY, path);
  if (fixed) return fixed;
  // Every research-archive question page, whatever its id (vercel.json's /packs/:id* rule).
  if (/^\/packs\/[^/]+$/.test(path)) return '/methodology#downloads';
  const analysis = /^\/analyses\/([^/]+)$/.exec(path);
  const weather = analysis && getWeatherAnalyses().find((item) => item.slug === analysis[1]);
  // The weather questions that became tabs of race-day weather (their own pages are stubs): lib/weather-catalog.ts.
  return weather ? weatherHref(weather) : null;
}

/** The former research-archive question pages, each now a stub (app/packs/[packId]): every registry, question and extension id. */
export function movedPackIds(): string[] {
  return [...new Set([...PACK_IDS, ...QUESTIONS.map((question) => question.id), ...getExtensions().map((pack) => pack.id)])].filter((id) => id !== 'smyth_htw');
}

/** Every moved address that keeps a stub page in the export. */
export function movedPages(): string[] {
  return [...Object.keys(MOVED), ...Object.keys(FORWARD_ONLY), ...movedPackIds().map((id) => `/packs/${id}`), ...getWeatherAnalyses().map((item) => `/analyses/${item.slug}`)];
}

/**
 * Where an old personalized-guide link (#guide-<question>) goes now: the analysis that answers that question, keyed by the
 * hash without its '#'. The stubs at /research/personalized and /your-race forward with it (components/LegacyAnalysisLink).
 * The guide's other questions (returning to a course) have no page of their own and go to the stub's target.
 */
export function guideTargets(): Record<string, string> {
  return Object.fromEntries([...TEN_ANALYSES.map((item) => [`guide-${item.id}`, `/analyses/${item.slug}`]), ['guide-downhill', '/analyses/downhill-start']]);
}

/** robots.txt keeps crawlers out of the two folders that hold recorded runner names. Everything else stays crawlable. */
export const ROBOTS_DISALLOW: readonly string[] = ['/data/runners/index/', '/data/runners/profiles/'];

/**
 * Hand-kept dates for pages whose main content is written text rather than data.
 * Change the date when the visible content of that page changes in a meaningful way.
 * Every page of the sitemap may have an entry; one without an entry (and without data) gets no lastmod, which is better
 * than a wrong one.
 * Story pages also show data: their lastmod is the later of this date and their data date,
 * so an entry here only matters when their wording changed after the data did.
 */
export const CONTENT_DATES: Readonly<Record<string, string>> = {
  // The redesign (October 18, 2026) rewrote every hub, story and info page: each opens on its reading now, its beats
  // were cut to the findings, and the chapter crumbs and closing stack are new. October 19: the chapter leads, keys and
  // story copy were edited again (round 2, part A), and each page's tables moved into one "All numbers" row; the tools
  // open answer first with short H1s, the analyses' H1s became one clause and /courses opens on its list (part B).
  // October 22: /methodology names Chicago 2025's early weather hour and rewrites its weather sources and questions.
  // October 22, later: orientation (the owner's request): the home hero says what Pace Notes is, /about says where to
  // start and how it is made, /methodology opens on the short version and says how to open the full records, and
  // /research says what stories and analyses are.
  // October 23: /research links the Top 100 charts and /methodology holds their methods (#top-charts).
  // October 30 (merge day): the half marathon: /half and the story that opens chapter 11 (/stories/half-to-full),
  // /methodology's half folds and downloads, and the pages that gain a half row or line with them: the home guide's
  // chapter 11 row and half line, /research's chapter 11, /about's row for the half and who holds pace's link to the
  // half story (review, October 30, 2026: their dates had stayed those of production, so the merge changed no lastmod).
  // The predictor, the goal pages, the half pace chart and /finish-times take HALF_TEXT_WRITTEN below.
  // October 31 (the merge day of fix/half-followups, the post-merge review's fixes): the pages whose built text that
  // branch changes against main (f8869591), found by diffing the two builds' visible text, not from memory: the home
  // guess's answer without JavaScript, /research's and /stories' hub lines, /methodology's half-multiple text, who holds
  // pace's way into the half story, round numbers' guess answer without JavaScript, /half and the half story. The
  // predictor, the half pace chart and (since that branch's round 4 review) the goal pages take HALF_TEXT_REWRITTEN below.
  // October 31 (the merge day of feat/half-v4, the half pages on half-dataset-20261030-1904 with person links v4): the
  // pages whose built text that branch changes against fix/half-followups (b35da73e), found by diffing the two builds'
  // visible text: the home guide's and /research's chapter 11 row and /stories' half row (the count of pairs), /half
  // (its shares, the round-time counts and its night card), the half story (its figure, windows, guess and table),
  // /methodology's half folds, limits and downloads, and the five goal pages (HALF_TEXT_REWRITTEN below). /report and
  // /runners repeat the chapter 11 next card too; they are noindex and carry no lastmod. The predictor's and the half
  // pace chart's half panels render in the browser, so their built text did not change (they already take the 31st).
  // November 5 (the merge day of the master-20261103b adoption): the pages whose built text changes against main
  // (d5a7daa5) and whose lastmod would not move with their data's as_of, found by diffing the two builds' visible text:
  // /analyses (a starting-pace figure in its list), /half and the half story (the pairs bound to the new marathon release;
  // the half snapshot's own as_of is unchanged). Every other changed page takes its rebuilt data's date (November 4).
  // November 5 again (the merge day of feat/cross-distance-label, the owner's decision of that day to label each
  // half-to-marathon pair a comparison between distances): the pages whose built text that branch changes against main
  // (b35789b8), found by diffing the two builds' visible text: the home guide's and /research's chapter 11 row, /stories'
  // half row, /half's night card, the half story's dek, who holds pace's way into it, /methodology#half-linking and the
  // five goal pages (HALF_TEXT_REWRITTEN below). /report and /runners repeat the chapter 11 next card; they are noindex.
  // November 5 again (feat/person-id-identity, the owner's "Everywhere"): the pages that change are the history-based
  // analyses, runner context, the all-finisher views and the Top 100 charts, which all take their rebuilt data's date
  // (November 5), /methodology (#linking and #preliminary-links; already the 5th) and /runners (noindex), so no date
  // here moves. Not checked by a built-text diff against main this time; the reasoning is from the changed data families.
  // November 20 (the merge day of the combined release's adoption, #101; the owner's "Merge all" of that day): found by
  // diffing the built visible text against production's 182 pages (fetched November 20, 2026, 17:20 UTC), not from
  // memory. 171 pages change and take their rebuilt data's date. /analyses changes (three figures in its list) and its
  // date would not move, so it takes the merge day. Ten pages change only in the shared chapter list, which gains
  // chapter 10: /privacy, /tools/pace-calculator, /tools/marathon-pace-chart, /tools/qualifying and its six race pages
  // keep their dates. New on the merge day: the four stories of Over the years, /stories/final-kick's seen-again beat,
  // /half/races (the half data's own date is the release's, before the page existed) and the 35 results pages
  // (RESULTS_PAGES_WRITTEN below).
  // December 25 (the merge day set for the analytics work, #111): found by diffing the two builds' visible text against
  // main's (5654404a), not from memory. Eight sitemap pages change: the home page and the six lists end with "Did you
  // find what you came for?", and /privacy says what is counted now. If the merge slips past this day, move these dates.
  // December 25, later (the merge day set for the results of December 23, 2026): found by diffing the two builds' visible
  // text and reading each page's date in the live sitemap, not from memory. The pages on the marathon analyses take their
  // rebuilt data's date. The ones below that changed would not move, because the half data carries the release's own day
  // and the linked records no day here: /half, /half/races, the half story and the four stories of Over the years; and
  // six results pages (RESULTS_PAGES_REWRITTEN below). If the merge slips past this day, move these dates.
  '/': '2026-12-25',
  '/research': '2026-12-25',
  '/about': '2026-10-30',
  '/methodology': '2026-11-05',
  '/stories': '2026-12-25',
  '/tools': '2026-12-25',
  '/tools/pace-calculator': '2026-10-19',
  '/analyses': '2026-12-25',
  '/courses': '2026-12-25',
  '/charts': '2026-12-25',
  '/slowdown': '2026-10-19',
  '/privacy': '2026-12-25',
  '/stories/pacing-types': '2026-10-19',
  '/stories/round-numbers': '2026-10-31',
  '/stories/race-replay': '2026-10-19',
  '/stories/places': '2026-10-19',
  '/stories/final-kick': '2026-11-20', // the seen-again beat (Over the years); 2026-10-19 before
  '/stories/courses': '2026-10-19',
  '/stories/who-holds-pace': '2026-12-31',
  '/stories/race-morning': '2026-10-19',
  // December 27: the Instagram row over their tables (#116, merged that day UTC) had left both at the 25th.
  '/half': '2026-12-27',
  '/stories/half-to-full': '2026-12-27',
  // The chapter Over the years (the linked-records family) and the half race list: new with the combined release.
  '/stories/fast-and-slow-years': '2026-12-25', '/stories/race-to-race': '2026-12-25', '/stories/recorded-bests': '2026-12-25', '/stories/getting-older': '2026-12-25',
  '/half/races': '2026-12-25',
};

/**
 * The merge day of the site-wide redesign (#110; the owner, December 24, 2026: "yes merge it and make it live"). Found by
 * comparing the built visible text of every sitemap page with main's build (8ee2a493) on that day, not from memory: all
 * 223 pages change, and /tools/compare is new. No page's lastmod is earlier than this day, except the pages in
 * REDESIGN_UNCHANGED, where only the navigation line above the title changed. Dates above and below stay as the record
 * of earlier merges; a later merge sets a later date where they are.
 */
export const REDESIGN_MERGED = '2026-12-24';
const REDESIGN_UNCHANGED: readonly string[] = ['/tools/qualifying/chicago', '/tools/qualifying/london'];

export type SitemapEntry = { path: string; lastmod?: string };

/** The course pages (/courses/<slug>) were rewritten on this date; their lastmod is the later of it and their data's. */
export const COURSE_PAGES_WRITTEN = '2026-10-19';
/** The results pages (/courses/<slug> of a race with finish times only) were first written on this date. */
export const RESULTS_PAGES_WRITTEN = '2026-11-20';
/**
 * The results pages written or changed after that, by slug, with the day the change merged: December 25, 2026 (the results
 * of December 23): Irving's page is new; Columbus, Philadelphia, The Woodlands and Twin Cities gained editions; Québec's
 * page takes in the years its race was held as Lévis-Québec, whose own page forwards there (found by diffing the built text).
 */
export const RESULTS_PAGES_REWRITTEN: Readonly<Record<string, string>> = {
  columbus: '2026-12-25', irving: '2026-12-25', philadelphia: '2026-12-25', quebec: '2026-12-25', 'the-woodlands': '2026-12-25', 'twin-cities': '2026-12-25',
};

/**
 * New content pages register in their own module under lib/seo-pages/ (pace, qualifying, finish-times), collected here.
 * `lastmod` is a YYYY-MM-DD date or a function returning one at build time, e.g.
 * `{ path: '/finish-times', lastmod: () => dataDate('insights') }`. Leave it out when unknown.
 * Every path must be clean, indexable and its own canonical, or the sitemap build throws.
 */
export const EXTRA_SITEMAP_PAGES: ExtraPage[] = [...PACE_PAGES, ...QUALIFYING_PAGES, ...FINISH_TIME_PAGES, ...COMPARE_PAGES];

// ---------- Paths ----------

/** Throws unless the path is a clean site path: leading slash, no query, no fragment, no trailing slash. */
export function assertCleanPath(path: string): string {
  if (typeof path !== 'string' || !path.startsWith('/') || /[?#]/.test(path) || (path.length > 1 && path.endsWith('/')) || /\s/.test(path)) {
    throw new Error(`SEO paths must be clean site paths without ? or #: ${JSON.stringify(path)}`);
  }
  return path;
}

/** Absolute URL on the production host. The root is the bare origin, as Next.js writes it for canonicals. */
export function absoluteUrl(path: string): string {
  assertCleanPath(path);
  return path === '/' ? SITE_URL : SITE_URL + path;
}

// ---------- Route policy ----------

/** True when the page must carry noindex: the NOINDEX pages and every moved address's stub. */
export function isNoindex(path: string): boolean {
  assertCleanPath(path);
  return NOINDEX.includes(path) || movedTo(path) !== null;
}

/** True when the page may be indexed. */
export function isIndexable(path: string): boolean {
  return !isNoindex(path);
}

/** The canonical path a page should declare: itself, or null when it is noindex and declares none. */
export function canonicalPathFor(path: string): string | null {
  return isNoindex(path) ? null : path;
}

// ---------- Honest lastmod dates ----------

/** The kinds of published data a page can show; each has one as_of date. */
export type DataSource = 'insights' | 'study' | 'weather' | 'personalized' | 'fastStart' | 'allFinisher' | 'qualifying' | 'charts' | 'half';

/** UTC calendar date (YYYY-MM-DD) of an ISO timestamp or date. Throws on anything unparsable. */
function day(value: string | undefined | null): string {
  const time = typeof value === 'string' ? Date.parse(value) : NaN;
  if (!Number.isFinite(time)) throw new Error(`Unparsable data date: ${JSON.stringify(value)}`);
  return new Date(time).toISOString().slice(0, 10);
}

const latest = (...dates: (string | undefined)[]) => dates.filter((date): date is string => !!date).sort().pop();

/** The as_of date of the data a page shows, read from the same verified files the page reads. */
export function dataDate(source: DataSource): string {
  switch (source) {
    case 'insights': return day(getInsightsManifest().as_of);
    case 'study': {
      const study = getStudyEvidence();
      if (!study) throw new Error('The supporting study is missing.');
      return day(study.as_of);
    }
    case 'weather': return day(getWeatherEvidence().as_of);
    case 'personalized': {
      const summary = getPersonalSummary();
      if (!summary) throw new Error('The personalized guide summary is missing.');
      return day(summary.as_of);
    }
    case 'fastStart': {
      const starts = getFastStartStarts();
      return latest(day(starts.all.as_of), day(starts.history.as_of))!;
    }
    case 'allFinisher': return day(getAllFinisherContextStart().as_of);
    case 'qualifying': return day(VERIFIED_AT);
    case 'charts': return day(getChartsManifest().as_of);
    case 'half': {
      const half = halfManifest();
      if (!half) throw new Error('The half-marathon data is missing.');
      return day(half.as_of);
    }
  }
}

/** The half-marathon data's date, or undefined when this build has no half data (its pages are not built then). */
export function halfDataDate(): string | undefined {
  return halfManifest() ? dataDate('half') : undefined;
}

/**
 * When the half panels' text was written on the pages that host them (the predictor's half panel, the goal pages' "The
 * half marathon before" and the half pace chart's panel): the merge day, October 30, 2026. Their lastmod is the later of
 * it and their data's, only in a build with the half data (the half data's own date, October 29, was production's
 * lastmod already). If the merge slips past this day, move it with the CONTENT_DATES above.
 */
export const HALF_TEXT_WRITTEN = '2026-10-30';

/**
 * The host pages whose half text was rewritten after that, with the day the rewrite merged: October 31, 2026
 * (fix/half-followups): the predictor (its half panel's no-script line in place of a "Loading the data…" that never
 * ended), the half pace chart (its panel's sentence and its link into the predictor) and, since that branch's round 4
 * review, the five goal pages ("The half marathon before" states no share under the goal: "Marathons after a 1:48 half
 * marathon."); on the same day feat/half-v4 moved their half lines and windows with the v4 person IDs (found by diffing
 * the built text against fix/half-followups). /finish-times keeps HALF_TEXT_WRITTEN: its half text did not change.
 */
export const HALF_TEXT_REWRITTEN: Readonly<Record<string, string>> = {
  '/tools/predictor': '2026-10-31',
  '/tools/half-marathon-pace-chart': '2026-10-31',
  ...Object.fromEntries(GOAL_PAGE_MINUTES.map((minute) => [goalPagePath(minute), '2026-11-05'])),
};

/** HALF_TEXT_WRITTEN (or the page's later rewrite, HALF_TEXT_REWRITTEN) in a build with the half data, else undefined. */
export function halfTextDate(path?: string): string | undefined {
  return halfManifest() ? latest(HALF_TEXT_WRITTEN, path ? own(HALF_TEXT_REWRITTEN, path) : undefined) : undefined;
}

/** Which data each of the ten analyses shows (see app/analyses/[slug]/page.tsx). */
const ANALYSIS_SOURCES: Record<AnalysisId, DataSource[]> = {
  profile: ['personalized'], opening: ['fastStart'], checkpoint: ['personalized'], sections: ['personalized'],
  courses: ['allFinisher', 'personalized'], weather: ['allFinisher', 'personalized'], terrain: ['personalized'],
  ambition: ['personalized'], gains: ['personalized'], age: ['personalized'],
};

/** Every date a sitemap lastmod may take: the data as_of dates, the course pack's date, CONTENT_DATES, REDESIGN_MERGED, COURSE_PAGES_WRITTEN and the registered extra pages' dates. */
export function allSourceDates(): string[] {
  const sources: DataSource[] = ['insights', 'study', 'weather', 'personalized', 'fastStart', 'allFinisher', 'qualifying', 'charts', ...(halfManifest() ? ['half' as const] : [])];
  const extras = EXTRA_SITEMAP_PAGES.map(page => typeof page.lastmod === 'function' ? page.lastmod() : page.lastmod);
  const coursePack = extensionForQuestion('s3_course_breaks');
  return [...new Set([...sources.map(dataDate), coursePack ? day(coursePack.asOf) : undefined, ...Object.values(CONTENT_DATES), REDESIGN_MERGED, COURSE_PAGES_WRITTEN, RESULTS_PAGES_WRITTEN, ...Object.values(RESULTS_PAGES_REWRITTEN), ...(halfManifest() ? [HALF_TEXT_WRITTEN, ...Object.values(HALF_TEXT_REWRITTEN)] : []), ...extras].filter((date): date is string => !!date))].sort();
}

// ---------- Sitemap ----------

/**
 * The indexable, self-canonical pages, each with an honest lastmod or none. Order: home, the research hub, stories, tools,
 * analyses, courses, other pages, extras. A moved address is never listed: its stub is noindex.
 */
export function sitemapEntries(): SitemapEntry[] {
  const dates = new Map<DataSource, string>();
  const at = (source: DataSource) => { if (!dates.has(source)) dates.set(source, dataDate(source)); return dates.get(source)!; };
  const entries: SitemapEntry[] = [];
  // 'halfText': the half panels' text date (HALF_TEXT_WRITTEN), in a build with the half data.
  const add = (path: string, ...sources: (DataSource | 'content' | 'halfText')[]) => {
    const lastmod = latest(...sources.map(source => source === 'content' ? own(CONTENT_DATES, path) : source === 'halfText' ? halfTextDate(path) : at(source)));
    entries.push(lastmod ? { path, lastmod } : { path });
  };
  const manifest = getInsightsManifest();
  // The half-marathon data, when this build has it: /half, the half story and the half lines on host pages.
  const half: DataSource[] = halfManifest() ? ['half'] : [];

  add('/', 'content', 'insights', 'study', 'personalized');
  // /research lists chapter 11, whose lead is the half story's reading.
  add('/research', 'content', 'insights', 'study', 'weather', ...half);

  add('/stories', 'content', 'insights');
  for (const story of STORIES.filter(storyPublished)) add(`/stories/${story.slug}`, 'content', ...(story.source === 'linked' ? [] : [story.source === 'half' ? 'half' as const : 'insights' as const]));

  add('/tools', 'content', 'insights');
  for (const tool of TOOLS.filter(t => !t.file || manifest.files[t.file])) {
    const path = `/tools/${tool.slug}`;
    if (tool.slug === 'qualifying') add(path, 'qualifying');
    // The predictor's half panel reads the half data.
    else if (tool.file) add(path, 'insights', ...(tool.slug === 'predictor' ? [...half, 'halfText' as const] : []));
    else add(path, 'content');
  }

  add('/analyses', 'content');
  for (const analysis of TEN_ANALYSES) add(`/analyses/${analysis.slug}`, ...ANALYSIS_SOURCES[analysis.id]);
  add('/analyses/downhill-start', 'allFinisher');

  add('/courses', 'content', 'insights');
  const coursePack = extensionForQuestion('s3_course_breaks');
  for (const city of getCourseNames()) {
    const lastmod = latest(at('insights'), coursePack ? day(coursePack.asOf) : undefined, COURSE_PAGES_WRITTEN);
    entries.push({ path: `/courses/${slugifyCity(city)}`, ...(lastmod ? { lastmod } : {}) });
  }
  // The results pages (the race directory's pages.json, page type `results`; November 19, 2026), written on that day or since.
  for (const race of racePages().filter((p) => p.page === 'results')) entries.push({ path: `/courses/${race.slug}`, lastmod: latest(RESULTS_PAGES_WRITTEN, own(RESULTS_PAGES_REWRITTEN, race.slug)) });

  // The Top 100 charts: a section of its own, off the chapter chain (its one way in is a line on /research).
  add('/charts', 'content', 'charts');
  for (const chart of CHART_CATALOG) add(`/charts/${chart.number}`, 'charts');

  // The half marathon: a page of its own, off the chapter chain like the charts, built only with the half data.
  if (half.length) {
    add('/half', 'content', 'half');
    // The half race list (app/half/races; November 19, 2026): every half race with results, on the half data. Its
    // CONTENT_DATES entry is set on merge day.
    add('/half/races', 'content', 'half');
  }

  add('/about', 'content', 'personalized', 'weather');
  add('/methodology', 'content', 'study');
  add('/slowdown', 'content', 'study');
  add('/privacy', 'content');

  for (const extra of EXTRA_SITEMAP_PAGES) {
    const lastmod = typeof extra.lastmod === 'function' ? extra.lastmod() : extra.lastmod;
    if (lastmod !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(lastmod)) throw new Error(`Sitemap lastmod must be YYYY-MM-DD: ${extra.path}`);
    entries.push(lastmod ? { path: extra.path, lastmod } : { path: extra.path });
  }

  const seen = new Set<string>();
  for (const { path } of entries) {
    if (seen.has(path)) throw new Error(`Duplicate sitemap path: ${path}`);
    seen.add(path);
    if (canonicalPathFor(path) !== path) throw new Error(`Sitemap paths must be indexable and their own canonical: ${path}`);
  }
  // A date of its own counts for every page (December 26, 2026; before, only for the pages added with 'content').
  return entries.map((entry) => {
    const lastmod = latest(entry.lastmod, own(CONTENT_DATES, entry.path), REDESIGN_UNCHANGED.includes(entry.path) ? undefined : REDESIGN_MERGED);
    return lastmod ? { ...entry, lastmod } : entry;
  });
}
