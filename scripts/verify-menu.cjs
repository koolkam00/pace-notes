#!/usr/bin/env node
'use strict';
// Checks the site menu's words and counts (lib/menu.ts, lib/menu-places.ts, components/SiteNav.tsx; the site-ten spec, section 9).
//
//   1. Each figure in a menu hint is recounted here from the files, without lib/menu.ts: the marathons from the rows of the race directory, the chapters from the ids chapter-NN in
//      lib/chapters.ts, the charts from the catalog (and one data file per chart) and the tools from the registry (and
//      one folder under app/tools per tool). menuHints() must give exactly those words. A hint counts what its page
//      lists, in a runner's noun (December 22, 2026; "race pages" until then): "marathons" for the list /courses searches (December 23, 2026, review round 5; "races" for those with a page until then), and "tools" for the
//      rows of /tools (the registered tools whose data file is in the verified manifest, plus "Compare your finish",
//      the two pace charts and the goal pages, which have a page under app/tools but no registry entry).
//   2. The five places and the six smaller links, in order, with the words the spec gives; none is a primary (orange)
//      link, and every href is a page the site builds (with the export).
//      The footer is the same six and "Request an analysis", in one list (December 22, 2026: it had four links of its own,
//      and a wide screen, which has no menu, named neither the half, the comparison nor the data). menu.css hides the
//      three the menu leads with under 1000 px, and footer.css marks the current page as the menu does.
//   3. With the export (out/, or --out <folder>; --html requires it): every built page carries that menu once, with the
//      recounted hints, the Menu button and the credit worded as the site words it; and each count is the one its
//      page shows: /courses opens on a search of that many marathons, /tools lists that many rows, and the home
//      page's Courses row gives the same figure and noun. None of the five places opens on a chapter's number.
//   4. The way to @run_with_kam on Instagram (components/FollowRow.tsx; the owner's decision of December 26, 2026): the
//      first line of every page's footer and, once more, a row after the findings of /half and /stories/half-to-full, in
//      the decision's words and with the account's web address in the page itself; and the address a tap takes instead
//      in Instagram's own browser, on an iPhone and on Android, and in no other browser (lib/follow.ts).
//
// Usage: node scripts/verify-menu.cjs [--html] [--out <folder>]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const requireHtml = args.includes('--html');
const outArg = args.indexOf('--out');
const OUT = path.resolve(root, outArg >= 0 ? args[outArg + 1] : 'out');
assert.ok(args.every((a, i) => ['--html', '--out'].includes(a) || args[i - 1] === '--out'), 'Usage: node scripts/verify-menu.cjs [--html] [--out <folder>]');
process.chdir(root);

for (const extension of ['.ts', '.tsx']) require.extensions[extension] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, resolveJsonModule: true, jsx: ts.JsxEmit.ReactJSX },
}).outputText, filename);
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  return resolveFilename.call(this, request.startsWith('@/') ? path.join(root, request.slice(2)) : request, ...rest);
};

const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };
const json = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const count = (n) => n.toLocaleString('en-US');

// ---------- 1. The counts, from the files ----------
// December 23, 2026 (review round 5): the Courses hint is every marathon of the directory, the number the search on
// /courses opens with. It was the races with a page (63), which /courses never shows; those are still recounted below
// against the page's links and lists.
const marathons = json('public/data/races/directory.json').races.length;
const races = json('public/data/races/pages.json').pages.length;
const chapters = new Set(fs.readFileSync(path.join(root, 'lib/chapters.ts'), 'utf8').match(/id: 'chapter-\d\d'/g) ?? []).size;
const catalog = json('lib/charts/catalog.json');
const charts = catalog.length;
const tools = (fs.readFileSync(path.join(root, 'lib/tools/registry.ts'), 'utf8').match(/^\s*\{ slug: '[a-z-]+'/gm) ?? []).length;
check(marathons >= races && races > 0 && chapters > 0 && charts > 0 && tools > 0, `a count is zero: ${JSON.stringify({ marathons, races, chapters, charts, tools })}`);
// The second source of each count that has one: a data file per chart, a folder per tool.
const chartFiles = catalog.filter((c) => fs.existsSync(path.join(root, 'public/data/charts', `${c.slug}.json`))).length;
check(chartFiles === charts, `the catalog lists ${charts} charts but ${chartFiles} have a data file in public/data/charts`);
const { TOOLS } = require(path.join(root, 'lib/tools/registry.ts'));
const toolFolders = TOOLS.filter((t) => fs.existsSync(path.join(root, 'app/tools', t.slug))).length;
check(TOOLS.length === tools && toolFolders === tools, `the registry reads as ${tools} tools, holds ${TOOLS.length}, and ${toolFolders} have a folder in app/tools`);

// The rows of /tools, without lib/index/rows.ts: a registered tool shows when it reads no data file or its file is in
// the verified manifest; the pages beside the registry are named here and must exist. December 21, 2026: four, not three,
// since /tools lists "Pace for one goal" (the goal pages) as a row of the same shape instead of a strip under the list.
const manifestFiles = json('public/data/insights/manifest.json').files;
const BESIDE = ['compare', 'marathon-pace-chart', 'half-marathon-pace-chart', 'marathon-pace/[goal]'];
for (const slug of BESIDE) check(fs.existsSync(path.join(root, 'app/tools', slug, 'page.tsx')) && !TOOLS.some((t) => t.slug === slug), `app/tools/${slug} is not a page beside the registry`);
const toolRows = TOOLS.filter((t) => !t.file || manifestFiles[t.file]).length + BESIDE.length;

const EXPECTED = {
  plan: 'Splits and a pace card',
  // December 23, 2026: words, not a figure. The hint was the marathon analyses' finish count, but /runners searches half
  // marathons and uncounted editions too, so the number counted something its page does not list.
  // Later the same day (review round 5): "Search by name"; "Search results by name" broke the row in two at 360 px.
  runners: 'Search by name',
  courses: `${count(marathons)} marathons`,
  research: `${count(chapters)} chapters, ${count(charts)} charts`,
  tools: `${count(toolRows)} tools`,
};
const hints = require(path.join(root, 'lib/menu.ts')).menuHints();
check(JSON.stringify(hints) === JSON.stringify(EXPECTED), `menuHints() gives ${JSON.stringify(hints)}; the files give ${JSON.stringify(EXPECTED)}`);

// ---------- 2. The links ----------
const MAIN = [['plan', '/tools/plan', 'Plan a race'], ['runners', '/runners', 'Find a runner'], ['courses', '/courses', 'Courses'], ['research', '/research', 'Research'], ['tools', '/tools', 'Tools']];
// December 19, 2026: "Compare your finish" opens its own page (/tools/compare, the site-ten spec, section 8); until it was built the link went to /finish-times.
// December 19, 2026: the methods page has one name, "How we know" (its H1, the footer, the tool doors and /about); the menu said "Methods & sources".
const MORE = [['/tools/compare', 'Compare your finish'], ['/half', 'Half marathon'], ['/about', 'About'], ['/methodology', 'How we know'], ['/methodology#downloads', 'Open data'], ['/privacy', 'Privacy']];
const FOOT = [...MORE, ['/request-analysis', 'Request an analysis']];
const HIDDEN_NARROW = ['/tools/compare', '/half', '/methodology#downloads'];
const nav = fs.readFileSync(path.join(root, 'components/SiteNav.tsx'), 'utf8');
const places = [...fs.readFileSync(path.join(root, 'lib/menu-places.ts'), 'utf8').matchAll(/\{ place: '([a-z]+)', href: '([^']+)', label: '([^']+)' \}/g)].map((m) => [m[1], m[2], m[3]]);
const more = [...fs.readFileSync(path.join(root, 'lib/menu-places.ts'), 'utf8').matchAll(/^\s*\{ href: '([^']+)', label: '([^']+)' \},$/gm)].map((m) => [m[1], m[2]]);
check(JSON.stringify(places) === JSON.stringify(MAIN), `the five places are ${JSON.stringify(places)}`);
check(JSON.stringify(more) === JSON.stringify(MORE), `the smaller links are ${JSON.stringify(more)}`);
check(!/nav-primary|btn-primary/.test(nav + fs.readFileSync(path.join(root, 'components/SiteHeader.tsx'), 'utf8') + fs.readFileSync(path.join(root, 'components/MenuSheet.tsx'), 'utf8')), 'the header or the menu holds a primary (orange) control');

const footerCss = fs.readFileSync(path.join(root, 'app/styles/components/footer.css'), 'utf8');
const narrow = /@media \(max-width: 999\.98px\) \{ \.site-footer-links a:is\(([^)]*)\) \{ display: none; \} \}/.exec(fs.readFileSync(path.join(root, 'app/styles/components/menu.css'), 'utf8'));
const hidden = narrow ? FOOT.filter(([href]) => narrow[1].split(', ').some((sel) => { const m = /^\[href([\^*])="([^"]+)"\]$/.exec(sel); return m && (m[1] === '^' ? href.startsWith(m[2]) : href.includes(m[2])); })).map(([href]) => href) : [];
check(JSON.stringify(hidden) === JSON.stringify(HIDDEN_NARROW), `under 1000 px the footer hides ${JSON.stringify(hidden)}, not the three links the menu carries`);
check(/\.site-footer-links a\[aria-current\] \{[^}]*text-decoration: underline/.test(footerCss), 'the footer does not mark the current page');

// ---------- The way to Instagram (4, read in the built pages below) ----------
const FOLLOW = ['https://www.instagram.com/run_with_kam/', 'New marathon math every week', '@run_with_kam on Instagram', 'Follow'].join('|');
const FOLLOW_PAGES = ['half.html', 'stories/half-to-full.html'];
const { appAddress } = require(path.join(root, 'lib/follow.ts'));
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)', ANDROID = 'Mozilla/5.0 (Linux; Android 16; Pixel 9 Pro Build/BP3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36';
for (const [browser, agent, address] of [
  ['Instagram on an iPhone', `${IPHONE} Mobile/15E148 Instagram 360.0.0.30.109 (iPhone15,2; iOS 18_1; en_US; en; scale=3.00; 1179x2556; 0)`, 'instagram://user?username=run_with_kam'],
  ['Instagram on Android', `${ANDROID} Instagram 402.0.0.30.85 Android (36/16; 480dpi; 1080x2142; Google; Pixel 9 Pro; caiman; caiman; en_US; 812345678)`, 'intent://www.instagram.com/run_with_kam/#Intent;scheme=https;package=com.instagram.android;action=android.intent.action.VIEW;S.browser_fallback_url=https%3A%2F%2Fwww.instagram.com%2Frun_with_kam%2F;end'],
  ['Safari', `${IPHONE} Version/18.1 Mobile/15E148 Safari/604.1`, null],
  ['another app on Android', ANDROID, null],
  ['Facebook', `${IPHONE} Mobile/15E148 [FBAN/FBIOS;FBAV/520.0]`, null],
]) check(appAddress(agent) === address, `a tap on Follow in ${browser} takes ${appAddress(agent)}, not ${address}`);

// ---------- 3. The built pages ----------
const text = (html) => html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#x27;/g, '\'');
let pages = 0;
if (fs.existsSync(OUT)) {
  const files = [];
  const walk = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { if (e.isDirectory()) { if (!['_next', 'data', 'fonts', 'og', 'icons'].includes(e.name)) walk(path.join(dir, e.name)); } else if (e.name.endsWith('.html')) files.push(path.join(dir, e.name)); } };
  walk(OUT);
  const built = (href) => { const p = href.split('#')[0]; return fs.existsSync(path.join(OUT, `${p === '/' ? '/index' : p}.html`)); };
  for (const [, href] of MAIN) check(built(href), `${href} is not a built page`);
  for (const [href] of MORE) check(built(href), `${href} is not a built page`);
  for (const file of FOLLOW_PAGES) check(fs.existsSync(path.join(OUT, file)), `${file} is not a built page`);
  const wantMain = MAIN.map(([place, href, label]) => `${href}|${label}|${EXPECTED[place]}`).join('\n');
  const wantMore = MORE.map(([href, label]) => `${href}|${label}`).join('\n');
  for (const file of files) {
    const html = fs.readFileSync(file, 'utf8');
    const rel = path.relative(OUT, file);
    // A page with no header at all (an error shell) has no menu to check.
    if (!html.includes('class="site-header"')) continue;
    pages++;
    const menus = html.match(/<nav id="site-menu"[^>]*>.*?<\/nav>/gs) ?? [];
    if (menus.length !== 1) { check(false, `${rel}: ${menus.length} menus`); continue; }
    const gotMain = [...menus[0].matchAll(/<a [^>]*href="([^"]+)"[^>]*><span class="nav-name">(.*?)<\/span><span class="nav-hint">(.*?)<\/span><\/a>/g)].map((m) => `${m[1]}|${text(m[2])}|${text(m[3])}`).join('\n');
    if (gotMain !== wantMain) check(false, `${rel}: the menu's five rows read\n${gotMain}\nnot\n${wantMain}`);
    const moreNav = (html.match(/<nav aria-label="More" class="nav-more">.*?<\/nav>/s) ?? [''])[0];
    const gotMore = [...moreNav.matchAll(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/g)].map((m) => `${m[1]}|${text(m[2])}`).join('\n');
    if (gotMore !== wantMore) check(false, `${rel}: the menu's smaller links read\n${gotMore}`);
    const foot = (html.match(/<nav aria-label="About Pace Notes" class="site-footer-links">.*?<\/nav>/s) ?? [''])[0];
    const gotFoot = [...foot.matchAll(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/g)].map((m) => `${m[1]}|${text(m[2])}`).join('\n');
    if (gotFoot !== FOOT.map((l) => l.join('|')).join('\n')) check(false, `${rel}: the footer's links read\n${gotFoot}`);
    const current = [...foot.matchAll(/<a [^>]*aria-current="page"[^>]*>(.*?)<\/a>/g)].map((m) => text(m[1])).join(', ');
    const own = FOOT.find(([href]) => `${href.slice(1)}.html` === rel.replace(/\\/g, '/'));
    if (current !== (own ? own[1] : '')) check(false, `${rel}: the footer marks "${current}" as the current page, not "${own ? own[1] : ''}"`);
    const footAt = html.indexOf('<footer class="site-footer">');
    const follows = [...html.matchAll(/<div class="follow( is-ruled)?"><a href="([^"]*)" class="follow-row"><span class="follow-row-title">([^<]*)<\/span><span class="follow-row-line">([^<]*)<\/span><span class="follow-row-go">([^<]*)<\/span><\/a><p class="follow-note" role="status"><\/p><\/div>/g)];
    const gotFollows = follows.map((m) => `${m.index < footAt ? 'page' : 'footer'}${m[1] ? ', ruled' : ''}: ${m.slice(2).join('|')}`).join('\n');
    const wantFollows = [...(FOLLOW_PAGES.includes(rel.replace(/\\/g, '/')) ? [`page, ruled: ${FOLLOW}`] : []), `footer: ${FOLLOW}`].join('\n');
    if (gotFollows !== wantFollows) check(false, `${rel}: the way to Instagram reads\n${gotFollows}\nnot\n${wantFollows}`);
    if (!html.startsWith('<footer class="site-footer"><div class="container"><div class="follow">', footAt)) check(false, `${rel}: the footer does not open on the way to Instagram`);
    if (!/<button type="button" class="nav-toggle"[^>]*aria-haspopup="dialog"[^>]*aria-expanded="false"[^>]*>/.test(html)) check(false, `${rel}: no Menu button`);
    if (!html.includes('<span class="header-credit">by Andrew Kam</span>') || !html.includes('<p class="menu-by">Pace Notes, by Andrew Kam. Free, nothing to sign up for.</p>')) check(false, `${rel}: the credit is not worded as the site words it`);
    if (/chapters-toggle|site-chapters|nav-primary/.test(html)) check(false, `${rel}: the Chapters drawer or the orange header link is back`);
  }
  check(pages > 100, `only ${pages} built pages carry the header`);
  // Each count against the page it points to (two numbers for one thing on consecutive screens was a review finding).
  const mainOf = (file) => { const html = fs.readFileSync(path.join(OUT, file), 'utf8'); return html.slice(html.indexOf('<main'), html.indexOf('</main>')); };
  const courseLinks = new Set([...mainOf('courses.html').matchAll(/href="\/courses\/([a-z0-9-]+)"/g)].map((m) => m[1]));
  check(courseLinks.size === races, `/courses links to ${courseLinks.size} race pages; the race list has ${races}`);
  const box = (mainOf('courses.html').match(/placeholder="Search ([\d,]+ marathons)"/) ?? [])[1];
  check(box === EXPECTED.courses, `/courses opens on a search of "${box}"; the menu says "${EXPECTED.courses}"`);
  // December 22, 2026: the dek says what a race page shows; the two lists' headings carry the counts, and they add up to the races with a page.
  const lists = [...mainOf('courses.html').matchAll(/<h2[^>]*class="courses-h2"[^>]*>(\d+)(?:<!-- -->)? (?:races with pace at every 5K|more races with finish times)<\/h2>/g)].map((m) => Number(m[1]));
  // The races whose page has no finish time are links under "Every marathon", outside the two lists (December 22, 2026).
  const without = (mainOf('courses.html').match(/data-course-list=/g) ?? []).length;
  check(lists.length === 2 && lists[0] + lists[1] + without === races, `/courses heads its two lists of race pages ${lists.join(' and ')}, and links ${without} more; the race list has ${races} pages`);
  // None of the five places opens on a chapter's number, in its rail or over its H1 (December 21, 2026).
  for (const [, href] of MAIN) {
    const top = mainOf(`${href.slice(1)}.html`).split('</h1>')[0].replace(/<script.*?<\/script>/gs, ''); // what is on the screen, not the structured data
    check(!/marker-badge|Chapter (<!-- -->)?\d/.test(top), `${href} opens on a chapter's number, above or beside its H1`);
  }
  const rowsBuilt = (mainOf('tools.html').match(/data-index-row="/g) ?? []).length;
  check(rowsBuilt === toolRows, `/tools lists ${rowsBuilt} rows; the menu says ${toolRows} tools`);
  const homeRow = (mainOf('index.html').match(/<a [^>]*href="\/courses"[^>]*class="home-row"[^>]*>.*?<\/a>/s) ?? mainOf('index.html').match(/<a [^>]*class="home-row"[^>]*href="\/courses"[^>]*>.*?<\/a>/s) ?? [''])[0];
  check(/<b>([^<]*)<\/b><span>([^<]*)<\/span>/.test(homeRow) && `${RegExp.$1} ${RegExp.$2}` === EXPECTED.courses, `the home page's Courses row reads "${RegExp.$1} ${RegExp.$2}", not "${EXPECTED.courses}"`);
} else check(!requireHtml, `--html needs the export in ${OUT}`);

if (failures.length) {
  console.error(`verify-menu: ${failures.length} problem(s)`);
  for (const f of failures.slice(0, 8)) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`verify-menu: the menu's hints match a recount from the files (${EXPECTED.runners}; ${EXPECTED.courses}; ${EXPECTED.research}; ${EXPECTED.tools}); five places, six smaller links and the footer's seven in order${pages ? `; ${count(pages)} built pages carry that menu once and open their footer on the way to Instagram` : '; no export to read (run after a build to check the pages)'}`);
