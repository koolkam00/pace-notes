#!/usr/bin/env node
'use strict';
// The index rows of /tools, /research and /charts (the site-ten spec, section 5; added December 19, 2026). Every row's
// line states a figure and every row's glyph draws marks; both come from lib/index/rows.ts. This script recounts each
// one from the raw files with its own, deliberately simple code, counts the marks the glyph component draws, and holds
// a row without its guard to no reading.
//
//   node scripts/verify-index.cjs           the recount (part of npm run verify:data)
//   node scripts/verify-index.cjs --build   also reads out/tools.html, out/research.html and out/charts.html: every row
//                                           is on the built page with its words and its glyph, and every tool page's H1
//                                           is the tool's one name (part of npm run verify:seo, on a fresh export)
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
process.chdir(ROOT);

const json = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks++; };
const eq = (a, b, message) => { assert.deepEqual(a, b, message); checks++; };
/** Numbers (and arrays of them) equal to a rounding error. */
const near = (a, b, message) => {
  const flat = (v) => (Array.isArray(v) ? v.flat(Infinity) : [v]);
  const x = flat(a), y = flat(b);
  assert.equal(x.length, y.length, `${message}: ${x.length} values, expected ${y.length}`);
  x.forEach((v, i) => assert.ok(Math.abs(v - y[i]) <= 1e-9 * Math.max(1, Math.abs(y[i])), `${message}: value ${i} is ${v}, expected ${y[i]}`));
  checks++;
};
const pct = (share) => `${Math.round(share * 100)}%`;
const hm = (minutes) => `${Math.floor(minutes / 60)}:${String(Math.round(minutes) % 60).padStart(2, '0')}`;
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const rows = require('../lib/index/rows.ts');
const glyphs = require('../lib/index/glyph.ts');
const IndexGlyph = require('../components/ui/IndexGlyph.tsx').default;
const text = (line) => rows.lineText(line);
const bold = (line) => line.filter((p) => typeof p !== 'string').map((p) => p.b);

const KM = 42.195, HALF = 21.0975, MILE = 1.609344, MATS = [5, 10, 15, 20, 25, 30, 35, 40], GOAL = 240;
const insights = (name) => json(`public/data/insights/${name}`);
const times = insights('finish-times.json');

/** The finish-time histogram in six-minute bins from 2:00 to 7:00. */
const fieldBins = () => { const out = new Array(50).fill(0); for (const b of times.histogram) if (b.minute >= 120 && b.minute < 420) out[Math.floor((b.minute - 120) / 6)] += b.all; return out; };

// ============================================================ The glyph component ============================================================
// What a glyph draws is counted from its markup: every filled mark carries its tone, and marks of one tone share a path
// that says how many it holds.
const markup = (glyph) => renderToStaticMarkup(React.createElement(IndexGlyph, { glyph }));
function drawn(glyph) {
  const html = markup(glyph);
  const tones = { quiet: 0, ink: 0, signal: 0 };
  for (const m of html.matchAll(/<(?:path|rect)\b[^>]*?data-mark="(quiet|ink|signal)"(?:[^>]*?data-n="(\d+)")?[^>]*>/g)) {
    // A line is one mark however many points it has; a path of filled marks says how many.
    tones[m[1]] += /class="[^"]*\big-line\b/.test(m[0]) || !m[2] ? 1 : Number(m[2]);
  }
  return { html, tones, total: tones.quiet + tones.ink + tones.signal };
}
function checkDrawing(glyph, where) {
  const d = drawn(glyph);
  ok(/^<svg class="iglyph" viewBox="0 0 96 48"[^>]*aria-hidden="true"/.test(d.html), `${where}: the glyph is a 96 × 48 picture hidden from screen readers`);
  ok(!/<text\b|<title\b/.test(d.html), `${where}: a glyph holds no words`);
  ok(!/NaN|Infinity|undefined/.test(d.html), `${where}: every coordinate is a number`);
  const coords = [...d.html.matchAll(/\bd="([^"]*)"/g)].flatMap((m) => m[1].match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  ok(coords.every((v) => v >= -96 && v <= 192), `${where}: the marks stay near the box`);
  return d;
}
{
  // The component on planted glyphs: counts and tones come out as they went in.
  const d = drawn({ kind: 'cols', values: [1, 2, 3, 2], tones: ['quiet', 'signal', 'ink', 'quiet'] });
  eq(d.tones, { quiet: 2, ink: 1, signal: 1 }, 'four columns, one of them the reading');
  eq(drawn({ kind: 'units', total: 100, cols: 10, parts: [{ n: 13, tone: 'signal' }] }).tones.signal, 13, 'thirteen lit squares of a hundred');
  ok(/data-mark="unlit" data-n="87"/.test(markup({ kind: 'units', total: 100, cols: 10, parts: [{ n: 13, tone: 'signal' }] })), 'and eighty-seven unlit');
  eq(drawn({ kind: 'lines', series: [{ points: [[0, 0], [1, 1], [2, 0]], tone: 'signal' }, { points: [[0, 1], [2, 1]], tone: 'quiet' }], x: [0, 2], y: [0, 1] }).tones, { quiet: 1, ink: 0, signal: 1 }, 'two lines, one each');
  // Columns are in proportion: the tallest fills the box, half of it is half as tall.
  const heights = [...markup({ kind: 'cols', values: [10, 5], tones: ['ink', 'ink'] }).matchAll(/h[\d.]+v([\d.]+)h/g)].map((m) => Number(m[1]));
  ok(heights.length === 2 && Math.abs(heights[0] / heights[1] - 2) < 0.02, `column heights follow the values (${heights})`);
  const widths = [...markup({ kind: 'bars', values: [8, 2], tones: ['ink', 'ink'] }).matchAll(/h([\d.]+)v[\d.]+h/g)].map((m) => Number(m[1]));
  ok(widths.length === 2 && Math.abs(widths[0] / widths[1] - 4) < 0.05, `bar widths follow the values (${widths})`);
  eq(glyphs.signalMarks({ kind: 'bars', values: [1, 2], tones: ['ink', 'quiet'] }), 0, 'signalMarks counts none where there is none');
}

// ================================================================== /tools ==================================================================
const registry = require('../lib/tools/registry.ts');
const manifest = insights('manifest.json');
const tools = rows.toolRows();
const row = (key) => { const r = tools.find((t) => t.key === key); assert.ok(r, `/tools has a row for ${key}`); return r; };

{
  const available = registry.TOOLS.filter((t) => !t.file || manifest.files[t.file]);
  // 2026-12-19: the goal pages are a row of the list (they were a strip of five pills under it), so one more row.
  eq(tools.length, available.length + 4, 'every registered tool whose file is published, "Compare your finish", the two pace charts and the goal pages');
  eq(new Set(tools.map((t) => t.key)).size, tools.length, 'no tool twice');
  for (const t of available) eq([row(t.slug).title, row(t.slug).href, row(t.slug).group], [t.title, `/tools/${t.slug}`, t.group], `${t.slug}: the registry's name, address and group`);
  // The names of the spec, wherever a tool is named.
  eq(['plan', 'course-chooser', 'pace-band', 'split-check'].map((k) => row(k).title), ['Plan a race', 'Course chooser', 'Pace band', 'Split check'], 'the plain names of the spec');
  eq(row('compare').title, 'Compare your finish', 'the percentile page by its menu name');
  for (const t of tools) {
    // The goal pages are one dynamic route (app/tools/marathon-pace/[goal]); every other row is a folder of its own.
    const dir = t.key === 'goal-pace' ? path.join(ROOT, 'app/tools/marathon-pace/[goal]') : path.join(ROOT, 'app', t.href);
    ok(fs.existsSync(path.join(dir, 'page.tsx')) || fs.existsSync(dir), `${t.key}: ${t.href} is a route`);
    ok(t.title.length <= 24 && !/[.:!]/.test(t.title), `${t.key}: a short plain name`);
    const words = text(t.line.mi);
    ok(words.length >= 20 && words.length <= 96, `${t.key}: one line (${words.length} characters)`);
    ok(bold(t.line.mi).length >= 1 && bold(t.line.mi).every((b) => /\d/.test(b)), `${t.key}: the line states a figure`);
    ok(t.glyph, `${t.key}: the row has its glyph`);
    checkDrawing(t.glyph, `/tools ${t.key}`);
  }
  eq(tools.filter((t) => t.group === 'race').map((t) => t.key).slice(0, 4), ['plan', 'compare', 'course-chooser', 'pace-band'], 'the race tools in the order of a race');
  // One orange reading at most, and only on a row whose nugget's guard stands behind it.
  const lit = tools.filter((t) => glyphs.signalMarks(t.glyph) > 0).map((t) => t.key).sort();
  ok(lit.every((k) => ['projector', 'weather-match'].includes(k)), `only the two rows that state a guarded reading carry the signal (${lit})`);
  for (const t of tools) ok(glyphs.signalMarks(t.glyph) <= 1, `${t.key}: one orange mark at most`);
}

{ // Plan a race: the planner's courses; the corrected profile of the terrain course with the most climb, and the mats.
  const r = row('plan');
  const { plannerCourses } = require('../lib/tools/plan-courses.ts');
  const offered = plannerCourses();
  eq(bold(r.line.mi), [String(offered.length)], 'plan: the count is the courses the planner offers');
  eq(new Set(offered.map((c) => c.slug)).size, offered.length, 'plan: each course once');
  ok(offered.length >= insights('tools/course-goal.json').courses.length, 'plan: at least every course of the course-goal file');
  const terrain = insights('tools/course-terrain.json').courses.filter((c) => c.strip && c.strip.m.length);
  const top = terrain.reduce((a, b) => (b.smoothed_gain_m > a.smoothed_gain_m ? b : a));
  eq(r.glyph.kind, 'lines', 'plan: a profile');
  near(r.glyph.series[0].points.map((p) => p[1]), top.strip.m, 'plan: the heights are the course\'s corrected profile');
  near(r.glyph.series[0].points.map((p) => p[0]), top.strip.m.map((_, i) => i * top.strip.step_km), 'plan: at the profile\'s own step');
  eq([r.glyph.ticks, r.glyph.x, r.glyph.y], [MATS, [0, KM], [top.strip.min, top.strip.max]], 'plan: the eight mats on the marathon, between the profile\'s low and high');
}
{ // Compare your finish: every eligible finish less those in the minutes before 4:00.
  const r = row('compare');
  let before = 0; for (const b of times.histogram) if (b.minute < GOAL) before += b.all;
  const after = (times.analysis_n - before) / times.analysis_n;
  eq(text(r.line.mi), `4:00 is faster than ${pct(after)} of finishes. And yours?`, 'compare: the share of finishes slower than 4:00');
  eq(times.analysis_n, manifest.analysis_n, 'compare: over every eligible finish');
  const home = require('../lib/home.ts').homeFigures();
  near(after, home.after, 'compare: the same share the home page prints');
  eq(r.glyph.values, fieldBins(), 'compare: the field in six-minute bins');
  eq(r.glyph.tones, fieldBins().map((_, i) => (120 + i * 6 >= GOAL ? 'ink' : 'quiet')), 'compare: the bins from 4:00 on are ink');
  near(r.glyph.ring, (GOAL - 120) / 300, 'compare: the ring stands at 4:00');
  ok(fs.existsSync(path.join(ROOT, 'app/tools/compare')) ? r.href === '/tools/compare' : r.href === '/finish-times', 'compare: the percentile page once it is built, the finish-time page until then');
}
{ // Course chooser: the lowest and highest share under the goal among the courses published at 4:00.
  const r = row('course-chooser');
  const shares = insights('tools/course-goal.json').rows.filter((x) => x.goal === GOAL).map((x) => x.under);
  ok(shares.length >= 3, 'chooser: courses at 4:00');
  eq(bold(r.line.mi), [pct(Math.min(...shares)), pct(Math.max(...shares))], 'chooser: the lowest and the highest course');
  near(r.glyph.rows[0].map((d) => d.v), shares, 'chooser: one dot a course');
  // 2026-12-19: the two courses the line names are ink, the others quiet (every dot was quiet, so none was the figure's).
  eq(r.glyph.rows[0].map((d) => d.tone), shares.map((v) => (v === Math.min(...shares) || v === Math.max(...shares) ? 'ink' : 'quiet')), 'chooser: the lowest and the highest course in ink');
  eq([r.glyph.rows.length, r.glyph.min], [1, 0], 'chooser: one row from zero');
  ok(Math.min(...shares) < Math.max(...shares), 'chooser: two different figures');
}
{ // Pace band: the eight mats and the half.
  const r = row('pace-band');
  eq(bold(r.line.mi), ['8'], 'band: eight mats');
  near(r.glyph.cuts, MATS.map((k) => k / KM), 'band: a cut at each mat');
  near(r.glyph.ring, 0.5, 'band: the ring at the half');
}
{ // Finish-time predictor: the tool's example (a half marathon) and the published exponents it opens on.
  const r = row('predictor');
  const predictor = require('../lib/tools/predictor.ts');
  eq(predictor.PREDICTOR_EXAMPLE, { key: 'half', seconds: 6900 }, 'predictor: the example is a 1:55 half');
  eq(bold(r.line.mi), ['1:55'], 'predictor: the line names the example');
  const at = (b) => 6900 * Math.pow(KM / HALF, b);
  // 2026-12-19: the glyph is the range alone, as a bracket the width of the box (it started at the 1.06 equivalent,
  // off the picture, so the range sat in the right half as a short line).
  near([r.glyph.rows[0].lo, r.glyph.rows[0].mid, r.glyph.rows[0].hi, r.glyph.min, r.glyph.max], [at(1.09), at(1.13), at(1.15), at(1.09), at(1.15)], 'predictor: the range of the example');
  ok(r.glyph.caps === true && /data-mark="cap" data-n="2"/.test(markup(r.glyph)), 'predictor: a bracket, closed at both ends');
  { const xs = [...markup(r.glyph).matchAll(/M([\d.]+) [\d.]+H([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]); ok(xs.length === 1 && xs[0][0] <= 2 && xs[0][1] >= 94, `predictor: the bracket spans the box (${xs})`); }
}
{ // Weather match: the warm window against the reference window at 4:00 pace.
  const r = row('weather-match');
  const data = insights('tools/weather-match.json');
  const weather = require('../lib/tools/weather.ts');
  const band = Math.floor((GOAL * 60) / KM / data.pace_step_s) * data.pace_step_s;
  const at = (c) => data.rows.find((x) => x.c === c && x.hw === weather.WEATHER_REFERENCE.hw && x.pace === band);
  const warm = at(Math.round(weather.WEATHER_EXAMPLE.temp.c)), ref = at(weather.WEATHER_REFERENCE.c);
  ok(warm && ref, 'weather: both windows are published');
  near(r.glyph.values, [warm.sd, ref.sd], 'weather: the two shares');
  eq(r.glyph.tones, ['signal', 'ink'], 'weather: the warm morning is the reading');
  eq(bold(r.line.mi), [pct(warm.sd)], 'weather: the figure is the warm share');
  ok(warm.sd > ref.sd && warm.n >= 100 && ref.n >= 100, 'weather: the reading holds, on 100 finishes or more each');
}
{ // Race-day projector: the middle 80% of finishes on course for the goal at 25K.
  const r = row('projector');
  const n = require('../lib/nuggets/index.ts').getNugget('projector.range');
  ok(n.guard, 'projector: the reading holds');
  const v = n.values;
  // 2026-12-19: a fan from the mat to the finish, the window the span at its right edge (it was a line with a dot, the
  // predictor's mark in orange), and the line is one sentence that ends on the figure.
  eq(r.glyph, { kind: 'fan', from: v.mat / KM, at: v.band, lo: v.p10, mid: v.p50, hi: v.p90, y: [v.band, v.p90], tone: 'signal' }, 'projector: the fan opens at the mat and ends on the window');
  eq(bold(r.line.mi).map((b) => b.replace(/\s+/g, ' ')), [`${Math.ceil(v.p90 / 60) - Math.floor(v.p10 / 60)} min`], 'projector: the window in whole minutes, as the tool widens it');
  eq(text(r.line.mi).replace(/\s+/g, ' '), `The middle 80% on course for ${hm(v.band / 60)}–${hm(v.goal)} at ${v.mat}K finished ${v.spread} min apart`, 'projector: the line');
  eq(drawn(r.glyph).tones, { quiet: 0, ink: 0, signal: 1 }, 'projector: the window is the one orange mark');
}
{ // Split check: the example race, section by section, against its own average pace.
  const r = row('split-check');
  const t = require('../lib/tools/splits.ts').SPLIT_EXAMPLE.split(',').map((s) => { const [h, m, sec] = s.split(':').map(Number); return h * 3600 + m * 60 + sec; });
  const at = [...MATS, KM];
  eq([t.length, bold(r.line.mi)], [9, ['9']], 'split check: nine mat times');
  // 2026-12-19: quicker than the average upward and slower downward, the slowest section in ink and the others quiet
  // (every bar was ink, slower upward, which read as a drawing fault).
  const off = t.map((v, i) => -((v - (i ? t[i - 1] : 0)) / (at[i] - (i ? at[i - 1] : 0)) / (t[8] / KM) - 1) * 100);
  near(r.glyph.values, off, 'split check: each section against the average pace, quicker upward');
  ok(r.glyph.values.some((v) => v < 0) && r.glyph.values.some((v) => v > 0), 'split check: sections either side of the average');
  eq(r.glyph.tones, off.map((v) => (v === Math.min(...off) ? 'ink' : 'quiet')), 'split check: the slowest section in ink');
  eq(r.glyph.tones.filter((x) => x === 'ink').length, 1, 'split check: one slowest section');
}
{ // Pace calculator: the example goal at an even pace, both units.
  const r = row('pace-calculator');
  eq([bold(r.line.mi), bold(r.line.km)], [[clock(Math.round((GOAL * 60 / KM) * MILE))], [clock(Math.round(GOAL * 60 / KM))]], 'calculator: 4:00 per mile and per km');
  eq(text(r.line.mi).replace('per mile', 'per km').replace(bold(r.line.mi)[0], bold(r.line.km)[0]), text(r.line.km), 'calculator: the two lines differ only in the unit');
  // 2026-12-19: the example goal as an even-pace line over the mats (it was a row of ticks, a picture of nothing).
  eq(r.glyph, { kind: 'lines', series: [{ points: [[0, 0], [KM, GOAL]], tone: 'ink' }], x: [0, KM], y: [0, GOAL], ticks: MATS }, 'calculator: 4:00 at an even pace, a tick at each mat');
}
{ // Qualifying checker: the youngest band of each race's standards.
  const r = row('qualifying');
  const { STANDARDS } = require('../lib/tools/qualifying.ts');
  eq(bold(r.line.mi), [String(STANDARDS.length)], 'qualifying: the races with standards');
  eq(r.glyph.rows.map((g) => g.map((d) => d.v)), [STANDARDS.map((s) => s.bands[0].men), STANDARDS.map((s) => s.bands[0].women)], 'qualifying: the men\'s and the women\'s standard of each race\'s first band');
  ok(STANDARDS.every((s) => s.bands[0].min === Math.min(...s.bands.map((b) => b.min))), 'qualifying: the first band is the youngest');
}
{ // The pace charts: how many goals each lists, and its half-hour goals as even-pace lines.
  const charts = require('../lib/tools/pace-chart.ts');
  for (const [key, chart] of [['marathon-pace-chart', charts.MARATHON_CHART], ['half-marathon-pace-chart', charts.HALF_CHART]]) {
    const r = row(key);
    eq(text(r.line.mi), `${chart.goals.length} goals from ${hm(chart.goals[0])} to ${hm(chart.goals.at(-1))}, mat by mat`, `${key}: its goals`);
    const lines = chart.goals.filter((goal) => goal % 30 === 0);
    eq(r.glyph.series.map((s) => s.points), lines.map((goal) => [[0, 0], [chart.km, goal]]), `${key}: a line for each half-hour goal`);
    eq([r.glyph.x, r.glyph.y], [[0, KM], [0, Math.max(...charts.MARATHON_CHART.goals, ...charts.HALF_CHART.goals)]], `${key}: on the marathon's axes`);
    ok(fs.existsSync(path.join(ROOT, 'app/tools', key)), `${key}: a route`);
  }
}

{ // Pace for one goal: the goal pages, entered at the example goal; even pace, and the sections finishes just under it ran.
  const r = row('goal-pace');
  const charts = require('../lib/tools/pace-chart.ts');
  eq([r.href, r.group, r.title], [`/tools/marathon-pace/${hm(GOAL).replace(':', '-')}`, 'reference', 'Pace for one goal'], 'goal pages: the row opens the example goal');
  ok(charts.GOAL_PAGE_MINUTES.includes(GOAL), 'goal pages: the example goal has a page');
  eq(text(r.line.mi), `Even 5K splits beside recorded finishes, for ${charts.GOAL_PAGE_MINUTES.length} goals from ${hm(charts.GOAL_PAGE_MINUTES[0])} to ${hm(charts.GOAL_PAGE_MINUTES.at(-1))}`, 'goal pages: how many, from and to');
  const all = insights('tools/pace-band/all/all.json').groups.all, i = all.g.indexOf(GOAL);
  ok(i >= 0 && all.n[i] >= 100, 'goal pages: the window under the example goal is published, on 100 finishes or more');
  const run = all.s50[i], even = (GOAL * 60) / KM;
  eq(run.length, 9, 'goal pages: nine sections');
  eq(r.glyph.series.map((x) => x.tone), ['quiet', 'ink'], 'goal pages: the even pace quiet, the recorded sections in ink');
  near(r.glyph.series[0].points, [[0, even], [8, even]], 'goal pages: the even pace is level');
  near(r.glyph.series[1].points, run.map((v, k) => [k, v]), 'goal pages: the median pace of each section, as published');
  near([r.glyph.x, r.glyph.y], [[0, 8], [Math.max(even, ...run), Math.min(even, ...run)]], 'goal pages: slower downward');
}

// ================================================================ /research ================================================================
const { CHAPTERS, livePages } = require('../lib/chapters.ts');
const nuggets = require('../lib/nuggets/index.ts');
/** Each lead's glyph, recounted from the files (and, for a reading only its nugget computes, the nugget's values). */
const RECOUNT = {
  'field.median': (v) => ({ kind: 'cols', values: fieldBins(), tones: fieldBins().map(() => 'quiet'), needle: (v.median_min - 120) / 300 }),
  'kick.bank': (v) => ({ kind: 'lines', series: [{ points: [[0, 0], [20, v.open_s], [KM, v.finish_s]], tone: 'signal' }], x: [0, KM], y: [Math.max(0, v.open_s, v.finish_s), Math.min(0, v.open_s, v.finish_s)], zero: 0 }),
  'types.top': () => { const s = insights('archetypes.json').archetypes.map((a) => a.share).sort((a, b) => b - a); return { kind: 'cols', values: s, tones: s.map((_, i) => (i < 2 ? 'signal' : 'quiet')) }; },
  // 2026-12-19: three chapters drew the same square of a hundred; each now draws its own data.
  'checkpoint.under': (v) => {
    // The share under the goal by the time at the mat: the all-course checkpoint table, every 2-minute band of 100 finishes.
    const personal = json('public/data/packs/ext_personalized_guide/summary.json'), under = require('../lib/personalized.ts').percentUnder;
    const table = json(`public/data/packs/ext_personalized_guide/tables/${personal.cities.find((c) => c.city === 'All courses').checkpoint_file}`);
    const curve = table.rows.filter((r) => r.checkpoint === v.mat_km && r.trend === 'all' && r.age === 'all' && r.gender === 'all' && r.n >= 100)
      .map((r) => [r.elapsed, under(r, v.goal_min) / 100]).filter((p) => Number.isFinite(p[1])).sort((a, b) => a[0] - b[0]);
    const band = Math.floor((v.goal_min * v.mat_km) / KM / 2) * 2;
    assert.ok(curve.some((p) => p[0] === band && Math.abs(p[1] - v.share) < 1e-12), 'chapter 04: the reading is a point of the curve');
    return { kind: 'lines', x: [curve[0][0], curve.at(-1)[0]], y: [0, 1], zero: 0, series: [{ points: curve, tone: 'ink' }, { points: [[band, v.share]], tone: 'signal' }] };
  },
  'slowdown.onset': (v) => ({ kind: 'stack', rows: [[v.late / v.total, 1 - v.late / v.total]], tones: ['signal', 'quiet'] }),
  'round.top': (v) => { const b = times.histogram.filter((x) => x.minute >= v.minutes - 20 && x.minute < v.minutes + 20); return { kind: 'cols', values: b.map((x) => x.all), tones: b.map((x) => (x.minute === v.minutes - 1 ? 'signal' : x.minute === v.minutes ? 'ink' : 'quiet')) }; },
  'holds.gender': () => { const o = insights('demographics.json').overall; return { kind: 'dumbbell', rows: [{ a: o.men_slowdown, b: o.women_slowdown, tone: 'signal' }], min: 0, max: Math.max(o.men_slowdown, o.women_slowdown) }; },
  'courses.named': () => {
    const curves = insights('courses.json').courses.map((c) => c.curve).filter((c) => Array.isArray(c) && c.length);
    return { kind: 'lines', series: curves.map((c) => ({ points: c.map((y, i) => [i, y]), tone: 'quiet' })), x: [0, curves[0].length - 1], y: [Math.max(...curves.flat()), Math.min(...curves.flat())], zero: 0 };
  },
  'weather.pairs': () => { const p = insights('courses.json').weather.pairs; return { kind: 'bars', values: [p.hotter_slowed_more, p.total - p.hotter_slowed_more], tones: ['signal', 'quiet'] }; },
  'years.called': (v) => ({ kind: 'cols', values: [v.fast, v.slow, v.usual, v.no_verdict], tones: ['signal', 'signal', 'quiet', 'quiet'] }),
  'splitcheck.share': (v) => {
    const all = insights('tools/pace-band/all/all.json').groups.all;
    const points = all.g.map((minute, i) => [minute, all.sd[i]]).filter((p) => Number.isFinite(p[1]));
    assert.ok(points.some((p) => p[0] === v.minute && p[1] === v.sd), 'chapter 11: the reading is a point of the curve');
    return { kind: 'lines', x: [points[0][0], points.at(-1)[0]], y: [0, Math.max(...points.map((p) => p[1]))], zero: 0, series: [{ points, tone: 'ink' }, { points: [[v.minute, v.sd]], tone: 'signal' }] };
  },
  'half.extra': (v) => {
    const steps = Object.entries(json('public/data/half/linked.json').overall.under_double_plus_min).map(([k, share]) => [Number(k), share]).sort((a, b) => a[0] - b[0]);
    assert.ok(steps[0][0] === 0 && steps[0][1] === v.under_double, 'chapter 12: the reading is the first step, under double');
    return { kind: 'cols', values: steps.map((x) => x[1]), tones: steps.map((_, i) => (i === 0 ? 'signal' : 'quiet')) };
  },
};
/** The figure each lead's row prints, recounted from the same numbers the glyph draws: the two always agree. */
const FIGURE = {
  'field.median': (v) => hm(v.median_min),
  'kick.bank': (v) => clock(Math.round(v.finish_s)),
  'types.top': () => { const s = insights('archetypes.json').archetypes.map((a) => a.share).sort((a, b) => b - a); return pct(s[0] + s[1]); },
  'checkpoint.under': (v) => pct(v.share),
  'slowdown.onset': (v) => pct(v.late / v.total),
  'round.top': (v) => `${(times.histogram.find((b) => b.minute === v.minutes - 1).all / v.expected).toFixed(2)}×`, // 2026-12-19: two decimals, as the nugget's figure now is (site-ten spec 0.4)
  'holds.gender': () => { const o = insights('demographics.json').overall; return `${pct(o.women_slowdown)} · ${pct(o.men_slowdown)}`; },
  'courses.named': () => { const id = insights('courses.json').identification; return pct(id.correct / id.editions_tested); },
  'weather.pairs': () => { const p = insights('courses.json').weather.pairs; return `${p.hotter_slowed_more} of ${p.total}`; },
  'years.called': (v) => pct((v.fast + v.slow) / v.editions),
  'splitcheck.share': (v) => pct(v.sd),
  'half.extra': (v) => pct(v.under_double),
};
const chapterGlyphs = rows.chapterGlyphs();
for (const chapter of CHAPTERS) {
  const n = nuggets.getNugget(chapter.lead), where = `/research ${chapter.id} (${chapter.lead})`;
  ok(RECOUNT[chapter.lead], `${where}: this script recounts the lead's glyph`);
  const glyph = chapterGlyphs[chapter.id];
  // A half reading that fell back to its count or its minutes draws nothing: the glyph is the share's.
  if (chapter.lead === 'half.extra' && n.guard && !n.values.figure_is_share) { eq(glyph, null, `${where}: no glyph without the share`); continue; }
  if (!n.guard) { eq(glyph, null, `${where}: without its guard the row has no glyph`); continue; }
  ok(glyph, `${where}: the row has its glyph`);
  const want = RECOUNT[chapter.lead](n.values);
  // Compared field by field, numbers to a rounding error.
  eq(Object.keys(glyph).sort(), Object.keys(want).sort(), `${where}: the glyph's fields`);
  eq(JSON.parse(JSON.stringify(glyph, (k, v) => (typeof v === 'number' ? Number(v.toPrecision(10)) : v))), JSON.parse(JSON.stringify(want, (k, v) => (typeof v === 'number' ? Number(v.toPrecision(10)) : v))), `${where}: the glyph recounts from the files`);
  const d = checkDrawing(glyph, where);
  ok(d.total > 0, `${where}: something is drawn`);
  ok(d.tones.signal <= 2, `${where}: the orange is the reading alone (${d.tones.signal} marks)`);
  const reading = nuggets.readingOf(chapter.lead);
  ok(reading, `${where}: the lead has a figure`);
  eq(`${reading.value}${reading.unit ?? ''}`.replace(/\s+/g, ' '), FIGURE[chapter.lead](n.values), `${where}: the figure in the line is the number the glyph draws`);
}
{ // Sums that tie the two: a lit count is the printed percentage; the minute in orange is the reading's own count.
  const round = nuggets.getNugget('round.top');
  if (round.guard) eq(times.histogram.find((b) => b.minute === round.values.minutes - 1).all, round.values.n, 'chapter 06: the orange minute holds the finishes the reading counts');
  const years = nuggets.getNugget('years.called').values;
  eq(years.fast + years.slow + years.usual + years.no_verdict, years.editions, 'chapter 10: the four columns are every race-year');
  const types = insights('archetypes.json').archetypes;
  ok(Math.abs(types.reduce((a, t) => a + t.share, 0) - 1) < 1e-6, 'chapter 03: the six types are every finish');
  const curves = insights('courses.json');
  eq(chapterGlyphs['chapter-08']?.series.length ?? 0, nuggets.getNugget('courses.named').guard ? curves.courses.filter((c) => c.curve?.length).length : 0, 'chapter 08: one line for each course with a pacing shape');
}
{ // No two chapters draw the same picture (2026-12-19: three drew the same square of a hundred).
  const kinds = CHAPTERS.map((c) => JSON.stringify(chapterGlyphs[c.id])).filter((g) => g !== 'null');
  eq(new Set(kinds).size, kinds.length, 'every chapter has a glyph of its own');
  ok(CHAPTERS.every((c) => chapterGlyphs[c.id]?.kind !== 'units'), 'no chapter draws a square of units');
}
{ // A reading of two figures is a line of its own: each figure beside its noun, the qualifiers kept.
  const o = insights('demographics.json').overall, line = rows.chapterLine({ lead: 'holds.gender' });
  if (nuggets.getNugget('holds.gender').guard) {
    eq(text(line), `${pct(o.women_slowdown)} of recorded women’s finishes had a sustained slowdown, ${pct(o.men_slowdown)} of men’s, at the same finish times`, 'chapter 07: the line');
    eq(bold(line), [pct(o.women_slowdown), pct(o.men_slowdown)], 'chapter 07: both shares in ink, from demographics.json');
    ok(o.men_slowdown > o.women_slowdown, 'chapter 07: under the reading\'s own guard');
  } else eq(line, null, 'chapter 07: no line without the guard');
  for (const c of CHAPTERS) if (c.lead !== 'holds.gender') eq(rows.chapterLine(c), null, `${c.id}: the reading's own figure and key`);
  for (const c of CHAPTERS) { const r = nuggets.readingOf(c.lead), l = rows.chapterLine(c); const words = l ? text(l) : `${r.value}${r.unit ?? ''} ${r.key ?? c.key}`; ok(words.length <= 104, `${c.id}: a line of three lines at most on a phone (${words.length} characters)`); }
}
{ // The contents as the page draws it: twelve entries, each a row linked to the page its reading is from.
  const ChapterList = require('../components/ui/ChapterList.tsx').default;
  const { IndexFigure } = require('../components/ui/IndexLine.tsx');
  const html = renderToStaticMarkup(React.createElement(ChapterList, { variant: 'expanded', readingOf: nuggets.readingOf, Figure: IndexFigure, glyphs: chapterGlyphs, lines: rows.chapterLines(), label: 'Contents' }));
  // 2026-12-19: the three parts keep their labels at every width (a desktop ran the twelve on as one grid).
  eq([...html.matchAll(/<p class="chapter-part-label t-kicker">([^<]*)<\/p>/g)].map((m) => m[1]), [1, 2, 3].map((p) => require('../lib/chapters.ts').partLabel(p)), 'the three parts, each under its label');
  ok(!/chapter-part-label \{ display: none/.test(read('app/styles/pages/research.css')), 'no width hides the part labels');
  const entries = html.split('<li class="chapter-entry"').slice(1);
  eq(entries.length, CHAPTERS.length, 'one entry a chapter');
  CHAPTERS.forEach((chapter, i) => {
    const entry = entries[i], n = nuggets.getNugget(chapter.lead), reading = nuggets.readingOf(chapter.lead);
    ok(entry.startsWith(` id="${chapter.id}"`), `${chapter.id}: its id, for /research#${chapter.id}`);
    const link = /<a\b[^>]*class="irow has-lead is-mat is-long"[^>]*>/.exec(entry);
    ok(link, `${chapter.id}: an index row with its marker`);
    const from = livePages(chapter).find((p) => p.nugget === chapter.lead);
    ok(from && link[0].includes(`href="${from.href}"`), `${chapter.id}: the row opens the page its reading is from`);
    ok(new RegExp(`<h2 class="irow-title">${chapter.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</h2>`).test(entry), `${chapter.id}: the chapter's name is the row's heading`);
    ok(entry.includes(`>${chapter.marker}</span>`), `${chapter.id}: its marker`);
    eq((entry.match(/<svg class="iglyph"/g) || []).length, n.guard && reading ? 1 : 0, `${chapter.id}: one glyph while the guard holds, none otherwise`);
    const own = rows.chapterLine(chapter);
    if (reading && own) eq([...entry.matchAll(/<b class="irow-figure">([^<]*)<\/b>/g)].map((m) => m[1]), bold(own), `${chapter.id}: its figures in ink`);
    else if (reading) ok(entry.includes(`<b class="irow-figure"><span aria-hidden="true">${reading.value}${reading.unit ?? ''}</span>`), `${chapter.id}: the figure in ink`);
    // 2026-12-19: the page the row itself opens is not listed again under it (two targets side by side, one address).
    eq((entry.match(/class="chapter-page-link"/g) || []).length, livePages(chapter).length + (chapter.hub ? 1 : 0) - 1, `${chapter.id}: every other page of the chapter under it`);
    ok(![...entry.matchAll(/<a\b[^>]*class="chapter-page-link"[^>]*href="([^"?#]*)/g)].some((m) => m[1] === from.href) && ![...entry.matchAll(/<a\b[^>]*href="([^"?#]*)[^>]*class="chapter-page-link"/g)].some((m) => m[1] === from.href), `${chapter.id}: the row's own page is not linked twice`);
    if (chapter.lead.startsWith('half.') && reading) ok(/data-half-link="linked"/.test(link[0]) && entry.includes('Half-to-marathon comparison'), `${chapter.id}: a half reading is a link that carries the distance label`);
  });
}

// ================================================================= /charts =================================================================
const catalog = json('lib/charts/catalog.json');
const { chartPageState } = require('../lib/charts/page.ts');
const { chartWords } = require('../lib/charts/registry.ts');
const tone = (t) => (t === 'signal' ? 'signal' : t === 'ink' || t === 'ink2' ? 'ink' : 'quiet');
/** How many marks a spec holds and how many of them carry the signal: counted here from the spec, form by form. */
function specMarks(spec) {
  const tally = (tones) => ({ total: tones.length, signal: tones.filter((t) => t === 'signal').length });
  switch (spec.form) {
    case 'bars': case 'dumbbell': case 'range': case 'slope': return tally(spec.rows.map((r) => tone(r.tone)));
    // 2026-12-19: a figure alone is one quiet bar, so every row has a glyph (chart 23 was the one row without).
    case 'big': return spec.compare?.length ? tally(spec.compare.map((c) => tone(c.tone))) : { total: 1, signal: 0 };
    case 'columns': return tally(spec.cols.map((c) => tone(c.tone)));
    case 'histogram': return tally(spec.bins.map((b) => tone(b.tone)));
    case 'lines': return tally(spec.series.map((s) => tone(s.tone)));
    case 'scatter': return tally(spec.points.map((p) => tone(p.tone)));
    case 'strip': return tally(spec.groups.flatMap((g) => g.dots.map((d) => tone(d.tone))));
    case 'pyramid': return tally(spec.rows.flatMap((r) => [tone(r.toneLeft ?? r.tone), tone(r.toneRight ?? r.tone)]));
    case 'stacked': return { total: spec.rows.reduce((a, r) => a + r.parts.filter((v) => v > 0).length, 0), signal: spec.rows.reduce((a, r) => a + r.parts.filter((v, i) => v > 0 && spec.parts[i].tone === 'signal').length, 0) };
    case 'waffle': return { total: spec.parts.reduce((a, p) => a + Math.round(p.share * 100), 0), signal: spec.parts.filter((p) => p.tone === 'signal').reduce((a, p) => a + Math.round(p.share * 100), 0) };
    case 'heatmap': return { total: spec.cells.flat().filter((v) => v !== null).length, signal: (spec.highlight ?? []).length };
    default: return null;
  }
}
/** The numbers a glyph holds, flattened, for comparing with the spec's own. */
function specValues(spec) {
  switch (spec.form) {
    case 'bars': return spec.rows.map((r) => r.value);
    case 'big': return spec.compare?.length ? spec.compare.map((c) => c.value) : [spec.value];
    case 'columns': return spec.cols.map((c) => c.value);
    case 'histogram': return spec.bins.map((b) => b.v);
    case 'dumbbell': return spec.rows.flatMap((r) => [r.a, r.b]);
    case 'range': return spec.rows.flatMap((r) => [r.lo, r.mid, r.hi]);
    case 'lines': return spec.series.flatMap((s) => s.points.flat());
    case 'scatter': return spec.points.flatMap((p) => [p.x, p.y]);
    case 'strip': return spec.groups.flatMap((g) => g.dots.map((d) => d.v));
    case 'pyramid': return spec.rows.flatMap((r) => [r.left, r.right]);
    case 'stacked': return spec.rows.flatMap((r) => r.parts);
    case 'waffle': return spec.parts.map((p) => Math.round(p.share * 100));
    case 'heatmap': return spec.cells.flat().map((v) => (v === null ? -1 : v));
    default: return null;
  }
}
function glyphValues(g) {
  switch (g.kind) {
    case 'bars': case 'cols': return g.values;
    case 'dumbbell': return g.rows.flatMap((r) => [r.a, r.b]);
    case 'range': return g.rows.flatMap((r) => [r.lo, r.mid, r.hi]);
    case 'lines': return g.series.flatMap((s) => s.points.flat());
    case 'points': return g.points.flatMap((p) => [p.x, p.y]);
    case 'dots': return g.rows.flatMap((row) => row.map((d) => d.v));
    case 'pyramid': return g.rows.flatMap((r) => [r.left, r.right]);
    case 'stack': return g.rows.flat();
    case 'units': return g.parts.map((p) => p.n);
    case 'cells': return g.cells.flat().map((v) => (v === null ? -1 : v));
    default: return null;
  }
}
const chartRows = rows.chartRows();
eq(chartRows.map((r) => r.number), catalog.map((c) => c.number), 'one row a chart, in series order');
eq(chartRows.length, 100, 'one hundred charts: the count the page says in words');
let fallen = 0, withGlyph = 0;
catalog.forEach((item, i) => {
  const r = chartRows[i], file = json(`public/data/charts/${item.slug}.json`), where = `/charts ${item.number}`;
  const words = chartWords(item, file), spec = chartPageState(item, file).plot;
  eq([r.href, r.title, r.guard], [`/charts/${item.number}`, words.title, words.guard], `${where}: its address, title and guard`);
  eq(text(r.line), words.plain, `${where}: the line is the chart's takeaway, or its fallback`);
  ok(r.title.length <= 47, `${where}: a title of 47 characters at most`);
  const accent = /\*([^*]+)\*/.exec(words.headline);
  eq(bold(r.line), accent ? [accent[1]] : [], `${where}: the figure is the takeaway's one accent`);
  if (!words.guard) {
    fallen++;
    eq(bold(r.line), [], `${where}: a fallback picks out no figure`);
    eq(text(r.line), words.fallback, `${where}: and says the neutral sentence`);
    ok(!r.glyph || glyphs.signalMarks(r.glyph) === 0, `${where}: and its drawing marks no reading`);
  }
  const marks = specMarks(spec), values = specValues(spec);
  ok(marks && values, `${where}: this script counts the ${spec.form} form`);
  eq(r.theme, item.theme, `${where}: its topic`);
  ok(values.length > 0, `${where}: something to draw`);
  if (spec.form === 'big' && !spec.compare?.length) eq(r.glyph, { kind: 'bars', values: [spec.value], tones: ['quiet'] }, `${where}: a figure alone is one quiet bar`);
  withGlyph++;
  ok(r.glyph, `${where}: the row has its glyph`);
  near(glyphValues(r.glyph), values, `${where}: the glyph holds the spec's own numbers`);
  eq(glyphs.signalMarks(r.glyph), spec.form === 'waffle' ? spec.parts.filter((p) => p.tone === 'signal' && Math.round(p.share * 100) > 0).length : marks.signal, `${where}: the signal is on the marks the chart lights, and no other`);
  if (words.guard && file.plot === spec) ok(true);
  const d = checkDrawing(r.glyph, where);
  if (spec.form === 'dumbbell') {
    // An open end and a filled end a row; the filled end of a quiet row is ink.
    ok(new RegExp(`data-mark="open" data-n="${spec.rows.length}"`).test(d.html) && d.total === spec.rows.length && d.tones.signal === marks.signal, `${where}: two ends a row (${JSON.stringify(d.tones)})`);
  } else if (spec.form === 'heatmap') {
    eq((d.html.match(/data-mark="cell"/g) || []).length + d.tones.signal, marks.total, `${where}: one cell a value`);
    eq(d.tones.signal, marks.signal, `${where}: the lit cells`);
  } else if (spec.form === 'range') {
    eq([d.total, d.tones.signal], [marks.total, marks.signal], `${where}: one middle a row`);
  } else {
    eq([d.total, d.tones.signal], [marks.total, marks.signal], `${where}: the glyph draws every mark of the spec, the signal ones in orange (${JSON.stringify(d.tones)})`);
  }
});
eq(withGlyph, chartRows.length, 'every chart has a glyph');
{
  const accent = rows.accentLine('Only *8.7%* of finishes ran it.');
  eq(accent, ['Only ', { b: '8.7%' }, ' of finishes ran it.'], 'accentLine splits a takeaway at its accent');
  eq(rows.accentLine('The share, race by race.'), ['The share, race by race.'], 'and leaves a plain sentence whole');
}

// ============================================================ The pages' sources ============================================================
// No figure is typed into the three pages or the row component: the words between tags hold no digit but a goal time.
const strip = (source) => source.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
for (const file of ['app/tools/page.tsx', 'app/charts/page.tsx', 'app/research/(hub)/page.tsx', 'components/ui/IndexRow.tsx', 'components/ui/IndexLine.tsx']) {
  const source = strip(read(file));
  const body = source.slice(source.indexOf('return'));
  const typed = [...body.matchAll(/>([^<>{}]*\d[^<>{}]*)</g)].map((m) => m[1].trim()).filter(Boolean);
  eq(typed, [], `${file}: no figure typed between tags`);
  ok(!/\b(arithmetic|your chance|the wall)\b/i.test(source), `${file}: none of the words the site never uses`);
}
ok(!/ChapterCrumbs|MarkerBadge/.test(read('components/tools/ToolShell.tsx')), 'a tool page\'s header carries no chapter marker or number');
ok(!/Plan your race/.test(read('lib/tools/registry.ts') + read('lib/chapters.ts') + read('components/SiteNav.tsx') + read('app/(home)/page.tsx') + read('lib/nuggets/tools.ts')), 'the planner has one name, "Plan a race"');
{
  const css = read('app/styles/components/index-row.css');
  ok(/\.irow-title \{[^}]*text-wrap: pretty/.test(css) && !/\.irow-title[^{]*\{[^}]*text-wrap: balance/.test(css), 'a row\'s title is never balanced into short lines');
  ok(/\.iglyph \{[^}]*width: 96px; height: 48px/.test(css), 'the glyph is 96 × 48');
  // 2026-12-19: lists that have an order read down three columns (CSS columns), the chapters across three (a grid).
  ok(/@media \(min-width: 1180px\) \{\s*\.irows\.is-grid \{ grid-template-columns: repeat\(3, minmax\(0, 1fr\)\); column-gap: 56px; \}\s*\.irows\.is-flow \{ columns: 3; \}/.test(css), 'three columns with a 56 px gap on a desktop');
  ok(/\.irows\.is-flow > li \{ break-inside: avoid;/.test(css), 'a row never breaks across two columns');
  ok(/\.door \{[^}]*min-height: 56px/.test(css), 'a door is a 56 px row');
  ok(/\.chart-filter-chip \{[^}]*min-height: 44px/.test(css), 'a topic chip is a 44 px target');
  ok(/\.irow \{[^}]*min-height: 84px/.test(css), 'a row is a tap target of 84 px or more');
}

// ================================================================ The build ================================================================
if (process.argv.includes('--build')) {
  const out = (rel) => { const file = path.join(ROOT, 'out', rel); assert.ok(fs.existsSync(file), `${rel} is in the export (run npm run build first)`); return fs.readFileSync(file, 'utf8'); };
  const plain = (html) => html.replace(/<span class="sr-only">[\s\S]*?<\/span>/g, '').replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#x27;/g, '\'').replace(/&quot;/g, '"').replace(/\u2060/g, '').replace(/\s+/g, ' ').trim();
  const norm = (s) => s.replace(/\u2060/g, '').replace(/\s+/g, ' ').trim();
  const h1 = (html) => { const all = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)]; return all.length === 1 ? plain(all[0][1]) : `(${all.length} h1 elements)`; };
  const rowsOf = (html) => [...html.matchAll(/<a\b[^>]*class="irow[^"]*"[^>]*>[\s\S]*?<\/a>/g)].map((m) => m[0]);

  { // /tools
    const html = out('tools.html');
    eq(h1(html), 'Tools', '/tools: one H1, the menu\'s word');
    const built = rowsOf(html);
    eq(built.length, tools.length, '/tools: every row');
    tools.forEach((t, i) => {
      ok(built[i].includes(`data-index-row="${t.key}"`) && new RegExp(`href="${t.href}(?:\\?[^"]*)?"`).test(built[i]), `/tools ${t.key}: in its place, linked to ${t.href}`);
      eq(plain(/<h3 class="irow-title">([\s\S]*?)<\/h3>/.exec(built[i])[1]), t.title, `/tools ${t.key}: its name`);
      eq(plain(/<span class="irow-line">([\s\S]*?)<\/span>(?=<svg|<\/a>)/.exec(built[i])[1]), norm(text(t.line.mi)), `/tools ${t.key}: its line`);
      eq(/<svg class="iglyph"[\s\S]*<\/svg>/.exec(built[i])?.[0], markup(t.glyph), `/tools ${t.key}: its glyph`);
    });
    // Each tool page opens on its one name, with no chapter plate over it.
    for (const t of registry.TOOLS) {
      const page = out(`tools/${t.slug}.html`);
      eq(h1(page), t.title, `/tools/${t.slug}: the H1 is the tool's name`);
      const header = /<header class="tool-header"[\s\S]*?<\/header>/.exec(page);
      // December 19, 2026: the planner opens on its H1 with no crumb (the menu names the page itself; the spec's
      // section 2 draws it so), so the "Tools" crumb is required of every tool but it, and it must carry none.
      const crumb = /href="\/tools(?:\?[^"]*)?"[^>]*>Tools</.test(header ? header[0] : '');
      ok(header && !/marker-badge|Chapter \d/.test(header[0]) && (t.slug === 'plan' ? !crumb && !/reading-crumbs/.test(header[0]) : crumb), `/tools/${t.slug}: ${t.slug === 'plan' ? 'no crumb over the H1' : 'a plain "Tools" crumb'}, no chapter marker`);
    }
    for (const page of ['index.html', 'tools.html', 'tools/plan.html', 'research.html', 'courses.html']) ok(!/Plan your race/.test(out(page).replace(/<script[\s\S]*?<\/script>/g, '')), `${page}: the planner is "Plan a race" wherever it is named`);
  }
  { // /research
    const html = out('research.html');
    eq(h1(html), 'Research', '/research: one H1, the menu\'s word');
    const built = rowsOf(html);
    eq(built.length, CHAPTERS.length, '/research: a row a chapter');
    CHAPTERS.forEach((chapter, i) => {
      const reading = nuggets.readingOf(chapter.lead), n = nuggets.getNugget(chapter.lead);
      eq(plain(/<h2 class="irow-title">([\s\S]*?)<\/h2>/.exec(built[i])[1]), chapter.title, `/research ${chapter.id}: its name`);
      // 2026-12-19: a reading of two figures is a sentence of its own (each figure beside its noun), recounted above.
      const own = rows.chapterLines()[chapter.id];
      if (reading && n.guard && own) ok(plain(built[i]).includes(norm(text(own))), `/research ${chapter.id}: its two figures, each beside its noun`);
      else if (reading) ok(plain(built[i]).includes(norm(`${reading.value}${reading.unit ?? ''}`)), `/research ${chapter.id}: its figure in the line`);
      eq(/<svg class="iglyph"[\s\S]*<\/svg>/.exec(built[i])?.[0] ?? null, n.guard && reading && chapterGlyphs[chapter.id] ? markup(chapterGlyphs[chapter.id]) : null, `/research ${chapter.id}: its glyph`);
    });
    const { countWord } = require('../lib/nuggets/format.ts');
    ok(plain(html).includes(`The race, start to finish, in ${countWord(CHAPTERS.length)} chapters`), '/research: the chapters counted in the dek');
  }
  { // /charts
    const html = out('charts.html');
    eq(h1(html), `Top ${chartRows.length} charts`, '/charts: one H1 with the count of the catalog');
    const built = rowsOf(html);
    eq(built.length, chartRows.length, '/charts: a row a chart');
    chartRows.forEach((r, i) => {
      ok(built[i].includes(`data-index-row="${r.number}"`) && new RegExp(`href="${r.href}(?:\\?[^"]*)?"`).test(built[i]), `/charts ${r.number}: in its place`);
      eq(plain(/<span class="irow-lead">([\s\S]*?)<\/span>/.exec(built[i])[1]), String(r.number), `/charts ${r.number}: its number`);
      eq(plain(/<span class="irow-title">([\s\S]*?)<\/span>/.exec(built[i])[1]), norm(r.title), `/charts ${r.number}: its title`);
      // 2026-12-19: a chart's row is its title (its finding) and its glyph; the takeaway sentence opens the chart's own
      // page and is not repeated on the hub, where a hundred of them ran to twenty phone screens.
      ok(!/class="irow-line"/.test(built[i]) && /class="irow has-lead is-no is-title"/.test(built[i]), `/charts ${r.number}: a title and a glyph, no sentence`);
      eq(/<svg class="iglyph"[\s\S]*<\/svg>/.exec(built[i])?.[0] ?? null, r.glyph ? markup(r.glyph) : null, `/charts ${r.number}: its glyph`);
    });
    // 2026-12-19: the line for a series with a chart in the fallback state no longer says a chart is a picture.
    ok(plain(html).includes(chartRows.every((r) => r.guard) ? 'One hundred findings, one picture each.' : 'One hundred pictures of how marathons are run.'), '/charts: "findings" only while every chart states one');
    // The topics: one radio each with its count, "All" chosen, and every row carries its topic for the style sheet.
    const { THEME_NAMES } = require('../lib/charts/types.ts');
    const chips = [...html.matchAll(/<label class="chart-filter-chip"><input type="radio" name="chart-topic"([^>]*)\/?>(?:<!-- -->)?<span>([^<]*)<\/span><i>(\d+)<\/i><\/label>/g)].map((m) => [/value="([^"]*)"/.exec(m[1])[1], m[2], Number(m[3]), /checked/.test(m[1])]);
    const themes = Object.keys(THEME_NAMES).filter((k) => catalog.some((c) => c.theme === k));
    eq(chips, [['all', 'All', catalog.length, true], ...themes.map((k) => [k, THEME_NAMES[k].replace('&', '&amp;'), catalog.filter((c) => c.theme === k).length, false])], '/charts: a chip a topic with the count of its charts, All first and chosen');
    eq(chips.slice(1).reduce((a, c) => a + c[2], 0), catalog.length, '/charts: the topics\' counts add up to the series');
    eq([...html.matchAll(/<li data-theme="([^"]*)"><a\b[^>]*data-index-row="(\d+)"/g)].map((m) => `${m[2]}:${m[1]}`), catalog.map((c) => `${c.number}:${c.theme}`), '/charts: every row carries its topic');
    const sheet = read('app/styles/components/index-row.css');
    for (const k of themes) ok(sheet.includes(`.charts-hub:has(input[value="${k}"]:checked) .irows > li:not([data-theme="${k}"])`), `/charts: the style sheet filters to ${k}`);
  }
  { // The doors at each index page's foot, and one head: an H1 and a dek, no chapter plate.
    const { countWord } = require('../lib/nuggets/format.ts');
    const chapters = `All ${countWord(CHAPTERS.length)} chapters`, charts = `Top ${chartRows.length} charts`;
    const DOORS = {
      'tools.html': [['/runners', 'Find a runner'], ['/courses', 'Courses'], ['/research', 'Research']],
      'research.html': [['/stories', 'All stories'], ['/analyses', 'All analyses'], ['/charts', charts], ['/half', 'The half marathon']],
      'charts.html': [['/research', chapters], ['/tools/plan', 'Plan a race']],
      'stories.html': [['/research', chapters], ['/analyses', 'All analyses'], ['/charts', charts]],
      'analyses.html': [['/research', chapters], ['/stories', 'All stories'], ['/charts', charts]],
      'courses.html': [['/tools/course-chooser', 'Course chooser'], ['/analyses/course-comparison', 'Compare the courses'], ['/research', 'Research']],
    };
    for (const [file, doors] of Object.entries(DOORS)) {
      const html = out(file), main = /<main\b[\s\S]*<\/main>/.exec(html)[0];
      const nav = /<nav class="doors"[\s\S]*?<\/nav>/.exec(main);
      ok(nav, `${file}: closes on its doors`);
      eq([...nav[0].matchAll(/<a\b[^>]*href="([^"?#]*)[^>]*>([\s\S]*?)<\/a>/g)].map((m) => [m[1], plain(m[2])]), doors, `${file}: its doors`);
      ok(/<header class="index-hero"[^>]*><h1 class="t-title">(?:[^<]|<!-- -->)*<\/h1><p class="index-dek">/.test(main), `${file}: the family's head, an H1 and a dek`);
      ok(!/reading-crumbs|chapter-end|data-reading=|page-feedback/.test(main), `${file}: no chapter plate, reading bar or chapter foot on an index page`);
      for (const [href] of doors) ok(fs.existsSync(path.join(ROOT, 'out', `${href.slice(1)}.html`)), `${file}: the door to ${href} opens a page`);
    }
  }
  { // /stories and /analyses: the same row as /research (a marker, a serif title, one line with the figure in ink).
    for (const file of ['stories.html', 'analyses.html']) {
      const built = rowsOf(out(file));
      ok(built.length >= 5, `${file}: its rows`);
      for (const r of built) {
        ok(/class="irow has-lead is-mat is-plain"/.test(r) && /<h2 class="irow-title">/.test(r) && /class="marker-badge/.test(r) && !/<svg class="iglyph"/.test(r), `${file}: an index row with its chapter's marker`);
        if (/class="irow-line"/.test(r)) ok(/<b class="irow-figure">/.test(r), `${file}: a line states its figure in ink`);
      }
      ok(!/page-list-title|page-reading|big-number/.test(out(file).replace(/<script[\s\S]*?<\/script>/g, '')), `${file}: no second row shape`);
    }
    // The two-figure reading reads the same on /stories as on /research.
    const line = rows.nuggetLine('holds.gender');
    if (line) ok(plain(out('stories.html')).includes(norm(text(line))), '/stories: women and men, each figure beside its noun');
  }
}

console.log(`verify-index: ${tools.length} tools, ${CHAPTERS.length} chapters and ${chartRows.length} charts (${withGlyph} with a glyph, ${fallen} in the fallback state): every line and glyph recounts from the data${process.argv.includes('--build') ? ', and the built pages carry them' : ''} (${checks} checks)`);
