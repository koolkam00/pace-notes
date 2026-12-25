const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const Module = require('node:module');
const ts = require('typescript');

for (const extension of ['.ts', '.tsx']) require.extensions[extension] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
}).outputText, filename);
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) {
  return resolveFilename.call(this, request.startsWith('@/') ? path.join(__dirname, '..', request.slice(2)) : request, ...args);
};
const {
  DEFAULT_UNITS, KM_PER_MILE, METRES_PER_FOOT, distanceValue, distanceLabel,
  paceValue, paceLabel, elevationValue, elevationLabel, unitText, matLabel, sectionLabel: matSection, distance, MARATHON_KM,
} = require(path.join(__dirname, '../lib/units.ts'));
const { paceTicks } = require(path.join(__dirname, '../lib/pace-ticks.ts'));

assert.equal(DEFAULT_UNITS, 'mi');
assert.equal(KM_PER_MILE, 1.609344);
assert.equal(METRES_PER_FOOT, 0.3048);
assert.equal(distanceLabel(42.195, 'mi'), '26.22 mi');
assert.equal(distanceLabel(42.195, 'km'), '42.195 km');
assert.equal(distanceLabel(42.195, 'mi', 1), '26.2 mi');
assert.equal(distanceLabel(5, 'mi'), '3.11 mi');
assert.equal(distanceLabel(5, 'km'), '5 km');
assert.deepEqual([20, 30, 35].map(km => distanceLabel(km, 'mi')), ['12.43 mi', '18.64 mi', '21.75 mi']);
for (const km of [0, 5, 20, 30, 35, 40, 42.195]) {
  assert.equal(distanceValue(km, 'km'), km);
  assert.ok(Math.abs(distanceValue(km, 'mi') * KM_PER_MILE - km) < 1e-12, 'Distance conversion must retain full precision');
}
assert.equal(paceLabel(300, 'mi'), '8:03/mi');
assert.equal(paceLabel(300, 'km'), '5:00/km');
assert.equal(paceLabel(300, 'mi', false), '8:03');
assert.equal(paceLabel(299.8, 'km'), '5:00/km', 'Carry seconds into the next minute');
assert.equal(paceLabel(299.8, 'mi'), '8:02/mi', 'Convert the unrounded source value');
assert.equal(paceLabel(6000, 'mi'), '160:56/mi');
assert.equal(paceLabel(NaN, 'mi'), '—');
assert.equal(paceLabel(-1, 'mi'), '—');
assert.equal(paceValue(5, 'mi'), 8.04672);
assert.equal(paceValue(5, 'km'), 5);
assert.equal(elevationValue(0.3048, 'mi'), 1);
assert.equal(elevationValue(100, 'km'), 100);
assert.equal(elevationLabel(100, 'mi'), '328.1 ft');
assert.equal(elevationLabel(-10, 'mi'), '-32.8 ft');
assert.equal(elevationLabel(100, 'km'), '100 m');

// Mats are named the same in both unit modes (owner decision 4, spec section 3.10): 5K … 40K and Finish, sections
// "0–5K" … "35–40K" and "40K–finish". Other distances in prose take one decimal in miles, never two.
assert.equal(MARATHON_KM, 42.195);
assert.deepEqual([0, 5, 10, 20, 21.0975, 30, 35, 40, 42.195, 42.2].map(matLabel), ['Start', '5K', '10K', '20K', '21.1K', '30K', '35K', '40K', 'Finish', 'Finish']);
assert.equal(matLabel(NaN), '—');
assert.deepEqual([[0, 5], [5, 10], [20, 25], [35, 40], [40, 42.195], [0, 42.195], [5, 20]].map(([a, b]) => matSection(a, b)),
  ['0–5K', '5–10K', '20–25K', '35–40K', '40K–finish', 'Start–finish', '5–20K']);
assert.equal(distance(42.195, 'mi'), '26.2 mi');
assert.equal(distance(42.195, 'km'), '42.2 km');
assert.equal(distance(2.195, 'mi'), '1.4 mi', 'The last 2.195 km reads 1.4 mi in prose');
assert.equal(distance(5, 'mi'), '3.1 mi');
assert.equal(distance(5, 'km'), '5 km');
assert.equal(distance(NaN, 'mi'), '—');
for (const km of [0.5, 1, 2.195, 5, 12.195, 21.0975, 42.195]) assert.doesNotMatch(distance(km, 'mi'), /\.\d\d/, 'Prose miles never take two decimals');
{
  const viz = require('../lib/viz/format.ts');
  for (const units of ['mi', 'km']) {
    assert.deepEqual([5, 10, 20, 30, 40, 42.195].map((km) => viz.checkpointLabel(km, units)), ['5K', '10K', '20K', '30K', '40K', 'Finish'], `${units}: checkpoints are mats`);
    assert.deepEqual(viz.SECTION_BOUNDS.map((_, i) => viz.sectionLabel(i, units)), ['0–5K', '5–10K', '10–15K', '15–20K', '20–25K', '25–30K', '30–35K', '35–40K', '40K–finish'], `${units}: sections are named by their mats`);
  }
  assert.equal(viz.sectionLabel(9), '—');
}

// Pace axes: a round minutes:seconds grid in the units shown, never a kilometre grid converted to miles (which read
// 8:15, 8:48, 9:21/mi on the pacing-pattern chart). Ticks are seconds per displayed unit; the domain is first to last.
const tickLabels = (axis, units) => axis.ticks.map(t => paceLabel(t / paceValue(1, units), units, false));
const exampleMiles = paceTicks(8.25 * 60, 10.45 * 60, 'mi');
assert.deepEqual(exampleMiles, { ticks: [480, 510, 540, 570, 600, 630], domain: [480, 630] });
assert.deepEqual(tickLabels(exampleMiles, 'mi'), ['8:00', '8:30', '9:00', '9:30', '10:00', '10:30'], 'A tick label reads back as its own grid value');
assert.deepEqual(paceTicks(5.13 * 60, 6.49 * 60, 'km'), { ticks: [300, 330, 360, 390, 420], domain: [300, 420] }, 'Seven 0:15/km ticks are too many: 0:30/km, with a fifth past the values on the side with less room');
assert.deepEqual(paceTicks(5.1 * 60, 5.9 * 60, 'km').ticks, [300, 315, 330, 345, 360], 'A narrow kilometre range keeps a 0:15 grid');
assert.deepEqual(paceTicks(552, 590, 'mi').ticks, [540, 555, 570, 585, 600], 'A narrow mile range (9:12 to 9:50) takes 0:15, where 0:30 would leave three ticks');
assert.deepEqual(paceTicks(540, 545, 'mi'), { ticks: [540, 541, 542, 543, 544, 545], domain: [540, 545] }, 'Five seconds of range tick every second');
assert.deepEqual(paceTicks(495, 585, 'mi').ticks, [480, 510, 540, 570, 600], 'The coarsest grid with five ticks: 0:30, not 0:15');
assert.deepEqual(paceTicks(540, 540, 'km').ticks, [538, 539, 540, 541, 542], 'One value still gets an axis');
assert.deepEqual(paceTicks(480, 600, 'mi').ticks, [480, 510, 540, 570, 600], 'Values on the grid add no tick beyond them');
assert.deepEqual(paceTicks(480 + 1e-9, 600 - 1e-9, 'mi').ticks, [480, 510, 540, 570, 600], 'A rounding error does not add a tick');
assert.deepEqual(paceTicks(300, 1200, 'mi').ticks, [300, 600, 900, 1200, 1500], 'A wide range steps up to whole minutes');
assert.ok(paceTicks(250, 1350, 'km').ticks.length <= 6);
for (const [min, max, units] of [[0, 0, 'mi'], [0, 7200, 'km'], [1e-6, 3e4, 'mi']]) assert.ok(paceTicks(min, max, units).ticks.length <= 6, 'Six ticks at most, however wide the range');
for (const [min, max] of [[NaN, 600], [600, Infinity], [600, 540]]) assert.equal(paceTicks(min, max, 'mi'), null);
// Never fewer gridlines than Recharts' own axis drew (five), on the coarsest listed grid that gives five or six.
const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
for (let lo = 240; lo < 900; lo += 7.3) for (const span of [0, 3, 4, 10, 38, 45, 75, 130, 260, 600]) for (const units of ['mi', 'km']) {
  const axis = paceTicks(lo, lo + span, units);
  const step = axis.ticks[1] - axis.ticks[0];
  assert.ok(axis.domain[0] <= lo + 1e-6 && axis.domain[1] >= lo + span - 1e-6, 'The axis covers every value');
  assert.ok(axis.ticks.length >= 5 && axis.ticks.length <= 6, 'Five or six ticks');
  assert.ok(STEPS.includes(step) && axis.ticks.every(t => t % step === 0), `${units} ticks sit on a round grid`);
  const coarser = STEPS.filter(s => s > step).map(s => Math.round((Math.max(Math.floor(lo / s + 1e-9) * s + s, Math.ceil((lo + span) / s - 1e-9) * s) - Math.floor(lo / s + 1e-9) * s) / s) + 1);
  assert.ok(coarser.every(n => n < 5 || n > 6), 'No coarser grid gives five or six ticks');
  assert.equal(axis.ticks[0], axis.domain[0]); assert.equal(axis.ticks[axis.ticks.length - 1], axis.domain[1]);
}

const conversions = [
  ['First 5 km', 'First 3.11 mi'],
  ['Optional recent-5-km pace', 'Optional recent-3.11-mi pace'],
  ['A 5-kilometre section', 'A 3.11-mile section'],
  ['1.609344 kilometres', '1 mile'],
  ['40–42.195 km', '24.85–26.22 mi'],
  ['5–20 km baseline', '3.11–12.43 mi baseline'],
  ['20, 30 or 35 km', '12.43, 18.64 or 21.75 mi'],
  ['20, 30, or 35 km', '12.43, 18.64, or 21.75 mi'],
  ['20 and 30 km', '12.43 and 18.64 mi'],
  ['20 to 30 km', '12.43 to 18.64 mi'],
  ['5:00/km and 100:00/km', '8:03/mi and 160:56/mi'],
  ['5:00 per km', '8:03/mi'],
  ['5 min/km; 300 sec/km', '8.05 min/mi; 482.8 sec/mi'],
  ['Section end (km) · min/km · sec/km', 'Section end (mi) · min/mi · sec/mi'],
  ['minutes per km', 'minutes per mile'],
  ['1,000 m of climbing; −10 m net change', '3280.8 ft of climbing; −32.8 ft net change'],
  ['10–20 m', '32.8–65.6 ft'],
  ['5 kilometres at a pace per kilometre', '3.11 miles at a pace per mile'],
  ['https://example.org/5km?unit=km and 5 km', 'https://example.org/5km?unit=km and 3.11 mi'],
  ['www.example.org/km/5-km — 5 km', 'www.example.org/km/5-km — 3.11 mi'],
  // The character before a number decides whether it converts: a sign, bracket, comma, quote, space or the start of
  // the text does; a word character, colon or dot does not (only the bare unit after it changes).
  ['x-5 km', 'x-3.11 mi'],
  ['x−10 m', 'x−32.8 ft'],
  ['(-5 km)', '(-3.11 mi)'],
  ['-5 km', '-3.11 mi'],
  ['5 km,10 km', '3.11 mi,6.21 mi'],
  ['5km-10km', '3.11 mi-6.21 mi'],
  ['1:05:00 per km', '1:05:00 per mile'],
  ['12:5:00/km', '12:5:00/mi'],
  ['v2.5 km', 'v2.5 mi'],
  ['.5 km', '.5 mi'],
  [':5 km', ':5 mi'],
  ['5 km.5 km', '3.11 mi.5 mi'],
  ['5 m/5 m', '5 m/16.4 ft'],
  ['42.195-km race', '26.22-mi race'],
  ['2 seconds lost per km', '3.22 seconds lost per mile'],
  ['\n5 km', '\n3.11 mi'],
  ['‘5 km’', '‘3.11 mi’'],
  ['_5 km', '_5 mi'],
  ['5_km', '5_km'],
];
for (const [canonical, imperial] of conversions) {
  assert.equal(unitText(canonical, 'mi'), imperial, canonical);
  assert.equal(unitText(canonical, 'km'), canonical, 'Metric prose must remain unchanged');
}
const unchanged = ['4:00 finish; 10:00–100:00 elapsed', '25% pace change at 15–19.9°C', '2,739,842 finishes across 162 editions', 'No published measurements', '3:20, 30 minutes', '30 m/s'];
for (const text of unchanged) {
  assert.equal(unitText(text, 'mi'), text, 'Do not change non-distance quantities');
}

// Safari before 16.4 throws when a lookbehind RegExp is built, which crashed every page showing converted prose. Run the
// whole table again with RegExp failing the same way: same outputs, and no lookbehind built. Regex literals do not go
// through the constructor, so the source is checked for them too.
const unitsPath = require.resolve('../lib/units.ts');
assert.doesNotMatch(fs.readFileSync(unitsPath, 'utf8'), /\(\?<[=!]/, 'lib/units.ts has no lookbehind');
const NativeRegExp = RegExp;
let lookbehindsBuilt = 0;
const refuseLookbehind = args => {
  if (!/\(\?<[=!]/.test(args[0] instanceof NativeRegExp ? args[0].source : String(args[0]))) return;
  lookbehindsBuilt++;
  throw new SyntaxError('Invalid regular expression: invalid group specifier name');
};
const tableTexts = [...conversions.map(([canonical]) => canonical), ...unchanged];
const loadedUnits = require.cache[unitsPath];
let oldSafariOutputs;
global.RegExp = new Proxy(NativeRegExp, {
  construct(target, args, newTarget) { refuseLookbehind(args); return Reflect.construct(target, args, newTarget); },
  apply(target, self, args) { refuseLookbehind(args); return Reflect.apply(target, self, args); },
});
try {
  delete require.cache[unitsPath];
  const oldSafari = require(unitsPath);
  oldSafariOutputs = tableTexts.map(text => [oldSafari.unitText(text, 'mi'), oldSafari.unitText(text, 'km')]);
} finally {
  global.RegExp = NativeRegExp;
  require.cache[unitsPath] = loadedUnits;
}
assert.equal(lookbehindsBuilt, 0, 'lib/units.ts builds no lookbehind RegExp');
assert.deepEqual(oldSafariOutputs, tableTexts.map(text => [unitText(text, 'mi'), unitText(text, 'km')]), 'Safari before 16.4 gets the same conversions');

const { unitsFromSearch, withUnits } = require('../lib/unit-preference.ts');
assert.equal(unitsFromSearch('?units=mi'), 'mi');
assert.equal(unitsFromSearch('?race=New+York&units=km&goal=195'), 'km');
for (const search of ['', '?units=', '?units=miles', '?units=KM', '?goal=195']) assert.equal(unitsFromSearch(search), null);
const profileLink = '/analyses/pacing-pattern?race=All+courses&goal=195&age=all&gender=all#comparison';
const selectedLink = withUnits(profileLink, 'mi');
assert.equal(selectedLink, '/analyses/pacing-pattern?race=All+courses&goal=195&age=all&gender=all&units=mi#comparison');
assert.equal(withUnits(selectedLink, 'km'), selectedLink.replace('units=mi', 'units=km'));
assert.equal(withUnits('/analyses?units=mi&units=mi', 'km'), '/analyses?units=km');
assert.equal(withUnits('/#analyses', 'mi'), '/?units=mi#analyses');
assert.equal(withUnits('/tools/split-check?s=0:25:00,0:50:00&course=new-york', 'km'), '/tools/split-check?s=0:25:00,0:50:00&course=new-york&units=km', 'Tool links keep readable colons and commas');
assert.equal(withUnits('/analyses', 'km'), '/analyses?units=km');
for (const href of ['https://example.org/5km?units=km#source', '//example.org/data', 'mailto:study@example.org', '#method', 'relative/path']) {
  assert.equal(withUnits(href, 'mi'), href, 'Do not rewrite external, relative or fragment links');
}

// Internal links and addresses: miles (the default) carry no units parameter, so each page has one clean URL;
// kilometres keep units=km so the choice travels with every link even when stored preferences are unavailable.
const { unitHref, dropDefaults, FILTER_DEFAULTS } = require('../lib/unit-preference.ts');
assert.equal(unitHref('/analyses', 'mi'), '/analyses');
assert.equal(unitHref('/analyses', 'km'), '/analyses?units=km');
assert.equal(unitHref('/analyses?units=mi', 'mi'), '/analyses', 'Miles remove a stale units=mi');
assert.equal(unitHref('/analyses?units=km', 'mi'), '/analyses', 'Switching to miles removes units=km');
assert.equal(unitHref('/analyses?units=mi&units=km', 'mi'), '/analyses', 'Every units value goes');
assert.equal(unitHref('/analyses?units=mi', 'km'), '/analyses?units=km');
assert.equal(unitHref('/#analyses', 'mi'), '/#analyses');
assert.equal(unitHref('/?units=mi#analyses', 'mi'), '/#analyses', 'Fragments survive');
assert.equal(unitHref('/#analyses', 'km'), withUnits('/#analyses', 'km'));
assert.equal(unitHref(selectedLink, 'mi'), '/analyses/pacing-pattern?race=All+courses&goal=195&age=all&gender=all#comparison', 'Other parameters keep their order');
assert.equal(unitHref(selectedLink, 'km'), withUnits(selectedLink, 'km'));
assert.equal(unitHref('/tools/split-check?s=0:25:00,0:50:00&units=mi&course=new-york', 'mi'), '/tools/split-check?s=0:25:00,0:50:00&course=new-york', 'Tool links keep readable colons and commas');
assert.equal(unitHref('/tools/split-check?s=0:25:00,0:50:00&course=new-york', 'km'), '/tools/split-check?s=0:25:00,0:50:00&course=new-york&units=km');
assert.equal(unitHref('/tools/pace-band?goal=3%3A30', 'mi'), '/tools/pace-band?goal=3%3A30', 'A link with no units parameter is returned exactly as written');
assert.equal(unitHref('/runners?units=km', 'mi'), '/runners');
for (const href of ['https://example.org/5km?units=km#source', '//example.org/data?units=mi', 'mailto:study@example.org', '#method', 'relative/path?units=mi']) {
  assert.equal(unitHref(href, 'mi'), href, 'Do not rewrite external, relative or fragment links');
  assert.equal(unitHref(href, 'km'), href, 'Do not rewrite external, relative or fragment links');
}
// December 25, 2026: a visitor starts in the units of the place their device's clock names, miles in the United States, its
// territories and the United Kingdom and kilometres everywhere else, and their links leave those units out: a link sent
// from Berlin opens in the reader's own units, and only the other units are written (units=mi there, as units=km here).
const { placeUnits, homeUnits } = require('../lib/unit-preference.ts');
for (const zone of ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'America/Adak', 'America/Boise', 'America/Detroit', 'America/Indianapolis', 'America/Indiana/Knox', 'America/Kentucky/Louisville', 'America/Louisville',
  'America/North_Dakota/Center', 'America/Menominee', 'America/Puerto_Rico', 'America/St_Thomas', 'Pacific/Honolulu', 'Pacific/Guam', 'Pacific/Pago_Pago', 'US/Eastern', 'Europe/London', 'Europe/Belfast', 'Europe/Jersey', 'Europe/Guernsey', 'Europe/Isle_of_Man', 'UTC', 'GMT', 'Etc/UTC', 'Etc/GMT+5', 'EST5EDT', '', undefined]) {
  assert.equal(placeUnits(zone), 'mi', `${zone} starts in miles`);
}
for (const zone of ['Europe/Berlin', 'Europe/Dublin', 'Europe/Paris', 'Europe/Madrid', 'Atlantic/Reykjavik', 'America/Toronto', 'America/Vancouver', 'America/Halifax', 'America/Atikokan', 'America/Montreal', 'America/Mexico_City', 'America/Tijuana', 'America/Sao_Paulo', 'America/Buenos_Aires',
  'Australia/Sydney', 'Pacific/Auckland', 'Asia/Tokyo', 'Asia/Calcutta', 'Asia/Singapore', 'Africa/Johannesburg']) assert.equal(placeUnits(zone), 'km', `${zone} starts in kilometres`);
assert.equal(homeUnits(), 'mi', 'The server draws every page in miles');
// In a browser the place is read once; one that stops the question with an error starts in miles, and the page still opens.
{
  const file = require.resolve('../lib/unit-preference.ts'), loaded = require.cache[file], format = Intl.DateTimeFormat, was = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const starts = zone => { delete require.cache[file]; Intl.DateTimeFormat = zone; return require(file).homeUnits(); };
  try {
    Object.defineProperty(globalThis, 'window', { configurable: true, value: {} });
    assert.equal(starts(() => ({ resolvedOptions: () => ({ timeZone: 'Europe/Berlin' }) })), 'km');
    assert.equal(starts(() => ({ resolvedOptions: () => ({}) })), 'mi');
    assert.equal(starts(() => { throw new RangeError('no time zone'); }), 'mi');
  } finally { Intl.DateTimeFormat = format; require.cache[file] = loaded; if (was) Object.defineProperty(globalThis, 'window', was); else delete globalThis.window; }
}
for (const [href, units, want] of [['/analyses', 'km', '/analyses'], ['/analyses?units=km', 'km', '/analyses'], ['/analyses', 'mi', '/analyses?units=mi'], ['/analyses?units=km#x', 'mi', '/analyses?units=mi#x'], ['/tools/pace-band?goal=3:30&units=mi', 'km', '/tools/pace-band?goal=3:30'], ['https://example.org/5km?units=km', 'km', 'https://example.org/5km?units=km']]) {
  assert.equal(unitHref(href, units, 'km'), want, `${href} in ${units}, from a place that starts in kilometres`);
  assert.equal(unitHref(want, units, 'km'), want, 'unitHref is idempotent there too');
}
for (const units of ['mi', 'km']) for (const href of ['/', '/courses/berlin', '/analyses/pacing-pattern?race=Boston&goal=210#comparison', '/tools/split-check?s=0:25:00,0:50:00']) {
  const once = unitHref(href, units);
  assert.equal(unitHref(once, units), once, 'unitHref is idempotent');
  assert.equal(unitsFromSearch(once.split('#')[0].slice(once.indexOf('?') < 0 ? once.length : once.indexOf('?'))), units === 'mi' ? null : 'km', 'Miles links read as no request, so the stored preference applies');
  assert.doesNotMatch(once, /units=mi/);
}

// Filters at their defaults (every course, age group and recorded gender) stay out of links.
assert.deepEqual({ ...FILTER_DEFAULTS }, { race: 'All courses', age: 'all', gender: 'all' });
const { EXAMPLE_PROFILE, profileSearch } = require('../lib/analysis-profile.ts');
const { ALL_FINISHER_DEFAULT } = require('../lib/all-finisher-context.ts');
const { FAST_START_DEFAULT } = require('../lib/fast-start.ts');
for (const selection of [EXAMPLE_PROFILE, ALL_FINISHER_DEFAULT, FAST_START_DEFAULT]) {
  assert.equal(selection.city, FILTER_DEFAULTS.race, 'The course default matches every comparison page');
  assert.equal(selection.age, FILTER_DEFAULTS.age); assert.equal(selection.gender, FILTER_DEFAULTS.gender);
}
assert.equal(dropDefaults({ race: 'All courses', age: 'all', gender: 'all' }), '');
assert.equal(dropDefaults(new URLSearchParams({ race: 'All courses', age: 'all', gender: 'all' })), '');
assert.equal(dropDefaults({ race: 'New York', age: 'all', gender: 'Women' }), '?race=New+York&gender=Women');
assert.equal(dropDefaults({ race: 'All courses', age: '40–44', gender: 'all' }), '?age=' + encodeURIComponent('40–44'));
assert.equal(dropDefaults(profileSearch({ ...EXAMPLE_PROFILE, goal: 195 })), '?goal=195', 'Other parameters stay');
assert.equal(dropDefaults(profileSearch({ ...EXAMPLE_PROFILE, previous: 230 })), '?goal=240&previous=230');
assert.equal(dropDefaults('?race=All+courses&s=0:25:00,0:50:00&units=km'), '?s=0:25:00,0:50:00&units=km', 'Readable colons and commas; units untouched');
assert.equal(dropDefaults(''), '');
assert.equal(dropDefaults('?race=all&age=All'), '?race=all&age=All', 'Only exact default values are dropped');
const { readAnalysisProfile } = require('../lib/analysis-profile.ts');
const profileSummary = { cities: [{ city: 'All courses' }, { city: 'Boston' }] };
for (const profile of [EXAMPLE_PROFILE, { ...EXAMPLE_PROFILE, goal: 195 }, { ...EXAMPLE_PROFILE, city: 'Boston', age: '40–44' }, { ...EXAMPLE_PROFILE, gender: 'Women', previous: 230 }]) {
  assert.deepEqual(readAnalysisProfile(dropDefaults(profileSearch(profile)), profileSummary), profile, 'A link without default filters reads back as the same comparison');
}

const { findingText } = require('../lib/analysis-display.ts');
const paceFinding = {
  answer: 'Among recorded finishes, 40–42.195 km has the slowest median section pace: 5:00/km.',
  charts: [{ unit: 'min/km', rows: [{ value: 4.5 }, { value: 299.8 / 60 }] }],
};
const paceFindingSource = JSON.stringify(paceFinding);
assert.equal(findingText(paceFinding, 'mi'), 'Among recorded finishes, 24.85–26.22 mi has the slowest median section pace: 8:02/mi.');
assert.equal(findingText(paceFinding, 'km'), paceFinding.answer);
assert.equal(JSON.stringify(paceFinding), paceFindingSource);
const elevationFinding = {
  answer: 'The largest section rise is in 0–5 km: 10 m of net elevation change.',
  charts: [{ unit: 'm', rows: [{ value: -20 }, { value: 10.04 }] }],
};
const elevationFindingSource = JSON.stringify(elevationFinding);
assert.equal(findingText(elevationFinding, 'mi'), 'The largest section rise is in 0–3.11 mi: 32.9 ft of net elevation change.');
assert.equal(findingText(elevationFinding, 'km'), elevationFinding.answer);
assert.equal(JSON.stringify(elevationFinding), elevationFindingSource);

// Verify the rendered numbers as well as helpers: labels alone must not switch
// units while the chart/table measurements retain their old numeric values.
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
// November 11, 2026: the generic chart renders of components/QuestionViz.tsx (a measured comparison in mi and km, four
// chart units, sample sizes unconverted, the source spec unmutated) were removed with that component, which no page
// rendered since the October 18, 2026 redesign (architecture review P1-6). The conversions themselves are checked above
// (paceLabel, distanceLabel, elevationLabel, unitText); the shipped pacing-pattern page is checked below.

assert.equal(unitText('between 2 and 20 minutes per km', 'mi'), 'between 3.22 and 32.19 minutes/mi');
assert.equal(unitText('2–20 min/km', 'mi'), '3.22–32.19 min/mi');
// A rate with words between the unit and "per km" converts its number, not only its label.
assert.equal(unitText('37.0 seconds gained per km, versus 17.8 seconds per km in the opening 10 km.', 'mi'), '59.55 seconds gained per mile, versus 28.65 seconds/mi in the opening 6.21 mi.');
assert.equal(unitText('10 minutes or more per km', 'mi'), '16.09 minutes or more per mile');
assert.equal(unitText('18.7 minutes. The final 12.195 km', 'mi'), '18.7 minutes. The final 7.58 mi');
assert.equal(unitText('2 to 20 min/km', 'mi'), '3.22 to 32.19 min/mi');

// November 11, 2026: components/StudyFigure.tsx (the definition-sensitivity figure in miles, no download link) and the
// onset chart's QuestionViz axis title in mi and km were removed with those components, which no page rendered
// (architecture review P1-6); /methodology draws the sensitivity rows in its own instrument and /slowdown its own onset
// chart (verify-research). The study still publishes the figure:
const { getStudyFigures } = require('../lib/study-figures.ts');
assert.ok(getStudyFigures().find(figure => figure.id === 'sensitivity'), 'The current source must publish definition sensitivity');
const UnitsProvider = require('../components/UnitsProvider.tsx').default;

const { getAnalysisStart } = require('../lib/analysis-server.ts');
const profileSpec = getAnalysisStart().answers.find(answer => answer.id === 'profile').charts[0];
const sourceProfile = JSON.stringify(profileSpec);
// November 11, 2026: re-pointed from the unshipped QuestionViz to the page that draws this profile, /analyses/pacing-pattern
// (its server HTML, in the default miles).
const AnalysisPage = require('../app/analyses/[slug]/page.tsx').default;
const profileHtml = renderToStaticMarkup(React.createElement(UnitsProvider, null, React.createElement(AnalysisPage, { params: { slug: 'pacing-pattern' } })));
// Sections are named by their mats in both modes (WP3, the redesign spec, section 3.10): "0–5K" … "40K–finish".
assert.match(profileHtml, /0–5K/);
assert.match(profileHtml, /40K–finish/);
assert.match(profileHtml, /per mile|\/mi\b/);
for (const row of profileSpec.rows) {
  assert.ok(profileHtml.includes(paceLabel(row.value * 60, 'mi')), 'Every real profile median must use the converted source pace');
}
// (The km render of this profile went with QuestionViz; mat names read the same in both units, checked by matLabel above.)
assert.equal(JSON.stringify(profileSpec), sourceProfile, 'Rendering the page must preserve all source values');
// The real pacing-pattern chart's axis in both units: every value covered, every label on its own grid.
const profilePaces = profileSpec.rows.flatMap(row => profileSpec.series.map(series => row[series.key] * 60));
for (const [units, ending] of [['mi', /:(?:00|15|30|45)$/], ['km', /:(?:00|15|30|45)$/]]) {
  const shown = profilePaces.map(seconds => paceValue(seconds, units));
  const axis = paceTicks(Math.min(...shown), Math.max(...shown), units);
  assert.ok(axis.domain[0] <= Math.min(...shown) && axis.domain[1] >= Math.max(...shown), `${units}: the pacing-pattern axis covers every pace`);
  for (const text of tickLabels(axis, units)) assert.match(text, ending, `${units}: pacing-pattern tick ${text} is on the round grid`);
}
// 2026-12-23: a gap between two paces is the difference of the two as printed. The page said "+40 s/mi" beside 9:50/mi
// and even pace 9:09/mi, 41 apart. In both units: every section's readout, the H1, the figure a list repeats, and the
// headline of a chosen course and time agree with the paces on the chart (read back from its own labels).
{
  const { explorerParts } = require('../components/analysis/ExplorerChart.tsx');
  const { insightHeadline } = require('../components/AnalysisExplorer.tsx');
  const { MARATHON_SECTION_ENDS } = require('../lib/section-labels.ts');
  const { getCityData } = require('../lib/analysis-server.ts');
  const { buildGuide } = require('../lib/personalized.ts');
  const { getNugget } = require('../lib/nuggets/index.ts');
  const summary = getAnalysisStart().summary, everyone = { age: 'all', gender: 'all', previous: null };
  const read = (label, units) => { const m = new RegExp(`(\\d+):(\\d\\d)/${units}`).exec(label); assert.ok(m, `${units}: a printed pace in "${label}"`); return Number(m[1]) * 60 + Number(m[2]); };
  /** The printed gaps of a drawn chart, each readout held to its two printed paces: the fastest and slowest section. */
  const gapsOf = (answer, goal, units, name) => {
    const { scrub, refs } = explorerParts({ id: 'profile', answer, goal, units, valuesId: 'v' }).chart.props;
    const even = read(refs[0].label, units);
    const gaps = scrub.points.values.map((pace) => read(pace, units) - even);
    assert.deepEqual(scrub.points.side[0].values, gaps.map((d) => `${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d)} s/${units}`), `${name}, ${units}: "Against even" is the difference of the two printed paces`);
    // 2026-12-24: "fast early" is the fastest 5K up to 20K and "slow late" the slowest section after it. They were the
    // extremes of all nine, so Prague's sentence gave its first 5K's 68 seconds as slow late.
    const early = gaps.filter((_, i) => MARATHON_SECTION_ENDS[i] <= 20), late = gaps.filter((_, i) => MARATHON_SECTION_ENDS[i] > 20);
    return { fast: -Math.min(...early), slow: Math.max(...late), first: gaps[0], slowest: Math.max(...gaps), opens: gaps[scrub.initial] };
  };
  const example = getAnalysisStart().answers.find((answer) => answer.id === 'profile'), n = getNugget('pattern.profile');
  const text = (html) => html.replace(/<[^>]+>/g, '').replace(/&nbsp;|\u00a0/g, ' ').replace(/\s+/g, ' ');
  for (const units of ['mi', 'km']) {
    const { fast, slow, opens } = gapsOf(example, Number(n.values.goal_min), units, 'pacing-pattern');
    assert.equal(opens, slow, `${units}: the readout opens on the slowest section`);
    if (n.guard) {
      const said = `ran ${fast} seconds a ${units === 'mi' ? 'mile' : 'kilometer'} fast early and ${slow} slow late.`;
      assert.ok(n.headline[units].replace(/\*/g, '').endsWith(said), `${units}: the H1 gives the printed gaps (${said})`);
      if (units === 'mi') assert.ok(text(/<h1[\s\S]*?<\/h1>/.exec(profileHtml)[0]).includes(said), 'The served H1 gives the printed gaps');
      const figure = units === 'mi' ? n.figure : n.figureKm;
      assert.equal(`${figure.value}${figure.unit}`, `${slow}\u00a0s/${units}`, `${units}: the figure is the readout's`);
    }
  }
  let headlines = 0, slowFirst = 0;
  // 2026-12-24: every course, not All courses and Boston alone (Prague's first 5K is its slowest section).
  for (const { city } of summary.cities) {
    const data = getCityData(city);
    assert.ok(data, `${city}: its aggregate`);
    for (const goal of [180, 195, 210, 225, 240, 255, 270, 285, 300]) for (const units of ['mi', 'km']) {
      const answer = buildGuide(data, summary, { city, goal, ...everyone }).find((item) => item.id === 'profile');
      const headline = answer.charts.length ? insightHeadline('profile', answer, goal, units, city) : '';
      if (!headline) continue;
      const { fast, slow, first, slowest, opens } = gapsOf(answer, goal, units, `${city} at ${goal} min`);
      const per = units === 'mi' ? 'mile' : 'kilometer', opened = first * 2 >= slow;
      const said = opened ? `ran the first 5K ${first} seconds a ${per} slow, then up to ${fast} fast before 20K and ${slow} slow after it.` : `ran ${fast} seconds a ${per} fast early and ${slow} slow late.`;
      assert.ok(headline.endsWith(said) && fast > 0 && slow > 0, `${city} at ${goal} min, ${units}: "${headline}" says its chart's gaps (${said})`);
      assert.ok(opens === slowest && (opens === slow || (opened && opens === first)), `${city} at ${goal} min, ${units}: the readout opens on a gap the sentence says (${opens})`);
      headlines += 1;
      if (city === 'Prague' && opens === first) slowFirst += 1;
    }
  }
  assert.ok(slowFirst > 0, 'A course whose first 5K is its slowest section is among those checked (Prague)');
  assert.ok(headlines >= 18, `The headlines of chosen courses and times are checked (${headlines})`);
}
// November 11, 2026: the two source checks that the Recharts pace axes (QuestionViz, QuestionLineChart) took these ticks
// were removed with those components (architecture review P1-6), the last users of Recharts.
const chartSource = name => fs.readFileSync(path.join(__dirname, '../components', name), 'utf8');
// The runner view's pace chart (LineProfile, no Recharts since the October 18, 2026 redesign) takes the same ticks: its
// domain and every gridline come from paceTicks, labelled with paceLabel.
assert.match(chartSource('RunnerContext.tsx'), /const axis = paceTicks\([^;]*, units, 6\);\n\s*const grid = axis \? \[\.\.\.new Set\(\[axis\.ticks\[0\][^;]*axis\.ticks\[axis\.ticks\.length - 1\]\]\)\] : \[\];/);
assert.match(chartSource('RunnerContext.tsx'), /<LineProfile [^>]*yDomain=\{axis \? axis\.domain : undefined\}[\s\S]*?yTicks=\{grid\.map\(v => \(\{ value: v, label: tick\(v\) \}\)\)\}/);
// December 19, 2026 (review round 1): every gridline keeps its figure. The labels moved to the plot's left edge, above
// their lines (gridSide="left"), so the rule that blanked a figure a line would cross at the right end ("clear(v) ?
// tick(v) : ''") went with the place it guarded; the ticks are still paceTicks' and still labelled by paceLabel.

// The header's units switch works on every page but the moved addresses' stubs (lib/unit-preference.ts), and the server
// render stops (so the build stops) when text changing with the units is on a page where the switch is inert.
// December 19, 2026: the rule was a list of pages with the working switch and the placeholder everywhere else, so the
// 404 and /half/races had a header of another shape (a review finding). The 404 (/_not-found, and any unknown address
// such as /toolsx) now has the working switch; the stubs keep the placeholder, and the build guard is unchanged there.
{
  const { unitSwitchShown } = require('../lib/unit-preference.ts');
  for (const page of ['/', '/about', '/slowdown', '/research', '/methodology', '/analyses', '/analyses/pacing-pattern', '/runners',
    '/courses', '/courses/boston', '/stories', '/stories/final-kick', '/tools', '/tools/plan', '/tools/qualifying/boston', '/finish-times', '/charts', '/charts/1', '/privacy', '/request-analysis',
    '/half', '/half/races', '/_not-found', '/toolsx', '/research-notes', '/methodology-notes', '/packsx', '/htw-notes']) assert.ok(unitSwitchShown(page), `The units switch works on ${page}`);
  // The moved addresses' stubs (lib/seo-routes.ts movedTo) show no text that changes with the units.
  for (const page of ['/research/personalized', '/htw', '/your-race', '/packs', '/packs/smyth_htw', '/packs/r01_banking_time']) assert.equal(unitSwitchShown(page), false, `${page} keeps the inert placeholder`);
  // A second copy of the provider whose next/navigation reports a chosen page, as the static export's render does.
  const providerFile = require.resolve('../components/UnitsProvider.tsx');
  let pathname = '/htw';
  const realLoad = Module._load;
  const cached = require.cache[providerFile];
  delete require.cache[providerFile];
  Module._load = function (request, parent, ...rest) {
    if (parent?.filename === providerFile && request === 'next/navigation') return { usePathname: () => pathname };
    return realLoad.call(this, request, parent, ...rest);
  };
  let units;
  try { units = require(providerFile); } finally { Module._load = realLoad; require.cache[providerFile] = cached; }
  const page = (...children) => renderToStaticMarkup(React.createElement(units.default, null, ...children));
  const e = React.createElement;
  const inert = /\/htw shows text that changes with the units, but the header's units switch is inert there/;
  assert.throws(() => page(e(units.UnitText, null, 'From the first 5 km to the finish.')), inert, 'Converted prose on an inert page stops the build');
  assert.throws(() => page(e(units.MarathonDistance)), inert);
  assert.throws(() => page(e(function Chart() { return `${units.useUnits().units} axis`; })), inert, 'So does any figure that reads the units');
  assert.equal(page(e(units.UnitText, null, 'Methods and sources.')), 'Methods and sources.', 'Prose with no kilometre figure is the same in both units and may go anywhere');
  assert.match(page(e(units.UnitSwitch), e(units.UnitLink, { href: '/tools' }, 'Tools')), /^<div class="unit-switch unit-switch-placeholder" aria-hidden="true">.*<a href="\/tools">Tools<\/a>$/, 'Links and the placeholder render on every page');
  const storyUnits = require('../components/story/Units.tsx');
  assert.equal(page(e(storyUnits.Checkpoint, { km: 30 }), ' ', e(storyUnits.Section, { i: 8 })), '30K 40K–finish', 'Mat names read the same everywhere, so they may go on any page');
  pathname = '/_not-found';
  assert.match(page(e(units.UnitSwitch)), /^<div class="unit-switch" role="group" aria-label="Distance and pace units">/, 'The 404 has the working switch, as every page that is not a stub');
  pathname = '/research';
  assert.equal(page(e(units.UnitText, null, 'From the first 5 km to the finish.')), 'From the first 3.11 mi to the finish.');
  assert.match(page(e(units.UnitSwitch)), /^<div class="unit-switch" role="group" aria-label="Distance and pace units">/, '/research has the working switch');
}

// November 11, 2026 (design review D2): a reading repeated on a next card, a contents row or a page-list row shows its
// kilometre twin when the reader chose km. The server HTML keeps the default (miles) figure; ByUnits swaps in the twin.
{
  const N = require('../lib/nuggets/index.ts');
  const twins = N.NUGGET_IDS.filter((id) => !N.CONTEXT_NUGGETS.includes(id)).map((id) => [id, N.readingOf(id)]).filter(([, r]) => r?.km);
  assert.ok(twins.length >= 1, 'At least one reading carries a kilometre twin (pattern.profile, weather.start)');
  const e = React.createElement;
  const byUnitsFile = require.resolve('../components/ui/ByUnits.client.tsx');
  const figureFile = require.resolve('../components/ui/ReadingFigure.tsx');
  const real = require.cache[byUnitsFile];
  for (const units of ['mi', 'km']) {
    // ByUnits as it renders once the units are read: the chosen side only.
    require.cache[byUnitsFile] = { id: byUnitsFile, filename: byUnitsFile, loaded: true, exports: { __esModule: true, default: (p) => (units === 'km' ? p.km : p.mi) } };
    delete require.cache[figureFile];
    const ReadingFigure = require(figureFile).default;
    for (const [id, r] of twins) {
      const html = renderToStaticMarkup(e(ReadingFigure, { reading: r, size: 's' }));
      const want = units === 'km' ? r.km : r;
      assert.ok(html.includes(want.value.replace(/</g, '&lt;')) && html.includes(want.sr), `${id}: the ${units} reading shows its own figure (${want.value}${want.unit ?? ''})`);
      assert.doesNotMatch(html, units === 'km' ? /s\/mi|°F|Fahrenheit|a mile/ : /s\/km|°C|Celsius|kilometer/, `${id}: no ${units === 'km' ? 'mile' : 'kilometre'} figure with ${units} chosen`);
    }
  }
  if (real) require.cache[byUnitsFile] = real; else delete require.cache[byUnitsFile];
  delete require.cache[figureFile];
  // The default render (before the units are read) is the miles figure, as the served HTML.
  const ReadingFigure = require(figureFile).default;
  for (const [id, r] of twins) assert.ok(renderToStaticMarkup(e(require('../components/UnitsProvider.tsx').default, null, e(ReadingFigure, { reading: r, size: 'm' }))).includes(r.sr), `${id}: the served HTML holds the miles figure`);
  // Every place the shell repeats a reading draws it through ReadingFigure, never the miles figure alone: the next card
  // imports it; the contents and page-list rows take it from their page (ChapterList imports no units island, so the
  // menu's compact list adds none to every page's first-load JavaScript).
  const nextCard = fs.readFileSync(path.join(__dirname, '../components/NextCard.tsx'), 'utf8');
  assert.match(nextCard, /<ReadingFigure reading=\{reading\}/, 'NextCard draws its reading through ReadingFigure');
  const list = fs.readFileSync(path.join(__dirname, '../components/ui/ChapterList.tsx'), 'utf8');
  assert.doesNotMatch(list, /<BigNumber\s|from '\.\/ReadingFigure'|ByUnits/, 'ChapterList draws a reading only through the Figure its page passes, and imports no units island');
  // 2026-12-19: the home page no longer lists the chapters (the site-ten spec, section 1; the list is on /research), so
  // it passes no readings.
  for (const file of ['app/stories/page.tsx', 'app/analyses/page.tsx']) {
    const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    // 2026-12-19: /stories and /analyses draw the same index row as /research (review round 1: three row shapes), so
    // they pass IndexFigure, the same units pair at the line's size (rendered below for every reading with a twin).
    assert.ok(/readingOf=\{\w+\}/.test(source) && /Figure=\{IndexFigure\}/.test(source), `${file} passes IndexFigure with its readings`);
  }
  // 2026-12-19: /research draws each chapter as an index row (the site-ten spec, section 5), whose figure sits inside
  // the row's line at the line's size. It passes IndexFigure, which follows the reader's unit the same way (a ByUnits pair,
  // the miles figure in the served HTML).
  {
    const source = fs.readFileSync(path.join(__dirname, '../app/research/(hub)/page.tsx'), 'utf8');
    assert.ok(/readingOf=\{\w+\}/.test(source) && /Figure=\{IndexFigure\}/.test(source), '/research passes IndexFigure with its readings');
    const { IndexFigure } = require('../components/ui/IndexLine.tsx');
    for (const [id, r] of twins) {
      const html = renderToStaticMarkup(e(require('../components/UnitsProvider.tsx').default, null, e(IndexFigure, { reading: r })));
      assert.ok(html.includes(r.sr), `${id}: an index row's served figure is the miles figure`);
    }
  }
}

// A per-degree effect follows the reader's degree (the redesign spec, section 3.10): perDegree converts a per-°C value.
{
  const { perDegree } = require('../lib/nuggets/format.ts');
  assert.equal(perDegree(1.8, 'mi'), 1);
  assert.equal(perDegree(1.8, 'km'), 1.8);
}

console.log('Verified mat names (5K … 40K, Finish; 0–5K … 40K–finish) in both units, one-decimal prose miles, display-only mile, pace and elevation conversions, source precision, checkpoint labels, prose ranges, URL preservation, rendered measurements, unchanged samples, real profile sections and round pace-axis ticks in both units, the same conversions where a lookbehind RegExp cannot be built (Safari before 16.4), and the working units switch on every page whose text changes with the units (the build stops otherwise); repeated readings (next cards, contents and page-list rows) show their kilometre twin; per-degree effects follow the reader\'s degree.');
