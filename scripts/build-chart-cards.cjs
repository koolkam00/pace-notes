#!/usr/bin/env node
// The share cards, drawn in Chromium from the same components and data the pages use, and checked without a browser.
//
// Since December 19, 2026 the cards are in the site-ten design (docs/design/site-ten/SPEC.md section 6;
// scripts/share/cards.cjs, lib/share-card.ts, components/share/ShareCard.tsx): night ground, the figure in the night
// signal, the serif sentence that completes it, the page's drawing with its direct labels, and a foot with the mark
// and the page's address. Three sets:
//   (default)       the Top 100 charts: public/og/charts/<n>.png (1200 x 630, the page's og:image and twitter:image)
//                   and public/charts/cards/<n>.png (1080 x 1350, the page's "Save image")
//   --set stories   public/og/stories/<slug>.png and public/share/stories/<slug>.png
//   --set courses   public/og/courses/<slug>.png and public/share/courses/<slug>.png (the route with its elevation
//                   profile where the course has a route)
// Each PNG carries a stamp: the hash of everything it was drawn from (its model, read from the data, and the code,
// styles and fonts). `--check` needs no browser: it recomputes the stamps and fails on a missing, changed, oversized
// or orphaned card, so a served image never shows numbers the adopted release does not.
// `--captions` writes docs/CHARTS_INSTAGRAM.md, a caption per chart for the series.
//
// A card whose reading's guard does not hold on the published values is withdrawn (AGENTS rule 13): none is drawn, a
// run removes the images it had, `--check` reports a leftover image, the page links none and `--captions` writes no
// caption for it.
//
// `--set half` works on the four unnumbered "From the half" cards (scripts/half/card-images.cjs), which keep the
// earlier card (components/charts/ChartCard.tsx, 400 x 500 CSS px at a scale of 2.7) and its stamp scheme, in
// public/charts/cards/half-<…>.png. Each set checks only its own files.
//
//   node scripts/build-chart-cards.cjs [--set half|stories|courses] [--check] [--force] [--only 12|slug] [--captions]
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), Module = require('node:module');
const { createHash } = require('node:crypto');
const { stampPng, readPng } = require('./lib/png-stamp.cjs');

const ROOT = path.resolve(__dirname, '..');
process.chdir(ROOT); // lib/charts-server.ts reads public/data from the working directory.
const OUT = path.join(ROOT, 'public/charts/cards');
const KEY = 'pace-notes-chart';
const CSS_W = 400, CSS_H = 500, SCALE = 2.7, WIDTH = 1080, HEIGHT = 1350, MAX_BYTES = 260 * 1024;
const sha = (text) => createHash('sha256').update(text).digest('hex');

const ts = require('typescript');
for (const ext of ['.ts', '.tsx']) require.extensions[ext] = (m, f) => m._compile(ts.transpileModule(fs.readFileSync(f, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX, resolveJsonModule: true },
}).outputText, f);
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) { return resolveFilename.call(this, request.startsWith('@/') ? path.join(ROOT, request.slice(2)) : request, ...rest); };

const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const ChartCard = require('../components/charts/ChartCard.tsx').default;
const { chartWords } = require('../lib/charts/registry.ts');
const { CATALOG, readChart } = require('../lib/charts-server.ts');

/** The files a card's drawing depends on besides its own data: the chart code, the styles, the words and the fonts. */
const CODE = ['components/charts/ChartCard.tsx', 'components/charts/ChartSvg.tsx', 'components/charts/kit.tsx', 'components/charts/rows.tsx', 'components/charts/xy.tsx',
  'components/charts/grid.tsx', 'lib/charts/fmt.ts', 'lib/charts/measure.ts', 'lib/charts/spec.ts', 'lib/charts/typo.ts', 'lib/nuggets/format.ts', 'lib/units.ts',
  'app/styles/tokens.css', 'app/styles/fonts.css', 'app/styles/pages/charts.css', 'scripts/build-chart-cards.cjs'];
const FONTS = ['inter-latin-wght-normal.woff2', 'fraunces-latin-opsz-normal.woff2', 'bricolage-grotesque-latin-wght-normal.woff2'];
const codeHash = () => sha(CODE.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n') + FONTS.map((f) => sha(fs.readFileSync(path.join(ROOT, 'public/fonts', f)))).join(''));

const css = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const STYLE = [
  css('app/styles/fonts.css').replace(/url\(\/fonts\//g, `url(file://${ROOT}/public/fonts/`),
  css('app/styles/tokens.css'),
  css('app/styles/pages/charts.css'),
  // The image frame: the card fills the 400 × 500 viewport, padded as on a tablet, with the plot taking what is left.
  `*{box-sizing:border-box} html,body{margin:0;width:${CSS_W}px;height:${CSS_H}px;background:var(--night)}
   body{font-family:var(--sans);-webkit-font-smoothing:antialiased;text-rendering:geometricPrecision}
   .chart-image .chart-card{width:${CSS_W}px;height:${CSS_H}px;max-width:none;margin:0;border-radius:0;--card-pad:22px;gap:8px}
   .chart-image .chart-card-plot{flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;overflow:visible}`,
].join('\n');

/** A takeaway's one *…* accent as <em>, the way the page renders it (without the page's term link). */
function accent(text) {
  return text.split(/(\*[^*]+\*)/).filter(Boolean).map((part, i) => (part.startsWith('*') && part.endsWith('*')
    ? React.createElement('em', { key: i }, part.slice(1, -1)) : React.createElement('span', { key: i }, part)));
}

function cardInputs(item) {
  const file = readChart(item.slug);
  return { item, file, words: chartWords(item, file) };
}

/** The half cards' files (scripts/half/card-images.cjs); every other file in the folder belongs to the Top 100. */
const isHalfCard = (f) => f.startsWith('half-');

/** The site-ten share cards (scripts/share/cards.cjs): the Top 100, the stories and the course pages. */
let shareMemo = null;
const share = () => (shareMemo ??= require('./share/cards.cjs')({ React, renderToStaticMarkup, root: ROOT, sha }));
const SHARE_SETS = { top100: 'charts', charts: 'charts', stories: 'stories', courses: 'courses' };

/** The four unnumbered half cards as a card set (loaded only with --set half, so the Top 100 never reads half data). */
function halfSet() {
  const set = require('./half/card-images.cjs')({ React, renderToStaticMarkup, ChartCard, accent, frame: STYLE, root: ROOT, sha, topCode: codeHash });
  return { ...set, label: 'half cards', owns: isHalfCard, orphan: 'no half card has this name', title: (inputs) => inputs.words.title,
    items: () => set.items().map((it) => ({ ...it, slug: it.id })) };
}

function check(set) {
  const code = set.code();
  const problems = [];
  const items = set.items();
  const wanted = new Set(items.map((it) => it.file));
  for (const it of items) {
    const target = path.join(OUT, it.file);
    if (!fs.existsSync(target)) { problems.push(`missing  ${it.file} (${it.slug})`); continue; }
    const bytes = fs.readFileSync(target);
    let info;
    try { info = readPng(bytes, KEY); } catch (error) { problems.push(`invalid  ${it.file}: ${error.message}`); continue; }
    if (info.width !== WIDTH || info.height !== HEIGHT) problems.push(`size     ${it.file} is ${info.width}x${info.height}`);
    if (bytes.length > MAX_BYTES) problems.push(`too big  ${it.file} is ${(bytes.length / 1024).toFixed(1)} KB`);
    const expected = set.stamp(it.inputs, code);
    if (!info.stamp || info.stamp.hash !== expected.hash) problems.push(`changed  ${it.file}: ${info.stamp ? `was "${info.stamp.title}"` : 'no stamp'}, now "${expected.title}"`);
  }
  const withdrawn = new Map((set.withdrawn ? set.withdrawn() : []).map((it) => [it.file, it]));
  const orphans = fs.existsSync(OUT) ? fs.readdirSync(OUT).filter((f) => set.owns(f) && !wanted.has(f)) : [];
  for (const f of orphans) {
    problems.push(withdrawn.has(f) ? `withdrawn ${f} (${withdrawn.get(f).slug}: its takeaway's guard fails on the published values, so the chart has no card; delete it)`
      : `orphan   ${f} (${set.orphan}; delete it)`);
  }
  return { problems, count: items.length, withdrawn: withdrawn.size };
}

function loadPlaywright() {
  for (const id of ['playwright', '/opt/node-tools/node_modules/playwright']) {
    try { return require(id); } catch (error) { if (error.code !== 'MODULE_NOT_FOUND') throw error; }
  }
  throw new Error('Playwright is not installed. Install it outside the project (npm i -g playwright && npx playwright install chromium) or set NODE_PATH, then re-run.');
}

async function render(set, { force, only, out = OUT }) {
  const { chromium } = loadPlaywright();
  // PLAYWRIGHT_CHROMIUM_PATH, when set, names the Chromium executable (as in scripts/e2e/browser.cjs); otherwise Playwright's own.
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: CSS_W, height: CSS_H }, deviceScaleFactor: SCALE });
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pace-notes-chart-card-'));
  const code = set.code();
  fs.mkdirSync(out, { recursive: true });
  const results = [];
  try {
    // A withdrawn card's image goes first: the chart is in the fallback state and its page links no image.
    if (out === OUT) {
      for (const it of (set.withdrawn ? set.withdrawn() : [])) {
        if (only && !only.split(',').some((o) => o === String(it.id) || o === it.slug)) continue;
        const target = path.join(out, it.file);
        const had = fs.existsSync(target);
        if (had) fs.rmSync(target);
        results.push({ chart: it.id, withdrawn: true, removed: had });
      }
    }
    for (const it of set.items()) {
      if (only && !only.split(',').some((o) => o === String(it.id) || o === it.slug)) continue;
      const { inputs } = it;
      const target = path.join(out, it.file);
      const expected = set.stamp(inputs, code);
      if (!force && fs.existsSync(target)) {
        try { if (readPng(fs.readFileSync(target), KEY).stamp?.hash === expected.hash) { results.push({ chart: it.id, skipped: true }); continue; } } catch { /* re-render */ }
      }
      const htmlFile = path.join(temp, 'card.html');
      // Pass 1: the card without its plot, to measure the height the plot may take.
      fs.writeFileSync(htmlFile, set.html(inputs, undefined).replace(/<svg class="cx"[\s\S]*<\/svg>/, ''));
      await page.goto('file://' + htmlFile, { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      const box = await page.evaluate(() => { const r = document.querySelector('.chart-card-plot').getBoundingClientRect(); return { w: r.width, h: r.height }; });
      const fit = Math.floor(((box.h - 2) * 340) / box.w);
      // Pass 2: the chart laid out to fill it.
      fs.writeFileSync(htmlFile, set.html(inputs, fit));
      await page.goto('file://' + htmlFile, { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      const m = await page.evaluate(() => {
        const lines = (el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
        const card = document.querySelector('.chart-card'), plot = document.querySelector('.chart-card-plot'), svg = plot.querySelector('svg');
        const faces = [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family))];
        return { title: lines(document.querySelector('.chart-card-title')), take: lines(document.querySelector('.chart-card-take')), over: card.scrollHeight - card.clientHeight,
          svg: svg.getBoundingClientRect().height, plot: plot.getBoundingClientRect().height, faces };
      });
      for (const face of ['Inter Variable', 'Fraunces Variable']) if (!m.faces.includes(face)) throw new Error(`${it.id}: the ${face} font did not load`);
      if (m.title > 2) throw new Error(`${it.id}: the title "${set.title(inputs)}" takes ${m.title} lines on the card (at most 2); shorten it.`);
      if (m.take > 3) throw new Error(`${it.id}: the takeaway takes ${m.take} lines on the card (at most 3); shorten it.`);
      if (m.over > 0 || m.svg > m.plot + 1) throw new Error(`${it.id}: the chart is ${Math.round(m.svg)} px tall in a ${Math.round(m.plot)} px plot; it needs fewer rows or a shorter spec.`);
      const png = stampPng(await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: CSS_W, height: CSS_H } }), KEY, expected);
      if (png.length > MAX_BYTES) throw new Error(`${it.id}: ${(png.length / 1024).toFixed(1)} KB is over the ${MAX_BYTES / 1024} KB limit.`);
      fs.writeFileSync(target, png);
      results.push({ chart: it.id, bytes: png.length, fit });
    }
  } finally {
    await browser.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
  return results;
}

function captions() {
  const lines = ['# Top 100 charts: Instagram captions', '', 'Generated by `node scripts/build-chart-cards.cjs --captions` from the published chart data and words. Each card is `public/charts/cards/<number>.png` (1080 × 1350). Regenerate after a data release.', ''];
  // A chart in the fallback state has no card and so no caption; the list says which numbers those are.
  const all = CATALOG.map((item) => ({ item, words: cardInputs(item).words }));
  const withdrawn = all.filter(({ words }) => !words.guard).map(({ item }) => item.number);
  if (withdrawn.length) {
    lines.push(`${withdrawn.length} of the ${CATALOG.length} charts ${withdrawn.length === 1 ? 'has' : 'have'} no card and no caption on the published data: the takeaway no longer holds there, so the page shows the chart without it and the card is withdrawn, not reworded to fit (${withdrawn.length === 1 ? 'number' : 'numbers'} ${withdrawn.join(', ')}).`, '');
  }
  for (const { item, words } of all) {
    if (!words.guard) continue;
    lines.push(`## ${item.number}. ${words.title}`, '', `${words.plain}`, '', `Chart ${item.number} of ${CATALOG.length} from Pace Notes. Every chart, its numbers and how it was made: splithappens.run/charts/${item.number}`, '');
  }
  const target = path.join(ROOT, 'docs/CHARTS_INSTAGRAM.md');
  let half, kept = '';
  try {
    half = halfSet().captions();
  } catch (error) {
    // The half cards are read through the half manifest, which binds the adopted marathon release: during an adoption
    // the charts are rebuilt before the half, and the half data cannot be read yet. The half section then stays exactly
    // as it is (scripts/verify-half.cjs holds it to the half cards' words once the half is rebuilt), and the run says so.
    const existing = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
    const at = existing.indexOf('\n## From the half (not numbered)\n');
    half = at >= 0 ? existing.slice(at + 1).split('\n') : [];
    kept = ` (the half cards' section is kept as it was: ${error.message})`;
  }
  fs.writeFileSync(target, lines.concat(half).join('\n'));
  console.log(`docs/CHARTS_INSTAGRAM.md: ${all.length - withdrawn.length} captions${withdrawn.length ? ` (${withdrawn.length} withdrawn)` : ''}${kept || (half.length ? ' and the half cards' : '')}`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--captions')) return captions();
  const si = args.indexOf('--set');
  const setName = si >= 0 ? args[si + 1] : 'top100';
  if (setName !== 'half' && !SHARE_SETS[setName]) throw new Error(`Unknown card set "${setName}" (top100, stories, courses or half).`);
  const at = args.indexOf('--only');
  const only = at >= 0 ? args[at + 1] : null;
  const run = `node scripts/build-chart-cards.cjs${setName === 'top100' ? '' : ` --set ${setName}`}`;
  const report = (problems) => { console.error(problems.join('\n')); console.error(`\n${problems.length} card problem(s). Run: ${run}`); process.exit(1); };
  if (setName !== 'half') {
    const kit = share(), set = kit.sets[SHARE_SETS[setName]];
    if (args.includes('--check')) {
      const { problems, count, withdrawn } = kit.check(set);
      if (problems.length) report(problems);
      console.log(`${set.label}: ${count} current${withdrawn ? `, ${withdrawn} withdrawn` : ''}`);
      return;
    }
    // --scan draws every card without writing one and lists the cards whose text collides (it fails a normal run).
    const scan = args.includes('--scan');
    const results = await kit.render(set, { force: args.includes('--force') || scan, only, chromium: loadPlaywright().chromium, scan });
    if (scan) { for (const r of results.filter((x) => x.clashes)) console.log(JSON.stringify(r)); console.log(`${results.filter((x) => x.clashes).length} card image(s) with colliding text`); return; }
    for (const r of results) console.log(JSON.stringify(r));
    const { problems } = kit.check(set);
    if (!only && problems.length) report(problems);
    return;
  }
  const set = halfSet();
  if (args.includes('--check')) {
    const { problems, count, withdrawn } = check(set);
    if (problems.length) report(problems);
    console.log(`${set.label}: ${count} current${withdrawn ? `, ${withdrawn} withdrawn` : ''}`);
    return;
  }
  const results = await render(set, { force: args.includes('--force'), only });
  for (const r of results) console.log(JSON.stringify(r));
  const { problems } = check(set);
  if (problems.length) report(problems);
}

main().catch((error) => { console.error(error.stack || error.message || error); process.exit(1); });
