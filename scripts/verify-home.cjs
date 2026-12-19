#!/usr/bin/env node
'use strict';
// The home page's figures (the site-ten spec, section 1; added December 19, 2026). Every number the page prints comes
// from lib/home.ts; this script recounts each one from the raw files with its own, deliberately simple code, and checks
// the page's source carries no figure of its own.
//
//   node scripts/verify-home.cjs           the recount (part of npm run verify:data)
//   node scripts/verify-home.cjs --build   also reads out/index.html: each figure is on the built page, in its place
//                                          (part of npm run verify:seo, which runs on a fresh export)
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const Module = require('node:module');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..');
for (const extension of ['.ts', '.tsx']) require.extensions[extension] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX, resolveJsonModule: true },
}).outputText, filename);
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) {
  return resolveFilename.call(this, request.startsWith('@/') ? path.join(ROOT, request.slice(2)) : request, ...args);
};

const json = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks++; };
const eq = (a, b, message) => { assert.deepEqual(a, b, message); checks++; };
const thousands = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

const home = require('../lib/home.ts');
const figures = home.homeFigures();

// ---------- The count: the eligible finishes of the insights manifest ----------
const manifest = json('public/data/insights/manifest.json');
eq(figures.finishes, manifest.analysis_n, 'the count in the dek and the "Find a runner" row is the eligible finishes');

// ---------- The pace of the example goal: 4:00 over 42.195 km, in miles of 1,609.344 m ----------
eq(home.HOME_GOAL_S, 14400, 'the example goal is 4:00, the planner\'s example');
eq(figures.goal, '4:00', 'the goal is written h:mm');
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
eq(figures.pace.mi, clock(Math.round(14400 / (42195 / 1609.344))), 'per mile: the goal over 26.2188 miles, rounded once');
eq(figures.pace.km, clock(Math.round(14400 / 42.195)), 'per km: the goal over 42.195 km, rounded once');
eq([home.evenPace(10800, 'mi'), home.evenPace(10800, 'km'), home.evenPace(12600, 'mi')], ['6:52', '4:16', '8:01'], 'evenPace on 3:00 and 3:30');
// The button's pace is computed in the browser (components/home/PlanFormUnits.tsx) by the same rule.
const formSource = read('components/home/PlanFormUnits.tsx');
ok(/Math\.round\(\(seconds \/ MARATHON_KM\) \* \(units === 'mi' \? KM_PER_MILE : 1\)\)/.test(formSource), 'the button computes its pace as lib/home.ts evenPace does');
const units = require('../lib/units.ts');
eq([units.MARATHON_KM, units.KM_PER_MILE], [42.195, 1.609344], 'the marathon and the mile');
const plan = require('../lib/tools/plan.ts');
ok(plan.PLAN_GOAL_MIN_S <= home.HOME_GOAL_S && home.HOME_GOAL_S <= plan.PLAN_GOAL_MAX_S, 'the example goal is one the planner takes');

// ---------- "finish after 4:00": every eligible finish less those in the minutes before it ----------
const times = json('public/data/insights/finish-times.json');
eq(times.analysis_n, manifest.analysis_n, 'the finish-time histogram counts the same finishes');
let before = 0, binned = 0;
for (const bin of times.histogram) { binned += bin.all; if (bin.minute < 240) before += bin.all; }
ok(times.histogram[0].minute < 240 && times.histogram.at(-1).minute > 240 && binned <= times.analysis_n, 'the histogram spans 4:00 and holds no more than every finish');
ok(times.histogram.every((b, i) => i === 0 || b.minute === times.histogram[i - 1].minute + 1), 'one bin a minute, none missing');
// A finish too slow for the histogram's last minute is after 4:00, so the share is taken from the faster side.
ok(Math.abs(figures.after - (times.analysis_n - before) / times.analysis_n) < 1e-12, `the share after 4:00 recounts (${figures.after})`);
ok(figures.after > 0 && figures.after < 1, 'a share');

// ---------- Courses and chapters ----------
eq(figures.courses, json('public/data/insights/courses.json').courses.length, 'courses: the marathons with eligible finishes');
eq(figures.courses, manifest.cohort.cities, 'the same count the page description gives');
// 2026-12-19: the Courses row counts the races with a page, the figure the menu's Courses hint gives and the two lists
// of /courses add up to (it said the 28 courses with a summary while the menu said 63 races).
eq(figures.races, json('public/data/races/pages.json').pages.length, 'races: the races with a page of their own');
eq(`${figures.races} races`, require('../lib/menu.ts').menuHints().courses, 'the same count, in the same words, as the menu');
const chapters = require('../lib/chapters.ts').CHAPTERS;
eq(figures.chapters, chapters.length, 'chapters: lib/chapters.ts');
eq(chapters.map((c) => c.n), chapters.map((_, i) => i + 1), 'the chapters are numbered 1 to their count');

// ---------- The finding: chart 1, its ratio, its pair of minutes and its own bars ----------
const catalog = json('lib/charts/catalog.json');
const first = catalog.find((c) => c.number === 1);
const chart = json(`public/data/charts/${first.slug}.json`);
const { chartWords } = require('../lib/charts/registry.ts');
const words = chartWords(first, chart);
if (!words.guard) {
  eq(figures.finding, null, 'chart 1 without its guard: the page leaves the finding out');
} else {
  const f = figures.finding;
  ok(f, 'chart 1 holds its guard, so the page has its finding');
  eq([f.number, f.total, f.href], [1, catalog.length, '/charts/1'], 'chart 1 of the catalog');
  eq(f.theme, require('../lib/charts/types.ts').THEME_NAMES[first.theme], 'its theme, as the charts name it');
  eq([f.before, f.after], [chart.values.before, chart.values.after], 'the two minutes are the chart\'s');
  eq(f.ratio, (chart.values.before / chart.values.after).toFixed(2), 'two numbers on one screen add up: the ratio is the one minute over the other');
  eq(f.ratio, Number(chart.values.ratio).toFixed(2), 'and it is the chart\'s own ratio');
  const bins = chart.plot.bins;
  eq(f.bins, bins.map(({ x0, x1, v }) => ({ x0, x1, v })), 'the bars are the chart\'s own');
  const at = bins.findIndex((b) => b.v === chart.values.before);
  ok(at >= 0 && bins[at + 1].v === chart.values.after && bins[at].x1 === bins[at + 1].x0, 'the pair sits side by side in the bars');
  eq(f.mark, `${Math.floor(bins[at].x1 / 3600)}:${String((bins[at].x1 % 3600) / 60).padStart(2, '0')}`, 'the time the sentence names is where the pair meets');
  ok(words.plain.includes(f.mark) && words.plain.includes(f.ratio), 'the chart\'s own takeaway names the same time and ratio');
  // The same minutes in the finish-time histogram.
  const minute = bins[at].x1 / 60;
  eq([times.histogram.find((b) => b.minute === minute - 1).all, times.histogram.find((b) => b.minute === minute).all], [f.before, f.after], 'the finish-time histogram holds the same two minutes');
  eq(f.ticks.map((t) => t.at), [0, 1, 2, 3].map((k) => bins[0].x0 + ((bins.at(-1).x1 - bins[0].x0) * k) / 3), 'four ticks, end to end');
  ok(f.ticks.every((t) => t.at % 60 === 0), 'each tick is a whole minute');
}

// ---------- The replay's still: the edition where the back of the field had come least at the first finish ----------
const replay = json('public/data/insights/replay.json');
const known = replay.editions.filter((e) => Number.isFinite(e.moments?.back_km_at_first));
const least = known.reduce((a, b) => (b.moments.back_km_at_first < a.moments.back_km_at_first ? b : a));
const still = figures.replay;
ok(still, 'the replay has its edition');
eq([still.slug, still.file, still.first_s, still.last_s, still.back_km], [least.slug, least.file, least.moments.first_finish_s, least.last_finish_s, least.moments.back_km_at_first], 'the edition, its first and last finish and its back');
eq(still.back, { mi: `mile ${(least.moments.back_km_at_first / 1.609344).toFixed(1)}`, km: `${least.moments.back_km_at_first.toFixed(1)} km` }, 'the back of the field in both units');
ok(still.race.endsWith(` ${least.year}`), 'the race is named with its year');
eq(still.version, manifest.files[least.file].sha256, 'the sample is fetched by its digest');
// The sample holds the field's first and last finisher, so the orange mark and the ring are finishes it draws.
const sample = json(`public/data/insights/${least.file}`).rows.map((r) => r[8]);
eq([Math.min(...sample), Math.max(...sample)], [still.first_s, still.last_s], 'the sample holds the first and the last finish of the field');

// ---------- The page's source types no figure ----------
const strip = (source) => source.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
for (const [file, from] of [['app/(home)/page.tsx', 'return <><div className="home">'], ['components/home/HomeDoors.tsx', 'return (']]) {
  const source = strip(read(file));
  ok(source.includes(from), `${file}: the page's markup starts where this check expects`);
  // The words between tags, and the quoted words of the rows.
  const text = [...source.slice(source.indexOf(from)).matchAll(/>([^<>{}]+)</g)].map((m) => m[1]).join(' ')
    + [...source.matchAll(/(?:title|line|caption): '([^']*)'/g)].map((m) => m[1]).join(' ');
  ok(!/\d/.test(text), `${file}: no digit is typed into the page's copy (${(text.match(/[^.]*\d[^.]*/) || [''])[0].trim()})`);
}
ok(!/second20k|GuessFirst/.test(read('app/(home)/page.tsx')), 'the home page asks no guess (its number and chart 3\'s measured different things)');

// ---------- The built page ----------
if (process.argv.includes('--build')) {
  const file = path.join(ROOT, 'out', 'index.html');
  ok(fs.existsSync(file), 'out/index.html exists (run npm run build first)');
  const html = fs.readFileSync(file, 'utf8');
  const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
  const text = (part) => part.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' ').replace(/&nbsp;|\u00a0/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ');
  const whole = text(main);
  const pctText = `${Math.round(figures.after * 100)}%`;
  const want = [
    `recorded splits of ${thousands(figures.finishes)} marathon finishes`,
    `Plan this race · ${figures.pace.mi} /mi`,
    `${figures.pace.mi} per mile for ${figures.goal}`,
    `${thousands(figures.finishes)} finishes`,
    `${pctText} finish after ${figures.goal}`,
    `${figures.races} races`,
    `${figures.chapters} chapters`,
    `${still.race} · race clock`,
    'First finisher', 'Back of the field', still.back.mi, 'since the gun',
    'Free, nothing to sign up for, and the code and data are public. Not a training plan or a promise of a result.',
  ];
  if (figures.finding) want.push(`Chart ${figures.finding.number} of ${figures.finding.total}`, `${figures.finding.ratio} × as many finishes in the minute before ${figures.finding.mark} as in the minute after.`);
  for (const phrase of want) ok(whole.replace(/\s+/g, ' ').includes(phrase), `the built page says "${phrase}"`);
  const h = (s) => `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  ok(whole.includes(h(still.first_s)), `the clock opens on the first finish (${h(still.first_s)})`);
  eq((main.match(/<h1\b/g) || []).length, 1, 'one h1');
  eq((main.match(/class="home-row"/g) || []).length, 5, 'five rows');
  const goalField = (main.match(/<input\b[^>]*id="home-plan-goal"[^>]*>/) || [''])[0];
  ok(goalField.includes(`value="${figures.goal}"`), 'the goal field opens on the example goal');
  ok(!/Lock it in|second 20K/i.test(whole), 'no guess on the built page');
  eq((main.match(/btn-primary/g) || []).length, 1, 'one primary button');
  if (figures.finding) eq((main.match(/<rect\b/g) || []).length, figures.finding.bins.length, 'one bar for each of the chart\'s minutes');
}

console.log(`verify-home: ${checks} checks; ${thousands(figures.finishes)} finishes, ${figures.pace.mi} per mile for ${figures.goal}, ${Math.round(figures.after * 100)}% after it, ${figures.courses} courses, ${figures.chapters} chapters${figures.finding ? `, chart 1 at ${figures.finding.ratio}×` : ', no finding'}${process.argv.includes('--build') ? ', and the built page' : ''}.`);
