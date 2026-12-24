#!/usr/bin/env node
'use strict';
/**
 * No slot a visitor reads calls the Marine Corps Marathon "Washington" (the owner's decision of 2026-12-24, "yes rename it
 * to Marine Corps Marathon"; docs/OWNER_DECISIONS.md). The data files, addresses and analytics values keep the key.
 *
 *   node scripts/verify-race-names.cjs               the site's own labels, built from the data: the naming helpers, every
 *                                                    race and half marathon of the two directories, the finder's search
 *                                                    words, every chart's drawn labels, every share card, the readings
 *   node scripts/verify-race-names.cjs --build       every built page (out/): text, titles and descriptions, alt, aria and
 *                                                    title text, picker options, structured data, image names
 *   node scripts/verify-race-names.cjs --self-test   planted names are caught, reviewed ones pass
 *
 * Every other "Washington" a page may print is in REVIEWED, each with what it is. An unlisted one fails: read it, then
 * name the race or add the place here with its reason.
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const Module = require('node:module');
const ts = require('typescript');
const NAMES = require('./lib/race-names.cjs');

const root = path.resolve(__dirname, '..');
process.chdir(root);
for (const extension of ['.ts', '.tsx']) require.extensions[extension] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
}).outputText, filename);
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) {
  return resolveFilename.call(this, request.startsWith('@/') ? path.join(root, request.slice(2)) : request, ...args);
};
const json = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));

/** Other places and races called Washington, and the one sentence that states the data's own label. */
const REVIEWED = [
  ['Washington, DC', 'the city: the place of the Marine Corps Marathon, the DC races and half marathons'],
  ['Washington DC', 'the city, in a race\'s own name ("Rock ’n’ Roll Washington DC")'],
  ['Rock \'n\' Roll Washington', 'the Seattle race of the state of Washington'],
  ['Lake Washington Half Marathon', 'a half marathon on the lake near Seattle'],
  ['Medal Madness 5K, 10K, & 13.1M, Washington, UT', 'a half marathon in Washington, Utah'],
  ['Washington, UT', 'the city in Utah'],
  ['Washington Crossing, PA', 'the town in Pennsylvania (the Bucks County races)'],
  ['Washington Boro, PA', 'the town in Pennsylvania'],
  ['Washington Street', 'the street in Boston'],
  ['the Marine Corps Marathon\'s rows say Washington', '/methodology#downloads: the label the data files keep'],
];
const plain = (text) => text.replace(/&#x27;|&#39;|’|‘/g, "'").replace(/&amp;/g, '&').replace(/&nbsp;|\u00a0/g, ' ').replace(/&quot;/g, '"').replace(/\s+/g, ' ');
/** Every unreviewed "Washington" of a text, and the race's name put where only a city's goes ("in Marine Corps"), with the words around it. */
function strays(text) {
  let t = plain(text);
  for (const [phrase] of [...REVIEWED].sort((a, b) => b[0].length - a[0].length)) t = t.split(phrase).join('·');
  return [...t.matchAll(/washington|\bin marine corps/gi)].map((m) => t.slice(Math.max(0, m.index - 50), m.index + 40));
}

/** The slots of a built page a visitor, a search result, a link preview or a screen reader gets. Addresses, keys and a saved image's file name (the page's address) are not read. */
const SPOKEN = /\s(?:alt|aria-label|aria-description|aria-roledescription|aria-valuetext|title|placeholder|label|content|data-long|data-label)="([^"]*)"/g;
function pageSlots(html) {
  const slots = [];
  for (const m of html.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
    const read = (value) => { if (typeof value === 'string') { if (!/^https?:\/\/\S*$/.test(value)) slots.push(['structured data', value]); } else if (value && typeof value === 'object') Object.values(value).forEach(read); };
    read(JSON.parse(m[1]));
  }
  const body = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, ' ').replace(/<!--[\s\S]*?-->/g, '');
  for (const m of body.matchAll(SPOKEN)) if (!/^(?:https?:\/)?\/\S*$/.test(m[1])) slots.push(['an attribute', m[1]]);
  // Inline tags join their words ("say <b>Washington</b>"), so a phrase split by them is still read whole.
  slots.push(['text', body.replace(/<\/?(?:a|b|strong|em|i|span|abbr|bdi|tspan)\b[^>]*>/g, '').replace(/<[^>]+>/g, ' | ')]);
  return slots;
}
const pageStrays = (html) => pageSlots(html).flatMap(([slot, text]) => strays(text).map((s) => `${slot}: "…${s}…"`));

if (process.argv.includes('--self-test')) {
  const page = (inner, head = '') => `<html><head>${head}</head><body>${inner}</body></html>`;
  const caught = {
    'a heading': page('<h1>Washington Marathon</h1>'), 'a table cell': page('<td>Washington <!-- -->2008</td>'), 'an option': page('<option value="Washington">Washington</option>'),
    'an aria label': page('<div aria-label="Boston 27%, Washington 46%"></div>'), 'an alt text': page('<img alt="Washington Marathon: 46%">'),
    'a title': page('', '<title>Washington Marathon: Pacing</title>'), 'a description': page('', '<meta name="description" content="Washington Marathon finish times">'),
    'structured data': page('<script type="application/ld+json">{"itemListElement":[{"name":"Washington Marathon"}]}</script>'),
    'a list beside a reviewed place': page('<li>Washington, DC</li><li>Washington</li>'), 'a drawn label': page('<svg><text>Washington ’08–18</text></svg>'), 'a sentence': page('<p>Of Washington&#x27;s finishes</p>'), 'a city\'s grammar': page('<h2>In Marine Corps, cool starts did best.</h2>'),
  };
  for (const [name, html] of Object.entries(caught)) assert.equal(pageStrays(html).length, 1, `${name} is caught`);
  const passes = {
    'keys and addresses': page('<a href="/courses/washington">Marine Corps</a><option value="Washington">Marine Corps</option><div data-race="Washington"></div><script>{"city":"Washington"}</script>', '<meta property="og:image" content="/og/courses/washington.png">'),
    'other places': page('<p>Rock ’n’ Roll Washington, Seattle, WA</p><p>Rock &#x27;n&#x27; Roll Washington DC, Washington, DC</p><p>Bucks County, Washington Crossing, PA</p><p>Turn on Washington Street</p>'),
    'the data\'s label, said once': page('<p>the Marine Corps Marathon’s rows say Washington.</p>'),
    'structured addresses': page('<script type="application/ld+json">{"item":"https://splithappens.run/courses/washington"}</script>'),
  };
  for (const [name, html] of Object.entries(passes)) assert.deepEqual(pageStrays(html), [], `${name} pass`);
  console.log(`verify-race-names self-test: ${Object.keys(caught).length} planted names caught, ${Object.keys(passes).length} reviewed forms pass.`);
  process.exit(0);
}

if (process.argv.includes('--build')) {
  const OUT = path.join(root, 'out');
  assert.ok(fs.existsSync(path.join(OUT, 'index.html')), 'verify-race-names --build reads out/: run npm run build first');
  const files = [];
  (function walk(dir) { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.html')) files.push(p); } })(OUT);
  const bad = files.flatMap((file) => pageStrays(fs.readFileSync(file, 'utf8')).map((s) => `  ${path.relative(OUT, file)}: ${s}`));
  if (bad.length) { console.error(`verify-race-names: ${bad.length} slots still say Washington for the Marine Corps Marathon:\n${bad.slice(0, 40).join('\n')}`); process.exit(1); }
  // The weather tabs' race-day tables: A to Z by the name shown, each race's years in order.
  for (const [table] of fs.readFileSync(path.join(OUT, 'analyses/race-day-weather.html'), 'utf8').matchAll(/<table\b[\s\S]*?<\/table>/g)) {
    const rows = [...table.matchAll(/<th scope="row"[^>]*>([\s\S]*?)<\/th>/g)].map((m) => plain(m[1].replace(/<[^>]+>/g, ''))).filter((t) => / \d{4}$/.test(t));
    assert.deepEqual(rows, [...rows].sort((a, b) => a.localeCompare(b, 'en')), '/analyses/race-day-weather: a table of race days out of order');
  }
  const course = plain(fs.readFileSync(path.join(OUT, 'courses/washington.html'), 'utf8'));
  assert.match(course, /<h1\b[^>]*>(?:<[^>]+>)*Marine Corps Marathon</, '/courses/washington: the H1');
  assert.match(course, /<title>Marine Corps Marathon/, '/courses/washington: the title');
  assert.match(course, /property="og:title" content="Marine Corps Marathon/, '/courses/washington: the link preview\'s title');
  assert.match(course, /<link rel="canonical" href="https:\/\/splithappens\.run\/courses\/washington"/, 'the address stays /courses/washington');
  console.log(`verify-race-names --build: ${files.length} pages; no visible, spoken or structured slot calls the Marine Corps Marathon Washington.`);
  process.exit(0);
}

let checks = 0;
const eq = (a, b, message) => { assert.deepEqual(a, b, message); checks++; };
const clean = (text, where) => { eq(strays(text), [], `${where}: "${String(text).slice(0, 160)}"`); };
const strings = (value, out = []) => { if (typeof value === 'string') out.push(value); else if (value && typeof value === 'object') Object.values(value).forEach((v) => strings(v, out)); return out; };

// The helpers against the verifiers' own copy.
const R = require(path.join(root, 'lib/race-names.ts'));
for (const city of ['Washington', 'New York', 'Boston', 'Rock \'n\' Roll Washington']) {
  eq(R.shortRace(city), NAMES.short(city), `shortRace(${city})`);
  eq(R.displayCity(city), NAMES.display(city), `displayCity(${city})`);
}
for (const form of ['Washington', 'Marine Corps']) eq([R.raceNoun(form), R.theRace(form), R.TheRace(form), R.inRace(form)],
  ['Marine Corps Marathon', 'the Marine Corps Marathon', 'The Marine Corps Marathon', 'at the Marine Corps Marathon'], `the sentence forms of ${form}`);
eq([R.raceNoun('Boston'), R.theRace('Boston'), R.TheRace('Boston'), R.inRace('Boston')], ['Boston', 'Boston', 'Boston', 'in Boston'], 'every other race keeps its city');
eq(['Washington', 'Washington 2008', 'Washington ’08–18', 'Washington DC Half', 'Washington Crossing, PA', 'Rock \'n\' Roll Washington'].map(R.shortLabel),
  ['Marine Corps', 'Marine Corps 2008', 'Marine Corps ’08–18', 'Washington DC Half', 'Washington Crossing, PA', 'Rock \'n\' Roll Washington'], 'shortLabel renames the marathon alone');
eq(['Washington', 'Madrid', 'Mexico City', 'London'].sort(R.byRace), ['London', 'Madrid', 'Washington', 'Mexico City'], 'lists sort by the name shown');

eq(['Washington', 'Marine Corps', 'Copenhagen'].map((city) => require(path.join(root, 'lib/report-verdict.ts')).inEdition(city, 2018)), ['at the 2018 Marine Corps Marathon', 'at the 2018 Marine Corps Marathon', 'in Copenhagen 2018'], 'one edition, after its noun');

// What a page writes only after a visitor's touch, so no built page holds it (2026-12-24: the course quiz answered "Yes,
// Washington.", a runner's recorded details said "Washington Marathon", the report "in Marine Corps 2018").
{
  const React = require('react'), { renderToStaticMarkup } = require('react-dom/server');
  const text = (html) => plain(html.replace(/<!--.*?-->/g, '').replace(/<[^>]+>/g, ' ')).replace(/\s+([.,])/g, '$1');
  const Quiz = require(path.join(root, 'components/story/NameThatCourse.client.tsx')).default;
  const round = { year: 2014, answer: 'Washington', model: 'Washington', options: ['Boston', 'Washington', 'Paris'], signature: [0, 1, 2] };
  const useState = React.useState;
  for (const [pick, verdict] of [['Washington', 'Yes, the Marine Corps Marathon.'], ['Boston', 'It was the Marine Corps Marathon.']]) {
    React.useState = (initial) => useState(initial === null ? pick : initial); // the quiz with this course picked
    let html; try { html = renderToStaticMarkup(React.createElement(Quiz, { rounds: [round], shapes: { Washington: [0, 1, 1] }, x: [5, 20, 40], length: 42.195, ticks: [{ km: 0, label: 'Start' }, { km: 42.195, label: 'Finish' }], labelledBy: 'q' })); } finally { React.useState = useState; }
    eq(pageStrays(html), [], `the course quiz answered ${pick}`);
    assert.ok(text(html).includes(verdict) && text(html).includes('Grey: the Marine Corps Marathon across its editions.'), `the course quiz answered ${pick}: ${text(html)}`); checks++;
  }
  const { RecordedDetails } = require(path.join(root, 'components/runner/records.tsx'));
  const UnitsProvider = require(path.join(root, 'components/UnitsProvider.tsx')).default;
  const { POINTS_KM } = require(path.join(root, 'lib/runner-search.ts'));
  const race = (distance) => ({ key: 'x', edition: 0, distance, name: 'A Made-up Runner', times: POINTS_KM[distance].map(() => null), age: null, sex: null, status: distance === 'half' ? null : 2, eligible: false, counted: false });
  const details = (distance, name) => text(renderToStaticMarkup(React.createElement(UnitsProvider, null, React.createElement(RecordedDetails, { race: race(distance), manifest: { editions: [{ city: name.replace(/ (?:Half )?Marathon$/, ''), race: name, year: 2023, distance, splits: false }] }, explain: false }))));
  assert.match(details('marathon', 'Washington Marathon'), /A Made-up Runner · Marine Corps Marathon · Age/, "a runner's recorded details name the race"); checks++;
  assert.match(details('half', 'Lake Washington Half Marathon'), /· Lake Washington Half Marathon · half marathon/, 'a half marathon keeps its recorded name'); checks++;
}

// The sentences the browser writes: "in" goes with the name through inRace, which says "at the Marine Corps Marathon".
for (const dir of ['components', 'lib', 'app']) for (const file of fs.readdirSync(path.join(root, dir), { recursive: true }).filter((f) => /\.tsx?$/.test(f))) {
  assert.doesNotMatch(fs.readFileSync(path.join(root, dir, file), 'utf8'), /\b[Ii]n \$?\{(?:cityName|shortRace|displayCity|raceNoun|theRace)\([^}]*\}(?!’s)/, `${dir}/${file} writes "in" before a race's name; use inRace (lib/race-names.ts)`); checks++;
  // raceNoun's full name is no key: theRace and inRace hand it back without its "the" ("range for Marine Corps Marathon").
  assert.doesNotMatch(fs.readFileSync(path.join(root, dir, file), 'utf8'), /\b(?:[tT]heRace|inRace)\((?:raceNoun|shortLabel)\(/, `${dir}/${file} passes a name already written to theRace or inRace; pass the key`); checks++;
}

// Every race and half marathon as the site names it, and the words the finder's search reads.
const { raceDisplayName } = require(path.join(root, 'lib/races-types.ts'));
const races = json('public/data/races/directory.json').races;
for (const race of races) clean(raceDisplayName(race), `the directory's ${race.label}`);
const mcm = races.filter((r) => r.label === 'Washington');
eq(mcm.map((r) => [raceDisplayName(r), r.slug]), [['Marine Corps Marathon', 'washington']], 'the directory\'s race: its name and its address');
eq(json('analysis/race-places.json').places.find((p) => p.label === 'Washington')?.place, 'Washington, DC', 'its place names the city, not the race');
const words = `${raceDisplayName(mcm[0])} Washington ${R.raceSearchWords('Washington')}`.toLowerCase(); // as both search boxes join them
for (const typed of ['marine corps', 'mcm', 'washington', 'dc']) { assert.ok(words.includes(typed), `the search finds the race by "${typed}"`); checks++; }
for (const race of json('public/data/half/races/directory.json').races) clean([race.name, race.label, race.place].filter(Boolean).join(' | '), `the half marathon directory's ${race.name}`);

// Every chart's words and drawn labels, as its page and card take them.
const { CATALOG, readChart } = require(path.join(root, 'lib/charts-server.ts'));
const { chartWords } = require(path.join(root, 'lib/charts/registry.ts'));
let renamed = 0;
for (const item of CATALOG) {
  const file = readChart(item.slug);
  if (strings(file.plot).some((s) => s.includes('Marine Corps'))) renamed++;
  for (const s of [...strings(file.plot), ...strings(chartWords(item, file)), file.method ?? '']) clean(s, `/charts/${item.number}`);
}
assert.ok(renamed > 0, 'some chart draws the race'); checks++;

// Lists stand A to Z by the name shown: the explorers' pickers, and a chart's table whose data lists A to Z (chart 41's editions).
const az = (names) => [...names].sort((a, b) => a.localeCompare(b, 'en'));
const picker = require(path.join(root, 'lib/analysis-server.ts')).getCourseSummary().cities.map((c) => R.displayCity(c.city));
eq(picker, az(picker), "the explorers' course pickers"); assert.ok(picker.includes('Marine Corps')); checks++;
const { tableOf } = require(path.join(root, 'lib/charts/table.ts'));
let listed = 0;
for (const item of CATALOG) {
  const file = json(`public/data/charts/${item.slug}.json`).plot;
  if (file.form !== 'strip' || !file.called) continue;
  let rows = tableOf(readChart(item.slug).plot).rows;
  for (const g of file.groups) {
    const keys = g.dots.map((d) => d.called ?? ''), names = rows.slice(0, keys.length).map((r) => r[0]);
    rows = rows.slice(keys.length);
    eq(az(names), az(keys.map(NAMES.label)), `/charts/${item.number}: the table's ${g.label} rows are the file's`);
    if (keys.every(Boolean) && String(keys) === String(az(keys))) { eq(names, az(names), `/charts/${item.number}: ${g.label} is listed A to Z by the name shown`); listed++; }
    else eq(names, keys.map(NAMES.label), `/charts/${item.number}: ${g.label} keeps the data's own order`);
  }
}
assert.ok(listed > 0, 'some chart lists its dots A to Z'); checks++;

// Every share card: its words, its drawing and its alternative text.
const share = require(path.join(root, 'lib/share-card.ts')), pages = require(path.join(root, 'lib/share-pages.ts'));
const { STORIES } = require(path.join(root, 'lib/stories.ts')), { coursePages } = require(path.join(root, 'lib/course-page.ts'));
const cards = [...CATALOG.map((i) => share.chartShareCard(i)), ...STORIES.map((s) => share.storyShareCard(s)),
  ...[...coursePages().values()].map((c) => share.courseShareCard(c)), ...pages.pageShareCards().map((c) => c.card), ...pages.resultsShareCards().map((c) => c.card)].filter(Boolean);
for (const card of cards) for (const s of [share.cardWords(card), ...strings({ ...card, page: null, id: null, wide: null, tall: null })].filter((s) => !s.startsWith('/'))) clean(s, `the share card ${card.id}`);
eq(share.shareCardFor('/courses/washington')?.name, 'Marine Corps Marathon', 'the course\'s share card is named for the race');
clean(fs.readFileSync(path.join(root, 'docs/CHARTS_INSTAGRAM.md'), 'utf8'), 'docs/CHARTS_INSTAGRAM.md (the captions; build-chart-cards --captions)');

// Every reading a page states, for the race and for every course beside it.
const { CONTEXT_NUGGETS, NUGGET_IDS, getNugget } = require(path.join(root, 'lib/nuggets/index.ts'));
const read = (id, ctx) => { const n = getNugget(id, ctx); for (const s of [n.headline, n.fallback, n.figure, n.key, n.dek, n.kicker].flatMap((v) => strings(v))) clean(s, `${id}${ctx ? ` (${ctx.city})` : ''}`); };
for (const id of NUGGET_IDS.filter((id) => !CONTEXT_NUGGETS.includes(id))) read(id);
for (const id of CONTEXT_NUGGETS.filter((id) => id.startsWith('course.'))) for (const page of coursePages().values()) read(id, { city: page.city });
console.log(`verify-race-names: ${checks} checks; ${races.length} races, ${CATALOG.length} charts (${renamed} draw the race) and ${cards.length} share cards call it the Marine Corps Marathon; ${REVIEWED.length} other uses of "Washington" are reviewed.`);
