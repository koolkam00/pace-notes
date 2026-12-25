import type { CaptureResult, PostHog } from 'posthog-js';
import { ANALYTICS_CHANGED, ANALYTICS_HOSTS, ANALYTICS_PREFERENCE, CAMPAIGN, analyticsPath, continuesRunnerHandoff, noteRunnerHandoff, recordingBlocked, type AnalyticsEvents } from './analytics-policy';
import { activeVariants } from './experiment-runtime';

let loading: Promise<PostHog | null> | undefined;
let instance: PostHog | null = null;
let disabledForPage = false;
let lastPage: string | null = null;
// The recorder's first full snapshot is one long task, so it starts only once the page has loaded and gone idle.
let recorderReady = false;
let replayPolicy: typeof import('./replay-policy') | undefined;
const basePath = () => process.env.NEXT_PUBLIC_BASE_PATH || '';

export function browserRejectsAnalytics(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.doNotTrack === '1' || navigator.doNotTrack === 'yes' || (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
}

export function analyticsDisabled(): boolean {
  if (browserRejectsAnalytics()) return true;
  try {
    const stored = window.localStorage.getItem(ANALYTICS_PREFERENCE);
    if (stored !== null) return stored === 'true';
  } catch {}
  return disabledForPage;
}

export function analyticsConfigured(): boolean {
  return typeof window !== 'undefined' && process.env.NODE_ENV === 'production' && ANALYTICS_HOSTS.has(window.location.hostname)
    && !!process.env.NEXT_PUBLIC_POSTHOG_KEY && ['https://us.i.posthog.com', 'https://eu.i.posthog.com'].includes(process.env.NEXT_PUBLIC_POSTHOG_HOST || '');
}

export function setAnalyticsDisabled(disabled: boolean): void {
  disabledForPage = disabled;
  try { window.localStorage.setItem(ANALYTICS_PREFERENCE, String(disabled)); } catch {}
  lastPage = null;
  window.dispatchEvent(new Event(ANALYTICS_CHANGED));
}

// Session replay runs wherever analytics runs (production hosts, no Do Not Track, Global Privacy Control or opt-out),
// except on the runner-search pages (REPLAY_BLOCKED_PAGES), which show real runners' names and the visitor's search, and
// on a page opened from a runner's profile (its query holds that runner's times; see RUNNER_HANDOFF), including pages it
// leads to that keep a query (pageRecordable in lib/replay-policy.ts).
function recordingAllowed(): boolean {
  return !!replayPolicy && !analyticsDisabled() && replayPolicy.pageRecordable(window.location.pathname + window.location.search, basePath());
}

// The path a link (or Back or Forward) to a never-recorded page was followed from, while that page may still be being
// built. The recorder stays off, and does not start, until the address names another page (trackPage) or the visitor
// follows a link to a page that may be recorded instead (pauseRecordingBefore), which also ends a navigation left pending.
let leavingFrom: string | null = null;

// Starts or stops the recorder to match the current page and privacy choice; only a change calls the SDK.
function syncRecording(posthog: PostHog): void {
  try {
    const record = recorderReady && leavingFrom === null && recordingAllowed();
    if (record && posthog.config.disable_session_recording) posthog.startSessionRecording();
    else if (!record && !posthog.config.disable_session_recording) posthog.stopSessionRecording();
  } catch { /* Recording must never interrupt the page. */ }
}

/**
 * Stops the recorder at once when the visitor follows a link to a page that must not be recorded, before that page is
 * built: React sets up the next page's fields and inserts its markup before the address changes and trackPage runs, and
 * the recorder caught some of it (an rrweb input event, timestamped after the address changed, on /runners). What the
 * stopped recorder still hands over (its last throttled batch of mouse positions) is dropped as from a blocked page, and
 * a recorder not yet started stays off until the address moves on. A later link to a page that may be recorded replaces
 * a navigation still pending (a slow page the visitor gave up on, still on the old address), so the recorder follows
 * the address again once that click has been handled; trackPage does the same on the next page.
 */
export function pauseRecordingBefore(href: string): void {
  try {
    const url = new URL(href, window.location.href);
    if (url.origin !== window.location.origin) return;
    const value = url.pathname + url.search;
    const here = window.location.pathname + window.location.search;
    if (recordingBlocked(value, basePath()) || continuesRunnerHandoff(value)) {
      // Back or Forward has already put the blocked page's address in place, which keeps the recorder off by itself.
      if (value !== here) leavingFrom = window.location.pathname;
      if (!instance || instance.config.disable_session_recording) return;
      replayPolicy?.pauseReplay();
      instance.stopSessionRecording();
    } else if (leavingFrom !== null && !(url.hash && value === here)) { // A jump within the page leaves it pending.
      leavingFrom = null;
      setTimeout(() => { if (instance) syncRecording(instance); }, 0);
    }
  } catch { /* Recording must never interrupt the page. */ }
}

// Reading depth, kept by the site for each page view. posthog-js measures it too, but it keeps the tallest page it has
// seen since the last page view, and a client-side navigation lays out and scrolls the next page before that page view
// is sent, so a story read to the end and followed by a longer page counted as half read; and a page view sent before
// the SDK had loaded named the page after it as its previous page. So the page a view belongs to and how far down it
// was scrolled are measured here, only while the address is still that page's. before_send (withReading) puts them on
// the $pageview that follows, as they were when that page view started, and on $pageleave.
// `started` is when the page view began (a load's first, with the load itself, unless analytics was off until now) and
// `depth` how far down it has been scrolled: what page_read needs of it (lib/replay-policy.ts measureReading).
type Reading = { pathname: string; scrollY: number; scrollHeight: number; contentY: number; contentHeight: number; closed: boolean; started: number; readonly depth: number };
let reading: Reading | null = null;
let measuring = false;
// Whether analytics has been off since the last page view: nothing from before that, nor the time it was off, is reported.
let wasOff = false;
// When the page last came on screen, by the clock page_read uses: a tab opened in the background may be shown, or hidden
// and shown again, before the SDK that measures it has loaded.
let shownAt = 0;
const PREVIOUS_PAGE = 'pace_notes_previous_page';
function measure(): void {
  if (!reading || window.location.pathname !== reading.pathname) return;
  try {
    const root = document.documentElement;
    const y = Math.max(0, window.scrollY || root.scrollTop || 0);
    reading.scrollY = Math.max(reading.scrollY, y);
    reading.scrollHeight = Math.max(reading.scrollHeight, root.scrollHeight - root.clientHeight);
    reading.contentY = Math.max(reading.contentY, y + root.clientHeight);
    reading.contentHeight = Math.max(reading.contentHeight, root.scrollHeight);
  } catch { /* Measuring must never interrupt the page. */ }
}
// The SDK's own figures (posthog-js lib/src/page-view.js): the share of the scrollable height, 1 when the page does not scroll.
const share = (part: number, whole: number) => Math.ceil(whole) <= 1 ? 1 : Math.min(1, Math.max(0, Math.ceil(part) / Math.ceil(whole)));
const readingFigures = (page: Reading) => ({ $prev_pageview_pathname: page.pathname, $prev_pageview_max_scroll_percentage: share(page.scrollY, page.scrollHeight), $prev_pageview_max_content_percentage: share(page.contentY, page.contentHeight) });
function startReading(): Record<string, unknown> | null {
  if (!measuring && typeof window.addEventListener === 'function') {
    measuring = true;
    for (const type of ['scroll', 'resize']) window.addEventListener(type, measure, { passive: true });
    window.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') goingAway(); else shownAt = performance.now(); });
  }
  const previous = wasOff ? null : reading;
  reading = { pathname: window.location.pathname, scrollY: 0, scrollHeight: 0, contentY: 0, contentHeight: 0, closed: false, started: reading || wasOff ? performance.now() : 0,
    get depth() { return share(this.scrollY, this.scrollHeight); } };
  wasOff = false;
  measure();
  // A page view already closed by $pageleave (the tab went into the back/forward cache) is not reported twice.
  return previous && !previous.closed ? readingFigures(previous) : null;
}
function withReading(event: CaptureResult | null): CaptureResult | null {
  if (event?.event === '$pageview' && PREVIOUS_PAGE in event.properties) {
    const previous = event.properties[PREVIOUS_PAGE] as Record<string, unknown> | null;
    delete event.properties[PREVIOUS_PAGE];
    if (previous) Object.assign(event.properties, previous);
    else for (const key of Object.keys(event.properties)) if (key.startsWith('$prev_pageview_')) delete event.properties[key];
  } else if (event?.event === '$pageleave' && reading) {
    measure();
    Object.assign(event.properties, readingFigures(reading));
    reading.closed = true;
  }
  return event;
}

async function client(): Promise<PostHog | null> {
  if (!analyticsConfigured() || analyticsDisabled()) return null;
  if (!loading) {
    // The recorder and the replay policy (with the SDK options and the Web Vitals measurements) are bundled into these
    // lazily loaded chunks (disable_external_dependency_loading stops the SDK fetching them from PostHog's CDN), so none
    // of them enters the page's initial JavaScript.
    loading = Promise.all([import('posthog-js'), import('posthog-js/dist/posthog-recorder'), import('./replay-policy')]).then(([{ default: posthog }, , replay]) => {
      if (analyticsDisabled()) return null;
      const base = basePath();
      posthog.init(process.env.NEXT_PUBLIC_POSTHOG_KEY!, replay.posthogOptions(process.env.NEXT_PUBLIC_POSTHOG_HOST!, base, event => analyticsDisabled() ? null : replay.sanitizeEvent(withReading(event), base)));
      // Every event from this tab names the version of each running experiment it was shown (lib/experiment-runtime.ts).
      const variants = Object.entries(activeVariants());
      if (variants.length) posthog.register(Object.fromEntries(variants.map(([key, variant]) => ['$feature/' + key, variant])));
      replay.measureWebVitals(posthog);
      replay.measureReading(posthog, () => { measure(); return reading; }, shownAt);
      instance = posthog;
      replayPolicy = replay;
      // Recording starts only once the page has loaded and gone idle; the page or choice may have changed by then.
      replay.whenIdle(() => { recorderReady = true; syncRecording(posthog); });
      return posthog;
    }).catch(() => null);
  }
  const result = await loading;
  if (!result) loading = undefined;
  return result;
}

/**
 * `later`: properties known only a moment after the event, which keeps its own page and time while it waits for them (null:
 * it is not sent after all). The page may be closing by then, so it goes by beacon, which outlives it.
 */
async function send(event: keyof AnalyticsEvents | '$pageview', properties: Record<string, unknown>, later?: Promise<Record<string, unknown> | null>): Promise<void> {
  if (!analyticsConfigured() || analyticsDisabled()) return;
  const safeProperties = { ...properties, $current_url: 'https://splithappens.run' + analyticsPath(window.location.pathname, basePath()), $referrer: document.referrer };
  // Before the SDK has loaded, the moment it happened, not when loading finished: the first page view's time on page
  // starts here. After that the SDK's own time is the same moment, and an event without options joins the SDK's batch
  // (given any options, posthog-js sends it at once, one request each).
  const at = later ? { timestamp: new Date(), transport: 'sendBeacon' as const } : instance ? undefined : { timestamp: new Date() };
  try {
    const posthog = await client(), rest = later ? await later : {};
    if (posthog && rest && !analyticsDisabled()) posthog.capture(event, { ...safeProperties, ...rest }, at);
  } catch { /* Analytics must never interrupt a search, comparison or download. */ }
}

export function trackAnalytics<E extends keyof AnalyticsEvents>(event: E, properties: AnalyticsEvents[E]): void {
  void send(event, properties);
}

// Page views as the site counts them: each $pageview it sends starts one (a page opened or navigated to, a page restored
// from the back/forward cache, or analytics switched back on). What is sent at most once per page view (tool_used edit,
// section_viewed, each kind of site_error) keys on this number, not on the path, which a restored page keeps. It changes
// only in trackPage, which runs after the first render, so the server and that render both see 0.
let pageView = 0;
const pageViewListeners = new Set<() => void>();
/** The number of the page view now open: 0 until the first $pageview, then one more for each. */
export const currentPageView = (): number => pageView;
/** Calls `listener` as each page view starts; returns the function that stops it (useSyncExternalStore's subscribe). */
export function onPageView(listener: () => void): () => void {
  pageViewListeners.add(listener);
  return () => { pageViewListeners.delete(listener); };
}

// At most one report per kind of failure per page view, and five per page load (a page restored from the back/forward
// cache is a new page view but not a new load), so a loop of errors cannot flood the project. What fails while the page is
// not on screen, or as it is being left, is counted apart from what a visitor meets, and never takes its place.
const failures = new Set<string>();
let failureView = -1;
const failuresSent = { seen: 0, hidden: 0, exit: 0 };
// The apps' browsers on Android report script errors as they take a page down, while it still says it is on screen: all 16
// between October 21 and December 22, 2026 came 12 to 746 ms before the page was left, and nobody saw them (issue #106).
// So a failure waits this long to learn whether the page was going.
const GOING_MS = 1000;
const waiting = new Set<(gone: boolean) => void>();
const goingAway = () => { waiting.forEach(tell => tell(true)); waiting.clear(); };
/**
 * A failure, by its kind only: never its message, stack, address or the data involved. `phase` says whether the page was
 * still loading, in use, not on screen (`hidden`: another tab or app), or on its way out (`exit`: it left the screen within
 * a second, or had already been left). `file` is the address of the script it came from, read here only to say whose it was
 * (`source`): the site's own, one written into the page (its own address, which is also what a script an app injects gets),
 * another site's or an extension's, or none named. `met`: the visitor has already seen what it did, so nothing is waited for.
 */
export function trackFailure(category: AnalyticsEvents['site_error']['category'], file?: string, met = false): void {
  if (typeof window === 'undefined') return;
  const place = document.visibilityState === 'hidden' ? 'hidden' : 'seen';
  if (failureView !== pageView) { failureView = pageView; failures.clear(); }
  const hasRoom = (as: keyof typeof failuresSent) => {
    if (failures.has(as + category) || failuresSent[as] >= 5) return false;
    failures.add(as + category);
    failuresSent[as]++;
    return true;
  };
  if (!hasRoom(place)) return;
  const at = performance.now(), phase = place === 'hidden' ? 'hidden' : document.readyState === 'complete' ? 'use' : 'load';
  const gone = new Promise<boolean>(tell => { if (met) tell(false); else if (leftPage) tell(true); else { waiting.add(tell); setTimeout(tell, GOING_MS, false); } });
  void send('site_error', { category, ...(file === undefined ? {} : { source: scriptSource(file) }) }, gone.then(left => {
    // A hidden page's timers run late, so the time is checked too.
    if (!left || performance.now() - at > GOING_MS) return { phase };
    // Nobody saw it, so it gives its place back to one a visitor meets on this page later.
    failures.delete(place + category);
    failuresSent[place]--;
    return hasRoom('exit') ? { phase: 'exit' } : null;
  }));
}
const scriptSource = (file: string): AnalyticsEvents['site_error']['source'] => {
  const at = /[a-z][a-z-]*:\/\/[^\s)]+/i.exec(file)?.[0];
  if (!at) return 'none';
  return !at.startsWith(window.location.origin + '/') ? 'other' : at.includes('/_next/') ? 'own' : 'inline';
};
// Between pagehide and pageshow the page is gone or on its way out, though it may still say it is visible.
let leftPage = false;
export const pageLeft = (left: boolean): void => { leftPage = left; if (left) goingAway(); };

// The owner's own Instagram links carry fixed utm_* tags. They are read once, from the address the tab opened with, and
// sent with its first page view only when every tag in it is one of CAMPAIGN's values. Every utm_* is then removed from
// the address, with analytics on or off, so a copied tool link or a tool's own query never carries them on.
let campaign: Record<string, string> | undefined;
function readCampaign(): Record<string, string> {
  const tags: Record<string, string> = {};
  try {
    const params = new URLSearchParams(window.location.search);
    for (const key of new Set(params.keys())) {
      if (!key.startsWith('utm_')) continue;
      const values = params.getAll(key), allowed = CAMPAIGN[key as keyof typeof CAMPAIGN];
      if (!allowed || values.length !== 1 || !allowed.includes(values[0])) return {};
      tags[key] = values[0];
    }
  } catch { return {}; }
  return tags;
}
const queryKey = (part: string) => { const key = part.split('=')[0].replace(/\+/g, ' '); try { return decodeURIComponent(key); } catch { return key; } };
function removeCampaign(): void {
  if (!/utm_/i.test(window.location.search)) return;
  // In a later task, after a tool has written its inputs to the address as it mounts; the rest of the query stays as written.
  setTimeout(() => {
    try {
      const { pathname, search, hash } = window.location;
      const kept = search.slice(1).split('&').filter(part => part && !queryKey(part).startsWith('utm_'));
      const next = pathname + (kept.length ? '?' + kept.join('&') : '') + (hash || '');
      if (next !== pathname + search + (hash || '')) window.history.replaceState(window.history.state, '', next);
    } catch { /* The address keeps its tags; analytics never sends them anyway. */ }
  }, 0);
}

export function trackPage(pathname: string): void {
  if (campaign === undefined) campaign = readCampaign();
  removeCampaign();
  // A runner handoff is noted as the page opens, before the SDK or the recorder is ready (see noteRunnerHandoff).
  if (analyticsConfigured() && !analyticsDisabled()) noteRunnerHandoff(window.location.pathname + window.location.search);
  // Navigation and privacy changes also start or stop the recorder: it stops before a blocked page's view is sent.
  if (leavingFrom !== null && window.location.pathname !== leavingFrom) leavingFrom = null;
  if (instance) syncRecording(instance);
  // Switched off here or in another tab: switched on again, the page still open starts a new page view, with nothing from before.
  if (!analyticsConfigured() || analyticsDisabled()) { wasOff = true; lastPage = null; return; }
  // Filters and unit changes update the URL but are not additional page views.
  if (pathname === lastPage) return;
  lastPage = pathname;
  pageView++;
  void send('$pageview', { ...campaign, [PREVIOUS_PAGE]: startReading() });
  campaign = {};
  for (const listener of pageViewListeners) listener();
}

/**
 * A page restored from the back/forward cache is a new page view (its last one was closed by $pageleave as it left), so
 * what is sent once per page view can be sent once more; the page's own state, a feedback answer included, is kept.
 */
export function trackRestoredPage(): void {
  lastPage = null;
  leavingFrom = null;
  trackPage(window.location.pathname);
}
