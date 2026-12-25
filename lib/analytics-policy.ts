import type { CaptureResult } from 'posthog-js';
import type { ExperimentDefinition } from './experiment-runtime';
import { EXPERIMENTS } from './experiments';
import { TEN_ANALYSES } from './ten-analyses';
import { TOOLS } from './tools/registry';
import { WEATHER_QUESTIONS } from './weather-catalog';

export const ANALYTICS_PREFERENCE = 'marathon-analytics-disabled';
export const ANALYTICS_CHANGED = 'marathon-analytics-changed';
export const ANALYTICS_HOSTS = new Set(['splithappens.run', 'www.splithappens.run', 'htw-live-study.vercel.app']);
// The search pages (docs/SEO.md), named here rather than imported: this module ships to every page, and importing the
// qualifying standards and pace-chart helpers just for their paths would add them to every page's JavaScript.
// scripts/verify-analytics.cjs builds the same list from those sources and checks every sitemap page keeps its own
// path, so a new or renamed page cannot fall to /other unnoticed.
const searchPages = ['/tools/marathon-pace-chart', '/tools/half-marathon-pace-chart', '/finish-times', '/tools/compare',
  ...['3-00', '3-30', '4-00', '4-30', '5-00'].map(goal => '/tools/marathon-pace/' + goal),
  ...['boston', 'nyc', 'london', 'chicago', 'berlin', 'sydney'].map(race => '/tools/qualifying/' + race)];
// Story and course pages keep their own path, named here because lib/stories.ts and lib/course-data.ts read files at
// build time. verify-analytics checks both lists against STORIES and getCourseNames(), so a new story or course cannot
// fall to its section unnoticed; a URL under either section that is not on the list (a typed name) still does.
// Melbourne left the list with the 1652 release (its only edition is excluded, so /courses/melbourne is no longer built),
// and Vienna with the October 21, 2026 release (its three editions are producer holds). Lévis-Québec is Québec's race under
// its former name: one page since the race list joined the two on December 25, 2026.
export const STORY_SLUGS: readonly string[] = ['pacing-types', 'round-numbers', 'race-replay', 'places', 'final-kick', 'who-holds-pace', 'courses', 'race-morning', 'half-to-full',
  'fast-and-slow-years', 'race-to-race', 'recorded-bests', 'getting-older'];
export const COURSE_SLUGS: readonly string[] = ['amsterdam', 'auckland', 'austin', 'barcelona', 'berlin', 'boston', 'chicago', 'copenhagen', 'dubai', 'eindhoven', 'frankfurt', 'gold-coast',
  'hamburg', 'helsinki', 'london', 'los-angeles', 'madrid', 'new-york', 'oslo', 'paris', 'prague', 'rotterdam', 'singapore', 'stockholm', 'sydney', 'valencia', 'warsaw', 'washington',
  // The results pages (race directory pages.json, page type `results`; November 19, 2026; Irving since the release of
  // December 23, 2026, which takes it past the 3,000 recorded results such a page needs).
  'athens', 'bayshore', 'big-beach', 'big-cottonwood', 'big-sur', 'blue-nose', 'colfax', 'columbus', 'edmonton', 'glass-city', 'grand-rapids', 'houston', 'irving', 'kansas-city', 'kentucky-derby-festival',
  'manitoba', 'missoula', 'napa-valley', 'niagara-falls', 'okanagan', 'ottawa', 'philadelphia', 'quebec', 'queen-city', 'rimouski', 'rock-n-roll-san-diego', 'saskatchewan',
  'space-coast', 'st-george', 'the-woodlands', 'toronto', 'toronto-waterfront', 'twin-cities', 'vancouver', 'ventura'];
// The Top 100 charts are numbered pages, /charts/1 … /charts/CHART_COUNT: a count rather than a list keeps this module
// small. verify-analytics checks it against lib/charts/catalog.json; any other /charts/ path records as /charts.
export const CHART_COUNT = 100;
const pages = new Set(['/', '/analyses', '/analyses/downhill-start', '/runners', '/report', '/about', '/methodology', '/privacy', '/request-analysis', '/slowdown', '/htw', '/your-race', '/research', '/research/personalized',
  ...TEN_ANALYSES.map(item => '/analyses/' + item.slug), ...WEATHER_QUESTIONS.map(item => '/analyses/' + item.slug),
  '/tools', ...TOOLS.map(tool => '/tools/' + tool.slug), ...searchPages,
  '/stories', ...STORY_SLUGS.map(slug => '/stories/' + slug), '/courses', ...COURSE_SLUGS.map(slug => '/courses/' + slug),
  '/charts', ...Array.from({ length: CHART_COUNT }, (_, i) => `/charts/${i + 1}`), '/half', '/half/races']);
const analyses = new Set([...TEN_ANALYSES.map(item => item.id), ...WEATHER_QUESTIONS.map(item => item.id)]);
// The experiments registry (data only), typed as lib/experiment-runtime.ts defines an entry.
const experiments: readonly ExperimentDefinition[] = EXPERIMENTS;

// The page sections whose first view is counted (section_viewed). Pages mark them with data-track-section="<id>";
// components/SectionTracker.tsx watches them, and any other id is dropped here. The race planner (/tools/plan) marks its
// course result, its mat comparison and its pace band; /report marks its race report. The home page marks its hero, its three ways to start (paths),
// what's at stake, the guide, the three steps, the story teaser and the closing call; it no longer has chapter-* sections.
export const TRACKED_SECTIONS = ['hero', 'chapter-1', 'chapter-2', 'chapter-3', 'chapter-4', 'chapter-5', 'chapter-6', 'chapter-7', 'chapter-8',
  'stories', 'tools', 'analyses', 'cta', 'faq', 'related', 'result', 'comparison', 'pace-band', 'report', 'paths', 'stakes', 'guide', 'steps'] as const;
// Where on a page a followed link stood (link_followed): the header, the phone menu, the footer, the way on at a page's
// end, the ways on after a search that found nobody, the feedback strip, the marked section around it, or the page
// itself (components/SiteAnalytics.tsx linkPlace).
export const LINK_PLACES = [...TRACKED_SECTIONS, 'header', 'menu', 'footer', 'next', 'no_match', 'feedback', 'page'] as const;
// The parts of a page a visitor can work, whose first use is counted (part_used): a chart moved along, a race replay,
// the numbers behind a chart, a choice of what a chart or list shows, a guess, the visitor's own splits in a story, the
// search and list of races, a page's contents, a fold and the menu (components/SiteAnalytics.tsx PARTS).
export const PAGE_PARTS = ['chart', 'replay', 'table', 'choice', 'guess', 'own_splits', 'race_finder', 'contents', 'fold', 'menu'] as const;

export type AnalyticsEvents = {
  runner_search_submitted: Record<string, never>;
  runner_search_completed: { outcome: 'matches' | 'no_matches' | 'error'; results?: '0' | '1' | '2-5' | '6+' };
  runner_profile_opened: Record<string, never>;
  race_comparison_opened: { selection: 'one' | 'multiple'; availability: 'eligible' | 'mixed' | 'limited' };
  analysis_filters_applied: { analysis: string; course_scope: 'all' | 'single' };
  data_download_clicked: { destination: 'release' | 'site_data' };
  units_changed: { units: 'mi' | 'km' };
  tool_used: { action: 'edit' | 'print' | 'copy_link' };
  // "Was this useful?" (useful) or, on the home page and the lists, "Did you find what you came for?" (found).
  page_feedback: { answer: 'yes' | 'no'; question: 'useful' | 'found' };
  page_feedback_reason: { reason: 'hard_to_follow' | 'not_what_i_needed' | 'numbers_look_wrong' | 'something_broke' | 'race_missing' | 'runner_missing' | 'tool_missing' | 'something_else' };
  // A failure's kind, when it came (phase: the page still loading, in use, not on screen, or being left) and, for a
  // script, whose file it was in (source: the site's own, the page's own address, another site's or an app's, or none named).
  site_error: { category: 'js_error' | 'unhandled_rejection' | 'chunk_load' | 'data_fetch' | 'render' | 'export'; phase?: 'load' | 'use' | 'hidden' | 'exit'; source?: 'own' | 'inline' | 'other' | 'none' };
  section_viewed: { section: (typeof TRACKED_SECTIONS)[number] };
  // A race report saved as an image, or shared once the share sheet says it went (a cancel sends nothing).
  report_exported: { format: 'image' | 'share' };
  // Any other page, picture or link kept or passed on, once it worked (lib/share.ts). A tool's copied link stays tool_used.
  page_shared: { item: 'page' | 'pace_card' | 'finish' | 'race'; method: 'share' | 'copy_link' | 'save_image' };
  pace_card_opened: Record<string, never>;
  // A press the browser refused or ignored: nothing was printed, copied, saved or shared.
  button_failed: { action: 'print' | 'copy_link' | 'save_image' | 'share' };
  // A link followed: where it stood, and the page it leads to (analyticsPath, so never a query), 'external' or 'email'.
  link_followed: { link_from: (typeof LINK_PLACES)[number]; link_to: string };
  // Each time a page leaves the screen: how long it had been on it, how far down it was read, and whether the visitor
  // scrolled, touched or pressed anything on it at all (lib/replay-policy.ts measureReading).
  page_read: { seconds: number; depth: number; acted: 'yes' | 'no' };
  // The first use of an interactive part on a page view: that it was used, never what was picked, guessed or typed.
  part_used: { part: (typeof PAGE_PARTS)[number] };
  // The answer to "Which race did you expect to find?" after a runner search that found nobody.
  runner_search_missed: { looking_for: 'marathon' | 'half' | 'other_distance' | 'not_sure' };
};
// The fixed tags on the owner's own Instagram links. Only the first page view of a tab carries them (lib/analytics.ts).
// Each value names a place many people see the same link. A link sent in a direct message would single out the one
// person who opened it, so no value names that.
export const CAMPAIGN: Record<'utm_source' | 'utm_medium' | 'utm_content', readonly string[]> = {
  utm_source: ['instagram'], utm_medium: ['social'], utm_content: ['bio', 'story', 'highlight', 'reel', 'post'],
};
const eventProperties: Record<keyof AnalyticsEvents | '$pageview' | '$pageleave' | '$web_vitals', Record<string, readonly string[]>> = {
  $pageview: CAMPAIGN, $pageleave: {}, $web_vitals: {},
  runner_search_submitted: {}, runner_search_completed: { outcome: ['matches', 'no_matches', 'error'], results: ['0', '1', '2-5', '6+'] },
  runner_profile_opened: {}, race_comparison_opened: { selection: ['one', 'multiple'], availability: ['eligible', 'mixed', 'limited'] },
  analysis_filters_applied: { analysis: [...analyses], course_scope: ['all', 'single'] },
  data_download_clicked: { destination: ['release', 'site_data'] }, units_changed: { units: ['mi', 'km'] },
  tool_used: { action: ['edit', 'print', 'copy_link'] }, page_feedback: { answer: ['yes', 'no'], question: ['useful', 'found'] },
  page_feedback_reason: { reason: ['hard_to_follow', 'not_what_i_needed', 'numbers_look_wrong', 'something_broke', 'race_missing', 'runner_missing', 'tool_missing', 'something_else'] },
  site_error: { category: ['js_error', 'unhandled_rejection', 'chunk_load', 'data_fetch', 'render', 'export'], phase: ['load', 'use', 'hidden', 'exit'], source: ['own', 'inline', 'other', 'none'] },
  section_viewed: { section: TRACKED_SECTIONS }, report_exported: { format: ['image', 'share'] },
  page_shared: { item: ['page', 'pace_card', 'finish', 'race'], method: ['share', 'copy_link', 'save_image'] }, pace_card_opened: {},
  button_failed: { action: ['print', 'copy_link', 'save_image', 'share'] },
  link_followed: { link_from: LINK_PLACES, link_to: ['external', 'email'] }, page_read: { acted: ['yes', 'no'] },
  part_used: { part: PAGE_PARTS }, runner_search_missed: { looking_for: ['marathon', 'half', 'other_distance', 'not_sure'] },
};

// Numbers the SDK measures itself, as [min, max, scale]: kept only when inside [min, max] and rounded to 1/scale. Time on
// the previous page in whole seconds and how far down it was scrolled in 5% steps ($pageview after a navigation,
// $pageleave when the tab closes), and Core Web Vitals in whole milliseconds (CLS, a score, in steps of 0.001).
type Range = readonly [number, number, number];
const reading: Record<string, Range> = { $prev_pageview_duration: [0, 3600, 1], $prev_pageview_max_scroll_percentage: [0, 1, 20], $prev_pageview_max_content_percentage: [0, 1, 20] };
// page_read's own two: whole seconds on screen, up to half an hour, and the same 5% steps.
const numericProperties: Record<string, Record<string, Range>> = { $pageview: reading, $pageleave: reading, page_read: { seconds: [0, 1800, 1], depth: [0, 1, 20] }, $web_vitals: {
  $web_vitals_LCP_value: [0, 60000, 1], $web_vitals_FCP_value: [0, 60000, 1], $web_vitals_INP_value: [0, 60000, 1], $web_vitals_CLS_value: [0, 10, 1000] } };

// The application route of a URL or path, without the deployment's base path, query string, fragment or trailing slash.
function routePath(value: string, basePath: string): string {
  let path = new URL(value, 'https://splithappens.run').pathname.replace(/\/$/, '') || '/';
  const base = basePath.replace(/\/$/, '');
  if (base && (path === base || path.startsWith(base + '/'))) path = path.slice(base.length) || '/';
  return path;
}

// Only known public pages are retained. Query strings, fragments, names, record IDs and unknown paths never leave the site.
export function analyticsPath(value: string, basePath = ''): string {
  try {
    const path = routePath(value, basePath);
    if (pages.has(path)) return path;
    if (path.startsWith('/courses/')) return '/courses';
    if (path === '/packs' || path.startsWith('/packs/')) return '/packs';
    if (path.startsWith('/stories/')) return '/stories';
    if (path.startsWith('/charts/')) return '/charts';
  } catch {}
  return '/other';
}

export function referringDomain(value: string): string {
  try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) ? url.hostname : ''; } catch { return ''; }
}

// The repository's releases, under its current name or its former one (the site's links still use the former).
export function downloadDestination(href: string): 'release' | 'site_data' | null {
  try {
    const url = new URL(href, 'https://splithappens.run');
    if (url.hostname === 'github.com' && /^\/koolkam00\/(?:pace-notes|htw-live-study)\/releases(?:\/|$)/.test(url.pathname)) return 'release';
    if (ANALYTICS_HOSTS.has(url.hostname) && url.pathname.startsWith('/data/')) return 'site_data';
  } catch {}
  return null;
}

// Session replay. The runner-search pages show real runners' names and record IDs and the visitor's search text, so
// they are never recorded: lib/analytics.ts stops the recorder there, their containers carry `ph-no-capture`, and
// lib/replay-policy.ts drops anything recorded on them. The race report (/report) shows one race's nine times, typed or
// from a runner's record, so it is never recorded either. The rest of the replay policy lives in that module, which loads
// with the SDK, so none of it is in a page's initial JavaScript.
export const REPLAY_BLOCKED_PAGES: readonly string[] = ['/runners', '/your-race', '/report'];
// A link from a runner's profile into a tool or analysis (components/RunnerContext.tsx) puts that runner's recorded
// times in its query, so it carries this marker and the page it opens is never recorded either.
export const RUNNER_HANDOFF = 'via=runner';
export const runnerHandoffHref = (href: string): string => href + (href.includes('?') ? '&' : '?') + RUNNER_HANDOFF;

// The blocked page a URL belongs to, including its subpaths and other spellings; an unreadable URL counts as blocked.
export function blockedPagePath(value: string, basePath = ''): string | null {
  try {
    let path = routePath(value, basePath);
    try { path = decodeURIComponent(path); } catch {}
    path = path.toLowerCase();
    return REPLAY_BLOCKED_PAGES.find(page => path === page || path.startsWith(page + '/')) ?? null;
  } catch { return REPLAY_BLOCKED_PAGES[0]; }
}

export function runnerHandoff(value: string): boolean {
  try { return new URL(value, 'https://splithappens.run').searchParams.getAll('via').includes('runner'); } catch { return true; }
}

/** Whether a page (a URL, or a path with its query) must not be recorded. */
export function recordingBlocked(value: string, basePath = ''): boolean {
  return blockedPagePath(value, basePath) !== null || runnerHandoff(value);
}

// A page opened from a runner's profile keeps that runner's race and times in its query, and a filter change or an onward
// link can drop the marker while keeping the query. So once a tab has opened a handoff page, a later page with a query
// (other than the units choice) stays unrecorded until the visitor opens one without (the site's navigation links). One
// sessionStorage flag, holding no data, keeps that across a reload. lib/analytics.ts notes each page as it opens, before
// the SDK or the recorder is ready, so a quick filter change cannot hide the handoff.
const HANDOFF_FLAG = 'pace-notes-runner-handoff';
let handoffInTab = false;
// The units choice and link tags (campaign and click IDs that social apps add) are not a runner's data.
const neutralQueryKey = (key: string) => key === 'units' || key === 'fbclid' || key === 'igshid' || key.startsWith('utm_');
function hasRunnerQuery(value: string): boolean {
  try { return Array.from(new URL(value, 'https://splithappens.run').searchParams.keys()).some(key => !neutralQueryKey(key)); } catch { return true; }
}
/** Notes the start of a runner handoff (a page carrying the marker) or its end (a page without a query). */
export function noteRunnerHandoff(value: string): void {
  const handoff = runnerHandoff(value);
  if (!handoff && hasRunnerQuery(value)) return;
  handoffInTab = handoff;
  try {
    if (handoff) window.sessionStorage.setItem(HANDOFF_FLAG, '1');
    else window.sessionStorage.removeItem(HANDOFF_FLAG);
  } catch { /* Without sessionStorage the flag lasts for this page only. */ }
}
/** Whether a page continues a runner handoff in this tab: it has a query, and the tab opened a handoff page before. */
export function continuesRunnerHandoff(value: string): boolean {
  if (!hasRunnerQuery(value)) return false;
  if (handoffInTab) return true;
  try { return window.sessionStorage.getItem(HANDOFF_FLAG) === '1'; } catch { return false; }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/**
 * The SDK's random IDs: distinct_id per browser tab, and the session and window IDs that link events to a recording.
 * Anything else in these fields (an email, a name) means the event did not come from this setup, so it is dropped.
 */
export function sdkIds(source: Record<string, unknown>): { distinct_id: string; $session_id: string; $window_id: string } | null {
  const { distinct_id, $session_id, $window_id } = source;
  const id = (value: unknown): value is string => typeof value === 'string' && UUID.test(value);
  return id(distinct_id) && id($session_id) && id($window_id) ? { distinct_id, $session_id, $window_id } : null;
}

// This allowlist also runs on the SDK's generated properties. Do not add raw form values or nested objects.
export function sanitizeAnalyticsEvent(event: CaptureResult | null, basePath = ''): CaptureResult | null {
  if (!event) return null;
  const source = event.properties;
  const ids = sdkIds(source);
  // Recording chunks ($snapshot) are checked by lib/replay-policy.ts; here they are undeclared and dropped like any other.
  if (!ids || !Object.prototype.hasOwnProperty.call(eventProperties, event.event)) return null;
  const properties: Record<string, unknown> = { ...ids };
  if (typeof source.$raw_user_agent === 'string') properties.$raw_user_agent = source.$raw_user_agent;
  for (const key of ['token', '$lib', '$lib_version', '$browser', '$browser_version', '$os', '$os_version', '$device_type', '$screen_height', '$screen_width', '$viewport_height', '$viewport_width', '$config_defaults']) {
    if (['string', 'number', 'boolean'].includes(typeof source[key])) properties[key] = source[key];
  }
  const path = analyticsPath(String(source.$current_url || source.$pathname || '/'), basePath);
  properties.$current_url = 'https://splithappens.run' + path;
  properties.$pathname = path;
  properties.$host = 'splithappens.run';
  const domain = referringDomain(String(source.$referrer || ''));
  properties.$referrer = domain ? 'https://' + domain : '$direct';
  properties.$referring_domain = domain || '$direct';
  properties.$process_person_profile = false;
  properties.$is_identified = false;
  for (const [key, values] of Object.entries(eventProperties[event.event as keyof typeof eventProperties])) {
    if (typeof source[key] === 'string' && values.includes(source[key])) properties[key] = source[key];
  }
  for (const [key, [min, max, scale]] of Object.entries(numericProperties[event.event] ?? {})) {
    const value = source[key];
    if (typeof value === 'number' && value >= min && value <= max) properties[key] = Math.round(value * scale) / scale;
  }
  // A followed link names its page by the clean path every page view uses, unless it is one of the fixed words.
  if (event.event === 'link_followed' && typeof source.link_to === 'string' && !properties.link_to) properties.link_to = analyticsPath(source.link_to, basePath);
  // The page a reading-depth figure belongs to (on $pageleave, the page being left), and the random page-view IDs that
  // join it to that page view. Web Vitals and failures have no page-view ID: a measurement is reported when the visitor
  // first taps or leaves, a failure up to a second after it came (trackFailure), either of which can be after a
  // client-side navigation, so the SDK's ID there would name the next page view. They join to their page by $pathname
  // and $session_id.
  if ((event.event === '$pageview' || event.event === '$pageleave') && typeof source.$prev_pageview_pathname === 'string') properties.$prev_pageview_pathname = analyticsPath(source.$prev_pageview_pathname, basePath);
  if (event.event !== '$web_vitals' && event.event !== 'site_error') for (const key of ['$pageview_id', '$prev_pageview_id']) if (typeof source[key] === 'string' && UUID.test(source[key] as string)) properties[key] = source[key];
  // Which version of a page this tab was shown, for a running experiment (lib/experiments.ts) and one of its variants.
  for (const { key, variants, status } of experiments) {
    const value = source['$feature/' + key];
    if (status === 'running' && typeof value === 'string' && variants.includes(value)) properties['$feature/' + key] = value;
  }
  return { uuid: event.uuid, event: event.event, timestamp: event.timestamp, properties };
}
