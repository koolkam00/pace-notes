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
const norm = (s) => s.replace(/\u2060/g, '').replace(/\s+/g, ' ').trim();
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
/** The dots of a drawing: filled circles drawn as two arcs each, no two of them touching. */
function apart(html, where) {
  const dots = [...html.matchAll(/M([\d.-]+) ([\d.-]+)a([\d.]+) /g)].map((m) => ({ x: Number(m[1]) + Number(m[3]), y: Number(m[2]), r: Number(m[3]) }));
  ok(dots.length > 1, `${where}: its dots (${dots.length})`);
  for (let i = 0; i < dots.length; i++) for (let j = 0; j < i; j++) {
    const d = Math.hypot(dots[i].x - dots[j].x, dots[i].y - dots[j].y);
    ok(d >= dots[i].r + dots[j].r + 0.8, `${where}: no two dots touch (${d.toFixed(2)})`);
  }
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
    // 2026-12-22: bold is a finding's figure; a count of what a tool offers or an example time is a plain word of its line.
    eq(bold(t.line.mi).length > 0, ['compare', 'course-chooser', 'weather-match'].includes(t.key), `${t.key}: bold on a finding from the results, and on nothing else`);
    ok(bold(t.line.mi).every((b) => /^\d+%$/.test(b)), `${t.key}: a bold figure is a share of finishes`);
    ok(t.glyph, `${t.key}: the row has its glyph`);
    checkDrawing(t.glyph, `/tools ${t.key}`);
  }
  eq(tools.filter((t) => t.group === 'race').map((t) => t.key).slice(0, 4), ['plan', 'compare', 'course-chooser', 'pace-band'], 'the race tools in the order of a race');
  // One orange reading at most, and only on a row whose nugget's guard stands behind it, or (2026-12-22) on the one
  // course whose share the course chooser's line states.
  const lit = tools.filter((t) => glyphs.signalMarks(t.glyph) > 0).map((t) => t.key).sort();
  ok(lit.every((k) => ['course-chooser', 'projector', 'weather-match'].includes(k)), `only the rows that state a reading carry the signal (${lit})`);
  for (const t of tools) ok(glyphs.signalMarks(t.glyph) <= 1, `${t.key}: one orange mark at most`);
}

{ // Plan a race: the planner's courses; the corrected profile of the terrain course with the most climb, and the mats.
  const r = row('plan');
  const { plannerCourses } = require('../lib/tools/plan-courses.ts');
  const offered = plannerCourses();
  eq(text(r.line.mi), `Splits and a pace card for your goal on ${offered.length} courses`, 'plan: the count is the courses the planner offers');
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
  const at4 = insights('tools/course-goal.json').rows.filter((x) => x.goal === GOAL), shares = at4.map((x) => x.under);
  ok(shares.length >= 3, 'chooser: courses at 4:00');
  // 2026-12-23: what the tool is for, where the pace was measured, and the two ends by the name of their course (a bare
  // range with 4:00 twice took two readings).
  const ends = [...at4].sort((a, b) => b.under - a.under), top = ends[0], low = ends.at(-1);
  eq(text(r.line.mi), `Of finishes on 4:00 pace through 20K, ${pct(top.under)} made it in ${top.city}, ${pct(low.under)} in ${low.city}`, 'chooser: the line');
  eq(bold(r.line.mi), [pct(Math.max(...shares)), pct(Math.min(...shares))], 'chooser: the highest and the lowest course');
  ok(top.under > ends[1].under && low.under < ends.at(-2).under, 'chooser: one course at each end');
  near(r.glyph.rows[0].map((d) => d.v), shares, 'chooser: one dot a course');
  // 2026-12-22: filled dots, the highest course (the line's larger figure) in orange, dots that would overlap standing above
  // and below one another (open rings on the axis read as one grey scribble).
  eq(r.glyph.rows[0].map((d) => d.tone), shares.map((v) => (v === Math.max(...shares) ? 'signal' : 'quiet')), 'chooser: the highest course is the one lit');
  eq(r.glyph.max, Math.max(...shares), 'chooser: across the whole width');
  apart(markup(r.glyph), 'chooser');
  eq([r.glyph.rows.length, r.glyph.min], [1, 0], 'chooser: one row from zero');
  ok(Math.min(...shares) < Math.max(...shares), 'chooser: two different figures');
}
{ // Pace band: the eight mats and the half.
  const r = row('pace-band');
  eq(text(r.line.mi), 'A printable wristband, every 5K', 'band: what it makes');
  near(r.glyph.cuts, MATS.map((k) => k / KM), 'band: a cut at each mat');
  near(r.glyph.ring, 0.5, 'band: the ring at the half');
}
{ // Finish-time predictor: the tool's example (a half marathon) and the published exponents it opens on.
  const r = row('predictor');
  const predictor = require('../lib/tools/predictor.ts');
  eq(predictor.PREDICTOR_EXAMPLE, { key: 'half', seconds: 6900 }, 'predictor: the example is a 1:55 half');
  eq(text(r.line.mi), 'A marathon range from a recent race, such as a 1:55 half', 'predictor: the line names the example');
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
  // 2026-12-22: the line states both shares the glyph draws (it left the second bar unnamed).
  eq(text(r.line.mi), `${pct(warm.sd)} of finishes at ${hm(GOAL)} pace had a sustained slowdown on a warm morning, ${pct(ref.sd)} on a cool one`, 'weather: both shares');
  // 2026-12-23: both figures in ink, as the course chooser's two are (one of a pair in bold read as a slip).
  eq(bold(r.line.mi), [pct(warm.sd), pct(ref.sd)], 'weather: both shares in ink');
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
  // 2026-12-23: the line says who the tool is for ("Type your time at 25K" read as something to do mid-race); the window is the glyph's.
  eq(text(r.line.mi), 'Following someone? Type their last split and see when others on that pace finished', 'projector: the line');
  eq(drawn(r.glyph).tones, { quiet: 0, ink: 0, signal: 1 }, 'projector: the window is the one orange mark');
}
{ // Split check: the example race, section by section, against its own average pace.
  const r = row('split-check');
  const t = require('../lib/tools/splits.ts').SPLIT_EXAMPLE.split(',').map((s) => { const [h, m, sec] = s.split(':').map(Number); return h * 3600 + m * 60 + sec; });
  const at = [...MATS, KM];
  // 2026-12-24: "Enter", as on /runners and /report: the tool takes typed or pasted times.
  eq([t.length, text(r.line.mi)], [9, 'Enter your 5K splits and see where you slowed'], 'split check: nine mat times, and what they are for');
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
  eq(text(r.line.mi), `Pace, time and distance: 4:00 is ${clock(Math.round((GOAL * 60 / KM) * MILE))} per mile`, 'calculator: 4:00 per mile');
  eq(text(r.line.km), `Pace, time and distance: 4:00 is ${clock(Math.round(GOAL * 60 / KM))} per km`, 'calculator: 4:00 per km');
  // 2026-12-19: the example goal as an even-pace line over the mats (it was a row of ticks, a picture of nothing).
  eq(r.glyph, { kind: 'lines', series: [{ points: [[0, 0], [KM, GOAL]], tone: 'ink' }], x: [0, KM], y: [0, GOAL], ticks: MATS }, 'calculator: 4:00 at an even pace, a tick at each mat');
}
{ // Qualifying checker: one race's standards, a step an age group (2026-12-23: every race's youngest band as dots said nothing of standards or age).
  const r = row('qualifying');
  const { STANDARDS } = require('../lib/tools/qualifying.ts');
  eq(text(r.line.mi), `Your time against the standards of ${STANDARDS.length} races, for your age`, 'qualifying: the races with standards');
  const { bands } = STANDARDS[0], starts = bands.map((b) => b.min), close = 2 * starts.at(-1) - starts.at(-2);
  ok(starts.every((v, i) => !i || v === bands[i - 1].max + 1), 'qualifying: each age group starts where the one before it ends');
  const want = (of) => bands.flatMap((b, i) => [[starts[i], b[of]], [starts[i + 1] ?? close, b[of]]]);
  eq(r.glyph.series, [{ points: want('women'), tone: 'quiet' }, { points: want('men'), tone: 'ink' }], 'qualifying: the first race\'s standards by age, the women\'s and the men\'s, the last group as wide as the one before it');
  const all = bands.flatMap((b) => [b.men, b.women]);
  eq([r.glyph.kind, r.glyph.x, r.glyph.y], ['lines', [starts[0], close], [Math.min(...all), Math.max(...all)]], 'qualifying: from the quickest standard to the slowest, over every age');
}
{ // The pace charts: how many goals each lists, and its half-hour goals as even-pace lines.
  const charts = require('../lib/tools/pace-chart.ts');
  for (const [key, chart] of [['marathon-pace-chart', charts.MARATHON_CHART], ['half-marathon-pace-chart', charts.HALF_CHART]]) {
    const r = row(key);
    // December 23, 2026: the goals, their ends (never parted at a line's end) and what each has, in one short line.
    eq(text(r.line.mi), `${chart.goals.length} goals, ${hm(chart.goals[0])} to\u00a0${hm(chart.goals.at(-1))}, every\u00a05K`, `${key}: its goals`);
    const lines = chart.goals.filter((goal) => goal % 30 === 0);
    eq(r.glyph.series.map((s) => s.points), lines.map((goal) => [[0, 0], [chart.km, goal]]), `${key}: a line for each half-hour goal`);
    // 2026-12-22: each chart on its own axes (on the marathon's, the half's fan filled a quarter of its box).
    eq([r.glyph.x, r.glyph.y], [[0, chart.km], [0, Math.max(...chart.goals)]], `${key}: on its own axes`);
    ok(fs.existsSync(path.join(ROOT, 'app/tools', key)), `${key}: a route`);
  }
}

{ // Pace for one goal: the goal pages, entered at the example goal; even pace, and the sections finishes just under it ran.
  const r = row('goal-pace');
  const charts = require('../lib/tools/pace-chart.ts');
  eq([r.href, r.group, r.title], [`/tools/marathon-pace/${hm(GOAL).replace(':', '-')}`, 'reference', 'Pace for one goal'], 'goal pages: the row opens the example goal');
  ok(charts.GOAL_PAGE_MINUTES.includes(GOAL), 'goal pages: the example goal has a page');
  // 2026-12-23: the open page shows how finishes held up, not their splits (those are in its tables).
  eq(text(r.line.mi), `Even splits, and how recorded finishes held up: ${charts.GOAL_PAGE_MINUTES.length} goals, ${hm(charts.GOAL_PAGE_MINUTES[0])} to\u00a0${hm(charts.GOAL_PAGE_MINUTES.at(-1))}`, 'goal pages: how many, from and to');
  const all = insights('tools/pace-band/all/all.json').groups.all, i = all.g.indexOf(GOAL);
  ok(i >= 0 && all.n[i] >= 100, 'goal pages: the window under the example goal is published, on 100 finishes or more');
  const run = all.s50[i], even = (GOAL * 60) / KM;
  eq(run.length, 9, 'goal pages: nine sections');
  // 2026-12-22: a column for each full 5K against the even pace (its zero line), quicker upward: two crossing lines read as noise.
  eq([r.glyph.kind, r.glyph.tones], ['cols', MATS.map(() => 'ink')], 'goal pages: a column for each of the eight full 5Ks, all ink');
  near(r.glyph.values, MATS.map((_, k) => even - run[k]), 'goal pages: the median pace of each section against the even pace');
  ok(r.glyph.values.some((x) => x > 0) && r.glyph.values.some((x) => x < 0), 'goal pages: sections either side of even');
}

// ================================================================ /research ================================================================
const { CHAPTERS, livePages } = require('../lib/chapters.ts');
const nuggets = require('../lib/nuggets/index.ts');
/** Each lead's glyph, recounted from the files (and, for a reading only its nugget computes, the nugget's values). */
const RECOUNT = {
  'field.median': (v) => ({ kind: 'cols', values: fieldBins(), tones: fieldBins().map(() => 'quiet'), needle: (v.median_min - 120) / 300, needleTone: 'signal' }),
  // 2026-12-22: the gap at the first mat, 20K and the finish as dots on a line, the finish (the reading) in orange.
  'kick.bank': (v) => ({ kind: 'lines', series: [{ points: [[0, 0], [5, v.open_s], [20, v.open_s], [KM, v.finish_s]], tone: 'ink', dots: true }, { points: [[KM, v.finish_s]], tone: 'signal' }], x: [0, KM], y: [Math.max(0, v.open_s, v.finish_s), Math.min(0, v.open_s, v.finish_s)], zero: 0 }),
  'types.top': () => { const s = insights('archetypes.json').archetypes.map((a) => a.share).sort((a, b) => b - a); return { kind: 'cols', values: s, tones: s.map((_, i) => (i < 2 ? 'signal' : 'quiet')) }; },
  // 2026-12-19: three chapters drew the same square of a hundred; each now draws its own data.
  'checkpoint.under': (v) => {
    // The share under the goal in its 2-minute band at the mat, from the all-course checkpoint table, and the rest.
    const personal = json('public/data/packs/ext_personalized_guide/summary.json'), under = require('../lib/personalized.ts').percentUnder;
    const table = json(`public/data/packs/ext_personalized_guide/tables/${personal.cities.find((c) => c.city === 'All courses').checkpoint_file}`);
    const band = Math.floor((v.goal_min * v.mat_km) / KM / 2) * 2;
    const cell = table.rows.find((r) => r.checkpoint === v.mat_km && r.trend === 'all' && r.age === 'all' && r.gender === 'all' && r.elapsed === band);
    assert.ok(cell && cell.n >= 100, 'chapter 04: its band holds 100 finishes or more');
    const share = under(cell, v.goal_min) / 100;
    assert.ok(Math.abs(share - v.share) < 1e-12, 'chapter 04: the reading is the band\'s share');
    // 2026-12-22: a bar split at the share, as chapter 05's (a curve with a dot on it said nothing at 96 px).
    return { kind: 'stack', rows: [[share, 1 - share]], tones: ['signal', 'quiet'] };
  },
  'slowdown.onset': (v) => ({ kind: 'stack', rows: [[v.late / v.total, 1 - v.late / v.total]], tones: ['signal', 'quiet'] }),
  'round.top': (v) => { const b = times.histogram.filter((x) => x.minute >= v.minutes - 20 && x.minute < v.minutes + 20); return { kind: 'cols', values: b.map((x) => x.all), tones: b.map((x) => (x.minute === v.minutes - 1 ? 'signal' : x.minute === v.minutes ? 'ink' : 'quiet')) }; },
  // 2026-12-22: on an axis from 0 to 50%, drawn under it.
  'holds.gender': () => { const o = insights('demographics.json').overall; assert.ok(Math.max(o.men_slowdown, o.women_slowdown) <= 0.5); return { kind: 'dumbbell', rows: [{ a: o.men_slowdown, b: o.women_slowdown, tone: 'signal' }], min: 0, max: 0.5, base: true }; },
  'courses.named': () => {
    // 2026-12-23: the share named right against chance, as two bars (every course's curve in grey stated no reading).
    const id = insights('courses.json').identification;
    return { kind: 'bars', values: [id.correct / id.editions_tested, id.chance], tones: ['signal', 'quiet'] };
  },
  'weather.pairs': () => { const p = insights('courses.json').weather.pairs; return { kind: 'bars', values: [p.hotter_slowed_more, p.total - p.hotter_slowed_more], tones: ['signal', 'quiet'] }; },
  'years.called': (v) => ({ kind: 'cols', values: [v.fast, v.usual, v.no_verdict, v.slow], tones: ['signal', 'quiet', 'quiet', 'signal'] }) /* 2026-12-22: fast at one end, slow at the other, the rest between them */,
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
  'types.top': () => { const s = insights('archetypes.json').archetypes.map((a) => a.share).sort((a, b) => b - a); return pct((Math.round(s[0] * 100) + Math.round(s[1] * 100)) / 100); } /* 2026-12-23: the two shares as printed, added up */,
  'checkpoint.under': (v) => pct(v.share),
  'slowdown.onset': (v) => pct(v.late / v.total),
  // 2026-12-22: against the minute after the mark, chart 1's reading (it was against the expected count, 1.62×, so one site gave two figures for one finding).
  'round.top': (v) => `${(times.histogram.find((b) => b.minute === v.minutes - 1).all / times.histogram.find((b) => b.minute === v.minutes).all).toFixed(2)}×`,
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
  // 2026-12-22: four more readings are sentences of their own (their keys left the reader to decode them). Each states the
  // figure its nugget prints, recounted here.
  const SENTENCES = {
    'kick.bank': (v) => { const t = Math.round(v.finish_s); return [/* 2026-12-23 (review round 5): what the two groups share is named, the 5–20K pace they are matched on; "openers … at the same pace" read as a contradiction */ `Runners with the fastest first 5K finished ${Math.floor(t / 60)} min ${t % 60} s behind others with the same pace from 5K to 20K`, /* 2026-12-23: the band's threshold is the chapter's */ [`${Math.floor(t / 60)} min ${t % 60} s`]]; },
    'types.top': () => { const f = FIGURE['types.top'](); return [`${f} of finishes were Gentle faders or Metronomes, the pacing types that slowed least`, [f]]; }, // 2026-12-24: by name; "even pace" is chart 34's rule
    'round.top': (v) => { const f = FIGURE['round.top'](v); return [`${f} as many finishes in the minute before ${hm(v.minutes)} as in the minute after`, [f]]; },
    'years.called': (v) => { const f = FIGURE['years.called'](v); return [`In ${f} of race years, runners linked by name were clearly quicker or slower than usual`, [f]]; },
    // 2026-12-22: two more, each with its subject.
    'courses.named': () => { const id = insights('courses.json').identification, f = FIGURE['courses.named'](); return [`Pacing shape alone named the right course for ${f} of races, against ${pct(id.chance)} by chance`, [f]]; },
    'weather.pairs': () => { const f = FIGURE['weather.pairs'](); return [`Of two years on one course, the warmer had more sustained slowdowns in ${f} pairs`, [f]]; },
  };
  { // The two commonest types, by name, and the two that lost the least time after 20K (scripts/nuggets/stories.cjs types.top).
    const top = insights('archetypes.json').archetypes.slice().sort((a, b) => b.share - a.share).slice(0, 2).map((a) => a.name).sort();
    eq(top, ['Gentle fader', 'Metronome'], 'chapter 03: the two commonest types are the ones its line names');
    eq(insights('archetypes.json').archetypes.slice().sort((a, b) => a.median_after20_min - b.median_after20_min).slice(0, 2).map((a) => a.name).sort(), top, 'chapter 03: and the two that slowed least');
    ok(nuggets.getNugget('kick.bank').values.band === 'More than 10% faster', 'chapter 02: the band is a first 5K more than 10% fast');
  }
  for (const c of CHAPTERS) if (c.lead !== 'holds.gender') {
    const n = nuggets.getNugget(c.lead), own = rows.chapterLine(c), want = SENTENCES[c.lead] && n.guard ? SENTENCES[c.lead](n.values) : null;
    eq(own && [text(own).replace(/\u00a0/g, ' '), bold(own).map((b) => b.replace(/\u00a0/g, ' '))], want, `${c.id}: ${want ? 'its sentence, with its figure in ink' : 'the reading\'s own figure and key'}`);
  }
  for (const c of CHAPTERS) { const r = nuggets.readingOf(c.lead), l = rows.chapterLine(c); const words = l ? text(l) : `${r.value}${r.unit ?? ''} ${r.key ?? c.key}`; ok(words.length <= 104, `${c.id}: a line of three lines at most on a phone (${words.length} characters)`); }
}
{ // The contents as the page draws it: twelve entries, each a row linked to the page its reading is from.
  const ChapterList = require('../components/ui/ChapterList.tsx').default;
  const { IndexFigure } = require('../components/ui/IndexLine.tsx');
  const html = renderToStaticMarkup(React.createElement(ChapterList, { variant: 'expanded', readingOf: nuggets.readingOf, Figure: IndexFigure, glyphs: chapterGlyphs, lines: rows.chapterLines(), label: 'Contents' }));
  // 2026-12-22: the three parts are the page's headings, serif and in words, not small-capital labels (part three's name is
  // also its first chapter's, so its heading says what it holds).
  const { PARTS } = require('../lib/chapters.ts');
  eq([...html.matchAll(/<h2 class="index-group-title">([^<]*)<\/h2>/g)].map((m) => m[1]), [PARTS[1], PARTS[2], `For ${PARTS[3].toLowerCase()}`], 'the three parts, each under its heading');
  ok(!/chapter-part-label/.test(html), 'and no small-capital label');
  const entries = html.split('<li class="chapter-entry"').slice(1);
  eq(entries.length, CHAPTERS.length, 'one entry a chapter');
  CHAPTERS.forEach((chapter, i) => {
    const entry = entries[i], n = nuggets.getNugget(chapter.lead), reading = nuggets.readingOf(chapter.lead);
    ok(entry.startsWith(` id="${chapter.id}"`), `${chapter.id}: its id, for /research#${chapter.id}`);
    const link = /<a\b[^>]*class="irow has-lead is-mat is-wide"[^>]*>/.exec(entry);
    ok(link, `${chapter.id}: an index row with its marker`);
    const from = livePages(chapter).find((p) => p.nugget === chapter.lead);
    ok(from && link[0].includes(`href="${from.href}"`), `${chapter.id}: the row opens the page its reading is from`);
    ok(new RegExp(`<h3 class="irow-title">${chapter.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</h3>`).test(entry), `${chapter.id}: the chapter's name is the row's heading`);
    // 2026-12-22: no arrow in the contents: on the index pages the doors at the foot alone carry one.
    ok(!/arrow-icon/.test(entry), `${chapter.id}: no arrow on a row`);
    // 2026-12-22: the other pages are one quiet line under the row, not a ruled list with arrows of its own.
    ok(!/chapter-pages/.test(entry), `${chapter.id}: one door, and the chapter's other pages under it`);
    // 2026-12-22: each of them on a line of its own, no commas (a comma stood alone where the one line broke).
    if (/chapter-also/.test(entry)) eq((/<ul>(.*?)<\/ul>/.exec(entry.slice(entry.indexOf('chapter-also')))[1].match(/<li><a\b[^>]*class="chapter-page-link"[^>]*>[^<]*<\/a><\/li>/g) || []).length, (entry.match(/class="chapter-page-link"/g) || []).length, `${chapter.id}: a line each`);
    // 2026-12-23: a place on the race is a plate, a number after the finish a plain numeral.
    ok(entry.includes(`class="marker-badge" aria-hidden="true">${CHAPTERS.indexOf(chapter) + 1}</span>`), `${chapter.id}: its marker`);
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
/** Every mark of a spec with its tone, in the order drawn: read here from the spec, form by form. */
function specTones(spec) {
  switch (spec.form) {
    case 'bars': case 'dumbbell': case 'range': case 'slope': return spec.rows.map((r) => tone(r.tone));
    case 'big': return (spec.compare ?? []).map((c) => tone(c.tone));
    case 'columns': return spec.cols.map((c) => tone(c.tone));
    case 'histogram': return spec.bins.map((b) => tone(b.tone));
    case 'lines': return spec.series.map((s) => tone(s.tone));
    case 'scatter': return spec.points.map((p) => tone(p.tone));
    case 'strip': return spec.groups.flatMap((g) => g.dots.map((d) => tone(d.tone)));
    case 'pyramid': return spec.rows.flatMap((r) => [tone(r.toneLeft ?? r.tone), tone(r.toneRight ?? r.tone)]);
    case 'stacked': return spec.rows.flatMap((r) => r.parts.flatMap((v, i) => (v > 0 ? [tone(spec.parts[i].tone)] : [])));
    case 'waffle': return spec.parts.flatMap((p) => new Array(Math.round(p.share * 100)).fill(tone(p.tone)));
    case 'heatmap': { const lit = new Set((spec.highlight ?? []).map(String)); return spec.cells.flatMap((row, r) => row.flatMap((v, c) => (v === null ? [] : [lit.has(String([r, c])) ? 'signal' : 'quiet']))); }
    default: return null;
  }
}
/**
 * The tones a glyph should carry (2026-12-22): one orange mark, or one group of marks side by side. A chart that tones every
 * bar lights the first; one whose reading is ink with no orange lights that bar; without its guard every mark is quiet
 * (the parts of a whole keep what tells them apart, and hold no orange).
 */
const LIST = 6, aFew = (spec) => ['bars', 'big', 'columns'].includes(spec.form) && specValues(spec).length < LIST;
function wantTones(spec, held) {
  const tones = specTones(spec);
  // 2026-12-24: a few bars (under LIST) keep the tones of the page they stand for; chart 33's two were the other way round.
  if (!held) return ['stacked', 'waffle'].includes(spec.form) || aFew(spec) ? tones : tones.map(() => 'quiet');
  if (!['bars', 'big', 'columns', 'histogram'].includes(spec.form)) return tones;
  if (tones.length > 1 && tones.every((t) => t === 'signal')) return tones.map((_, i) => (i ? 'quiet' : 'signal'));
  const needle = spec.form === 'histogram' && (spec.refs ?? []).some((r) => r.axis === 'x' && r.tone === 'signal');
  if (!needle && !tones.includes('signal') && tones.filter((t) => t === 'ink').length === 1) return tones.map((t) => (t === 'ink' ? 'signal' : t));
  return tones;
}
/** The numbers a glyph holds, flattened, for comparing with the spec's own. */
function specValues(spec) {
  switch (spec.form) {
    case 'bars': return spec.rows.map((r) => r.value);
    case 'big': return (spec.compare ?? []).map((c) => c.value);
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
const { tableOf } = require('../lib/charts/table.ts');
const { CHART_LINE_MAX } = require('../lib/index/chart-lines.ts');
/** Every number in a sentence, whole ("1:59", "4.5", "18,450"), and the number words. */
const NUMBER_WORDS = 'two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|half|third|quarter|double|twice'.split('|');
const numbersIn = (s) => [...s.toLowerCase().matchAll(/\d[\d,.:]*\d|\d/g)].map((m) => m[0].replace(/,/g, '')).concat(NUMBER_WORDS.filter((w) => new RegExp(`\\b${w}\\b`).test(s.toLowerCase())));
/** The area of every filled rectangle a glyph draws, in square pixels of its 96 × 48. */
const rectangles = (html) => [...html.matchAll(/M[\d.-]+ [\d.-]+h([\d.]+)v([\d.]+)h-[\d.]+z/g)].map((m) => Number(m[1]) * Number(m[2]));
/** Needles, and the dots on a line's points: drawn with their mark, counted apart from the spec's. */
const needles = (html) => (html.match(/class="[^"]*\big-needle\b[^>]*data-mark=/g) || []).length;
/** The charts whose reading is several marks apart, each said in the title (7: each round birthday). */
const APART = new Set([7]);

catalog.forEach((item, i) => {
  const r = chartRows[i], file = json(`public/data/charts/${item.slug}.json`), where = `/charts ${item.number}`;
  const words = chartWords(item, file), page = chartPageState(item, file).plot;
  // 2026-12-24: every row draws what its page draws. Chart 23's fallback showed one count on its page, so its row drew the
  // two bars of the withdrawn reading in its place; its page now draws three bars of its own.
  const spec = page;
  eq([r.href, r.title, r.guard], [`/charts/${item.number}`, words.title, words.guard], `${where}: its address, title and guard`);
  // 2026-12-22: the row's line is a short one with one figure in ink (lib/index/chart-lines.ts), built from the chart's
  // values; every number in it is one the chart's own takeaway or title states, or one its page prints in the chart's own
  // table, as it stands or as the row rounds it: a share of 10% or more in whole percentages (2026-12-22: the takeaways were cut to one reading, so the comparison's number stands in the readout and the
  // table, not the sentence). scripts/verify-charts.cjs recounts both.
  ok(r.title.length <= 47, `${where}: a title of 47 characters at most`);
  if (words.guard) {
    ok(text(r.line).length <= CHART_LINE_MAX, `${where}: a line of ${CHART_LINE_MAX} characters at most (${text(r.line).length})`);
    eq(bold(r.line).length, 1, `${where}: one figure in ink`);
    ok(numbersIn(bold(r.line)[0]).length > 0, `${where}: and it is a number`);
    const table = tableOf(page, 'mi', words.page);
    const cells = table.rows.flat().map(String);
    const said = new Set(numbersIn([words.plain, words.title, ...cells, ...cells.map((c) => c.replace(/(\d\d+\.\d)%/g, (_, v) => `${Math.round(Number(v))}%`))].join(' ')));
    for (const n of numbersIn(text(r.line))) ok(said.has(n), `${where}: "${n}" in its line is a number of its takeaway or its table ("${text(r.line)}" / "${words.plain}")`);
    ok(norm(text(r.line)) !== norm(r.title), `${where}: the line is not the title again`);
  }
  if (!words.guard) {
    fallen++;
    eq(bold(r.line), [], `${where}: a fallback picks out no figure`);
    // 2026-12-22: a neutral count of what is drawn (lib/index/chart-lines.ts NEUTRAL_LINES), recounted here; the fallback
    // sentence said the title again.
    const { NEUTRAL_LINES } = require('../lib/index/chart-lines.ts');
    ok(NEUTRAL_LINES[item.slug], `${where}: has a neutral line of its own`);
    const v = file.values, n = (x) => Number(x).toLocaleString('en-US'), rowsDrawn = (page.rows ?? page.groups?.flatMap((g) => g.dots) ?? []).length;
    const COUNTS = { 'most-records-appear-once': () => `${n(v.records)} records linked by name`, 'mens-median-on-the-mark': () => 'Two shares: of men’s finishes, and of all finishes',
      'each-race-keeps-its-profile': () => `${n(v.eds)} editions of ${n(v.races)} races`, 'womens-share-rose-in-most-races': () => `${rowsDrawn} races, two years of each`,
      'womens-share-by-city': () => `${rowsDrawn} races, one bar each`, 'second-20k-quicker-by-city': () => `${rowsDrawn} races, one dot each` };
    ok(COUNTS[item.slug], `${where}: this script recounts its neutral line`);
    eq(text(r.line), COUNTS[item.slug](), `${where}: and says how much is drawn, no reading`);
    ok(norm(text(r.line)) !== norm(r.title), `${where}: the line is not the title again`);
    ok(!r.glyph || glyphs.signalMarks(r.glyph) === 0, `${where}: and its drawing marks no reading`);
  }
  // 2026-12-23: of two shares where the other would be under a pixel beside the reading (74: 30% against 0.02%), the
  // picture is the reading as its part of the whole; two bars drew one orange block.
  const lone = words.guard && spec.form === 'columns' && spec.fmt === 'share' && spec.cols.length === 2 && Math.min(...specValues(spec)) * 96 < Math.max(...specValues(spec));
  if (lone) { eq(r.glyph.kind, 'stack', `${where}: a part of a whole`); eq(specTones(spec)[specValues(spec).indexOf(Math.max(...specValues(spec)))], 'signal', `${where}: the larger share is the reading`); }
  // 2026-12-23: chart 2's reading is its first end, women's (the line's figure): that end is the filled orange one.
  const first = item.slug === 'women-slow-down-less';
  if (first) { near(spec.rows[0].a, file.values.w, `${where}: its first end is women's`); near(r.glyph.rows[0].b, file.values.w, `${where}: the orange end is the figure in its line`); }
  const tones = lone ? ['signal', 'quiet'] : wantTones(spec, words.guard), values = lone ? [Math.max(...specValues(spec)), 1 - Math.max(...specValues(spec))] : first ? spec.rows.flatMap((x) => [x.b, x.a]) : specValues(spec);
  const marks = { total: tones.length, signal: tones.filter((t) => t === 'signal').length };
  ok(tones && values, `${where}: this script counts the ${spec.form} form`);
  eq(r.theme, item.theme, `${where}: its topic`);
  ok(values.length > 0, `${where}: something to draw`);
  withGlyph++;
  ok(r.glyph, `${where}: the row has its glyph`);
  near(glyphValues(r.glyph), values, `${where}: the glyph holds the spec's own numbers`);
  const needle = r.glyph.needleTone === 'signal' ? 1 : 0;
  eq(glyphs.signalMarks(r.glyph) - needle, spec.form === 'waffle' ? spec.parts.filter((p) => p.tone === 'signal' && Math.round(p.share * 100) > 0).length : marks.signal, `${where}: the signal is on the reading's marks, and no other`);
  { // One orange mark, or one group side by side; none of it, and no ink, without the guard.
    const lit = tones.flatMap((t, i) => (t === 'signal' ? [i] : []));
    const together = lit.every((v, i) => !i || v === lit[i - 1] + 1);
    if (['bars', 'big', 'columns', 'histogram'].includes(spec.form)) ok(together || APART.has(item.number), `${where}: one orange mark or one group side by side (${lit})`);
    ok(lit.length + needle < 2 || !needle, `${where}: a needle or a bar in orange, not both`);
  }
  const d = checkDrawing(r.glyph, where);
  // 2026-12-22 (23 was one grey slab, 74 one orange square): two marks to tell apart at least, and no filled block over 40%
  // of the picture.
  const points = r.glyph.kind === 'lines' ? r.glyph.series.reduce((a, x) => a + x.points.length, 0) : 0;
  ok(Math.max(points, d.total, tones.length) >= 2, `${where}: two marks to tell apart at least`);
  ok(rectangles(d.html).every((area) => area <= 0.4 * 96 * 48), `${where}: no block over 40% of the picture (${Math.max(0, ...rectangles(d.html))})`);
  if (!words.guard && !['stacked', 'waffle'].includes(spec.form)) {
    // 2026-12-22: no orange, and one neutral reference in ink (it was quiet throughout, a mute grey block): of a list its
    // median, of pairs of years each later end. 2026-12-24: a few bars stand as their page draws them, the same tones and no
    // rule (chart 23's three categories had a full-height rule their page does not draw).
    eq(d.tones.signal, 0, `${where}: no orange without its guard`);
    if (spec.form === 'dumbbell') eq(d.tones.ink, spec.rows.length, `${where}: each pair's later end in ink`);
    else if (aFew(spec)) { eq(r.glyph.tones, specTones(page), `${where}: its page's own tones`); eq(r.glyph.ref, undefined, `${where}: no rule its page does not draw`); ok(!/ig-needle/.test(d.html), `${where}: none drawn`); }
    else if (spec.form === 'strip') eq(r.glyph.rows.map((row) => row.filter((x) => x.tone === 'ink').map((x) => x.v)), spec.groups.map((g) => [[...g.dots.map((x) => x.v)].sort((a, b) => a - b)[Math.floor((g.dots.length - 1) / 2)]]), `${where}: the middle race in ink`);
    else { const sorted = [...values].sort((a, b) => a - b), m = sorted.length >> 1; near(r.glyph.ref, sorted.length % 2 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2, `${where}: a rule at the median`); ok(/ig-needle/.test(d.html), `${where}: drawn`); }
    if (!aFew(spec)) ok(d.tones.ink > 0 || /class="ig-needle"/.test(d.html), `${where}: one mark in ink`);
  }
  // Rows of more dots than fit apart (41: 40 editions three times) overlap on their line.
  if (spec.form === 'strip' && spec.groups.every((g) => g.dots.length <= 24)) apart(d.html, where);
  if (spec.form === 'dumbbell') {
    // An open end and a filled end a row; the filled end of a quiet row is ink.
    ok(new RegExp(`data-mark="open" data-n="${spec.rows.length}"`).test(d.html) && d.total === spec.rows.length && d.tones.signal === marks.signal, `${where}: two ends a row (${JSON.stringify(d.tones)})`);
  } else if (spec.form === 'heatmap') {
    eq((d.html.match(/data-mark="cell"/g) || []).length + d.tones.signal, marks.total, `${where}: one cell a value`);
    eq(d.tones.signal, marks.signal, `${where}: the lit cells`);
  } else if (spec.form === 'range') {
    eq([d.total, d.tones.signal], [marks.total, marks.signal], `${where}: one middle a row`);
  } else {
    eq([d.total - needles(d.html), d.tones.signal - needle], [marks.total, marks.signal], `${where}: the glyph draws every mark of the spec, the signal ones in orange (${JSON.stringify(d.tones)})`);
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
  // 2026-12-23 (review round 5): a chart's title alone is balanced: it is written for two lines and none may end on one word
  // (lint-layout.cjs check 14 measures both). Every other row's title stays as it was.
  const chartTitle = '.irow.is-no .irow-title { text-wrap: balance; }';
  ok(css.includes(chartTitle), 'a chart\'s title is balanced over its two lines');
  ok(/\.irow-title \{[^}]*text-wrap: pretty/.test(css) && !/\.irow-title[^{]*\{[^}]*text-wrap: balance/.test(css.replace(chartTitle, '')), 'no other row\'s title is balanced into short lines');
  ok(/\.iglyph \{[^}]*width: 96px; height: 48px/.test(css), 'the glyph is 96 × 48');
  // 2026-12-22: every list reads across a grid, so the rows on one line start level and share their height (the CSS columns
  // of December 19 let each column drift).
  ok(/@media \(min-width: 1180px\) \{\s*\.irows\.is-grid \{ grid-template-columns: repeat\(3, minmax\(0, 1fr\)\); \}/.test(css) && !/is-flow/.test(css) && !/columns: [23];/.test(css), 'three columns on a desktop, read across');
  ok(/\.irows > li \{ display: grid;/.test(css), 'a row fills its cell, so the rules of one line meet');
  ok(/\.iglyph \{[^}]*align-self: start/.test(css) && !/\.iglyph[^{]*\{[^}]*align-self: center/.test(css), 'the glyph hangs from the title, never from the middle of the words'); // 2026-12-23
  ok(/\.door \{[^}]*min-height: 56px/.test(css), 'a door is a 56 px row');
  ok(/\.chart-filter-chip \{[^}]*min-height: 44px/.test(css), 'a topic chip is a 44 px target');
  ok(/\.irow \{[^}]*min-height: 84px/.test(css), 'a row is a tap target of 84 px or more');
}

// ================================================================ The build ================================================================
if (process.argv.includes('--build')) {
  const out = (rel) => { const file = path.join(ROOT, 'out', rel); assert.ok(fs.existsSync(file), `${rel} is in the export (run npm run build first)`); return fs.readFileSync(file, 'utf8'); };
  const plain = (html) => html.replace(/<span class="sr-only">[\s\S]*?<\/span>/g, '').replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#x27;/g, '\'').replace(/&quot;/g, '"').replace(/\u2060/g, '').replace(/\s+/g, ' ').trim();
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
      // December 22, 2026: no tool page has a line over its H1 (the "Tools" crumb was required of every tool but the
      // planner until then): the header marks Tools, and the line pushed those titles 52 px under the others'.
      ok(header && !/marker-badge|Chapter \d|reading-crumbs|>Tools</.test(header[0]), `/tools/${t.slug}: opens on its H1, with no crumb and no chapter marker`);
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
      eq(plain(/<h3 class="irow-title">([\s\S]*?)<\/h3>/.exec(built[i])[1]), chapter.title, `/research ${chapter.id}: its name`);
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
    // 2026-12-22: in series order, 1 to 100 (grouped by topic under "All", the numbers read as if scrambled).
    const { THEME_NAMES } = require('../lib/charts/types.ts');
    const topics = Object.keys(THEME_NAMES).filter((k) => catalog.some((c) => c.theme === k));
    chartRows.forEach((r, i) => {
      ok(built[i].includes(`data-index-row="${r.number}"`) && new RegExp(`href="${r.href}(?:\\?[^"]*)?"`).test(built[i]), `/charts ${r.number}: in its place`);
      eq(plain(/<span class="irow-lead">([\s\S]*?)<\/span>/.exec(built[i])[1]), String(r.number), `/charts ${r.number}: its number`);
      eq(plain(/<h3 class="irow-title">([\s\S]*?)<\/h3>/.exec(built[i])[1]), norm(r.title), `/charts ${r.number}: its title`);
      // 2026-12-22: a line with the chart's figure under every title (the titles alone left a hundred findings without a
      // number; the list is now six short ones, so it reads topic by topic).
      ok(/class="irow has-lead is-no is-under"/.test(built[i]), `/charts ${r.number}: the row's shape`);
      eq(plain(/<span class="irow-line">([\s\S]*?)<\/span>(?=<svg|<\/a>)/.exec(built[i])[1]), norm(text(r.line)), `/charts ${r.number}: its line`);
      eq(/<svg class="iglyph"[\s\S]*<\/svg>/.exec(built[i])?.[0] ?? null, r.glyph ? markup(r.glyph) : null, `/charts ${r.number}: its glyph`);
    });
    // 2026-12-19: the line for a series with a chart in the fallback state no longer says a chart is a picture.
    // 2026-12-23: the count last, so the line fits a phone (it broke after "One hundred pictures of").
    ok(plain(html).includes(chartRows.every((r) => r.guard) ? 'One hundred findings, one picture each.' : `How marathons are run, in ${chartRows.length} pictures.`), '/charts: "findings" only while every chart states one');
    // The topics: one radio each with its count, "All" chosen, and every row carries its topic for the style sheet.
    const chips = [...html.matchAll(/<label class="chart-filter-chip"><input type="radio" name="chart-topic"([^>]*)\/?>(?:<!-- -->)?<span>([^<]*)<\/span><i>(\d+)<\/i><\/label>/g)].map((m) => [/value="([^"]*)"/.exec(m[1])[1], m[2], Number(m[3]), /checked/.test(m[1])]);
    const themes = topics;
    eq(chips, [['all', 'All', catalog.length, true], ...themes.map((k) => [k, THEME_NAMES[k].replace('&', '&amp;'), catalog.filter((c) => c.theme === k).length, false])], '/charts: a chip a topic with the count of its charts, All first and chosen');
    eq(chips.slice(1).reduce((a, c) => a + c[2], 0), catalog.length, '/charts: the topics\' counts add up to the series');
    // One list, each row with its topic; a heading a topic, shown by the style sheet while its chip is chosen.
    eq([...html.matchAll(/<h2 class="index-group-title chart-topic-title" data-theme="([^"]*)">([^<]*)<\/h2>/g)].map((m) => [m[1], m[2]]), themes.map((k) => [k, THEME_NAMES[k].replace('&', '&amp;')]), '/charts: a heading a topic, in the chips\' order');
    eq([...html.matchAll(/<li data-theme="([^"]*)"><a\b[^>]*data-index-row="(\d+)"|<li data-theme="([^"]*)"><a\b[^>]*>/g)].map((m) => m[1] ?? m[3]), chartRows.map((r) => r.theme), '/charts: every row carries its topic');
    const sheet = read('app/styles/components/index-row.css');
    ok(/\.chart-topic-title \{ display: none; \}/.test(sheet), '/charts: no topic heading under All');
    for (const k of themes) ok(sheet.includes(`.charts-hub:has(input[value="${k}"]:checked) .chart-topics li:not([data-theme="${k}"])`) && sheet.includes(`.charts-hub:has(input[value="${k}"]:checked) .chart-topic-title[data-theme="${k}"]`), `/charts: the style sheet filters to ${k} and shows its heading`);
  }
  { // The doors at each index page's foot, and one head: an H1 and a dek, no chapter plate.
    const { countWord } = require('../lib/nuggets/format.ts');
    // 2026-12-22: each door is a name and a short line of what is behind it, its counts recounted here; the charts first.
    // 2026-12-23 (review round 4): the Courses door counts the races with a page, as the menu and the home row do; it gave
    // the 804 marathons of the search on /courses, a second size for one place. Later the same day (review round 5) all
    // three count the marathons, the number a visitor meets on arrival, and the planner's door gives no course count beside
    // it; counts are figures in every door (words and figures were mixed).
    const { listedAnalyses } = require('../lib/chapters.ts');
    const D = {
      charts: ['/charts', `Top ${chartRows.length} charts`, `One picture each, in ${new Set(catalog.map((c) => c.theme)).size} topics`],
      half: ['/half', 'Half marathon', 'Finish times, who runs it and at what pace'],
      stories: ['/stories', 'All stories', `${rowsOf(out('stories.html')).length} data stories, in race order`],
      analyses: ['/analyses', 'All analyses', `${listedAnalyses().length} charts you can set to your course and time`],
      research: ['/research', 'Research', `The race, start to finish, in ${CHAPTERS.length} chapters`],
      plan: ['/tools/plan', 'Plan a race', 'Splits and a pace card for your course and goal'],
      runners: ['/runners', 'Find a runner', 'Look back at a race you ran'],
      courses: ['/courses', 'Courses', `${JSON.parse(read('public/data/races/directory.json')).races.length.toLocaleString('en-US')} marathons, year by year`],
      chooser: ['/tools/course-chooser', 'Course chooser', 'How your goal pace held up, course by course'],
      compare: ['/analyses/course-comparison', 'Compare the courses', 'Where finishes slowed, course beside course'],
    };
    const DOORS = Object.fromEntries(Object.entries({
      'tools.html': ['runners', 'courses', 'research'], 'research.html': ['charts', 'half', 'stories', 'analyses'], 'charts.html': ['research', 'plan'],
      'stories.html': ['charts', 'research', 'analyses'], 'analyses.html': ['charts', 'research', 'stories'], 'courses.html': ['chooser', 'compare', 'research'],
    }).map(([file, keys]) => [file, keys.map((k) => [D[k][0], `${D[k][1]} ${D[k][2]}`])]));
    for (const [file, doors] of Object.entries(DOORS)) {
      const html = out(file), main = /<main\b[\s\S]*<\/main>/.exec(html)[0];
      const nav = /<nav class="doors"[\s\S]*?<\/nav>/.exec(main);
      ok(nav, `${file}: closes on its doors`);
      eq([...nav[0].matchAll(/<a\b[^>]*href="([^"?#]*)[^>]*>([\s\S]*?)<\/a>/g)].map((m) => [m[1], plain(m[2])]), doors, `${file}: its doors`);
      ok(/<header class="index-hero"[^>]*><h1 class="t-title">(?:[^<]|<!-- -->)*<\/h1><p class="index-dek">/.test(main), `${file}: the family's head, an H1 and a dek`);
      ok(!/reading-crumbs|chapter-end|data-reading=/.test(main), `${file}: no chapter plate, reading bar or chapter foot on an index page`);
      // December 25, 2026: a list ends on its own question, once, right under the doors; never "Was this useful?", which is a page's.
      const after = main.slice(nav.index + nav[0].length);
      ok(after.startsWith('<div class="end-strip"><aside class="page-feedback') && !/page-feedback|end-strip/.test(main.slice(0, nav.index)), `${file}: the question right under the doors`);
      eq([...main.matchAll(/class="page-feedback-label"[^>]*>([^<]*)</g)].map((m) => plain(m[1])), ['Did you find what you came for?'], `${file}: its question`);
      for (const [href] of doors) ok(fs.existsSync(path.join(ROOT, 'out', `${href.slice(1)}.html`)), `${file}: the door to ${href} opens a page`);
    }
  }
  { // /stories and /analyses: the same row as /research (a serif title, one line with the figure in ink).
    for (const file of ['stories.html', 'analyses.html']) {
      const built = rowsOf(out(file));
      ok(built.length >= 5, `${file}: its rows`);
      for (const r of built) {
        // 2026-12-22: under the contents' three part headings, so a row's title is an h3; the stories carry their reading's glyph.
        ok((file === 'stories.html' ? /class="irow is-wide"/ : /class="irow is-plain"/).test(r) && /<h3 class="irow-title">/.test(r) && !/class="marker-badge/.test(r), `${file}: an index row, with no chapter number (two pages of one chapter would repeat it)`);
        if (file === 'analyses.html') ok(!/<svg class="iglyph"/.test(r), `${file}: words alone`);
        if (/class="irow-line"/.test(r)) ok(/<b class="irow-figure">/.test(r), `${file}: a line states its figure in ink`);
      }
      const { PARTS } = require('../lib/chapters.ts');
      eq([...out(file).matchAll(/<h2 class="index-group-title">([^<]*)<\/h2>/g)].map((m) => m[1]), [PARTS[1], PARTS[2], `For ${PARTS[3].toLowerCase()}`], `${file}: the contents' three parts`);
      ok(!/page-list-title|page-reading|big-number/.test(out(file).replace(/<script[\s\S]*?<\/script>/g, '')), `${file}: no second row shape`);
    }
    { // Every story's glyph: its chapter's where it leads one, else its own reading's, recounted from the files.
      const built = rowsOf(out('stories.html')), pages = CHAPTERS.flatMap(livePages).filter((p) => p.kind === 'story' || p.kind === 'explainer');
      eq(built.length, pages.length, '/stories: a row a story');
      const linked = (name) => json(`public/data/linked/${name}`);
      const OWN = {
        'replay.first': (v) => ({ kind: 'stack', rows: [[v.not_past_20 / v.finishes, 1 - v.not_past_20 / v.finishes]], tones: ['signal', 'quiet'] }),
        'places.gap': (v) => { const at = insights('positions.json').coin_flip['30']; return { kind: 'cols', values: at.map((c) => c.share), tones: at.map((c) => (c.gap_lo_s === v.gap_lo_s ? 'signal' : 'quiet')) }; },
        'kick.twins': (v) => ({ kind: 'lines', series: [{ points: [[0, 0], [KM, 0]], tone: 'quiet' }, { points: [[0, 0], [20, 0], [KM, v.median_gap_s]], tone: 'ink', dots: true }, { points: [[KM, v.median_gap_s]], tone: 'signal' }], x: [0, KM], y: [0, v.median_gap_s] }),
        'races.faster': (v) => ({ kind: 'cols', values: [v.faster, v.about_the_same, v.no_verdict, v.slower], tones: ['signal', 'quiet', 'quiet', 'quiet'] }),
        'bests.turn': (v) => { const a = linked('bests.json').by_recorded_attempt.find((x) => x.recorded_attempt === v.from_attempt); return { kind: 'bars', values: [a.share, a.shuffled_share], tones: ['signal', 'quiet'] }; },
        // 2026-12-25: the ages whose rate the page states, as on the page's own chart (a band without a verdict draws nothing).
        'age.fifty': () => { const b = linked('age.json').bands.filter((x) => x.verdict === 'stated'); return { kind: 'cols', values: b.map((x) => x.median_pct_per_year), tones: b.map((x) => (x.age_from === 50 ? 'signal' : 'quiet')) }; },
      };
      pages.forEach((p, i) => {
        const n = nuggets.getNugget(p.nugget), got = /<svg class="iglyph"[\s\S]*<\/svg>/.exec(built[i])?.[0] ?? null;
        const recount = RECOUNT[p.nugget] ?? OWN[p.nugget];
        ok(recount, `/stories ${p.href}: this script recounts its glyph`);
        eq(got, n.guard && (p.nugget !== 'half.extra' || n.values.figure_is_share) ? markup(recount(n.values)) : null, `/stories ${p.href}: its glyph`);
        if (got) checkDrawing(recount(n.values), `/stories ${p.href}`);
      });
    }
    // The two-figure reading reads the same on /stories as on /research.
    const line = rows.nuggetLine('holds.gender');
    if (line) ok(plain(out('stories.html')).includes(norm(text(line))), '/stories: women and men, each figure beside its noun');
  }
}

console.log(`verify-index: ${tools.length} tools, ${CHAPTERS.length} chapters and ${chartRows.length} charts (${withGlyph} with a glyph, ${fallen} in the fallback state): every line and glyph recounts from the data${process.argv.includes('--build') ? ', and the built pages carry them' : ''} (${checks} checks)`);
