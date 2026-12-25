'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { currentPageView, pageLeft, pauseRecordingBefore, trackAnalytics, trackFailure, trackPage, trackRestoredPage } from '@/lib/analytics';
import { ANALYTICS_CHANGED, downloadDestination, type AnalyticsEvents } from '@/lib/analytics-policy';
import { chunkLoadFailed, reloadedAfterChunkError } from '@/lib/chunk-reload';

// Where a tool's own controls are: its workspace, and any it keeps outside it, marked data-tool-controls (the pace
// calculator's view switch and pace chart, the course chooser's list). Pressing a button that only moves the page,
// prints or copies the link is not an edit: the copy-link and print bar (.share-bar) and buttons marked data-not-edit.
const TOOL_CONTROLS = '.tool-workspace, [data-tool-controls]';
const NOT_EDITS = '.share-bar, [data-not-edit]';

type Place = AnalyticsEvents['link_followed']['link_from'];
// The parts of a page a link can stand in, the innermost first (the menu is inside the header, the feedback strip inside
// the page's end); after them, the marked section around the link (data-track-section), or the page itself.
const PLACES: readonly [string, Place][] = [['.menu-sheet', 'menu'], ['.site-header', 'header'], ['.site-footer', 'footer'], ['.page-feedback', 'feedback'],
  ['.runner-nomatch-next', 'no_match'], ['.chapter-end, .end-strip, .chart-pager, .doors', 'next']];
const linkPlace = (link: Element) => PLACES.find(([part]) => link.closest(part))?.[1]
  ?? ((link.closest<HTMLElement>('[data-track-section]')?.dataset.trackSection ?? 'page') as Place);

type Part = AnalyticsEvents['part_used']['part'];
// The interactive parts of a page, by the controls a visitor works (part_used). verify-analytics finds every class here
// in the components, so one renamed there cannot stop being counted unnoticed.
const PARTS: readonly [string, Part][] = [['.scrub-area, .cframe-walk .cframe-plot, .cprof, .readout-steps button', 'chart'],
  ['.home-replay-pp, .replay-play, .replay-range, .replay-canvas, .replay-pickers button', 'replay'], ['.frame-act', 'table'],
  ['.linked-picker select, .mark-pick select, .viz-lens-control button, .weather-tabs .seg button, .course-sort-bar button, .chart-filter input, .miy-chip', 'choice'],
  ['.guess button:not(.guess-skip), .guess input, .ntc-option', 'guess'], ['.which-grid input', 'own_splits'],
  ['.race-finder input, .race-finder-all, .half-races-all input, .half-races-browse', 'race_finder'], ['.course-toc-tab', 'contents'],
  ['summary', 'fold'], ['.nav-toggle', 'menu']];

/** link_followed: where the link stood and the page it leads to, never its query. A link within the page is not one. */
function followed(from: Element, href: string) {
  try {
    const url = new URL(href, window.location.href);
    const to = url.protocol === 'mailto:' ? 'email' : url.origin === window.location.origin ? url.pathname : 'external';
    if (to !== window.location.pathname) trackAnalytics('link_followed', { link_from: linkPlace(from), link_to: to });
  } catch { /* An address the browser cannot read leads nowhere. */ }
}

export default function SiteAnalytics() {
  const pathname = usePathname();
  // Each navigation also stops session replay on the runner-search pages and resumes it after them (lib/analytics.ts).
  useEffect(() => { trackPage(pathname); }, [pathname]);
  // The first change a visitor makes in a tool on each page view (currentPageView, so a page restored from the
  // back/forward cache counts again): typing, choosing or pressing one of its buttons. Only that it happened is sent,
  // never which field or what was entered. Copying the link and printing are counted as their own actions instead.
  useEffect(() => {
    let edited = -1; // the page view whose first edit was counted
    const edit = (event: Event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (edited === currentPageView() || !target?.closest(TOOL_CONTROLS) || target.closest(NOT_EDITS)) return;
      if (event.type === 'click' && !target.closest('button')) return;
      edited = currentPageView();
      trackAnalytics('tool_used', { action: 'edit' });
    };
    for (const type of ['input', 'change', 'click']) document.addEventListener(type, edit, true);
    return () => { for (const type of ['input', 'change', 'click']) document.removeEventListener(type, edit, true); };
  }, []);
  // The first use of each interactive part on each page view: a press, a field changed, and on a chart also its keys and
  // a finger's drag, which makes no click. A scroll that starts on a chart is cancelled, not lifted, so it is no use of
  // it, and neither is a mouse passing over it.
  useEffect(() => {
    let view = -1, used = new Set<Part>();
    const use = (event: Event) => {
      const target = event.isTrusted && event.target instanceof Element ? event.target : null;
      const part = target && PARTS.find(([controls]) => target.closest(controls))?.[1];
      if (!part || (event.type === 'click' && target.closest('input, select'))) return;
      if (event.type === 'pointerup' && (part !== 'chart' || (event as PointerEvent).pointerType === 'mouse')) return;
      if (event.type === 'keydown' && (part !== 'chart' || !/^(?:Arrow|Page|Home|End)/.test((event as KeyboardEvent).key))) return;
      if (view !== currentPageView()) { view = currentPageView(); used = new Set(); }
      if (used.has(part)) return;
      used.add(part);
      trackAnalytics('part_used', { part });
    };
    for (const type of ['click', 'input', 'pointerup', 'keydown']) document.addEventListener(type, use, true);
    return () => { for (const type of ['click', 'input', 'pointerup', 'keydown']) document.removeEventListener(type, use, true); };
  }, []);
  useEffect(() => {
    // An opt-out here or in another tab stops the recorder as well as events.
    const changed = () => trackPage(window.location.pathname);
    // A link pressed: a data file counts as its download, any other as followed (a picture's own save link is neither).
    const clicked = (event: MouseEvent) => {
      if (event.button !== 0 && event.button !== 1) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
      if (!link) return;
      const destination = downloadDestination(link.href);
      if (destination) trackAnalytics('data_download_clicked', { destination });
      else if (!link.hasAttribute('download')) followed(link, link.href);
    };
    // A form that opens another page (the home page's course and goal) or an email draft is a way on like a link; only
    // the address it is sent to is read, never a field. One the page stopped (a goal it cannot read) went nowhere; the
    // email form is always stopped, because the page opens the draft itself. A form with no address stays on its page.
    const submitted = (event: Event) => {
      const form = event.target as HTMLFormElement;
      if (!event.defaultPrevented || form.action.startsWith('mailto:')) followed(form, form.action);
    };
    // Following a link (or going back) to a page that is never recorded stops the recorder before that page is built.
    const leaving = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
      if (link && (!link.target || link.target === '_self')) pauseRecordingBefore(link.href);
    };
    const returned = () => pauseRecordingBefore(window.location.href);
    const printed = () => { if (document.querySelector(`${TOOL_CONTROLS}, .tool-share`)) trackAnalytics('tool_used', { action: 'print' }); };
    // Failures by kind only. An error's message is read only to tell a file that failed to load from other errors, and its
    // file's address (or a rejection's stack) only to say whose script it was.
    const failed = (event: Event) => {
      const target = event.target;
      if (target instanceof HTMLScriptElement || target instanceof HTMLLinkElement) {
        if ((target instanceof HTMLScriptElement ? target.src : target.href).includes('/_next/')) trackFailure('chunk_load');
        return;
      }
      if (target instanceof Element) return; // An image or another resource: not a page failure.
      const { filename } = event as ErrorEvent;
      if (chunkLoadFailed(event as ErrorEvent)) trackFailure('chunk_load'); else trackFailure('js_error', filename);
    };
    const rejected = (event: PromiseRejectionEvent) => {
      const stack = String((event.reason as Error | null)?.stack);
      if (chunkLoadFailed(event.reason)) trackFailure('chunk_load'); else trackFailure('unhandled_rejection', stack);
    };
    // Back from another site to a page kept in the back/forward cache: a new page view (the SDK sent $pageleave as it
    // left), so the edit above, section views and failures count again; the page keeps its state, feedback included.
    const restored = (event: PageTransitionEvent) => { pageLeft(false); if (event.persisted) trackRestoredPage(); };
    const gone = () => pageLeft(true);
    // A file that failed to load reloads the page (lib/chunk-reload.ts), usually before this listener exists: the page
    // it reloads into reports that failure, which the visitor has already met.
    if (reloadedAfterChunkError()) trackFailure('chunk_load', undefined, true);
    window.addEventListener(ANALYTICS_CHANGED, changed);
    window.addEventListener('storage', changed);
    window.addEventListener('beforeprint', printed);
    window.addEventListener('error', failed, true);
    window.addEventListener('unhandledrejection', rejected);
    window.addEventListener('pageshow', restored);
    window.addEventListener('pagehide', gone, true);
    // In the capture phase, while the address is still the page the link stands on.
    document.addEventListener('click', clicked, true);
    document.addEventListener('auxclick', clicked, true);
    document.addEventListener('submit', submitted);
    document.addEventListener('click', leaving, true);
    window.addEventListener('popstate', returned);
    return () => {
      window.removeEventListener(ANALYTICS_CHANGED, changed);
      window.removeEventListener('storage', changed);
      window.removeEventListener('beforeprint', printed);
      window.removeEventListener('error', failed, true);
      window.removeEventListener('unhandledrejection', rejected);
      window.removeEventListener('pageshow', restored);
      window.removeEventListener('pagehide', gone, true);
      document.removeEventListener('click', clicked, true);
      document.removeEventListener('auxclick', clicked, true);
      document.removeEventListener('submit', submitted);
      document.removeEventListener('click', leaving, true);
      window.removeEventListener('popstate', returned);
    };
  }, []);
  return null;
}
