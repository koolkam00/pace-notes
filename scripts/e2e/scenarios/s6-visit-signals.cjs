'use strict';
// S6: the visit signals (docs/ANALYTICS.md, events table), each triggered in the browser and checked as sent: campaign
// tags on the first page view (allowed and junk values, and the address cleaned), section views, units, reading depth
// (a story read to the end stays so after a client-side navigation to a longer page, and its $pageleave names it),
// "Was this useful?", tool use (edits outside the workspace count; jump and print buttons do not), runner search
// results, Web Vitals sent as a tab closes (with and without a tap) and errors by kind only; the links followed, how long
// each page was on screen, the parts of a page used, the two questions of December 25, 2026, and what was kept, or could not be inside another
// app's browser; where a tap on Follow leads there and elsewhere. Then the error page (a
// render error, and a page chunk that fails to load), a file the page's HTML names failing on a direct load (the
// page reloads itself and reports it once), and every page that fetches data with its data requests failing:
// each reports data_fetch and shows its own error state. `$feature/*` may appear only for a running experiment in
// lib/experiments.ts; the runs plant a stale variant and an unknown one, which must never be sent. Last, the experiment
// boot script names the variant before the first paint with the CPU slowed 6x.
const path = require('node:path');
const { SITE, type, waitFor } = require('../browser.cjs');
const { ROOT } = require('../inspect.cjs');

const PHONE = { viewport: { width: 390, height: 844 }, mobile: true };
// The home page's sections since the redesign (WP1, October 17, 2026): the steps and the story teaser are gone.
// 2026-12-19: the rebuilt home page (the site-ten spec, section 1) keeps the five ids; the rows (guide) now come
// before the finding (stakes), and cta is the closing trust line.
const HOME_SECTIONS = ['hero', 'paths', 'guide', 'stakes', 'cta'];
// The home page's links to a story: its chapter list (the guide), since the story cards left it.
// 2026-12-19: the rebuilt home page has no chapter list. A reader reaches a story by its Research row and /research's
// chapter list, so each story read below takes those two steps.
const HOME_RESEARCH = 'main a.home-row[href="/research"]';
const HOME_STORY = 'main .chapter-list a[href^="/stories/"]';
const toResearch = async page => {
  await page.evaluate(selector => document.querySelector(selector).click(), HOME_RESEARCH);
  await page.waitForURL(url => new URL(url).pathname === '/research');
  await page.waitForSelector(HOME_STORY, { timeout: 30000 });
  await page.waitForTimeout(1500);
};
const SENTINEL = 'E2E sentinel Private Name 3:16:41';
// A recording shows the elements a test adds to the page (a broken image, a missing script) like any other.
const IN_RECORDING = /\(\/s\/\)/;

const props = run => run.events().map(({ e }) => ({ event: e.event, ...e.properties }));
const named = (run, event) => props(run).filter(p => p.event === event);
const shown = list => list.map(p => `${p.event}${p.$pathname ? ' ' + p.$pathname : ''} ${JSON.stringify(Object.fromEntries(Object.entries(p).filter(([k]) => !k.startsWith('$') && !['event', 'token', 'distinct_id'].includes(k))))}`);

function experimentChecks(h, run) {
  const expected = h.inspect.expectedFeatures();
  const wrong = props(run).filter(p => JSON.stringify(Object.keys(p).filter(k => k.startsWith('$feature/')).sort().map(k => [k, p[k]])) !== JSON.stringify(Object.keys(expected).sort().map(k => [k, expected[k]])));
  h.check(Object.keys(expected).length ? 'every event names the running experiments\' planted variants, and nothing else' : 'no event carries $feature/* (no experiment is running)', !wrong.length, shown(wrong).slice(0, 5));
}

// Landing from an Instagram link, the home page's sections, units, a story, feedback, and leaving.
async function reading(h) {
  const run = await h.run('reading', { ...PHONE, plant: h.inspect.experimentPlant() });
  const page = await run.newPage();
  await page.goto(SITE + '/?utm_source=instagram&utm_medium=social&utm_content=bio&igshid=E2EIGSHID', { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  h.check('the address loses its utm_* tags and keeps the rest', new URL(page.url()).search === '?igshid=E2EIGSHID', page.url());
  const order = await page.evaluate(() => [...document.querySelectorAll('[data-track-section]')].map(el => el.dataset.trackSection));
  for (let i = 0; i < 60; i++) { await page.mouse.wheel(0, 600); await page.waitForTimeout(90); }
  await page.waitForTimeout(800);
  await page.click('.unit-switch button:has-text("Kilometers")'); await page.waitForTimeout(300);
  await page.click('.unit-switch button:has-text("Kilometers")'); await page.waitForTimeout(300);
  await page.click('.unit-switch button:has-text("Miles")'); await page.waitForTimeout(300);
  const toBottom = async () => {
    for (let i = 0; i < 80 && await page.evaluate(() => window.scrollY + innerHeight < document.documentElement.scrollHeight - 2); i++) { await page.mouse.wheel(0, 900); await page.waitForTimeout(60); }
    await page.waitForTimeout(400);
  };
  // Story A, read to the end, then back to the (much longer) home page by the header logo: a client-side navigation.
  await toResearch(page);
  await page.evaluate(selector => document.querySelector(selector).click(), HOME_STORY);
  await page.waitForURL(url => new URL(url).pathname.startsWith('/stories/'));
  const storyA = new URL(page.url()).pathname;
  // The address changes before the story is on screen; its page view and hero go out once it renders, which a slow
  // runner can take seconds to do (CI, October 22, 2026: the round-numbers story had not rendered 2.9 s after its
  // address changed, so it sent neither). Wait for the story itself, then the usual pause.
  await page.waitForSelector('.story-page', { timeout: 30000 });
  await page.waitForTimeout(1500);
  await toBottom();
  const feedback = page.locator('.page-feedback');
  await feedback.locator('button:has-text("No")').click();
  await feedback.locator('button:has-text("The numbers look wrong")').click();
  await feedback.locator('button:has-text("Hard to follow")').click({ force: true });
  await feedback.locator('button:has-text("Yes")').click({ force: true });
  h.check('feedback says thank you', /Thank you/.test(await feedback.locator('[role="status"]').innerText()));
  // The reasons and the thank-you lengthen the page below the furthest point read, and PostHog measures depth against
  // the page's height when the next page view goes out: on a short story (pacing types is under three phone screens
  // since round 3) that alone drops a read to the end under 0.9, so the reader reads on to the new end first.
  await toBottom();
  await page.waitForTimeout(800);
  await page.locator('a.site-title').click();
  await page.waitForURL(url => new URL(url).pathname === '/');
  await page.waitForSelector('#hero-title', { timeout: 30000 });
  await page.waitForTimeout(1500);
  // Story B, read to the end, then the tab leaves the site with a full load: the story's own $pageleave.
  await toResearch(page);
  const storyB = await page.evaluate(([selector, a]) => [...document.querySelectorAll(selector)].map(el => new URL(el.href).pathname).find(href => href !== a), [HOME_STORY, storyA]);
  await page.evaluate(([selector, href]) => [...document.querySelectorAll(selector)].find(el => new URL(el.href).pathname === href).click(), [HOME_STORY, storyB]);
  await page.waitForURL(url => new URL(url).pathname === storyB);
  await page.waitForSelector('.story-page', { timeout: 30000 });
  await page.waitForTimeout(1500);
  // A reader sees the hero before scrolling past it. On a slow runner the hero's section view can still be in the
  // SDK's batch when the fixed pause ends (CI, November 5, 2026: round numbers sent no hero before the full load to
  // /about; it passed 3 of 3 locally). Wait, up to 15 s, until it has been sent; the check below still needs exactly one.
  await waitFor(() => named(run, 'section_viewed').some(p => p.section === 'hero' && p.$pathname === storyB), 15000);
  await toBottom();
  await page.waitForTimeout(800);
  await page.goto(SITE + '/about', { waitUntil: 'load' });
  // On /about the visitor only scrolls, never taps, and closes the tab: its Web Vitals still go out as it closes.
  // Chromium stops recording LCP at the first scroll, and on a busy runner the load event can come before the first
  // paint, so a scroll straight after it left no LCP at all (October 22, 2026: FCP and CLS sent, LCP missing). A reader
  // scrolls what is painted: wait for the page's first LCP entry, then scroll.
  await page.evaluate(() => new Promise(resolve => {
    setTimeout(resolve, 10000);
    try { new PerformanceObserver((list, observer) => { if (list.getEntries().length) { observer.disconnect(); resolve(); } }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch { resolve(); }
  }));
  for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 700); await page.waitForTimeout(120); }
  await page.waitForTimeout(2500);
  await run.closePage(page, { unload: true });
  await new Promise(resolve => setTimeout(resolve, 1500));
  await run.close();

  const views = named(run, '$pageview');
  h.check('the first page view carries the Instagram tags', views[0] && views[0].$pathname === '/' && views[0].utm_source === 'instagram' && views[0].utm_medium === 'social' && views[0].utm_content === 'bio', shown(views.slice(0, 1)));
  h.check('later page views carry no tags', views.slice(1).every(p => !Object.keys(p).some(k => k.startsWith('utm_'))), shown(views.slice(1)));
  // On the first home page view (the visit comes back to / later, which is a page view of its own).
  const sections = named(run, 'section_viewed').filter(p => p.$pathname === '/' && views[0] && p.$pageview_id === views[0].$pageview_id).map(p => p.section);
  h.check('each home section is counted once, in page order', JSON.stringify(sections) === JSON.stringify(order), { sent: sections, page: order });
  // The home page's sections since October 16, 2026, and none of them a chapter-* (autopilot/metrics.md counts those on /).
  h.check('the home page marks hero, paths, guide, stakes and cta, in that order', JSON.stringify(order) === JSON.stringify(HOME_SECTIONS), order);
  h.check('no chapter-* section is sent from the home page', !named(run, 'section_viewed').some(p => p.$pathname === '/' && String(p.section).startsWith('chapter-')), shown(named(run, 'section_viewed').filter(p => p.$pathname === '/')));
  // Once the SDK has loaded, the site's events join its batch (sent every few seconds) instead of one request each.
  const perRequest = run.sent.map(r => (r.events || []).filter(e => e.event === 'section_viewed').length).filter(n => n);
  h.check('section views are sent in batches, not one request each', perRequest.some(n => n >= 2), perRequest);
  h.check('units_changed only on a real change (km, then mi)', JSON.stringify(named(run, 'units_changed').map(p => p.units)) === '["km","mi"]', shown(named(run, 'units_changed')));
  const story = views.find(p => p.$pathname === storyA);
  // 2026-12-19: the page after the home page is /research now (the story follows it), so /research's page view is the
  // one that names the home page and its reading figures; the story's names /research.
  const research = views.find(p => p.$pathname === '/research');
  h.check('the page view after the home page names it and its reading figures', research && research.$prev_pageview_pathname === '/' && Number.isInteger(research.$prev_pageview_duration) && research.$prev_pageview_max_scroll_percentage > 0, research && shown([research]));
  h.check('the story\'s page view names /research and its reading figures', story && story.$prev_pageview_pathname === '/research' && Number.isInteger(story.$prev_pageview_duration) && typeof story.$prev_pageview_max_scroll_percentage === 'number', story && shown([story]));
  // A story read to the end, then a client-side navigation to a longer page, stays read to the end (the next page's
  // height does not count), under the story's own path.
  const home = views.find(p => p.$pathname === '/' && p.$prev_pageview_pathname === storyA);
  // The client-side return to /: one hero on /, under the / page view. The story's page view, still open as the router
  // puts the home page in place, must not count it too. (Stories mark a hero of their own since the October 17, 2026
  // redesign; those are checked below, each once under its story's page view.)
  const heroes = named(run, 'section_viewed').filter(p => p.section === 'hero' && p.$pathname === '/' && (!views[0] || p.$pageview_id !== views[0].$pageview_id));
  h.check('after a client-side navigation to /, exactly one hero, carrying the / page view\'s $pageview_id', home && heroes.length === 1 && heroes[0].$pageview_id === home.$pageview_id, { home: home && home.$pageview_id, heroes: heroes.map(p => `${p.$pathname} ${p.$pageview_id}`) });
  const storyHeroes = [storyA, storyB].map(path => named(run, 'section_viewed').filter(p => p.section === 'hero' && p.$pathname === path));
  h.check('each story read marks its hero once, under its own page view', storyHeroes.every((list, i) => list.length === 1 && list[0].$pageview_id === (views.find(p => p.$pathname === [storyA, storyB][i]) || {}).$pageview_id), storyHeroes.map(list => list.map(p => `${p.$pathname} ${p.$pageview_id}`)));
  const viewPath = new Map(views.map(p => [p.$pageview_id, p.$pathname]));
  const misfiled = named(run, 'section_viewed').filter(p => viewPath.get(p.$pageview_id) !== p.$pathname);
  h.check('every section view carries the page view of its own page', !misfiled.length, misfiled.map(p => `${p.section} ${p.$pathname} ${p.$pageview_id}`));
  h.check('after a story read to the end, the next page view reports it read to the end', home && home.$prev_pageview_max_scroll_percentage >= 0.9 && home.$prev_pageview_max_content_percentage >= 0.9, home ? shown([home]) : shown(views));
  h.check('one answer and one reason per page view', JSON.stringify(named(run, 'page_feedback').map(p => p.answer)) === '["no"]' && JSON.stringify(named(run, 'page_feedback_reason').map(p => p.reason)) === '["numbers_look_wrong"]', shown([...named(run, 'page_feedback'), ...named(run, 'page_feedback_reason')]));
  const leave = named(run, '$pageleave');
  h.check('$pageleave with the time on page and scroll depth', leave.some(p => Number.isInteger(p.$prev_pageview_duration) && typeof p.$prev_pageview_max_scroll_percentage === 'number'), shown(leave));
  // The story the tab left with a full load: its $pageleave names it, read to the end. autopilot/metrics.md counts a
  // story read to the end on $pageview or $pageleave with $prev_pageview_pathname under /stories/ and depth >= 0.9.
  const storyLeave = leave.find(p => p.$pathname === storyB);
  h.check('the story\'s $pageleave names the story and its depth', storyLeave && storyLeave.$prev_pageview_pathname === storyB && storyLeave.$prev_pageview_max_scroll_percentage >= 0.9 && Number.isInteger(storyLeave.$prev_pageview_duration), shown(leave));
  const readToEnd = [...views, ...leave].filter(p => String(p.$prev_pageview_pathname).startsWith('/stories/') && Number(p.$prev_pageview_max_scroll_percentage) >= 0.9);
  h.check('the metrics\' "story read to the end" signal counts both stories, once each', JSON.stringify(readToEnd.map(p => `${p.event}:${p.$prev_pageview_pathname}`).sort()) === JSON.stringify([`$pageleave:${storyB}`, `$pageview:${storyA}`].sort()), shown(readToEnd));
  if (storyLeave) h.note(`a story's $pageleave as sent: ${shown([storyLeave])[0]} ${JSON.stringify({ $prev_pageview_pathname: storyLeave.$prev_pageview_pathname, $prev_pageview_duration: storyLeave.$prev_pageview_duration, $prev_pageview_max_scroll_percentage: storyLeave.$prev_pageview_max_scroll_percentage })}`);
  // No tap on /about: LCP and CLS (and FCP) still go out as the tab closes, in one beacon.
  const aboutVitals = named(run, '$web_vitals').filter(p => p.$pathname === '/about');
  h.check('closing a tab without a tap sends its LCP, CLS and FCP', aboutVitals.some(p => Number.isInteger(p.$web_vitals_LCP_value) && typeof p.$web_vitals_CLS_value === 'number' && Number.isInteger(p.$web_vitals_FCP_value)), shown(named(run, '$web_vitals')));
  h.check('Web Vitals carry no page-view ID', named(run, '$web_vitals').every(p => !('$pageview_id' in p)), shown(named(run, '$web_vitals')));
  experimentChecks(h, run);
}

// A tool: junk tags, edits, copy, print; errors by kind; the runner search; Web Vitals.
async function using(h) {
  const run = await h.run('tools', { ...PHONE, plant: h.inspect.experimentPlant(), expectErrors: [/E2E sentinel/] });
  await run.context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: SITE });
  const page = await run.newPage();
  await page.goto(SITE + '/tools/pace-calculator?utm_source=instagram&utm_campaign=Private+Name', { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  h.check('junk tags leave the address too', !new URL(page.url()).search.includes('utm_'), page.url());
  const time = page.getByLabel('Time', { exact: true });
  await type(page, time, '3:17:43');
  await type(page, time, '3:16:41');
  await page.locator('.share-bar button:has-text("Copy link")').first().click();
  await page.waitForTimeout(300);
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  await page.waitForTimeout(300);
  await page.evaluate(sentinel => { setTimeout(() => { throw new Error(sentinel + ' thrown'); }, 0); }, SENTINEL);
  await page.waitForTimeout(300);
  await page.evaluate(sentinel => { Promise.reject(new Error(sentinel + ' rejected')); }, SENTINEL);
  await page.waitForTimeout(300);
  await page.evaluate(sentinel => { setTimeout(() => { throw new Error(sentinel + ' again'); }, 0); }, SENTINEL);
  await page.evaluate(() => { const img = new Image(); img.src = '/no-such-image.png?E2E%20sentinel'; document.body.appendChild(img); });
  // 1.5 s since December 25, 2026 (0.8 before): an error within a second of leaving a page counts as one of the leaving.
  await page.waitForTimeout(1500);
  // The pace chart's view switch and paging are edits too (outside .tool-workspace).
  await page.goto(SITE + '/tools/pace-calculator?view=chart', { waitUntil: 'load' });
  await page.waitForTimeout(1000);
  await page.locator('.pace-chart button:has-text("Faster paces")').click();
  await page.locator('.pace-chart button:has-text("Slower paces")').click();
  await page.waitForTimeout(500);
  // A script that fails as the page is left, as the apps' browsers on Android do; it names one of the site's own files.
  await page.evaluate(sentinel => { const script = document.createElement('script'); script.textContent = `setTimeout(() => { throw new Error('${sentinel} leaving'); }, 0)\n//# sourceURL=${location.origin}/_next/static/chunks/e2e-leaving.js`; document.head.appendChild(script); }, SENTINEL);
  await page.waitForTimeout(150);
  await page.goto(SITE + '/runners', { waitUntil: 'load' });
  await page.waitForSelector('#runner-name:not([disabled])', { timeout: 30000 });
  // November 20, 2026: a two-word name, so the search lists whole-word matches at once. The one common surname typed
  // here before lists no name recorded under that word alone, and since the index leaves gained each row's first and
  // latest race its names that start with the word plan 335 KB, past the 300 KB loaded unasked, so the page now asks
  // for a press and the search completes with no match listed. The checks below are unchanged.
  await page.locator('#runner-name').pressSequentially('John Smith', { delay: 15 });
  await page.click('button[type="submit"]');
  await page.waitForSelector('.runner-matches li', { timeout: 30000 });
  await page.locator('#runner-name').fill('');
  await page.locator('#runner-name').pressSequentially('Qzxqzxq', { delay: 15 });
  await page.click('button[type="submit"]');
  await page.waitForTimeout(2500);
  // The ways on after no match are fixed addresses: the search text goes nowhere.
  await page.locator('.runner-nomatch-next a:has-text("Ask for your race")').click();
  await page.waitForURL(/\/request-analysis/);
  const onward = page.url();
  await page.waitForTimeout(800);
  // Web Vitals on a fresh load: an interaction, then the tab is hidden.
  await page.goto(SITE + '/tools/predictor', { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  await page.mouse.click(200, 400);
  await page.keyboard.press('Tab');
  await page.waitForTimeout(3500);
  await run.closePage(page, { unload: true });
  await new Promise(resolve => setTimeout(resolve, 1500));
  await run.close();

  // The broken image is the test's own element, so a recording may show it; no event may name it.
  run.options.needles = ['3:17:43', '3:16:41', 'John Smith', 'Qzxqzxq', { needle: 'no-such-image', allowAt: IN_RECORDING }];
  const first = named(run, '$pageview')[0];
  h.check('no campaign tags when one tag is not on the list', first && !Object.keys(first).some(k => k.startsWith('utm_')), first && shown([first]));
  const tool = named(run, 'tool_used');
  const calculator = tool.filter(p => p.$pathname === '/tools/pace-calculator').map(p => p.action);
  h.check('tool_used: one edit per page view, then copy_link and print', JSON.stringify(calculator) === '["edit","copy_link","print","edit"]', shown(tool));
  // December 25, 2026: an error says when it came (phase) and whose script it was (source); the kinds are as before, and the
  // third is the one planted that day on the pace chart, thrown as the page is left. A script the test's own evaluate()
  // runs has no address, so no source; the planted one names a file of the site's.
  const failures = named(run, 'site_error').filter(p => p.$pathname === '/tools/pace-calculator');
  h.check('site_error by kind, once per kind per page view, with when it came and whose script it was; a failed image is not one',
    JSON.stringify(failures.map(p => `${p.category} ${p.phase} ${p.source}`)) === '["js_error use none","unhandled_rejection use none","js_error exit own"]', shown(named(run, 'site_error')));
  const search = named(run, 'runner_search_completed').map(p => `${p.outcome}:${p.results}`);
  h.check('runner_search_completed with its result band', search.includes('matches:6+') && search.includes('no_matches:0'), search);
  // December 25, 2026: the link names the page it stands on, always the same words, so the request page asks what is missing.
  h.check('a link on from no match carries no search text', new URL(onward).pathname === '/request-analysis' && new URL(onward).search === '?about=/runners' && !onward.includes('Qzxqzxq'), onward);
  // A tap, then the tab closes: all four values go out as it closes, INP and CLS included.
  const vitals = named(run, '$web_vitals').filter(p => p.$pathname === '/tools/predictor');
  h.check('closing a tab after a tap sends its LCP, INP, CLS and FCP', vitals.some(p => ['LCP', 'INP', 'FCP'].every(k => Number.isInteger(p[`$web_vitals_${k}_value`])) && typeof p.$web_vitals_CLS_value === 'number'), shown(named(run, '$web_vitals')));
  if (vitals.length) h.note(`$web_vitals as sent: ${JSON.stringify(Object.fromEntries(Object.entries(vitals[0]).filter(([k]) => k.startsWith('$web_vitals_') || k === '$pathname')))}`);
  experimentChecks(h, run);
}

// December 25, 2026: the ways on a visitor takes (link_followed: the part of the page the link stood in, and the page it
// leads to), how long each page was on screen (page_read), and the two questions added that day: "Which race did you
// expect to find?" after a search that found nobody, and the lists' "Did you find what you came for?".
async function waysOn(h) {
  const run = await h.run('ways on', { ...PHONE, needles: ['Qzxqzxq', 'Zzqxzzqx'] });
  const page = await run.newPage();
  const at = async pathname => { await page.waitForURL(url => new URL(url).pathname === pathname); await page.waitForTimeout(1200); };
  await page.goto(SITE + '/', { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  await page.locator('.home-door-others a:has-text("Find a runner")').click();
  await at('/runners');
  await page.waitForSelector('#runner-name:not([disabled])', { timeout: 30000 });
  const search = async name => {
    await page.locator('#runner-name').fill('');
    await page.locator('#runner-name').pressSequentially(name, { delay: 15 });
    await page.click('button[type="submit"]');
    await page.waitForTimeout(2500);
    await page.waitForSelector('.runner-nomatch-next', { timeout: 15000 });
  };
  await search('Qzxqzxq');
  const missed = page.locator('.runner-missed');
  const asked = await missed.locator('.page-feedback-label').innerText();
  // The page's own "Was this useful?" waits for that answer, then comes back: a No after an empty search counts too.
  const own = page.locator('.end-strip .page-feedback'), waited = !await own.isVisible();
  await missed.locator('button:has-text("A half marathon")').click();
  await missed.locator('button:has-text("Not sure")').click({ force: true });
  const thanked = await missed.locator('[role="status"]').innerText();
  const back = await own.isVisible();
  // A second empty search in the same page load does not ask again.
  await search('Zzqxzzqx');
  const again = await page.locator('.runner-missed button[aria-pressed="false"]:not([aria-disabled="true"])').count();
  await page.locator('.runner-nomatch-next a:has-text("Ask for your race")').click();
  await at('/request-analysis');
  // The form fits what was pressed: it asks for a word about that page, and the draft names it.
  await page.locator('#analysis-question').fill('Zzqxzzqx');
  const form = () => page.evaluate(() => ({ title: document.querySelector('h1').textContent, ask: document.querySelector('label[for="analysis-question"]').textContent, draft: new URL(document.querySelector('.request-other a[href^="https://mail.google.com/"]').href).searchParams.get('body') }));
  const more = await form();
  // The footer's own link to this page keeps it up and takes the other page's name out of the address, so out of the form
  // and the draft too (December 25, 2026, third review); what was typed stays, and a link to the same page is not followed.
  await page.locator('.site-footer a[href="/request-analysis"]').click();
  await page.waitForFunction(() => !location.search, null, { timeout: 10000 });
  await page.waitForTimeout(300);
  const plain = await form();
  await page.locator('.site-header .nav-toggle').click();
  await page.waitForSelector('#site-sheet.is-open');
  await page.waitForTimeout(500);
  await page.locator('#site-menu a[href="/courses"]').click();
  await at('/courses');
  // Read to the end; then another app comes to the front, and the visitor comes back: the browser's own event, with the
  // state it reports. The second time adds about 1 s on screen and none of the 4 s away; the rest pass the limit of five.
  const hide = () => page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange', { bubbles: true })); });
  const show = () => page.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange', { bubbles: true })); });
  for (let i = 0; i < 80 && await page.evaluate(() => scrollY + innerHeight < document.documentElement.scrollHeight - 2); i++) { await page.mouse.wheel(0, 900); await page.waitForTimeout(60); }
  await page.waitForTimeout(500);
  await hide(); await page.waitForTimeout(4000); await show();
  await page.waitForTimeout(1000);
  for (let i = 0; i < 6; i++) { await hide(); await page.waitForTimeout(80); await show(); await page.waitForTimeout(80); }
  const feedback = page.locator('.page-feedback');
  const listQuestion = await feedback.locator('.page-feedback-label').first().innerText();
  await feedback.locator('button:has-text("No")').click();
  await feedback.locator('button:has-text("A race")').click();
  await page.waitForTimeout(300);
  const say = await feedback.locator('[role="status"] a').getAttribute('href');
  await page.locator('.doors a[href^="/research"]').click();
  await at('/research');
  await run.closePage(page, { unload: true });
  await new Promise(resolve => setTimeout(resolve, 1500));
  await run.close();

  const followed = named(run, 'link_followed').map(p => `${p.$pathname} ${p.link_from} → ${p.link_to}`);
  h.check('each link followed names its place on the page and the page it leads to', JSON.stringify(followed) === JSON.stringify([
    '/ paths → /runners', '/runners no_match → /request-analysis', '/request-analysis menu → /courses', '/courses next → /research']), followed);
  h.check('a search that found nobody asks which race was expected, once a page load, and one answer counts',
    asked === 'Which race did you expect to find?' && /^Thank you/.test(thanked) && again === 0 && JSON.stringify(named(run, 'runner_search_missed').map(p => p.looking_for)) === '["half"]', { asked, thanked, again, sent: shown(named(run, 'runner_search_missed')) });
  h.check('the page\'s own question waits until that one is answered, then comes back', waited && back, { waited, back });
  h.check('"Ask for your race" and "Tell Andrew more" open the request page on what was missing or wrong, with the page named in the draft',
    more.title === 'Tell Andrew more' && more.ask === 'What should Andrew know?' && more.draft.startsWith('About https://splithappens.run/runners\n\nZzqxzzqx') && say === '/request-analysis?about=/courses', { more, say });
  h.check('the footer\'s "Request an analysis" asks for an idea again, names no page in the draft and keeps what was typed',
    plain.title === 'What should we look at next?' && plain.ask === 'What would you like to understand?' && plain.draft.startsWith('Analysis idea\nZzqxzzqx') && !plain.draft.includes('/runners'), plain);
  h.check('a list asks whether the visitor found what they came for, and what was missing', listQuestion === 'Did you find what you came for?'
    && JSON.stringify(named(run, 'page_feedback').map(p => `${p.question}:${p.answer}`)) === '["found:no"]' && JSON.stringify(named(run, 'page_feedback_reason').map(p => p.reason)) === '["race_missing"]', { listQuestion, sent: shown([...named(run, 'page_feedback'), ...named(run, 'page_feedback_reason')]) });
  const view = named(run, '$pageview').find(p => p.$pathname === '/courses');
  const read = named(run, 'page_read').filter(p => p.$pathname === '/courses'), seconds = read.map(p => p.seconds);
  h.check('page_read: at most five a page view, the time adds up without the time away, read to the end, by a visitor who acted',
    view && read.length === 5 && read.every(p => p.$pageview_id === view.$pageview_id && p.depth >= 0.9 && p.acted === 'yes')
      && seconds.every((s, i) => !i || s >= seconds[i - 1]) && seconds[1] - seconds[0] >= 1 && seconds[4] - seconds[0] <= 3, shown(read));
  const last = named(run, 'page_read').filter(p => p.$pathname === '/research');
  h.check('page_read: closing the tab sends the last page its own time, by a visitor who did nothing on it', last.length === 1 && last[0].seconds >= 1 && last[0].seconds <= 5 && last[0].acted === 'no', shown(last));
}

// December 25, 2026: the parts of a page a visitor uses (part_used), each once a page view and never what was picked or
// typed. A finger that scrolls the page from a chart, or a mouse that passes over one, uses nothing; a finger's drag along
// a chart does, though it makes no click.
async function partsUsed(h) {
  const run = await h.run('parts used', { ...PHONE, needles: ['Qzxqzxq'] });
  const page = await run.newPage();
  const finger = await run.context.newCDPSession(page);
  const swipe = async (locator, dx, dy) => {
    await locator.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.waitForTimeout(300);
    const box = await locator.boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2, from = await page.evaluate(() => scrollY);
    await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 8; i++) { await finger.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / 8, y: y + dy * i / 8 }] }); await page.waitForTimeout(16); }
    await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(400);
    return Math.abs(await page.evaluate(() => scrollY) - from);
  };
  const open = async pathname => { await page.goto(SITE + pathname, { waitUntil: 'load' }); await page.waitForTimeout(1500); };
  await open('/stories/round-numbers');
  const scrolled = await swipe(page.locator('.scrub-area').first(), 0, -160);
  await open('/stories/courses');
  const place = () => page.locator('.scrub [role="slider"]').first().getAttribute('aria-valuenow'), before = await place();
  const still = await swipe(page.locator('.scrub-area').first(), 90, 4);
  const moved = await place() !== before;
  await open('/stories/half-to-full');
  await page.locator('.scrub .step-prev').first().tap();
  await page.locator('.guess button:has-text("Lock it in")').first().tap();
  await page.locator('a.frame-act').tap();
  // A guess skipped is no guess: the same page again, where Skip is all that is pressed.
  await open('/stories/half-to-full');
  await page.locator('.guess button:has-text("Skip")').first().tap();
  await page.waitForSelector('.guess.is-revealed', { timeout: 6000 });
  await open('/courses');
  await page.locator('#race-find').pressSequentially('Qzxqzxq', { delay: 15 });
  await page.locator('.race-finder-clear').tap();
  await page.locator('.course-sort-bar button[aria-pressed="false"]').first().tap();
  await page.locator('.course-sort-bar button[aria-pressed="false"]').first().tap();
  await page.locator('.site-header .nav-toggle').tap();
  await page.waitForSelector('#site-sheet.is-open');
  await open('/courses/boston');
  await page.locator('.course-toc-tab').nth(1).tap();
  await page.waitForTimeout(800);
  await page.locator('details.course-numbers > summary').tap();
  await open('/');
  await page.locator('.home-replay-pp').tap({ timeout: 20000 });
  await page.waitForTimeout(500);
  await run.close();
  const used = named(run, 'part_used').map(p => `${p.$pathname} ${p.part}`);
  h.check('part_used: each part once a page view, in the order used, and none for a scroll that starts on a chart or a guess skipped', scrolled > 60 && still < 20 && moved
    && JSON.stringify(used) === JSON.stringify(['/stories/courses chart', '/stories/half-to-full chart', '/stories/half-to-full guess', '/stories/half-to-full table', '/courses race_finder', '/courses choice', '/courses menu', '/courses/boston contents', '/courses/boston fold', '/ replay']), { scrolled, still, moved, used });

  const desk = await h.run('parts used with a mouse and keys', {});
  const wide = await desk.newPage();
  await wide.goto(SITE + '/charts/12', { waitUntil: 'load' });
  await wide.waitForTimeout(1500);
  await wide.locator('.cframe-plot').hover();
  await wide.mouse.wheel(0, 300);
  await wide.waitForTimeout(300);
  await wide.locator('.cframe-plot').focus();
  await wide.keyboard.press('Tab');
  await wide.goto(SITE + '/charts/14', { waitUntil: 'load' });
  await wide.waitForTimeout(1500);
  await wide.locator('.cframe-plot').focus();
  await wide.keyboard.press('ArrowRight');
  await wide.keyboard.press('ArrowRight');
  await wide.locator('button.frame-act').click();
  await wide.waitForTimeout(300);
  // Chart 3 is a still picture: a press on it moves nothing.
  await wide.goto(SITE + '/charts/3', { waitUntil: 'load' });
  await wide.waitForTimeout(1500);
  const picture = await wide.locator('.cframe-plot').count() === 1 && await wide.locator('.cframe-walk').count() === 0;
  await wide.locator('.cframe-plot').click();
  await wide.goto(SITE + '/charts', { waitUntil: 'load' });
  await wide.waitForTimeout(1500);
  await wide.locator('.chart-filter-chip').nth(1).click();
  await wide.waitForTimeout(300);
  // The pace charts are a page to print, with one switch: both count as the tool they are.
  await wide.goto(SITE + '/tools/marathon-pace-chart', { waitUntil: 'load' });
  await wide.waitForTimeout(1500);
  // window.print() would open the print dialog: the page's beforeprint stands in for it.
  await wide.evaluate(() => { window.print = () => { window.dispatchEvent(new Event('beforeprint')); window.dispatchEvent(new Event('afterprint')); }; });
  await wide.locator('.goal-chart-controls button:has-text("Every mile")').click();
  await wide.locator('.goal-chart-controls button:has-text("Print chart")').click();
  await wide.waitForTimeout(500);
  await desk.close();
  const keyed = named(desk, 'part_used').map(p => `${p.$pathname} ${p.part}`);
  h.check('part_used: a chart moved with the keys, its table and a list\'s topic, and nothing for a mouse passing over a chart, the Tab key or a chart that is a still picture', picture && JSON.stringify(keyed) === '["/charts/14 chart","/charts/14 table","/charts choice"]', { picture, keyed });
  const paceChart = named(desk, 'tool_used').map(p => `${p.$pathname} ${p.action}`);
  h.check('tool_used: the pace chart\'s columns and its print', JSON.stringify(paceChart) === '["/tools/marathon-pace-chart edit","/tools/marathon-pace-chart print"]', paceChart);
}

// Keeping a page or passing it on, in an ordinary phone browser: closing the share sheet is nothing, a picture handed to
// it (or downloaded, where it takes no files) is one kept, a copied link one passed on. In a tool the link stays the
// tool's own action.
async function kept(h) {
  const run = await h.run('kept', { ...PHONE });
  await run.context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: SITE });
  const page = await run.newPage();
  await page.goto(SITE + '/stories/final-kick', { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  const row = page.locator('.share-row[data-share-row]').last();
  await row.scrollIntoViewIfNeeded();
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), row.locator('.share-verb:has-text("Save image")').click()]);
  const file = download.suggestedFilename();
  await page.waitForTimeout(2300);
  await page.evaluate(() => {
    window.__e2eShares = 0;
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: data => Boolean(data && data.files) });
    Object.defineProperty(navigator, 'share', { configurable: true, value: async () => { window.__e2eShares += 1; if (window.__e2eShares === 1) throw new DOMException('Share canceled', 'AbortError'); } });
  });
  for (let i = 1; i <= 2; i++) {
    await row.locator('.share-verb:has-text("Save image")').click();
    await waitFor(() => page.evaluate(n => window.__e2eShares === n, i), 10000, 100);
    await page.waitForTimeout(400);
  }
  await row.locator('.share-verb:has-text("Copy link")').click();
  await page.waitForTimeout(500);
  await page.goto(SITE + '/tools/plan?course=berlin&goal=3:30', { waitUntil: 'load' });
  await page.waitForSelector('.plan-actions', { timeout: 20000 });
  await page.waitForTimeout(800);
  await page.locator('.plan-actions button:has-text("Save pace card")').click();
  await page.waitForSelector('.pace-card-save-button:not([disabled])', { timeout: 20000 });
  const [card] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.locator('.pace-card-save-button').click()]);
  const cardFile = card.suggestedFilename();
  await page.waitForTimeout(800);
  await run.close();
  const sent = named(run, 'page_shared').map(p => `${p.$pathname} ${p.item} ${p.method}`);
  h.check('a story\'s picture downloaded, then handed to the share sheet (a closed sheet is nothing), and its link copied', /\.png$/.test(file) && JSON.stringify(sent.filter(s => s.startsWith('/stories/'))) === JSON.stringify(
    ['/stories/final-kick page save_image', '/stories/final-kick page save_image', '/stories/final-kick page copy_link']), { file, sent });
  h.check('the pace card: opened once, then its picture saved; neither is an edit of the plan', /\.png$/.test(cardFile) && named(run, 'pace_card_opened').length === 1
    && JSON.stringify(sent.filter(s => s.startsWith('/tools/'))) === '["/tools/plan pace_card save_image"]' && !named(run, 'tool_used').length, { cardFile, sent, used: shown(named(run, 'tool_used')) });
  h.check('nothing failed, so no button_failed', !named(run, 'button_failed').length, shown(named(run, 'button_failed')));
}

// A browser inside another app (Instagram's, nearly half of the visits in December 2026): it takes a press of Save image or
// Print and does nothing. The page says what to do instead, and the press is one that did nothing (button_failed), never a
// picture kept or a page printed. Its clipboard may refuse too; the older way of copying then still works.
const IN_INSTAGRAM = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 360.0.0.30.109 (iPhone15,2; iOS 18_1; en_US; en; scale=3.00; 1179x2556; 0)';
async function insideAnApp(h) {
  const run = await h.run('inside an app', { ...PHONE, userAgent: IN_INSTAGRAM, initScript: () => {
    window.print = () => {};
    Object.defineProperty(Navigator.prototype, 'share', { configurable: true, value: async () => { throw new DOMException('Permission denied', 'NotAllowedError'); } });
    Object.defineProperty(Navigator.prototype, 'clipboard', { configurable: true, get: () => ({ writeText: async () => { throw new DOMException('Write permission denied.', 'NotAllowedError'); } }) });
    document.addEventListener('copy', () => { window.__e2eCopied = document.activeElement && document.activeElement.value; });
  } });
  const page = await run.newPage();
  let downloads = 0;
  page.on('download', () => { downloads += 1; });
  await page.goto(SITE + '/stories/final-kick', { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  const row = page.locator('.share-row[data-share-row]').last();
  await row.scrollIntoViewIfNeeded();
  await row.locator('.share-verb:has-text("Save image")').click();
  await page.waitForSelector('#hold-picture', { timeout: 15000 });
  await page.waitForTimeout(600);
  const held = await page.evaluate(() => { const sheet = document.querySelector('#hold-picture'), img = sheet.querySelector('img'), box = img.getBoundingClientRect();
    return { words: sheet.querySelector('.hold-picture-how').textContent, drawn: img.complete && img.naturalWidth > 0, width: Math.round(box.width), inside: box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight, overflow: document.documentElement.scrollWidth - innerWidth }; });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  await row.locator('.share-verb:has-text("Copy link")').click();
  await page.waitForTimeout(500);
  const copied = await page.evaluate(() => window.__e2eCopied || '');
  // Share refused: the link is copied instead, and the row says so.
  await page.waitForTimeout(2200);
  await page.evaluate(() => { window.__e2eCopied = ''; });
  await row.locator('.share-verb:has-text("Share")').click();
  await page.waitForTimeout(600);
  const refused = { copied: await page.evaluate(() => window.__e2eCopied || ''), row: await row.innerText() };
  await page.goto(SITE + '/tools/plan?course=berlin&goal=3:30', { waitUntil: 'load' });
  await page.waitForSelector('.plan-actions', { timeout: 20000 });
  await page.waitForTimeout(800);
  await page.locator('.plan-actions button:has-text("Print wristband")').click();
  await page.waitForSelector('.plan-actions .print-blocked', { timeout: 6000 }).catch(() => {});
  const blocked = await page.locator('.plan-actions .print-blocked').innerText().catch(() => '');
  await page.locator('.plan-actions button:has-text("Save pace card")').click();
  await page.waitForSelector('.pace-card-save-button:not([disabled])', { timeout: 20000 });
  await page.locator('.pace-card-save-button').click();
  await page.waitForTimeout(800);
  const cardSays = await page.locator('.pace-card-save-note').innerText();
  // The race report's sheet on a small phone: what to do with the picture is said beside the press, on the screen (December
  // 25, 2026, second review: it stood at the sheet's foot, under the screen's edge, so the press seemed to do nothing).
  await page.setViewportSize({ width: 375, height: 560 });
  await page.goto(`${SITE}/report?s=${REPORT_S}&course=berlin`, { waitUntil: 'load' });
  await page.locator('.race-report-actions .race-report-share-open').click();
  await page.waitForSelector('.race-report-sheet.is-open img.race-report-preview', { timeout: 20000 });
  await page.waitForTimeout(500);
  await page.locator('.race-report-sheet [data-report-save]').click();
  await page.waitForTimeout(900);
  const sheet = await page.evaluate(() => { const note = document.querySelector('.race-report-sheet .race-report-note'), box = note.getBoundingClientRect(), at = document.elementFromPoint(box.left + 6, box.top + box.height / 2);
    return { words: note.textContent, top: Math.round(box.top), bottom: Math.round(box.bottom), height: innerHeight, seen: box.height > 0 && box.top >= 0 && box.bottom <= innerHeight && at === note }; });
  // Its share sheet refused: a press that did nothing, not an error of the site's (December 25, 2026, third review).
  await page.locator('.race-report-sheet .race-report-share-native').click();
  await page.waitForFunction(() => /^Sharing/.test(document.querySelector('.race-report-sheet .race-report-note').textContent), null, { timeout: 6000 }).catch(() => {});
  const reportShare = await page.locator('.race-report-sheet .race-report-note').innerText();
  await waitFor(() => named(run, 'button_failed').some(p => p.$pathname === '/report' && p.action === 'share'), 15000, 100); // as after the report's own presses below
  await run.close();
  h.check('Save image shows the picture to press and hold, whole on the screen, and downloads nothing', held.words === 'Press and hold the picture to save it. If nothing happens, open this page in Safari or Chrome.' && held.drawn && held.inside && held.width >= 200 && held.overflow <= 1 && !downloads, { held, downloads });
  h.check('Copy link still copies the page\'s address where the clipboard refuses', copied === SITE + '/stories/final-kick', copied);
  h.check('a refused Share copies the link instead and says so', refused.copied === SITE + '/stories/final-kick' && /Link copied/.test(refused.row), refused);
  h.check('the report\'s Save image says on the screen, at 375 by 560, how to keep the picture', sheet.seen && /^Press and hold the image above to save it\./.test(sheet.words), sheet);
  h.check('the report\'s refused share says so and points to Save image, and is no site_error', reportShare === 'Sharing did not work here. Try Save image.' && !named(run, 'site_error').length, { reportShare, errors: shown(named(run, 'site_error')) });
  h.check('Print says to open the page in Safari or Chrome, and the pace card to press and hold', /cannot print\. Open this page in Safari or Chrome/.test(blocked) && /Press and hold the picture to save it/.test(cardSays), { blocked, cardSays });
  h.check('each press that did nothing is one button_failed, and no print, save or edit is counted',
    JSON.stringify(named(run, 'button_failed').map(p => `${p.$pathname} ${p.action}`)) === '["/stories/final-kick save_image","/stories/final-kick share","/tools/plan print","/tools/plan save_image","/report save_image","/report share"]'
      && JSON.stringify(named(run, 'page_shared').map(p => `${p.item} ${p.method}`)) === '["page copy_link","page copy_link"]' && !named(run, 'tool_used').length, shown([...named(run, 'button_failed'), ...named(run, 'page_shared'), ...named(run, 'tool_used')]));
}

// The way to @run_with_kam (components/FollowRow.tsx, December 26, 2026): in Instagram's own browser a tap takes the app's
// address, and the link reads as the web page again at once. While the page stays on screen nothing opened: the row says
// so and the next tap takes the web page. A page the app has covered says nothing, and neither does any other browser.
// Each tap is a link that leads off the site. The browser is kept from following it here, so no other site is asked.
const ON_ANDROID = 'Mozilla/5.0 (Linux; Android 16; Pixel 9 Pro Build/BP3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36 Instagram 402.0.0.30.85 Android (36/16; 480dpi; 1080x2142; Google; Pixel 9 Pro; caiman; caiman; en_US; 812345678)';
const PROFILE = 'https://www.instagram.com/run_with_kam/';
async function followRow(h) {
  const visit = async (name, userAgent) => {
    const run = await h.run(name, { ...PHONE, ...(userAgent ? { userAgent } : {}) });
    const page = await run.newPage();
    const open = async pathname => {
      await page.goto(SITE + pathname, { waitUntil: 'load' });
      await page.waitForTimeout(1500);
      await page.evaluate(() => { window.__e2eWent = []; window.addEventListener('click', e => { const link = e.target.closest('a.follow-row'); if (link) { window.__e2eWent.push(link.href); e.preventDefault(); } }); });
    };
    const tap = async (selector, wait) => { await page.locator(selector).tap(); await page.waitForTimeout(wait); return page.evaluate(at => { const link = document.querySelector(at); return { went: window.__e2eWent, now: link.href, says: link.parentElement.querySelector('.follow-note').textContent }; }, selector); };
    return { run, page, open, tap };
  };
  const inPage = 'main a.follow-row', inFooter = '.site-footer a.follow-row';
  const iphone = await visit('follow, Instagram on an iPhone', IN_INSTAGRAM);
  await iphone.open('/half');
  const first = await iphone.tap(inPage, 200), late = await iphone.tap(inPage, 1700);
  await iphone.open('/tools/plan');
  await iphone.page.locator(inFooter).tap();
  await iphone.page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange', { bubbles: true })); });
  await iphone.page.waitForTimeout(1800);
  const covered = await iphone.page.evaluate(at => ({ went: window.__e2eWent, says: document.querySelector(at).parentElement.querySelector('.follow-note').textContent }), inFooter);
  await iphone.run.close();
  const android = await visit('follow, Instagram on Android', ON_ANDROID);
  await android.open('/stories/half-to-full');
  const stayed = await android.tap(inPage, 1800), again = await android.tap(inPage, 200);
  await android.run.close();
  const phone = await visit('follow, a phone\'s own browser');
  await phone.open('/');
  const own = await phone.tap(inFooter, 1800);
  await phone.run.close();
  const APP = 'instagram://user?username=run_with_kam', INTENT = /^intent:\/\/www\.instagram\.com\/run_with_kam\/#Intent;.*package=com\.instagram\.android;/;
  const SAYS = 'Nothing opened? Close this page, then tap Follow on @run_with_kam.';
  h.check('inside Instagram on an iPhone a tap on Follow takes the app\'s address, and the link is the web page again at once', first.went[0] === APP && first.now === PROFILE && first.says === '', first);
  h.check('a page still on screen says that nothing opened', late.says === SAYS, late);
  h.check('a page the app has covered says nothing', covered.went[0] === APP && covered.says === '', covered);
  h.check('inside Instagram on Android it takes the app\'s address too, and after a tap that opened nothing the next takes the web page', INTENT.test(stayed.went[0]) && stayed.says === SAYS && again.went.length === 2 && again.went[1] === PROFILE, { stayed, again });
  h.check('any other browser takes the web page, and the row stays as it was', own.went.length === 1 && own.went[0] === PROFILE && own.says === '', own);
  const sent = [iphone, android, phone].map(v => named(v.run, 'link_followed').map(p => `${p.$pathname} ${p.link_from} → ${p.link_to}`));
  h.check('each tap is one link that leads off the site, from the page or the footer', JSON.stringify(sent) === JSON.stringify([
    ['/half page → external', '/half page → external', '/tools/plan footer → external'], ['/stories/half-to-full page → external', '/stories/half-to-full page → external'], ['/ footer → external']]), sent);
}

// A page restored from the back/forward cache. Headless Chromium does not keep pages there under Playwright, so the
// browser's own pagehide and pageshow (persisted) are dispatched: posthog-js sends $pageleave on the first, and the site
// starts a new page view on the second, which must not report the closed one again. What is sent once per page view
// counts once more on the restored page (the first edit, each section seen, each kind of failure, within five failures
// per page load), and "Was this useful?" keeps the answer already given, sending nothing more.
const away = page => page.evaluate(() => { window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })); });
const back = page => page.evaluate(() => { window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); });
async function restored(h) {
  const run = await h.run('back-forward cache', { ...PHONE });
  const page = await run.newPage();
  await page.goto(SITE + '/stories/final-kick', { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, 800); await page.waitForTimeout(100); }
  await page.waitForTimeout(500);
  await away(page);
  await page.waitForTimeout(800);
  await back(page);
  await page.waitForTimeout(1500);
  await run.closePage(page, { unload: true });
  await new Promise(resolve => setTimeout(resolve, 1000));
  await run.close();
  const views = named(run, '$pageview'), leaves = named(run, '$pageleave');
  h.check('the restored page is a new page view, which does not report the one already closed', views.length === 2 && views[1].$pathname === '/stories/final-kick' && !Object.keys(views[1]).some(k => k.startsWith('$prev_pageview_')), shown(views));
  h.check('each page view is closed by its own $pageleave', views.length === 2 && leaves.length === 2 && leaves[0].$prev_pageview_id === views[0].$pageview_id && leaves[1].$prev_pageview_id === views[1].$pageview_id, { views: views.map(p => p.$pageview_id), leaves: leaves.map(p => p.$prev_pageview_id) });

  const signals = await h.run('back-forward cache signals', { ...PHONE, expectErrors: [/E2E sentinel/] });
  const tab = await signals.newPage();
  const restore = async () => { await away(tab); await tab.waitForTimeout(500); await back(tab); await tab.waitForTimeout(1200); };
  // Two uncaught errors, then a rejected promise; then the second a failure is held for, so that none counts as one that
  // came as the page was left (December 25, 2026, third review: such a one no longer uses up a place of the five).
  const fail = async () => {
    for (const how of ['thrown', 'again', 'rejected']) {
      await tab.evaluate(([sentinel, how]) => { if (how === 'rejected') Promise.reject(new Error(sentinel + ' rejected')); else setTimeout(() => { throw new Error(sentinel + ' ' + how); }, 0); }, [SENTINEL, how]);
      await tab.waitForTimeout(250);
    }
    await tab.waitForTimeout(1200);
  };
  // The home page: the sections on screen as it opens count on each page view, once, even scrolled away and back.
  await tab.goto(SITE + '/', { waitUntil: 'load' });
  await tab.waitForTimeout(1500);
  await restore();
  await tab.mouse.wheel(0, 900); await tab.waitForTimeout(400); await tab.mouse.wheel(0, -900); await tab.waitForTimeout(800);
  // A tool: an edit, two kinds of failure and an answer; restored, the same again and a failed file; restored again,
  // failures that would be the sixth and seventh of the page load.
  await tab.goto(SITE + '/tools/pace-calculator', { waitUntil: 'load' });
  await tab.waitForTimeout(1200);
  const time = tab.getByLabel('Time', { exact: true });
  await type(tab, time, '3:17:43'); await type(tab, time, '3:16:41');
  await fail();
  const feedback = tab.locator('.page-feedback');
  await feedback.locator('button:has-text("Yes")').click();
  await tab.waitForTimeout(300);
  await restore();
  await type(tab, time, '3:17:43'); await type(tab, time, '3:16:41');
  await fail();
  await tab.evaluate(() => { const el = document.createElement('script'); el.src = '/_next/static/chunks/e2e-restored-chunk.js'; document.head.appendChild(el); });
  await tab.waitForTimeout(1400);
  const kept = await feedback.evaluate(el => ({ yes: el.querySelector('button[aria-pressed="true"]')?.textContent, thanks: el.querySelector('[role="status"]').textContent }));
  await feedback.locator('button:has-text("No")').click({ force: true });
  await feedback.locator('button:has-text("Yes")').click({ force: true });
  await tab.waitForTimeout(300);
  await restore();
  await fail();
  await tab.waitForTimeout(1500);
  await signals.closePage(tab, { unload: true });
  await new Promise(resolve => setTimeout(resolve, 1000));
  await signals.close();
  signals.options.needles = ['3:17:43', '3:16:41', { needle: 'e2e-restored-chunk', allowAt: IN_RECORDING }];
  // A failure carries no page-view ID (it may go out after the next page has opened): it joins the view open at its time.
  const all = signals.events().map(({ e }) => ({ event: e.event, time: Date.parse(e.timestamp), ...e.properties }));
  const perView = pathname => all.filter(p => p.event === '$pageview' && p.$pathname === pathname).map((view, i, views) => all.filter(p => p.event !== '$pageview'
    && (p.event === 'site_error' ? p.$pathname === pathname && p.time >= view.time && !(p.time >= views[i + 1]?.time) : p.$pageview_id === view.$pageview_id)));
  const home = perView('/').map(list => list.filter(p => p.event === 'section_viewed').map(p => p.section));
  h.check('home: the restored page is a new page view whose sections on screen count once more, each once', home.length === 2 && home[0].length > 0 && home[0].includes('hero') && home[0].every(s => home[1].includes(s)) && home.every(list => new Set(list).size === list.length), home);
  const tool = perView('/tools/pace-calculator').map(list => list.filter(p => ['tool_used', 'site_error', 'page_feedback', 'page_feedback_reason'].includes(p.event)).map(p => p.event === 'tool_used' ? p.action : p.event === 'site_error' ? p.category : `${p.event}:${p.answer || p.reason}`));
  // December 25, 2026: compared in any order. A failure goes by itself, up to a second after it came; the rest go in batches.
  const each = (list, ...expected) => JSON.stringify([...list].sort()) === JSON.stringify(expected.sort());
  h.check('tool: one edit, one report per kind of failure and one answer on the first page view', each(tool[0], 'edit', 'js_error', 'unhandled_rejection', 'page_feedback:yes'), tool);
  h.check('tool: after a restore, the first edit and each kind of failure count once more, and no answer is asked for again', each(tool[1], 'edit', 'js_error', 'unhandled_rejection', 'chunk_load'), tool);
  h.check('tool: failures stay within five per page load, restores included', tool.length === 3 && tool[2].length === 0, tool);
  const failed = all.filter(p => p.event === 'site_error');
  h.check('tool: each failure was met on the open page, and none names a page view', failed.length === 5 && failed.every(p => p.phase === 'use' && !('$pageview_id' in p) && !('$prev_pageview_id' in p)), shown(failed));
  h.check('tool: the restored page still shows its answer and thanks the visitor', kept.yes === 'Yes' && /Thank you/.test(kept.thanks), kept);
  h.check('page_feedback once on the tool, as sent', named(signals, 'page_feedback').length === 1 && named(signals, 'page_feedback_reason').length === 0, shown(named(signals, 'page_feedback')));
}

// Edits outside a tool's workspace (the course chooser's list) count; buttons that only jump within the page or print do not.
async function toolEdits(h) {
  const run = await h.run('tool edits', { ...PHONE });
  const page = await run.newPage();
  await page.goto(SITE + '/tools/course-chooser', { waitUntil: 'load' });
  await page.waitForSelector('#course-chooser-sort', { timeout: 20000 });
  await page.waitForTimeout(800);
  await page.selectOption('#course-chooser-sort', 'under');
  await page.waitForTimeout(300);
  // The two filters sit behind one disclosure (one control on the beat).
  await page.locator('details.course-chooser-filters > summary').click();
  await page.selectOption('#course-chooser-open', 'downhill');
  await page.waitForTimeout(500);
  // The projector's result sits right above its inputs (no "Result ↑" link since WP9 round 3): opening it is no edit.
  await page.goto(SITE + '/tools/projector', { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  // A result's next step is not an edit, on the tool it leaves or on the one it opens with the time filled in.
  await page.goto(SITE + '/tools/pace-calculator', { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  await page.locator('.pace-calculator-door a:has-text("Plan a race at")').click();
  await page.waitForURL(/\/tools\/plan\?goal=\d:\d\d$/);
  const handedOn = page.url();
  await page.waitForTimeout(1500);
  await page.goto(SITE + '/tools/pace-band', { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  // window.print() would open the print dialog: the page's beforeprint stands in for it.
  await page.evaluate(() => { window.print = () => { window.dispatchEvent(new Event('beforeprint')); }; });
  // 2026-12-19: the button reads "Print wristband", the planner's words for the same action ("Print wristband strips" before).
  await page.locator('button:has-text("Print wristband")').click();
  await page.waitForTimeout(800);
  await run.close();
  const used = named(run, 'tool_used').map(p => `${p.$pathname}:${p.action}`);
  h.check('changing the course chooser\'s list is one edit', JSON.stringify(used.filter(u => u.startsWith('/tools/course-chooser'))) === '["/tools/course-chooser:edit"]', used);
  h.check('opening the projector is not an edit', !used.some(u => u.startsWith('/tools/projector')), used);
  h.check('printing the pace band is a print, not an edit', JSON.stringify(used.filter(u => u.startsWith('/tools/pace-band'))) === '["/tools/pace-band:print"]', used);
  h.check('following a result\'s next step is not an edit', !used.some(u => u.startsWith('/tools/pace-calculator') || u.startsWith('/tools/plan')) && named(run, '$pageview').filter(p => p.$pathname === '/tools/plan').length === 1, { used, handedOn });
}

// The race planner: its mat comparison, course result and pace band are each seen once (the band last); its two print
// buttons are prints and its Copy link a copied link, none of them an edit; the copied link keeps the course and goal.
async function planner(h) {
  const run = await h.run('planner', { ...PHONE });
  await run.context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: SITE });
  const page = await run.newPage();
  await page.goto(SITE + '/tools/plan?course=berlin&goal=3:30', { waitUntil: 'load' });
  await page.waitForSelector('#plan-comparison', { timeout: 20000 });
  await page.waitForTimeout(800);
  for (let i = 0; i < 14; i++) { await page.mouse.wheel(0, 500); await page.waitForTimeout(250); }
  // window.print() would open the print dialog: the page's beforeprint stands in for it.
  await page.evaluate(() => { window.print = () => { window.dispatchEvent(new Event('beforeprint')); window.dispatchEvent(new Event('afterprint')); }; });
  // 2026-12-22 (review round 2): the planner's actions are one block, under the card's basis at every width.
  await page.locator('.plan-actions button:has-text("Print wristband")').click();
  await page.waitForTimeout(500);
  await page.locator('.plan-actions button:has-text("Copy link")').click();
  await page.waitForTimeout(500);
  const copied = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
  await run.close();
  const used = named(run, 'tool_used').map(p => `${p.$pathname}:${p.action}`);
  const sections = named(run, 'section_viewed').filter(p => p.$pathname === '/tools/plan').map(p => p.section);
  // Since the October 2026 redesign the page is short enough for the scroll to reach the chapter's end ("related") too:
  // it may follow the planner's three, once.
  const own = sections.filter(s => s !== 'related');
  // Since round 6 (October 2026) the data beat (comparison) leads the page, above the plan's card (result). It is marked
  // only once its finishes show, so on a linked course and goal (this run) it is first seen when its file loads, right
  // after the card; on the example, read at build, it is seen first. Either way each is seen once, the band last.
  // 2026-12-18 (the site-ten spec, section 2): the answer card (result) is first on the screen, then the splits
  // (pace-band), and the data panel (comparison) is last, so that is the order they are seen in, each once.
  h.check('planner: the course result, the splits and the mat comparison are each seen once, in the page\'s order', JSON.stringify(own) === '["result","pace-band","comparison"]' && sections.length - own.length <= 1 && (sections.length === own.length || sections[sections.length - 1] === 'related'), sections);
  h.check('planner: the print button is a print and Copy link a copied link; neither is an edit', JSON.stringify(used) === '["/tools/plan:print","/tools/plan:copy_link"]', used);
  let link = null;
  try { link = new URL(copied); } catch { /* checked below */ }
  h.check('planner: the copied link opens the same course, goal and units, and carries nothing else', link && link.pathname === '/tools/plan' && JSON.stringify([...link.searchParams].sort()) === JSON.stringify([['course', 'berlin'], ['goal', '3:30'], ['units', 'mi']]), copied);
}

// The planner's basis (October 23, 2026; rebuilt December 18, 2026): on a course with terrain splits the plan opens on
// course terrain (New York 5:15: the average 12:01, its climbs under the splits); pressing "Use even pace" is the page's
// one edit (no event of its own), and the copied link then carries pace=even beside the course, goal and units. The lead
// keeps the chapter's words in either mode, and the control stays under the finger.
async function plannerSplits(h) {
  // 2026-12-18 (the site-ten spec, section 2): the Splits choice is now the basis under the card, one text button ("Use
  // even pace" / "Use course terrain"). The card's figure is the goal's average in both modes and its height never
  // changes, so the button stays under the finger; the climbs are named under the splits table.
  const run = await h.run('planner splits', { ...PHONE });
  await run.context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: SITE });
  const page = await run.newPage();
  await page.goto(SITE + '/tools/plan?course=new-york&goal=5:15', { waitUntil: 'load' });
  await page.waitForSelector('.plan-headline.is-terrain', { timeout: 20000 });
  await page.waitForSelector('.plan-comparison .tool-lead-line', { timeout: 20000 });
  await page.waitForTimeout(600);
  // The control in the middle of the screen, as a visitor has it when pressing it.
  await page.evaluate(() => { const r = document.querySelector('.plan-basis-toggle').getBoundingClientRect(); window.scrollBy(0, r.top - innerHeight / 2); });
  await page.waitForTimeout(300);
  const state = () => page.evaluate(() => ({
    toggle: document.querySelector('.plan-basis-toggle')?.textContent ?? '',
    badge: Boolean(document.querySelector('#plan-band-choice .evidence-badge, #plan-band-choice [class*="evidence"]')),
    basis: document.querySelector('#plan-band-choice > p')?.textContent ?? '',
    figure: document.querySelector('.plan-headline .plan-headline-figure')?.textContent ?? '',
    first: document.querySelector('.plan-splits-table tbody tr td.is-pace')?.textContent ?? '',
    line: document.querySelector('.plan-splits-lead')?.textContent ?? '',
    clock: document.querySelector('.plan-splits-table tbody tr td.is-clock')?.textContent ?? '',
    lead: document.querySelector('.plan-comparison .tool-lead-line')?.textContent ?? '',
    top: Math.round(document.querySelector('.plan-basis-toggle').getBoundingClientRect().top),
  }));
  const before = await state();
  await page.locator('.plan-basis-toggle').click();
  await page.waitForTimeout(400);
  const after = await state();
  await page.locator('.plan-actions button:has-text("Copy link")').click();
  await page.waitForTimeout(500);
  const copied = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
  await run.close();
  const used = named(run, 'tool_used').map(p => `${p.$pathname}:${p.action}`);
  h.check('planner: New York 5:15 opens on course terrain (average 12:01), and "Use even pace" shows even pace',
    before.toggle === 'Use even pace' && before.badge && before.figure === '12:01' && /Paces follow New York’s hills\. The finish stays 5:15:00\./.test(before.basis) && before.line === '' /* 2026-12-22 (review round 3): the slowest mile's sentence is over the mile list alone */
      && after.toggle === 'Use course terrain' && !after.badge && after.figure === '12:01' && after.basis === 'Every mile at the same pace.' && after.first === '12:01' && after.clock === '37:20' && before.first === '12:01' && after.line === '' /* 2026-12-22 (review round 3): the pace column stays at even pace */, { before, after });
  // 2026-12-22: the sentence reads "that were on 5:15 pace through 20K" (was "within 2% of 5:15 pace"; the 2% is on /methodology).
  h.check('planner: the lead keeps the chapter\'s words in either mode (on 5:15 pace through 20K)', /finishes that were on 5:15 pace through 20K went on to make 5:15/.test(before.lead) && after.lead === before.lead && !/even 5:15/.test(after.lead), { before: before.lead, after: after.lead });
  h.check('planner: pressing "Use even pace" leaves the control where it was', Math.abs(after.top - before.top) <= 1, { before: before.top, after: after.top });
  h.check('planner: the basis is one edit, then Copy link a copied link', JSON.stringify(used) === '["/tools/plan:edit","/tools/plan:copy_link"]', used);
  let link = null;
  try { link = new URL(copied); } catch { /* checked below */ }
  h.check('planner: the copied link keeps even pace (pace=even) with the course, goal and units', link && JSON.stringify([...link.searchParams].sort()) === JSON.stringify([['course', 'new-york'], ['goal', '5:15'], ['pace', 'even'], ['units', 'mi']]), copied);

  // Pressing the basis twice (even pace, then back to terrain), scrolling on and partway back, then changing the course
  // to Berlin (no terrain splits, so the basis row goes) keeps the course select where it was on screen, give or take
  // the browser's own scroll anchoring (October 29, 2026: a place kept by a press was once spent then as a jump).
  const again = await h.run('planner splits repeat press', { ...PHONE });
  const repeat = await again.newPage();
  await repeat.goto(SITE + '/tools/plan?course=new-york&goal=5:15', { waitUntil: 'load' });
  await repeat.waitForSelector('.plan-headline.is-terrain', { timeout: 20000 });
  await repeat.waitForSelector('.plan-comparison .tool-lead-line', { timeout: 20000 });
  await repeat.waitForTimeout(600);
  await repeat.evaluate(() => { const r = document.querySelector('.plan-basis-toggle').getBoundingClientRect(); window.scrollBy(0, r.top - innerHeight / 2); });
  await repeat.waitForTimeout(300);
  await repeat.locator('.plan-basis-toggle').click();
  await repeat.waitForTimeout(300);
  await repeat.locator('.plan-basis-toggle').click();
  await repeat.waitForTimeout(400);
  await repeat.evaluate(() => window.scrollBy(0, 300));
  await repeat.waitForTimeout(300);
  await repeat.evaluate(() => window.scrollBy(0, -260));
  await repeat.waitForTimeout(300);
  const where = () => repeat.evaluate(() => ({
    toggle: document.querySelector('.plan-basis-toggle')?.textContent ?? '',
    select: Math.round(document.getElementById('plan-course').getBoundingClientRect().top),
    course: new URLSearchParams(location.search).get('course'),
    terrain: Boolean(document.querySelector('.plan-headline.is-terrain')),
  }));
  const held = await where();
  await repeat.selectOption('#plan-course', 'berlin');
  await repeat.waitForSelector('.plan-headline:not(.is-terrain)', { timeout: 20000 });
  await repeat.waitForTimeout(800);
  const moved = await where();
  await again.close();
  h.check('planner: back on course terrain, then changing the course to Berlin, leaves the course select where it was on screen and the basis gone',
    held.toggle === 'Use even pace' && held.terrain && held.select > 0 && held.select < 844 && moved.course === 'berlin' && !moved.terrain && moved.toggle === '' && Math.abs(moved.select - held.select) <= 2, { held, moved });
}

// Each stretch's pace (October 29, 2026): on the pace band a link with paces=1 opens the print options with the box ticked
// and the paces shown (0–5K's 12:01/mi under the mat strip's 5K time, 12:50/mi under Mi 1, none in the halfway cell), a
// watch that reads 1% long turns them into the watch's (11:54/mi, 12:42/mi, "Watch pace"), and paces=yes leaves the
// address. December 22, 2026 (review round 2): the option is the pace band's alone. The planner has no such box, its
// printed wristband carries none, a link holding paces=1 opens the plan without them, and "Wristband options" is the way
// to the band's, with the same course and goal. Every tool_used action is one the policy allows.
async function stretchPaces(h) {
  const run = await h.run('stretch paces', { ...PHONE });
  const page = await run.newPage();
  const strips = () => page.evaluate(() => {
    const cells = (sel) => [...document.querySelectorAll(`${sel} .pace-band-cell`)];
    // 2026-12-18: the planner's strips are on paper only now (.plan-print), so there a pace counts when it is in the strip.
    const pace = (cell) => { const p = cell?.querySelector('.p'); return p && (p.getClientRects().length || p.closest('.plan-print')) ? p.textContent : ''; };
    return {
      at5k: pace(cells('.pace-band-strip.is-mats').find((c) => (c.querySelector('.k')?.textContent ?? '').startsWith('5K '))),
      finish: pace(cells('.pace-band-strip.is-mats').find((c) => (c.querySelector('.k')?.textContent ?? '').startsWith('Finish'))),
      mile1: pace(cells('.pace-band-strip.is-splits').find((c) => c.querySelector('.k')?.textContent === 'Mi 1')),
      half: cells('.pace-band-strip.is-splits').filter((c) => c.classList.contains('is-half')).map((c) => c.querySelectorAll('.p').length),
      count: document.querySelectorAll('.pace-band-strip .pace-band-cell .p').length,
      fold: document.querySelector('[id$="-stretch-values"] .values-caption')?.textContent ?? '',
      summary: document.querySelector('[id$="-stretch-values"] > summary')?.textContent ?? '',
      note: [...document.querySelectorAll('#plan-paces-note, #pace-band-paces-note')].filter((n) => n.getClientRects().length).map((n) => n.textContent).join(' | '),
      head: [...document.querySelectorAll('[id$="-stretch-values"] .stretch-table thead th')].map((th) => th.textContent).slice(0, 3).join(' · '),
      kicker: document.querySelector('#plan-headline-title')?.textContent ?? '',
      paces: new URL(location.href).searchParams.get('paces'),
    };
  });
  await page.goto(SITE + '/tools/plan?course=new-york&goal=5:15', { waitUntil: 'load' });
  await page.waitForSelector('.plan-headline.is-terrain', { timeout: 20000 });
  await page.waitForTimeout(600);
  const before = await strips();
  const boxes = await page.locator('.plan-actions input[type="checkbox"]').count();
  const options = await page.locator('.plan-splits a:has-text("Wristband options")').getAttribute('href');
  await page.goto(SITE + '/tools/plan?course=new-york&goal=5:15&paces=1', { waitUntil: 'load' });
  await page.waitForSelector('.plan-headline.is-terrain', { timeout: 20000 });
  await page.waitForTimeout(600);
  const linked = await strips();
  await page.goto(SITE + '/tools/pace-band?course=new-york&goal=5:15&paces=1', { waitUntil: 'load' });
  await page.waitForSelector('#pace-band-band .pace-band-strip.has-paces', { timeout: 20000 });
  await page.waitForTimeout(600);
  const band = { ...(await strips()), ...(await page.evaluate(() => ({
    open: Boolean(document.querySelector('#pace-band-band details.pace-band-options')?.open),
    ticked: [...document.querySelectorAll('#pace-band-band .pace-band-options .tool-check')].find((l) => l.textContent.startsWith('Add each stretch’s pace'))?.querySelector('input')?.checked ?? null,
    label: [...document.querySelectorAll('#pace-band-band .pace-band-options .tool-check')].map((l) => l.textContent).find((t) => t.startsWith('Add each')) ?? '',
  }))) };
  // The watch reads the course 1% long: the paces become the watch's, the times stay the course's.
  await page.locator('#pace-band-band .pace-band-options button:has-text("+1%")').click();
  await page.waitForTimeout(400);
  const watch = { ...(await strips()), mile1Time: await page.evaluate(() => [...document.querySelectorAll('.pace-band-strip.is-splits .pace-band-cell')].find((c) => c.querySelector('.k')?.textContent === 'Mi 1')?.querySelector('b')?.textContent ?? '') };
  await page.goto(SITE + '/tools/pace-band?course=new-york&goal=5:15&paces=yes', { waitUntil: 'load' });
  await page.waitForSelector('#pace-band-band .pace-band-strip', { timeout: 20000 });
  await page.waitForTimeout(900);
  const junk = { ...(await strips()), open: await page.evaluate(() => Boolean(document.querySelector('#pace-band-band details.pace-band-options')?.open)) };
  await run.close();
  const used = named(run, 'tool_used').map(p => `${p.$pathname}:${p.action}`);
  const NOTE = 'Under each 5K mat: the pace of the 5K before it (Finish: the last 2.2 km). Under each mile: that mile’s pace.';
  const to = new URL(options ?? '/', SITE);
  h.check('stretch paces: the planner has no paces box and none on its wristband, from a link with paces=1 too, and "Wristband options" opens the pace band on the same course and goal',
    before.count === 0 && boxes === 0 && linked.count === 0 && linked.kicker === 'New York · 5:15' && to.pathname === '/tools/pace-band' && to.searchParams.get('course') === 'new-york' && to.searchParams.get('goal') === '5:15', { before, boxes, linked, options });
  h.check('stretch paces: the watch is the page\'s one edit; every action is one the policy allows',
    JSON.stringify(used) === '["/tools/pace-band:edit"]' && named(run, 'tool_used').every((p) => ['edit', 'print', 'copy_link'].includes(p.action)), used);
  h.check('stretch paces: on the pace band a watch that reads 1% long shows the watch\'s paces (11:54/mi under 5K, 12:42/mi under Mi 1, its time still 12:50) and says so',
    watch.at5k === '11:54/mi' && watch.mile1 === '12:42/mi' && watch.mile1Time === '12:50' && watch.count === 9 + 26 && watch.head === 'Stretch · Time · Watch pace'
      && watch.note === `${NOTE} Paces as a watch reading the course 1% long shows them.`, watch);
  h.check('stretch paces: on the pace band a link with paces=1 opens the print options, the box ticked, and the paces show',
    band.open && band.ticked === true && band.label === 'Add each stretch’s pace (per mile)' && band.at5k === '12:01/mi' && band.mile1 === '12:50/mi' && band.count === 9 + 26 && band.paces === '1'
      && band.note === NOTE && band.summary === 'Time and pace of each 5K and mile 36 rows' /* 2026-12-23: named by what it holds, beside "Clock time at every marker" */, band);
  h.check('stretch paces: paces=yes leaves the address, with no paces and the print options closed', junk.paces === null && junk.count === 0 && !junk.open, junk);
}

// What a visitor types or chooses while the page's scripts are still on their way (a slow connection; 2.5 s here) is kept
// when they arrive (December 25, 2026: a controlled field took its own value back, so a typed name or goal vanished): the
// runner search's name, with a Search pressed too early doing nothing (it had loaded the page again without the name) and
// the next press searching; the planner's course and goal, over a link's own goal, with the field left or still being
// typed in. The entry sends nothing by itself.
async function typedEarly(h) {
  // A busy phone: what a script puts off "to now" runs 150 ms later, and keys come in between.
  const run = await h.run('typed before the scripts', { ...PHONE, initScript: () => { const later = window.setTimeout; window.setTimeout = (task, ms, ...rest) => later(task, ms || 150, ...rest); } });
  const page = await run.newPage();
  const lift = run.delay((url) => url.pathname.startsWith('/_next/static/chunks/'), 2500);
  const ready = () => page.waitForFunction(() => { const field = document.querySelector('#runner-name, .plan-goal input, #analysis-question'); return !!field && Object.keys(field).some((key) => key.startsWith('__reactProps')); }, null, { timeout: 20000 });
  await page.goto(SITE + '/runners', { waitUntil: 'commit' });
  await page.waitForSelector('#runner-name');
  const early = await page.evaluate(() => Object.keys(document.querySelector('#runner-name')).length === 0);
  await page.locator('#runner-name').pressSequentially('Qzxqzxq', { delay: 15 });
  await page.locator('.runner-search-form button[type="submit"]').click();
  await ready(); await page.waitForTimeout(500);
  const name = await page.evaluate(() => ({ value: document.querySelector('#runner-name').value, address: location.pathname + location.search, invalid: document.querySelector('#runner-name').getAttribute('aria-invalid') }));
  const loads = run.requests.filter((request) => request.type === 'document' && request.path === '/runners').length;
  await page.locator('.runner-search-form button[type="submit"]').click();
  await page.waitForFunction(() => /No matching recorded name/.test(document.querySelector('.runner-results')?.textContent ?? ''), null, { timeout: 20000 }).catch(() => {});
  const found = await page.locator('.runner-results').innerText();
  await page.waitForTimeout(6000); // the analytics file is held back too: past its arrival and an event batch
  h.check('typed early: the runner search keeps the name, a Search pressed too early changes nothing, and the next press searches it',
    early && name.value === 'Qzxqzxq' && name.address === '/runners' && name.invalid === null && loads === 1 && /^No matching recorded name/.test(found), { early, ...name, loads, found: found.slice(0, 120) });

  const plan = async (address, left) => {
    await page.goto(SITE + address, { waitUntil: 'commit' });
    const goal = page.locator('.plan-goal input');
    await goal.waitFor();
    await page.locator('#plan-course').selectOption('boston');
    await goal.fill('3:47');
    if (left) await goal.blur();
    await ready(); await page.waitForTimeout(1200);
    return page.evaluate(() => ({ goal: document.querySelector('.plan-goal input').value, course: document.querySelector('#plan-course').value,
      headline: document.querySelector('.plan-headline')?.textContent ?? '', address: new URL(location.href).searchParams.toString(), focused: document.activeElement === document.querySelector('.plan-goal input') }));
  };
  // December 25, 2026 (second review): the link has a course too, which used to win over the one just chosen.
  const left = await plan('/tools/plan', true), typing = await plan('/tools/plan?course=berlin&goal=4:30', false);
  for (const [name, seen, focused] of [['the field left', left, false], ['still in the field, over a link\'s goal and course', typing, true]])
    h.check(`typed early: the planner keeps the course and the goal (${name})`, seen.goal === '3:47' && seen.course === 'boston' && /goal=3(:|%3A)47/.test(seen.address) && /course=boston/.test(seen.address) && seen.focused === focused, seen);
  // Half typed when the scripts arrive, the rest typed at once (same review: the goal 3:47:15 read 4:47:15, and a name lost its start).
  const across = async (address, selector, first, rest) => {
    await page.goto(SITE + address, { waitUntil: 'commit' });
    const field = page.locator(selector);
    await field.waitFor();
    await field.fill(''); await field.pressSequentially(first);
    await ready();
    await field.pressSequentially(rest);
    await page.waitForTimeout(1200);
    return field.inputValue();
  };
  const goal = await across('/tools/plan', '.plan-goal input', '3:4', '7:15'), whole = await across('/runners', '#runner-name', 'Qzxq', 'zxq');
  h.check('typed early: typing that is still going as the scripts arrive is kept whole', goal === '3:47:15' && whole === 'Qzxqzxq', { goal, whole });
  // The request form, the one page made for typing (fourth review, the same day). Another page is named in its address, so its words change as the scripts arrive.
  await page.goto(SITE + '/request-analysis?about=/tools/plan', { waitUntil: 'commit' });
  await page.locator('#analysis-question').waitFor();
  const before = await page.locator('main h1').innerText();
  await page.locator('#analysis-question').fill('Qzxq one'); await page.locator('#analysis-details').fill('Qzxq two');
  await ready(); await page.waitForTimeout(700);
  const form = await page.evaluate(() => ({ question: document.querySelector('#analysis-question').value, details: document.querySelector('#analysis-details').value, title: document.querySelector('main h1').textContent,
    draft: new URL(document.querySelector('.request-other a[href^="https://mail.google.com"]')?.href ?? 'https://x/').searchParams.get('body') }));
  h.check('typed early: the request form keeps both answers and puts them in the draft', before === 'What should we look at next?' && form.title === 'Tell Andrew more' && form.question === 'Qzxq one' && form.details === 'Qzxq two'
    && /^About \S+\/tools\/plan\n\nQzxq one\n\nMore context\nQzxq two\n/.test(form.draft ?? ''), { before, ...form });
  lift();
  await page.waitForTimeout(3500);
  h.check('typed early: the entries send no event of their own', named(run, 'tool_used').length === 0 && named(run, 'runner_search_submitted').length === 1, { used: named(run, 'tool_used').length, searched: named(run, 'runner_search_submitted').length });
}

// The terrain splits as both pages draw them (New York 5:15, the visitor's case), with no data file needed: the planner's
// card, basis and splits are in place while every data file is still held back (2.5 s), with the Published research badge on
// the basis and no data badge there, both buttons working at once; then the data panel's as-run fold (Pace Notes data) with
// the forewarning and the medians as they ran (rebuilt December 18, 2026). On the pace band the strips carry the terrain
// splits, a recorded gender changes nothing on the band (Boston women 4:00 as all genders), the back strip names the
// bridges, Even pace puts even pace on the band and stays in the address, pace=course is dropped. Berlin, Oslo and Prague
// say they have no terrain splits on the pace band and show no basis on the planner (the reason is on /methodology), an unknown course says nothing, and
// with its data failing the pace band still draws its terrain splits while the finishes section shows its error.
async function terrainFigures(h) {
  const run = await h.run('terrain figures', { ...PHONE });
  const page = await run.newPage();
  let hold = true;
  await page.route(/\/data\/insights\/tools\/.+\.json(\?|$)/, async (route) => { if (hold) await new Promise((r) => setTimeout(r, 2500)); await route.fallback(); });
  await page.goto(SITE + '/tools/plan?course=new-york&goal=5:15', { waitUntil: 'load' });
  await page.waitForSelector('.plan-headline.is-terrain', { timeout: 20000 });
  // 2026-12-18 (the site-ten spec, section 2): the rebuilt planner. The card's four clocks and the basis under it (the
  // badge, "Use even pace", its one sentence) are the page's own and need no data file; the as-run medians are a fold
  // of the data panel (#plan-asrun-values), which arrives with the file. A course without terrain splits shows no
  // basis at all: the line "Even pace: no terrain splits for …" is gone with the old band's Splits choice.
  const early = await page.evaluate(() => ({
    mats: [...document.querySelectorAll('.plan-card-mats > div')].map((d) => `${d.querySelector('dt')?.textContent} ${d.querySelector('dd')?.textContent}`).join(' · '),
    line: document.querySelector('#plan-band-choice > p')?.textContent ?? '',
    first: document.querySelector('.plan-splits-table tbody tr td.is-clock')?.textContent ?? '',
    print: [...document.querySelectorAll('.plan-actions .btn')].map((b) => b.disabled),
    asRun: Boolean(document.querySelector('#plan-asrun-values')),
  }));
  hold = false;
  await page.waitForSelector('#plan-asrun-values', { timeout: 20000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => { document.querySelector('#plan-asrun-values').open = true; });
  await page.waitForTimeout(300);
  const plan = await page.evaluate(() => {
    const badges = (sel) => [...document.querySelectorAll(`${sel} .evidence-badge`)].map((b) => b.className.replace('evidence-badge', '').trim());
    const asRun = document.querySelector('#plan-asrun-values');
    return {
      card: badges('.plan-headline'), basis: badges('#plan-band-choice'), splits: badges('#plan-band'), data: badges('#plan-comparison'),
      head: [...document.querySelectorAll('.plan-splits-table thead th')].map((t) => t.textContent),
      first: [...document.querySelectorAll('.plan-splits-table tbody tr:first-child td:not(.is-ground)')].map((t) => t.textContent),
      summary: asRun?.querySelector('summary')?.textContent ?? '', note: asRun?.textContent ?? '',
      term: asRun?.querySelector('a[href^="/methodology"]')?.getAttribute('href') ?? '',
      all5k: asRun?.querySelector('table tbody tr:first-child td')?.textContent ?? '',
    };
  });
  // The planner where there are no terrain splits, and for a course nobody knows: no basis, no sentence.
  const plannerLine = async (q) => {
    await page.goto(SITE + '/tools/plan?' + q, { waitUntil: 'load' });
    await page.waitForTimeout(900);
    return page.evaluate(() => ({ toggle: document.querySelectorAll('.plan-basis-toggle').length, basis: document.querySelector('#plan-band-choice')?.textContent ?? null, shown: Boolean(document.querySelector('#plan-band-choice')?.getClientRects().length), terrain: Boolean(document.querySelector('.plan-headline.is-terrain')) }));
  };
  const lines = {};
  for (const [key, q] of [['berlin', 'course=berlin&goal=3:30'], ['oslo', 'course=oslo&goal=4:00'], ['prague', 'course=prague&goal=4:00'], ['nowhere', 'course=nowhere&goal=4:00'], ['all', 'goal=4:00']]) lines[key] = await plannerLine(q);

  // The pace band.
  const bandNow = () => page.evaluate(() => {
    const cell = (sel, k) => [...document.querySelectorAll(`${sel} .pace-band-cell`)].find((c) => (c.querySelector('.k')?.textContent ?? '').startsWith(k))?.querySelector('b')?.textContent ?? '';
    return {
      times: [...document.querySelectorAll('.pace-band-strip:not(.is-back) .pace-band-cell b')].map((b) => b.textContent).join(' '),
      mile1: cell('.pace-band-strip.is-splits', 'Mi 1'), mile15: cell('.pace-band-strip.is-splits', 'Mi 15'), at20: cell('.pace-band-strip.is-mats', '20K'),
      kicker: document.querySelector('.pace-band-kicker')?.textContent ?? '',
      research: Boolean(document.querySelector('#pace-band-band > .evidence-research')), data: Boolean(document.querySelector('#pace-band-band .evidence-data')),
      pressed: document.querySelector('#pace-band-band .band-choice .seg-btn[aria-pressed="true"]')?.textContent ?? '',
      asRun: document.querySelector('#pace-band-observed .pace-band-asrun')?.textContent ?? '',
      back: [...document.querySelectorAll('.pace-band-strip.is-back text.pace-band-back-label')].map((t) => t.textContent),
      none: document.querySelector('#pace-band-band .band-choice-none')?.textContent ?? '',
      error: Boolean([...document.querySelectorAll('#pace-band-observed .tool-state.is-error')].some((e) => e.getClientRects().length)),
      errorText: document.querySelector('#pace-band-observed .tool-state.is-error')?.textContent ?? '',
      choiceTop: Math.round(document.querySelector('#pace-band-band .band-choice')?.getBoundingClientRect().top ?? NaN),
      pace: new URL(location.href).searchParams.get('pace'),
    };
  });
  await page.goto(SITE + '/tools/pace-band?course=new-york&goal=5:15&back=1', { waitUntil: 'load' });
  await page.waitForSelector('#pace-band-observed .pace-band-asrun', { timeout: 20000 });
  await page.waitForTimeout(300);
  const ny = await bandNow();
  await page.locator('[aria-labelledby="pace-band-gender"] .seg-btn', { hasText: 'Women' }).click();
  await page.waitForTimeout(1200);
  const nyWomen = await bandNow();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  const nyTop = await bandNow();
  await page.locator('#pace-band-band .band-choice .seg-btn', { hasText: 'Even pace' }).click();
  await page.waitForTimeout(400);
  const nyEven = await bandNow();
  await page.goto(SITE + '/tools/pace-band?course=new-york&goal=5:15&pace=course', { waitUntil: 'load' });
  await page.waitForSelector('#pace-band-band .band-choice .seg-btn[aria-pressed="true"]', { timeout: 20000 });
  await page.waitForTimeout(600);
  const dropped = await bandNow();
  await page.goto(SITE + '/tools/pace-band?course=boston&goal=4:00&g=women', { waitUntil: 'load' });
  await page.waitForSelector('#pace-band-band .band-choice', { timeout: 20000 });
  await page.waitForTimeout(600);
  const bostonWomen = await bandNow();
  const bandLines = {};
  for (const [key, q] of [['berlin', 'course=berlin&goal=3:30'], ['oslo', 'course=oslo&goal=4:00'], ['prague', 'course=prague&goal=4:00'], ['nowhere', 'course=nowhere&goal=4:00']]) {
    await page.goto(SITE + '/tools/pace-band?' + q, { waitUntil: 'load' });
    await page.waitForTimeout(1500);
    bandLines[key] = await bandNow();
  }
  // Every data file failing: the band is the page's own (terrain splits from the build), the finishes say they failed.
  run.block((url) => url.pathname.startsWith('/data/'));
  await page.goto(SITE + '/tools/pace-band?course=new-york&goal=5:15', { waitUntil: 'load' });
  await page.waitForSelector('#pace-band-observed .tool-state.is-error', { timeout: 20000 });
  await page.waitForTimeout(300);
  const failed = await bandNow();
  await run.close();

  h.check('terrain: the planner\'s card shows New York 5:15\'s terrain splits before any data file arrives, with its basis sentence, and both buttons work at once',
    early.mats === '5K 37:19 · Half 2:37:11 · 30K 3:43:31 · Finish 5:15:00' && early.line === 'Paces follow New York’s hills. The finish stays 5:15:00.' && early.first === '37:19' && JSON.stringify(early.print) === '[false,false]' && !early.asRun, early);
  h.check('terrain: Published research on the basis alone (none on the card or the splits), Pace Notes data on the data panel alone; the splits name the distance, the ground, the pace and the clock',
    JSON.stringify(plan.basis) === '["evidence-research"]' && plan.card.length === 0 && plan.splits.length === 0 && JSON.stringify(plan.data) === '["evidence-data"]'
      && JSON.stringify(plan.head) === '["Distance","Ground","Pace /mi","Clock"]' && JSON.stringify(plan.first) === '["12:01","37:19"]', plan);
  h.check('terrain: the as-run fold of the data panel, with the forewarning (48%, sustained slowdown linked) and the medians as they ran (5K 32:57)',
    plan.summary.startsWith('How 5:10 to 5:14 finishers ran New York') /* 2026-12-22: the fold names its finishes (was "Table clock times of New York finishes near 5:15") */ && /Of the finishes from 5:10 to 5:14, 48% had a sustained slowdown\./.test(plan.note) && plan.note.includes('Observed, not a plan.')
      && plan.term === '/methodology#sustained-slowdown' && plan.all5k === '32:57', plan); // 32:52 on 1050; New York 2026 joins the cell (November 4, 2026)
  // November 19, 2026 (the combined release): 32:57. The As run panel is Pace Notes result data (rule 16), the median 5K
  // of New York finishes from 5:10:00 to 5:14:59 in tools/pace-band/new-york/all.json: 1,976 s over 17,566 finishes in 17
  // editions on master-20261103b, 1,977 s over 16,599 in 16 on the combined release. The terrain splits above read none
  // of it: course-terrain.json's courses and corrections digest and analysis/course_terrain/ are unchanged, and 37:19 holds.
  h.check('terrain: the planner shows no basis for Berlin, Oslo and Prague (no terrain splits), for an unknown course or on all courses', Object.values(lines).every((l) => l.toggle === 0 && l.basis === '' && !l.shown && !l.terrain), lines);
  h.check('terrain: the pace band\'s New York 5:15 strips (mile 1 12:50, mile 15 3:00:20), its badge and kicker, the forewarning, and the bridges on the back',
    ny.mile1 === '12:50' && ny.mile15 === '3:00:20' && ny.research && !ny.data && ny.pressed === 'Terrain' && ny.kicker === '5:15 · New York · terrain splits, avg 12:01/mi'
      && /As run, slowdowns included: 48% had a sustained slowdown\. Not splits to copy\./.test(ny.asRun) && ny.back.includes('Verrazzano') && ny.back.includes('Queensboro, 59th St'), ny);
  h.check('terrain: choosing women leaves every time on the band unchanged', nyWomen.times === ny.times && nyWomen.kicker === ny.kicker && nyWomen.times.length > 100, { ny: ny.times, women: nyWomen.times });
  h.check('terrain: on the pace band Even pace puts even pace on the strips (mile 1 12:01, 20K 2:29:18), takes the badge off and keeps pace=even',
    nyEven.mile1 === '12:01' && nyEven.at20 === '2:29:18' && nyEven.pace === 'even' && !nyEven.research && /12:01\/mi even$/.test(nyEven.kicker), nyEven);
  h.check('terrain: on the pace band pressing Even pace leaves the control where it was, at the top of the page too', Number.isFinite(nyTop.choiceTop) && Math.abs(nyEven.choiceTop - nyTop.choiceTop) <= 1, { before: nyTop.choiceTop, after: nyEven.choiceTop });
  h.check('terrain: pace=course is dropped from the address and Terrain shows', dropped.pace === null && dropped.pressed === 'Terrain' && dropped.mile1 === '12:50', dropped);
  h.check('terrain: Boston women 4:00 has the all-genders band (20K 1:53:14)', bostonWomen.at20 === '1:53:14' && bostonWomen.pressed === 'Terrain', bostonWomen);
  h.check('terrain: the pace band says Berlin, Oslo and Prague have no terrain splits (the same words for either reason), and nothing for an unknown course', bandLines.berlin.none === 'Even pace: no terrain splits for Berlin.'
    && bandLines.oslo.none === 'Even pace: no terrain splits for Oslo.' && bandLines.prague.none === 'Even pace: no terrain splits for Prague.' && bandLines.nowhere.none === ''
    && Object.values(bandLines).every((l) => !l.pressed && !l.research), bandLines);
  h.check('terrain: with its data failing the pace band still draws New York\'s terrain splits, and the finishes section shows its error',
    failed.mile1 === '12:50' && failed.research && failed.error, failed);
  h.check('terrain: the failed finishes say the visitor\'s pace band still works, never that it is even pace',
    /Your pace band still works\./.test(failed.errorText) && !/even-pace/i.test(failed.errorText), failed.errorText);
}

// The race report on /report: its section is seen once; a failed image is site_error export, once (twice pressed), and
// then Save image is one report_exported image; a cancelled share sends nothing and a share that goes through one
// report_exported share;
// Print is a print and Copy link a copied link, never an edit; the copied link carries exactly the times and course.
const REPORT_S = '0:25:50,0:52:24,1:19:06,1:45:54,2:13:18,2:42:41,3:16:39,3:49:12,4:03:31';
async function raceReport(h) {
  const run = await h.run('race report', { ...PHONE, needles: REPORT_S.split(',') });
  const page = await run.newPage();
  await page.goto(`${SITE}/report?s=${REPORT_S}&course=berlin`, { waitUntil: 'load' });
  await page.waitForSelector('.race-report-table', { timeout: 20000 });
  for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 500); await page.waitForTimeout(250); }
  // Print sits in the report's bar; Save image, Share… and Copy link in the sheet its Share button opens (a modal: it is
  // closed for the print and opened again for the link).
  const button = name => page.locator('.race-report-actions .share-bar button', { hasText: name });
  const inSheet = name => page.locator('.race-report-sheet.is-open button', { hasText: name });
  const openSheet = async () => { await page.locator('.race-report-actions .race-report-share-open').click(); await page.waitForSelector('.race-report-sheet.is-open [data-report-save]', { timeout: 15000 }); await page.waitForTimeout(300); };
  // First an image the browser cannot encode, from before the sheet opens (the sheet draws its preview as it opens, and
  // Save image reuses that drawing): the preview says so and reports nothing (drawing is not an export); then the
  // export fails, reported once, with the button's own message.
  await page.evaluate(() => { window.__e2eToBlob = HTMLCanvasElement.prototype.toBlob; HTMLCanvasElement.prototype.toBlob = function (callback) { callback(null); }; });
  await openSheet();
  await page.waitForSelector('.race-report-sheet .race-report-preview-wait', { timeout: 15000 });
  await page.waitForTimeout(800);
  const drawNote = await page.locator('.race-report-sheet .race-report-preview-wait').textContent();
  for (let i = 0; i < 2; i++) { await inSheet('Save image').click(); await page.waitForTimeout(800); }
  const message = await page.locator('.race-report-sheet .race-report-note').textContent();
  await page.evaluate(() => { HTMLCanvasElement.prototype.toBlob = window.__e2eToBlob; });
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), inSheet('Save image').click()]);
  const saved = download.suggestedFilename();
  await page.waitForTimeout(400);
  const previewShown = await page.locator('.race-report-sheet img.race-report-preview').count();
  // The share sheet: first cancelled, then sent (with the image file, as iOS Safari offers it).
  await page.evaluate(() => {
    window.__e2eShares = 0;
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: data => Boolean(data && data.files) });
    Object.defineProperty(navigator, 'share', { configurable: true, value: async () => { window.__e2eShares += 1; if (window.__e2eShares === 1) throw new DOMException('Share canceled', 'AbortError'); } });
  });
  await page.locator('.race-report-sheet .race-report-share-native').click();
  await waitFor(() => page.evaluate(() => window.__e2eShares === 1), 10000, 200);
  await page.waitForTimeout(400);
  await page.locator('.race-report-sheet .race-report-share-native').click();
  await waitFor(() => page.evaluate(() => window.__e2eShares === 2), 10000, 200);
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape');
  await page.waitForSelector('.race-report-sheet:not(.is-open)', { state: 'attached', timeout: 5000 });
  await page.waitForTimeout(400);
  // window.print() would open the print dialog: the page's beforeprint stands in for it.
  await page.evaluate(() => { window.print = () => { window.dispatchEvent(new Event('beforeprint')); window.dispatchEvent(new Event('afterprint')); }; });
  await button('Print or save as PDF').click();
  await page.waitForTimeout(300);
  // The browser's clipboard is shared by the jobs running at once, so the copied text is caught in the page instead.
  await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async text => { window.__e2eCopied = text; } } }); });
  await openSheet();
  await inSheet('Copy link').click();
  await page.waitForTimeout(400);
  const copied = await page.evaluate(() => window.__e2eCopied || '');
  // 2026-12-18: wait for the last press's event to be sent before the tab closes. The SDK batches these four events and
  // sends the batch 3 s after the first of them, which is about when this visit ends (measured here: the batch at 7.71
  // to 7.79 s, the close at 7.82 to 7.89 s). A tab that closes before the batch's timer has them in the unload beacon,
  // and one that closes after the request has them too; one that closes in between, while posthog-js is still
  // compressing the batch (asynchronously, before it calls fetch), has emptied the queue and sent nothing, so all four
  // were lost (CI, pull request #110: 5 events, both lists empty, a $pageleave beacon without them). The checks below
  // are unchanged, and an event that is never sent still fails them once this wait gives up.
  await waitFor(() => named(run, 'tool_used').some(p => p.$pathname === '/report' && p.action === 'copy_link'), 15000, 100);
  await run.close();
  h.inspect.invariants(run);
  const exported = named(run, 'report_exported').map(p => `${p.$pathname}:${p.format}`);
  const used = named(run, 'tool_used').map(p => `${p.$pathname}:${p.action}`);
  const errors = named(run, 'site_error').map(p => p.category);
  h.check('race report: the image is saved as pace-notes-race-report.png', saved === 'pace-notes-race-report.png', saved);
  h.check('race report: a preview that cannot be drawn says so, and the saved image then shows at the top of the sheet', /could not be drawn/.test(drawNote || '') && previewShown === 1, { drawNote, previewShown });
  h.check('race report: one report_exported image and one share; the cancelled share sends nothing', JSON.stringify(exported) === '["/report:image","/report:share"]', exported);
  h.check('race report: Print is a print and Copy link a copied link; nothing is an edit', JSON.stringify(used) === '["/report:print","/report:copy_link"]', used);
  h.check('race report: an image that cannot be made is one site_error export, with its message', JSON.stringify(errors) === '["export"]' && /could not be made/.test(message || ''), { errors, message });
  h.check('race report: its section is seen once', JSON.stringify(named(run, 'section_viewed').filter(p => p.$pathname === '/report').map(p => p.section)) === '["report"]', shown(named(run, 'section_viewed')));
  let link = null;
  try { link = new URL(copied); } catch { /* checked below */ }
  h.check('race report: the copied link carries exactly the times and the course', link && link.pathname === '/report' && JSON.stringify([...link.searchParams]) === JSON.stringify([['s', REPORT_S], ['course', 'berlin']]), copied.replace(/s=[^&]*/, 's=…'));
  h.check('race report: nothing was recorded on /report', ![...run.recordedPages.keys()].includes('/report'), [...run.recordedPages.keys()]);
}

// The experiment boot script names this tab's variant on <html> before the first paint, on a slow phone. With no
// experiment in the registry, pages are served with a fixture registry's <head> markup, rendered from
// components/Experiment.tsx exactly as the build renders it and put where the build puts it.
const PAINT_FIXTURE = [
  { key: 'e2e-hero', status: 'running', pages: ['/'], area: 'hero', variants: ['control', 'short-dek'], started: '2026-10-15', hypothesis: 'A shorter first line gets more phone visitors to the first chapter.' },
  { key: 'e2e-tools', status: 'running', pages: ['/tools'], variants: ['control', 'calc-first', 'band-first'], weights: [50, 30, 20], started: '2026-10-15', hypothesis: 'Listing the calculator first gets more tools used.' },
];
async function paintOrder(h) {
  const fixture = !h.inspect.RUNNING.size;
  const loads = [];
  for (const target of ['/', '/stories', '/tools/pace-calculator']) {
    for (let i = 0; i < 2; i++) {
      const run = await h.run(`${target} #${i + 1}`, { ...PHONE, html: fixture ? text => h.inspect.withExperiments(text, PAINT_FIXTURE) : undefined,
        // <html> may not exist yet when this runs, so the whole document is watched.
        initScript: () => { new MutationObserver((records, observer) => { if (records.some(r => r.type === 'attributes' && r.target === document.documentElement && String(r.attributeName).startsWith('data-exp-'))) { window.__e2eNamed = performance.now(); observer.disconnect(); } }).observe(document, { attributes: true, subtree: true, childList: true }); } });
      const page = await run.newPage();
      await run.throttle(page, 6);
      await page.goto(SITE + target, { waitUntil: 'load', timeout: 60000 });
      await page.waitForTimeout(500);
      loads.push({ target, ...await page.evaluate(() => ({ named: window.__e2eNamed ?? null, paint: (performance.getEntriesByType('paint').find(p => p.name === 'first-paint') || {}).startTime ?? null, variants: [...document.documentElement.attributes].filter(a => a.name.startsWith('data-exp-')).length })) });
      await run.close();
    }
  }
  const late = loads.filter(l => !(l.named !== null && l.paint !== null && l.named < l.paint));
  h.check(`with the CPU slowed 6x, every variant is named on <html> before the first paint${fixture ? ' (fixture registry)' : ''}`, !late.length, late);
  h.check('each running experiment gets a variant', loads.every(l => l.variants === (fixture ? PAINT_FIXTURE.length : h.inspect.RUNNING.size)), loads);
  h.note(`named / first paint (ms): ${loads.map(l => `${l.target} ${Math.round(l.named)}/${Math.round(l.paint)}`).join(', ')}`);
}

// The error page: a component that throws while rendering, and a page chunk that fails during a client-side navigation.
async function errorPages(h) {
  const run = await h.run('error pages', { allowErrorPage: true, expectErrors: [/E2E sentinel/, /Loading chunk|ChunkLoadError|Failed to fetch dynamically imported module/i] });
  const page = await run.newPage();
  // Every Number#toLocaleString throws, on one load of /runners only: its results render numbers.
  await page.addInitScript(sentinel => {
    if (location.pathname === '/runners' && !sessionStorage.getItem('__e2e_render')) {
      sessionStorage.setItem('__e2e_render', '1');
      Number.prototype.toLocaleString = function () { throw new Error(sentinel + ' render'); };
    }
  }, SENTINEL);
  await page.goto(SITE + '/runners', { waitUntil: 'load' });
  // The page may fail as it loads (the record count) or once the results render.
  await page.waitForSelector('#runner-name:not([disabled])', { timeout: 8000 }).catch(() => {});
  await page.locator('#runner-name').pressSequentially('Johnson', { delay: 15, timeout: 3000 }).catch(() => {});
  await page.click('button[type="submit"]', { timeout: 3000 }).catch(() => {});
  const errorPage = (path, timeout) => waitFor(() => run.reports.some(r => r.kind === 'error-page' && r.path === path), timeout, 250);
  h.check('a render error shows the error page', await errorPage('/runners', 15000));
  await page.waitForTimeout(3500);
  // A script under /_next/ that fails after load.
  await page.goto(SITE + '/tools', { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  await page.evaluate(() => { const el = document.createElement('script'); el.src = '/_next/static/chunks/e2e-missing-chunk.js'; document.head.appendChild(el); });
  await page.waitForTimeout(3500);
  // A page chunk that fails during a client-side navigation. A reload in the last five minutes is noted, so the page
  // shows the error page instead of reloading (lib/chunk-reload.ts).
  await page.goto(SITE + '/stories', { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  await page.evaluate(() => sessionStorage.setItem('pace-notes-chunk-reload', String(Date.now())));
  const unblock = run.block(url => /\/_next\/static\/chunks\/app\/about\/page-[^/]+\.js$/.test(url.pathname));
  await page.locator('footer a[href="/about"]').click({ noWaitAfter: true });
  h.check('a failed page chunk shows an error page', await errorPage('/stories', 15000));
  const which = run.reports.filter(r => r.kind === 'error-page').map(r => `${r.path}: ${r.which === 'global' ? 'app/global-error.tsx' : 'app/error.tsx'}`);
  h.note(`error pages shown: ${which.join(', ')}`);
  unblock();
  await page.waitForTimeout(3500);
  await run.close();
  const errors = named(run, 'site_error').map(p => `${p.$pathname}:${p.category}`);
  h.check('site_error render on /runners', errors.includes('/runners:render'), errors);
  h.check('site_error chunk_load for a failed /_next/ script', errors.includes('/tools:chunk_load'), errors);
  h.check('site_error chunk_load for the failed page chunk', errors.includes('/about:chunk_load') || errors.includes('/stories:chunk_load'), errors);
  // December 25, 2026: an error also says when it came (phase; "its kind only" until then). None of these is a script error, so
  // none names a source.
  h.check('site_error carries its kind and when it came, nothing else', named(run, 'site_error').every(p => Object.keys(p).filter(k => !k.startsWith('$') && !['event', 'token', 'distinct_id'].includes(k)).sort().join() === 'category,phase'), shown(named(run, 'site_error')));
  run.options.needles = [{ needle: 'e2e-missing-chunk', allowAt: IN_RECORDING }, 'ChunkLoadError', 'Loading chunk'];
}

// A script the page's HTML names that fails on a direct load (a page chunk, or Next.js's own main-app script): the
// <head> script reloads the page before any of the site's code runs, so the page it reloads into reports the failure,
// once. Only the first request for the file fails.
const DIRECT_LOAD_FILES = [
  { path: '/about', file: /\/_next\/static\/chunks\/app\/about\/page-[^/]+\.js$/ },
  { path: '/tools/pace-calculator', file: /\/_next\/static\/chunks\/main-app-[^/]+\.js$/ },
];
async function reloadedPage(h) {
  for (const target of DIRECT_LOAD_FILES) {
    const run = await h.run(target.path, { ...PHONE });
    let requests = 0;
    run.block(url => target.file.test(url.pathname) && requests++ === 0);
    const page = await run.newPage();
    // The reload can interrupt the first load.
    await page.goto(SITE + target.path, { waitUntil: 'load' }).catch(() => {});
    const loads = () => run.navs.filter(nav => nav.url && new URL(nav.url).pathname === target.path).length;
    const reloaded = await waitFor(() => loads() >= 2, 15000);
    await page.waitForLoadState('load').catch(() => {});
    await page.waitForTimeout(3000);
    await run.closePage(page, { unload: true });
    await run.close();
    const errors = named(run, 'site_error').map(p => `${p.$pathname}:${p.category}`);
    h.check(`${target.path}: its file failed, the page reloaded itself and the file loaded`, requests >= 2 && reloaded, { requests, loads: loads() });
    h.check(`${target.path}: the reloaded page reports one chunk_load, and nothing else`, JSON.stringify(errors) === JSON.stringify([`${target.path}:chunk_load`]), errors);
    h.check(`${target.path}: the reloaded page sends its page view`, named(run, '$pageview').some(p => p.$pathname === target.path), shown(named(run, '$pageview')));
  }
}

// The half pages (October 30, 2026): /half marks its reading, its beats and its close, and the half-to-full story its
// reading, two beats and its close, each once and in page order as the reader scrolls (the generic hero, chapter-1 …
// chapter-5 and related ids). The story's one guess, locked in, reveals its answer and keeps its state in the
// component: it writes no storage key and sends no event of its own (I2 and I6 check every event and key as well).
async function halfSections(h) {
  const run = await h.run('half sections', { ...PHONE });
  const page = await run.newPage();
  const read = async pathname => {
    await page.goto(SITE + pathname, { waitUntil: 'load' });
    await page.waitForSelector('.story-page', { timeout: 30000 });
    await page.waitForTimeout(1200);
    const order = await page.evaluate(() => [...document.querySelectorAll('[data-track-section]')].map(el => el.dataset.trackSection));
    for (let i = 0; i < 80 && await page.evaluate(() => scrollY + innerHeight < document.documentElement.scrollHeight - 2); i++) { await page.mouse.wheel(0, 500); await page.waitForTimeout(120); }
    await page.waitForTimeout(800);
    return order;
  };
  const halfOrder = await read('/half');
  const storyOrder = await read('/stories/half-to-full');
  const keys = () => page.evaluate(() => ({ local: Object.keys(localStorage).sort(), session: Object.keys(sessionStorage).sort() }));
  const before = await keys();
  const guess = page.locator('.guess').first();
  await guess.scrollIntoViewIfNeeded();
  await guess.locator('button:has-text("Lock it in")').click();
  await waitFor(() => guess.evaluate(el => el.classList.contains('is-revealed')), 6000, 200);
  const verdict = (await guess.locator('.guess-verdict').innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
  await page.waitForTimeout(800);
  const after = await keys();
  await run.close();
  const guessed = props(run).filter(p => p.$pathname === '/stories/half-to-full' && !['$pageview', '$pageleave', '$web_vitals', 'section_viewed', 'page_read'].includes(p.event));
  const sections = pathname => named(run, 'section_viewed').filter(p => p.$pathname === pathname).map(p => p.section);
  // Beat 3 (chapter-3, the women's columns) is drawn only while women.json publishes the band medians (20 editions; 15
  // qualify since the stamp correction, October 30, 2026); the other beats keep their ids.
  const women = JSON.parse(require('node:fs').readFileSync(path.join(ROOT, 'public/data/half/women.json'), 'utf8'));
  // November 19, 2026 (the combined release): /half's foot surface, how halves are paced (components/half/HalfPacing.tsx,
  // its Beat track="chapter-5", an id already in TRACKED_SECTIONS), is drawn before the Tables fold (December 22, 2026; after it until then) and the
  // close only while the half manifest publishes pacing.json; it sends its id alone, like every other beat.
  const halfManifest = JSON.parse(require('node:fs').readFileSync(path.join(ROOT, 'public/data/half/manifest.json'), 'utf8'));
  const halfIds = ['hero', 'chapter-1', 'chapter-2', ...(women.band_editions.length >= women.min_band_editions ? ['chapter-3'] : []), 'chapter-4',
    ...(halfManifest.files['pacing.json'] ? ['chapter-5'] : []), 'related'];
  h.check(`/half marks ${halfIds.join(', ')}, each once, in page order`, JSON.stringify(halfOrder) === JSON.stringify(halfIds) && JSON.stringify(sections('/half')) === JSON.stringify(halfOrder), { page: halfOrder, sent: sections('/half') });
  h.check('/stories/half-to-full marks hero, chapter-1, chapter-2 and related, each once, in page order', JSON.stringify(storyOrder) === JSON.stringify(['hero', 'chapter-1', 'chapter-2', 'related']) && JSON.stringify(sections('/stories/half-to-full')) === JSON.stringify(storyOrder), { page: storyOrder, sent: sections('/stories/half-to-full') });
  // The answer is the recorded women's share at the flagship half (the window the guess asks about), in either of the
  // nugget's forms ("About 1 in 10" or "14%"), read from linked.json so a rebuilt half release leaves no typed answer
  // behind (v4 adoption, October 31, 2026: "1 in 10" on the 1133 build, "14%" on the 1904 build).
  const linked = JSON.parse(require('node:fs').readFileSync(path.join(ROOT, 'public/data/half/linked.json'), 'utf8'));
  const flagF = linked.windows.F.find((w) => w.h === Math.round(linked.checks.battery.pooled_half_p50_s / 300) * 300);
  const answers = flagF ? [`${Math.round(flagF.sus * 100)}%`, `${Math.round(flagF.sus * 10)} in 10`] : [];
  h.check(`the half-to-full guess reveals its answer (${answers.join(' or ')})`, answers.some((a) => verdict.includes(a)), verdict);
  // 2026-12-25: that the guess was used is now counted (part_used); what it was still goes nowhere.
  h.check('the guess writes no storage key and sends only that it was used, never the guess', JSON.stringify(before) === JSON.stringify(after) && guessed.length === 1 && guessed[0].event === 'part_used'
    && JSON.stringify(Object.entries(guessed[0]).filter(([k]) => !k.startsWith('$') && !['event', 'token', 'distinct_id'].includes(k))) === '[["part","guess"]]', { before, after, events: shown(guessed) });
}

// Every page that fetches data, with each of its data requests failing. Tools are taken from the registry.
const ERROR_STATE = '.tool-state.is-error, .projector-quick-text.is-error, [role="alert"], .feedback-error, .guide-error';
const OTHER_DATA_PAGES = [
  // 2026-12-19: the rebuilt home page removes the replay when its file fails (the site-ten spec, section 1: "failed
  // (the plot is removed; H1, dek and form stand alone)"), so its error state is the figure's absence with the title
  // and the form still shown, not a message.
  { path: '/', label: 'home page race replay', stands: { gone: '.home-replay', kept: ['#hero-title', 'form.home-plan button[type="submit"]'] } },
  { path: '/stories/race-replay' },
  { path: '/tools/predictor?d=half&t=1:45:00', label: 'the predictor with a half typed' },
  { path: '/report?s=0:25:50,0:52:24,1:19:06,1:45:54,2:13:18,2:42:41,3:16:39,3:49:12,4:03:31&course=berlin', label: 'the race report' },
  { path: '/runners', act: async page => { await page.locator('#runner-name').fill('Smith'); await page.keyboard.press('Enter'); } },
  { path: '/analyses/pacing-pattern', label: 'an analysis after a filter change', act: async page => { await page.locator('.miy-chip').first().click(); await page.locator('.profile-refinements summary').click(); await page.getByLabel('Age group', { exact: false }).first().selectOption({ index: 3 }); await page.getByRole('button', { name: /Update comparison/ }).click(); } },
];
async function dataFailure(h, target) {
  const run = await h.run(target.path, {});
  const asked = [];
  let askedAt = 0;
  run.block(url => { const data = url.pathname.startsWith('/data/'); if (data) { asked.push(url.pathname); askedAt = Date.now(); } return data; });
  const page = await run.newPage();
  await page.goto(SITE + target.path, { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  if (target.act) await target.act(page).catch(error => h.check('the page could be used', false, String(error).split('\n')[0]));
  const reported = () => named(run, 'site_error').some(p => p.category === 'data_fetch');
  const visible = () => target.stands
    ? page.evaluate(({ gone, kept }) => !document.querySelector(gone) && kept.every(selector => { const el = document.querySelector(selector); return el && el.getClientRects().length && el.textContent.trim(); }), target.stands)
    : page.evaluate(selector => [...document.querySelectorAll(selector)].some(el => el.getClientRects().length && el.textContent.trim())
    || /could not (be )?load|could not be verified/i.test(document.body.innerText), ERROR_STATE);
  const opened = Date.now();
  // Read once the page has settled: an action can retry the failed file (the runner search does on Enter), and for a
  // moment the retry's loading state replaces the error (October 22, 2026: the first poll saw the old error, the read
  // after it the loading state). No data request for 300 ms means the last one has failed and its state has rendered.
  await waitFor(async () => (reported() && Date.now() - askedAt > 300 && await visible()) || (!asked.length && Date.now() - opened > 2500), 12000, 400);
  const errorShown = await visible();
  await page.waitForTimeout(500);
  await run.close();
  if (target.needsData === false && !asked.length) { h.note(`${target.path} needs no data`); return; }
  h.check('the page asked for data', asked.length, asked);
  h.check('site_error data_fetch was sent', reported(), shown(named(run, 'site_error')));
  h.check('the page shows its own error state, not the error page', errorShown && !run.reports.some(r => r.kind === 'error-page'));
}

module.exports = {
  id: 'S6',
  title: 'Visit signals, the error page and data failures',
  jobs: ({ quick }) => {
    const { TOOLS } = require(path.join(ROOT, 'lib/tools/registry.ts'));
    const targets = [...TOOLS.map(tool => ({ path: '/tools/' + tool.slug, needsData: !!tool.file })), ...OTHER_DATA_PAGES];
    return [
      { name: 'reading signals', weight: 26, run: reading },
      { name: 'tool signals and errors', weight: 16, run: using },
      { name: 'links followed, reading time and what was missing', weight: 26, run: waysOn },
      { name: 'parts of a page used', weight: 24, run: partsUsed },
      { name: 'pictures and links kept', weight: 14, run: kept },
      { name: 'a browser inside another app', weight: 14, run: insideAnApp },
      { name: 'the way to Instagram', weight: 12, run: followRow },
      { name: 'tool edits', weight: 8, run: toolEdits },
      { name: 'planner sections, print and copy link', weight: 8, run: planner },
      { name: 'planner splits choice', weight: 6, run: plannerSplits },
      { name: 'typed before the scripts', weight: 12, run: typedEarly },
      { name: 'terrain figures', weight: 8, run: terrainFigures },
      { name: 'stretch paces', weight: 6, run: stretchPaces },
      { name: 'half sections and the guess', weight: 8, run: halfSections },
      { name: 'race report exports', weight: 8, run: raceReport },
      { name: 'back-forward cache', weight: 16, run: restored },
      { name: 'experiment before first paint', weight: 14, run: paintOrder },
      { name: 'error page', weight: 20, run: errorPages },
      { name: 'failed file on a direct load', weight: 14, run: reloadedPage },
      ...targets.filter(t => !quick || ['/tools/pace-band', '/'].includes(t.path)).map(t => ({ name: `data failure ${t.label || t.path}`, weight: t.needsData === false ? 4 : 3, run: h => dataFailure(h, t) })),
    ];
  },
};
