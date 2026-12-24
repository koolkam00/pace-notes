// The goal pages' pile-up (/tools/marathon-pace/<goal>: lib/tools/goal-curve.ts, app/tools/marathon-pace/[goal]/page.tsx).
//   Always (in `npm run verify:data`): for every goal page, the published finishes over the expected count as printed (a
//     whole number) round to the printed ratio; the page's curve, minute by minute, is the published fit repeated by the
//     independent Node copy of it (scripts/half/derive.cjs localFit), and gives the published expected count back.
//   With --build (in `npm run verify:seo`, after the build): the printed ratio, the table's finishes in the minute before
//     the goal, the expected count its caption gives, the chart's spoken label and the drawn curve and tower agree on every
//     goal page, and /stories/round-numbers prints the same finishes, expected count and ratio for the mark.
// December 24, 2026: 3:30 said 1.36× over a table whose own numbers make 1.41× (two fits of one curve).
// Usage: node scripts/verify-goal-pages.cjs [--build] [--out <folder>]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const build = args.includes('--build');
const OUT = path.resolve(ROOT, args.includes('--out') ? args[args.indexOf('--out') + 1] : 'out');
for (const extension of ['.ts', '.tsx']) require.extensions[extension] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
}).outputText, filename);
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) { return resolveFilename.call(this, request.startsWith('@/') ? path.join(ROOT, request.slice(2)) : request, ...rest); };

const { GOAL_PAGE_MINUTES, goalPagePath } = require(path.join(ROOT, 'lib/tools/pace-chart.ts'));
const { PILEUP_RATIO } = require(path.join(ROOT, 'lib/tools/goal-facts.ts'));
const { goalCurve } = require(path.join(ROOT, 'lib/tools/goal-curve.ts'));
const D = require('./half/derive.cjs');

const ft = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/insights/finish-times.json'), 'utf8'));
const counts = new Map(ft.histogram.map((h) => [h.minute, h.all]));
const hm = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
const n0 = (v) => Math.round(v).toLocaleString('en-US');
const text = (html) => html.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ').replace(/&#x27;|&#39;/g, '’').replace(/&nbsp;|\u00a0/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const read = (route) => fs.readFileSync(path.join(OUT, `${route.slice(1)}.html`), 'utf8').replace(/<script\b[\s\S]*?<\/script>/g, '');
let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks += 1; };

const story = build ? read('/stories/round-numbers') : null;
const storyRows = new Map(!story ? [] : [...(/<table\b(?:(?!<\/table>)[\s\S])*Times expected[\s\S]*?<\/table>/.exec(story)?.[0] ?? '').matchAll(/<tr\b[\s\S]*?<\/tr>/g)]
  .map((m) => [...m[0].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => text(c[1]))).map((r) => [r[0], r.slice(1)]));

let shown = 0;
for (const goal of GOAL_PAGE_MINUTES) {
  const at = `${hm(goal)}`, mark = ft.marks.find((m) => m.minutes === goal), before = goal - 1;
  ok(mark && mark.minute_before === counts.get(before), `${at}: the mark's finishes are the histogram's`);
  const ratio = mark.ratio.toFixed(2), expected = Math.round(mark.expected_minute_before);
  ok((mark.minute_before / expected).toFixed(2) === ratio, `${at}: ${mark.minute_before} finishes over the printed ${expected} is ${(mark.minute_before / expected).toFixed(2)}, not the printed ${ratio}`);

  // The curve the picture draws: the independent fit, in every minute it draws.
  const curve = goalCurve(ft, goal);
  ok(curve, `${at}: the page's curve gives the published expected count back`);
  ok(Math.abs(curve.get(before) - D.localFit((m) => counts.get(m), goal).exp_pre1) < 1e-4, `${at}: the independent fit in the minute before the goal`);
  const ms = [...curve.keys()], y = ms.map((m) => counts.get(m));
  const mask = ms.map((m) => !(m >= goal - 5 && m < goal + 10) && !ms.concat(goal + 25, goal + 26).some((k) => k !== goal && (k % 10 === 0 || k % 15 === 0) && m >= k - 2 && m <= k));
  D.poissonPolyFit(ms, y, 3, mask).forEach((v, i) => ok(Math.abs(v - curve.get(ms[i])) < 1e-3, `${at}: the curve at ${hm(ms[i])}`));
  // A fit that did not give the published count back would draw nothing rather than another curve.
  ok(goalCurve({ histogram: ft.histogram, marks: [{ ...mark, expected_minute_before: mark.expected_minute_before + 1 }] }, goal) === null, `${at}: a curve that is not the published one is not drawn`);
  if (!build) continue;

  const html = read(goalPagePath(goal)), panel = /<section class="tool-panel goal-pace-bunching"[\s\S]*?<\/section>/.exec(html)?.[0];
  if (!(mark.ratio_ci95[0] > 1)) { ok(!panel, `${at}: no pile-up where the interval holds 1`); continue; }
  ok(panel, `${at}: the pile-up is on the page`);
  shown += 1;
  const says = text(/<h2\b[\s\S]*?<\/h2>/.exec(panel)[0]).replace(/ ([.×])/g, '$1');
  ok(says === (mark.ratio >= PILEUP_RATIO ? `The minute before ${at} held ${ratio}× the finishes a smooth curve expects.` : `Finishes near ${at} stay close to the smooth curve: the minute before it holds ${ratio}× the curve.`), `${at}: the sentence "${says}"`);
  const label = `${n0(mark.minute_before)} in the minute before ${at}, ${ratio} times the ${n0(expected)} the curve expects`;
  ok(panel.includes(label), `${at}: the chart's spoken label gives the same three figures`);
  const table = /id="goal-pace-pileup"[\s\S]*?<\/table>/.exec(html)?.[0] ?? '';
  ok(text(table).includes(`At ${hm(before)} a smooth curve expects ${n0(expected)}.`), `${at}: the table's caption gives the expected count`);
  const row = /<tr class="is-reading">[\s\S]*?<\/tr>/.exec(table)?.[0] ?? '';
  ok(text(row) === `${hm(before)} ${n0(mark.minute_before)}`, `${at}: the table's marked row is "${text(row)}"`);
  // The printed figures, read back off the page, make the printed ratio.
  const printed = Number(/ (\d[\d,]*)$/.exec(text(row))[1].replace(/,/g, '')) / Number(/smooth curve expects ([\d,]+)\./.exec(text(table))[1].replace(/,/g, ''));
  ok(printed.toFixed(2) === /(\d\.\d\d)×/.exec(says)[1], `${at}: the page's own figures make ${printed.toFixed(2)}×`);
  // The picture: the tower's height over the curve's height over the same minute, both from the plot's foot.
  const tower = /<rect class="[^"]*histo-tower"[^>]*height="([\d.]+)%"/.exec(panel) ?? /<rect\b(?=[^>]*histo-tower)[^>]*height="([\d.]+)%"/.exec(panel);
  const line = [.../<path class="l-ink2" d="([^"]+)"/.exec(panel)[1].matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  const over = line.find(([x]) => Math.abs(x - 475) < 1); // minute 9.5 of the window's 20
  ok(tower && over && Math.abs(Number(tower[1]) / 100 / (1 - over[1] / 1000) - mark.ratio) < 0.005, `${at}: the tower stands ${tower && over ? (Number(tower[1]) / 100 / (1 - over[1] / 1000)).toFixed(3) : '?'}× the drawn curve, not ${ratio}×`);
  // The story, for the same mark.
  const told = storyRows.get(at);
  ok(told && told.join('|') === [`${ratio}×`, n0(mark.minute_before), n0(expected)].join('|'), `${at}: /stories/round-numbers prints ${told ? told.join(', ') : 'nothing'}`);
}
if (build) ok(shown > 0, 'at least one goal page shows its pile-up');
console.log(`verify-goal-pages${build ? ' --build' : ''}: ${checks} checks on ${GOAL_PAGE_MINUTES.length} goal pages${build ? `; ${shown} print their pile-up, and headline, table, picture and the round numbers story agree on each` : ''}.`);
