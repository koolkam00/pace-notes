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
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { PacingReadings, SectionComparison, RunnerPeerComparison, RunnerConditions, defaultGroup, lateWords, comparisonWords } = require('../components/RunnerContext.tsx');
const { runnerMetrics, RUNNER_POINTS } = require('../lib/runner-search.ts');
const render = (component, props) => renderToStaticMarkup(React.createElement(component, props));
/** Method, source and caveat copy, which since October 16, 2026 is on /methodology only. */
const METHOD_COPY = /Source:|source note|supplied|modell?ed weather|personal exposure|historical validity|not established|preceding-hour total includes|Higher means|ties count halfway|nearest millisecond|contains your own result|middle half|add up to the finish-time difference|at least 101|eligible finishes in|not inferred|do not establish|does not establish|cannot isolate|not a verified reconstruction|does not identify headwind/i;
// Lookup version 2 races: a record key, a distance and the lookup's status (0 counted).
const race = { id: 1, key: 'f1', db: 'f', distance: 'marathon', edition: 0, name: 'Fixture Runner', sex: 'F', age: 35, link: '0', confirmed: false, possible: false, status: 0, eligible: true, counted: true, reason: null, times: RUNNER_POINTS.map(km => km * 300) };
const reference = { ...race, id: 2, key: 'f2', edition: 1, times: RUNNER_POINTS.map(km => km * 320) };
const v2 = { distance: 'marathon', tier: 0, splits: true, db: 'f', noComparison: 0, q: 0, reason: null, unlisted: 0, timing: 'chip' };
const manifest = { editions: [{ ...v2, index: 0, context: 0, city: 'London', year: 2020, race: 'London Marathon' }, { ...v2, index: 1, context: 1, city: 'London', year: 2020, race: 'London Marathon' }] };
const metrics = runnerMetrics(race);
const weather = {
  date: '2020-01-01', scheduled_start: '09:00', start_hour: '2020-01-01T09:00', four_hour: '2020-01-01T13:00',
  temp_c: 0, feels_like_c: null, dewpoint_c: -1, humidity_pct: 50, wind_mps: 0, wind_dir_deg: null,
  precip_mm: 0, cloud_pct: null, pressure_hpa: null, warming_c: 2,
  hours: [{ time: '2020-01-01T09:00', temp_c: 0, feels_like_c: null, dewpoint_c: -1, humidity_pct: 50, wind_mps: 0, precip_mm: 0 },
    { time: '2020-01-01T13:00', temp_c: 2, feels_like_c: null, dewpoint_c: -1, humidity_pct: null, wind_mps: null, precip_mm: null }],
  source: 'Test source', source_url: 'https://example.org/weather', notes: 'A recorded source note.',
  context_label: 'Modeled weather near the scheduled start.', precipitation_note: 'The preceding-hour total includes rain, showers and snow.',
};
const terrain = {
  course_key: 'london', gain_m: 100, loss_m: 60, net_m: 35, source: 'Test route', source_url: 'https://example.org/route',
  notes: 'The first 5 km uses a supplied route proxy.', context_label: 'Supplied current-route context.', historical_validity_known: false,
  valid_from_year: null, valid_to_year: null, profile_distance_km: 42.161, segment_span_km: 42.195,
  reported_profile_gain_m: 120, reported_profile_loss_m: 80, aggregation_method: 'Sum the supplied sections through 42.195 km.',
  sections: RUNNER_POINTS.map((end, i) => ({ start_km: i ? RUNNER_POINTS[i - 1] : 0, end_km: end, gain_m: 10, loss_m: 6, net_m: 4 })),
};
const context = { weather, terrain, weather_reason: null, terrain_reason: null };
const original = JSON.stringify(context);
const mileConditions = render(RunnerConditions, { context, metrics, units: 'mi' });
assert.match(mileConditions, /32°F/);
// The morning is the heading, in whole degrees: a two-degree rise is 3.6°F (4°F), without the freezing-point offset.
assert.match(mileConditions, /<h3 class="rc-h">32°F near the start, 4°F warmer by 13:00\.<\/h3>/, 'The weather heading is the morning\'s finding');
assert.doesNotMatch(mileConditions, /36°F warmer/, 'A two-degree temperature rise is 3.6°F, without adding the freezing-point offset');
assert.match(mileConditions, /0 mph/); assert.match(mileConditions, /0 in/); assert.match(mileConditions, /Not available/);
assert.match(mileConditions, /328 ft/); assert.doesNotMatch(mileConditions, /\d\.\d ft\b/, 'Climbs in whole feet, as the course pages print them'); assert.match(mileConditions, /40K–finish/, 'Sections are named by their mats in both units'); assert.doesNotMatch(mileConditions, /\d\.\d\d\s*mi\b/, 'Miles never to two decimals');
assert.doesNotMatch(mileConditions, /first 3\.11 mi|A recorded source note|example\.org/, 'The weather and route records\' own notes and sources are not shown');
assert.doesNotMatch(mileConditions, METHOD_COPY, 'No method or source copy in the conditions');
assert.match(mileConditions, /Scheduled start: 09:00 local time/); assert.match(mileConditions, /Start-hour observation: 09:00/);
assert.ok(mileConditions.indexOf('Scheduled start:') > mileConditions.indexOf('Hourly readings'), 'The observation times are in the hourly readings, not under the cells');
// December 21, 2026 (review round 1): a no-break space holds each figure to its unit (a phone broke "246 / ft").
assert.match(mileConditions, /The route climbs 328\u00a0ft and descends 197\u00a0ft\./, 'An even race has no slowest 5K: the terrain heading gives the route\'s totals');
const uneven = { ...race, times: RUNNER_POINTS.map((km, i) => km * 300 + (i >= 6 ? (i - 5) ** 2 * 60 : 0)) };
// Round 4 (October 19, 2026): the heading is the route's totals for every race; "the slowest 5K climbs 98 ft" beside the
// race's pacing read as the slowdown's cause.
const climbing = render(RunnerConditions, { context: { ...context, terrain: { ...terrain, sections: terrain.sections.map(section => ({ ...section, net_m: 30 })) } }, metrics: runnerMetrics(uneven), units: 'mi' });
assert.match(climbing, /The route climbs 328\u00a0ft and descends 197\u00a0ft\./); assert.doesNotMatch(climbing, /slowest 5K/, 'No heading ties the slowest 5K to its climb');
// A route whose profile reads the water under a bridge (New York, Dubai) shows no climb, and no "not available" note.
const wetConditions = render(RunnerConditions, { context, metrics, units: 'mi', wet: true });
assert.match(wetConditions, /32°F near the start/); assert.doesNotMatch(wetConditions, /route climbs|Climbing|328 ft|Terrain is not available/, 'A wet profile: no climb at all');
// 2026-12-24: each section gives its climbing, the figure the course page's table and the hills page print, and no net change: the
// supplied route's net was a second number for the planner's and the course page's (Boston's first 5K −238 ft against −235).
const falling = render(RunnerConditions, { context: { ...context, terrain: { ...terrain, sections: terrain.sections.map((section, i) => ({ ...section, gain_m: 10 + i, loss_m: 41, net_m: -40 })) } }, metrics, units: 'mi' });
const climbRows = falling.slice(falling.indexOf('class="rc-terrain-rows"'));
assert.deepEqual([...climbRows.matchAll(/<small>([^<]*)<\/small>/g)].map(m => m[1]), Array.from({ length: 9 }, (_, i) => `${Math.round((10 + i) / 0.3048)} ft`), 'Each section prints its climbing');
assert.doesNotMatch(falling, /Net|131 ft|135 ft/, 'No section prints a net change, or a descent to subtract from its climb');
const metricConditions = render(RunnerConditions, { context, metrics, units: 'km' });
assert.match(metricConditions, /0°C near the start, 2°C warmer by 13:00\./); assert.match(metricConditions, /0 km\/h/); assert.match(metricConditions, /0 mm/); assert.match(metricConditions, /100 m/);
assert.equal(JSON.stringify(context), original, 'Display conversions must not mutate the source context');
assert.equal(defaultGroup(race), 'age_gender');
assert.equal(defaultGroup({ ...race, sex: null }), 'age', 'A usable age still supports age peers when gender is unrecorded');
assert.equal(defaultGroup({ ...race, age: null }), 'gender');
assert.equal(defaultGroup({ ...race, age: 1923, sex: null }), 'all', 'Do not turn an invalid recorded age into an age cohort');
const absent = render(RunnerConditions, { context: { weather: null, terrain: null, weather_reason: 'Ambiguous scheduled start.', terrain_reason: 'No exact course match.' }, metrics, units: 'mi' });
assert.match(absent, /<p class="rc-note">Weather is not available for this edition\.<\/p>/); assert.match(absent, /<p class="rc-note">Terrain is not available for this edition\.<\/p>/, 'A missing record is a quiet note, not a finding'); assert.doesNotMatch(absent, /0°F|0 mph|0 ft/);
assert.doesNotMatch(absent, /Ambiguous scheduled start|No exact course match/, 'The data screen\'s reasons are not shown');

for (const units of ['mi', 'km']) {
  const html = render(PacingReadings, { race, metrics, manifest, units });
  assert.match(html, /3:30:58\.5/); assert.doesNotMatch(html, METHOD_COPY, 'No method copy beside the pacing');
  assert.match(html, units === 'mi' ? /8:03\/mi/ : /5:00\/km/);
  // The view leads with the race report's verdict (an even race: no sustained slowdown), the term linked.
  // November 20, 2026 (review m3): the verdict takes the one decimal of the lap list's rows, so the fixture's last
  // stretch, a second slower than the 5–20K pace over 2.195 km, reads as the 0.1% its row says (it read "held").
  // December 22, 2026 (review round 2): two short sentences, "slower than" in place of "off the pace".
  assert.match(html.replace(/<!-- -->/g, ''), /No <a [^>]*href="\/methodology#sustained-slowdown"[^>]*>sustained slowdown<\/a>(?:<\/em>)?\. Slowest from 40K to the finish: 0\.1% slower than the pace from 5K to 20K\./);
  assert.match(html, /<span class="sr-only">40K–finish: [^<]*, \+0\.1% against the 5–20K pace<\/span>/, 'the row the verdict names says the same 0.1%');
}
const comparison = {
  key: 'age_gender', label: 'Women, ages 35–39', n: 201, other_n: 200, rank: 50, ties: 2, percentile: 75, median_finish: 13000,
  pace: { n: 101, from_sec: 12150, to_sec: 13050, q25: Array(9).fill(290), median: Array(9).fill(305), q75: Array(9).fill(320), late_change: { q25: 5, median: 12, q75: 20 } },
};
const milePeers = render(RunnerPeerComparison, { comparison, metrics, units: 'mi', where: 'in London 2020' });
// One placement sentence, in the race report's words (whole numbers down); no rank line and no placing disclaimer.
assert.match(milePeers, /Ahead of 75 in every 100 other finishes in this group\./); assert.doesNotMatch(milePeers, /of the 200 other/, 'No count in the placement: it would stand beside the pace group\'s different one'); assert.doesNotMatch(milePeers, /Finish \d+ of|share this time|official race placing|Slower finishes/);
assert.match(milePeers, /<span>Behind it <b>75%<\/b><\/span><span>In front of it <b>25%<\/b><\/span>/, 'Both segments are named the same way, under the bar');
assert.match(render(RunnerPeerComparison, { comparison: { ...comparison, key: 'all', percentile: 51.9 }, metrics, units: 'mi', where: 'in London 2020' }), /Ahead of 51 in every 100 other finishes in London 2020\./, 'Every eligible finish: the report\'s placement sentence, word for word, whole numbers down');
assert.match(milePeers, /From 30K this race held its 5–\u2060?20K pace; the group’s median ran 12% slower\./, 'The late pace as one named measure, this race then the group'); assert.doesNotMatch(milePeers, /percentage points/); assert.match(milePeers, /This race/); assert.match(milePeers, /Middle 50%/);
assert.doesNotMatch(milePeers, METHOD_COPY, 'No percentile definition or group caveat beside the peers');
assert.match(milePeers, /8:03\/mi/); assert.match(milePeers, /8:11\/mi/);
assert.match(render(RunnerPeerComparison, { comparison, metrics, units: 'km', where: 'in London 2020' }), /5:05\/km/);
// November 20, 2026 (review m3): one decimal, as the race report prints the same measure (it read 14% and 9%, 2%).
// December 22, 2026 (review round 3): whole percentages, the report's and the split check's precision.
assert.equal(lateWords(13.8, 8.7), 'From 30K this race ran 14% slower than its 5–20K pace; the group’s median ran 9% slower.');
assert.equal(lateWords(-2.04, 0.01), 'From 30K this race ran 2% faster than its 5–20K pace; the group’s median held its 5–20K pace.');
const sparse = render(RunnerPeerComparison, { comparison: { ...comparison, pace: null }, metrics, units: 'mi', where: 'in London 2020' });
assert.match(sparse, /pace group is too small/); assert.doesNotMatch(sparse, /101 eligible finishes/); assert.doesNotMatch(sparse, /median ran 12%/);

const paired = render(SectionComparison, { focus: { race, metrics }, reference: { race: reference, metrics: runnerMetrics(reference) }, manifest, id: 'pair' });
// One beat (round 4): the difference and where most of it came from, as stopwatch splits ("14:04", never "0:14:03.9").
assert.match(paired, /<h2 id="pair">London 2020 was 14:04 faster than London 2020; 1:40 of it in 0–\u2060?5K\.<\/h2>/); assert.doesNotMatch(paired, /0:1\d:\d\d|0:01:40/, 'Differences under an hour read m:ss');
assert.doesNotMatch(paired, METHOD_COPY, 'No method copy beside the section comparison');
assert.equal(comparisonWords('A 2024', 'B 2023', 60, { label: '35–40K', delta: 191 }), 'A 2024 was 1:00 slower than B 2023; the largest change was 35–\u206040K, 3:11 more.', 'A section larger than the whole difference is never "of it"');
assert.equal(comparisonWords('A 2024', 'B 2023', 0.2, { label: '35–40K', delta: 30 }), 'A 2024 and B 2023 took the same time; the largest change was 35–\u206040K, 0:30 more.');
assert.doesNotMatch(paired, /improved|previous race|earlier race/, 'A same-year pair is an A/B comparison without inferred chronology');

// A copy edition (lib/duplicate-editions.ts), synthetic: the later year repeats the earlier field, so without the screen
// it would be the default focus race. With it, the copy is no focus option, comparison, context row or split-check link.
const RunnerContext = require('../components/RunnerContext.tsx').default;
const copyManifest = { editions: [{ ...v2, index: 0, context: 0, city: 'Lakeside', year: 2021, race: 'Lakeside Marathon' }, { ...v2, index: 1, context: 1, city: 'Lakeside', year: 2025, race: 'Lakeside Marathon' }] };
const source = { ...race, id: 31, key: 'f31', edition: 0 }, repeated = { ...race, id: 32, key: 'f32', edition: 1 };
const screen = [{ city: 'Lakeside', year: 2025, duplicate_of: 2021, eligible_removed: 400, identical_nine_time_twins: 390 }];
const contextView = copyEditions => render(RunnerContext, { races: [source, repeated], manifest: copyManifest, units: 'mi', copyEditions });
// December 23, 2026 (review round 4): the finishes stand on a strip, a button per race, in place of the "Focus race" select; one race has no strip.
const stripOf = html => html.match(/<div class="rc-strip-row[^"]*"[\s\S]*?<\/div>/)?.[0] ?? '';
const focusOptions = html => (stripOf(html).match(/<button /g) || []).length;
const without = contextView([]), withCopy = contextView(screen);
assert.equal(focusOptions(without), 2); assert.match(stripOf(without), /aria-pressed="true" aria-label="Lakeside 2025/); assert.match(without, /class="rc-multi"/);
assert.equal(without, render(RunnerContext, { races: [source, repeated], manifest: copyManifest, units: 'mi' }), 'An empty screen leaves the view as it was');
assert.equal(focusOptions(withCopy), 0, 'One race left: no strip');
assert.equal((withCopy.match(/<option /g) || []).length, 0, 'No other race to compare with');
assert.match(withCopy, /class="rc-hero-race">Lakeside 2021/);
assert.doesNotMatch(withCopy, /2025|record 32|rc-multi/, 'The copy appears nowhere in the view');
assert.equal((withCopy.match(/split check/g) || []).length, 0, 'No split-check link in the view: the race report\'s share sheet has it');
assert.equal(render(RunnerContext, { races: [repeated], manifest: copyManifest, units: 'mi', copyEditions: screen }), '', 'A selection of copies alone has no context view');
// The race report (components/report/RaceReport.tsx, loaded on request): one "Make a race report" button, for the
// focus race, and none for a copy edition, which has no focus option; without the build's report data, no panel.
const reportData = { indexSha: null, archetypesSha: null, openingBands: [], typeCohort: null, courses: {} };
const withReport = render(RunnerContext, { races: [source, repeated], manifest: copyManifest, units: 'mi', copyEditions: screen, report: reportData });
assert.equal((withReport.match(/>Make a race report</g) || []).length, 1, 'One report button, for the eligible focus race');
assert.match(withReport, /Lakeside 2021 on one page, to print or share\./); assert.doesNotMatch(withReport.split('rc-report')[1], /2025/, 'The report panel never names the copy');
assert.doesNotMatch(withReport, /record 32/);
assert.equal(render(RunnerContext, { races: [repeated], manifest: copyManifest, units: 'mi', copyEditions: screen, report: reportData }), '', 'A copy edition alone has no report button');
assert.doesNotMatch(render(RunnerContext, { races: [source], manifest: copyManifest, units: 'mi' }), /Make a race report/, 'No report panel without the report data');
assert.doesNotMatch(withReport, METHOD_COPY, 'No method copy in the context view');
// Lookup version 2 (R4, D20, D16): every race in view shows its edition's labels; an own-record race (status 1, an
// edition that is not counted) keeps its own pacing, with no similar runners, conditions or race report.
const ownManifest = { editions: [{ ...copyManifest.editions[0] }, { ...copyManifest.editions[1], tier: 4, context: null, reason: 'Not counted.' }] };
const counted = render(RunnerContext, { races: [source], manifest: ownManifest, units: 'mi', report: reportData });
assert.match(counted, /class="rc-labels"[\s\S]*data-tier="stamped"[^>]*>Verified</, 'A counted race shows its tier badge');
assert.match(counted, /Similar runners/); assert.match(counted, /Make a race report/);
const ownRace = { ...repeated, status: 1, counted: false, reason: 'Not counted.' };
const own = render(RunnerContext, { races: [ownRace], manifest: ownManifest, units: 'mi', report: reportData });
assert.match(own, /class="rc-labels"[\s\S]*data-tier="unverified"[^>]*>Unverified</, 'An own-record race shows its edition\'s label');
// November 20, 2026 (D49): the offer in the tier module's words (it read "Its own pacing only").
assert.match(own, /Own pacing only: this race is compared with no other finishes\./);
assert.match(own, /sustained slowdown/, 'Its own pacing reading is shown');
assert.doesNotMatch(own, /Similar runners|Conditions|Make a race report|rc-tabs/, 'An own-record race is compared with no one and has no report');
console.log('Runner context UI passed: unchanged source values, weather/terrain units, missing versus zero, the placement in the race report’s words and the pace, exact checkpoints, same-year section differences, no method, source or caveat copy (on /methodology since October 16, 2026), and no focus option, comparison, split-check link or race report button for a copy edition; on lookup version 2 every race shows its edition’s labels and an own-record race keeps its own pacing only.');
