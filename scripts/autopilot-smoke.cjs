#!/usr/bin/env node
/**
 * Does the live site (or a preview) work? Opens its pages in Chromium, reads its search metadata, and says what is wrong
 * (docs/AUTOPILOT.md). The merge workflow runs it on the preview, on the live site before a merge and again after it.
 *
 *   node scripts/autopilot-smoke.cjs --base https://splithappens.run                    every sitemap page and the search checks
 *   node scripts/autopilot-smoke.cjs --base https://<preview>.vercel.app --expect-sha <sha> --json site.json
 *   node scripts/autopilot-smoke.cjs --base https://splithappens.run --quick            key pages only, no search checks
 *
 *   --quick            a fixed list of key pages instead of the whole sitemap, and no search checks
 *   --expect-sha <sha> fail unless <base>/version.json (scripts/write-version.cjs) names this commit, read before
 *                      everything else and again after it. On a preview (*.vercel.app, one address per deployment)
 *                      another commit is a failure. On any other address (production), where a later deploy can replace
 *                      it, another commit at either reading means the run could not check this commit: exit 3 whatever
 *                      else failed, because what was seen may belong to the other commit
 *   --json <file>      write every result to <file>; stdout gets a short summary
 *   --tabs <n>         pages open at once, 1 to 64 (16)
 *   --self-test        the exit codes and the third-party tripwire against a stand-in browser and site (no network)
 *
 * Each page opens at 390×844 (mobile); / and /tools also at 1366×900, and is scrolled to the bottom in steps (so
 * lazy images and anything loaded on scroll are requested too) and watched for at least 5 seconds from the start of
 * its navigation (so an error a few seconds after hydration is seen) before it is read. A check fails when the final HTTP
 * status is not 200, the page throws (pageerror), Next.js shows "Application error", there is no visible <h1>, an
 * error page is on screen (the heading from app/error.tsx or app/global-error.tsx when they exist, or any element
 * marked data-error-boundary), or a request to the site itself (a script, stylesheet or data file) answers 400 or
 * more. The quick list is opened again as Safari before 16.4 behaves (constructing a RegExp with lookbehind throws
 * SyntaxError), with the same checks.
 *
 * The search checks are scripts/verify-seo-live.cjs (redirects, robots.txt, the sitemap's addresses, headers), run beside
 * the pages. Each one that fails twice, minutes apart, is a failure here too ("search: <check>"), and one that never got an
 * answer counts as something the run could not check.
 *
 * One hiccup of the network must not undo a good change. A check whose load failed for a network reason (navigation failed, the
 * tab crashed, a request to the site failed or answered 400 or more) is loaded again at once in a fresh context. When that
 * fails for a network reason too, it is opened once more in a new browser three minutes after the last page (at once on
 * this machine), and counts only if that fails as well. A page error, a crash screen or a missing heading with no network
 * cause is the page's own and counts at once, so an error that shows on some loads only is not hidden by a clean second
 * one. A page the site refused to show (403 or 429) could not be checked: that says nothing about the page.
 *
 * Every request, in every browser context (each check, its second load and each lab run below), is routed: the base
 * origin is allowed, *.posthog.com is aborted and counted (expected on production, never a failure; posthog-js also
 * ignores headless browsers, so nothing reaches analytics), on *.vercel.app previews Vercel's own toolbar (vercel.live)
 * is aborted and counted the same way, and any other host is aborted and fails the run (a privacy tripwire), with the
 * host and page printed. The home page is then loaded three times at 390 px with 4× CPU throttling and a 1.6 Mbps /
 * 150 ms network to report LCP, CLS and total blocking time; only a median CLS above 0.25 fails (no finished lab run is
 * a warning). sitemap.xml and version.json are asked for up to five times in a minute.
 *
 * Exit 0 when every check passes, 1 when a page or check failed, 3 when the run could not finish: the browser did not
 * start, or sitemap.xml, version.json, the search checks or a page got no answer, and nothing failed; or production served
 * another commit before or after, whatever else failed. The merge workflow then tries again or reports it, rather than
 * blaming the change. Exit 2: the command line is wrong.
 *
 * Needs Playwright with Chromium (npm ci, then npx playwright install chromium) and network access. Node's fetch
 * (sitemap, version.json) does not read HTTPS_PROXY by itself; behind a proxy run with NODE_USE_ENV_PROXY=1.
 */
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
require('./lib/chromium.cjs');

const ROOT = path.join(__dirname, '..');
// Nearly all of a check is the five-second watch, so many pages can be open at once. Measured on four processors on
// December 26, 2026 (226 pages, 255 checks, every one passing): 144 seconds with 12 tabs, 100 with 20.
const TABS = 16;
const NAV_TIMEOUT_MS = 45000;
const SETTLE_MS = 1500;
const OBSERVE_MS = 5000; // the least time a page is watched from the start of its navigation, so late errors show
const SCROLL_STEPS = 30;
const FETCH_ATTEMPTS = 5;
const VERSION_READS = 3;
const SECOND_LOOK_MS = 180000; // from the last page until the ones that failed for a network reason are opened again
const SECOND_LOOK_MOST = 16; // a site that is down is down: beyond this many, opening more of them again tells nothing new
const PERF_RUNS = 3;
const CLS_LIMIT = 0.25;
const MOBILE = { name: 'mobile', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const DESKTOP = { name: 'desktop', viewport: { width: 1366, height: 900 } };
const DESKTOP_TOO = new Set(['/', '/tools']);
const QUICK_ROUTES = ['/', '/stories', '<story>', '/tools', '<tools>', '/analyses', '/analyses/pacing-pattern', '/runners', '/courses', '<course>', '/charts', '<chart>', '/about', '/privacy', '/request-analysis', '/methodology'];
const POSTHOG_HOST = /(^|\.)posthog\.com$/i;
// Vercel adds its toolbar (vercel.live/_next-live/feedback/feedback.js) to preview deployments; it is not site code.
const PREVIEW_TOOLBAR_HOST = /^vercel\.live$/i;
const PREVIEW_HOST = /\.vercel\.app$/i;
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])$/;
const REFUSED = [403, 429]; // the site's guard against robots, not the page: a static page never answers either
const NEXT_CRASH = 'Application error: a client-side exception has occurred';

function loadPlaywright() {
  try {
    return require('playwright');
  } catch (error) {
    const fallback = '/opt/node-tools/node_modules/playwright';
    if (fs.existsSync(fallback)) return require(fallback);
    throw new Error(`Playwright is not installed (${error.message.split('\n')[0]}). Run npm ci, then npx playwright install chromium.`);
  }
}

/** Headings of the site's own error pages, read from the source so the check follows any rewording. */
function errorHeadings() {
  const headings = [];
  for (const file of ['app/error.tsx', 'app/global-error.tsx']) {
    let source;
    try { source = fs.readFileSync(path.join(ROOT, file), 'utf8'); } catch { continue; }
    for (const match of source.matchAll(/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/g)) {
      const text = match[1]
        .replace(/\{\s*([`'"])([\s\S]*?)\1\s*\}/g, '$2')
        .replace(/<[^>]+>/g, '')
        .replace(/&apos;|&#39;|&rsquo;/g, "'")
        .replace(/\s+/g, ' ')
        .trim();
      if (text && !/[{}]/.test(text) && !headings.includes(text)) headings.push(text);
    }
  }
  return headings;
}

// Runs in the page before any of its scripts: Safari < 16.4 throws SyntaxError when a RegExp with lookbehind is built.
function oldSafariInit() {
  window.__smokeLookbehind = 0;
  const Native = RegExp;
  const check = (list) => {
    const source = list[0] instanceof Native ? list[0].source : String(list[0]);
    if (/\(\?<[=!]/.test(source)) { window.__smokeLookbehind += 1; throw new SyntaxError('Invalid regular expression: invalid group specifier name'); }
  };
  window.RegExp = new Proxy(Native, {
    construct(target, list, newTarget) { check(list); return Reflect.construct(target, list, newTarget); },
    apply(target, self, list) { check(list); return Reflect.apply(target, self, list); },
  });
}

// Runs in the page before any of its scripts: LCP, CLS (largest session window) and long tasks for the lab run.
function perfInit() {
  const perf = { lcp: null, cls: 0, longTasks: [] };
  window.__smokePerf = perf;
  const observe = (type, onEntry) => { try { new PerformanceObserver((list) => list.getEntries().forEach(onEntry)).observe({ type, buffered: true }); } catch { /* unsupported entry type */ } };
  observe('largest-contentful-paint', (entry) => { perf.lcp = entry.renderTime || entry.loadTime || entry.startTime; });
  let windowValue = 0;
  let first = 0;
  let last = 0;
  observe('layout-shift', (entry) => {
    if (entry.hadRecentInput) return;
    if (windowValue && entry.startTime - last < 1000 && entry.startTime - first < 5000) windowValue += entry.value;
    else { windowValue = entry.value; first = entry.startTime; }
    last = entry.startTime;
    perf.cls = Math.max(perf.cls, windowValue);
  });
  observe('longtask', (entry) => { perf.longTasks.push([entry.startTime, entry.duration]); });
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const firstLine = (error) => String((error && error.message) || error).split('\n')[0].slice(0, 200);
/** GET with up to five attempts in a minute for network errors, 5xx, 403 and 429; any other answer is final. */
async function fetchText(url, deps) {
  for (let attempt = 1; ; attempt += 1) {
    let retry;
    try {
      const response = await deps.fetch(url, { headers: { 'user-agent': 'pace-notes-autopilot-smoke/1 (+https://splithappens.run)', 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(30000) });
      if (response.ok) return await response.text();
      retry = response.status >= 500 || REFUSED.includes(response.status);
      if (!retry || attempt >= FETCH_ATTEMPTS) throw Object.assign(new Error(`${url} answered ${response.status}`), { final: true });
    } catch (error) {
      if (error.final || attempt >= FETCH_ATTEMPTS) throw error;
    }
    await deps.pause(attempt * 5000);
  }
}

/** <base>/version.json, read again while it names another commit than `expected` (an edge cache catching up): three reads at most, 10 s apart. */
async function servedVersion(base, expected, deps) {
  let version = null;
  for (let attempt = 1; attempt <= VERSION_READS; attempt += 1) {
    if (attempt > 1) await deps.pause(10000);
    version = JSON.parse(await fetchText(`${base}/version.json?cb=${Date.now()}-${attempt}`, deps));
    if (!version || typeof version !== 'object') throw new Error('is not a JSON object');
    if (version.sha === expected) break;
  }
  return version;
}

/**
 * scripts/verify-seo-live.cjs against `base`, as a process of its own: its results, or null when it left none. Never
 * throws: a search check that could not run is something the run could not check, not a broken site.
 */
function runSearchChecks(base) {
  const file = path.join(os.tmpdir(), `autopilot-search-${process.pid}-${Date.now()}.json`);
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(__dirname, 'verify-seo-live.cjs'), '--base', base, '--json', file], { cwd: ROOT, stdio: 'ignore', timeout: 5 * 60000 });
    const done = () => {
      let results = null;
      try { results = JSON.parse(fs.readFileSync(file, 'utf8')).results; } catch { /* it did not get as far as writing them */ }
      fs.rmSync(file, { force: true });
      resolve(Array.isArray(results) ? results : null);
    };
    child.on('error', done);
    child.on('exit', done);
  });
}

async function sitemapPaths(base, deps) {
  const xml = await fetchText(`${base}/sitemap.xml`, deps);
  const paths = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => {
    try { return new URL(m[1]).pathname.replace(/\/$/, '') || '/'; } catch { return null; }
  }).filter(Boolean);
  if (!paths.length) throw new Error(`${base}/sitemap.xml lists no URLs`);
  return [...new Set(paths)];
}

const median = (values) => {
  const sorted = values.filter((v) => typeof v === 'number').sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

async function main(argv, deps) {
  const option = (name) => { const at = argv.indexOf(name); return at >= 0 ? argv[at + 1] : undefined; };
  const BASE_ARG = option('--base');
  const QUICK = argv.includes('--quick');
  const JSON_FILE = option('--json');
  const EXPECT_SHA = option('--expect-sha');
  const tabs = argv.includes('--tabs') ? Number(option('--tabs')) : TABS;
  const unknown = argv.filter((a) => a.startsWith('--') && !['--base', '--quick', '--json', '--expect-sha', '--tabs'].includes(a));
  if (!BASE_ARG || !Number.isInteger(tabs) || tabs < 1 || tabs > 64 || unknown.length) {
    console.error(`${unknown.length ? `autopilot-smoke: unknown option ${unknown.join(', ')}\n` : ''}Usage: node scripts/autopilot-smoke.cjs --base <url> [--quick] [--json <file>] [--expect-sha <sha>] [--tabs <1 to 64>] | --self-test`);
    return 2;
  }
  const base = new URL(BASE_ARG).origin;
  const started = Date.now();
  const failures = [];
  const warnings = [];
  // infrastructure: the run could not check something (exit 3 if nothing else failed), as opposed to a page that failed.
  // otherCommit: production served another commit, so nothing the run saw is about this one (exit 3 whatever else failed).
  const fail = (where, message, { infrastructure = false, otherCommit = false } = {}) => failures.push({ where, message, ...(infrastructure ? { infrastructure } : {}), ...(otherCommit ? { otherCommit } : {}) });
  const preview = PREVIEW_HOST.test(new URL(base).hostname);
  const local = LOCAL_HOST.test(new URL(base).hostname);
  const report = { base, mode: QUICK ? 'quick' : 'full', startedAt: new Date(started).toISOString(), expectSha: EXPECT_SHA || null, version: null, versionAfter: null, routes: [], checks: [], search: null, perf: null, posthogRequests: 0, previewToolbarRequests: 0, thirdParty: [], failures, warnings, durationMs: 0 };

  // A preview's address belongs to one deployment, so another commit there is a failure. Production can move on to
  // another commit (a later merge, a deploy or rollback by hand) before the pages are checked or while they are, and
  // then a page that fails may be the other commit's: the run could not check this one, whatever the pages showed.
  // So version.json is read before anything else and again after everything (the pages, the search checks, the lab runs).
  let versionReadAfter = false;
  async function checkVersion(when) {
    const where = when ? `version.json (${when})` : 'version.json';
    try {
      const version = await servedVersion(base, EXPECT_SHA, deps);
      if (version.sha !== EXPECT_SHA) fail(where, `serves commit ${version.sha}, expected ${EXPECT_SHA}`, preview ? {} : { infrastructure: true, otherCommit: true });
      return version;
    } catch (error) {
      fail(where, `could not be read: ${error.message}`, { infrastructure: true });
      return null;
    }
  }
  if (EXPECT_SHA) report.version = await checkVersion('');

  let sitemap = [];
  try { sitemap = await sitemapPaths(base, deps); } catch (error) { fail('sitemap.xml', `could not be read: ${error.message}`, { infrastructure: true }); }
  const first = (pattern) => sitemap.find((p) => pattern.test(p));
  const quick = [];
  for (const route of QUICK_ROUTES) {
    if (route === '<story>') { const p = first(/^\/stories\/[^/]+$/); if (p) quick.push(p); else if (sitemap.length) fail('sitemap.xml', 'lists no story page'); }
    else if (route === '<course>') { const p = first(/^\/courses\/[^/]+$/); if (p) quick.push(p); else if (sitemap.length) fail('sitemap.xml', 'lists no course page'); }
    else if (route === '<chart>') { const p = first(/^\/charts\/\d+$/); if (p) quick.push(p); else if (sitemap.length) fail('sitemap.xml', 'lists no chart page'); }
    else if (route === '<tools>') quick.push(...sitemap.filter((p) => /^\/tools\/[^/]+$/.test(p)));
    else quick.push(route);
  }
  const routes = QUICK ? [...new Set(quick)] : [...new Set([...sitemap, ...quick])];
  report.routes = routes;

  const tasks = [];
  for (const route of routes) {
    tasks.push({ route, device: MOBILE, oldSafari: false });
    if (DESKTOP_TOO.has(route)) tasks.push({ route, device: DESKTOP, oldSafari: false });
  }
  for (const route of [...new Set(quick)]) tasks.push({ route, device: MOBILE, oldSafari: true });

  const thirdParty = new Map();
  const labRequests = { posthog: 0, toolbar: 0 }; // PostHog and preview-toolbar requests of the home-page lab runs
  /**
   * Writes the JSON and the summary. Exit 1 on any failure; 3 when only problems with the run itself (infrastructure)
   * stopped it, or when production served another commit, whatever else failed.
   */
  function finish() {
    const otherCommit = failures.find((f) => f.otherCommit);
    const incomplete = Boolean(otherCommit) || (failures.length > 0 && failures.every((f) => f.infrastructure));
    report.posthogRequests = report.checks.reduce((sum, c) => sum + c.posthog, 0) + labRequests.posthog;
    report.previewToolbarRequests = report.checks.reduce((sum, c) => sum + c.previewToolbar, 0) + labRequests.toolbar;
    report.thirdParty = [...thirdParty].map(([host, pages]) => ({ host, pages: [...pages] }));
    report.durationMs = Date.now() - started;
    report.ok = failures.length === 0;
    if (JSON_FILE) fs.writeFileSync(JSON_FILE, `${JSON.stringify(report, null, 2)}\n`);

    const passed = report.checks.filter((c) => c.ok).length;
    const oldSafari = report.checks.filter((c) => c.oldSafari);
    const retried = report.checks.filter((c) => c.ok && c.attempts > 1);
    const seconds = (ms) => `${(ms / 1000).toFixed(1)} s`;
    const m = report.perf ? report.perf.median : null;
    const labRuns = report.perf ? report.perf.runs.filter((r) => !r.error).length : 0;
    const commit = (version) => (version ? `commit ${String(version.sha).slice(0, 12)}` : 'unreadable');
    const lines = [
      `autopilot-smoke: ${base} (${report.mode}: ${routes.length} pages, ${report.checks.length} checks, ${seconds(report.durationMs)})`,
      EXPECT_SHA ? `version.json: ${commit(report.version)}${versionReadAfter ? ` before the pages, ${commit(report.versionAfter)} after them` : ''} (expected ${EXPECT_SHA.slice(0, 12)})` : 'version.json: not checked (no --expect-sha)',
      `Pages: ${passed} of ${report.checks.length} checks passed; old Safari: ${oldSafari.filter((c) => c.ok).length} of ${oldSafari.length}${retried.length ? `; ${retried.length} passed only when opened again: ${retried.slice(0, 5).map((c) => `${c.route} [${c.device}${c.oldSafari ? ', old Safari' : ''}] (${c.firstAttemptProblems[0]})`).join('; ')}` : ''}`,
      `Search checks: ${QUICK ? 'not part of a quick run' : report.search ? `${report.search.checked - report.search.failed} of ${report.search.checked} passed${report.search.skipped ? `, ${report.search.skipped} skipped (only production can answer them)` : ''}` : 'did not finish'}`,
      `PostHog requests aborted: ${report.posthogRequests}${report.posthogRequests ? ' (expected on production; never sent)' : ''}${preview ? `; Vercel preview toolbar requests aborted: ${report.previewToolbarRequests}` : ''}`,
      `Third-party requests: ${report.thirdParty.length ? report.thirdParty.map((t) => `${t.host} on ${t.pages.slice(0, 3).join(', ')}`).join('; ') : 'none'}`,
      !report.perf ? 'Home lab: not run' : m ? `Home lab (390 px, 4x CPU, 1.6 Mbps / 150 ms, median of ${labRuns}): LCP ${seconds(m.lcpMs || 0)}, CLS ${m.cls.toFixed(3)}, TBT ${Math.round(m.tbtMs)} ms` : 'Home lab: no run finished',
    ];
    for (const w of warnings) lines.push(`Warning: ${w.where}: ${w.message}`);
    const listed = failures.slice(0, 40).map((f) => `  ${f.where}: ${f.message}`);
    if (failures.length > 40) listed.push(`  … and ${failures.length - 40} more${JSON_FILE ? ` (see ${JSON_FILE})` : ''}`);
    if (otherCommit) {
      const others = failures.length - 1;
      lines.push(`COULD NOT FINISH: production is serving another commit (${otherCommit.where}: ${otherCommit.message}), so this run cannot tell whether ${EXPECT_SHA.slice(0, 12)} works${others ? `; the ${others} other problem${others === 1 ? '' : 's'} listed may be the other commit's` : ''}`);
      lines.push(...listed);
    } else if (incomplete) {
      lines.push(`COULD NOT FINISH: ${failures.length} problem${failures.length === 1 ? '' : 's'} with the run itself, none with the pages checked`);
      for (const f of failures) lines.push(`  ${f.where}: ${f.message}`);
    } else if (failures.length) {
      lines.push(`FAIL: ${failures.length} problem${failures.length === 1 ? '' : 's'}`, ...listed);
    } else lines.push('PASS');
    deps.log(lines.join('\n'));
    if (deps.env.GITHUB_STEP_SUMMARY) {
      const verdict = otherCommit ? 'Could not finish: production is serving another commit' : incomplete ? 'Could not finish' : failures.length ? `Failed: ${failures.length} problem${failures.length === 1 ? '' : 's'}` : 'Passed';
      const summary = [`### Smoke test: ${base} (${report.mode})`, '', `**${verdict}**`, '', ...lines.slice(1, 7).map((l) => `- ${l}`)];
      if (failures.length) summary.push('', ...failures.slice(0, 20).map((f) => `- \`${f.where}\`: ${f.message.replace(/\|/g, '\\|')}`));
      fs.appendFileSync(deps.env.GITHUB_STEP_SUMMARY, `${summary.join('\n')}\n\n`);
    }
    return incomplete ? 3 : failures.length ? 1 : 0;
  }

  const headings = errorHeadings();
  report.errorHeadings = headings;
  // Behind an HTTPS proxy (a sandbox), route the browser through it too, except for a site on this machine.
  const proxyServer = local ? null : deps.env.HTTPS_PROXY || deps.env.https_proxy;
  const launch = async () => {
    const options = {
      headless: true,
      ...(deps.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: deps.env.PLAYWRIGHT_CHROMIUM_PATH } : {}),
      ...(proxyServer ? { proxy: { server: proxyServer } } : {}),
    };
    try { return await deps.launch(options); } catch { await deps.pause(5000); return deps.launch(options); }
  };
  let browser;
  try { browser = await launch(); } catch (error) {
    fail('browser', `did not start: ${firstLine(error)}`, { infrastructure: true });
    return finish();
  }

  async function newContext(device, page) {
    const context = await browser.newContext({ viewport: device.viewport, isMobile: device.isMobile, hasTouch: device.hasTouch, deviceScaleFactor: device.deviceScaleFactor, serviceWorkers: 'block' });
    const seen = { posthog: 0, toolbar: 0, thirdParty: [] };
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin === base) return route.continue();
      if (POSTHOG_HOST.test(url.hostname)) { seen.posthog += 1; return route.abort('blockedbyclient'); }
      if (preview && PREVIEW_TOOLBAR_HOST.test(url.hostname)) { seen.toolbar += 1; return route.abort('blockedbyclient'); }
      seen.thirdParty.push(url.host);
      const pages = thirdParty.get(url.host) || new Set();
      pages.add(page);
      thirdParty.set(url.host, pages);
      return route.abort('blockedbyclient');
    });
    return { context, seen };
  }

  const nothingSeen = () => ({ status: null, problems: [], networkCause: null, unchecked: false, h1: null, lookbehindThrown: 0, posthog: 0, previewToolbar: 0, thirdParty: [], sameOriginErrors: [], consoleErrors: 0 });
  /** One load that never throws: when the browser itself gave up, the page could not be checked. */
  const load = (task) => loadPage(task).catch((error) => ({ ...nothingSeen(), problems: [`the browser gave up: ${firstLine(error)}`], networkCause: 'the browser gave up', unchecked: true }));
  /** One load of one page in a fresh context: its status, problems and requests. */
  async function loadPage(task) {
    const out = nothingSeen();
    const networkCause = (why) => { if (!out.networkCause) out.networkCause = why; };
    const { context, seen } = await newContext(task.device, task.route);
    if (task.oldSafari) await context.addInitScript(oldSafariInit);
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(String(error && error.message || error).split('\n')[0].slice(0, 200)));
    page.on('console', (message) => { if (message.type() === 'error') out.consoleErrors += 1; });
    page.on('response', (response) => {
      const url = new URL(response.url());
      if (url.origin !== base) return;
      if (response.status() < 400) return;
      out.sameOriginErrors.push(`${response.status()} ${url.pathname}`);
      networkCause(`${response.status()} ${url.pathname}`);
      if (REFUSED.includes(response.status())) out.unchecked = true;
    });
    page.on('requestfailed', (request) => {
      const url = new URL(request.url());
      const why = request.failure() ? request.failure().errorText : 'no answer';
      // ERR_ABORTED is the page (or the end of the load) cancelling a request, not the network failing.
      if (url.origin === base && !/ERR_ABORTED/.test(why)) networkCause(`${url.pathname} failed (${why})`);
    });
    const navigationStart = Date.now();
    try {
      const response = await page.goto(`${base}${task.route}`, { waitUntil: 'load', timeout: NAV_TIMEOUT_MS });
      out.status = response ? response.status() : null;
      await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
      // Scroll to the bottom in steps, so lazy images and anything loaded on scroll go through the tripwire too.
      await page.evaluate(async (steps) => {
        const step = Math.max(400, Math.floor(window.innerHeight * 1.5));
        for (let i = 0, y = step; i < steps && y < document.documentElement.scrollHeight + step; i += 1, y += step) {
          window.scrollTo(0, y);
          await new Promise((resolve) => setTimeout(resolve, 60));
        }
        window.scrollTo(0, 0);
      }, SCROLL_STEPS).catch(() => {});
      await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(Math.max(SETTLE_MS, OBSERVE_MS - (Date.now() - navigationStart)));
      if (out.status !== 200) out.problems.push(`HTTP ${out.status}`);
      const state = await page.evaluate(({ headings, crash }) => {
        const norm = (s) => String(s).replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
        const text = document.body ? document.body.innerText : '';
        const h1 = document.querySelector('h1');
        return { crashed: text.includes(crash), errorHeading: headings.find((h) => norm(text).includes(norm(h))) || null, errorBoundary: Boolean(document.querySelector('[data-error-boundary]')), h1: h1 ? h1.textContent.trim().slice(0, 80) : null, lookbehind: window.__smokeLookbehind || 0 };
      }, { headings, crash: NEXT_CRASH }).catch((error) => ({ unread: error }));
      const visible = await page.locator('h1').first().isVisible().catch((error) => { state.unread = state.unread || error; });
      if (state.unread) { out.problems.push(`could not read the page: ${firstLine(state.unread)}`); networkCause('the tab crashed or went away'); } else {
        out.h1 = state.h1;
        out.lookbehindThrown = state.lookbehind;
        if (state.crashed) out.problems.push(`shows "${NEXT_CRASH}"`);
        if (state.errorHeading) out.problems.push(`shows the error page ("${state.errorHeading}")`);
        else if (state.errorBoundary) out.problems.push('shows an error page (an element marked data-error-boundary)');
        if (!state.h1) out.problems.push('no <h1>');
        else if (!visible) out.problems.push('the <h1> is not visible');
      }
    } catch (error) {
      out.problems.push(`navigation failed: ${firstLine(error)}`);
      networkCause('navigation failed');
    }
    for (const message of [...new Set(pageErrors)].slice(0, 3)) out.problems.push(`pageerror: ${message}`);
    out.posthog = seen.posthog;
    out.previewToolbar = seen.toolbar;
    out.thirdParty = [...new Set(seen.thirdParty)];
    for (const host of out.thirdParty) out.problems.push(`request to third-party host ${host} (aborted)`);
    for (const failed of [...new Set(out.sameOriginErrors)].slice(0, 5)) out.problems.push(`same-origin request failed: ${failed}`);
    await context.close();
    return out;
  }

  // The second look, as the head of this file describes it. `later` holds what is opened again minutes after the last page.
  const later = [];
  const toBlame = (seen) => seen.problems.length > 0 && Boolean(seen.networkCause);
  const outside = (problem) => problem.startsWith('request to third-party host'); // on any load: never forgiven
  /** What the loads of one check come to: the last one decides. */
  function settle(task, loads, durationMs) {
    const last = loads[loads.length - 1];
    const problems = [...new Set([...last.problems, ...loads.flatMap((l) => l.problems).filter(outside)])];
    const opened = loads.length > 1;
    return { route: task.route, device: task.device.name, oldSafari: task.oldSafari, ...last, problems, ok: problems.length === 0, attempts: loads.length, firstAttemptProblems: opened ? loads[0].problems : [], retryCause: opened ? loads[0].networkCause : null, durationMs };
  }
  function record(check) {
    const where = `${check.route} [${check.device}${check.oldSafari ? ', old Safari' : ''}]`;
    for (const problem of check.problems) fail(where, problem, { infrastructure: check.unchecked && !outside(problem) });
  }
  async function visit(task) {
    const t0 = Date.now();
    const loads = [await load(task)];
    if (toBlame(loads[0]) && later.length < SECOND_LOOK_MOST) loads.push(await load(task));
    const check = settle(task, loads, Date.now() - t0);
    report.checks.push(check);
    if (toBlame(loads[loads.length - 1])) later.push({ task, loads, check }); else record(check);
  }
  const inTabs = async (items, fn) => {
    const left = [...items];
    await Promise.all(Array.from({ length: Math.min(tabs, items.length) }, async () => { while (left.length) await fn(left.shift()); }));
  };
  const search = QUICK ? null : deps.search(base);
  await inTabs(tasks, visit);
  const searched = search ? await search : null;
  const searchAgain = search && (!searched || searched.some((r) => r.ok === false));
  let searchedAgain = null;
  if (later.length || searchAgain) {
    await deps.pause(local ? 0 : SECOND_LOOK_MS);
    const second = searchAgain ? deps.search(base) : null;
    if (later.length) {
      // The browser may be what failed. If no new one starts, the old one is asked once more.
      try { const fresh = await launch(); await browser.close().catch(() => {}); browser = fresh; } catch { /* the old one it is */ }
      let still = 0;
      await inTabs(later, async ({ task, loads, check }) => {
        if (still < SECOND_LOOK_MOST) {
          loads.push(await load(task));
          Object.assign(check, settle(task, loads, check.durationMs));
          if (!check.ok) still += 1;
        }
        record(check);
      });
    }
    searchedAgain = await second;
  }
  report.checks.sort((a, b) => tasks.findIndex((t) => t.route === a.route && t.device.name === a.device && t.oldSafari === a.oldSafari) - tasks.findIndex((t) => t.route === b.route && t.device.name === b.device && t.oldSafari === b.oldSafari));

  if (search) {
    const results = searchAgain ? searchedAgain : searched;
    if (!results) fail('search', 'the search checks (verify:seo:live) did not finish', { infrastructure: true });
    else {
      // What passed the first time has not failed twice. Whatever the first run did not get to was seen once: nobody can tell.
      const passedBefore = (r) => Boolean(searched) && searched.some((b) => b.name === r.name && b.ok === true);
      const wrong = results.filter((r) => r.ok === false && !passedBefore(r));
      for (const r of wrong) fail(`search: ${r.name}`, String(r.detail).slice(0, 400), { infrastructure: Boolean(r.unanswered) || !searched });
      report.search = { checked: results.filter((r) => r.ok !== null).length, failed: wrong.length, skipped: results.filter((r) => r.ok === null).length };
    }
  }

  // Home page lab performance, one load at a time. Its requests go through the same tripwire as a check's: another host fails the run.
  // A site that is down has no speed to measure.
  const down = report.checks.filter((c) => !c.ok).length >= SECOND_LOOK_MOST;
  const runs = [];
  const labThirdParty = new Set();
  for (let i = 0; i < PERF_RUNS && !down; i += 1) {
    let lab;
    try { lab = await newContext(MOBILE, '/ (performance)'); } catch (error) { runs.push({ error: firstLine(error) }); continue; }
    const { context, seen } = lab;
    try {
      await context.addInitScript(perfInit);
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
      await page.goto(`${base}/`, { waitUntil: 'load', timeout: 120000 });
      await page.waitForTimeout(5000);
      const measured = await page.evaluate(() => {
        const perf = window.__smokePerf;
        const fcpEntry = performance.getEntriesByName('first-contentful-paint')[0];
        const fcp = fcpEntry ? fcpEntry.startTime : 0;
        const tbt = perf.longTasks.filter(([start]) => start >= fcp).reduce((sum, [, duration]) => sum + Math.max(0, duration - 50), 0);
        return { lcp: perf.lcp, cls: perf.cls, tbt, fcp: fcpEntry ? fcpEntry.startTime : null, longTasks: perf.longTasks.length };
      });
      runs.push(measured);
    } catch (error) {
      runs.push({ error: firstLine(error) });
    }
    await context.close().catch(() => {});
    labRequests.posthog += seen.posthog;
    labRequests.toolbar += seen.toolbar;
    for (const host of seen.thirdParty) labThirdParty.add(host);
  }
  await browser.close().catch(() => {});
  for (const host of labThirdParty) fail('/ (performance)', `request to third-party host ${host} (aborted)`);
  const good = runs.filter((r) => !r.error);
  report.perf = {
    page: '/', viewport: '390x844', cpuThrottling: 4, network: '1.6 Mbps down, 750 kbps up, 150 ms RTT', runs,
    median: good.length ? { lcpMs: median(good.map((r) => r.lcp)), cls: median(good.map((r) => r.cls)), tbtMs: median(good.map((r) => r.tbt)), fcpMs: median(good.map((r) => r.fcp)) } : null,
  };
  if (!good.length) warnings.push({ where: '/ (performance)', message: down ? 'not measured: too many pages failed' : `no lab run finished (reported, not a failure): ${runs.map((r) => r.error).join('; ')}` });
  else if (report.perf.median.cls > CLS_LIMIT) fail('/ (performance)', `the page moves while it loads: median CLS above ${CLS_LIMIT}`); // the number is in the lab line
  // Read again unless the first reading already named another commit: production may have moved on during the run.
  if (EXPECT_SHA && !(report.version && report.version.sha !== EXPECT_SHA)) {
    report.versionAfter = await checkVersion('after the pages');
    versionReadAfter = true;
  }
  return finish();
}

// ---------- Self-test ----------

// The last one is on no list of key pages: a full run opens it once, on a phone.
const SELF_TEST_SITEMAP = ['/', '/stories/final-kick', '/tools', '/tools/pace-band', '/courses/amsterdam', '/charts/1', '/about', '/courses/berlin'];

/**
 * The site and Chromium, stood in for: just enough of fetch and of Playwright's API for main(). Every page answers
 * 200 with a visible heading unless site.pages says otherwise ({ h1: null } is a page that fails on its own; a list gives
 * the page's loads one after the other, the last one from then on). A page asks for its `requests` as it loads, and each
 * lab run for site.lab; they go through the context's route handler as a real browser's requests do. `answers` are the
 * statuses of files it asked the site for, `lost` the ones that got no answer, `error` what it throws, `crash` a tab that
 * goes away and `gone` one that goes away a moment later, `hidden` a heading nobody sees. version.json answers site.versions in turn (the last one from then on; null is a 503), sitemap.xml
 * site.sitemap's statuses likewise. site.dead lists the browsers (from 1) that open no page, site.start the ones that do not start.
 */
function standIn(site) {
  const reads = { version: 0, sitemap: 0, launches: 0, waited: 0, loads: {} };
  const fetchStub = async (url) => {
    const { origin, pathname } = new URL(url);
    if (pathname === '/sitemap.xml' && site.sitemap) {
      const status = site.sitemap[Math.min(reads.sitemap, site.sitemap.length - 1)];
      reads.sitemap += 1;
      if (status !== 200) return new Response('no', { status });
    }
    if (pathname === '/sitemap.xml') return new Response(`<urlset>${SELF_TEST_SITEMAP.map((p) => `<url><loc>${origin}${p}</loc></url>`).join('')}</urlset>`);
    if (pathname !== '/version.json') return new Response('not found', { status: 404 });
    const sha = site.versions[Math.min(reads.version, site.versions.length - 1)];
    reads.version += 1;
    return sha === null ? new Response('unavailable', { status: 503 }) : new Response(JSON.stringify({ sha }));
  };
  const browser = (number) => ({
    async close() {},
    async newContext() {
      if ((site.dead || []).includes(number)) throw new Error('browser.newContext: Target page, context or browser has been closed');
      let handler = null;
      const scripts = [];
      return {
        async route(pattern, fn) { handler = fn; },
        async addInitScript(fn) { scripts.push(fn); },
        async newCDPSession() { return { send: async () => {} }; },
        async close() {},
        async newPage() {
          let shown = {};
          const heard = {};
          const tell = (event, value) => (heard[event] || []).forEach((fn) => fn(value));
          return {
            on(event, fn) { (heard[event] = heard[event] || []).push(fn); },
            async goto(url) {
              const { origin, pathname } = new URL(url);
              const lab = scripts.includes(perfInit);
              const states = [(site.pages || {})[pathname] || {}].flat();
              if (!lab) reads.loads[pathname] = (reads.loads[pathname] || 0) + 1;
              shown = lab ? {} : states[Math.min(reads.loads[pathname], states.length) - 1];
              const requests = lab ? site.lab || [] : shown.requests || [];
              for (const request of [url, ...requests]) await handler({ request: () => ({ url: () => request }), continue: async () => {}, abort: async () => {} });
              if (shown.unreachable) throw new Error(`page.goto: net::ERR_CONNECTION_RESET at ${url}`);
              const status = shown.status || 200;
              for (const [file, answer] of [[pathname, status], ...Object.entries(shown.answers || {})]) tell('response', { url: () => `${origin}${file}`, status: () => answer });
              for (const file of shown.lost || []) tell('requestfailed', { url: () => `${origin}${file}`, failure: () => ({ errorText: 'net::ERR_TIMED_OUT' }) });
              if (shown.error) tell('pageerror', new Error(shown.error));
              return { status: () => status };
            },
            async waitForLoadState() {},
            async waitForTimeout() {},
            // main() reads a page three ways: the scroll (a step count), its state (the error headings) and the lab readout.
            async evaluate(fn, arg) {
              if (typeof arg === 'number') return undefined;
              if (shown.crash) throw new Error('page.evaluate: Target crashed');
              if (arg && arg.headings) return { crashed: false, errorHeading: null, errorBoundary: false, h1: 'h1' in shown ? shown.h1 : 'A heading', lookbehind: 0 };
              return { lcp: 1200, cls: 0.01, tbt: 80, fcp: 800, longTasks: 1 };
            },
            locator() { return { first: () => ({ isVisible: async () => { if (shown.gone) throw new Error('locator.isVisible: Target page, context or browser has been closed'); return !shown.hidden; } }) }; },
          };
        },
      };
    },
  });
  const launch = async () => { reads.launches += 1; if ((site.start || []).includes(reads.launches)) throw new Error('browserType.launch: Timeout 180000ms exceeded.'); return browser(reads.launches); };
  return { reads, deps: { env: {}, fetch: fetchStub, pause: async (ms) => { reads.waited += ms; }, launch, log: () => {} } };
}

async function selfTest() {
  const failures = [];
  let checks = 0;
  const ok = (label, condition, detail = '') => { checks += 1; if (!condition) failures.push(`${label}${detail ? `: ${detail}` : ''}`); };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'autopilot-smoke-'));
  const THIS = 'a'.repeat(40);
  const OTHER = 'b'.repeat(40);
  const PRODUCTION = 'https://splithappens.run';
  const PREVIEW = 'https://pace-notes-git-autopilot-koolkam00s-projects.vercel.app';
  const brokenPage = { '/tools': { h1: null } };
  let runs = 0;
  /** One run of main() against the stand-in: its exit code, printed summary, JSON report and step summary. */
  const run = async (site, { base = PRODUCTION, expect = THIS, quick = true, tabs = null } = {}) => {
    runs += 1;
    const json = path.join(tmp, `run-${runs}.json`);
    const stepSummary = path.join(tmp, `summary-${runs}.md`);
    const { reads, deps } = standIn({ versions: [THIS], ...site });
    const logs = [];
    deps.log = (text) => logs.push(text);
    deps.env = { GITHUB_STEP_SUMMARY: stepSummary };
    let searched = null;
    let readsWhenSearched = null;
    let searches = 0;
    // The search checks answer after a moment, as the real ones do, so a second reading of version.json before them shows.
    // site.search is what they find each time, or, as { runs }, what they find one time after the other.
    deps.search = async (where) => {
      searched = where;
      searches += 1;
      const mine = site.search && site.search.runs ? site.search.runs[Math.min(searches, site.search.runs.length) - 1] : site.search;
      await pause(30);
      readsWhenSearched = reads.version;
      return mine === undefined ? [] : mine;
    };
    const code = await main(['--base', base, ...(quick ? ['--quick'] : []), '--json', json, ...(expect ? ['--expect-sha', expect] : []), ...(tabs ? ['--tabs', String(tabs)] : [])], deps);
    const read = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };
    return { code, out: logs.join('\n'), report: JSON.parse(read(json) || '{}'), summary: read(stepSummary), reads, searched, searches, readsWhenSearched };
  };
  const failed = (r, where, text) => r.report.failures.some((f) => f.where === where && f.message.includes(text));
  const MOVED = 'COULD NOT FINISH: production is serving another commit';

  try {
    // version.json on production: another commit at either reading dominates (exit 3), whatever the pages showed.
    let r = await run({});
    ok('production: this commit before and after, every page passes: exit 0', r.code === 0 && r.out.includes('\nPASS'), `exit ${r.code}`);
    ok('production: version.json is read before and after the pages', r.reads.version === 2 && r.out.includes(`version.json: commit ${THIS.slice(0, 12)} before the pages, commit ${THIS.slice(0, 12)} after them`), `${r.reads.version} reads`);
    r = await run({ pages: brokenPage });
    ok('production: this commit before and after, a page fails: exit 1', r.code === 1 && r.out.includes('\nFAIL: ') && failed(r, '/tools [mobile]', 'no <h1>'), `exit ${r.code}`);
    r = await run({ versions: [OTHER], pages: brokenPage });
    ok('production: another commit before the pages, a page fails too: exit 3', r.code === 3, `exit ${r.code}`);
    ok('production: another commit before the pages is said so, with the page failure still listed', r.out.includes(MOVED) && r.out.includes(`version.json: serves commit ${OTHER}, expected ${THIS}`) && r.out.includes('/tools [mobile]: no <h1>') && r.out.includes("the 3 other problems listed may be the other commit's"), r.out.split('\n').slice(-5).join(' | '));
    ok('production: another commit before the pages is read three times, and not again after them', r.reads.version === 3, `${r.reads.version} reads`);
    ok('production: another commit is marked in the JSON report', r.report.ok === false && r.report.failures.some((f) => f.where === 'version.json' && f.otherCommit === true && f.infrastructure === true), JSON.stringify(r.report.failures[0]));
    ok('production: the step summary says production is serving another commit', r.summary.includes('**Could not finish: production is serving another commit**'), r.summary.split('\n')[2]);
    r = await run({ versions: [THIS, OTHER] });
    ok('production: this commit before the pages, another after them: exit 3', r.code === 3 && r.out.includes(MOVED) && failed(r, 'version.json (after the pages)', `serves commit ${OTHER}`), `exit ${r.code}`);
    ok('production: another commit after the pages is read three times first', r.reads.version === 4 && r.out.includes(`before the pages, commit ${OTHER.slice(0, 12)} after them`), `${r.reads.version} reads`);
    r = await run({ versions: [THIS, OTHER], pages: brokenPage });
    ok('production: this commit before the pages, another after them, a page fails too: exit 3', r.code === 3 && r.out.includes(MOVED) && r.out.includes('/tools [mobile]: no <h1>'), `exit ${r.code}`);
    r = await run({ versions: [OTHER, THIS] });
    ok('production: an edge cache that catches up on a second reading is this commit', r.code === 0 && r.reads.version === 3, `exit ${r.code}, ${r.reads.version} reads`);
    // An unreadable version.json says nothing about which commit is served: could not finish, unless a page failed.
    r = await run({ versions: [null] });
    ok('production: version.json unreadable and nothing else wrong: exit 3', r.code === 3 && failed(r, 'version.json', 'could not be read') && !r.out.includes(MOVED), `exit ${r.code}`);
    r = await run({ versions: [null], pages: brokenPage });
    ok('production: version.json unreadable and a page fails: exit 1', r.code === 1, `exit ${r.code}`);
    r = await run({ pages: brokenPage }, { expect: null });
    ok('without --expect-sha version.json is never read', r.code === 1 && r.reads.version === 0 && r.out.includes('version.json: not checked'), `exit ${r.code}, ${r.reads.version} reads`);

    // The search checks run beside the pages of a full run, and version.json is read again only once both are done.
    const good = { name: '/htw: 308 to /slowdown', ok: true, detail: '308' };
    const skipped = { name: 'www host', ok: null, detail: 'needs the production host' };
    const wrong = { name: '/robots.txt: 200 text/plain', ok: false, unanswered: false, detail: 'answered 404' };
    const silent = { name: '/sitemap.xml: 200 XML', ok: false, unanswered: true, detail: 'timed out' };
    r = await run({ search: [good, skipped] }, { quick: false });
    ok('search checks: all pass: exit 0, counted', r.code === 0 && r.report.search.checked === 1 && r.report.search.skipped === 1 && r.searched === PRODUCTION && r.out.includes('Search checks: 1 of 1 passed, 1 skipped'), `exit ${r.code}: ${r.out}`);
    r = await run({ search: [good, wrong] }, { quick: false });
    ok('search checks: one fails: exit 1, named', r.code === 1 && failed(r, 'search: /robots.txt: 200 text/plain', 'answered 404') && !r.report.failures[0].infrastructure, `exit ${r.code}`);
    r = await run({ search: [good, silent] }, { quick: false });
    ok('search checks: one never got an answer: the run could not finish (exit 3)', r.code === 3 && r.report.failures[0].infrastructure === true, `exit ${r.code}`);
    r = await run({ search: [silent, wrong] }, { quick: false });
    ok('search checks: one fails and one got no answer: exit 1', r.code === 1, `exit ${r.code}`);
    r = await run({ search: null }, { quick: false });
    ok('search checks: they did not finish: exit 3', r.code === 3 && failed(r, 'search', 'did not finish') && r.report.search === null, `exit ${r.code}`);
    r = await run({ search: null, pages: brokenPage }, { quick: false });
    ok('search checks: they did not finish and a page fails: exit 1', r.code === 1 && failed(r, '/tools [mobile]', 'no <h1>'), `exit ${r.code}`);
    r = await run({ search: [wrong], versions: [THIS, OTHER] }, { quick: false });
    ok('search checks: one fails, and production then serves another commit: exit 3', r.code === 3 && r.out.includes(MOVED) && failed(r, 'search: /robots.txt: 200 text/plain', 'answered 404'), `exit ${r.code}`);
    r = await run({ search: [good] }, { quick: false });
    ok('search checks: version.json is read again only after they are done', r.readsWhenSearched === 1 && r.reads.version === 2, `${r.readsWhenSearched} readings when they finished, ${r.reads.version} in all`);
    r = await run({ search: [wrong] });
    ok('search checks: a quick run leaves them out', r.code === 0 && r.searched === null && r.out.includes('Search checks: not part of a quick run'), `exit ${r.code}`);

    // Once more, minutes later: what fails counts only when it fails both times.
    r = await run({ search: { runs: [[good, wrong], [good, { ...wrong, ok: true }]] } }, { quick: false });
    ok('search checks: one that passes minutes later is no failure', r.code === 0 && r.searches === 2 && r.reads.waited === SECOND_LOOK_MS && r.report.search.failed === 0, `exit ${r.code}, ${r.searches} runs, waited ${r.reads.waited}`);
    r = await run({ search: { runs: [[good, wrong], [{ ...good, ok: false }, { ...wrong, ok: true }]] } }, { quick: false });
    ok('search checks: two different ones that failed once each are no failure', r.code === 0, `exit ${r.code}: ${JSON.stringify(r.report.failures)}`);
    r = await run({ search: { runs: [[{ ...good, ok: null }, wrong], [{ ...good, ok: false }, wrong]] } }, { quick: false });
    ok('search checks: one that was skipped the first time and fails the second counts', r.code === 1 && r.report.failures.length === 2, JSON.stringify(r.report.failures));
    r = await run({ search: { runs: [null, [good, wrong]] } }, { quick: false });
    ok('search checks: what only the second run got to was seen once: nobody can tell (exit 3)', r.code === 3 && r.report.failures[0].infrastructure === true, `exit ${r.code}: ${JSON.stringify(r.report.failures)}`);
    r = await run({ search: { runs: [null, [good]] } }, { quick: false });
    ok('search checks: a first run that did not finish, and a second that passes: exit 0', r.code === 0, `exit ${r.code}`);
    r = await run({ search: { runs: [[good, wrong], null] } }, { quick: false });
    ok('search checks: the second run did not finish: exit 3', r.code === 3 && failed(r, 'search', 'did not finish'), `exit ${r.code}`);
    r = await run({ search: [good] }, { quick: false });
    ok('search checks: all well the first time: they run once and nothing waits', r.code === 0 && r.searches === 1 && r.reads.waited === 0, `${r.searches} runs, waited ${r.reads.waited}`);

    // A page that fails for a network reason is opened again at once, and once more minutes later in a new browser.
    const berlin = (...loads) => ({ pages: { '/courses/berlin': loads } });
    const full = (site, options = {}) => run(site, { quick: false, ...options });
    const loadsOf = (r) => r.reads.loads['/courses/berlin'];
    const down = { status: 503 };
    const HICCUPS = [
      ['the page answers 503', down], ['the page cannot be reached', { unreachable: true }], ['a file of the page answers 404', { answers: { '/_next/a.js': 404 }, error: 'ChunkLoadError' }],
      ['a file of the page gets no answer, and the page shows no heading', { lost: ['/data/a.json'], h1: null }], ['the tab crashes', { crash: true }], ['the browser dies while the page is read', { gone: true }], ['the page is refused', { status: 403, h1: null }],
      ['a file of the page is refused', { answers: { '/data/a.json': 429 }, h1: null }],
    ];
    for (const [name, state] of HICCUPS) {
      r = await full(berlin(state, {}));
      ok(`second look: ${name}, and not when it is opened again at once: exit 0`, r.code === 0 && loadsOf(r) === 2 && r.reads.waited === 0 && r.reads.launches === 1 && r.out.includes('1 passed only when opened again'), `exit ${r.code}, ${loadsOf(r)} loads, waited ${r.reads.waited}`);
      r = await full(berlin(state, state, {}));
      ok(`second look: ${name} twice, and not minutes later: exit 0`, r.code === 0 && loadsOf(r) === 3 && r.reads.waited === SECOND_LOOK_MS && r.reads.launches === 2 && r.report.checks.find((c) => c.route === '/courses/berlin').attempts === 3, `exit ${r.code}, ${loadsOf(r)} loads, waited ${r.reads.waited}, ${r.reads.launches} browsers`);
      r = await full(berlin(state));
      const refused = name.endsWith('refused');
      ok(`second look: ${name} minutes later too: ${refused ? 'it could not be checked (exit 3)' : 'exit 1'}`, r.code === (refused ? 3 : 1) && loadsOf(r) === 3 && r.report.failures.length > 0 && r.report.failures.every((f) => f.where === '/courses/berlin [mobile]' && Boolean(f.infrastructure) === refused), `exit ${r.code}, ${loadsOf(r)} loads: ${JSON.stringify(r.report.failures)}`);
    }
    r = await full(berlin({ status: 429, requests: ['https://cdn.example.com/pixel.gif'] }));
    ok('second look: a page that is refused and asks another host for something: that still fails', r.code === 1 && r.report.failures.some((f) => f.message.includes('cdn.example.com') && !f.infrastructure) && r.report.failures.some((f) => f.infrastructure), JSON.stringify(r.report.failures));
    r = await full(berlin({ status: 503, requests: ['https://cdn.example.com/pixel.gif'] }, {}));
    ok('second look: a request to another host on the first load is never forgiven', r.code === 1 && r.report.failures.length === 1 && failed(r, '/courses/berlin [mobile]', 'cdn.example.com'), JSON.stringify(r.report.failures));
    r = await full(berlin({ error: 'x is not a function' }, {}));
    ok("second look: a page's own error counts at once, whatever another load would show", r.code === 1 && loadsOf(r) === 1 && r.reads.waited === 0 && failed(r, '/courses/berlin [mobile]', 'pageerror: x is not a function'), `exit ${r.code}, ${loadsOf(r)} loads`);
    r = await full(berlin({ hidden: true }, {}));
    ok('second look: so does a heading nobody can see', r.code === 1 && loadsOf(r) === 1 && failed(r, '/courses/berlin [mobile]', 'the <h1> is not visible'), `exit ${r.code}, ${loadsOf(r)} loads`);
    r = await full(berlin(down, { h1: null }, {}));
    ok('second look: opened again at once, it fails on its own: that counts', r.code === 1 && loadsOf(r) === 2 && failed(r, '/courses/berlin [mobile]', 'no <h1>'), `exit ${r.code}, ${loadsOf(r)} loads`);
    r = await full(berlin(down), { base: 'http://localhost:3000', expect: null });
    ok('second look: on this machine nothing waits', r.code === 1 && loadsOf(r) === 3 && r.reads.waited === 0, `waited ${r.reads.waited}`);
    const everywhere = Object.fromEntries([...SELF_TEST_SITEMAP, '/stories', '/analyses', '/analyses/pacing-pattern', '/runners', '/courses', '/charts', '/privacy', '/request-analysis', '/methodology'].map((p) => [p, down]));
    r = await full({ pages: everywhere }, { tabs: 1 });
    const opened = Object.values(r.reads.loads).reduce((sum, n) => sum + n, 0);
    ok('second look: a site that is down is not opened over and over', r.code === 1 && r.report.checks.every((c) => !c.ok) && opened === r.report.checks.length + 2 * SECOND_LOOK_MOST && r.report.perf.runs.length === 0 && r.out.includes('not measured: too many pages failed'), `exit ${r.code}, ${opened} loads for ${r.report.checks.length} checks`);

    // The browser, sitemap.xml and version.json get another try as well.
    r = await run({ start: [1] });
    ok('a browser that starts on the second try: exit 0', r.code === 0 && r.reads.launches === 2, `exit ${r.code}, ${r.reads.launches} launches`);
    r = await run({ start: [1, 2] });
    ok('a browser that never starts: exit 3', r.code === 3 && failed(r, 'browser', 'did not start') && r.report.checks.length === 0, `exit ${r.code}`);
    r = await run({ dead: [1] });
    ok('a browser that gives up: the pages are opened in a new one', r.code === 0 && r.reads.launches === 2 && r.report.checks.length > 10, `exit ${r.code}, ${r.reads.launches} launches`);
    r = await run({ dead: [1, 2, 3] });
    ok('a browser that always gives up: nothing could be checked (exit 3), and a report is left', r.code === 3 && r.report.ok === false && r.report.failures.every((f) => f.infrastructure), `exit ${r.code}`);
    r = await run({ sitemap: [503, 403, 429, 503, 200] });
    ok('sitemap.xml is asked for five times', r.code === 0 && r.reads.sitemap === 5 && r.reads.waited === 50000, `exit ${r.code}, ${r.reads.sitemap} times in ${r.reads.waited} ms`);
    r = await run({ sitemap: [404, 200] });
    ok('sitemap.xml that is not there is final', r.code === 3 && r.reads.sitemap === 1, `exit ${r.code}, ${r.reads.sitemap} times`);
    const quietly = async (...argv) => { const { error } = console; console.error = () => {}; try { return await main(argv, standIn({ versions: [THIS] }).deps); } finally { console.error = error; } };
    for (const argv of [['--tabs', '0'], ['--tabs', '-1'], ['--tabs', '2.5'], ['--tabs', 'many'], ['--tabs'], ['--expect_sha', THIS]]) ok(`a command line that would check less than it says is refused: ${argv.join(' ')}`, (await quietly('--base', PRODUCTION, '--quick', ...argv)) === 2);

    // On a preview, whose address is one deployment, another commit is the change's own failure.
    r = await run({ versions: [OTHER] }, { base: PREVIEW });
    ok('preview: another commit and every page passes: exit 1', r.code === 1 && r.out.includes('\nFAIL: 1 problem') && failed(r, 'version.json', `serves commit ${OTHER}`) && !r.report.failures.some((f) => f.infrastructure || f.otherCommit), `exit ${r.code}`);
    r = await run({ versions: [OTHER], pages: brokenPage }, { base: PREVIEW });
    ok('preview: another commit and a page fails: exit 1', r.code === 1 && !r.out.includes('COULD NOT FINISH'), `exit ${r.code}`);
    r = await run({ versions: [THIS, OTHER] }, { base: PREVIEW });
    ok('preview: another commit after the pages: exit 1', r.code === 1 && failed(r, 'version.json (after the pages)', `serves commit ${OTHER}`), `exit ${r.code}`);

    // The third-party tripwire, in the checks and in the lab runs alike.
    const tag = 'https://cdn.example.com/pixel.gif';
    r = await run({ lab: [tag] });
    ok('a third-party request seen only in the lab runs fails the run: exit 1', r.code === 1 && r.report.checks.every((c) => c.ok), `exit ${r.code}`);
    ok('the lab-only request names its host and page, once for the three runs', r.report.failures.filter((f) => f.where === '/ (performance)').length === 1 && failed(r, '/ (performance)', 'request to third-party host cdn.example.com (aborted)') && r.out.includes('Third-party requests: cdn.example.com on / (performance)'), r.out.split('\n').slice(-3).join(' | '));
    r = await run({ pages: { '/about': { requests: [tag] } } });
    ok('a third-party request in a page check fails the run: exit 1', r.code === 1 && failed(r, '/about [mobile]', 'request to third-party host cdn.example.com (aborted)'), `exit ${r.code}`);
    const posthog = ['https://us.i.posthog.com/e/', 'https://us-assets.i.posthog.com/static/array.js'];
    r = await run({ lab: posthog });
    ok('PostHog requests in the lab runs only are counted (2 in each of 3 runs), never a failure', r.code === 0 && r.report.posthogRequests === 6 && r.report.thirdParty.length === 0, `exit ${r.code}, ${r.report.posthogRequests} counted`);
    r = await run({ lab: posthog, pages: { '/': { requests: ['https://us.i.posthog.com/flags/'] } } });
    ok('PostHog requests in checks (3 of /) and lab runs (6) add up', r.code === 0 && r.report.posthogRequests === 9 && r.out.includes('PostHog requests aborted: 9 '), `exit ${r.code}, ${r.report.posthogRequests} counted`);
    const toolbar = 'https://vercel.live/_next-live/feedback/feedback.js';
    r = await run({ lab: [toolbar] }, { base: PREVIEW });
    ok("preview: Vercel's toolbar in the lab runs only is counted, never a failure", r.code === 0 && r.report.previewToolbarRequests === 3 && r.report.thirdParty.length === 0, `exit ${r.code}, ${r.report.previewToolbarRequests} counted`);
    r = await run({ lab: [toolbar], pages: { '/tools': { requests: [toolbar] } } }, { base: PREVIEW });
    ok("preview: Vercel's toolbar in checks (3 of /tools) and lab runs (3) adds up, never a failure", r.code === 0 && r.report.previewToolbarRequests === 6 && r.report.thirdParty.length === 0, `exit ${r.code}, ${r.report.previewToolbarRequests} counted`);
    r = await run({ lab: [toolbar] });
    ok("production: Vercel's toolbar in a lab run is a third-party request", r.code === 1 && failed(r, '/ (performance)', 'request to third-party host vercel.live (aborted)'), `exit ${r.code}`);
    r = await run({ versions: [THIS, OTHER], lab: [tag] });
    ok('production: another commit after the pages still dominates a lab third-party request: exit 3', r.code === 3 && failed(r, '/ (performance)', 'cdn.example.com'), `exit ${r.code}`);
  } catch (error) {
    failures.push(`threw ${error.stack || error.message}`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  if (failures.length) {
    console.error(`autopilot-smoke self-test: ${failures.length} of ${checks} checks failed`);
    for (const failure of failures) console.error(`  ${failure}`);
    return 1;
  }
  console.log(`autopilot-smoke self-test: ${checks} checks passed (version.json before and after everything, on production and on a preview, the search checks, the second look, exit codes, the third-party tripwire in checks and lab runs; a stand-in browser, no network)`);
  return 0;
}

// ---------- Wiring ----------

function realDeps() {
  return {
    env: process.env,
    fetch: (url, init) => globalThis.fetch(url, init),
    pause,
    launch: (options) => loadPlaywright().chromium.launch(options),
    search: runSearchChecks,
    log: (text) => console.log(text),
  };
}

if (require.main === module) {
  const argv = process.argv.slice(2);
  (argv.includes('--self-test') ? selfTest() : main(argv, realDeps())).then((code) => { process.exitCode = code; }, (error) => { console.error(`autopilot-smoke: ${error.stack || error.message}`); process.exitCode = 3; });
}
