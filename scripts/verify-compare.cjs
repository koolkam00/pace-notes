// Checks Compare your finish (/tools/compare, public/data/compare, analysis/build_compare.py) four ways:
//   1. the pin: the files are the adopted release's, name the marathon cohort manifest by the SHA-256 of its exact
//      bytes (the same cohort the story data binds), were written by the checkout's builder, and match the digests
//      and sizes their index records, with no file the index does not list;
//   2. an independent recount from the full records: the story cohort is rebuilt from the checksum-verified marathon
//      cohort (scripts/lib/cohort.cjs) and every count, bin, published group and course-line row must equal it;
//   3. the page's helpers (lib/tools/compare.ts) on small hand-made groups, and against the records for every minute
//      the field takes;
//   4. the figures the page opens on, recounted from the records without the helpers, read back from the built page
//      when there is one (out/tools/compare.html), and the page's copy rules.
// Usage: node scripts/verify-compare.cjs [--skip-records]   (the recount reads the cohort's 75 MB and takes ~15 s)
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const Module = require('node:module');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
assert.ok(args.every((a) => a === '--skip-records'), 'Usage: node scripts/verify-compare.cjs [--skip-records]');
const skipRecords = args.includes('--skip-records');
process.chdir(root);

for (const extension of ['.ts', '.tsx']) require.extensions[extension] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
}).outputText, filename);
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  return resolveFilename.call(this, request.startsWith('@/') ? path.join(root, request.slice(2)) : request, ...rest);
};
const C = require(path.join(root, 'lib/tools/compare.ts'));
const { BANNED, ALLOWED, RELEASE_LABEL } = require('./lib/words.cjs');

const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');
const dir = path.join(root, 'public/data/compare');
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const int = (n) => n.toLocaleString('en-US');
const clock = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
let checks = 0;
const ok = () => { checks++; };

// ---------- 1. The pin and the files ----------
const pin = readJson('analysis/release.json');
const index = readJson('public/data/compare/index.json');
const cohortReader = require('./lib/cohort.cjs');
const cohort = cohortReader.verifiedManifest(pin);
const insights = readJson('public/data/insights/manifest.json');
assert.equal(index.family, 'compare'); ok();
assert.equal(index.release_tag, pin.tag, 'The compare files are the adopted release’s'); ok();
assert.equal(index.cohort_manifest_sha256, cohort.sha256, 'The compare files name this marathon cohort manifest'); ok();
assert.equal(index.cohort_manifest_as_of, cohort.manifest.as_of); ok();
assert.equal(index.input_as_of, cohort.manifest.input_as_of); ok();
assert.equal(index.cohort_manifest_sha256, insights.runner_manifest_sha256, 'The compare files and the story data bind one cohort'); ok();
assert.equal(index.analysis_n, insights.analysis_n, 'The compare files and the story data count the same finishes'); ok();
assert.deepEqual(index.duplicate_edition_screen, insights.duplicate_edition_screen, 'One duplicate-edition screen'); ok();
assert.equal(index.script_sha256, sha256(fs.readFileSync(path.join(root, 'analysis/build_compare.py'))), 'The files were written by the checkout’s builder (rebuild: python3 -I analysis/build_compare.py)'); ok();
assert.equal(index.race_registry_sha256, sha256(fs.readFileSync(path.join(root, 'analysis/race-registry.json'))), 'The race names are the checkout’s registry’s'); ok();
const onDisk = [];
const walk = (d, prefix = '') => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.isDirectory()) walk(path.join(d, e.name), `${prefix}${e.name}/`); else onDisk.push(prefix + e.name); } };
walk(dir);
assert.deepEqual(onDisk.sort(), [...Object.keys(index.files), 'index.json'].sort(), 'The folder holds the index and the files it lists, nothing else'); ok();
const files = {};
for (const [name, entry] of Object.entries(index.files)) {
  const data = fs.readFileSync(path.join(dir, name));
  assert.ok(data.length === entry.bytes && sha256(data) === entry.sha256, `${name}: size or digest differs from the index`);
  files[name] = JSON.parse(data.toString('utf8'));
  ok();
}
const all = files['all.json'];
const FIRST = index.first_minute, LAST = index.last_minute, MIN = index.min_group, BINS = LAST - FIRST + 1;
assert.deepEqual([FIRST, LAST, MIN, index.min_editions], [90, 479, 100, 3], 'The first bin is 1:30, the last 7:59; a group holds 100 finishes and a course-line race 3 editions'); ok();
assert.deepEqual([all.first_minute, all.last_minute, all.min_group, all.courses.min_editions], [FIRST, LAST, MIN, index.min_editions]); ok();
assert.equal(FIRST, C.COMPARE_FIRST_MINUTE, 'The page reads bins from the builder’s first minute'); ok();
assert.deepEqual([all.sexes, all.ages], [[...C.COMPARE_SEXES], [...C.COMPARE_AGES]], 'The page’s groups are the builder’s'); ok();
assert.deepEqual(index.ages.map((a) => a.key), [...C.COMPARE_AGES]); ok();
// The field's range (lib/tools/plan.ts) lies inside the bins, so every time it takes can be placed.
{
  const plan = require(path.join(root, 'lib/tools/plan.ts'));
  assert.ok(plan.PLAN_GOAL_MIN_S / 60 >= FIRST && plan.PLAN_GOAL_MAX_S / 60 <= LAST + 1, 'Every time the field takes lies inside the bins'); ok();
}
// Shape: every published group has 100 finishes, whole counts and bins that fit inside its total; a group is published
// exactly when its count reaches the floor; a race's file exists exactly when it has such a group.
const checkGroups = (label, counts, groups) => {
  C.COMPARE_SEXES.forEach((sex, si) => C.COMPARE_AGES.forEach((age, ai) => {
    const n = counts[si][ai], g = groups[`${sex}.${age}`];
    assert.ok(Number.isSafeInteger(n) && n >= 0, `${label} ${sex}.${age}: whole count`);
    assert.equal(Boolean(g), n >= MIN, `${label} ${sex}.${age}: published exactly when it holds ${MIN} finishes`);
    if (!g) return;
    assert.equal(g.n, n, `${label} ${sex}.${age}: the group's total is its count`);
    assert.ok(g.bins.length === BINS && g.bins.every((v) => Number.isSafeInteger(v) && v >= 0), `${label} ${sex}.${age}: whole bins`);
    assert.equal(g.bins.reduce((a, b) => a + b, 0) + g.after, g.n, `${label} ${sex}.${age}: bins and the finishes after them make the total`);
  }));
  assert.deepEqual(Object.keys(groups).sort(), C.COMPARE_SEXES.flatMap((sex, si) => C.COMPARE_AGES.filter((_, ai) => counts[si][ai] >= MIN).map((age) => `${sex}.${age}`)).sort(), `${label}: no other group`);
  for (let ai = 0; ai < C.COMPARE_AGES.length; ai++) assert.ok(counts[0][ai] >= counts[1][ai] + counts[2][ai], `${label}: everyone includes both recorded sexes`);
  for (let si = 0; si < 3; si++) assert.ok(counts[si][0] >= counts[si].slice(1).reduce((a, b) => a + b, 0), `${label}: all ages include every band`);
  ok();
};
checkGroups('all races', all.counts, all.groups);
assert.equal(all.counts[0][0], index.analysis_n, 'Every race, everyone, all ages is the story cohort'); ok();
assert.equal(all.races.length, index.races); ok();
assert.deepEqual(all.races.map((r) => r.id), [...all.races.map((r) => r.id)].sort(), 'Races in id order'); ok();
for (const race of all.races) {
  const name = `races/${race.id}.json`;
  const has = race.counts.some((row) => row.some((n) => n >= MIN));
  assert.equal(Boolean(index.files[name]), has, `${race.id}: a file exactly when a group holds ${MIN} finishes`);
  assert.equal(race.sha256, index.files[name]?.sha256, `${race.id}: the page fetches the file the index lists`);
  if (has) { assert.equal(files[name].id, race.id); checkGroups(race.id, race.counts, files[name].groups); }
}
assert.equal(all.races.reduce((sum, r) => sum + r.counts[0][0], 0), index.analysis_n, 'The races partition the finishes'); ok();
assert.equal(index.groups, Object.keys(all.groups).length + all.races.reduce((sum, r) => sum + Object.keys(files[`races/${r.id}.json`]?.groups ?? {}).length, 0), 'The index counts the published groups'); ok();
// The all-finishes bins are the finish-time story's bins, minute for minute.
{
  const story = readJson('public/data/insights/finish-times.json');
  for (const row of story.histogram) assert.equal(all.groups['all.all'].bins[row.minute - FIRST], row.all, `Minute ${row.minute}: the story's bin`);
  ok();
}

// ---------- 3a. The helpers on hand-made groups ----------
{
  const dist = { n: 10, after: 1, bins: Array.from({ length: BINS }, (_, i) => (i === 30 ? 2 : i === 31 ? 3 : i === 150 ? 4 : 0)) }; // 2 at 2:00, 3 at 2:01, 4 at 4:00, 1 after the bins
  assert.equal(C.fasterCount(dist, 120), 0); assert.equal(C.fasterCount(dist, 121), 2); assert.equal(C.fasterCount(dist, 240), 5); assert.equal(C.fasterCount(dist, 241), 9); assert.equal(C.fasterCount(dist, 480), 9); assert.equal(C.fasterCount(dist, 60), 0);
  const s = C.standing(dist, 240);
  assert.deepEqual([s.faster, s.slower, s.pct, s.rest], [5, 5, { value: 50, bound: null }, { value: 50, bound: null }]);
  assert.deepEqual(C.wholePct(1, 1000), { value: 1, bound: 'under' }, 'A share that rounds to 0 without being none');
  assert.deepEqual(C.wholePct(999, 1000), { value: 99, bound: 'over' }, 'A share that rounds to 100 without being all');
  assert.deepEqual([C.wholePct(0, 7), C.wholePct(7, 7)], [{ value: 0, bound: null }, { value: 100, bound: null }]);
  assert.deepEqual([C.wholePct(5, 1000).value, C.wholePct(4, 1000), C.wholePct(125, 1000).value, C.wholePct(124, 1000).value], [1, { value: 1, bound: 'under' }, 13, 12], 'Half up, in integers');
  for (const [count, n] of [[1, 1000], [999, 1000], [412, 1000], [0, 5], [5, 5]]) { const p = C.wholePct(count, n), r = C.restOf(p); assert.equal(p.value + r.value, 100, 'The two shares on screen add up'); }
  assert.equal(C.pctWords({ value: 99, bound: 'over' }), 'over 99%'); assert.equal(C.pctWords({ value: 59, bound: null }), '59%');
  assert.deepEqual([C.minuteAtPct(dist, 25), C.minuteAtPct(dist, 50), C.minuteAtPct(dist, 75), C.minuteAtPct(dist, 100)], [121, 121, 240, null], 'Nearest-rank minutes (ranks 3, 5, 8, 10)');
  assert.deepEqual(C.middleHalf(dist), { q25: 121, q50: 121, q75: 240 });
  assert.equal(C.middleHalf({ n: 4, after: 2, bins: dist.bins.map((_, i) => (i === 30 ? 2 : 0)) }), null, 'A quartile past the bins draws no bracket');
  // 2026-12-19 (review round 1): a group with more than 3 in 100 of its finishes from 7:00 on is drawn to 8:00, so the
  // picture's range is now an argument. The same hand-made group, on each range: 4 finishes from 7:00 on, 1 from 8:00 on.
  const tail = { n: 6, after: 1, bins: dist.bins.map((_, i) => (i === 29 ? 2 : i === 330 ? 3 : 0)) };
  assert.deepEqual(C.undrawn(tail, C.DRAWN), { before: 2, after: 4 }, 'Before 2:00, and from 7:00 on');
  assert.deepEqual([C.drawnOf(tail), C.undrawn(tail)], [[120, 480], { before: 2, after: 1 }], 'A long tail is drawn to 8:00 and only what is past it is left out');
  // The rule, at its edge: exactly 3 in 100 from 7:00 on keeps 7:00; one finish more widens.
  const edge = (late) => ({ n: 1000, after: 0, bins: dist.bins.map((_, i) => (i === 150 ? 1000 - late : i === 350 ? late : 0)) });
  assert.deepEqual([C.drawnOf(edge(30)), C.drawnOf(edge(31)), C.drawnOf(edge(0))], [[120, 420], [120, 480], [120, 420]], 'Wider only above 3 in 100');
  assert.equal(C.columns(edge(31)).values.length, 360, 'The wide picture has a column for every minute to 8:00');
  assert.equal(C.middleHalf({ n: 4, after: 0, bins: dist.bins.map((_, i) => (i === 30 ? 1 : i === 340 ? 3 : 0)) }, C.DRAWN), null, 'A quartile past 7:00 draws no bracket on the 7:00 picture');
  assert.deepEqual(C.middleHalf({ n: 4, after: 0, bins: dist.bins.map((_, i) => (i === 30 ? 1 : i === 340 ? 3 : 0)) }), { q25: 120, q50: 430, q75: 430 }, 'and is drawn on the 8:00 one');
  // 2026-12-22 (review round 2): a bounded share is "over 99%" or "under 1%" after "faster than" too; "faster than more than
  // 99%" was not English, so pctThan and boundThan are gone and pctWords is the one form.
  assert.deepEqual([C.pctWords({ value: 1, bound: 'under' }), C.pctThan, C.boundThan], ['under 1%', undefined, undefined], 'One form of a share');
  assert.deepEqual([C.stepWords(1), C.stepWords(5), C.stepWords(10)], ['minute', '5-minute span', '10-minute span']);
  assert.ok(C.samePct({ value: 1, bound: 'under' }, { value: 1, bound: 'under' }) && !C.samePct({ value: 1, bound: 'under' }, { value: 1, bound: null }));
  // 2026-12-22 (review round 2): the top line now reaches at least 65% of the peak (a peak of 21 had lines at 5 and 10 and
  // no scale above), so 2,103 and 60 take a larger step, and a third line is drawn where two cannot reach.
  assert.deepEqual([C.gridlines(44609), C.gridlines(2103), C.gridlines(131), C.gridlines(60), C.gridlines(21), C.gridlines(18), C.gridlines(9), C.gridlines(1), C.gridlines(0)], [[20000, 40000], [1000, 2000], [50, 100], [25, 50], [10, 20], [5, 10, 15], [2, 4, 6], [1], []]);
  for (let peak = 5; peak <= 50000; peak++) {
    const lines = C.gridlines(peak), top = lines[lines.length - 1];
    if (top > peak || top < 0.65 * peak || lines.length < 2 || lines.length > 3 || lines.some((v, i) => !Number.isInteger(v) || v !== lines[0] * (i + 1))) assert.fail(`Gridlines under a peak of ${peak}: ${lines}`);
  }
  assert.deepEqual([C.crowdedEnd([9, 9, 9, 9, 9, 9, 9, 3], [2, 4]), C.crowdedEnd([9, 9, 9, 9, 9, 9, 9, 2], [2, 4])], [true, false], 'Columns under the right-hand labels');
  const big = { n: 300 * 70, after: 0, bins: Array.from({ length: BINS }, (_, i) => (i >= 30 && i < 330 ? 70 : 0)) };
  assert.deepEqual([C.columns(big).step, C.columns(big).values.length, C.columns(big).peak], [1, 300, 70]);
  const mid = { ...big, bins: big.bins.map((v) => (v ? 15 : 0)) }, low = { ...big, bins: big.bins.map((v) => (v ? 2 : 0)) };
  assert.deepEqual([C.columns(mid).step, C.columns(mid).peak, C.columns(low).step, C.columns(low).peak], [5, 75, 10, 20], 'Wider columns for a smaller group');
  // 2026-12-22 (review round 2): a chosen race stands on its own line over who is counted; over every race the line is in unbroken parts.
  assert.equal(C.groupParts('all', 'all').join(' '), 'All races · everyone · all ages'); assert.equal(C.groupParts('women', '30-39').join(' '), 'All races · women · ages 30 to 39');
  assert.deepEqual([C.whoLine('women', '40-49'), C.whoLine('all', 'all'), C.whoLine('men', '70-89')], ['Women, ages 40 to 49', 'Everyone, all ages', 'Men, ages 70 and over']);
  assert.equal(C.groupFinishes(null, 'all', 'all'), 'marathon finishes');
  // 2026-12-22 (review round 3): the note under the picture gives both ends as one count.
  assert.deepEqual([C.undrawnWords({ before: 2, after: 28911 }, C.DRAWN), C.undrawnWords({ before: 0, after: 1200 }, C.DRAWN_WIDE), C.undrawnWords({ before: 0, after: 1 }, C.DRAWN), C.undrawnWords({ before: 3, after: 0 }, C.DRAWN), C.undrawnWords({ before: 0, after: 0 }, C.DRAWN)],
    ['Also counted: 28,913 finishes outside 2:00 to 7:00.', 'Also counted: 1,200 finishes from 8:00 on.', 'Also counted: 1 finish from 7:00 on.', 'Also counted: 3 finishes before 2:00.', null]);
  assert.deepEqual([C.axisTitle(1), C.axisTitle(10)], ['Finishes in each minute', 'Finishes in each 10-minute span']);
  // 2026-12-22 (review round 3): the same time in the wider group, under a comparison narrower than every finish: absent
  // for every finish, for a group the data does not publish and at an end of the scale.
  const wide = { groups: { 'all.all': dist, 'women.30-39': dist } };
  assert.equal(C.widerLine(wide, true, 'women', '30-39', 240), 'Across all races, the same 4:00 is ahead of 50% of finishes by women aged 30 to 39.');
  assert.equal(C.widerLine(wide, true, 'all', 'all', 240), 'Across all races, the same 4:00 is ahead of 50% of finishes.');
  assert.equal(C.widerLine(wide, false, 'women', 'all', 240), 'Among everyone, the same 4:00 is ahead of 50% of finishes.');
  assert.deepEqual([C.widerLine(wide, false, 'all', 'all', 240), C.widerLine(wide, true, 'men', 'all', 240), C.widerLine(wide, true, 'all', 'all', 100)], [null, null, null]);
  assert.equal(C.groupFinishes('Boston Marathon', 'women', '70-89'), 'Boston Marathon finishes by women aged 70 and over');
  assert.equal(C.groupFinishes(null, 'all', '18-29'), 'marathon finishes by runners aged 18 to 29');
  // 2026-12-23 (review round 4): with no finish faster the answer is a sentence, never "faster than 100%": "this fast" only
  // when the group has no finish in that minute either. At an end of the scale the group's own finishes past the time are counted.
  assert.deepEqual([C.noneFaster(dist, 99, null, 'all', 'all'), C.noneFaster(dist, 120, null, 'all', 'all'), C.noneFaster(dist, 121, null, 'all', 'all')], ['No recorded marathon is this fast.', 'No recorded marathon is faster than 2:00.', null]);
  assert.deepEqual([C.noneFaster(dist, 99, 'Boston Marathon', 'all', 'all'), C.noneFaster(dist, 99, null, 'women', '40-49')], ['No recorded Boston Marathon finish is this fast.', 'No recorded finish by women aged 40 to 49 is this fast.']);
  assert.deepEqual([C.endLine(dist, 99, null, 'all', 'all'), C.endLine(dist, 121, null, 'all', 'all'), C.endLine(dist, 300, 'Boston Marathon', 'women', 'all')],
    [null, '2 recorded finishes were faster than 2:01.', '1 recorded Boston Marathon finish by women took 5:00 or longer.']);
  assert.equal(C.endLine({ n: 1200, after: 0, bins: dist.bins.map((_, i) => (i === 30 ? 1200 : 0)) }, 480, null, 'all', 'all'), 'No recorded finish took 8:00 or longer.');
  // The course line's guard: two different races whose displayed shares differ, neither at an end of the scale.
  const two = { first_minute: 90, races: [{ id: 'a', city: 'A', counts: [[1000]] }, { id: 'b', city: 'B', counts: [[1000]] }], courses: { races: ['a', 'b'], rows: [[0, 800, 1, 300], [0, 1000, 1, 300], [0, 800, 1, 796], [0, 800, 0, 800], [0, 999, 1, 300]] } };
  assert.deepEqual(C.courseLine(two, 90), { hi: { city: 'A', pct: { value: 80, bound: null } }, lo: { city: 'B', pct: { value: 30, bound: null } } });
  for (const m of [91, 92, 93, 94, 95]) assert.equal(C.courseLine(two, m), null, 'No course line at an end of the scale, on equal displayed shares, for one race or past the rows');
  ok();
}

// ---------- 2. The recount from the records ----------
let lines = [`compare: pin, cohort digest, ${Object.keys(index.files).length} files and the helpers checked`];
if (!skipRecords) {
  const duplicate = new Set(index.duplicate_edition_screen.map((d) => `${d.city}\u0000${d.year}`));
  // Recorded sex M or F (anything else joins no narrower group); a whole recorded age from 18 to 89 in its decade.
  const sexOf = (sex) => (sex === 'F' ? 1 : sex === 'M' ? 2 : 0);
  const ageOf = (age) => (typeof age === 'number' && Number.isInteger(age) && age >= 18 && age <= 89 ? (age < 30 ? 1 : Math.min(6, Math.floor(age / 10) - 1)) : 0);
  const byRace = new Map(); // id -> { editions, city, cells: Map("s.a" -> number[]) of finish seconds }
  let total = 0;
  const cellsOf = () => Array.from({ length: 21 }, () => []);
  const allCells = cellsOf();
  cohortReader.forEachEdition((edition, entry) => {
    if (entry.use !== 'counted' || duplicate.has(`${entry.city}\u0000${entry.year}`)) return;
    if (!byRace.has(entry.race_id)) byRace.set(entry.race_id, { editions: 0, cities: new Set(), cells: cellsOf() });
    const race = byRace.get(entry.race_id);
    if (edition.ids.length) race.editions++;
    race.cities.add(entry.city);
    edition.times.forEach((t, k) => {
      const s = sexOf(edition.sex[k]), a = ageOf(edition.age[k]), finish = t[8];
      for (const si of s ? [0, s] : [0]) for (const ai of a ? [0, a] : [0]) { race.cells[si * 7 + ai].push(finish); allCells[si * 7 + ai].push(finish); }
      total++;
    });
  });
  assert.equal(total, index.analysis_n, 'Story cohort rebuilt from the marathon cohort'); ok();
  const expectDist = (values) => {
    const bins = new Array(BINS).fill(0);
    let after = 0;
    for (const t of values) { const m = Math.floor(t / 60); assert.ok(m >= FIRST, 'No finish before the first bin'); if (m > LAST) after++; else bins[m - FIRST]++; }
    return { n: values.length, after, bins };
  };
  const compareGroups = (label, cells, counts, groups) => {
    C.COMPARE_SEXES.forEach((sex, si) => C.COMPARE_AGES.forEach((age, ai) => {
      const values = cells[si * 7 + ai];
      assert.equal(counts[si][ai], values.length, `${label} ${sex}.${age}: count`);
      if (values.length >= MIN) assert.deepEqual(groups[`${sex}.${age}`], expectDist(values), `${label} ${sex}.${age}: bins`);
    }));
    ok();
  };
  compareGroups('all races', allCells, all.counts, all.groups);
  assert.deepEqual([...byRace.keys()].sort(), all.races.map((r) => r.id), 'The races with a counted finish'); ok();
  const registry = new Map(readJson('analysis/race-registry.json').races.map((r) => [r.race_id, r]));
  for (const race of all.races) {
    const got = byRace.get(race.id);
    assert.equal(race.editions, got.editions, `${race.id}: counted editions`);
    assert.deepEqual([...got.cities], [race.city], `${race.id}: one city label`);
    assert.deepEqual([race.race, race.city], [registry.get(race.id).name, registry.get(race.id).label], `${race.id}: the registry's name and label`);
    compareGroups(race.id, got.cells, race.counts, files[`races/${race.id}.json`]?.groups ?? {});
  }
  // The course line: races of three counted editions and 100 finishes; per minute the largest and the smallest share
  // of finishes at that minute or slower, compared as exact fractions, ties to the first race in id order.
  const eligible = all.races.filter((r) => r.editions >= index.min_editions && r.counts[0][0] >= MIN);
  assert.deepEqual(all.courses.races, eligible.map((r) => r.id), 'The course line’s races'); ok();
  const sorted = eligible.map((r) => Float64Array.from(byRace.get(r.id).cells[0]).sort());
  const slowerFrom = (values, minute) => { let lo = 0, hi = values.length; const cut = minute * 60; while (lo < hi) { const mid = (lo + hi) >> 1; if (values[mid] >= cut) hi = mid; else lo = mid + 1; } return values.length - lo; };
  assert.equal(all.courses.rows.length, LAST + 2 - FIRST);
  all.courses.rows.forEach((row, i) => {
    const minute = FIRST + i, slower = sorted.map((v) => slowerFrom(v, minute));
    let hi = 0, lo = 0;
    for (let k = 1; k < sorted.length; k++) {
      if (BigInt(slower[k]) * BigInt(sorted[hi].length) > BigInt(slower[hi]) * BigInt(sorted[k].length)) hi = k;
      if (BigInt(slower[k]) * BigInt(sorted[lo].length) < BigInt(slower[lo]) * BigInt(sorted[k].length)) lo = k;
    }
    assert.deepEqual(row, [hi, slower[hi], lo, slower[lo]], `Course line at ${clock(minute)}`);
  });
  ok();

  const widened = [];
  // ---------- 3b. The helpers against the records: every minute the field takes, every published all-races group ----------
  C.COMPARE_SEXES.forEach((sex, si) => C.COMPARE_AGES.forEach((age, ai) => {
    const values = Float64Array.from(allCells[si * 7 + ai]).sort(), dist = all.groups[`${sex}.${age}`];
    for (let minute = FIRST; minute <= LAST + 1; minute++) {
      const slower = slowerFrom(values, minute), s = C.standing(dist, minute);
      assert.deepEqual([s.faster, s.slower, s.n], [values.length - slower, slower, values.length], `${sex}.${age} at ${clock(minute)}`);
    }
    // The quartile minutes are the whole minutes of the ranked finishes.
    const at = (pct) => Math.floor(values[Math.max(1, Math.ceil((pct * values.length) / 100)) - 1] / 60);
    assert.deepEqual(C.middleHalf(dist), { q25: at(25), q50: at(50), q75: at(75) }, `${sex}.${age}: the middle half`);
    // The picture's range, recounted: to 8:00 exactly when more than 3 in 100 of the group's finishes are at 7:00 or
    // slower, and the caption counts only what the picture leaves out (review round 1, 2026-12-19).
    const from7 = slowerFrom(values, 420), from8 = slowerFrom(values, 480), wider = 100 * from7 > 3 * values.length;
    assert.deepEqual(C.drawnOf(dist), wider ? [120, 480] : [120, 420], `${sex}.${age}: the picture's range`);
    assert.deepEqual(C.undrawn(dist), { before: values.length - slowerFrom(values, 120), after: wider ? from8 : from7 }, `${sex}.${age}: the finishes outside the picture`);
    if (wider) widened.push(`${sex}.${age}`);
  }));
  ok();

  // ---------- 4. The figures the page opens on, recounted without the helpers ----------
  const everyone = Float64Array.from(allCells[0]).sort(), N = everyone.length;
  const example = require(path.join(root, 'lib/analysis-profile.ts')).EXAMPLE_PROFILE.goal;
  const pct = (count, n) => Math.floor((200 * count + n) / (2 * n));
  const share = (minute) => pct(slowerFrom(everyone, minute), N);
  const quart = (p) => clock(Math.floor(everyone[Math.ceil((p * N) / 100) - 1] / 60));
  const before = N - slowerFrom(everyone, 120), from7 = slowerFrom(everyone, 420);
  const row = all.courses.rows[example - FIRST], hiRace = eligible[row[0]], loRace = eligible[row[2]];
  const expected = {
    kicker: `A ${clock(example)} marathon is faster than`,
    figure: `${share(example)}`,
    of: `of ${int(N)} recorded marathon finishes.`,
    faster: `${100 - share(example)}% faster`, slower: `${share(example)}% slower`,
    // 2026-12-23 (review round 4): it read "Middle half", which on a site with half marathons names a race.
    middle: `Middle 50% of finishes, ${quart(25)} to ${quart(75)}`,
    // 2026-12-22 (review round 3): one count for both ends, short enough for one line on a phone; it read "The 2 finishes
    // before 2:00 and the 28,911 from 7:00 on are counted, not drawn.".
    cap: `Also counted: ${int(before + from7)} finishes ${before ? 'outside 2:00 to 7:00' : 'from 7:00 on'}.`,
    quicker: `5 minutes quicker, ${clock(example - 5)}`, quickerPct: `faster than ${share(example - 5)}%`,
    slowerBy: `5 minutes slower, ${clock(example + 5)}`, slowerPct: `faster than ${share(example + 5)}%`,
    courses: `The same ${clock(example)} is ahead of ${pct(row[1], hiRace.counts[0][0])}% of finishes in ${hiRace.city} and ${pct(row[3], loRace.counts[0][0])}% in ${loRace.city}.`,
    door: `Plan a race at ${clock(example)}`, hint: 'Drag to change the time', among: 'All races · everyone · all ages',
  };
  // The wider group's line, recounted for every all-races group at every whole five minutes the field takes (review round 3).
  let wider = 0;
  C.COMPARE_SEXES.forEach((sex, si) => C.COMPARE_AGES.forEach((age, ai) => {
    const values = Float64Array.from(allCells[si * 7 + ai]).sort(), n = values.length;
    for (let minute = FIRST; minute <= LAST + 1; minute += 5) {
      const slower = slowerFrom(values, minute), p = pct(slower, n), said = C.widerLine(all, true, sex, age, minute);
      if (p <= 0 || p >= 100) assert.equal(said, null, `${sex}.${age} at ${clock(minute)}: no wider line at an end of the scale`);
      else { assert.ok(said.startsWith(`Across all races, the same ${clock(minute)} is ahead of ${p}% of finishes`), `${sex}.${age} at ${clock(minute)}: ${said}`); wider++; }
      const everyoneLine = C.widerLine(all, false, sex, age, minute), q = share(minute);
      if (sex === 'all' && age === 'all') assert.equal(everyoneLine, null);
      else assert.equal(everyoneLine, q <= 0 || q >= 100 ? null : `Among everyone, the same ${clock(minute)} is ahead of ${q}% of finishes.`);
    }
  }));
  assert.ok(wider > 0); ok();
  // 2026-12-23 (review round 4): the sentence at an end of the scale and the one in the figure's place, recounted from the
  // records for every all-races group at every minute the field takes: exactly one of the two, by whether a finish is faster.
  let noneAt = 0;
  C.COMPARE_SEXES.forEach((sex, si) => C.COMPARE_AGES.forEach((age, ai) => {
    const values = Float64Array.from(allCells[si * 7 + ai]).sort(), g = all.groups[`${sex}.${age}`];
    const by = C.groupFinishes(null, sex, age).replace('marathon finishes', '');
    for (let minute = FIRST; minute <= LAST + 1; minute++) {
      const slower = slowerFrom(values, minute), faster = values.length - slower, where = `${sex}.${age} at ${clock(minute)}`;
      const none = C.noneFaster(g, minute, null, sex, age), end = C.endLine(g, minute, null, sex, age);
      if (!faster) {
        noneAt++;
        assert.equal(none, `No recorded ${sex === 'all' && age === 'all' ? 'marathon' : `finish${by}`} is ${values[0] < (minute + 1) * 60 ? `faster than ${clock(minute)}` : 'this fast'}.`, where); assert.equal(end, null, where);
        continue;
      }
      assert.equal(none, null, where);
      const slow = slower <= faster, count = slow ? slower : faster, noun = count < 2 ? 'finish' : 'finishes';
      assert.equal(end, `${count ? int(count) : 'No'} recorded ${noun}${by} ${slow ? `took ${clock(minute)} or longer` : `${count === 1 ? 'was' : 'were'} faster than ${clock(minute)}`}.`, where);
    }
  }));
  assert.ok(noneAt > 0); ok();
  // The helpers give the same words.
  const dist = all.groups['all.all'], s = C.standing(dist, example), mid = C.middleHalf(dist), line = C.courseLine(all, example);
  assert.equal(`${s.pct.value}`, expected.figure); assert.equal(s.pct.bound, null);
  assert.equal(`${C.pctWords(s.rest)} faster`, expected.faster); assert.equal(`${C.pctWords(s.pct)} slower`, expected.slower);
  assert.equal(`Middle ${C.MIDDLE_SHARE}% of finishes, ${C.clock(mid.q25)} to ${C.clock(mid.q75)}`, expected.middle);
  assert.deepEqual(C.undrawn(dist), { before, after: from7 });
  assert.equal(`The same ${C.clock(example)} is ahead of ${C.pctWords(line.hi.pct)} of finishes in ${line.hi.city} and ${C.pctWords(line.lo.pct)} in ${line.lo.city}.`, expected.courses);
  // The /tools row and the home page quote the same share for the same time (lib/index/rows.ts shareAfterGoal).
  assert.equal(Math.round(require(path.join(root, 'lib/index/rows.ts')).shareAfterGoal() * 100), share(example), 'The /tools row quotes the page’s share'); ok();
  const built = path.join(root, 'out/tools/compare.html');
  if (fs.existsSync(built)) {
    const html = fs.readFileSync(built, 'utf8');
    const text = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<!-- -->/g, '').replace(/<[^>]+>/g, '\n').replace(/&nbsp;|\u00a0/g, ' ').replace(/&#x27;|&#39;/g, '’').replace(/&amp;/g, '&').replace(/\s*\n\s*/g, '\n');
    const flat = text.replace(/\n/g, ' ');
    for (const [name, words] of Object.entries(expected)) {
      if (name === 'figure') assert.match(text, new RegExp(`\\n${words}\\n%\\n`), `The built page's figure is ${words}%`);
      else assert.ok(flat.includes(words), `The built page says "${words}" (${name})`);
    }
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, 'One H1'); assert.match(html, /<h1[^>]*>Compare your finish<\/h1>/);
    assert.ok(flat.includes('Pace Notes data') && flat.includes('Not a prediction'), 'The badge and the disclaimer');
    // The way to the methods is the badge's and the footer's link: since December 22, 2026 no page's closing strip has a
    // "How we know" of its own (it linked #tools-compare here), so every page ends the same way (verify-chapters rule 11).
    assert.match(html, /href="\/methodology#evidence"/); assert.match(html.slice(html.lastIndexOf('<footer')), /href="\/methodology"[^>]*>How we know</);
    // The page's own region (the workspace, between the header and the closing stack) against the site's word rules.
    const region = html.slice(html.indexOf('class="cmp-root'), html.indexOf('chapter-end')).replace(/<script[\s\S]*?<\/script>/g, '').replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    assert.ok(region.includes(expected.kicker) && region.includes('Copy link'), 'The page region was found in the export');
    const judged = ALLOWED.concat(['Not a prediction']).reduce((t, allowed) => t.split(allowed).join(' '), region);
    for (const [pattern, what] of BANNED) assert.ok(!pattern.test(judged), `The built page uses ${what}: ${(judged.match(pattern) || [''])[0]}`);
    assert.ok(!RELEASE_LABEL.test(flat), 'The built page prints a release label');
    // A chosen race's door opens the planner on that course (review round 3): the races it leaves out are exactly those the
    // built planner has no course for.
    const planHtml = fs.readFileSync(path.join(root, 'out/tools/plan.html'), 'utf8');
    const offered = new Set([...planHtml.matchAll(/<option value="([a-z-]+)"/g)].map((m) => m[1]));
    const unplanned = html.match(/\\"unplanned\\":\[([^\]]*)\]/);
    assert.ok(unplanned && offered.size > 20, 'The races without a planner course, and the planner’s courses, were found in the export');
    assert.deepEqual((unplanned[1].match(/[a-z-]+/g) || []).sort(), all.races.map((r) => r.id).filter((id) => !offered.has(id)).sort(), 'The races whose door names no course are those the planner does not offer');
    lines.push('the built page read back');
    ok();
  } else lines.push('no export to read (run after a build to check the page)');
  lines.push(`${widened.length} all-races groups drawn to 8:00 (${widened.join(', ')})`);
  lines.push(`${int(N)} finishes recounted from the cohort into ${index.groups} groups of ${all.races.length} races; ${clock(example)} is faster than ${share(example)}%`);
}

// ---------- Copy rules in the page's own source ----------
for (const file of ['app/tools/compare/page.tsx', 'components/tools/CompareFinish.tsx', 'lib/tools/compare.ts', 'lib/tools/compare-image.ts', 'lib/tools/compare-server.ts', 'app/styles/pages/tools/compare.css']) {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  const lower = source.toLowerCase();
  for (const word of ['arithmetic', 'the wall', 'your chance', 'you would beat', 'you will', 'likely to', 'your odds', 'fastest', 'because']) assert.ok(!lower.includes(word), `${file}: contains "${word}"`);
  assert.ok(!RELEASE_LABEL.test(source), `${file}: names a release`);
  // No figure is typed: a percentage or a count with a thousands separator in the source would be one.
  if (!file.endsWith('.css')) assert.ok(!/\b\d{1,3}(?:,\d{3})+\b|\b\d+(?:\.\d+)?%(?!;)/.test(source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').replace(/`\$\{[^`]*`|'[^']*%'/g, (m) => (/\d%/.test(m.replace(/\$\{[^}]*\}/g, '')) ? m : ''))), `${file}: a typed figure`);
  ok();
}
{
  const component = fs.readFileSync(path.join(root, 'components/tools/CompareFinish.tsx'), 'utf8');
  assert.match(component, /<EvidenceTag kind="data" \/>/, 'The Pace Notes data badge'); assert.ok(component.includes('Not a prediction'));
  assert.match(component, /aria-live="polite" aria-atomic="true"/, 'The answer is announced whole');
  // The floor's number is method text and lives on /methodology (rule 15; verify-tools); the sheet only says why a choice is off.
  assert.match(component, /const UNDER = 'Too few finishes';/); assert.equal(MIN, 100, 'The floor the data applies');
  // 2026-12-23 (review round 4): the neighbours are left out wherever each repeats the figure's share, bounded or not, and
  // where the sentence stands in the figure's place; that sentence is the image's too, and its door is the half marathon's.
  assert.match(component, /const pair = Boolean\(s && !none && \(quicker \|\| slower\) && !\[quicker, slower\]\.every\(\(n\) => !n \|\| samePct\(n\.pct, s\.pct\)\)\);/, 'The pair is left out when it repeats the figure');
  assert.match(component, /return at\.faster && at\.slower \? \{ minute: m, pct: at\.pct \} : null;/, 'No neighbour at a time with every finish on one side');
  // 2026-12-23 (review round 5): the image is the shared portrait card, whose sentence follows the figure and so states the
  // compared time itself (the kicker over the figure said it before); its foot is the tool's address, without the typed time.
  assert.match(component, /title: TITLE, time: clock\(minute\), none,/); assert.match(component, /sentence: `\$\{of\.slice\(0, -1\)\} were slower than \$\{clock\(minute\)\}\.`/);
  assert.match(fs.readFileSync(path.join(root, 'lib/tools/compare-image.ts'), 'utf8'), /const ADDRESS = 'splithappens\.run\/tools\/compare';/);
  assert.match(component, /\{none \? <Link className="cmp-door" href="\/half">/);
  // 2026-12-23 (review round 5): a share changes sides only where its words do not fit, on the page and in the image; the
  // message names the time still shown and the answer goes quiet; seconds are explained in the hint, over the picture no more;
  // no group's words break inside an age band, and no line starts with a separator.
  assert.match(component, /px < room\.quick \+ LABEL_OFF \? 'left' : room\.plot - px < room\.slow \+ LABEL_OFF \? 'right' : null/, 'A share stays on its own side while it fits');
  assert.match(fs.readFileSync(path.join(root, 'lib/tools/compare-image.ts'), 'utf8'), /nx - left < width\(parts\[0\]\) \+ off\) .*\n.*right - nx < width\(parts\[1\]\) \+ off\)/, 'The image has the same rule');
  assert.match(component, /Still showing \$\{clock\(minute\)\}\./); assert.match(component, /stale \? ' is-held' : ''/);
  assert.match(component, /`Compared at \$\{clock\(minute\)\}, the whole minute`/); assert.ok(!component.includes('cmp-whole'));
  for (const age of C.COMPARE_AGES.slice(1)) assert.match(C.groupFinishes(null, 'women', age), /aged \d+ (to \d+|and over)$/, `${age}: words the page keeps on one line`);
  for (const sex of C.COMPARE_SEXES) for (const age of C.COMPARE_AGES) assert.ok(C.groupParts(sex, age).every((part) => !part.startsWith('·')), `${sex}.${age}: no line starts with a dot`);
  assert.ok(!/trackAnalytics|posthog/i.test(component), 'The page sends no event of its own');
  // Review round 1 (2026-12-19): a race with no age band says so in the age choice's place; the picture is a slider
  // whose value text is the answer; the image is made in the browser by a module the page loads on the first press and
  // carries the disclaimer; no figure in it is typed (the file is in the source list above).
  assert.match(component, /const NO_AGES = 'No age groups for this race';/); assert.match(component, /\{hasAges \? \(/);
  assert.match(component, /role="slider" tabIndex=\{0\}[^>]*aria-valuetext=\{said\}/, 'The picture is a slider that says the answer');
  assert.match(component, /await import\('@\/lib\/tools\/compare-image'\)/, 'The image module is loaded on the press'); assert.match(component, /note: NOT_A_PREDICTION/);
  const image = fs.readFileSync(path.join(root, 'lib/tools/compare-image.ts'), 'utf8');
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|trackAnalytics|posthog/i.test(image), 'The image is drawn in the browser and sent nowhere');
  assert.match(fs.readFileSync(path.join(root, 'components/methods/MethodsTools.tsx'), 'utf8'), /<Detail id="tools-compare" title="Compare your finish">/, '/methodology#tools-compare exists');
  ok();
}
console.log(`verify-compare: ${lines.join('; ')} (${checks} checks).`);
