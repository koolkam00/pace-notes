#!/usr/bin/env node
/**
 * The words of the share cards (lib/share-card.ts; the site-ten spec, section 6). A card is read alone in a message, so
 * its sentence is written for it (lib/charts/text/cards.ts, lib/share-stories.ts), and this holds each one to its page:
 *   - the sentence begins where the figure stops: it never contains the figure, nor the figure with its small words
 *     ("1.73×" over "1.73× as many…" said one number twice; review of December 22, 2026);
 *   - every number in it is one its page states under the same guard: the chart's title, takeaway or values, or the
 *     story's nugget (its words and its values);
 *   - a reading from linked records says "linked by name";
 *   - none of the words the site never uses, and no release label (scripts/lib/words.cjs);
 *   - a course card names its race.
 * No browser. scripts/build-chart-cards.cjs --check holds the images to these words. Part of `npm run verify:data`.
 *   node scripts/verify-share.cjs [--self-test]
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { BANNED, RELEASE_LABEL } = require('./lib/words.cjs');

const root = path.resolve(__dirname, '..');
process.chdir(root);
const ts = require('typescript');
for (const ext of ['.ts', '.tsx']) require.extensions[ext] = (m, f) => m._compile(ts.transpileModule(fs.readFileSync(f, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX, resolveJsonModule: true },
}).outputText, f);
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) { return resolveFilename.call(this, request.startsWith('@/') ? path.join(root, request.slice(2)) : request, ...rest); };

const numbers = (text) => (String(text).match(/\d[\d,]*(?:[.:]\d+)*/g) ?? []).map((t) => t.replace(/,/g, ''));
const plain = (text) => String(text).replace(/\*/g, '');
/** The ways a stored value is printed: as it is, as a share, as whole minutes, as a clock time. */
function printed(v) {
  if (typeof v === 'string') return numbers(v);
  if (typeof v !== 'number' || !Number.isFinite(v)) return [];
  const a = Math.abs(v), out = [a, Math.round(a), Math.round(a * 100), Math.round(a / 60), Math.floor(a / 60), Math.round(a % 60)].map(String);
  for (const d of [1, 2]) out.push(a.toFixed(d), (a * 100).toFixed(d));
  const s = Math.round(a), h = Math.floor(s / 3600), m = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  return [...out, `${h}:${m}`, `${h}:${m}:${String(s % 60).padStart(2, '0')}`];
}

/** What is wrong with one card's words, as a list. `said` is the text and values its page states. */
function faults({ figure, second, sentence, linked, said, values }) {
  const out = [], s = plain(sentence);
  const holds = (needle) => new RegExp(`(^|[^\\d.,:])${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\dK])(?![.,:]\\d)`, 'i').test(s);
  for (const f of [figure, second].filter(Boolean)) {
    if (holds(f.big) || (f.small && s.toLowerCase().includes(`${f.big} ${f.small}`.toLowerCase()))) out.push(`its sentence says its figure again (${f.big})`);
  }
  const known = new Set([...numbers(said), ...Object.values(values ?? {}).flatMap(printed)]);
  // "1:30" on the page is "90 seconds" on a card.
  for (const x of numbers(said)) { const m = /^(\d+):(\d\d)$/.exec(x); if (m) known.add(String(Number(m[1]) * 60 + Number(m[2]))); }
  for (const x of numbers(s)) if (!known.has(x)) out.push(`its sentence says ${x}, which its page does not state`);
  if (linked && !/linked by name/i.test(s)) out.push('its reading is from linked records and does not say "linked by name"');
  for (const [re, what] of BANNED) if (re.test(s)) out.push(what);
  if (RELEASE_LABEL.test(s)) out.push('an internal export label');
  if (!/[.!?]$/.test(s)) out.push('its sentence has no full stop');
  return out;
}

if (process.argv.includes('--self-test')) {
  const ok = { figure: { big: '1.73×' }, sentence: 'as many finishes in the minute before 3:00 as in the minute after.', said: 'before 3:00', values: {} };
  const cases = [
    [ok, 0], [{ ...ok, sentence: '1.73× as many finishes before 3:00.', said: '1.73, 3:00' }, 1], [{ ...ok, sentence: 'as many before 3:10.' }, 1],
    [{ ...ok, linked: true }, 1], [{ ...ok, figure: { big: '3' } }, 0], [{ ...ok, figure: { big: '20', small: 'min' }, sentence: 'later: 20 min.', said: '20' }, 1],
    [{ ...ok, sentence: 'a share of 45%.', said: '', values: { a: 0.4512 } }, 0],
  ];
  cases.forEach(([c, n], i) => { if (faults(c).length !== n) { console.error(`self-test ${i}: ${JSON.stringify(faults(c))}, expected ${n}`); process.exit(1); } });
  console.log(`verify-share self-test: ${cases.length} cases.`);
  process.exit(0);
}

const share = require('../lib/share-card.ts');
const { CATALOG, readChart } = require('../lib/charts-server.ts');
const { chartWords } = require('../lib/charts/registry.ts');
const { CHART_CARD_TEXT } = require('../lib/charts/text/cards.ts');
const { STORY_CARD } = require('../lib/share-stories.ts');
const { STORIES } = require('../lib/stories.ts');
const { placeOf } = require('../lib/chapters.ts');
const { getNugget } = require('../lib/nuggets/index.ts');
const { coursePages } = require('../lib/course-page.ts');

const problems = [];
const report = (id, list) => { for (const f of list) problems.push(`${id}: ${f}`); };
let cards = 0;
for (const item of CATALOG) {
  const file = readChart(item.slug), card = share.chartShareCard(item, file);
  if (!card) continue;
  cards += 1;
  const words = chartWords(item, file);
  report(`chart ${item.number}`, faults({ ...card, linked: /linked by name/i.test(words.plain), said: `${words.title} ${words.plain}`, values: file.values }));
}
// 2026-12-22: chart 1's page saves the card of the mark a reader picked, so each mark's card is held to its sentence and
// its two minutes, and one whose guard fails has none (AGENTS rule 13).
for (const item of CATALOG) {
  const states = share.chartMarks(item);
  share.markShareCards(item).forEach(({ mark, card }, i) => {
    const m = states[i + 1];
    if (!!card !== m.guard) problems.push(`chart ${item.number} at ${mark}: ${card ? 'a card while its guard fails' : 'no card while its guard holds'}`);
    if (!card) return;
    cards += 1;
    const k = m.plot.bins.findIndex((b) => b.tone === 'signal'), before = m.plot.bins[k].v, after = m.plot.bins[k + 1].v;
    if (card.figure.big !== `${(before / after).toFixed(2)}×` || !card.sentence.includes(`before ${mark} `)) problems.push(`chart ${item.number} at ${mark}: "${card.figure.big} ${card.sentence}" is not its mark's own reading`);
    if (JSON.stringify(card.art.spec.notes.map((n) => n.value)) !== JSON.stringify([before, after])) problems.push(`chart ${item.number} at ${mark}: its card does not print its two minutes' counts`);
    report(`chart ${item.number} at ${mark}`, faults({ ...card, linked: false, said: m.headline, values: { before, after } }));
  });
}
for (const slug of Object.keys(CHART_CARD_TEXT)) if (!CATALOG.some((c) => c.slug === slug)) problems.push(`lib/charts/text/cards.ts has words for ${slug}, which is no chart`);
for (const story of STORIES) {
  const card = share.storyShareCard(story);
  if (!card) continue;
  cards += 1;
  const n = getNugget(placeOf(`/stories/${story.slug}`).page.nugget);
  const text = JSON.stringify([n.headline, n.key, n.figure]);
  report(`story ${story.slug}`, faults({ ...card, linked: /linked/i.test(text), said: `${text} ${story.title}`, values: n.values }));
}
for (const slug of Object.keys(STORY_CARD)) if (!STORIES.some((s) => s.slug === slug)) problems.push(`lib/share-stories.ts has a card for ${slug}, which is no story`);
for (const page of coursePages().values()) {
  const card = share.courseShareCard(page);
  if (!card) continue;
  cards += 1;
  if (card.name !== page.race) problems.push(`course ${page.slug}: its card does not name its race`);
  const n = getNugget('course.slowdown', { city: page.city });
  report(`course ${page.slug}`, faults({ ...card, linked: false, said: JSON.stringify([n.headline, n.key]), values: n.values }));
}
if (problems.length) { console.error(`Share cards: ${problems.length} problem${problems.length === 1 ? '' : 's'}\n  ${problems.join('\n  ')}`); process.exit(1); }
console.log(`Share cards: ${cards} cards, each with a sentence that starts where its figure stops and says only what its page states.`);
