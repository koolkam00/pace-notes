// The runner search on lookup version 2 (schema 2): the browser client (lib/runner-search.ts), the search screens
// (components/RunnerSearch.tsx and components/runner/) and the /runners page. Three parts:
//   1. unit checks on fixtures: names, tokens, metrics, profile checks, what each result offers, the two lists, possible
//      matches, tier and link labels, the selection summary, copy editions, privacy and the page;
//   2. parity with the reference reader (scripts/lib/lookup-files.cjs) on a real build: thousands of queries at both
//      stages and both limits, the page's own search flow, and profiles, compared field by field;
//   3. refusals: a build whose bytes differ from their digests, or whose manifest names another release, loads nothing.
// The build is the committed lookup in public/data/runners (November 19, 2026: the final schema 2 lookup is committed and
// no development build remains). A folder that is not a schema 2 lookup fails this check: it is never skipped.
//
// The searches of part 2 are shared over the processors (--threads N; default one thread each, at most 8): every query is
// asked once, by one of the threads, through the same code, and the counts are added up.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const Module = require('node:module');
const ts = require('typescript');
const { threadsFor, share, serve, isMainThread } = require('./lib/threads.cjs');

const ROOT = path.join(__dirname, '..');
const LOOKUP_DIR = path.join(ROOT, 'public/data/runners');
const SERVED = '/data/runners/';
const QUERY_COUNT = Number(process.env.RUNNER_SEARCH_QUERIES || 2000);

for (const extension of ['.ts', '.tsx']) require.extensions[extension] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX, resolveJsonModule: true },
}).outputText, filename);
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) {
  return resolveFilename.call(this, request.startsWith('@/') ? path.join(ROOT, request.slice(2)) : request, ...args);
};

const C = require('../lib/runner-search.ts');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { SelectedAnalysis, RunnerRecordDetails, RecordedDetails } = require('../components/RunnerSearch.tsx');
const ProfileView = require('../components/runner/ProfileView.tsx').default;
const { default: SearchResults, NoMatchNext, racesLine, countLine, oneName, SearchMore, NarrowForm, MatchRows, alikeRows, matchKey, filterRows } = require('../components/runner/SearchResults.tsx');
const { listSummary, linkKey } = require('../components/runner/ProfileView.tsx');
const { profileNames } = require('../components/runner/records.tsx');
const { statusTag, linkSaid } = require('../components/runner/records.tsx');
const tiers = require('../lib/tiers.ts');
const h = React.createElement;
const html = element => renderToStaticMarkup(element);
const occurrences = (text, part) => text.split(part).length - 1;
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);
let checks = 0;
const waiting = [];
const ok = (value, message) => { assert.ok(value, message); checks++; };

// ---------------------------------------------------------------------------------------------------------------
// Fixtures in the client's own shapes (RunnerEdition, RunnerRace)
// ---------------------------------------------------------------------------------------------------------------
const edition = (index, city, year, extra = {}) => ({ index, distance: 'marathon', city, race: `${city} Marathon`, year, tier: 0, splits: true, db: 'f', noComparison: 0, q: 0, context: index, reason: null, unlisted: 0, timing: 'chip', ...extra });
const OWN = 'This edition is not verified, so it is compared with no other finishes.';
const HELD = 'This edition is held for review.';
const editions = [
  edition(0, 'London', 2020), edition(1, 'Boston', 2020), edition(2, 'Berlin', 2021),
  edition(3, 'Lakeside', 2018, { tier: 4, reason: OWN, context: null }),
  edition(4, 'Riverside', 2019, { tier: 3, splits: false, reason: HELD, context: null }),
  edition(5, 'Berlin', 2022, { distance: 'half', race: 'Berlin Half Marathon', db: 'h', context: null }),
  edition(6, 'Prague', 2023, { distance: 'half', race: 'Prague Half Marathon', db: 'h', context: null, tier: 4, noComparison: 1, timing: 'gun' }),
  edition(7, 'Madrid', 2019, { tier: 4, reason: OWN, context: null }),
];
const manifest = { schema_version: 2, release_tag: C.RUNNER_RELEASE, editions };
const POINTS = C.POINTS_KM.marathon;
const race = (id, ed, pace = 300, extra = {}) => {
  const e = editions[ed], marathon = e.distance === 'marathon', db = marathon ? 'f' : 'h';
  const times = C.POINTS_KM[e.distance].map(km => Math.round(km * pace));
  const status = marathon ? (e.reason === null ? 0 : e.splits ? 1 : 6) : null;
  return { key: db + id, db, id, edition: ed, distance: e.distance, name: 'José Smith', sex: null, age: null, times, link: '0', confirmed: false, screen: null, possible: false,
    status, eligible: marathon && (status === 0 || status === 1), counted: status === 0, reason: status === 1 || status === 6 ? e.reason : null, ...extra };
};
const linked = (r, link = '2', screen = 'bcd'.includes(link) ? 'birth_year_spread' : null) => ({ ...r, link, confirmed: C.CONFIRMED_LINKS.includes(link), screen, possible: !C.CONFIRMED_LINKS.includes(link) });

async function units() {
  // Names as shown: a token of digits alone never leads (round 6); a name of digits alone is shown as recorded.
  assert.equal(C.displayName('MARTIN, 1728207887'), 'Martin');
  assert.equal(C.displayName('Martin, Anne'), 'Anne Martin');
  assert.equal(C.displayName('SMITH, JOSÉ (GBR)'), 'José Smith · GBR');
  // Normalisation and tokens (the reference's rules, D24.4 and D24.5): accents and the fold table, whole words first,
  // beginnings in stage 2 only from three characters.
  assert.equal(C.normalizeName('𠮷野家'), '𠮷野家');
  assert.equal(C.normalizeName('Łukasz Øster-Straße'), 'lukasz oster strasse');
  const matches = (name, query, stage) => C.rowMatches(C.searchWords(name), C.queryTokens(query, stage), stage);
  ok(matches('Smith, José', 'jose smith', 1), 'Name order and accents never hide a match');
  ok(!matches('Smith, José', 'jos smi', 1) && matches('Smith, José', 'jos smi', 2), 'Stage 1 is whole words; stage 2 beginnings');
  ok(!matches('Smith, José', 'jos bro', 2), 'Every token must match');
  ok(!matches('William Smith', 'li smi', 2) && !matches('Liam Smith', 'li', 2) && matches('Li Smith', 'li smi', 2), 'A token under three characters matches a whole word only');
  ok(!matches('José Smith', '***', 2) && C.queryTokens('***', 1).length === 0, 'Punctuation alone is no query');
  assert.deepEqual(C.queryTokens('mar mart', 2), ['mart'], 'In stage 2 a token that begins another adds nothing');
  // Record keys (D18): a bare id is the marathon database's; f and h are themselves; nothing else is a key.
  assert.equal(C.recordKey('123'), 'f123'); assert.equal(C.recordKey('h77'), 'h77'); assert.equal(C.recordKey('f0'), 'f0');
  for (const bad of ['x1', 'f', '01', '1e3', 'f12 3', '-4', 'h1.5']) assert.equal(C.recordKey(bad), null, bad);
  // December 19, 2026 (review round 1): the press that loads more no longer prints a file size, so sizeLabel is gone
  // with its three expectations (74 KB, 412 KB, 1.2 MB); the press's words are checked further down.

  // Metrics: whole seconds; a boundary pace survives; out-of-order or missing times have none; halves have none.
  const base = race(1, 0), changed = race(2, 1, 280), later = race(3, 2, 270);
  const metrics = C.runnerMetrics(base);
  close(metrics.finish, 12659); close(metrics.pace, 12659 / 42.195); close(metrics.sections[8].end - metrics.sections[8].start, 2.195);
  ok(C.runnerMetrics({ ...base, times: [...base.times.slice(0, 8), base.times[7] + Math.ceil(2.195 * 120)] }), 'A permitted boundary pace survives');
  const slowing = race(4, 1, 300, { times: POINTS.map(km => Math.round(km * 300 + Math.max(0, km - 30) * 60)) });
  ok(C.runnerMetrics(slowing).lateChange > 19 && C.runnerMetrics(slowing).lateChange < 21, 'Late change read from the times');
  assert.equal(C.runnerMetrics({ ...base, times: [null, ...base.times.slice(1)] }), null);
  assert.equal(C.runnerMetrics({ ...base, times: base.times.map((t, i) => i === 1 ? base.times[0] : t) }), null);
  assert.equal(C.runnerMetrics(race(5, 5)), null, 'A half marathon has no pacing metrics in this adoption');
  const held = race(6, 4, 200, { name: 'Casey Partial' }), missing = race(7, 0, 200, { name: 'Casey Partial', status: 3, eligible: false, counted: false, reason: 'One or more checkpoint times are missing or could not be parsed.', times: [null, ...base.times.slice(1)] });
  assert.equal(C.runnerMetrics(held), null, 'Fast times in a held edition never become a best');
  assert.equal(C.runnerProgression([held, missing], manifest), null);
  assert.equal(C.runnerProgression([base, changed], manifest).yearChange, null, 'Two same-year races establish no chronology');
  const progression = C.runnerProgression([later, held, changed, base], manifest);
  assert.equal(progression.valid.length, 3); assert.equal(progression.best.race.key, later.key);
  assert.equal(C.runnerDuration(59.9996), '0:01:00'); assert.equal(C.runnerDuration(12659), '3:30:59'); assert.equal(C.runnerDuration(null), 'Not recorded');

  // A decoded profile as the page takes it: codes it does not know, a result that contradicts its edition, a lone
  // unlinked result inside a group, or confirmed and screened links in one person are refused.
  const decoded = r => ({ edition: r.edition, db: r.db, id: r.id, key: r.key, distance: r.distance, finish: r.times.at(-1), sex: r.sex, age: r.age, link: r.link, confirmed: r.confirmed, screen: r.screen, status: r.status === null ? null : String(r.status), name: r.name, times: r.times });
  const profileOf = (...rs) => C.runnerProfile({ names: ['José Smith'], results: rs.map(decoded) }, 1, 0, manifest);
  const lone = profileOf(race(10, 0));
  ok(lone.races.length === 1 && !lone.races[0].possible, 'A profile of one result is its own result, never a possible match');
  assert.equal(profileOf({ ...race(10, 0), age: 1923 }).races[0].age, 1923, 'A suspect recorded age is kept as recorded, never corrected');
  const group = profileOf(linked(race(11, 0)), linked(race(12, 5)), linked(race(13, 3), '5'), linked(race(14, 6), 'a'));
  const screened = profileOf(linked(race(15, 0), 'c'), linked(race(16, 5), 'd'));
  ok(screened.races.every(r => r.possible && !r.confirmed), 'A person whose keyed tiers failed a screen: every result a possible match');
  assert.deepEqual(group.races.map(r => [r.key, r.confirmed, r.possible]), [['f11', true, false], ['h12', true, false], ['f13', false, true], ['h14', false, true]]);
  assert.equal(group.races[2].reason, OWN, 'An own-record race carries its edition\'s sentence');
  assert.throws(() => profileOf(race(10, 0), race(10, 0)), /verified/, 'One record twice');
  assert.throws(() => profileOf(linked(race(11, 0)), race(12, 1)), /verified/, 'An unlinked result is its own result');
  assert.throws(() => profileOf(linked(race(11, 0)), linked(race(12, 1), 'c')), /verified/, 'A person\'s confirmed tiers are all keyed or none');
  assert.throws(() => profileOf({ ...race(11, 0), link: 'z' }), /verified/, 'An unknown link code is refused');
  // The screen (the lookup's w): exactly on codes b, c and d, and only one the page knows.
  assert.equal(screened.races[0].screen, 'birth_year_spread', 'A screened link carries its own screen');
  assert.throws(() => profileOf(linked(race(15, 0), 'c', null), linked(race(16, 5), 'd')), /verified/, 'A screened link without its screen is refused');
  assert.throws(() => profileOf(linked(race(11, 0), '2', 'sex_conflict'), linked(race(12, 5))), /verified/, 'A keyed link carries no screen');
  assert.throws(() => profileOf(linked(race(15, 0), 'c', 'shoe_size'), linked(race(16, 5), 'd')), /verified/, 'An unknown screen is refused');
  assert.throws(() => profileOf({ ...linked(race(11, 0)), screen: undefined }, linked(race(12, 5))), /verified/, 'A result without the screen field is refused');
  assert.throws(() => profileOf({ ...race(11, 0), key: 'h11' }), /verified/, 'A key names its database');
  assert.throws(() => profileOf({ ...race(11, 3), status: 0 }), /verified/, 'Counted only in a counted edition');
  assert.throws(() => profileOf({ ...race(11, 0), status: 9 }), /verified/);
  assert.throws(() => profileOf({ ...race(11, 5), status: 0 }), /verified/, 'A half carries no marathon status');
  assert.throws(() => profileOf({ ...race(11, 0), times: race(11, 0).times.slice(1) }), /verified/, 'A marathon has nine times');

  // What each result offers (R4, D20): its tag and the sentence in its disclosure, from the lookup's codes.
  const tag = r => statusTag({ race: r, manifest }, []);
  assert.equal(tag(base), null, 'A counted race says nothing more');
  // November 20, 2026 (decision D49, review m2): the words come from the tier module's record vocabulary; an
  // own-record race now says its offer, and a missing pacing report its reason, in words no edition label uses.
  assert.equal(tag(race(20, 3)), 'Own pacing only', 'An own-record race says it offers its own pacing only');
  assert.equal(tag(race(21, 4)), null, 'A finish-times-only edition is marked by its own label');
  assert.equal(tag(race(22, 0, 300, { status: 4, eligible: false, counted: false, reason: 'Checkpoint times are not strictly increasing.' })), 'No pacing report: times out of order');
  assert.equal(tag(missing), 'No pacing report: checkpoint times missing');
  assert.equal(tag(race(23, 0, 300, { status: 2, eligible: false, counted: false, reason: 'Duplicate of another recorded race; excluded from analysis.' })), 'No pacing report: duplicate of another record');
  assert.equal(tag(race(23, 0, 300, { status: 5, eligible: false, counted: false, reason: 'Finish or section pace falls outside the study quality bounds.' })), 'No pacing report: outside the pace bounds');
  assert.equal(tag(race(23, 0, 300, { status: 6, eligible: false, counted: false, reason: 'x' })), 'No pacing report: race not analyzed for pacing', 'Status 6 in an edition with splits that is not held');
  assert.equal(statusTag({ race: { ...race(23, 0, 300, { status: 6, eligible: false, counted: false, reason: 'x' }), edition: 1 }, manifest: { ...manifest, editions: editions.map(e => e.index === 1 ? { ...e, tier: 3 } : e) } }, []), 'No pacing report', 'A held edition\'s record: the label says why, the row says no report');
  assert.equal(tag(race(24, 5)), null); assert.equal(tag(race(25, 6)), null, 'A gun-time half says so by its label, not a tag');
  assert.equal(statusTag({ race: race(25, 6), manifest: { ...manifest, editions: editions.map(e => e.index === 6 ? { ...e, noComparison: 2, timing: 'chip' } : e) } }, []), 'Listed, not compared', 'A half whose course is suspected short');
  for (const file of ['components/runner/records.tsx', 'components/RunnerSearch.tsx', 'components/RunnerContext.tsx']) ok(!/Recorded times only|Limited: |Limited analysis|'Not compared'/.test(fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')), `${file} writes no hand-made record status`);
  const opened = r => html(h(RecordedDetails, { race: r, manifest }));
  // December 23, 2026 (review round 4): the details say why in a visitor's words (NO_PACING in records.tsx); the edition policy's and the lookup's own
  // sentences ("The producer holds this edition for review", "Pacing and peer comparisons are unavailable") are never printed.
  assert.match(opened(race(26, 3)), /Its pacing is shown, and it is compared with no other finishes\./); assert.doesNotMatch(opened(race(26, 3)), new RegExp(OWN));
  assert.match(opened(missing), /A checkpoint time is missing, so there is no pacing to show\./); assert.doesNotMatch(opened(missing), /could not be parsed|comparisons are unavailable/);
  assert.match(opened(missing), /Not recorded/, 'Missing checkpoints stay missing');
  assert.match(opened(missing), /Record f7\./, 'The record key is the disclosure\'s, in its new form');
  const halfOpened = opened(race(27, 6));
  assert.match(halfOpened, /This edition’s times are not compared with other races\./);
  assert.doesNotMatch(halfOpened + opened(race(28, 5)), /report|pacing view|coming|later|soon/i, 'A half promises nothing more');
  assert.match(opened(race(28, 5)), /Record h28\./);

  // A row: race and year, finish, the edition's tier (every row, the Verified badge too), Finish times only, and Gun
  // times only from the lookup's timing class (the required editions column tb).
  const row = (r, extra = {}) => html(h(RunnerRecordDetails, { race: r, manifest, ...extra }));
  assert.match(row(base), /<strong>London 2020<\/strong>/); assert.match(row(base), /3:30:59/);
  assert.match(row(base), /class="tier-badge" data-tier="stamped">Verified</, 'A verified edition shows its badge on the row');
  assert.match(row(race(29, 4)), /data-tier="held_for_review">Held for review<[\s\S]*data-split-tier="finish_time_only">Finish times only</);
  assert.match(row(race(30, 6)), /data-timing="gun">Gun times</, 'A gun-timed edition says so');
  assert.doesNotMatch(row(base), /Gun times/, 'A chip-timed edition says nothing about timing');
  for (const timing of ['chip_fallback', 'mixed', 'not_stated']) assert.doesNotMatch(html(h(RunnerRecordDetails, { race: base, manifest: { ...manifest, editions: editions.map(e => ({ ...e, timing })) } })), /Gun times/, timing);
  assert.doesNotMatch(row(base), /José Smith|Age not recorded|Recorded gender/, 'The row carries no name, age or gender: they are in the disclosure');
  assert.doesNotMatch(row(base) + row(race(31, 4)), /href=/, 'A row is a checkbox label: its labels are bare');

  // Link confidence: quiet words on a linked row, "Link confidence" read out before them (seen too since December 22, 2026:
  // a bare "Low" said nothing). A possible match stands under the heading that says it is one, so its row carries the words
  // and no pill of its own (review round 2, runners-possible-tag-stack); a screened keyed tier states its own screen (the lookup's w, per result).
  const linkHtml = r => row(r, { linked: true });
  assert.match(linkHtml(linked(base, '2')), /<span>Link confidence: <\/span>High</);
  assert.doesNotMatch(linkHtml(linked(base, '2')), /Possible match/, 'A keyed link is no possible match');
  assert.match(linkHtml(linked(base, '6')), /Link confidence: <\/span>Low, no age</);
  assert.match(linkHtml(linked(base, 'c')), /Link confidence: <\/span>High[\s\S]*recorded ages differ/);
  assert.match(linkHtml(linked(base, 'b', 'sex_conflict')), /Link confidence: <\/span>High, elite[\s\S]*recorded sexes differ/);
  assert.match(linkHtml(linked(base, 'd', 'two_results_in_one_edition')), /Link confidence: <\/span>Medium[\s\S]*two results in one edition/);
  // December 23, 2026 (review round 4): the key line says the confidence most of a list's rows share, whatever it is, and a row that differs says its
  // own, so every result's tier stays on the page (until then only "High" was said once and "Medium" stood on nine rows running).
  assert.deepEqual(linkKey([linked(base, '3'), linked(base, '3'), linked(base, '3')]), { said: 'Medium', words: ': Medium for all 3.' }); assert.equal(linkKey([linked(base, '2'), linked(base, '2')]).words, ': High for both.');
  assert.deepEqual(linkKey([linked(base, '3'), linked(base, '2'), linked(base, '2')]), { said: 'High', words: ': High unless the row says otherwise.' });
  ok([...'123456789abcd'].every(code => linkSaid(linked(base, code)).length > 2), 'Every link has words for the line or the row');
  assert.doesNotMatch(row(linked(base, '2')), /Link confidence/, 'A row outside a group of several shows no link');

  // The profile: two lists, each with its own count, span and best; possible matches apart under their own heading,
  // unticked; nothing counted across distances or from a possible match.
  const profile = { shard: 1, position: 0, names: ['José Smith', 'Jose Smith'], races: [
    linked(race(40, 0, 300)), linked(race(41, 2, 280, { name: 'Jose Smith' })), linked(race(42, 5, 290)), linked(race(43, 1, 250, { name: 'J Smith' }), '5'), linked(race(44, 6, 200), '9'),
  ] };
  const lists = C.runnerLists(profile, manifest);
  assert.deepEqual(lists.map(l => [l.distance, l.own.map(r => r.key), l.possible.map(r => r.key)]), [['marathon', ['f41', 'f40'], ['f43']], ['half', ['h42'], ['h44']]]);
  assert.equal(lists[0].summary.best.key, 'f41', 'The best is the list\'s own fastest, never a faster possible match (f43)');
  assert.equal(lists[1].summary.count, 1, 'A half list counts its own results only');
  assert.deepEqual(listSummary(lists[0], manifest), { said: '2 marathons, 2020–2021', best: 'Fastest recorded finish 3:16:55, Berlin 2021' }); // December 23, 2026 (review round 5): the list's heading and a line under it, not one run-on line
  assert.equal(listSummary(lists[1], manifest), null, 'One result needs no summary');
  const view = html(h(ProfileView, { profile, manifest, opened: 'José Smith', selected: new Set(), onToggle: () => {} }));
  // November 19, 2026: forms that differ only in accents, case, word order or a trailing code are one heading form (the
  // real page showed one name three ways); each record keeps its own spelling in its details.
  // December 23, 2026 (review round 5): the name is the page's h1, drawn by RunnerSearch over the lists from the same function.
  assert.deepEqual(profileNames(profile, 'x'), ['José Smith'], 'The name forms on record, one per set of search words');
  const forms = profileNames({ ...profile, names: ['Smith, José', 'José Smith (GBR)', 'Anna Smith'], races: [linked(race(40, 0), '2', null), { ...linked(race(41, 2)), name: 'José Smith (GBR)' }, { ...linked(race(45, 1)), name: 'Anna Smith' }].map((r, i) => i === 0 ? { ...r, name: 'Smith, José' } : r) }, 'x');
  assert.deepEqual(forms, ['José Smith', 'Anna Smith'], 'Distinct names stay; word order and a code do not make a second form');
  assert.deepEqual([...view.matchAll(/<h2[^>]*>([^<]+)<\/h2>/g)].map(m => m[1]), ['2 marathons, 2020–2021', 'Half marathons']); // December 23, 2026 (review round 5): each list is led by what it holds, under the page's h1
  assert.equal(occurrences(view, '>Possible matches</h3>'), 2, 'Possible matches apart in each list');
  assert.equal(occurrences(view, 'type="checkbox"'), 3, 'A box only where the race has a pacing view: no half has one'); /* December 23, 2026 (review round 4): ticking the others led to a second list of the same rows (5 boxes until then) */ assert.doesNotMatch(view, /checked=""/, 'Nothing is ticked by the page');
  assert.equal(occurrences(view, 'data-tier='), 5, 'Every row shows its edition\'s tier');
  assert.deepEqual([...view.matchAll(/data-offer="(\w+)"/g)].map(m => m[1]), ['report', 'report', 'report', 'times', 'times'], 'Each row says what it offers: the report for a counted marathon, recorded times for a half');
  // December 19, 2026 (review round 1): the key line no longer describes the row a reader is looking at ("Each row:
  // race, finish and its results label"); it keeps the one link that explains the results label, then link confidence.
  assert.match(view, /<p class="runner-list-key"><a [^>]*href="\/methodology#edition-tiers"[^>]*>What the results label means<\/a>\. <a [^>]*href="\/methodology#link-confidence"[^>]*>Link confidence<\/a>: High for all 3\.<\/p>/, 'One key line links the results label and says the link confidence the rows leave unsaid');
  assert.doesNotMatch(view.slice(0, view.indexOf('runner-possible-block')), /data-link-tier="high"/, 'An own row with High shows no link words');
  // November 20, 2026 (review m10): the key line is said once, counted over both lists' own results.
  // December 23, 2026 (review round 5), profile-jargon-before-races: it stands under both lists; the races come first.
  assert.equal(occurrences(view, 'class="runner-list-key"'), 1, 'One key line for the profile'); ok(view.indexOf('runner-list-key') > view.lastIndexOf('data-distance="half"'), 'The key line stands under both lists');
  const mixedLinks = { ...profile, races: [linked(race(40, 0, 300)), linked(race(45, 1, 290)), linked(race(41, 2, 280), '3')] };
  const mixedView = html(h(ProfileView, { profile: mixedLinks, manifest, opened: 'José Smith', selected: new Set(), onToggle: () => {} }));
  assert.match(mixedView, /Link confidence<\/a>: High unless the row says otherwise\./); assert.match(mixedView, /data-link-tier="medium"/);
  const allMedium = html(h(ProfileView, { profile: { ...profile, races: [linked(race(40, 0), '3'), linked(race(41, 2), '3')] }, manifest, opened: 'José Smith', selected: new Set(), onToggle: () => {} }));
  assert.match(allMedium, /Link confidence<\/a>: Medium for both\./); assert.doesNotMatch(allMedium, /data-link-tier/, 'and no row repeats it');
  assert.match(view, /Recorded as/, 'A possible match recorded under another spelling says so');
  const marathonList = view.slice(view.indexOf('data-distance="marathon"'), view.indexOf('data-distance="half"'));
  ok(!marathonList.includes('h42') && !marathonList.includes('Prague 2023'), 'A list holds one distance');
  // A group with no result of its own has no confirmed name.
  const loose = { shard: 1, position: 1, names: ['A Runner', 'B Runner'], races: [linked(race(50, 0), '5'), linked(race(51, 1), '7')] };
  const looseView = html(h(ProfileView, { profile: loose, manifest, opened: 'A Runner', selected: new Set(), onToggle: () => {} }));
  assert.deepEqual(profileNames(loose, 'A Runner'), ['A Runner']); assert.match(looseView, /2 results that may belong together/);
  // Search rows say what each row is, distances apart, possible matches counted apart.
  const m = { name: 'Smith, José', shard: 1, position: 0, edition: null, marathons: 3, halves: 2, possible: 1, onlyPossible: false, firstYear: 2011, lastYear: 2025 };
  // December 22, 2026 (review round 2, runners-rows-not-scannable): a row says its races and years, then on a line of its
  // own how many results it holds, so a list of one name is told apart at a glance; "2011–2025 · 1 possible match" ran on
  // one line after the counts until then. The same facts, in two lines.
  const two = (row, man = manifest) => [racesLine(row, man.editions), countLine(row, man)];
  const bare = { ...m, firstEdition: null, latestEdition: null };
  assert.deepEqual(two(bare), ['2011 to 2025', '3 marathons · 2 half marathons · 1 possible match']);
  assert.deepEqual(two({ ...m, edition: 5 }), ['Berlin · 2022', '1 half marathon']);
  assert.deepEqual(two({ ...bare, marathons: 0, halves: 0, possible: 4 }), ['2011 to 2025', '4 results'], 'What a row of possible matches is, is the heading over it');
  assert.deepEqual(two({ ...bare, onlyPossible: true, possible: 2 }), ['2011 to 2025', '2 results']);
  // November 20, 2026 (review M7, finished): a row of several results names its first and latest race (index columns
  // f and l), ordered by year only, in place of the bare years; a half reads as one; one year of two races, and one race.
  const fl = (first, latest) => ({ ...m, firstEdition: first, latestEdition: latest });
  assert.equal(two(fl(0, 6))[0], 'London 2020 to Prague half marathon 2023');
  assert.equal(two(fl(2, 5))[0], 'Berlin 2021 to Berlin half marathon 2022', 'A marathon and a half of one label are two races');
  const again = { ...manifest, editions: [...editions, edition(8, 'London', 2023), edition(9, 'Berlin', 2024, { distance: 'half', race: 'Berlin Half Marathon', db: 'h', context: null })] };
  assert.deepEqual(two({ ...fl(0, 8), marathons: 2, halves: 0, possible: 0 }, again), ['London · 2020 to 2023', '2 marathons'], 'One race in two years is named once');
  assert.equal(two({ ...fl(5, 9), marathons: 0, halves: 2, possible: 0 }, again)[0], 'Berlin half marathon · 2022 to 2024', 'One half in two years is named once, said as a half');
  assert.equal(two(fl(0, 1))[0], 'London and Boston · 2020');
  assert.deepEqual(two({ ...fl(2, 2), marathons: 1, halves: 0 }), ['Berlin · 2021', '1 marathon · 1 possible match']);
  assert.equal(two({ ...fl(1, 0), firstYear: 2020, lastYear: 2020 })[0], 'Boston and London · 2020', 'The words follow the columns, never a sort of their own');
  const labelled = { ...manifest, editions: [...editions, edition(8, 'Lakeside Half Marathon and 5K', 2024, { distance: 'half', db: 'h', context: null }), edition(9, 'Half Marathon', 2024, { distance: 'half', db: 'h', context: null })] };
  assert.equal(two({ ...fl(8, 8), marathons: 0, halves: 1 }, labelled)[0], 'Lakeside half marathon · 2024', 'A label that says its distances is not said twice');
  assert.equal(racesLine({ ...m, edition: 9 }, labelled.editions), 'Half Marathon · 2024', 'A label of distance words alone is kept whole');
  ok(oneName([m, { ...m, name: 'Jose Smith (ESP)' }]) === 'José Smith' && oneName([m, { ...m, name: 'Jose A Smith' }]) === null, 'The heading names the runner only where every row holds that one name');
  const twoRaces = [{ ...fl(0, 6), position: 7 }, { ...fl(0, 2), position: 8 }, { ...fl(0, 2), position: 9 }];
  assert.deepEqual([...alikeRows(twoRaces, manifest).entries()], [['1:8:Smith, José', 'first of two results alike'], ['1:9:Smith, José', 'second of two results alike']], 'Rows are told apart by their races first; only rows whose races are the same are numbered');
  // The hint for a long list is for one typed word only: a third word would hide most two-word records.
  // December 19, 2026 (review round 1): the note "Add a first name to narrow them." became a field of that name
  // (NarrowForm), still offered for one typed word only.
  const searchSource = ['components/RunnerSearch.tsx', 'components/runner/SearchResults.tsx'].map(file => fs.readFileSync(path.join(ROOT, file), 'utf8')).join('\n'); // December 22, 2026: what a search lists is a module of its own, loaded with the first search
  ok(/const oneWord = new Set\(normalizeRunnerName\(searched\)\.split\(' '\)\.filter\(Boolean\)\)\.size < 2;/.test(searchSource) && /const narrowing = !!result && !searchLoading && !searchError && \(!!alone \|\| matches\.length > NARROW_ABOVE\) && oneWord;/.test(searchSource) && /\{narrowing && <NarrowForm /.test(searchSource) && occurrences(searchSource, '<NarrowForm ') === 1, 'No "Add a first name" under a name of two or more words');
  const narrowForm = html(h(NarrowForm, { focus: false, busy: false, onNarrow: () => {} }));
  assert.match(narrowForm, /<form class="runner-narrow-form ph-no-capture"/, 'The first-name field is never captured'); assert.match(narrowForm, /<label for="runner-first-name"[^>]*>Add a first name<\/label>/); assert.match(narrowForm, /placeholder="First name"/, 'The surname is kept: only the first name is asked for'); // December 23, 2026 (review round 4): the placeholder ended in the surname

  // November 20, 2026 (review M7): the rows whose name is exactly what was typed come first, then the order before; rows
  // that read the same (one name, one line) are numbered, since the index holds nothing more for a row.
  const rowsOf = [{ ...m, name: 'Smith, José Maria', position: 1 }, { ...m, name: 'Ana Smith', position: 2 }, { ...m, name: 'Smith, José', position: 3, edition: 0 }, { ...m, name: 'José Smith', position: 4, edition: 0 }, { ...m, name: 'Jose A Smith', position: 5 }];
  assert.deepEqual(C.sortMatches(rowsOf, manifest, 'jose smith').map(r => r.position), [3, 4, 2, 5, 1], 'The two exact rows, then the others by name');
  ok(C.sortMatches(rowsOf, manifest, 'jose smith').slice(0, 2).every(r => C.exactName(r, C.queryTokens('jose smith', 1))) && C.exactName({ name: 'José Smith (ESP)' }, ['jose', 'smith']) && !C.exactName({ name: 'Jose A Smith' }, ['jose', 'smith']), 'Exact names first: word order, accents and a country code aside, no extra word');
  assert.deepEqual(C.sortMatches(rowsOf, manifest).map(r => r.position), C.sortMatches(rowsOf, manifest, '').map(r => r.position), 'Without a query the order is the one before');
  // December 22, 2026 (review round 2, runners-low-confidence-first): under a name, rows with a result of their own come
  // before rows of possible matches alone, whatever their size; the exact name still leads the list.
  const piles = [{ ...m, name: 'José Smith', position: 1, marathons: 0, halves: 0, possible: 40 }, { ...m, name: 'José Smith', position: 2, edition: 0, marathons: 1, halves: 0, possible: 0 }, { ...m, name: 'José Smith', position: 3, onlyPossible: true, possible: 9 }, { ...m, name: 'José A Smith', position: 4 }];
  assert.deepEqual(C.sortMatches(piles, manifest, 'jose smith').map(r => r.position), [2, 1, 3, 4], 'A result of their own first, then possible matches alone, then the longer names');
  const pileRows = html(h(MatchRows, { rows: C.sortMatches(piles, manifest, 'jose smith').slice(0, 3), manifest, openKey: null, loadingKey: null, onOpen: () => {}, named: 'José Smith' }));
  const longerRows = html(h(MatchRows, { rows: C.sortMatches(piles, manifest, 'jose smith'), manifest, openKey: null, loadingKey: null, onOpen: () => {}, named: 'José Smith' }));
  ok(longerRows.indexOf("<strong>London · 2020</strong>") >= 0 && longerRows.indexOf("Longer names") > longerRows.indexOf("ossible matches<") && longerRows.indexOf("<strong>José A Smith</strong>") > longerRows.indexOf('Longer names'), 'The typed name is said in the heading, and only a longer name leads its row');
  assert.equal(occurrences(pileRows, 'ossible matches<'), 1, 'What possible matches are is said once, over them'); ok(pileRows.indexOf('ossible matches<') > pileRows.indexOf('London · 2020') && !/José/.test(pileRows), 'and after the results; a list of one name leads each row with its race');
  const alike = alikeRows(C.sortMatches(rowsOf, manifest, 'jose smith'), manifest);
  assert.deepEqual([...alike.values()], ['first of two results alike', 'second of two results alike'], 'Two rows of one shown name and one race are numbered');
  assert.equal(alike.size, 2); ok(!alike.has(matchKey(rowsOf[0])), 'A row unlike every other has no number');
  assert.match(html(h(MatchRows, { rows: C.sortMatches(rowsOf, manifest, 'jose smith').slice(0, 2), manifest, openKey: null, loadingKey: null, onOpen: () => {}, alike })), /<small>London · 2020 · 1 marathon · first of two results alike<\/small>[\s\S]*<small>London · 2020 · 1 marathon · second of two results alike<\/small>/);
  // December 22, 2026 (review round 3, runner-results-no-race-filter): several results lead across every spelling of the
  // typed name, and a long list is filtered by race and year. A row that holds more races than it names is kept apart,
  // never dropped; possible matches stay last; the text typed reaches no address, history entry or event.
  const spelled = [{ ...m, name: 'José Smith', position: 1, edition: 0, marathons: 1, halves: 0, possible: 0 }, { ...m, name: 'José Smith (ESP)', position: 2, edition: null, marathons: 3, halves: 0, possible: 0 }];
  assert.deepEqual(C.sortMatches(spelled, manifest, 'jose smith').map(r => r.position), [2, 1], 'Three marathons before one, whatever the spelling');
  const filtered = [{ ...m, position: 1, edition: 0 }, { ...m, position: 2, edition: 1 }, { ...fl(1, 6), position: 3, firstYear: 2020, lastYear: 2023, marathons: 3, halves: 1, possible: 0 }, { ...fl(1, 6), position: 4, firstYear: 2020, lastYear: 2023, marathons: 1, halves: 1, possible: 0 }, { ...fl(0, 0), position: 5, firstYear: 2020, lastYear: 2020, marathons: 0, halves: 0, possible: 2, onlyPossible: true }];
  const pick = typed => { const got = filterRows(filtered, typed, manifest.editions); return [got.rows.map(r => r.position), [...got.unsure].map(r => r.position), got.sure]; };
  assert.deepEqual(pick('  '), [[1, 2, 3, 4, 5], [], 5]); assert.deepEqual(pick('lond'), [[1, 3, 5], [3], 2]);
  assert.deepEqual(pick('london 2020'), [[1, 3, 5], [3], 2]); assert.deepEqual(pick('2023'), [[3, 4], [], 2]); assert.deepEqual(pick('london 2019'), [[], [], 0], 'A year outside a row\'s years settles it');
  assert.deepEqual(pick('prague half'), [[3, 4], [], 2]);
  const { tidyRace } = require('../components/runner/records.tsx');
  assert.deepEqual(['SHOUTED CITY MARATHON', 'MARATONA DI ROMA', 'EDP Lisbon', 'Lakeside presented by Example Bank', 'BMW Berlin', 'New York', '東京'].map(tidyRace), ['Shouted City Marathon', 'Maratona di Roma', 'EDP Lisbon', 'Lakeside', 'BMW Berlin', 'New York', '東京']);
  // December 23, 2026: this tab's history entry holds the typed race with the search, so Back from an opened result finds
  // the list as it was; it still reaches no event and (the history calls below) no address.
  ok(!/filter/.test((searchSource.match(/trackAnalytics\([^;]*;/g) || []).join('\n')), 'The race typed is in no event');
  // Cowtown's yearly titles are shown and sorted under one name; no other race's title changes.
  assert.deepEqual(['45h The Cowtown Marathon, Half Marathon, Ultra & Healthy Hig Marathon Relay', '46th The Cowtown Marathon, Half Marathon & Ultra', 'Cowtown Half Marathon', '48th Colonial Half Marathon and 5K'].map(C.raceTitle), ['Cowtown Marathon', 'Cowtown Marathon', 'Cowtown Half Marathon', '48th Colonial Half Marathon and 5K']);
  // The press states: what the button lists, a refusal past the cap. December 19, 2026 (review round 1): no file size
  // and no "these words" on a button; a common word's count moved to the results' heading with the first-name field
  // under it (RunnerSearch), so SearchMore says neither.
  const more = r => html(h(SearchMore, { result: { matches: [], stage: 1, bytes: 0, alone: null, more: null, capped: null, ...r }, searched: 'smith', busy: false, onMore: () => {} }));
  assert.match(more({ more: { step: 'whole', bytes: 412000 } }), />Show all names</); assert.doesNotMatch(more({ more: { step: 'whole', bytes: 412000 } }), /\d\s?(?:KB|MB)/, 'No file size on a button');
  assert.match(more({ more: { step: 'beginnings', bytes: 0 } }), /Show names that start with “smith”</);
  assert.match(more({ capped: 'whole' }), /Too many recorded names match to list\. Add another name\./);
  assert.equal(more({ alone: { word: 'smith', names: 81234 } }), '', 'A common word alone: the heading and the field say it');
  ok(searchSource.includes('{alone ? `${count(alone.names)} names include “${searched}”` : matches.length ? `${found} for ${name ?? `“${searched}”`}`'), 'The heading leads with the count of names that include the word');

  // The selection: a ticked possible match is named wherever the selection is summed up; halves are listed apart,
  // never in a pacing figure.
  const render = (races, unit = 'mi', extra = {}) => html(h(SelectedAnalysis, { races, manifest, units: unit, ...extra }));
  const withPossible = render([linked(race(60, 0)), linked(race(61, 1, 280), '5')]);
  assert.match(withPossible, /Includes <a [^>]*href="\/methodology#link-confidence"[^>]*>1 possible match<\/a> you selected\./);
  assert.doesNotMatch(render([linked(race(60, 0)), linked(race(61, 1, 280))]), /possible match/i);
  // December 23, 2026 (review round 4): a half, or a marathon with no pacing view, has no box, so a selection holds only races with a pacing view
  // (until then three of them opened a second list of the same rows, "Each says why."). A profile with none offers one
  // door, for a marathon finish, and nothing to press.
  const profileHtml = races => html(h(ProfileView, { profile: { shard: 1, position: 0, names: ['José Smith'], races }, manifest, opened: 'José Smith', selected: new Set(), onToggle: () => {} })).replace(/<!-- -->/g, '');
  const bareFinish = (id, index) => linked(race(id, index, 290, { eligible: false, counted: false, status: 6, times: [...Array(8).fill(null), 12180] }));
  const nothing = profileHtml([bareFinish(62, 1), bareFinish(63, 0)]);
  assert.doesNotMatch(nothing, /type="checkbox"|<button|Tick/, 'Nothing to tick where nothing has pacing'); assert.match(nothing, /Only finishes were recorded, so there is no pacing to show\./);
  assert.doesNotMatch(nothing, /No pacing report/, 'The rows do not repeat it'); ok(nothing.indexOf('type="checkbox"') < 0 && nothing.indexOf('data-distance="marathon"') < nothing.indexOf('runner-record-door') && nothing.indexOf('runner-record-door') < nothing.lastIndexOf('no pacing to show'), 'The races, the door, then why'); // December 23, 2026 (review round 5)
  assert.equal(occurrences(nothing, 'runner-record-door'), 1, 'One door'); assert.match(nothing, /href="\/tools\/compare\?t=3:23&amp;via=runner"/);
  const halves = profileHtml([linked(race(62, 5)), linked(race(63, 6))]);
  assert.doesNotMatch(halves, /type="checkbox"|tools\/compare/, 'Halves have no box and no marathon door'); assert.match(halves, /href="\/tools\/predictor\?d=half&amp;t=[\d:]+&amp;via=runner"[^>]*><b>Finish-time predictor<\/b>/, 'a half\'s door is the predictor, with the handoff marker (December 23, 2026, review round 5: it had none)'); assert.equal(occurrences(halves, 'runner-record-door'), 1); assert.match(halves, /These races have no pacing to show\.|Only finishes were recorded/);
  assert.doesNotMatch(render([race(62, 5)]), /[0-9]:[0-5][0-9]\/(?:mi|km)|rc-multi|runner-context/, 'No figure is computed from a half');
  // The page opens a profile on the runner's own races that have a pacing view, never on a possible match (rule 10).
  ok(/const own = value\.races\.filter\(race => !race\.possible\), paced = own\.filter\(race => analysed\(/.test(searchSource) && /const open = paced\.length \? paced : value\.races\.length === 1 \? own : \[\];/.test(searchSource), 'A profile opens on its own races; a possible match waits for a tick');
  // Every selected finish is on the strip, the race in view pressed.
  const strip = render([linked(base), linked(later)]); assert.equal(occurrences(strip, 'aria-pressed='), 2 + occurrences(strip.slice(strip.indexOf('rc-tabs')), 'aria-pressed=')); assert.equal(occurrences(strip.slice(strip.indexOf('rc-strip-row'), strip.indexOf('rc-hero')), 'aria-pressed="true"'), 1);
  const ownRecord = render([race(65, 3)]);
  assert.match(ownRecord, /Lakeside 2018/); assert.match(ownRecord, /data-tier="unverified"/, 'An own-record view carries its edition\'s label');

  // The pacing views as before (round 4 and the report's verdict): kept from the schema 1 checks.
  const twoHtml = render([base, later]);
  assert.match(twoHtml, /class="rc-multi"/); assert.match(twoHtml, /<h2 id="[^"]*-title" class="rc-hero-title"><span class="rc-hero-race">/); // December 19, 2026 (review round 1): the race in view opens on its answer, so its heading is seen with two races as with one
  assert.doesNotMatch(twoHtml, /runner-numbers|Fastest selected eligible finish|recorded progression/);
  const fading = race(66, 1, 300, { times: POINTS.map(km => Math.round(km * 300 + Math.max(0, km - 30) * 90)) });
  // November 20, 2026 (review m3): the verdict takes the one decimal of the lap list's rows beside it.
  // December 19, 2026 (review round 1): the verdict is the answer panel's sentence, above the tabs, in place of the
  // pacing list's heading; the words are the same.
  // December 22, 2026 (review round 2): whether it slowed, then the slowest section and by how much, the report's and the
  // split check's words from one function (lib/report-verdict.ts); one italic whichever way it went.
  assert.match(render([fading]).replace(/<!-- -->/g, ''), /<p class="rc-hero-sentence"><em>A <a [^>]*>sustained slowdown<\/a><\/em> from 30K\. Slowest from [^<]*: 30% slower than the pace from 5K to 20K\.<\/p>/);
  assert.match(render([fading]), /Highlighted: the sustained slowdown\./);
  const mileHtml = render([base]);
  assert.match(mileHtml, /<h2 id="[^"]*-title" class="rc-hero-title"><span class="rc-hero-race">London 2020<\/span><span class="sr-only">, <\/span>[\s\S]*?3:30:59[\s\S]*?<\/h2>/, 'A faster held result never replaces the eligible finish'); // December 19, 2026: the heading's markup, same race and finish
  assert.doesNotMatch(mileHtml, /\d\.\d\d\s*mi\b/); assert.match(render([base], 'km'), /\/km/); assert.doesNotMatch(render([base], 'km'), /\d\/mi\b/);
  // December 22, 2026 (review round 3, runner-times-only-duplicate): "Your race records are here." and its paragraph are
  // gone. One race is its own panel, with its finish, its label, why there is no pacing and one door; "only the finish"
  // is said only where no checkpoint was recorded.
  const finishAlone = race(72, 0, 290, { eligible: false, counted: false, status: 6, times: [...Array(8).fill(null), 12180] });
  const alonePanel = render([finishAlone]).replace(/<!-- -->/g, '');
  assert.match(alonePanel, /<h2 id="runner-analysis-title"[^>]*>London 2020<\/h2>/); assert.match(alonePanel, /Only the finish was recorded, so there is no pacing to show\./);
  assert.equal(occurrences(alonePanel, 'data-tier='), 1, 'The panel says the edition\'s tier once'); assert.match(alonePanel, /href="\/tools\/compare\?t=3:23&amp;via=runner"[^>]*><b>Compare 3:23:00<\/b>/, 'One door, with the handoff marker');
  assert.doesNotMatch(alonePanel, /runner-races|runner-ineligible/, 'The record is not listed again under its panel');
  const heldPanel = render([held]).replace(/<!-- -->/g, '');
  // December 23, 2026 (review round 4): "The producer holds this edition for review" was the policy's sentence; the panel says it plainly, and its label links to the definition.
  assert.doesNotMatch(heldPanel, /Only the finish was recorded|producer|pooled/); assert.doesNotMatch(heldPanel, new RegExp(HELD)); assert.match(heldPanel, /Too few checkpoint times were recorded to show the pacing\./, 'No checkpoint times in this edition'); assert.match(html(h(RecordedDetails, { race: { ...race(23, 0, 300, { status: 6, eligible: false, counted: false, reason: HELD }), edition: 1 }, manifest: { ...manifest, editions: editions.map(e => e.index === 1 ? { ...e, tier: 3 } : e) } })), /This race’s results are still being checked, so there is no pacing to show\./, 'and one that has them, held'); assert.match(heldPanel, /href="\/methodology#edition-tiers"/);
  assert.doesNotMatch(render([race(73, 5)]), /tools\/compare/, 'A half has no marathon door'); assert.match(render([race(73, 5)]), /tools\/predictor\?d=half&amp;t=[\d:]+&amp;via=runner/, 'but the predictor\'s'); assert.match(render([race(73, 5)]), /<details class="runner-raw values" open=""/, 'and its recorded details stand open');
  assert.doesNotMatch(alonePanel + heldPanel, /Fastest selected eligible finish|Average pace|[0-9]:[0-5][0-9]\/(?:mi|km)|runner-peer|finish-percentile/, 'Records without a pacing view invent no figure');

  // Copy editions (lib/duplicate-editions.ts) stay recorded times only and reach no figure (kept from schema 1).
  const { copyEditions, copyEditionSentence, isCopyEdition } = require('../lib/duplicate-editions.ts');
  const lake = { ...manifest, editions: [...editions, edition(8, 'Lakeside', 2024), edition(9, 'Lakeside', 2019, { reason: null })] };
  const copies = [{ city: 'Lakeside', year: 2019, duplicate_of: 2024, eligible_removed: 51530, identical_nine_time_twins: 51212 }];
  ok(isCopyEdition({ city: 'Lakeside', year: 2019 }, copies) && !isCopyEdition({ city: 'Lakeside', year: 2024 }, copies), 'A copy is one city and year');
  const copy = { ...race(70, 0, 290), edition: 9 }, real = { ...race(71, 0, 290), edition: 8 };
  const copyHtml = html(h(SelectedAnalysis, { races: [copy, real], manifest: lake, units: 'mi', copyEditions: copies })) + html(h(RunnerRecordDetails, { race: copy, manifest: lake, copyEditions: copies }));
  assert.match(copyHtml, /<h2 id="[^"]*-title" class="rc-hero-title"><span class="rc-hero-race">Lakeside 2024<\/span><span class="sr-only">, <\/span>/); /* December 19, 2026: the heading's markup */ assert.match(copyHtml, /data-record="no_report:copy_edition">No pacing report</); // November 20, 2026 (D49): was "Recorded times only"; December 23, 2026 (review round 4): the reason is in the record's details
  assert.doesNotMatch(copyHtml, /largely repeat|rc-multi|Lakeside 2019 ·/, 'No copy in a figure, a focus option or an explanation');
  assert.equal(html(h(SelectedAnalysis, { races: [real], manifest: lake, units: 'mi', copyEditions: copies })), html(h(SelectedAnalysis, { races: [real], manifest: lake, units: 'mi' })));
  const story = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/insights/manifest.json'), 'utf8'));
  // The published screen comes from the story manifest of the adopted release. Until that family is rebuilt this part
  // cannot run: the verifier still runs the rest and then fails, naming what waits (never a pass).
  if (story.release_tag !== require('../analysis/release.json').tag) waiting.push('copy-edition screen: public/data/insights/manifest.json is not of the adopted release');
  else assert.deepEqual(copyEditions(), (story.duplicate_edition_screen ?? []).map(({ reason: _r, ...entry }) => entry).sort((a, b) => a.city.localeCompare(b.city) || a.year - b.year));
  if (!waiting.length) for (const entry of copyEditions()) assert.ok(copyEditionSentence(entry).includes(`(${entry.identical_nine_time_twins.toLocaleString('en-US')} of its`));

  // The tier and link words are the module's: no phrase of the vocabulary is typed in these files.
  for (const file of ['components/RunnerSearch.tsx', 'components/runner/records.tsx', 'components/runner/ProfileView.tsx', 'components/runner/SearchResults.tsx', 'lib/runner-search.ts']) {
    const source = fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/^\s*(\/\/|\*).*$/gm, '');
    for (const phrase of [...tiers.TIER_PHRASES, ...tiers.LINK_PHRASES, 'Possible matches']) ok(!source.includes(`'${phrase}'`) && !source.includes(`>${phrase}<`), `${file} types "${phrase}"`);
  }

  // Privacy (rule 18): the name never enters the address; old ?q= links are cleaned; the containers are never recorded;
  // analytics events carry no name, key or count beyond the allowed bands.
  const RunnerSearch = require('../components/RunnerSearch.tsx').default;
  const pageHtml = html(h(RunnerSearch));
  const input = pageHtml.match(/<input id="runner-name"[^>]*>/)?.[0];
  ok(input && !/\sname=/.test(input), 'The search field has no name, so no form can put ?q= in the address');
  assert.doesNotMatch(pageHtml.match(/<form[^>]*>/)[0], /\saction=/i);
  // December 25, 2026: the form's method is "dialog" and nothing else: the one method that sends nothing and loads no page.
  // It had none, so Search pressed before the page's scripts were ready loaded /runners again and lost the name typed.
  assert.deepEqual([...pageHtml.match(/<form[^>]*>/)[0].matchAll(/\smethod="([^"]*)"/gi)].map(m => m[1]), ['dialog']);
  assert.match(pageHtml.match(/<form[^>]*>/)[0], /ph-no-capture/);
  const source = fs.readFileSync(path.join(ROOT, 'components/RunnerSearch.tsx'), 'utf8');
  const client = fs.readFileSync(path.join(ROOT, 'lib/runner-search.ts'), 'utf8');
  assert.doesNotMatch(source, /searchParams\.(?:set|append)\(\s*['"]q['"]|[?&]q=\$\{|['"]q=['"]?\s*\+/, 'Never write the search text into the address');
  // December 23, 2026: an opened result, an opened report and "New search" have entries of their own, on the same address:
  // every call is one of these, and none of them names an address but the two that write the search's own, without it.
  const historyCalls = (source.match(/history\.(?:push|replace)State\(.*?, ''(?:, [^;]*?)?\)(?=;)/g) || []).sort();
  assert.equal(historyCalls.length, (source.match(/history\.(?:push|replace)State\(/g) || []).length, 'Every history call is read');
  assert.deepEqual(historyCalls, [
    "history.pushState({ ...window.history.state, runnerOpen: matchKey(row) }, '')",
    "history.pushState({ ...window.history.state, runnerReport: key }, '')",
    "history.pushState({ runnerQuery: '' }, '')",
    "history.pushState({ runnerQuery: value }, '', href)",
    "history.replaceState({ ...window.history.state, runnerFilter: filter, runnerPage: page, runnerAllow: allow }, '')",
    "history.replaceState({ runnerQuery: value }, '', href)",
    "history.replaceState({ runnerQuery: value }, '', url.pathname + url.search + url.hash)",
  ], 'What a history entry holds, and that no address holds it');
  ok(/address\.searchParams\.delete\('q'\);\s*const href = unitHref\(address\.pathname/.test(source), 'The address written beside a search is the page\'s own');
  assert.match(source, /url\.searchParams\.delete\('q'\)/);
  for (const call of source.match(/trackAnalytics\([^;]*?\)(?=[;\s}])/g) || []) assert.match(call, /^trackAnalytics\('(runner_search_submitted|runner_search_completed|runner_profile_opened|race_comparison_opened)', \{/, call);
  assert.doesNotMatch(source.match(/trackAnalytics\([\s\S]*?\}\)/g).join('\n'), /query|searched|name|key|\.id\b|race\.|shard|position/, 'No name, key or record in an event');
  assert.doesNotMatch(client, /localStorage|sessionStorage|indexedDB|document\.cookie/, 'The client stores nothing in the browser');
  assert.doesNotMatch(source + client, /fetch\([^)]*(?:query|searched|normalize)/, 'A request never carries the search text');
  for (const id of ['runner-results', 'runner-profile', 'runner-selection', 'runner-reading']) assert.match(source, new RegExp(`${id}[^"]*ph-no-capture|ph-no-capture[^"]*${id}|id="${id}" className="ph-no-capture"|className="${id}[^"]*ph-no-capture`), `${id} is never recorded`);
  // No match: fixed addresses, never the search text.
  assert.deepEqual([...html(h(NoMatchNext)).matchAll(/href="([^"]*)"/g)].map(m => m[1]), ['/tools/compare', '/tools/split-check', '/request-analysis?about=/runners']); // December 23, 2026 (review round 5): three doors, the first two as the page named them before the search; the races covered are links in the hint. December 25, 2026: the last names this page, always the same, so the request page asks what is missing and not for an analysis
  // December 25, 2026: which race was expected is asked where the search looked everywhere and found nobody, and not where
  // too many names hold the word: there the race was never in question.
  const listed = extra => html(h(SearchResults, { result: { matches: [], stage: 1, bytes: 0, alone: null, more: null, capped: null, ...extra }, searched: 'Lee', manifest: { editions }, focusFirst: false, busy: false, moreLoading: false, narrowing: false, beginnings: false, page: 0, filter: '', loadingKey: null, back: null, onPage() {}, onFilter() {}, onOpen() {}, onNarrow() {}, onMore() {} }));
  const asksWhich = extra => /Which race did you expect to find\?/.test(listed(extra));
  assert.ok(asksWhich({}), 'Nobody found: asked');
  for (const extra of [{ capped: 'whole' }, { capped: 'beginnings' }, { alone: { word: 'lee', names: 44365 } }, { more: { step: 'whole', bytes: 400000 } }]) assert.ok(!asksWhich(extra), `Not asked: ${JSON.stringify(extra)}`);
  // Method, source and coverage copy is /methodology's (rule 15).
  assert.doesNotMatch(source + fs.readFileSync(path.join(ROOT, 'components/runner/ProfileView.tsx'), 'utf8'), /How search and analysis work|Download the complete data|records in the database|\/about#data-coverage|person_id|identity file/, 'No method copy on /runners');
  // Every screen the lookup can carry has its words, and the page no longer guesses one from the identity file.
  ok(C.SCREENS.filter(Boolean).every(s => s in tiers.SCREEN_WORDS) && Object.keys(tiers.SCREEN_WORDS).every(s => C.SCREENS.includes(s)), 'The lookup\'s screens are the tier module\'s');
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'app/runners/page.tsx'), 'utf8'), /identity\.json|screens=/, 'The reason comes from each result, never from a release-wide count');
}

// ---------------------------------------------------------------------------------------------------------------
// 2 and 3. Parity with the reference reader on a real build, and refusals
// ---------------------------------------------------------------------------------------------------------------
// Files for the client, answered from the folder; `tamper` changes the bytes of the files it names.
let tamper = null, requests = 0, bytes = 0;
function serveFiles() {
  const original = global.fetch;
  global.fetch = async url => {
    const u = String(url);
    assert.ok(u.startsWith(SERVED), u);
    const rel = u.slice(SERVED.length).replace(/\?v=[^&]*$/, '');
    assert.match(rel, /^(manifest\.json|editions\.json\.gz|index\/(p\/\d{2}|\d{5})\.json\.gz|profiles\/(p\/\d{2}|[0-9a-f]{3})\.json\.gz)$/, 'Only the lookup\'s own files');
    if (rel !== 'manifest.json') assert.match(u, /\?v=[a-f0-9]{64}$/, 'Every file but the manifest is asked for by its digest');
    let data = fs.readFileSync(path.join(LOOKUP_DIR, rel));
    if (tamper && tamper.rel(rel)) data = tamper.change(data);
    requests++; bytes += data.length;
    return new Response(data, { status: 200 });
  };
  return () => { global.fetch = original; };
}

/** One thread's share: the queries compared with the reference reader, or (flow) taken through the page's own search. */
let opened = null;
async function searches({ compare, flow }) {
  if (!opened) { serveFiles(); opened = { manifest: await C.loadRunnerManifest(), lookup: require('./lib/lookup-files.cjs').openLookup(LOOKUP_DIR) }; }
  const { manifest, lookup } = opened;
  const before = { checks, requests, bytes };
  const strip = rows => rows.map(({ words, ...row }) => row);
  let compared = 0, refused = 0, alone = 0;
  for (const q of compare) for (const stage of [1, 2]) for (const limit of [C.SEARCH_AUTO, C.SEARCH_HARD_CAP]) {
    const mine = await C.searchStage(q, stage, manifest, undefined, limit);
    const ref = lookup.search(q, stage, limit);
    assert.deepEqual(mine.plan, ref.plan, `${q} ${stage} plan`); assert.equal(mine.refused, ref.refused, `${q} ${stage} refused`);
    assert.deepEqual(mine.rows, strip(ref.rows), `${q} ${stage} rows`);
    compared++; if (mine.refused) refused++; if (mine.plan.alone) alone++;
  }
  // The page's flow: never past the cap; a press only for what it says; every listed row matches its stage.
  let profiles = 0;
  const flows = { auto: 0, more: 0, capped: 0 }, rowWords = { rows: 0, oneRace: 0 };
  for (const q of flow) {
    const r = await C.searchRunnerNames(q, manifest);
    ok(r.bytes <= C.SEARCH_AUTO || r.matches.length === 0, `${q}: loaded past ${C.SEARCH_AUTO} bytes unasked`);
    if (r.more) { flows.more++; ok(r.more.bytes >= 0 && r.bytes + r.more.bytes <= C.SEARCH_HARD_CAP, `${q}: a press past the cap`); }
    if (r.capped) flows.capped++; else if (!r.more) flows.auto++;
    for (const row of r.matches) {
      if (row.edition !== null) { ok(row.firstEdition === null && row.latestEdition === null, `${q}: a row of one result names a first or latest race`); continue; }
      const first = manifest.editions[row.firstEdition], latest = manifest.editions[row.latestEdition];
      ok(first && latest && first.year === row.firstYear && latest.year === row.lastYear && (first.year < latest.year || first.index <= latest.index), `${q}: a row's first and latest race are not its first and last year`);
      const line = racesLine(row, manifest.editions);
      ok(line.includes(String(first.year)) && line.includes(String(latest.year)) && !/\d{4}–\d{4}/.test(line), `${q}: the row's words do not name its races`);
      if (first.year !== latest.year && first.distance === latest.distance && first.city === latest.city) ok(line.includes(`${first.year} to ${latest.year}`), `${q}: one race in two years is not named once`);
      rowWords.rows++; if (row.firstEdition === row.latestEdition) rowWords.oneRace++;
    }
    for (const row of r.matches.slice(0, 3)) {
      const mine = await C.loadRunnerProfile(row.shard, row.position, manifest);
      const ref = lookup.profile(row.shard, row.position);
      assert.deepEqual(mine.names, ref.names);
      assert.deepEqual(mine.races.map(x => [x.key, x.id, x.db, x.edition, x.distance, x.name, x.sex, x.age, x.link, x.confirmed, x.screen, x.status === null ? null : String(x.status), x.times]),
        ref.results.map(x => [x.key, x.id, x.db, x.edition, x.distance, x.name, x.sex, x.age, x.link, x.confirmed, x.screen, x.status, x.times]), `${q} profile ${row.shard}:${row.position}`);
      for (const list of C.runnerLists(mine, manifest)) {
        ok([...list.own, ...list.possible].every(x => x.distance === list.distance), 'One distance per list');
        ok(!list.summary || list.summary.count === list.own.length, 'A list counts its own results only');
        ok(!list.summary?.best || list.own.includes(list.summary.best), 'A best is never a possible match');
      }
      profiles++;
    }
  }
  return { compared, refused, alone, flows, rowWords, profiles, checks: checks - before.checks, requests: requests - before.requests, bytes: bytes - before.bytes };
}

async function parity() {
  const head = JSON.parse(fs.readFileSync(path.join(LOOKUP_DIR, 'manifest.json'), 'utf8'));
  assert.equal(head.schema_version, 2, `${LOOKUP_DIR} is not a schema 2 runner lookup`);
  const { openLookup } = require('./lib/lookup-files.cjs');
  const lookup = openLookup(LOOKUP_DIR);
  const putBack = serveFiles();
  try {
    const manifest = await C.loadRunnerManifest();
    assert.deepEqual(manifest.editions, lookup.editions, 'Every edition as the reference decodes it, its timing class (tb) included');
    const gun = manifest.editions.filter(e => e.timing === 'gun').length;
    ok(gun > 0 && manifest.editions.every(e => tiers.TIMING_CLASSES.includes(e.timing)), 'Every edition has a timing class, and some are gun-timed');

    // Names to search: a deterministic spread of leaves, a few names from each, then queries a visitor would type.
    const leaves = manifest.index.leaves, step = Math.max(1, Math.floor(leaves / 250));
    const names = [];
    for (let n = 0; n < leaves && names.length < QUERY_COUNT; n += step) {
      const rows = C.decodeLeaf(JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(LOOKUP_DIR, C.leafPath(n))))));
      for (let i = 0; i < rows.length && names.length < QUERY_COUNT; i += Math.max(1, Math.floor(rows.length / 8))) names.push(rows[i].name);
    }
    const queries = new Set(['john smith', 'smith', 'de la', 'zzyzx qq', 'mar', 'michael', 'li wei', 'van der', 'jose luis', 'a', 'o brien', 'müller', 'Ørjan', '𠮷野家', 'kowal']);
    names.forEach((name, i) => {
      const words = C.searchWords(name);
      if (!words.length) return;
      if (i % 4 === 0) queries.add(name); else if (i % 4 === 1) queries.add(words.map(w => w.slice(0, 3)).join(' '));
      else if (i % 4 === 2) queries.add(words[words.length - 1]); else queries.add(words.slice(0, 2).reverse().join(' ').toUpperCase());
    });
    // Every query is in one share of 24; a share is one task, so a slow query holds up one thread only.
    const list = [...queries], shares = Array.from({ length: 24 }, (_, i) => ({ compare: list.filter((_, at) => at % 24 === i), flow: list.slice(0, 600).filter((_, at) => at % 24 === i) }));
    const found = await share(__filename, null, shares, threadsFor(process.argv.slice(2)));
    const total = pick => found.reduce((sum, one) => sum + pick(one), 0);
    const compared = total(one => one.compared), refused = total(one => one.refused), alone = total(one => one.alone), profiles = total(one => one.profiles);
    const flows = { auto: total(one => one.flows.auto), more: total(one => one.flows.more), capped: total(one => one.flows.capped) };
    const rowWords = { rows: total(one => one.rowWords.rows), oneRace: total(one => one.rowWords.oneRace) };
    checks += total(one => one.checks); requests += total(one => one.requests); bytes += total(one => one.bytes);
    assert.equal(compared, queries.size * 4, 'Every query is compared at both stages and both limits');
    assert.equal(flows.auto + flows.more + flows.capped, Math.min(600, queries.size), 'Every flow is run');

    // Screened links (codes b, c, d with their w): a sweep of 16 shards, every profile that holds one compared field
    // by field, so the reason a row states is the lookup's own for that result.
    const L = require('./lib/lookup.cjs');
    const screens = {};
    let screenedProfiles = 0;
    for (let shard = 7; shard < C.PROFILE_SHARDS && screenedProfiles < 200; shard += 256) {
      const page = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(LOOKUP_DIR, C.profilePagePath(Math.floor(shard / C.PAGE_SIZE))))));
      const all = L.decodeShard(JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(LOOKUP_DIR, C.shardPath(shard))))), lookup.editions);
      ok(all.length === page.shards[shard % C.PAGE_SIZE][0], 'A shard holds the profiles its page says');
      for (let position = 0; position < all.length && screenedProfiles < 200; position++) {
        const ref = all[position];
        if (!ref.results.some(x => x.screen !== null)) continue;
        const mine = await C.loadRunnerProfile(shard, position, manifest);
        assert.deepEqual(mine.races.map(x => [x.key, x.link, x.screen, x.possible]), ref.results.map(x => [x.key, x.link, x.screen, ref.results.length > 1 && !x.confirmed]), `screened profile ${shard}:${position}`);
        for (const x of mine.races) if (x.screen) { screens[x.screen] = (screens[x.screen] || 0) + 1; ok('bcd'.includes(x.link) && x.possible, 'A screened result is a possible match of a confirmed tier'); }
        screenedProfiles++;
      }
    }
    ok(screenedProfiles > 0, 'The sweep found screened links');
    ok(rowWords.rows > 0, 'The searches listed rows of several results');

    // Refusals: a changed byte anywhere in the chain, another release or a stand-in build on the published path.
    const flip = data => { const copy = Buffer.from(data); copy[copy.length >> 1] ^= 1; return copy; };
    const fresh = async () => { C.clearRunnerCaches(); return C.loadRunnerManifest(); };
    tamper = { rel: rel => rel === 'manifest.json', change: data => Buffer.from(JSON.stringify({ ...JSON.parse(data), release_tag: 'pace-notes-other' })) };
    await assert.rejects(fresh, /verified/, 'Another release is refused');
    tamper = { rel: rel => rel === 'editions.json.gz', change: flip };
    await assert.rejects(fresh, /verified/, 'A changed editions file is refused');
    tamper = null;
    const verified = await C.loadRunnerManifest();
    const leafQuery = [...queries].find(q => q.length > 6 && !/\s/.test(q)) || 'michael';
    const plan = (await C.searchStage(leafQuery, 1, verified)).plan;
    const target = C.leafPath(plan.leaves[0]);
    tamper = { rel: rel => rel === target, change: flip };
    C.clearRunnerCaches();
    const reloaded = await C.loadRunnerManifest();
    await assert.rejects(() => C.searchStage(leafQuery, 1, reloaded), /verified/, 'A changed leaf is refused');
    tamper = { rel: rel => /^index\/p\/\d{2}\.json\.gz$/.test(rel), change: flip };
    C.clearRunnerCaches();
    await assert.rejects(() => C.searchStage(leafQuery, 1, reloaded), /verified/, 'A changed directory page is refused');
    tamper = { rel: rel => /^profiles\/[0-9a-f]{3}\.json\.gz$/.test(rel), change: flip };
    const someRow = lookup.search('john smith', 1, C.SEARCH_HARD_CAP).rows[0] || lookup.search(names[0], 1, C.SEARCH_HARD_CAP).rows[0];
    C.clearRunnerCaches();
    await assert.rejects(() => C.loadRunnerProfile(someRow.shard, someRow.position, reloaded), /verified/, 'A changed profile shard is refused');
    tamper = null;
    ok(!(head.provisional ?? []).length, 'The published lookup names no stand-in inputs');
    console.log(`  parity on the committed lookup ${LOOKUP_DIR}: ${queries.size} queries, ${compared} stage searches (${refused} refused, ${alone} one common word), ` +
      `flows ${JSON.stringify(flows)}, ${rowWords.rows} rows of several results named by their races (${rowWords.oneRace} of one race), ${profiles} profiles, ${screenedProfiles} screened profiles ${JSON.stringify(screens)}, ${gun} gun editions; ${requests} requests, ${(bytes / 1e6).toFixed(1)} MB`);
  } finally { putBack(); }
}

if (!isMainThread) serve(searches);
else (async () => {
  await units();
  await parity();
  if (waiting.length) { console.error(`Runner search checks NOT complete: waiting for ${waiting.join('; ')}.`); process.exitCode = 1; return; }
  console.log(`Runner search checks passed (schema 2): ${checks} named checks plus the fixture assertions.`);
})().catch(error => { console.error(error); process.exitCode = 1; });
