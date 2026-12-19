#!/usr/bin/env node
'use strict';
// Checks the site menu's words and counts (lib/menu.ts, components/SiteNav.tsx; the site-ten spec, section 9).
//
//   1. Each figure in a menu hint is recounted here from the files, without lib/menu.ts: the finishes from the insights
//      manifest (analysis_n), the races from the race directory's pages.json, the chapters from the ids chapter-NN in
//      lib/chapters.ts, the charts from the catalog (and one data file per chart) and the tools from the registry (and
//      one folder under app/tools per tool). menuHints() must give exactly those words.
//   2. The five places and the six smaller links, in order, with the words the spec gives; none is a primary (orange)
//      link, and every href is a page the site builds (with the export).
//   3. With the export (out/, or --out <folder>; --html requires it): every built page carries that menu once, with the
//      recounted hints, the Menu button and the credit worded as the site words it.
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
const finishes = json('public/data/insights/manifest.json').analysis_n;
const races = json('public/data/races/pages.json').pages.length;
const chapters = new Set(fs.readFileSync(path.join(root, 'lib/chapters.ts'), 'utf8').match(/id: 'chapter-\d\d'/g) ?? []).size;
const catalog = json('lib/charts/catalog.json');
const charts = catalog.length;
const tools = (fs.readFileSync(path.join(root, 'lib/tools/registry.ts'), 'utf8').match(/^\s*\{ slug: '[a-z-]+'/gm) ?? []).length;
check(Number.isInteger(finishes) && finishes > 0, `the insights manifest's analysis_n is ${finishes}`);
check(races > 0 && chapters > 0 && charts > 0 && tools > 0, `a count is zero: ${JSON.stringify({ races, chapters, charts, tools })}`);
// The second source of each count that has one: a data file per chart, a folder per tool.
const chartFiles = catalog.filter((c) => fs.existsSync(path.join(root, 'public/data/charts', `${c.slug}.json`))).length;
check(chartFiles === charts, `the catalog lists ${charts} charts but ${chartFiles} have a data file in public/data/charts`);
const { TOOLS } = require(path.join(root, 'lib/tools/registry.ts'));
const toolFolders = TOOLS.filter((t) => fs.existsSync(path.join(root, 'app/tools', t.slug))).length;
check(TOOLS.length === tools && toolFolders === tools, `the registry reads as ${tools} tools, holds ${TOOLS.length}, and ${toolFolders} have a folder in app/tools`);

const EXPECTED = {
  plan: 'Splits and a pace card',
  runners: `${count(finishes)} finishes`,
  courses: `${count(races)} races`,
  research: `${count(chapters)} chapters, ${count(charts)} charts`,
  tools: `${count(tools)} calculators`,
};
const hints = require(path.join(root, 'lib/menu.ts')).menuHints();
check(JSON.stringify(hints) === JSON.stringify(EXPECTED), `menuHints() gives ${JSON.stringify(hints)}; the files give ${JSON.stringify(EXPECTED)}`);

// ---------- 2. The links ----------
const MAIN = [['plan', '/tools/plan', 'Plan a race'], ['runners', '/runners', 'Find a runner'], ['courses', '/courses', 'Courses'], ['research', '/research', 'Research'], ['tools', '/tools', 'Tools']];
// December 19, 2026: "Compare your finish" opens its own page (/tools/compare, the site-ten spec, section 8); until it was built the link went to /finish-times.
const MORE = [['/tools/compare', 'Compare your finish'], ['/half', 'Half marathon'], ['/about', 'About'], ['/methodology', 'Methods & sources'], ['/methodology#downloads', 'Open data'], ['/privacy', 'Privacy']];
const nav = fs.readFileSync(path.join(root, 'components/SiteNav.tsx'), 'utf8');
const places = [...nav.matchAll(/\{ place: '([a-z]+)', href: '([^']+)', label: '([^']+)' \}/g)].map((m) => [m[1], m[2], m[3]]);
const more = [...nav.matchAll(/^\s*\{ href: '([^']+)', label: '([^']+)' \},$/gm)].map((m) => [m[1], m[2]]);
check(JSON.stringify(places) === JSON.stringify(MAIN), `the five places are ${JSON.stringify(places)}`);
check(JSON.stringify(more) === JSON.stringify(MORE), `the smaller links are ${JSON.stringify(more)}`);
check(!/nav-primary|btn-primary/.test(nav + fs.readFileSync(path.join(root, 'components/SiteHeader.tsx'), 'utf8') + fs.readFileSync(path.join(root, 'components/MenuSheet.tsx'), 'utf8')), 'the header or the menu holds a primary (orange) control');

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
    if (!/<button type="button" class="nav-toggle"[^>]*aria-haspopup="dialog"[^>]*aria-expanded="false"[^>]*>/.test(html)) check(false, `${rel}: no Menu button`);
    if (!html.includes('<span class="header-credit">by Andrew Kam</span>') || !html.includes('<p class="menu-by">Pace Notes, by Andrew Kam. Free, nothing to sign up for.</p>')) check(false, `${rel}: the credit is not worded as the site words it`);
    if (/chapters-toggle|site-chapters|nav-primary/.test(html)) check(false, `${rel}: the Chapters drawer or the orange header link is back`);
  }
  check(pages > 100, `only ${pages} built pages carry the header`);
} else check(!requireHtml, `--html needs the export in ${OUT}`);

if (failures.length) {
  console.error(`verify-menu: ${failures.length} problem(s)`);
  for (const f of failures.slice(0, 8)) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`verify-menu: the menu's hints match a recount from the files (${EXPECTED.runners}; ${EXPECTED.courses}; ${EXPECTED.research}; ${EXPECTED.tools}); five places and six smaller links in order${pages ? `; ${count(pages)} built pages carry that menu once` : '; no export to read (run after a build to check the pages)'}`);
