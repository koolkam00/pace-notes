'use strict';
// S1: an ordinary visit, with client-side navigation the whole way: the home page, a story, each of the five main links
// (on a phone through the Menu), an analysis from the research hub and the privacy page. Each page view is sent with its
// clean path and the previous page's reading figures, and each page is recorded except the runner search, which never
// is. Then the home page's first screen on the two common iPhone sizes (the line that says what Pace Notes is, the plan
// button and the other two ways to start show without scrolling, and that button is the only orange control there), the hero at 200% zoom, and its
// course-and-goal form, which goes to the planner by GET with and without the page's JavaScript, and the keypad's dot
// typing a colon in time fields (the home goal, a tool's time, a pace and the split check). Last, the units
// switch: it works on /research and /methodology opened directly, and every page served with the inert placeholder
// reads the same in miles and kilometres (a moved address's stub forwards before anyone reads it, keeping the query, to
// a page with the working switch, so it is left out). Then a course page's contents link, a link away and Back, and a
// link to a /methodology topic two folds deep. The Menu's own jobs: its Open data link, and the Back button, which
// closes the open Menu instead of leaving the page.
const fs = require('node:fs');
const path = require('node:path');
const { SITE, wiggle, openMenu, type } = require('../browser.cjs');
const { experimentPlant } = require('../inspect.cjs');

const DESKTOP = { viewport: { width: 1280, height: 900 } };
const PHONE = { viewport: { width: 390, height: 844 }, mobile: true };
// The five places, in order, then the Menu's six smaller links (components/SiteNav.tsx, in components/MenuSheet.tsx).
// 2026-12-18: the header of the site-ten spec (section 9) replaced "Plan your race" (an orange pill), "Analyze a past
// race", Courses, Tools, Research and the About / Request an analysis / Open data line; no header link is orange now, and
// the home page's header shows all five (the hero no longer stands in for two of them).
const MAIN = [['Plan a race', '/tools/plan'], ['Find a runner', '/runners'], ['Courses', '/courses'], ['Research', '/research'], ['Tools', '/tools']];
// 2026-12-19: "Compare your finish" opens the new tool at /tools/compare (the site-ten spec, section 8; components/SiteNav.tsx
// MORE); it led to the finish-time chapter at /finish-times, which the tool's page and /research still link.
const MORE = [['Compare your finish', '/tools/compare'], ['Half marathon', '/half'], ['About', '/about'], ['How we know', '/methodology'], ['Open data', '/methodology#downloads'], ['Privacy', '/privacy']];
const BLOCKED = ['/runners'];

async function browse(h, device) {
  const run = await h.run('visit', { ...device, plant: experimentPlant() });
  const page = await run.newPage();
  const click = async (selector, pathname) => {
    if (selector.startsWith('nav.main-nav')) await openMenu(page);
    await page.locator(selector).first().scrollIntoViewIfNeeded();
    await page.locator(selector).first().click();
    await page.waitForURL(url => pathname instanceof RegExp ? pathname.test(new URL(url).pathname) : new URL(url).pathname === pathname, { timeout: 15000 });
    await page.waitForTimeout(1200);
    await wiggle(page, 6);
  };
  await page.goto(SITE + '/', { waitUntil: 'load' });
  h.check('the recorder starts on /', await run.waitForRecording(page));
  await openMenu(page);
  const links = await page.evaluate(() => [...document.querySelectorAll('#site-sheet a')].map(a => ({ text: (a.querySelector('.nav-name') || a).textContent.trim(), href: a.getAttribute('href'), orange: getComputedStyle(a).backgroundColor === 'rgb(255, 91, 46)', shown: a.getClientRects().length > 0, more: !!a.closest('.nav-more') })));
  // A phone's Menu lists the five places and the six smaller links; a wide header shows the five as words.
  const expected = device.mobile ? [...MAIN, ...MORE] : MAIN;
  const shown = links.filter(l => l.shown);
  h.check(`the navigation shows ${device.mobile ? 'the five places in order, then the six smaller links' : 'the five places in order and nothing else'}`,
    JSON.stringify(shown.map(l => [l.text, l.href])) === JSON.stringify(expected) && shown.filter(l => l.more).length === (device.mobile ? MORE.length : 0), shown);
  h.check('no link in the header or the Menu is orange (the page holds the one primary control)', links.length === MAIN.length + MORE.length && !links.some(l => l.orange), links);
  // The Menu is a modal sheet over the header (components/MenuSheet.tsx): close it again with Escape.
  if (device.mobile) { await page.keyboard.press('Escape'); await page.waitForTimeout(700); }
  for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 700); await page.waitForTimeout(120); }
  // A story from the home page's chapter list (its story cards left it in the redesign, WP1, October 17, 2026).
  // 2026-12-19: the rebuilt home page (the site-ten spec, section 1) has no chapter list; its Research row leads to
  // /research, whose chapter list holds the stories. The walk takes that row, then a story from the list.
  await click('main a.home-row[href="/research"]', '/research');
  await click('main .chapter-list a[href^="/stories/"]', /^\/stories\/[a-z-]+$/);
  for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 800); await page.waitForTimeout(120); }
  // 2026-12-18: Research is the fourth link now (it was the last), and the next step follows an analysis from /research,
  // so the walk visits the five in an order that ends there.
  for (const [, href] of [...MAIN.filter(([, h]) => h !== '/research'), ...MAIN.filter(([, h]) => h === '/research')]) {
    const from = new URL(page.url()).pathname, left = Date.now();
    await click(`nav.main-nav a[href="${href}"]`, href);
    // Leaving the runner search, the recorder starts again with a full snapshot of the next page.
    if (BLOCKED.includes(from)) h.check(`recording resumes on ${href} after the runner search`, await run.waitForRecording(page, left));
  }
  await click('main a[href^="/analyses/"]', /^\/analyses\/[a-z-]+$/);
  await click('footer a[href="/privacy"]', '/privacy');
  h.check('the last page is recorded', await run.flush(page));
  await page.waitForTimeout(3500); // the next batch of events
  await run.close();

  const views = run.events().filter(({ e }) => e.event === '$pageview').map(({ e }) => e.properties);
  const paths = views.map(p => p.$pathname);
  h.check('a page view for each page, in order', /^\/,\/research,\/stories\/[a-z-]+,\/tools\/plan,\/runners,\/courses,\/tools,\/research,\/analyses\/[a-z-]+,\/privacy$/.test(paths.join()), paths);
  h.check('each page view after the first names the previous page and its reading figures',
    views.slice(1).every((p, i) => p.$prev_pageview_pathname === paths[i] && Number.isInteger(p.$prev_pageview_duration) && typeof p.$prev_pageview_max_scroll_percentage === 'number'),
    views.map(p => [p.$pathname, p.$prev_pageview_pathname, p.$prev_pageview_duration, p.$prev_pageview_max_scroll_percentage]));
  h.check('home page sections are counted', run.events().some(({ e }) => e.event === 'section_viewed' && e.properties.$pathname === '/'));
  h.inspect.invariants(run); // fills run.recordedPages
  const recorded = [...run.recordedPages.keys()];
  h.check('every page but the runner search was recorded', paths.filter(p => !BLOCKED.includes(p)).every(p => recorded.includes(p)) && !recorded.some(p => BLOCKED.includes(p)), { pageviews: paths, recorded });
}

// The first phone screen, at the default text size: the title, the one line under it that says what Pace Notes is (the
// owner's orientation request, October 22, 2026), the plan form with its button and the other two ways to start all
// show without scrolling (the 57 px header included), and the plan button is the only orange control.
const FIRST_SCREENS = [{ width: 390, height: 664 }, { width: 402, height: 714 }];
async function firstScreen(h) {
  for (const viewport of FIRST_SCREENS) {
    const run = await h.run(`${viewport.width} x ${viewport.height}`, { viewport, mobile: true });
    const page = await run.newPage();
    await page.goto(SITE + '/', { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(800);
    const seen = await page.evaluate(() => {
      const bottom = selector => [...document.querySelectorAll(selector)].map(el => Math.round(el.getBoundingClientRect().bottom));
      // Only a line that is painted counts: hidden by display, visibility or opacity, or with no height, it is not there.
      const shown = selector => [...document.querySelectorAll(selector)].filter(el => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && el.getBoundingClientRect().height > 0).map(el => Math.round(el.getBoundingClientRect().bottom));
      const orange = [...document.querySelectorAll('a, button, select, input:not([type=hidden])')].filter(el => {
        const r = el.getBoundingClientRect();
        return r.width && r.height && r.top < innerHeight && r.bottom > 0 && getComputedStyle(el).backgroundColor === 'rgb(255, 91, 46)';
      }).map(el => el.textContent.trim());
      return { innerHeight, scrollY, title: bottom('#hero-title'), what: shown('.home-hero-what'), button: bottom('.home-plan-button'), doors: bottom('.home-door-link'), orange };
    });
    await run.close();
    const fits = seen.scrollY === 0 && seen.what.length === 1 && seen.what[0] > seen.title[0] && seen.what[0] < seen.button[0] && seen.button.length === 1 && seen.doors.length === 2 && [...seen.title, ...seen.what, ...seen.button, ...seen.doors].every(b => b <= seen.innerHeight);
    h.check(`${viewport.width} x ${viewport.height}: the title, the line that says what Pace Notes is, the Plan this race button and both other ways to start end above the screen's bottom`, fits, seen);
    // 2026-12-19: the button reads "Plan this race · 9:09 /mi" (the site-ten spec, section 1): its words, then the even
    // pace of the goal in the field, which this check reads as a pace and does not pin.
    h.check(`${viewport.width} x ${viewport.height}: Plan this race, with its pace, is the only orange control on the first screen`, seen.orange.length === 1 && /^Plan this race · \d{1,2}:\d\d \/mi$/.test(seen.orange[0].replace(/\s+/g, ' ')), seen.orange);
    h.note(`${viewport.width} x ${viewport.height}: bottoms (px of ${seen.innerHeight}) title ${seen.title}, what ${seen.what}, button ${seen.button}, doors ${seen.doors.join(' and ')}`);
  }
}

// 200% zoom halves the page's width in CSS pixels: 390 and 402 px phones become 195 and 201. Nothing may run off the
// screen, overlap or be cut off in the hero, with a long goal typed into the form; and in the open Menu every link can
// be scrolled into view, with its text inside its pill.
async function zoomed(h) {
  for (const viewport of [{ width: 195, height: 332 }, { width: 201, height: 357 }]) {
    const run = await h.run(`200% zoom ${viewport.width} px`, { viewport });
    const page = await run.newPage();
    await page.goto(SITE + '/', { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(800);
    // 2026-12-19 (review round 1): the home goal is rewritten as the time it was read as when the field is left, and
    // 3:45:00 reads 3:45; the longest form the field can hold is a goal with seconds, so the check types 3:45:30.
    await type(page, '#home-plan-goal', '3:45:30');
    const goal = await page.locator('#home-plan-goal').evaluate(el => ({ value: el.value, clientWidth: el.clientWidth, scrollWidth: el.scrollWidth }));
    h.check(`200% zoom (${viewport.width} px): a typed 3:45:30 shows in full in the goal field`, goal.value === '3:45:30' && goal.scrollWidth <= goal.clientWidth, goal);
    // Typing scrolled the field into view, under the sticky header: measure the hero from the top again.
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(500);
    const seen = await page.evaluate(() => {
      const named = el => (typeof el.className === 'string' && el.className) || el.tagName;
      const parts = [...document.querySelectorAll('.site-header .header-brand, .site-header .nav-toggle, .site-header .unit-switch, #hero-title, .home-hero-dek, .home-plan-field label, .home-plan select, .home-plan input:not([type=hidden]), .home-plan-button, .home-door-link')]
        .map(el => ({ name: named(el), box: el.getBoundingClientRect() }));
      const overlaps = [];
      for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
        const [a, b] = [parts[i].box, parts[j].box];
        if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) overlaps.push(`${parts[i].name} / ${parts[j].name}`);
      }
      const clipped = [...document.querySelectorAll('.site-header *, .home-hero-copy *')].filter(el => !el.closest('.sr-only, .nav-toggle-label, .unit-name, .main-nav') && el.clientWidth > 0
        && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'visible').map(named);
      const wide = [...document.querySelectorAll('main *, .site-header *')].filter(el => !el.closest('.sr-only, .hero-replay, .runner-lane, .main-nav') && el.getClientRects().length && el.getBoundingClientRect().right > innerWidth + 1).map(named).slice(0, 8);
      return { innerWidth, scrollWidth: document.documentElement.scrollWidth, overlaps, clipped, wide };
    });
    h.check(`200% zoom (${viewport.width} px): no sideways scroll, nothing past the screen's edge, overlapping or cut off`, seen.scrollWidth <= seen.innerWidth && !seen.wide.length && !seen.overlaps.length && !seen.clipped.length, seen);
    await openMenu(page);
    await page.waitForTimeout(300);
    const menu = await page.evaluate(async () => {
      const links = [];
      for (const a of document.querySelectorAll('#site-sheet a')) {
        a.scrollIntoView({ block: 'nearest' });
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const box = a.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(a);
        const text = range.getBoundingClientRect();
        links.push({ text: a.textContent.trim(), top: Math.round(box.top), bottom: Math.round(box.bottom), overflow: Math.round(Math.max(0, text.right - box.right, box.left - text.left)) });
      }
      return { innerHeight, links };
    });
    await run.close();
    h.check(`200% zoom (${viewport.width} px): every link in the open Menu can be scrolled into view, its text inside its row`,
      menu.links.length >= 8 && menu.links.every(l => l.top >= 0 && l.bottom <= menu.innerHeight && l.overflow <= 1), menu);
  }
}

// The form submits a GET to /tools/plan with the planner's own parameters: before any script runs, with the page's
// JavaScript (units=km only when kilometres are chosen) and with an empty goal. The page's script leaves an empty goal
// out, so the planner opens at its 4:00 example; without it (or before it runs) the form sends goal=, which the planner
// reads as a cleared goal and asks for one.
// 2026-12-19 (the site-ten spec, section 1): the goal field opens on the 4:00 example as a value, and the button says
// its pace, so an untouched form now sends goal=4:00 (it used to send nothing). "Empty" here is a goal the visitor
// cleared (goal: ''); `goal: null` leaves the field as the page drew it.
async function homeForm(h) {
  const submit = async (options, { km = false, goal = '3:30', course = 'berlin' } = {}) => {
    const run = await h.run(`form${options.javaScript === false ? ' without JavaScript' : ''}${km ? ', kilometres' : ''}${goal ? '' : goal === null ? ', untouched goal' : ', empty goal'}`, { ...PHONE, ...options });
    const page = await run.newPage();
    await page.goto(SITE + '/', { waitUntil: 'load' });
    await page.waitForTimeout(800);
    if (km) { await page.click('.unit-switch button:has-text("Kilometers")'); await page.waitForTimeout(300); }
    await page.selectOption('#home-plan-course', course);
    if (goal) await type(page, '#home-plan-goal', goal);
    else if (goal === '') await page.locator('#home-plan-goal').fill('');
    // The address the form asked for, before the planner tidies its own query.
    const [request] = await Promise.all([
      page.waitForRequest(r => r.isNavigationRequest() && new URL(r.url()).pathname === '/tools/plan', { timeout: 15000 }),
      page.locator('.home-plan-button').click(),
    ]);
    const url = new URL(request.url());
    await page.waitForURL(at => new URL(at).pathname === '/tools/plan', { timeout: 15000 });
    await page.waitForTimeout(1200);
    await run.close();
    return [...url.searchParams].sort();
  };
  const sent = (params) => JSON.stringify(params);
  const noScript = await submit({ javaScript: false });
  h.check('without JavaScript the form opens /tools/plan?course=…&goal=… by GET, with no units', sent(noScript) === sent([['course', 'berlin'], ['goal', '3:30']]), noScript);
  const miles = await submit({});
  h.check('with JavaScript and miles the same address, with no units', sent(miles) === sent([['course', 'berlin'], ['goal', '3:30']]), miles);
  const km = await submit({}, { km: true });
  h.check('with kilometres chosen it adds units=km', sent(km) === sent([['course', 'berlin'], ['goal', '3:30'], ['units', 'km']]), km);
  const empty = await submit({}, { goal: '' });
  h.check('an empty goal is left out, so the planner opens at its example', sent(empty) === sent([['course', 'berlin']]), empty);
  // November 11, 2026 (design review D10): nothing typed on All courses sends nothing, so the planner shows its example label.
  const untouched = await submit({}, { goal: '', course: 'all' });
  h.check('an empty goal on All courses sends no query, so the planner opens at its labelled example', sent(untouched) === sent([]), untouched);
  const asDrawn = await submit({}, { goal: null, course: 'all' });
  h.check('the form as the page drew it sends the example goal the button names (course=all, goal=4:00)', sent(asDrawn) === sent([['course', 'all'], ['goal', '4:00']]), asDrawn);
  const emptyNoScript = await submit({ javaScript: false }, { goal: '' });
  h.check('without JavaScript an empty goal is sent as goal=', sent(emptyNoScript) === sent([['course', 'berlin'], ['goal', '']]), emptyNoScript);
  // What the planner then shows, for each address (with its JavaScript).
  const planner = async (query) => {
    const run = await h.run(`planner ${query}`, PHONE);
    const page = await run.newPage();
    await page.goto(SITE + '/tools/plan?' + query, { waitUntil: 'load' });
    await page.waitForTimeout(1500);
    const shown = await page.evaluate(() => ({
      plan: document.querySelector('#plan-headline-title')?.textContent.trim() ?? null,
      // 2026-12-18: the planner asks in the one message every time field shows ("Enter a time from 1:30 to 8:00.");
      // until then its words for an emptied goal were "Type a goal between 1:30 and 8:00, such as 3:30."
      asks: /Enter a time from 1:30 to 8:00\./.test(document.querySelector('.tool-workspace')?.textContent ?? ''),
      goal: new URLSearchParams(location.search).get('goal'),
    }));
    await run.close();
    return shown;
  };
  const example = await planner('course=berlin');
  // 2026-12-18: the rebuilt planner's card names the course first ("Berlin · 4:00"); until then its kicker read "4:00 in Berlin".
  h.check('with the goal left out the planner opens at its 4:00 example on the chosen course', example.plan === 'Berlin · 4:00' && !example.asks, example);
  const cleared = await planner('course=berlin&goal=');
  h.check('with goal= the planner shows no plan and asks for a goal (its rule: a cleared goal stays cleared)', cleared.plan === null && cleared.asks, cleared);
  // A keypad's 3.30 typed before (or without) the page's JavaScript is sent as it is; the planner reads it as 3:30 and
  // rewrites its address to goal=3:30.
  const dotted = await submit({ javaScript: false }, { goal: '3.30' });
  h.check('without JavaScript a typed 3.30 is sent as goal=3.30', sent(dotted) === sent([['course', 'berlin'], ['goal', '3.30']]), dotted);
  const read = await planner('course=berlin&goal=3.30');
  h.check('the planner opens goal=3.30 at 3:30 and rewrites its address to goal=3:30', read.plan === 'Berlin · 3:30' && read.goal === '3:30', read);
}

// An iPhone's numeric keypad (inputMode="decimal") has a dot, or a comma in some locales, and no colon. In a race-time
// field the dot key types a colon as it is typed, and touch screens show "Tap . for :" (never desktops, never screen
// readers); a pace keeps its dot ("8.5" is 8.5 minutes) and shows m:ss once the field is left. S2 types dotted times too,
// so they go through its check that typed values never reach PostHog.
async function keypad(h) {
  const hintOf = (page, selector) => page.evaluate((selector) => {
    const el = document.querySelector(selector);
    return el && { shown: getComputedStyle(el).display !== 'none', ariaHidden: el.getAttribute('aria-hidden'), text: el.textContent.replace(/\s+/g, ' ').trim(), coarse: matchMedia('(pointer: coarse)').matches };
  }, selector);
  const typeOnly = async (page, selector, value) => {
    const field = typeof selector === 'string' ? page.locator(selector).first() : selector.first();
    await field.scrollIntoViewIfNeeded({ timeout: 8000 });
    await field.click({ timeout: 8000 });
    await field.fill('');
    await field.pressSequentially(value, { delay: 15 });
    return field.inputValue();
  };
  const desk = await h.run('keypad hint on a desktop', DESKTOP);
  const deskPage = await desk.newPage();
  await deskPage.goto(SITE + '/', { waitUntil: 'load' });
  await deskPage.waitForTimeout(600);
  // 2026-12-19 (review round 1): the home form carries no keypad hint ("Tap . for :" read as stray punctuation in the
  // hero); the dot key still types a colon there, and the tools keep the hint (checked below).
  const deskHint = await hintOf(deskPage, '.home-plan .keypad-hint');
  h.check('desktop: the home goal carries no keypad hint', deskHint === null, deskHint);
  // A keyboard has a colon key, so on a desktop a typed dot stays a dot (the phone's keypad makes it a colon before a
  // letter arrives, "3:5h", which parseDuration still reads as 3.5 hours): either way the reading is 3.5 hours.
  await deskPage.goto(SITE + '/tools/plan?course=berlin', { waitUntil: 'load' });
  await deskPage.waitForTimeout(1200);
  const units = [];
  for (const typedUnits of ['3.5h', '3.75 hours']) {
    const shown = await typeOnly(deskPage, '.plan-goal input', typedUnits);
    await deskPage.keyboard.press('Tab');
    await deskPage.waitForTimeout(400);
    units.push({ typed: typedUnits, shown, left: await deskPage.locator('.plan-goal input').first().inputValue(), goal: new URL(deskPage.url()).searchParams.get('goal') });
  }
  await desk.close();
  // The planner's goal reads h:mm once left, the same as every goal tool's (3:30, never 3:30:00).
  h.check('desktop: 3.5h and 3.75 hours typed key by key in the planner read 3:30 and 3:45 (goal=3:30, goal=3:45)',
    units[0].left === '3:30' && units[0].goal === '3:30' && units[1].left === '3:45' && units[1].goal === '3:45', units);

  const run = await h.run('keypad', PHONE);
  const page = await run.newPage();
  await page.goto(SITE + '/', { waitUntil: 'load' });
  await page.waitForTimeout(800);
  // 2026-12-19 (review round 1): no hint on the home form, before or with the goal's focus; the dot key still types a colon.
  const before = await hintOf(page, '.home-plan .keypad-hint');
  await page.selectOption('#home-plan-course', 'berlin');
  // A goal typed without a colon is rewritten as the time it was read as when the field is left (review round 1).
  const loose = await typeOnly(page, '#home-plan-goal', '345');
  await page.locator('#home-plan-course').focus();
  await page.waitForTimeout(300);
  const tidy = await page.evaluate(() => ({ goal: document.querySelector('#home-plan-goal').value, button: document.querySelector('.home-plan-button').textContent.replace(/\s+/g, ' ').trim() }));
  h.check('phone: 345 typed into the home goal reads 3:45 once the field is left, with its pace on the button', loose === '345' && tidy.goal === '3:45' && tidy.button === 'Plan this race · 8:35 /mi', { loose, tidy });
  const typed = await typeOnly(page, '#home-plan-goal', '3.30');
  const hint = await hintOf(page, '.home-plan .keypad-hint');
  h.check('phone: the home goal carries no keypad hint, with or without focus', before === null && hint === null, { before, hint });
  h.check('phone: typing 3.30 into the home goal shows 3:30', typed === '3:30', typed);
  const [request] = await Promise.all([
    page.waitForRequest(r => r.isNavigationRequest() && new URL(r.url()).pathname === '/tools/plan', { timeout: 15000 }),
    page.locator('.home-plan-button').click(),
  ]);
  await page.waitForURL(at => new URL(at).pathname === '/tools/plan', { timeout: 15000 });
  await page.waitForTimeout(1500);
  const plan = await page.evaluate(() => ({ plan: document.querySelector('#plan-headline-title')?.textContent.trim() ?? null, field: document.querySelector('.plan-goal input')?.value ?? null }));
  const sentGoal = new URL(request.url()).searchParams.get('goal');
  h.check('phone: the form sends goal=3:30 and the planner shows 3:30', sentGoal === '3:30' && plan.plan === 'Berlin · 3:30', { sentGoal, ...plan });

  await page.goto(SITE + '/tools/pace-calculator', { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  const time = await typeOnly(page, page.getByLabel('Time', { exact: true }), '3.30.15');
  h.check('phone: typing 3.30.15 into the pace calculator\'s time shows 3:30:15 as it is typed', time === '3:30:15', time);
  const pace = await typeOnly(page, page.getByLabel(/^Pace per mile/), '8.5');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(300);
  const left = await page.getByLabel(/^Pace per mile/).first().inputValue();
  h.check('phone: a pace keeps 8.5 while it is typed and shows 8:30 once the field is left', pace === '8.5' && left === '8:30', { typed: pace, left });
  const paceHint = await page.evaluate(() => [...document.querySelectorAll('.tool-field')].filter(f => /Pace per/.test(f.querySelector('label')?.textContent ?? '')).map(f => !!f.querySelector('.keypad-hint')));
  h.check('phone: the pace field has no keypad hint (its dot is a decimal point)', JSON.stringify(paceHint) === '[false]', paceHint);

  // At 200% zoom (195 px wide) the inline hint, shown once the goal has focus, wraps as one piece, never leaving the
  // colon alone on a line; before the focus no hint shows (no first screen carries it).
  await page.setViewportSize({ width: 195, height: 800 });
  // 2026-12-22: read on the half-to-full predictor; the pace band's goal is the large goal field now, whose hint has no key line.
  await page.goto(SITE + '/tools/predictor?d=half&t=1:45:00&d2=10k&t2=47:00', { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  const idle = await page.evaluate(() => [...document.querySelectorAll('.keypad-hint')].filter(el => getComputedStyle(el).display !== 'none').length);
  h.check('phone: no keypad hint shows before a time field has focus', idle === 0, idle);
  // 2026-12-22: the predictor's own race time is the large field too, so the inline hint is read on its second race, a boxed field in a fold.
  await page.locator('details.predictor-more').first().evaluate((el) => { el.open = true; });
  await page.locator('details.predictor-more .tool-field-hint:has(.keypad-hint)').first().evaluate((el) => el.closest('.tool-field, .field')?.querySelector('input')?.focus());
  await page.waitForTimeout(200);
  const narrow = await page.evaluate(() => [...document.querySelectorAll('.tool-field-hint .keypad-hint')].filter(el => getComputedStyle(el).display !== 'none').map(el => new Set([...el.getClientRects()].map(r => Math.round(r.top))).size));
  h.check('phone at 195 px: the race time\'s inline "Tap . for :" sits on one line', narrow.length === 1 && narrow[0] === 1, narrow);
  await page.setViewportSize(PHONE.viewport);

  // The split check's nine boxes share one hint; each box turns dots into colons, and its pasted list is left as it is.
  await page.goto(SITE + '/tools/split-check', { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  const gridIdle = await hintOf(page, '.split-check-inputs fieldset ~ .tool-field-hint .keypad-hint');
  const mat = await typeOnly(page, 'input[id$="-t2"]', '1.12.55');
  const gridHint = await hintOf(page, '.split-check-inputs fieldset ~ .tool-field-hint .keypad-hint');
  h.check('phone: the split check shows one keypad hint for its nine boxes once a box has focus, and 1.12.55 typed in a box shows 1:12:55',
    gridIdle && !gridIdle.shown && gridHint && gridHint.shown && mat === '1:12:55' && await page.locator('.split-check-inputs .keypad-hint').count() === 1, { gridIdle, gridHint, mat });
  await run.close();
}

// Every goal tool's goal can be cleared and typed again: four Backspaces empty the 4:00 example (a tool that sets aside a
// half-typed time, such as the course chooser's 5-minute grid, never writes its own goal back over the visitor's text),
// and a keypad's 3.30 reads 3:30 in the field once it is left and goal=3:30 in the address, h:mm on every tool.
async function goalRetype(h) {
  const run = await h.run('goal retype', PHONE);
  const page = await run.newPage();
  const seen = [];
  for (const route of ['/tools/plan', '/tools/pace-band', '/tools/course-chooser', '/tools/weather-match']) {
    await page.goto(SITE + route, { waitUntil: 'load' });
    await page.waitForTimeout(1200);
    // 2026-12-22 (review round 2): one goal field, labelled "Goal time", on all four.
    // 2026-12-23 (review round 5): the planner's says the distance, "Marathon goal time".
    const field = page.getByLabel(route === '/tools/plan' ? 'Marathon goal time' : 'Goal time', { exact: true }).first();
    await field.scrollIntoViewIfNeeded({ timeout: 8000 });
    await field.click({ timeout: 8000 });
    await page.keyboard.press('End');
    for (let i = 0; i < 4; i += 1) { await page.keyboard.press('Backspace'); await page.waitForTimeout(60); }
    const cleared = await field.inputValue();
    await field.pressSequentially('3.30', { delay: 60 });
    const typed = await field.inputValue();
    await field.evaluate((el) => el.blur());
    await page.waitForTimeout(900);
    seen.push({ route, cleared, typed, left: await field.inputValue(), goal: new URL(page.url()).searchParams.get('goal') });
  }
  await run.close();
  h.check('every goal tool: four Backspaces clear the 4:00 example, and a typed 3.30 reads 3:30 in the field and goal=3:30 in the address',
    seen.every((r) => r.cleared === '' && r.typed === '3:30' && r.left === '3:30' && r.goal === '3:30'), seen);
}

// Compare your finish, scrolled to its foot at three desktop widths (review round 3, December 22, 2026): its two columns
// were sticky inside the grid that also held the badge and share row, and slid down over that row, text on text. With the
// choices shut and open, everything in the columns ends above the row.
async function compareFoot(h) {
  const run = await h.run('compare at the foot', DESKTOP);
  const page = await run.newPage();
  const seen = [];
  for (const width of [1000, 1200, 1440]) for (const open of [false, true]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(SITE + '/tools/compare', { waitUntil: 'load' });
    await page.waitForTimeout(900);
    if (open) { await page.locator('.cmp-among button').click(); await page.waitForTimeout(400); }
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(500);
    seen.push(await page.evaluate(({ width, open }) => {
      const drawn = [...document.querySelectorAll('.cmp-side *, .cmp-answer *')].filter((el) => el.getClientRects().length && !el.closest('.sr-only'));
      return { width, open, scrolled: Math.round(scrollY), choices: Boolean(document.querySelector('.cmp-inline:not([hidden]) select')), parts: drawn.length,
        lowest: Math.round(Math.max(...drawn.map((el) => el.getBoundingClientRect().bottom))), foot: Math.round(document.querySelector('.cmp-foot').getBoundingClientRect().top) };
    }, { width, open }));
  }
  await run.close();
  h.check('Compare your finish, scrolled to the foot at 1000, 1200 and 1440 px, choices shut and open: both columns end above the badge and share row',
    seen.every((r) => r.scrolled > 0 && r.parts > 20 && r.choices === r.open && r.lowest <= r.foot), seen);
}

// The race plan, scrolled from its top to its foot (review round 5, December 23, 2026): the left column is sticky inside the
// two columns' grid, and slid over the data panel while the panel stood in that grid. In both split lists, with the
// panel's fold shut and open, the left column and the panel never meet at any position.
async function planColumns(h) {
  const run = await h.run('plan columns', DESKTOP);
  const page = await run.newPage();
  const seen = [];
  for (const width of [1200, 1440]) for (const list of ['Every 5K', 'Every mile']) for (const open of [false, true]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(SITE + '/tools/plan?goal=4:00&course=boston', { waitUntil: 'load' });
    await page.waitForSelector('.plan-data .plan-asrun', { timeout: 30000 });
    await page.locator('.plan-view-btn', { hasText: list }).click();
    if (open) await page.locator('.plan-asrun > summary').click();
    await page.waitForTimeout(400);
    seen.push(await page.evaluate(async ({ width, list, open }) => {
      const column = document.querySelector('.plan-col'), panel = document.querySelector('.plan-data-slot');
      let met = 0, stops = 0;
      for (let y = 0; y <= document.documentElement.scrollHeight - innerHeight; y += 80) {
        scrollTo(0, y);
        await new Promise((done) => requestAnimationFrame(done));
        const a = column.getBoundingClientRect(), b = panel.getBoundingClientRect();
        if (a.bottom > b.top && a.top < b.bottom && a.right > b.left && a.left < b.right) met++;
        stops++;
      }
      return { width, list, open, stops, met, folded: !document.querySelector('.plan-asrun').open, sticky: getComputedStyle(column).position };
    }, { width, list, open }));
  }
  await run.close();
  h.check('The race plan, scrolled from top to foot at 1200 and 1440 px, both split lists, the fold shut and open: the sticky column never meets the data panel',
    seen.every((r) => r.stops > 5 && r.met === 0 && r.sticky === 'sticky' && r.folded === !r.open), seen);
}

// Every page whose text changes with the units has the header's working switch (lib/unit-preference.ts; the build stops
// otherwise). /research, opened directly, takes the units into its address and its links when Kilometers is pressed, and
// any pace a chapter's reading carries turns from /mi to /km (its opener named the marathon distance until the page was
// rebuilt in December 2026). /methodology has the working switch too, and its pace bands convert. Every page the export serves with the placeholder
// reads the same in both units: since /privacy and /request-analysis took the working switch (October 18, 2026) that is
// the 404 page alone, besides the moved addresses' stubs.
async function unitSwitch(h) {
  const run = await h.run('units switch', DESKTOP);
  const page = await run.newPage();
  const seen = () => page.evaluate(() => {
    const control = document.querySelector('.site-header .unit-switch');
    const lines = (document.querySelector('main')?.innerText ?? '').split('\n');
    return {
      working: !!control && !control.classList.contains('unit-switch-placeholder') && control.getAttribute('role') === 'group' && getComputedStyle(control).visibility === 'visible',
      // The number and its unit are held together by a no-break space, which \s matches.
      distance: lines.find((line) => /\b(?:26\.2\smiles|42\.2\skm)\b/.test(line)) ?? null,
      paces: lines.filter((line) => /\d:\d\d\/(?:mi|km)\b/.test(line)),
      search: location.search,
    };
  });
  await page.goto(SITE + '/research', { waitUntil: 'load' });
  await page.waitForTimeout(800);
  const miles = await seen();
  h.check('/research, opened directly, has the working units switch', miles.working, miles);
  if (miles.working) { await page.click('.site-header .unit-switch button:has-text("Kilometers")'); await page.waitForTimeout(400); }
  const km = await seen();
  // 2026-12-19: the rebuilt /research (the site-ten spec, section 5: one row per chapter, each with a figure read from the
  // data) no longer names the marathon distance and prints no pace, so it has no text to convert; this check looked for
  // "26.2 miles, then 42.2 km" in the contents' opener, which the page no longer has. What the switch does there is kept:
  // any pace the page does print converts, the address takes units=km, and its links (UnitLink) carry the units on.
  // The text conversion is checked on /methodology below, whose pace bands still print paces.
  const carried = await page.evaluate(() => [...document.querySelectorAll('main .chapter-list a[href^="/"]')].map((a) => a.getAttribute('href')));
  h.check('pressing Kilometers on /research adds units=km to the address and to its chapter links (any /mi pace, then /km)',
    miles.paces.every((line) => /\/mi\b/.test(line)) && km.paces.every((line) => /\/km\b/.test(line)) && miles.paces.length === km.paces.length
      && km.search === '?units=km' && carried.length > 0 && carried.every((href) => /[?&]units=km\b/.test(href)), { miles, km, carried: carried.slice(0, 4) });
  await page.goto(SITE + '/methodology', { waitUntil: 'load' });
  await page.waitForTimeout(800);
  const methods = await seen();
  h.check('/methodology, opened directly, has the working units switch', methods.working, methods);
  // The pace bands are in a fold (#all-finisher-context), and innerText leaves a closed fold's text out: open it and the
  // folds around it. Opened with units=km in the address (carried from /research), so Miles is pressed first.
  await page.evaluate(() => { for (let n = document.getElementById('all-finisher-context'); n; n = n.parentElement) if (n.tagName === 'DETAILS') n.open = true; });
  await page.click('.site-header .unit-switch button:has-text("Miles")'); await page.waitForTimeout(400);
  const methodsMiles = await seen();
  await page.click('.site-header .unit-switch button:has-text("Kilometers")'); await page.waitForTimeout(400);
  const methodsKm = await seen();
  h.check('pressing Kilometers on /methodology converts its text (every /mi pace, then /km) and adds units=km',
    methodsMiles.paces.length > 0 && methodsMiles.paces.every((line) => /\/mi\b/.test(line) && !/\/km\b/.test(line)) && methodsKm.paces.every((line) => /\/km\b/.test(line) && !/\/mi\b/.test(line))
      && methodsMiles.paces.length === methodsKm.paces.length && methodsKm.search === '?units=km', { miles: methodsMiles, km: methodsKm });
  const served = fs.readdirSync(h.out, { recursive: true }).filter(file => file.endsWith('.html'))
    .map(file => ({ at: '/' + file.replace(/\.html$/, '').replace(/(^|\/)index$/, ''), html: fs.readFileSync(path.join(h.out, file), 'utf8') }))
    .filter(({ html }) => html.includes('unit-switch-placeholder'));
  // A stub (components/MovedPage.tsx) replaces itself with its target while the HTML is read (<script data-forward>).
  const forwards = served.filter(({ html }) => html.includes('<script data-forward')).map(({ at }) => at);
  const placeholders = served.filter(({ html }) => !html.includes('<script data-forward')).map(({ at }) => at).sort();
  const differ = [];
  for (const at of placeholders) {
    const text = async units => { await page.goto(`${SITE}${at}?units=${units}`, { waitUntil: 'load' }); await page.waitForTimeout(800); return page.evaluate(() => document.querySelector('main')?.innerText ?? ''); };
    const [mi, kilometres] = [await text('mi'), await text('km')];
    const line = mi.split('\n').findIndex((text, i) => text !== kilometres.split('\n')[i]);
    if (!mi || mi !== kilometres) differ.push({ page: at, miles: mi.split('\n')[line], km: kilometres.split('\n')[line] });
  }
  await run.close();
  // 2026-12-19: the switch works on every page but the moved addresses' stubs (lib/unit-preference.ts), so the header is
  // one shape everywhere; until then the 404 and /half/races were served with the placeholder and this check required
  // at least one such page. Now none is expected (any that appears must still read the same in both units), and the
  // 404 is checked for the working switch instead.
  h.check('no page but a moved address\'s stub is served with the inert placeholder (one that is reads the same in miles and kilometres), and the stubs are', !placeholders.length && !differ.length && forwards.length > 0, { placeholders, differ, forwards: forwards.length });
  const lost = await h.run('units switch on the 404', DESKTOP);
  const lostPage = await lost.newPage();
  await lostPage.goto(SITE + '/no-such-page', { waitUntil: 'load' });
  await lostPage.waitForTimeout(800);
  const lostSwitch = await lostPage.evaluate(() => {
    const control = document.querySelector('.site-header .unit-switch');
    return !!control && !control.classList.contains('unit-switch-placeholder') && control.getAttribute('role') === 'group' && getComputedStyle(control).visibility === 'visible';
  });
  await lost.close();
  h.check('the 404 has the working units switch, so its header is the header of every page', lostSwitch, { lostSwitch });
  h.note(`units switch: placeholder pages ${placeholders.join(', ')}; ${forwards.length} moved addresses' stubs left out`);
}

/** The units a page shows and passes on: the pressed side of the switch, what is stored, the address, the links and the home form. */
const unitsSeen = page => page.evaluate(() => ({
  pressed: [...document.querySelectorAll('.site-header .unit-switch button')].filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.querySelector('.unit-name').textContent).join(),
  stored: localStorage.getItem('marathon-study-units'), search: location.search,
  carried: [...new Set([...document.querySelectorAll('a[href^="/"]')].map(a => (/[?&]units=(\w+)/.exec(a.getAttribute('href')) || [])[1] || 'none'))].sort().join(),
  button: (document.querySelector('.home-plan-button') || { innerText: '' }).innerText.replace(/\s+/g, ' '),
  field: (f => f && { value: f.value, sent: !f.disabled })(document.querySelector('.home-plan input[name="units"]')),
}));

// A phone in Berlin (December 25, 2026): until the visitor chooses, the units are the ones their place uses, read from the
// device's time zone, which is never sent (I4 looks for it). Kilometres are then the units that need no parameter, so an
// address passed on opens in the reader's own units; nothing is stored and units_changed is not sent. A press of Miles is a
// choice: stored, and carried in links and by the home form. A phone in London starts in miles.
async function placeUnits(h) {
  const berlin = await h.run('a phone in Berlin', { ...PHONE, timezone: 'Europe/Berlin', needles: ['Europe/Berlin', 'Europe%2FBerlin'] });
  const page = await berlin.newPage();
  await page.goto(SITE + '/', { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  const start = await unitsSeen(page);
  await page.locator('#home-plan-course').selectOption('berlin');
  await page.locator('.home-plan-button').click();
  await page.waitForURL(url => new URL(url).pathname === '/tools/plan');
  await page.waitForSelector('.plan-actions', { timeout: 30000 });
  await page.waitForTimeout(800);
  const plan = await unitsSeen(page);
  await page.locator('.site-header .unit-switch button').first().click();
  await page.waitForTimeout(400);
  const chosen = await unitsSeen(page);
  await page.goto(SITE + '/', { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  const back = await unitsSeen(page);
  await berlin.close();
  const sent = berlin.events().filter(({ e }) => e.event === 'units_changed').map(({ e }) => e.properties.units);
  h.check('a phone in Berlin starts in kilometers with clean links and address, nothing stored; the home form sends no units, and the planner opens in kilometers too',
    start.pressed === 'Kilometers' && start.stored === null && start.search === '' && start.carried === 'none' && /\/km\b/.test(start.button) && !start.field.sent
      && plan.pressed === 'Kilometers' && plan.stored === null && plan.carried === 'none' && !/units=/.test(plan.search), { start, plan });
  h.check('there, a press of Miles is the visitor\'s choice: stored, in the address, in every link and in the home form, and the only units_changed',
    chosen.pressed === 'Miles' && chosen.stored === 'mi' && /[?&]units=mi\b/.test(chosen.search) && back.pressed === 'Miles' && back.carried === 'mi' && /\/mi\b/.test(back.button)
      && back.field.value === 'mi' && back.field.sent && JSON.stringify(sent) === '["mi"]', { chosen, back, sent });
  const london = await h.run('a phone in London', { ...PHONE, timezone: 'Europe/London' });
  const other = await london.newPage();
  await other.goto(SITE + '/', { waitUntil: 'load' });
  await other.waitForTimeout(1200);
  const miles = await unitsSeen(other);
  await london.close();
  h.check('a phone in London starts in miles, with clean links and nothing stored', miles.pressed === 'Miles' && miles.stored === null && miles.carried === 'none' && /\/mi\b/.test(miles.button) && !miles.field.sent, miles);
}

// A tool link copied in kilometers, opened by a reader in miles (December 25, 2026): its units hold while the reader is
// here, on the pages they go on to, and are not kept (second review: they were, so one friend's link changed a reader's
// units for good). The calculator's pace chart opens on kilometer paces there: it kept the range of the served miles.
async function linkedUnits(h) {
  const boston = await h.run('a phone in Boston, a link in kilometers', { ...PHONE, timezone: 'America/New_York' });
  const chart = await boston.newPage();
  await chart.goto(SITE + '/tools/pace-calculator?view=chart&units=km', { waitUntil: 'load' });
  await chart.waitForSelector('#pace-chart-title', { timeout: 20000 });
  await chart.waitForTimeout(800);
  const range = await chart.locator('#pace-chart-title').innerText();
  await boston.closePage(chart);
  h.check('the calculator\'s pace chart opens on kilometer paces for a reader in kilometers', range === 'Finish times from 3:00 to 9:00 per kilometer', range);
  const theirs = await boston.newPage();
  await theirs.goto(SITE + '/tools/pace-band?goal=3:30&units=km', { waitUntil: 'load' });
  await theirs.waitForTimeout(1200);
  const linked = await unitsSeen(theirs);
  await theirs.locator('.site-header a.site-title').click();
  await theirs.waitForURL(url => new URL(url).pathname === '/');
  await theirs.waitForTimeout(1200);
  const onward = await unitsSeen(theirs);
  await theirs.goto(SITE + '/', { waitUntil: 'load' });
  await theirs.waitForTimeout(1200);
  const later = await unitsSeen(theirs);
  await boston.close();
  h.check('a link\'s units hold for that visit and are not kept: the next visit is in the reader\'s own',
    [linked, onward].every(at => at.pressed === 'Kilometers' && at.stored === null) && later.pressed === 'Miles' && later.stored === null && /\/mi\b/.test(later.button), { linked, onward, later });
}

// A course page's in-page links (the contents, "sustained slowdown", "finish times by year") go through the router, so
// after one of them, following any other link and going Back shows the course page again, with its own page view; a
// plain fragment link left the address on the course page and the page left on screen.
async function courseBack(h, device) {
  const run = await h.run('course contents, a link, then Back', device);
  const page = await run.newPage();
  await page.goto(SITE + '/courses/boston', { waitUntil: 'load' });
  await page.waitForTimeout(800);
  // Every table of "All numbers" stays inside the page's column: until December 22, 2026 an auto grid track let the widest
  // table stretch them all past the right edge, where no scrollbar showed that figures were cut.
  const cut = await page.evaluate(() => {
    const fold = document.getElementById('all-numbers'), was = fold.open;
    fold.open = true;
    const edge = fold.getBoundingClientRect().right;
    const out = [...fold.querySelectorAll('th, td')].filter((c) => { const r = c.getBoundingClientRect(); return r.width > 1 && r.right > edge + 1; }).map((c) => c.textContent.trim().slice(0, 40));
    fold.open = was;
    return out;
  });
  h.check('no cell of the course page\'s "All numbers" passes the right edge of the page\'s column', cut.length === 0, cut.slice(0, 5));
  const race = (await page.locator('h1').textContent()).trim();
  await page.locator('nav.course-toc a[href="#goals"]').click();
  await page.waitForFunction(() => location.hash === '#goals');
  await page.waitForTimeout(600);
  const focused = await page.evaluate(() => document.activeElement && document.activeElement.id);
  await page.locator('#goals tbody th a').first().click();
  await page.waitForURL(url => new URL(url).pathname === '/tools/plan', { timeout: 15000 });
  await page.waitForTimeout(1200);
  const away = (await page.locator('h1').textContent()).trim();
  await page.goBack();
  await page.waitForURL(url => new URL(url).pathname === '/courses/boston', { timeout: 15000 });
  await page.waitForTimeout(1500);
  const back = await page.evaluate(() => ({ h1: document.querySelector('h1').textContent.trim(), goals: !!document.getElementById('goals'), url: location.pathname + location.hash }));
  h.check('a contents link scrolls to its section and focuses it', focused === 'goals', focused);
  h.check(`Back from the planner shows the course page again ("${race}"), not the planner ("${away}")`, back.h1 === race && back.goals && back.url === '/courses/boston#goals', back);
  await run.close();
  const paths = run.events().filter(({ e }) => e.event === '$pageview').map(({ e }) => e.properties.$pathname);
  h.check('page views: the course page, the planner, the course page again', JSON.stringify(paths) === JSON.stringify(['/courses/boston', '/tools/plan', '/courses/boston']), paths);
}

// "Tables" under a page's lead figure takes the reader to the fold at the page's foot on the first click: until December
// 23, 2026 the fold opened far below and the page did not move until a second click (components/viz/TablesRow.client.tsx).
async function tablesRow(h) {
  const run = await h.run('the Tables row', PHONE);
  const page = await run.newPage();
  for (const route of ['/stories/courses', '/finish-times', '/slowdown', '/stories/who-holds-pace']) {
    await page.goto(SITE + route, { waitUntil: 'load' });
    await page.waitForTimeout(800);
    const row = page.locator('main a.frame-act', { hasText: /^Tables?/ }).first();
    await row.scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => scrollY);
    await row.click();
    await page.waitForTimeout(1000);
    const after = await page.evaluate(() => {
      const fold = document.getElementById('all-numbers') || document.getElementById('tables');
      const el = fold && (fold.querySelector('summary') || fold);
      return { y: scrollY, top: el ? el.getBoundingClientRect().top : null, open: !!fold && fold.open !== false, focus: !!fold && fold.contains(document.activeElement) };
    });
    h.check(`${route}: the first click on "Tables" scrolls to the open tables and focuses them`, after.y > before && after.open && after.focus && after.top > -2 && after.top < 700, { before, ...after });
  }
  await run.close();
}

// The Menu's Open data (components/SiteNav.tsx) goes to How we know's Downloads: from another page, and from
// /methodology itself, where no path changes and the menu closes on the click (components/MenuSheet.tsx). Followed by
// keyboard, the focus stays with Downloads, so the next Tab is a link inside it, not the top of the page; and the
// hand-off is used up, so opening the menu again and pressing Escape returns the focus to the Menu button.
async function menuOpenData(h) {
  const run = await h.run('the Menu\'s Open data', PHONE);
  const page = await run.newPage();
  const toggle = page.locator('.site-header .nav-toggle');
  const openByKey = async () => {
    await toggle.focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('#site-sheet.is-open'));
    await page.waitForTimeout(500);
  };
  const follow = async () => {
    await openByKey();
    await page.locator('#site-sheet .nav-more a[href="/methodology#downloads"]').focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => location.pathname === '/methodology' && location.hash === '#downloads', null, { timeout: 15000 });
    await page.waitForTimeout(1200);
    const state = await page.evaluate(() => {
      const target = document.getElementById('downloads'), top = target ? Math.round(target.getBoundingClientRect().top) : null;
      return { open: !!document.querySelector('#site-sheet.is-open'), expanded: document.querySelector('.site-header .nav-toggle').getAttribute('aria-expanded'),
        locked: document.documentElement.classList.contains('has-sheet-open'), top, inView: top !== null && top >= 0 && top < innerHeight,
        focus: !!target && target.contains(document.activeElement) };
    });
    await page.keyboard.press('Tab');
    state.tab = await page.evaluate(() => { const a = document.activeElement; return { inside: !!a && !!a.closest('#downloads'), tag: a && a.tagName }; });
    // The hand-off is spent: the next close returns the focus to the Menu button.
    await openByKey();
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#site-sheet.is-open'));
    await page.waitForTimeout(400);
    state.escape = await page.evaluate(() => !!document.activeElement && document.activeElement.matches('.site-header .nav-toggle'));
    return state;
  };
  const fine = s => !s.open && s.expanded === 'false' && !s.locked && s.inView && s.focus && s.tab.inside && s.escape;
  await page.goto(SITE + '/about', { waitUntil: 'load' });
  await page.waitForTimeout(800);
  const fromAbout = await follow();
  h.check('from /about, Open data opens How we know at Downloads, closes the menu and leaves the focus in Downloads; a later close returns it to the Menu button', fine(fromAbout), fromAbout);
  // The same page without its #downloads (the address alone: no navigation, no page view), so the hash change is waited for.
  await page.evaluate(() => { history.replaceState(history.state, '', location.pathname); scrollTo(0, 0); });
  await page.waitForTimeout(400);
  const onPage = await follow();
  h.check('on /methodology, Open data closes the menu, shows Downloads and leaves the focus there (no path changes); a later close returns it to the Menu button', fine(onPage), onPage);
  await run.close();
  const paths = run.events().filter(({ e }) => e.event === '$pageview').map(({ e }) => e.properties.$pathname);
  h.check('page views: /about, then /methodology once', JSON.stringify(paths) === JSON.stringify(['/about', '/methodology']), paths);
}

// The open Menu is one entry in the tab's history (components/SiteHeader.tsx), so a phone's Back button closes the sheet
// and stays on the page (added December 18, 2026: before, Back with the menu open left the page). A link followed from
// the menu takes that entry's place, so the Back after it goes to the page before. On an address with a #section, Back
// closes the menu without jumping to that section again. The menu's own entry sends no page view.
async function menuBack(h) {
  const run = await h.run('the Menu and the Back button', PHONE);
  const page = await run.newPage();
  // Pressed at its place on the screen: a locator's click first scrolls the page to the sticky header's place in the
  // document (the top), which would hide what this job measures (the scroll kept).
  const open = async () => {
    const box = await page.locator('.site-header .nav-toggle').boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForFunction(() => document.querySelector('#site-sheet.is-open'));
    await page.waitForTimeout(500);
  };
  const state = () => page.evaluate(() => ({ path: location.pathname, hash: location.hash, y: Math.round(scrollY), open: !!document.querySelector('#site-sheet.is-open'),
    dialog: document.querySelector('#site-sheet').getAttribute('role'), inert: document.querySelector('main').hasAttribute('inert'), locked: document.documentElement.classList.contains('has-sheet-open'),
    focus: document.activeElement ? (document.activeElement.className || document.activeElement.tagName) : null, entry: !!(history.state && history.state.paceNotesMenu) }));
  await page.goto(SITE + '/research', { waitUntil: 'load' });
  await page.waitForTimeout(800);
  await open();
  await page.locator('#site-menu a[href="/tools"]').click();
  await page.waitForURL(url => new URL(url).pathname === '/tools');
  await page.waitForTimeout(800);
  await page.evaluate(() => scrollTo(0, 500)); await page.waitForTimeout(300);
  await page.evaluate(() => scrollTo(0, 380)); await page.waitForTimeout(500);
  await open();
  const shown = await state();
  h.check('the open Menu is a dialog with the focus on Close, the page behind inert and its scroll locked', shown.open && shown.dialog === 'dialog' && shown.inert && shown.locked && /menu-close/.test(shown.focus) && shown.entry, shown);
  await page.goBack(); await page.waitForTimeout(700);
  const closed = await state();
  h.check('Back closes the Menu and stays on the page, where it was scrolled, with the focus on the Menu button', !closed.open && closed.path === '/tools' && Math.abs(closed.y - 380) <= 2 && !closed.inert && !closed.locked && /nav-toggle/.test(closed.focus) && !closed.entry, closed);
  await page.goBack(); await page.waitForTimeout(900);
  const before = await state();
  h.check('the next Back goes to the page before (a followed link took the Menu\'s entry)', before.path === '/research' && !before.open, before);
  await page.goto(SITE + '/methodology#downloads', { waitUntil: 'load' });
  await page.waitForTimeout(900);
  await page.evaluate(() => scrollTo(0, 300)); await page.waitForTimeout(400);
  await open();
  await page.goBack(); await page.waitForTimeout(800);
  const hashed = await state();
  h.check('on an address with a #section, Back closes the Menu and the page stays where it was', !hashed.open && hashed.hash === '#downloads' && Math.abs(hashed.y - 300) <= 2 && !hashed.inert, hashed);
  await run.close();
  const paths = run.events().filter(({ e }) => e.event === '$pageview').map(({ e }) => e.properties.$pathname);
  h.check('page views: /research, /tools, /research, /methodology (none for the Menu\'s entry)', JSON.stringify(paths) === JSON.stringify(['/research', '/tools', '/research', '/methodology']), paths);
}

// A /methodology topic two folds deep (#story-half-to-full inside Stories, #tools-predictor inside Tools), followed from
// a page's own link client-side, on a phone: MethodsHash opens both folds without their opening animation and, two
// animation frames later, brings the topic's summary under the header. Chromium ignores a scroll into a fold still drawn
// shut (a fold grows from 0 px over its animation), so these had opened but stayed 1,100 to 5,500 px below the screen
// (post-merge review, round 6, October 31, 2026; the animation found November 4, 2026).
async function methodsDeepLink(h) {
  const run = await h.run('a methods link two folds deep', PHONE);
  const page = await run.newPage();
  for (const [from, href] of [['/stories/half-to-full', '/methodology#story-half-to-full'], ['/tools/predictor?d=half&t=1:45:00', '/methodology#tools-predictor']]) {
    await page.goto(SITE + from, { waitUntil: 'load' });
    await page.waitForTimeout(800);
    // The story's link sits in its All numbers fold: open the folds around it, as a reader would.
    await page.evaluate((href) => {
      const a = document.querySelector(`a[href="${href}"]`);
      for (let d = a && a.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) d.open = true;
    }, href);
    const link = page.locator(`a[href="${href}"]`).first();
    await link.scrollIntoViewIfNeeded();
    await link.click();
    const id = href.split('#')[1];
    await page.waitForFunction((id) => location.pathname === '/methodology' && location.hash === `#${id}`, id, { timeout: 15000 });
    await page.waitForTimeout(1200);
    const state = await page.evaluate((id) => {
      const el = document.getElementById(id);
      const summary = el && (el.matches('details') ? el.querySelector(':scope > summary') : el);
      const r = summary ? summary.getBoundingClientRect() : null;
      const folds = [];
      for (let n = el; n; n = n.parentElement) if (n.tagName === 'DETAILS') folds.push(n.open);
      return { top: r && Math.round(r.top), header: Math.round(document.querySelector('.site-header').getBoundingClientRect().bottom), vh: innerHeight, folds };
    }, id);
    h.check(`from ${from}, ${href} opens both folds around it and shows the topic just under the header`,
      state.folds.length >= 2 && state.folds.every(Boolean) && state.top !== null && state.top >= state.header - 1 && state.top < state.vh / 2, state);
  }
  // From a link on the page itself, where the browser opens the folds before the page hears of it (December 24, 2026).
  await page.goto(SITE + '/methodology#totals', { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  await page.locator('#totals a[href="#tools-data"], details:has(#totals) a[href="#tools-data"]').first().click();
  await page.waitForTimeout(1200);
  const at = await page.evaluate(() => ({ hash: location.hash, top: Math.round(document.getElementById('tools-data').getBoundingClientRect().top), vh: innerHeight }));
  h.check('on /methodology, "what each tool counts" in #totals shows #tools-data near the top of the screen', at.hash === '#tools-data' && at.top >= 0 && at.top < at.vh / 2, at);
  await run.close();
}

module.exports = {
  id: 'S1',
  title: 'Browsing: home, story, the five main links, an analysis, privacy; the home page\'s first screen and form; the units switch; Back to a course page; every goal tool\'s goal retyped; Compare your finish at its foot',
  jobs: ({ quick }) => [
    { name: 'desktop', weight: 34, run: h => browse(h, DESKTOP) },
    ...(quick ? [] : [{ name: 'phone', weight: 34, run: h => browse(h, PHONE) }]),
    { name: 'home first screen', weight: 6, run: firstScreen },
    { name: 'home at 200% zoom', weight: 5, run: zoomed },
    ...(quick ? [] : [{ name: 'home form', weight: 16, run: homeForm }]),
    { name: 'keypad colon', weight: 8, run: keypad },
    { name: 'units switch', weight: 12, run: unitSwitch },
    { name: 'units a link names', weight: 8, run: linkedUnits },
    { name: 'units a place starts with', weight: 8, run: placeUnits },
    { name: 'course page Back', weight: 8, run: h => courseBack(h, PHONE) },
    { name: 'Tables row', weight: 6, run: tablesRow },
    { name: 'Menu Open data', weight: 8, run: menuOpenData },
    { name: 'Menu Back', weight: 8, run: menuBack },
    { name: 'methods link two folds deep', weight: 6, run: methodsDeepLink },
    { name: 'goal retype', weight: 8, run: goalRetype },
    { name: 'compare at the foot', weight: 6, run: compareFoot },
    { name: 'plan columns', weight: 8, run: planColumns },
  ],
};
