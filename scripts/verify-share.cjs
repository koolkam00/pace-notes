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
 *   - a course card names its race;
 *   - a page's, a half's or a results page's card (lib/share-pages.ts) prints the figure recounted here from its data file,
 *     and stands only while its reading's guard holds; a card of records linked by name keeps both chips (rule 4).
 * scripts/share/cards.cjs holds the drawings: no text meets another, a dot or a line, or it draws no image.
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
// 2026-12-25: a card draws no rate its page withholds. An age band states its rate only under its verdict: on the release of
// December 23, 2026 the ages 18 to 24 lost theirs, the page left them out, and the card still drew their dot.
{
  const card = share.storyShareCard(STORIES.find((s) => s.slug === 'getting-older'));
  const bands = JSON.parse(fs.readFileSync(path.join(root, 'public/data/linked/age.json'), 'utf8')).bands;
  const drawn = card ? card.art.spec.series[0].points.map(([, y]) => y) : null, stated = bands.filter((b) => b.verdict === 'stated').map((b) => b.median_pct_per_year / 100);
  if (drawn && JSON.stringify(drawn) !== JSON.stringify(stated)) problems.push(`story getting-older: its card draws ${drawn.length} ages, and its page states a rate for ${stated.length}`);
}
for (const page of coursePages().values()) {
  const card = share.courseShareCard(page);
  if (!card) continue;
  cards += 1;
  if (card.name !== page.race) problems.push(`course ${page.slug}: its card does not name its race`);
  const n = getNugget('course.slowdown', { city: page.city });
  report(`course ${page.slug}`, faults({ ...card, linked: false, said: JSON.stringify([n.headline, n.key]), values: n.values }));
}
// The cards of the other pages, each figure recounted from its file, not read from the model's own helpers.
const pages = require('../lib/share-pages.ts');
const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const hm = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
const finish = read('public/data/insights/finish-times.json').histogram;
const total = (list) => list.reduce((a, b) => a + b, 0);
const PAGE_FACTS = {
  '/finish-times': () => {
    // The minute that holds the middle finish; the ends are the histogram's open bins.
    const half = total(finish.map((h) => h.all)) / 2; let sum = 0;
    const at = finish.find((h) => (sum += h.all) >= half).minute;
    return { figure: [hm(at)], ids: ['field.median'] };
  },
  '/research': () => {
    const counted = read('analysis/marathon-cohort/manifest.json').editions.filter((e) => e.use === 'counted');
    return { figure: [(total(counted.map((e) => e.eligible)) / 1e6).toFixed(1)], ids: ['site.totals'], values: { cities: new Set(counted.map((e) => e.city)).size, first: Math.min(...counted.map((e) => e.year)), last: Math.max(...counted.map((e) => e.year)) } };
  },
  '/tools/compare': () => {
    const { groups, first_minute } = read('public/data/compare/all.json'), g = groups['all.all'];
    const quicker = g.bins.slice(0, pages.COMPARE_MINUTE - first_minute);
    // Finishes under the first minute are not in the bins: n less the bins and the tail after them.
    const before = g.n - total(g.bins) - g.after;
    return { figure: [`${Math.round((1 - (before + total(quicker)) / g.n) * 100)}%`], ids: [], values: { at: hm(pages.COMPARE_MINUTE) } };
  },
  '/tools/split-check': () => ({ ids: ['splitcheck.share'] }), '/tools/projector': () => ({ ids: ['projector.range'] }),
  '/tools/weather-match': () => ({ ids: ['weathermatch.mornings'] }), '/tools/course-chooser': () => ({ ids: ['plan.goal'] }),
};
for (const { page, card } of pages.pageShareCards()) {
  const fact = PAGE_FACTS[page]?.();
  if (!fact) { problems.push(`page ${page}: its card has no recount here`); continue; }
  const readings = fact.ids.map((id) => getNugget(id));
  if (readings.some((n) => !n.guard) && card) problems.push(`page ${page}: has a card while its reading's guard fails`);
  if (!card) continue;
  cards += 1;
  const figures = fact.figure ?? readings.map((n) => `${n.figure.value}${n.figure.unit === '%' ? '%' : ''}`);
  if (!figures.includes(card.figure.big)) problems.push(`page ${page}: its card says ${card.figure.big}, not ${figures.join(' or ')}`);
  report(`page ${page}`, faults({ ...card, linked: false, said: JSON.stringify(readings.map((n) => [n.headline, n.key, n.fallback])), values: Object.assign({}, fact.values, ...readings.map((n) => n.values)) }));
}
for (const { slug, card } of pages.resultsShareCards()) {
  const race = read(`public/data/races/race/${slug}.json`);
  const years = race.editions.filter((e) => e.review !== 'copy' && /^stamped/.test(e.tier) && e.in_universe && e.finishes >= 100 && typeof e.median_s === 'number');
  const last = years.reduce((a, e) => (!a || e.year > a.year ? e : a), null);
  if (!last !== !card) { problems.push(`race ${slug}: ${card ? 'has a card with no verified year behind it' : 'has a verified year and no card'}`); continue; }
  if (!card) continue;
  cards += 1;
  if (card.figure.big !== hm(Math.floor(last.median_s / 60))) problems.push(`race ${slug}: its card says ${card.figure.big}, not ${hm(Math.floor(last.median_s / 60))}`);
  if (!card.name) problems.push(`race ${slug}: its card does not name its race`);
  if (card.art && years.length < 3) problems.push(`race ${slug}: its card draws ${years.length} years, under the floor of 3`);
  report(`race ${slug}`, faults({ ...card, linked: false, said: String(last.year), values: {} }));
}
// 2026-12-23: a card may name its race without the title sponsor (CARD_RACE_NAME): the short name is words of the
// registry's own name, in their order, for a race that has a card, so it can never name another race.
{
  const full = new Map(read('public/data/races/pages.json').pages.filter((p) => p.page === 'results').map((p) => [p.slug, p.name]));
  for (const [slug, short] of Object.entries(pages.CARD_RACE_NAME)) {
    const words = (full.get(slug) ?? '').split(/\s+/);
    let at = 0;
    if (!full.has(slug) || !short.split(' ').every((w) => { const i = words.indexOf(w, at); at = i + 1; return i >= 0; }) || short.split(' ').length >= words.length) problems.push(`race ${slug}: its card's short name "${short}" is not words of its own name`);
  }
}
const field = read('public/data/half/field.json');
for (const { slug, card } of pages.halfShareCards()) {
  if (!card) continue;
  cards += 1;
  const linked = card.page !== '/half', text = `${plain(card.sentence)} ${card.chips.join(' ')}`;
  if (linked && !(card.chips.length === 2 && /linked by name/i.test(text) && text.includes('Includes unverified half results') && text.includes('Half-to-marathon comparison'))) problems.push(`half card ${slug}: it lacks a chip or "linked by name" (AGENTS rule 4)`);
  if (slug === 'half-under-2') {
    const { lo, under_lo: tail, counts } = field.minutes, all = tail + total(counts) + field.minutes.at_or_over_hi;
    const share = `${Math.round(((tail + total(counts.slice(0, 120 - lo))) / all) * 100)}%`;
    if (card.figure.big !== share) problems.push(`half card ${slug}: it says ${card.figure.big}, not ${share}`);
    report(`half card ${slug}`, faults({ ...card, linked: false, said: '2:00', values: {} }));
  }
}
if (problems.length) { console.error(`Share cards: ${problems.length} problem${problems.length === 1 ? '' : 's'}\n  ${problems.join('\n  ')}`); process.exit(1); }
console.log(`Share cards: ${cards} cards, each with a sentence that starts where its figure stops and says only what its page states.`);
