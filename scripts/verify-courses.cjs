// Checks the course pages (/courses/<slug>, lib/course-page.ts and components/course/) and the /courses index.
//   Data checks (the last step of `npm run verify:data`):
//     1. the page helpers on small hand-made fixtures (formats, temperatures that round to zero, the 5 °C gate, titles,
//        the editions that make up a total, the shared height scale, the nearest pacing fingerprints);
//     2. the page code refuses runner context the story data was not built from (a scratch copy of public/data whose
//        context manifest differs only in its timestamp), and an independent recount from the published files, written
//        without the page code: every edition's finishes against the marathon cohort's manifest and, where the runner
//        context lists one, its checksum-verified shard, the course totals and the editions that make them up, medians
//        and sustained-slowdown range against the editions, the weather in courses.json against the shards and the
//        weather-match file, the route's 5 km sections against the course chooser's totals, the course-profile pack
//        against the story cohort, which courses the two linked analyses have a result for, and (since November 14,
//        2026) which courses have a page: three or more counted editions, or one of the 27 kept courses, a kept course
//        without a counted edition having a page that only lists its editions with their tiers.
//   Built-page checks (`--html`, appended to `npm run verify:seo`, after the build), on every course page:
//     3. every printed figure (<data data-k>) against its file, both its value and the text shown (the default miles
//        view), every edition and goal row present (in "All numbers"), no other number in a table cell; one H1, no empty
//        heading, the sections the data supports and no others (no "About this data"); each section's finding (its H2)
//        and the hero's sentence and glance rows exactly the course nuggets' (lib/nuggets/courses.ts), so a sentence
//        can only say what its recount allows; "sustained slowdown" linked to its definition on /methodology at its
//        first use, never defined or cited on the page; no method, source or coverage copy in the page's own text
//        (October 16, 2026: that copy lives on /methodology only); banned and rank words; copy editions never listed or
//        printed with numbers, and no all-finisher figure that counts them; one climb total under the elevation; the
//        5 °C gate, in the text and in the chart's accessible name; the course total named only with the editions that
//        make it up, in the text and the description; table regions with names; links only to exported pages, with
//        course presets only where the target tool publishes the course and analyses only where they have a result; the
//        planner on every page, its five goal rows linked to it, and the qualifying page on the six qualifying courses;
//        no structured data beyond the breadcrumbs; and on /courses the ItemList and each row's sustained-slowdown
//        share, the course page's.
// Usage: node scripts/verify-courses.cjs [--html] [--out <folder>]
//
// Key grammar for <data data-k="key">: a field name, then `@<year>`, `@<goal minutes>` or `@<index>` where the field is
// per edition, per goal or per section. See KINDS and resolve() below; a key the verifier does not know fails the check.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const Module = require('node:module');
const os = require('node:os');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const html = args.includes('--html');
const outArg = args.indexOf('--out');
const OUT = path.resolve(root, outArg >= 0 ? args[outArg + 1] : 'out');
// `npm run verify:seo -- <flags>` hands verify-seo's own flags (--all, --today <date>) to this script too; they change nothing here.
assert.ok(args.every((a, i) => ['--html', '--out', '--all', '--today'].includes(a) || ['--out', '--today'].includes(args[i - 1])), 'Usage: node scripts/verify-courses.cjs [--html] [--out <folder>]');
process.chdir(root); // the page code reads public/data relative to the working directory, as during `next build`

for (const extension of ['.ts', '.tsx']) require.extensions[extension] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, resolveJsonModule: true, jsx: ts.JsxEmit.ReactJSX },
}).outputText, filename);
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  return resolveFilename.call(this, request.startsWith('@/') ? path.join(root, request.slice(2)) : request, ...rest);
};

const failures = [];
const fail = (where, message) => failures.push(`${where}: ${message}`);
const check = (ok, where, message) => { if (!ok) fail(where, message); };
const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const close = (a, b, tolerance) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tolerance;

// ---------- Independent formats (the default miles view), written without the page code ----------
const KM_PER_MILE = 1.609344;
const SECTION_BOUNDS = [[0, 5], [5, 10], [10, 15], [15, 20], [20, 25], [25, 30], [30, 35], [35, 40], [40, 42.195]];
const SECTION_NAMES = ['0–5', '5–10', '10–15', '15–20', '20–25', '25–30', '30–35', '35–40', '40–42.2'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const minus = (text) => text.replace(/^-/, '−');
const F = {
  count: (n) => Math.round(n).toLocaleString('en-US'),
  pct: (v) => `${(v * 100).toFixed(1)}%`,
  pct0: (v) => `${Math.round(v * 100)}%`,
  spct1: (v) => { const r = Number(v.toFixed(1)); return `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r).toFixed(1)}%`; },
  hm: (s) => { const m = Math.round(s / 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; },
  clock: (s) => { const t = Math.round(s); return `${Math.floor(t / 3600)}:${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; },
  min: (s) => { const t = Math.round(s); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; },
  year: (y) => String(y),
  years: (list) => {
    const sorted = [...new Set(String(list).split(',').map(Number))].sort((a, b) => a - b);
    const parts = [];
    for (let i = 0; i < sorted.length;) {
      let j = i;
      while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j += 1;
      if (j - i >= 2) parts.push(`${sorted[i]}–${sorted[j]}`); else for (let k = i; k <= j; k += 1) parts.push(String(sorted[k]));
      i = j + 1;
    }
    return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts.join('');
  },
  ft: (m) => `${Math.round(m / 0.3048).toLocaleString('en-US')} ft`,
  netft: (m) => { const v = Math.round(Math.abs(m) / 0.3048); return `${v === 0 ? '' : m < 0 ? '−' : '+'}${v.toLocaleString('en-US')} ft`; },
  mi1: (km) => `${(km / KM_PER_MILE).toFixed(1)} mi`,
  mi2: (km) => `${(km / KM_PER_MILE).toFixed(2)} mi`,
  degF: (c) => { const v = Number((c * 1.8 + 32).toFixed(0)) || 0; return `${v < 0 ? '−' : ''}${Math.abs(v)}°F`; },
  mph: (mps) => `${(mps * 2.2369362920544).toFixed(1)} mph`,
  rh: (h) => `${Math.round(h)}%`,
  date: (iso) => `${MONTH_SHORT[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`,
  text: (s) => String(s),
  // Sections are named by their mats in both unit modes (lib/units.ts sectionLabel): "35–40K", "40K–finish".
  section: (label) => { const [a, b] = SECTION_BOUNDS[SECTION_NAMES.indexOf(label)]; return b > 42.19 ? `${a}K–finish` : `${a}–${b}K`; },
  slopeF: (perC) => { const v = perC / 1.8; return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)} percentage points per °F`; },
  r2: (r) => minus(`${r < 0 ? '-' : ''}${Math.abs(r).toFixed(2)}`),
};

// ---------- 1. Helpers on hand-made fixtures ----------
const P = require(path.join(root, 'lib/course-page.ts'));
const U = require(path.join(root, 'components/course/CourseUnits.tsx'));
{
  // Temperatures: rounded first, a true minus, never "−0" (Boston 2026's dew point is −0.1 °C, Valencia 2023's −0.4 °C).
  assert.equal(U.degreesText(-0.1, 'km'), '0°C');
  assert.equal(U.degreesText(-0.4, 'km'), '0°C');
  assert.equal(U.degreesText(-1.2, 'km'), '−1°C');
  assert.equal(U.degreesText(6.4, 'km'), '6°C');
  assert.equal(U.degreesText(6.4, 'mi'), '44°F');
  assert.equal(U.degreesText(-17.8, 'mi'), '0°F');
  assert.equal(U.degreesText(-20, 'mi'), '−4°F');
  for (const c of [-20, -17.8, -0.4, 0, 6.4, 13.7, 24.95]) assert.equal(F.degF(c), U.degreesText(c, 'mi'), 'The verifier and the page print °F alike');
  assert.equal(P.pct(0.2181), '21.8%');
  assert.equal(P.pct(0), '0.0%');
  assert.equal(P.clock(13111), '3:38:31');
  assert.equal(P.clock(12510.4), '3:28:30');
  assert.equal(P.minutes(565), '9:25');
  assert.equal(P.goalText(210), '3:30');
  assert.equal(P.goalText(300), '5:00');
  assert.equal(P.shortDate('2018-04-16'), 'Apr 16');
  assert.equal(P.shortDate('2024-10-13'), 'Oct 13');
  // The 5 °C gate: shown at the gap, hidden under it (Sydney's editions are 1.5 °C apart), float noise ignored.
  const pair = (hot, cool) => ({ hot: { temp: hot }, cool: { temp: cool } });
  assert.equal(P.hotCoolShown(pair(9.6, 8.1), 5), null);
  assert.equal(P.hotCoolShown(pair(13.4, 9.6), 5), null, 'Oslo-like 3.8 °C gap');
  assert.ok(P.hotCoolShown(pair(10.1, 5.1), 5), 'exactly the gap is shown');
  assert.ok(P.hotCoolShown(pair(13.7, 8.7), 5), '13.7 − 8.7 is 5 °C despite float noise');
  assert.equal(P.hotCoolShown(undefined, 5), null);
  assert.equal(P.hotCoolShown(pair(30, 0), NaN), null);
  // The shared height scale: the largest relief, rounded up to 50 m (never under 50).
  assert.equal(P.sharedRelief([{ min_m: 2, max_m: 142 }, { min_m: 600, max_m: 767 }]), 200);
  assert.equal(P.sharedRelief([{ min_m: 0, max_m: 150 }]), 150);
  assert.equal(P.sharedRelief([{ min_m: 0, max_m: 7 }]), 50);
  // The nearest fingerprints: Euclidean over the nine sections, five or more editions, nearest first, ties by name.
  const dev = (v) => Array(9).fill(v);
  const shapes = [{ city: 'A', editions: 9, deviation: dev(0) }, { city: 'B', editions: 9, deviation: dev(1) }, { city: 'C', editions: 4, deviation: dev(0.1) },
    { city: 'D', editions: 6, deviation: dev(-1) }, { city: 'E', editions: 7, deviation: dev(3) }, { city: 'F', editions: 8 }];
  assert.deepEqual(P.nearestShapes(shapes, 'A').map((c) => c.city), ['B', 'D', 'E'], 'fewer than five editions and no shape are left out; ties by name');
  assert.equal(P.nearestShapes(shapes, 'F').length, 0, 'a course with no shape has no neighbours');
  assert.ok(Math.abs(P.nearestShapes(shapes, 'A')[0].distance - 3) < 1e-9, 'distance over nine sections');
  assert.equal(P.courseTitle('X Marathon', true), 'X Marathon: Elevation, Pacing and Finish Times | Pace Notes');
  assert.equal(P.courseTitle('Boston Marathon', true), 'Boston Marathon: Elevation, Pacing and Finish Times', 'the brand only when the title fits 60 characters');
  assert.equal(P.courseTitle('Vienna City Marathon', false), 'Vienna City Marathon: Pacing and Finish Times by Year');
  const long = P.courseDescription('A Very Long Race Name Marathon of the Twin Cities', { finishes: 123456, editions: 12, years: [2005, 2025] }, true, true);
  assert.ok(long.length <= P.MAX_DESCRIPTION, 'descriptions drop clauses to fit');
  assert.equal(P.courseDescription('Y Marathon', { finishes: 416, editions: 1, years: [2015] }, false, false), 'Y Marathon finish times by year and how 416 recorded finishes paced each 5 km in its 2015 edition.');
  // The editions that make up a total: the rows plus an edition under 100 finishes (Amsterdam-like), or the build stops.
  const rows = [{ year: 2022, n: 900 }, { year: 2024, n: 1000 }];
  assert.deepEqual(P.countedEditions('X', 1914, rows, [{ year: 2023, n: 14 }]), { editions: 3, years: [2022, 2023, 2024] });
  assert.deepEqual(P.countedEditions('X', 1900, rows, []), { editions: 2, years: [2022, 2024] });
  assert.throws(() => P.countedEditions('X', 1914, rows, []), /add up to 1900 finishes, not the course total of 1914/, 'a total the editions do not account for stops the build');
  assert.throws(() => P.countedEditions('X', 1914, rows, [{ year: 2024, n: 14 }]), /counted twice/);
}

// ---------- 2. Independent recount from the published files ----------
const manifest = read('public/data/insights/manifest.json');
const insight = (name) => {
  const bytes = fs.readFileSync(path.join(root, 'public/data/insights', name));
  assert.ok(manifest.files[name] && manifest.files[name].bytes === bytes.length && manifest.files[name].sha256 === sha256(bytes), `${name}: checksum against the insights manifest`);
  return JSON.parse(bytes.toString());
};
const courses = insight('courses.json');
const geometryFile = insight('course-geometry.json');
const geometry = geometryFile.courses;
const archetypes = insight('archetypes.json');
const courseGoal = insight('tools/course-goal.json');
// The corrected route profiles (the terrain splits' file): the course page's route instrument draws one where a course has it.
const terrainFile = manifest.files['tools/course-terrain.json'] ? insight('tools/course-terrain.json') : null;
const paceBand = insight('tools/pace-band.json');
const projector = insight('tools/projector.json');
const weatherMatch = insight('tools/weather-match.json');
// The marathon cohort's manifest: the edition index of the story data and of the runner context, and each edition's
// counted finishes, tier and reviewed race date (the runner lookup's manifest until November 14, 2026).
const cohortReader = require('./lib/cohort.cjs');
// 2026-12-24: the marathon keyed "Washington" is shown as the Marine Corps Marathon (the owner's decision of that day), so its name is read from the verifiers' own list.
const NAMES = require('./lib/race-names.cjs');
const { policyEditions } = require('./lib/edition-policy.cjs');
const COHORT_MANIFEST = path.join(cohortReader.ROOT, 'manifest.json');
const cohortBytes = fs.readFileSync(COHORT_MANIFEST);
const cohort = JSON.parse(cohortBytes.toString());
const context = read('public/data/runner-context/manifest.json');
const release = read('analysis/release.json');
assert.equal(sha256(cohortBytes), manifest.runner_manifest_sha256, 'The story data was built from this marathon cohort');
assert.equal(manifest.cohort_manifest_sha256, manifest.runner_manifest_sha256, 'The story manifest names the cohort under both field names');
assert.equal(context.runner_manifest_sha256, manifest.runner_manifest_sha256, 'The runner context was built from the same marathon cohort');
assert.equal(context.release_tag, release.tag, 'The runner context is for the adopted release');
assert.equal(cohort.release_tag, release.tag, 'The marathon cohort is for the adopted release');

// The page code reads only the runner context the story data was built from. A scratch copy of public/data (symlinks)
// whose context manifest differs only in its timestamp keeps the release and the runner records, so only the exact-hash
// binding to the insights manifest can refuse it; the build must stop there rather than mix the two contexts' figures.
{
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-courses-'));
  try {
    const data = path.join(scratch, 'public/data');
    fs.mkdirSync(path.join(data, 'runner-context'), { recursive: true });
    // The page code reads the cohort manifest from the working directory's analysis folder.
    fs.symlinkSync(path.join(root, 'analysis'), path.join(scratch, 'analysis'));
    for (const name of fs.readdirSync(path.join(root, 'public/data'))) if (name !== 'runner-context') fs.symlinkSync(path.join(root, 'public/data', name), path.join(data, name));
    fs.symlinkSync(path.join(root, 'public/data/runner-context/editions'), path.join(data, 'runner-context/editions'));
    const rebuilt = read('public/data/runner-context/manifest.json');
    rebuilt.as_of = new Date(Date.parse(rebuilt.as_of) + 86400000).toISOString().replace(/\.\d{3}Z$/, 'Z');
    fs.writeFileSync(path.join(data, 'runner-context/manifest.json'), JSON.stringify(rebuilt));
    process.chdir(scratch);
    let refused = null;
    try { P.editionContexts(); } catch (error) { refused = error; }
    check(refused && /runner context the story data was built from/.test(refused.message), 'data', `runner context rebuilt from the same marathon cohort (as_of ${rebuilt.as_of}) is read beside story data built from the previous one${refused ? `: ${refused.message}` : ''}`);
    // The binding itself, on the published bytes. "Rebound" stands for story data and geometry that record the very bytes
    // given, so only the validator and the timestamps can refuse them; the published manifest, re-serialized, passes so.
    const story = manifest, geometrySha = geometryFile.context_manifest_sha256;
    const contextBytes = fs.readFileSync(path.join(root, 'public/data/runner-context/manifest.json'));
    const published = JSON.parse(contextBytes);
    const bind = (bytes, { rebound = false, geometry = geometrySha, storyMeta = story, cohortManifest = cohortBytes } = {}) => {
      const buffer = Buffer.from(bytes), sha = sha256(buffer);
      try { P.boundContextManifest(buffer, cohortManifest, rebound ? { ...storyMeta, context_manifest_sha256: sha } : storyMeta, rebound ? sha : geometry); return null; } catch (error) { return error; }
    };
    check(!bind(contextBytes) && !bind(JSON.stringify(published), { rebound: true }), 'data', 'the published runner context is refused');
    // Changed November 14, 2026 (lead ruling D24.8): the context lists a file only for a counted edition with peers,
    // weather or terrain, so a manifest without one of its editions is still a context of this cohort and must be
    // accepted; what must be refused instead is a file listed for an edition the cohort does not count.
    check(!bind(JSON.stringify({ ...published, editions: Object.fromEntries(Object.entries(published.editions).slice(1)) }), { rebound: true }), 'data', 'a context manifest that lists no file for one counted edition is refused');
    const notCounted = cohort.editions.findIndex((e) => e.use !== 'counted');
    const anEntry = Object.values(published.editions)[0];
    for (const [label, bytes, options] of [
      ['a context manifest with another as_of', JSON.stringify(rebuilt), {}],
      ['course geometry built from another context', contextBytes, { geometry: 'f'.repeat(64) }],
      ['a context manifest for another cohort-manifest timestamp', JSON.stringify({ ...published, runner_manifest_as_of: '2026-01-01T00:00:00Z' }), { rebound: true }],
      ['a context manifest for another release', JSON.stringify({ ...published, release_tag: 'private-export-20260911-1107' }), { rebound: true }],
      ['a context manifest that lists a file for an edition past the cohort\'s list', JSON.stringify({ ...published, editions: { ...published.editions, [String(cohort.editions.length)]: anEntry } }), { rebound: true }],
      ...(notCounted >= 0 ? [['a context manifest that lists a file for an edition the cohort does not count', JSON.stringify({ ...published, editions: { ...published.editions, [String(notCounted)]: anEntry } }), { rebound: true }]] : []),
      ['a context manifest built on another cohort manifest', contextBytes, { cohortManifest: Buffer.from(JSON.stringify({ ...cohort, as_of: '2026-01-01T00:00:00Z' })) }],
      ['story data with another input timestamp', contextBytes, { rebound: true, storyMeta: { ...story, input_as_of: '2026-01-01T00:00:00Z' } }],
    ]) check(bind(bytes, options), 'data', `the context binding accepts ${label}`);
  } finally {
    process.chdir(root);
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}
const copies = manifest.duplicate_edition_screen;
const isCopy = (city, year) => copies.some((c) => c.city === city && c.year === year);
const slugOf = (city) => city.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const key = (city, year) => `${city}|${year}`;

// The runner-context shards: checksum, edition binding, and what the pages read (date, start, weather, terrain). The
// context lists a shard only for a counted edition with peers, weather or terrain (lead ruling D24.8); an edition's
// counted finishes are the cohort manifest's, and a shard that exists must state the same count.
const shards = new Map();
const cohortEditions = new Map();
const countedIndex = new Set(cohort.editions.flatMap((edition, index) => (edition.use === 'counted' ? [String(index)] : [])));
check(Object.keys(context.editions).every((index) => countedIndex.has(index)), 'data', 'the runner context lists a shard for an edition the cohort does not count');
cohort.editions.forEach((edition, index) => {
  assert.ok(!cohortEditions.has(key(edition.city, edition.year)), `${edition.city} ${edition.year}: listed twice in the cohort`);
  cohortEditions.set(key(edition.city, edition.year), edition);
  const meta = context.editions[String(index)];
  if (!meta) return;
  assert.match(meta.file, /^editions\/[a-z0-9]+(-[a-z0-9]+)*\.json\.gz$/, `runner context shard path for edition ${index}`);
  const bytes = fs.readFileSync(path.join(root, 'public/data/runner-context', meta.file));
  assert.equal(bytes.length, meta.bytes, `${meta.file}: size`);
  assert.equal(sha256(bytes), meta.sha256, `${meta.file}: checksum`);
  const shard = JSON.parse(zlib.gunzipSync(bytes));
  assert.deepEqual([shard.edition.index, shard.edition.city, shard.edition.year], [index, edition.city, edition.year], `${meta.file}: edition`);
  assert.equal(shard.eligible_n, edition.eligible, `${meta.file}: its finishes are the cohort's counted finishes of the edition`);
  shards.set(key(edition.city, edition.year), shard);
});
/** Counted finishes of an edition (zero when the cohort does not count it or does not know it). */
const countedFinishes = (city, year) => { const e = cohortEditions.get(key(city, year)); return e && e.use === 'counted' ? e.eligible : 0; };

// Every edition with written records in the release, for the lists of a course's editions: the cohort's editions with a
// file and the others it lists (the reader's otherEditions refuses any other set of columns), each with the release's
// tier, weaker-source mark and split tier. The manifest carries a timing basis for an edition with a file only.
const LISTED = [
  ...cohort.editions.map((e) => ({ city: e.city, year: e.year, use: e.use, tier: e.tier, weaker: e.weaker_source, split: e.split_tier, timing: e.timing_basis })),
  ...cohortReader.otherEditions(cohort).map((e) => ({ city: e.city, year: e.year, use: 'other', tier: e.tier, weaker: e.weaker_source, split: e.split_tier, timing: null })),
];
check(LISTED.every((e) => typeof e.tier === 'string' && typeof e.weaker === 'boolean' && typeof e.split === 'string' && (e.timing === null || typeof e.timing === 'string')), 'data',
  'an edition of the cohort manifest has no tier, weaker-source mark or split tier: a page that lists an edition must be able to name its tier');
// An edition with a cohort file has 5K splits by the edition policy's first condition.
check(cohort.editions.every((e) => e.split_tier === 'splits'), 'data', 'an edition with a cohort file is not of the split tier "splits"');
// The race directory (public/data/races/; docs/RACES.md), whose pages.json lists every race with a page and whose race
// files give each edition's recorded results (November 19, 2026). Its course pages must be the course pages recounted
// below; its results pages are the second template.
const RACE_PAGES = read('public/data/races/pages.json').pages;
const raceFileOf = (slug) => read(`public/data/races/race/${slug}.json`);
const RESULTS = RACE_PAGES.filter((p) => p.page === 'results');

// The words a page prints for an edition (lead decision D16) come from the shared vocabulary and from nowhere else:
// lib/tiers.ts holds them, components/ui/TierTag.tsx draws them, and scripts/verify-tiers.cjs fails any other file that
// writes one. Here the same functions check the codes of every edition a course page names, so no page meets a code the
// vocabulary does not know, a tier that is never shown, or a weaker-source flag that disagrees with its tier.
const T = require(path.join(root, 'lib/tiers.ts'));
/** The label texts of one edition, in the order EditionTags draws them; throws on a code the vocabulary refuses. */
/**
 * An edition table's key (lead decision D48, review M5, November 20, 2026), recounted from the rows' codes: from three
 * rows, a label true of more than half of them (a tier, "Finish times only", "Gun times") is said once in the key with
 * the years it is not true of, and each row shows only the labels the key does not say for it.
 * `rows` are { year, tier, split, gun }. Returns the key's text ('' for none) and each row's expected labels.
 */
// Amended 2026-11-20 (lead decision D53, second review D1): a label is said in the key only when (a) the table has three or
// more rows, (b) the label is true of more than half of them and (c) the rows it is not true of number at most three;
// otherwise it stays on every row it is true of. (Rimouski's key had become two exception lists of 8 and 6 years.)
function tableKey(rows, top = []) {
  const most = (pred) => {
    const yes = rows.filter(pred).length, no = rows.length - yes;
    return rows.length >= 3 && yes * 2 > rows.length && no <= 3 ? rows.filter((r) => !pred(r)).map((r) => r.year) : null;
  };
  const tiers = [...new Set(rows.map((r) => r.tier))];
  const tier = tiers.find((t) => most((r) => r.tier === t) !== null) ?? null;
  const split = most((r) => r.split === 'finish_time_only');
  const gun = most((r) => r.gun);
  const spans = (ys) => {
    const runs = [];
    for (const y of [...ys].sort((a, b) => a - b)) { const last = runs[runs.length - 1]; if (last && y === last[1] + 1) last[1] = y; else runs.push([y, y]); }
    const parts = runs.flatMap(([a, b]) => (b - a >= 2 ? [`${a}–${b}`] : b === a ? [String(a)] : [String(a), String(b)]));
    return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
  };
  const items = [];
  // 2026-12-23 (the finishing pass): a label the page's top already says of every year is not said again over the table (`top`).
  const item = (words, except) => { if (except.length || !top.includes(words)) items.push(`${words}${except.length ? `, except ${spans(except)}` : ', every year'}`); };
  const tierExcept = rows.filter((r) => r.tier !== tier).map((r) => r.year);
  if (tier) item(T.tierWords(tier), tierExcept);
  if (split) item(T.FINISH_TIMES_ONLY, split);
  if (gun) item(T.GUN_TIMES, gun);
  return {
    tier, keyTier: tier && (tierExcept.length || !top.includes(T.tierWords(tier))) ? tier : null,
    text: items.map((i) => `${i}.`).join(' '),
    labels: (r) => [r.tier === tier ? null : T.tierWords(r.tier), split || r.split !== 'finish_time_only' ? null : T.FINISH_TIMES_ONLY, gun || !r.gun ? null : T.GUN_TIMES].filter(Boolean),
  };
}
/** The key's own labels: each links to the definitions, and its tier label carries the tier the key says. */
function checkKeyLabels(where, keyHtml, key) {
  if (!keyHtml) return;
  const links = [...keyHtml.matchAll(/<a\b([^>]*class="tier-(?:badge|chip)[^"]*"[^>]*)>/g)].map((l) => l[1]);
  check(links.every((a) => attr(a, 'href') === T.TIER_ANCHOR), where, 'a label in the key does not link to its definition');
  const tiers = links.map((a) => attr(a, 'data-tier')).filter((t) => t !== undefined && t !== null);
  check(JSON.stringify(tiers) === JSON.stringify(key.keyTier ? [key.keyTier] : []), where, `the key's tier label carries ${JSON.stringify(tiers)}, not ${key.keyTier ?? 'none'}`);
  // Each label and its ", except" (or ", every year.") stand in one unbreakable head (lead decision D53, 2026-11-20).
  const heads = [...keyHtml.matchAll(/<span class="edition-key-head">([\s\S]*?<\/a>[\s\S]*?)<span class="edition-key-join">([^<]*)<\/span><\/span>/g)];
  check(heads.length === links.length && heads.every((h) => /^, (except|every year\.)$/.test(h[2])), where, `the key's ${links.length} labels stand in ${heads.length} heads with their ", except"`);
}
/**
 * 2026-12-23 (the finishing pass): an edition table has its Status column exactly where some row has a label its key does
 * not say (until then a table whose key said everything kept a heading over empty cells). Returns the table with an empty
 * status cell put back in each row where it has none, so the rows are read alike.
 */
function withStatus(where, table, labelled) {
  const has = /<th\b[^>]*>Status<\/th>/.test(table);
  check(has === labelled && /edition-status/.test(table) === labelled, where, `the Status column ${labelled ? 'is missing' : 'stands over rows without a label'}`);
  return has ? table : table.replace(/(<th scope="row">\d{4}<\/th>)/g, '$1<td class="edition-status"></td>');
}
/** The key's text on a page, before a section's first table; '' where it has none. */
const keyText = (html) => (/<p class="edition-key">([\s\S]*?)<\/p>/.exec(html)?.[1] ?? null);

/**
 * The year's verdict for linked runners in an edition row (components/races/LinkedYear.tsx): the cell says the
 * linked-records helper's verdict (its guard is recounted by scripts/nuggets/linked.cjs) or a dash; the
 * column and its one note stand only on a course page, only where some year of the race has a verdict.
 */
function checkLinkedColumn(where, label, table, rows) {
  const L = require(path.join(root, 'lib/linked-server.ts'));
  const want = rows.map(([year]) => L.linkedEditionReading(label, year));
  // 2026-12-22 (the site-ten review, round 3): the column stands only where some year was fast or slow; a race whose every verdict is
  // "a usual year" had a column of one repeated phrase.
  const any = want.some((r) => r && r.verdict !== 'usual');
  check(any === /<th scope="col"[^>]*>Linked runners<\/th>/.test(table), where, `the linked-runners column ${any ? 'is missing' : 'stands with no verdict'}`);
  rows.forEach(([year, cells], i) => {
    const cell = /<td class="is-text linked-year"([^>]*)>([\s\S]*?)<\/td>/.exec(cells);
    if (!any) { check(!cell, where, `${year}: a linked-runners cell with no column`); return; }
    const r = want[i];
    const text = cell ? textOf(cell[2]) : null;
    // 2026-12-23 (the site-ten review, round 5): the column is headed "Linked runners", so its cell is the verdict alone ("Slow year").
    const expected = r ? `${{ slow: 'Slow', fast: 'Fast', usual: 'Usual' }[r.verdict]} year${r.reviewed ? ' (reviewed)' : ''}` : '—';
    check(text === expected, where, `${year}: the linked-runners cell "${text}" is not "${expected}"`);
    if (r && r.reviewed) check(new RegExp(`href="${r.reviewHref}"`).test(cell[2]), where, `${year}: a reviewed verdict without its link`);
  });
}
const tierTexts = (e, timingBasis = null) => [T.tierWords(e.tier, e.weaker), T.splitTierWords(e.split), T.timingWords(timingBasis)].filter(Boolean);
// The edition policy's published list against the cohort's own: an edition is counted exactly when the policy does not list it.
const policyKeys = new Set(policyEditions(cohort.source_quality, 'marathon cohort').map((e) => key(e.city, e.year)));
check(LISTED.every((e) => (e.use === 'counted') === !policyKeys.has(key(e.city, e.year))) && policyKeys.size === LISTED.filter((e) => e.use !== 'counted').length, 'data', 'the cohort\'s counted editions are not exactly the editions the published edition policy leaves unlisted');

const profileRows = fs.readFileSync(path.join(root, 'public/data/packs/ext_course_pacing_profiles/tables/course_profiles.csv'), 'utf8').trim().split('\n').slice(1).map((line) => line.split(','));
// The courses of the story data: every city with a summary in courses.json (an edition of 100 counted finishes).
const CITIES = [...new Set(profileRows.map((r) => r[0]))].sort();
const profileN = new Map(profileRows.map((r) => [r[0], Number(r[3])]));
const allFinisher = new Map(read('public/data/all-finisher-context/evidence.json').rows[0].courses.map((c) => [c.id, c]));
const policy = read('public/data/packs/ext_course_pacing_profiles/pack_meta.json').source_quality;
assert.equal(policy.release_tag, release.tag, 'The course-profile source policy is for the adopted release');
assert.deepEqual([policy.policy_sha256, policy.editions_sha256], [cohort.source_quality.policy_sha256, cohort.source_quality.editions_sha256], 'The course-profile pack and the marathon cohort were cut by the same edition policy');
// One course in the story data per city of the course-profile pack: 29 under 0934, 28 since the 1652 release excluded
// Melbourne's only edition (2015, a partial load), 27 since the October 21, 2026 release held all three Vienna editions,
// 28 on pace-notes-marathon-half-20261113-1113 (Auckland and Singapore have no counted edition left; Los Angeles,
// Oklahoma City and Toronto Waterfront are counted). The count comes from the verified story data, never a typed number.
assert.deepEqual(CITIES, courses.courses.map((c) => c.city).sort(), 'One course in the story data per city of the course-profile pack');
assert.equal(CITIES.length, manifest.cohort.cities, 'The story data\'s courses match the story cohort\'s cities');

// The course pages (lead decisions D14 and D15, November 14, 2026). Until then a course of the story data and a course
// page were the same thing. A race has a page with three or more counted editions; the 27 courses that had a page keep
// theirs whatever the edition policy leaves them. A page is full when its course is in the story data, else it only
// lists the race's editions.
const KEPT_PAGES = ['Amsterdam', 'Auckland', 'Austin', 'Barcelona', 'Berlin', 'Boston', 'Chicago', 'Copenhagen', 'Dubai', 'Eindhoven', 'Frankfurt', 'Gold Coast', 'Hamburg', 'Helsinki',
  'London', 'Madrid', 'New York', 'Oslo', 'Paris', 'Prague', 'Rotterdam', 'Singapore', 'Stockholm', 'Sydney', 'Valencia', 'Warsaw', 'Washington'];
const countedByCity = new Map();
for (const e of cohort.editions) if (e.use === 'counted') countedByCity.set(e.city, (countedByCity.get(e.city) ?? 0) + 1);
const PAGES = [...new Set([...KEPT_PAGES, ...[...countedByCity].filter(([, n]) => n >= 3).map(([city]) => city)])].sort();
const PAGE_CITIES = PAGES.filter((city) => CITIES.includes(city));
const LIST_CITIES = PAGES.filter((city) => !CITIES.includes(city));
{
  const D = require(path.join(root, 'lib/course-data.ts'));
  check(JSON.stringify([...D.KEPT_COURSE_PAGES]) === JSON.stringify(KEPT_PAGES) && KEPT_PAGES.length === 27, 'data', 'the kept course pages are not the 27 courses that had a page before the combined release');
  check(JSON.stringify(D.getCourseNames()) === JSON.stringify(PAGES), 'data', `the course pages ${JSON.stringify(D.getCourseNames())} are not the kept courses plus every race with three or more counted editions`);
  check(new Set(PAGES.map(slugOf)).size === PAGES.length, 'data', 'two course pages share an address');
  // The race directory's course pages are these, label and slug (November 19, 2026); its results pages have no course.
  const dirCourses = RACE_PAGES.filter((p) => p.page === 'course');
  check(JSON.stringify(dirCourses.map((p) => [p.label, p.slug]).sort()) === JSON.stringify(PAGES.map((c) => [c, slugOf(c)]).sort()), 'data', 'the race directory\'s course pages are not the course pages');
  check(RESULTS.every((p) => !PAGES.includes(p.label) && !PAGES.map(slugOf).includes(p.slug)), 'data', 'a results page shares a course page\'s race or address');
  // Every course page's editions, counted or not, carry the race file's recorded results (the race file lists the same
  // live editions, with the same tier, split tier and timing class).
  for (const city of PAGES) {
    const model = P.coursePages().get(slugOf(city)) ?? P.courseLists().get(slugOf(city));
    const live = raceFileOf(slugOf(city)).editions.filter((e) => e.review !== 'copy');
    check(model && JSON.stringify(model.listed.map((e) => [e.year, e.tier, e.splitTier, e.timing, e.results])) === JSON.stringify(live.map((e) => [e.year, e.tier, e.split_tier, e.timing, e.results])), `data ${city}`, 'the page\'s editions are not the race file\'s live editions with their recorded results');
  }
  check(KEPT_PAGES.every((city) => LISTED.some((e) => e.city === city)), 'data', 'a kept course has no edition in the release');
  check(JSON.stringify([...P.coursePages().keys()].sort()) === JSON.stringify(PAGE_CITIES.map(slugOf).sort()), 'data', 'the full course pages are not the pages whose course is in the story data');
  check(JSON.stringify([...P.courseLists().keys()].sort()) === JSON.stringify(LIST_CITIES.map(slugOf).sort()), 'data', 'the list-only course pages are not the pages whose course is not in the story data');
  // A list-only page has no counted edition of 100 finishes; today that is a course with no counted edition at all.
  for (const city of LIST_CITIES) {
    const model = P.courseLists().get(slugOf(city));
    const editions = LISTED.filter((e) => e.city === city).sort((a, b) => a.year - b.year);
    check(editions.every((e) => countedFinishes(city, e.year) < 100), `data ${city}`, 'a list-only page has an edition of 100 counted finishes');
    check(model && JSON.stringify(model.listed.map((e) => [e.year, e.use, e.tier])) === JSON.stringify(editions.map((e) => [e.year, e.use, e.tier])), `data ${city}`, 'the list-only page does not list exactly the race\'s editions with their tiers');
    // Every edition of the list has labels the vocabulary can draw (the page's build would stop on one it cannot).
    for (const e of editions) {
      let words = null;
      try { words = tierTexts(e, e.timing); } catch (error) { fail(`data ${city}`, `${e.year}: ${error.message}`); }
      if (words) check(words.length > 0, `data ${city}`, `${e.year}: an edition without a tier label`);
    }
    check(model && model.listed.every((e, i) => e.splitTier === editions[i].split && e.weakerSource === editions[i].weaker && e.timingBasis === editions[i].timing), `data ${city}`, 'the list-only page carries another split tier, weaker-source flag or timing basis than the cohort manifest states');
  }
  // Every full page lists the race's editions with their tiers too, and its rows are counted editions with their tier.
  for (const city of PAGE_CITIES) {
    const model = P.coursePages().get(slugOf(city));
    const editions = LISTED.filter((e) => e.city === city).sort((a, b) => a.year - b.year);
    check(model && JSON.stringify(model.listed.map((e) => [e.year, e.use, e.tier])) === JSON.stringify(editions.map((e) => [e.year, e.use, e.tier])), `data ${city}`, 'the page model does not list exactly the race\'s editions with their tiers');
    check(model && model.editions.every((row) => { const e = cohortEditions.get(key(city, row.year)); return e && e.use === 'counted' && e.tier === row.tier && typeof row.tier === 'string' && row.weakerSource === (e.weaker_source === true) && row.timingBasis === (e.timing_basis ?? null); }), `data ${city}`, 'an edition row is not a counted edition with its tier, weaker-source flag and timing basis');
    // Each row's labels can be drawn: a tier the vocabulary shows, and a flag that agrees with it.
    for (const row of model?.editions ?? []) {
      try { tierTexts({ tier: row.tier, weaker: row.weakerSource, split: 'splits' }, row.timingBasis); } catch (error) { fail(`data ${city}`, `${row.year}: ${error.message}`); }
    }
  }
}

/** Everything the built-page checks need for one city, recounted from the files. */
const facts = new Map();
for (const city of CITIES) {
  const where = `data ${city}`;
  const s = courses.courses.find((c) => c.city === city);
  if (!s) { fail(where, 'no courses.json summary'); continue; }
  const cells = courses.years.cells.filter((c) => c.city === city).sort((a, b) => a.year - b.year);
  // The course's counted editions in the marathon cohort (a copy edition never counts), as `{ year, n }`.
  const own = cohort.editions.filter((e) => e.city === city && e.use === 'counted' && !isCopy(city, e.year)).map((e) => ({ year: e.year, n: e.eligible }));
  // Finishes: each edition row equals the cohort's counted finishes of the edition (and its shard's, checked where the
  // shards were read); the course total is every counted edition of the city (small editions included).
  for (const c of cells) {
    check(countedFinishes(city, c.year) === c.n, where, `${c.year}: ${c.n} finishes against the cohort's ${countedFinishes(city, c.year)}`);
    check(c.n >= 100, where, `${c.year}: a row with ${c.n} finishes`);
    check(!isCopy(city, c.year), where, `${c.year} is a copy edition but has a row`);
  }
  const total = own.reduce((sum, e) => sum + e.n, 0);
  check(total === s.finishes, where, `finishes ${s.finishes} against ${total} in the cohort`);
  check(s.editions === cells.length, where, `editions ${s.editions} against ${cells.length} rows`);
  check(JSON.stringify(s.years) === JSON.stringify(cells.map((c) => c.year)), where, `years ${s.years} against the rows`);
  const small = own.filter((e) => e.n > 0 && !cells.some((c) => c.year === e.year));
  const smallFinishes = s.finishes - cells.reduce((sum, c) => sum + c.n, 0);
  check(small.reduce((sum, e) => sum + e.n, 0) === smallFinishes && small.every((e) => e.n < 100), where, 'the editions under 100 finishes account for the rest of the total');
  // The editions that make up the total, which every sentence printing it must name: the rows plus those small editions.
  const countedYears = [...cells.map((c) => c.year), ...small.map((e) => e.year)].sort((a, b) => a - b);
  // Medians and sustained slowdown: means of the editions, with the range and its years.
  check(close(cells.reduce((sum, c) => sum + c.median_s, 0) / cells.length, s.median_s, 0.51), where, `mean of edition medians ${s.median_s}`);
  check(close(cells.reduce((sum, c) => sum + c.slowdown, 0) / cells.length, s.slowdown, 0.00011), where, `mean sustained slowdown ${s.slowdown}`);
  const lo = cells.reduce((a, b) => (b.slowdown < a.slowdown ? b : a));
  const hi = cells.reduce((a, b) => (b.slowdown > a.slowdown ? b : a));
  check(s.slowdown_range[0] === lo.slowdown && s.slowdown_range[1] === hi.slowdown && s.slowdown_range_years[0] === lo.year && s.slowdown_range_years[1] === hi.year, where, 'sustained-slowdown range and years are the lowest and highest editions');
  // Weather: courses.json rows against the shards and the weather-match file.
  const weather = courses.weather.editions.filter((e) => e.city === city).sort((a, b) => a.year - b.year);
  for (const w of weather) {
    const sw = shards.get(key(city, w.year))?.weather;
    check(sw && close(sw.temp_c, w.temp, 0.051) && close(sw.dewpoint_c, w.dew, 0.051) && close(sw.humidity_pct, w.humidity, 0.51) && close(sw.wind_mps, w.wind, 0.0051), where, `${w.year}: weather against the shard`);
    const cell = cells.find((c) => c.year === w.year);
    check(cell && cell.temp === w.temp, where, `${w.year}: the row's start temperature is the weather row's`);
    const wm = weatherMatch.editions.find((e) => e.city === city && e.year === w.year);
    if (wm && sw) check(wm.date === sw.date && wm.start === sw.scheduled_start && close(wm.temp_c, sw.temp_c, 0.051), where, `${w.year}: weather match agrees with the shard`);
  }
  for (const c of cells) if (!weather.some((w) => w.year === c.year)) check(c.temp === null && courses.weather.excluded.some((e) => e.city === city && e.year === c.year), where, `${c.year}: no weather row but not listed as excluded`);
  for (const copy of copies.filter((c) => c.city === city)) {
    check(!weather.some((w) => w.year === copy.year) && !weatherMatch.editions.some((e) => e.city === city && e.year === copy.year), where, `copy edition ${copy.year} has weather`);
  }
  const hotCool = courses.weather.hot_cool.find((h) => h.city === city);
  if (hotCool) {
    const temps = weather.map((w) => w.temp);
    check(hotCool.hot.temp === Math.max(...temps) && hotCool.cool.temp === Math.min(...temps), where, 'hot_cool names the warmest and coolest weather rows');
  }
  // Terrain: the same supplied current route in every edition; its sections sum to the course chooser's totals.
  const terrains = cells.map((c) => shards.get(key(city, c.year))?.terrain?.sections).filter(Boolean);
  const ctx = courseGoal.courses.find((c) => c.city === city) ?? null;
  const route = geometry.find((g) => g.city === city) ?? null;
  const terrain = terrains.length && terrains.every((t) => JSON.stringify(t) === JSON.stringify(terrains[0])) ? terrains[0] : null;
  if (route) check(terrain && terrain.length === 9, where, 'every edition carries the same nine supplied-route sections');
  if (terrain && ctx && ctx.gain_m !== null) {
    const sum = (field) => terrain.reduce((t, x) => t + x[field], 0);
    check(close(sum('gain_m'), ctx.gain_m, 0.151) && close(sum('loss_m'), ctx.loss_m, 0.151) && close(sum('net_m'), ctx.net_m, 0.151), where, 'the 5 km sections sum to the course chooser\'s climb, descent and net');
    check(ctx.downhill_opening === terrain[0].net_m < -25, where, 'downhill opening is a first 5 km below −25 m net');
  }
  // The course-profile pack counts every eligible edition: the story cohort plus any copy editions.
  const removed = copies.filter((c) => c.city === city).reduce((sum, c) => sum + c.eligible_removed, 0);
  check(profileN.get(city) === s.finishes + removed, where, `course profile ${profileN.get(city)} against ${s.finishes} + ${removed} copies`);
  const af = allFinisher.get(city);
  if (af && !removed) check(close(af.slowdown_pct, s.slowdown * 100, 0.011), where, `all-finisher ${af.slowdown_pct} against ${s.slowdown}`);
  // Goal rows: published, explained, or none for the course.
  const goalRows = new Map(P.COURSE_GOALS.map((g) => [g, courseGoal.rows.find((r) => r.city === city && r.goal === g) ?? null]));
  if (ctx && ctx.editions >= courseGoal.min_editions) for (const [g, row] of goalRows) check(row || courseGoal.unavailable.some((u) => u.city === city && u.goal === g), where, `goal ${g}: neither a row nor a reason`);
  facts.set(city, {
    s, cells, weather, terrain, ctx, route, hotCool, goalRows, smallFinishes, smallYears: small.map((e) => e.year).sort((a, b) => a - b), raceFile: RACE_PAGES.some((p) => p.label === city) ? raceFileOf(slugOf(city)) : null,
    counted: { editions: countedYears.length, years: countedYears },
    types: archetypes.courses.find((c) => c.city === city) ?? null,
    slope: courses.weather.per_course_slopes.find((x) => x.city === city) ?? null,
    copies: copies.filter((c) => c.city === city),
    // The race's own name, without a sponsor's in front ("PZU Warsaw Marathon" is the Warsaw Marathon), as every course is titled.
    race: ((route && route.race) || s.race || `${city} Marathon`).replace(/^PZU\s+/, '').replace(/^Washington Marathon$/, NAMES.noun(NAMES.MCM)),
    // A route profile at or below 0 m for 0.5 km or more where no polder explains it reads the water under a bridge
    // (New York, Dubai): the page draws no elevation and prints no climb from it.
    wet: !!route && !['Amsterdam', 'Rotterdam'].includes(city) && (() => { let run = 0; for (const m of route.elevation_m) { run = m <= 0 ? run + 1 : 0; if ((run - 1) * route.elevation_step_km >= 0.5) return true; } return false; })(),
    allFinisherPct: af ? `${af.slowdown_pct.toFixed(1)}%` : null,
  });
}
check(PAGE_CITIES.every((city) => slugOf(city) === P.coursePages().get(slugOf(city))?.slug), 'data', 'the page model has every full course page');
for (const city of PAGE_CITIES) {
  const named = JSON.stringify(P.coursePages().get(slugOf(city))?.counted), recount = JSON.stringify(facts.get(city)?.counted);
  check(named === recount, `data ${city}`, `the page model names ${named} as the editions that make up the course total; the recount ${recount}`);
}

// The two linked analyses, from their own files: the course comparison has a result for a course when its all-finisher
// row (all ages, genders and early paces) holds a course group; hills and pacing when the course's analysis file holds the
// supplied route's nine sections. Every drawn route must have them. The analysis joins sections by city (a route proxy),
// while a page draws a route only where the runner context matched the profile to the race, so a course the analysis
// covers without a drawn route must be one the course geometry omits with the context's reason (since 1652: Washington,
// whose profile is now named for another race); the page then offers no hills link.
const allFinisherRows = read('public/data/all-finisher-context/evidence.json').rows;
const COMPARE = new Set(CITIES.filter((city) => (allFinisherRows.find((r) => r.city === city && r.age === 'all' && r.gender === 'all' && r.early_pace === 'all')?.courses ?? []).length > 0));
const guide = read('public/data/packs/ext_personalized_guide/summary.json');
const HILLS = new Set(guide.cities.filter((c) => CITIES.includes(c.city) && (read(`public/data/packs/ext_personalized_guide/tables/${c.file}`).terrain ?? []).filter((t) => [5, 10, 15, 20, 25, 30, 35, 40, 42.195].includes(t.end)).length === 9).map((c) => c.city));
const omittedRoutes = new Map((geometryFile.omitted ?? []).map((o) => [o.city, o]));
for (const city of CITIES) {
  const route = !!facts.get(city)?.route;
  if (route) check(HILLS.has(city), `data ${city}`, 'hills and pacing lacks terrain against the supplied route');
  else if (HILLS.has(city)) check(omittedRoutes.get(city)?.reasons?.length > 0, `data ${city}`, 'hills and pacing has terrain but the course geometry neither draws nor explains the route');
  check(!(route && omittedRoutes.has(city)), `data ${city}`, 'a route is both drawn and omitted');
}
// The pages link to hills and pacing exactly where the analysis has the route's sections and the page draws that route.
const HILLS_LINK = new Set([...HILLS].filter((city) => !!facts.get(city)?.route));
// The page model's shared height scale and pace-band scope, recounted.
const RELIEF = Math.max(50, Math.ceil(Math.max(...geometry.filter((g) => PAGE_CITIES.includes(g.city)).map((g) => g.max_m - g.min_m)) / 50) * 50);
for (const city of PAGE_CITIES) {
  const model = P.coursePages().get(slugOf(city));
  check(model?.relief === RELIEF, `data ${city}`, `the page model's height scale ${model?.relief} against ${RELIEF}`);
  check(model?.band === paceBand.scopes.some((x) => x.slug === slugOf(city)), `data ${city}`, 'the page model\'s pace-band scope');
}

// ---------- 3. Built pages ----------
const KINDS = {
  finishes: 'count', editions: 'count', 'counted.editions': 'count', 'counted.years': 'years', median: 'clock', 'median.lo': 'clock', 'median.hi': 'clock', 'median.lo.year': 'year', 'median.hi.year': 'year',
  slowdown: 'pct', 'slowdown.lo': 'pct', 'slowdown.hi': 'pct', 'slowdown.lo.year': 'year', 'slowdown.hi.year': 'year', block10: 'pct', after20: 'min', years: 'years',
  'shape.editions': 'count', 'shape.courses': 'count', 'identified.correct': 'count', 'identified.editions': 'count', slowest: 'section',
  n: 'count', 'median@': 'clock', sd: 'pct', temp: 'degF', date: 'date', small: 'count', 'rows.finishes': 'count',
  'geo.distance': 'mi1', 'geo.distance2': 'mi2', 'geo.gain': 'ft', 'geo.loss': 'ft', 'geo.min': 'ft', 'geo.max': 'ft',
  'route.gain': 'ft', 'route.loss': 'ft', 'cg.gain': 'ft', 'cg.loss': 'ft', 'cg.net': 'netft', 'cg.editions': 'count', 'cg.finishes': 'count', 't.gain': 'ft',
  // 2026-12-24: no 't.loss': a 5K's climb and descent side by side are a net to subtract, a second one beside the planner's.
  'g.n': 'count', 'g.ed': 'count', 'g.under': 'pct', 'g.every': 'pct', 'g.sd': 'pct', 'g.after20': 'min', 'g.p10': 'clock', 'g.p50': 'clock', 'g.p90': 'clock',
  'ty.finishes': 'count', 'ty.editions': 'count', 'ty.share': 'pct0', 'ty.all': 'pct0', 'ty.else': 'pct0', 'profile.n': 'count',
  'w.start': 'text', 'w.temp': 'degF', 'w.dew': 'degF', 'w.rh': 'rh', 'w.wind': 'mph',
  'hc.cool.year': 'year', 'hc.hot.year': 'year', 'hc.cool.temp': 'degF', 'hc.hot.temp': 'degF', 'hc.cool.sd': 'pct', 'hc.hot.sd': 'pct',
  slope: 'slopeF', 'slope.r': 'r2', 'slope.editions': 'count', curve: 'spct1',
  // The race directory's edition fields (public/data/races/race/<slug>.json; November 19, 2026): recorded results, and on a
  // results page the finishes, median and quartiles of an edition of the finish-time universe.
  rr: 'count', rf: 'count', rm: 'clock', rq1: 'clock', rq3: 'clock',
};
/** A key ending in `.r` prints its field rounded for a chart or a reading: a share in whole percent, a time in h:mm. */
const ROUNDED = { pct: 'pct0', clock: 'hm' };

/** A live edition of the race file a facts object carries (copies never: a page does not show them). */
const raceEdition = (f, year) => f.raceFile?.editions.find((e) => e.year === year && e.review !== 'copy');

/** The file value a key names for a city, or undefined. */
function resolve(dataKey, f) {
  // The race directory's keys first: a results page's facts hold its race file only.
  const race = /^(rr|rf|rm|rq1|rq3)@(\d{4})$/.exec(dataKey);
  if (race) { const e = raceEdition(f, Number(race[2])); return e ? { rr: e.results, rf: e.finishes, rm: e.median_s, rq1: e.p25_s, rq3: e.p75_s }[race[1]] : undefined; }
  const [full, at] = dataKey.split('@');
  const name = full.endsWith('.r') ? full.slice(0, -2) : full;
  const arg = at === undefined ? undefined : Number(at);
  const cell = f.cells.find((c) => c.year === arg);
  const w = f.weather.find((x) => x.year === arg);
  const row = arg !== undefined ? f.goalRows.get(arg) : null;
  const lo = f.cells.length ? f.cells.reduce((a, b) => (b.median_s < a.median_s ? b : a)) : null;
  const hi = f.cells.length ? f.cells.reduce((a, b) => (b.median_s > a.median_s ? b : a)) : null;
  switch (name) {
    case 'finishes': return f.s.finishes;
    case 'editions': return f.s.editions;
    case 'years': return f.s.years.join(',');
    case 'counted.editions': return f.counted.editions;
    case 'counted.years': return f.counted.years.join(',');
    case 'median': return at === undefined ? f.s.median_s : cell?.median_s;
    case 'median.lo': return lo?.median_s;
    case 'median.hi': return hi?.median_s;
    case 'median.lo.year': return lo?.year;
    case 'median.hi.year': return hi?.year;
    case 'slowdown': return f.s.slowdown;
    case 'slowdown.lo': return f.s.slowdown_range[0];
    case 'slowdown.hi': return f.s.slowdown_range[1];
    case 'slowdown.lo.year': return f.s.slowdown_range_years[0];
    case 'slowdown.hi.year': return f.s.slowdown_range_years[1];
    case 'block10': return f.s.block10;
    case 'after20': return f.s.after20_s;
    case 'shape.editions': return f.s.shape_editions;
    case 'shape.courses': return courses.shape_cohort.courses;
    case 'identified.correct': return f.s.identified?.correct;
    case 'identified.editions': return f.s.identified?.editions;
    case 'slowest': return f.s.slowest_section;
    case 'n': return cell?.n;
    case 'sd': return cell?.slowdown;
    case 'temp': return cell?.temp ?? undefined;
    // The race date: the weather record's, else the marathon cohort's reviewed date (an edition without a weather row).
    case 'date': return shards.get(key(f.s.city, arg))?.weather?.date ?? cohortEditions.get(key(f.s.city, arg))?.race_date ?? undefined;
    case 'small': return f.smallFinishes;
    case 'rows.finishes': return f.cells.reduce((sum, c) => sum + c.n, 0);
    case 'geo.distance': case 'geo.distance2': return f.route?.distance_km;
    case 'geo.gain': return f.route?.gain_m;
    case 'geo.loss': return f.route?.loss_m;
    case 'geo.min': return f.route?.min_m;
    case 'geo.max': return f.route?.max_m;
    // The route's totals as the pages print them: the sums of its nine 5 km sections, to 0.1 m.
    case 'route.gain': return f.terrain ? Math.round(f.terrain.reduce((a, x) => a + x.gain_m, 0) * 10) / 10 : undefined;
    case 'route.loss': return f.terrain ? Math.round(f.terrain.reduce((a, x) => a + x.loss_m, 0) * 10) / 10 : undefined;
    case 'cg.gain': return f.ctx?.gain_m ?? undefined;
    case 'cg.loss': return f.ctx?.loss_m ?? undefined;
    case 'cg.net': return f.ctx?.net_m ?? undefined;
    case 'cg.editions': return f.ctx?.editions;
    case 'cg.finishes': return f.ctx?.finishes;
    case 't.gain': return f.terrain?.[arg]?.gain_m;
    case 'g.n': return row?.n;
    case 'g.ed': return row?.ed;
    case 'g.under': return row?.under;
    // The other courses' share that made the goal, pooled by finishes from the course chooser's rows of the courses with
    // enough editions; none under 100 finishes (POOLED_MIN_N).
    case 'g.every': {
      const enough = new Set(courseGoal.courses.filter((c) => c.editions >= courseGoal.min_editions && c.city !== f.s.city && PAGE_CITIES.includes(c.city)).map((c) => c.city));
      const others = courseGoal.rows.filter((r) => r.goal === arg && enough.has(r.city)), n = others.reduce((a, r) => a + r.n, 0);
      return n >= 100 ? others.reduce((a, r) => a + Math.round(r.under * r.n), 0) / n : undefined;
    }
    case 'g.sd': return row?.sd;
    case 'g.after20': return row?.after20;
    case 'g.p10': return row?.fin[0];
    case 'g.p50': return row?.fin[1];
    case 'g.p90': return row?.fin[2];
    case 'ty.finishes': return f.types?.finishes;
    case 'ty.editions': return f.types?.editions;
    case 'ty.share': return f.types?.shares[arg];
    case 'ty.all': return archetypes.archetypes[arg]?.share;
    // The other courses' share of the type, pooled by finishes: the comparator the pacing rows draw (the course itself
    // left out of the set it is compared with; critic round 4).
    case 'ty.else': {
      const others = archetypes.courses.filter((c) => c.city !== f.s.city);
      const n = others.reduce((a, c) => a + c.finishes, 0);
      return n ? others.reduce((a, c) => a + c.shares[arg] * c.finishes, 0) / n : undefined;
    }
    case 'profile.n': return profileN.get(f.s.city);
    case 'w.start': return shards.get(key(f.s.city, arg))?.weather?.scheduled_start;
    case 'w.temp': return w?.temp;
    case 'w.dew': return w?.dew;
    case 'w.rh': return w?.humidity;
    case 'w.wind': return w?.wind;
    case 'hc.cool.year': return f.hotCool?.cool.year;
    case 'hc.hot.year': return f.hotCool?.hot.year;
    case 'hc.cool.temp': return f.hotCool?.cool.temp;
    case 'hc.hot.temp': return f.hotCool?.hot.temp;
    case 'hc.cool.sd': return f.hotCool?.cool.slowdown;
    case 'hc.hot.sd': return f.hotCool?.hot.slowdown;
    case 'slope': return f.slope?.slope;
    case 'slope.r': return f.slope?.pearson_r;
    case 'slope.editions': return f.slope?.editions;
    case 'curve': return f.s.curve?.[arg];
    default: return undefined;
  }
}
const kindOf = (dataKey) => {
  const [full, at] = dataKey.split('@');
  const rounded = full.endsWith('.r');
  const name = rounded ? full.slice(0, -2) : full;
  const kind = KINDS[at !== undefined && KINDS[`${name}@`] ? `${name}@` : name];
  return rounded ? ROUNDED[kind] : kind;
};

// HTML helpers: the exported page without its scripts, styles and comments.
const decode = (text) => text.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&nbsp;/g, '\u00a0').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const markup = (page) => page.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<style\b[\s\S]*?<\/style>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
// Word joiners (joinRanges: a range never breaks at its dash) are not text.
const textOf = (fragment) => decode(fragment.replace(/<[^>]+>/g, ' ')).replace(/\u2060/g, '').replace(/\s+/g, ' ').trim();
const innerText = (fragment) => decode(fragment.replace(/<[^>]+>/g, '')).trim();
const attr = (tag, name) => { const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag); return m ? decode(m[1]) : null; };
/** The markup of `<section id="…">` up to the next section or the feedback row. Sections never nest (the share row is a
 *  group inside the night panel since December 23, 2026). */
const sectionStart = (body, id) => body.search(new RegExp(`<section\\b[^>]*\\sid="${id}"`));
function sectionOf(body, id) {
  const start = sectionStart(body, id);
  if (start < 0) return null;
  const rest = body.slice(start + 1);
  const ends = [rest.search(/<section\b/), rest.search(/<aside class="page-feedback/)].filter((i) => i >= 0);
  return body.slice(start, ends.length ? start + 1 + Math.min(...ends) : undefined);
}
const exported = (pathname) => pathname === '/' ? fs.existsSync(path.join(OUT, 'index.html')) : [`${pathname.slice(1)}.html`, `${pathname.slice(1)}/index.html`].some((f) => fs.existsSync(path.join(OUT, f)));

const BANNED = [[/\bthe wall\b/i, '"the wall"'], [/arithmetic/i, '"arithmetic"'], [/\byour(?:\s+\w+){0,2}\s+chances?\b/i, '"your chance"'], [/private-export/i, 'a release tag'], [/20260912/, 'a release date'], [/htw-db-/i, 'a release tag'], [/20261016/, 'a release date'], [/20261021/, 'a release date'], [/master-\d{8}/i, 'a release tag'], [/20261103/, 'a release date'], [/pace-notes-marathon-half/i, 'a release tag'], [/20261113/, 'a release date'], [/20261130/, 'a release date'], [/20261223/, 'a release date']];
const RANK = /\b(?:rank|ranks|ranked|ranking|rankings|fastest|toughest|hardest|easiest|harder|easier|tougher|similar|best|worst|top \d+)\b/i;
const DOI = 'doi:10.1371/journal.pone.0251513';
const DOI_URL = 'https://doi.org/10.1371/journal.pone.0251513';
// No #replay: the race replay is the home page's and chapter 01's, not a third time on every course page (critic round 2).
const SECTIONS = ['at-a-glance', 'finish-times', 'elevation', 'pacing', 'slowdown', 'goals', 'weather', 'plan', 'other-courses'];
/**
 * The page's foot: #other-courses holds the closing stack every page ends on, no heading and no list ahead of it, and
 * #plan is the hero's "Plan your …" (critic round 5, October 19, 2026: the tools row and the courses paced alike made the
 * course pages the one template that ended on forward lists; the courses paced alike are #pacing's last line).
 */
const FOOT = new Set(['other-courses']);
/** #plan sits in the hero, around its one action: an element, not a section of its own (sections never nest). */
const IN_HERO = new Set(['plan']);
/** Where the term links: its definition on /methodology. */
const SLOWDOWN_HREF = '/methodology#sustained-slowdown';
/** What a goal with no published row says, whatever the file's reason (the reason is method, on /methodology). */
const GOAL_GAP = 'Too few finishes at this pace.';
/**
 * Method, source and coverage copy, which since October 16, 2026 lives on /methodology only. Checked in the course page's
 * own text (the hero, the deks, notes, callouts, bibs, totals and the at-a-glance sentences), not inside the shared chart
 * and research components it embeds.
 */
const METHOD = [
  [/sustained slowdown is at least|25% slower|5–20 km pace/i, 'the sustained-slowdown definition'], [/doi:|published (?:slowdown )?method|published definition/i, 'a method citation'],
  [/\bsupplied\b|smoothed|open-meteo|modell?ed|\bsource\b|data producer|independently verified|context only|not an adjustment/i, 'a source or measurement note'],
  [/weighted equally|\bpooled?\b|start delays|largely repeat|copy edition|not counted|at least 100 finishes|fewer than 100|checkpoint times|in the data\b|story data|\bscreen/i, 'a cohort or coverage note'],
  [/About this data|how (?:it|they) (?:is|are) measured|what the types mean/i, 'a method section or link'],
];
// November 20, 2026: one label only is skipped before the method patterns run, the tier word "Verified, weaker source"
// (T.TIER_WORDS.stamped_weaker_source, whole phrase, any case). The owner's rule (review m1) is that a weaker-source
// stamp always shows the words "weaker source", which the pattern for a source note would otherwise fail. No other label
// or word is skipped: "source" anywhere else, and "independently verified", still fail.
const TIER_PHRASE = new RegExp(T.TIER_WORDS.stamped_weaker_source.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
const ownWords = (text) => text.replace(TIER_PHRASE, '');
const OWN_COPY = /<(p|dl|span|h2|h3)\b[^>]*class="(?:hero-dek|course-hero-key|course-hero-standing|course-hero-sentence t-sentence|course-h2 course-hero-sentence|course-callout|course-hotcool|course-totals|course-h2|course-row-meta)"[^>]*>([\s\S]*?)<\/\1>/g;
const TRACK = { 'at-a-glance': 'chapter-1', 'finish-times': 'chapter-2', elevation: 'chapter-3', pacing: 'chapter-4', slowdown: 'chapter-5', goals: 'chapter-6', weather: 'chapter-7', plan: 'cta', 'other-courses': 'related' };

if (html) {
  assert.ok(fs.existsSync(path.join(OUT, 'courses.html')), `No export in ${OUT}: run npm run build first`);
  const { QUALIFYING_COURSE } = require(path.join(root, 'lib/tools/qualifying.ts'));
  const bandSlugs = new Set(paceBand.scopes.map((s) => s.slug));
  const projectorSlugs = new Set(projector.scopes.map((s) => s.slug));
  const weatherSlugs = new Set(weatherMatch.editions.map((e) => slugOf(e.city)));
  const planSlugs = new Set([...courseGoal.courses.map((c) => c.city), ...(courseGoal.screens.start_offset ?? []).map((e) => e.city), ...(courseGoal.screens.grid ?? []).map((e) => e.city),
    ...paceBand.scopes.flatMap((s) => (s.city ? [s.city] : []))].map(slugOf));
  const analysisCities = new Set(read('public/data/packs/ext_personalized_guide/summary.json').cities.map((c) => c.city));
  const N = require(path.join(root, 'lib/nuggets/index.ts'));
  const PLAN = require(path.join(root, 'lib/tools/plan-splits.ts'));
  const plainText = (text) => text.replace(/\*/g, '');
  /** Text as compared: textOf() puts a space where a tag closes, so none before punctuation. */
  const norm = (text) => text.replace(/\s+([.,:;!?’)])/g, '$1').replace(/\s+/g, ' ').trim();
  const said = (id, city) => { const n = N.getNugget(id, { city }); return plainText(N.textFor(n.guard ? n.headline : n.fallback, 'mi')); };
  const words = [];
  let factCount = 0, climbsCompared = 0;
  const instruments = [];

  // A course of the story data without a page (fewer than three counted editions and not a kept course) is not exported.
  // Since November 19, 2026 such a course may have a results page instead (Toronto Waterfront), which is checked below.
  for (const city of CITIES.filter((c) => !PAGES.includes(c) && !RESULTS.some((p) => p.label === c))) check(!fs.existsSync(path.join(OUT, 'courses', `${slugOf(city)}.html`)), `/courses/${slugOf(city)}`, 'exported, but the course has no page');

  // The pages that only list their editions (a kept course with no counted edition): the race as the H1, every edition
  // of the race with its tier in the site's words, the closing stack, and no figure of any kind: no <data>, no share, no
  // clock time, no link into a tool or an analysis for a course that has no result there.
  for (const city of LIST_CITIES) {
    const slug = slugOf(city);
    const where = `/courses/${slug}`;
    const file = path.join(OUT, 'courses', `${slug}.html`);
    if (!fs.existsSync(file)) { fail(where, 'not exported'); continue; }
    const full = fs.readFileSync(file, 'utf8');
    const body = markup(full);
    const main = /<main\b[\s\S]*<\/main>/.exec(body)?.[0] ?? '';
    const editions = LISTED.filter((e) => e.city === city).sort((a, b) => a.year - b.year);
    const named = cohort.editions.filter((e) => e.city === city && e.race).sort((a, b) => a.year - b.year).at(-1);
    const race = ((named && named.race) || `${city} Marathon`).replace(/^PZU\s+/, '').replace(/^Washington Marathon$/, NAMES.noun(NAMES.MCM));
    const h1 = [...body.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)];
    check(h1.length === 1 && innerText(h1[0][1]) === race, where, `the H1 is not the race name "${race}"`);
    for (const m of body.matchAll(/<(h[1-6])\b[^>]*>([\s\S]*?)<\/\1>/g)) check(textOf(m[2]).length > 0, where, `an empty <${m[1]}>`);
    // Its one kind of figure (since November 19, 2026): each edition's recorded results, against the race file. Since
    // December 19, 2026 the top also prints their sum once (rr.total: a neutral count of what the page holds, recounted
    // here from the same race file; the site-ten review, round 1).
    const listFacts = { raceFile: raceFileOf(slug) };
    const listData = [...main.matchAll(/<data\b([^>]*)>([\s\S]*?)<\/data>/g)];
    const listTotal = editions.reduce((a, e) => a + resolve(`rr@${e.year}`, listFacts), 0);
    for (const m of listData) {
      const k = attr(m[1], 'data-k') ?? '';
      const expected = /^rr@\d{4}$/.test(k) ? resolve(k, listFacts) : k === 'rr.total' ? listTotal : undefined;
      check(expected !== undefined && attr(m[1], 'value') === String(expected) && innerText(m[2]) === F.count(expected), where, `figure ${k} "${innerText(m[2])}" is not an edition's recorded results${k === 'rr.total' ? ' summed' : ''}`);
      factCount += 1;
    }
    check(listData.length === editions.length + 1 && listData.filter((m) => attr(m[1], 'data-k') === 'rr.total').length === 1, where, `${listData.length} recorded-results figures for ${editions.length} editions and their one total`);
    // The top (December 19, 2026): the course page's own skeleton (the way back, the H1, the line of what there is),
    // one door to the courses that have figures, no chapter kicker and no next-chapter card.
    {
      const top = /<section class="night[\s\S]*?<\/section>/.exec(body)?.[0] ?? '';
      check(/^<section class="night course-top is-plain is-list"/.test(top) && /<a class="course-back" href="\/courses">/.test(top), where, 'the top is not the course page\'s own, with its way back to /courses');
      // 2026-12-23 (the site-ten review, round 4): the order and the commas of every course page's line.
      // 2026-12-23 (round 5): the recorded results are the page's figure, so the line counts the editions alone; the finishing
      // pass: it opens on its count, so "One" is a capital, and a page of one edition heads its table with the year.
      { const title = textOf(/<h2\b[^>]*>([\s\S]*?)<\/h2>/.exec(sectionOf(body, 'editions') ?? '')?.[1] ?? '');
        check(editions.length === 1 ? title === `The ${editions[0].year} edition` : /, edition by edition$/.test(title), where, `the table is headed "${title}"`); }
      const wantLine = `${editions.length === 1 ? 'One edition' : `${editions.length} editions`}, ${editions.length > 1 ? `${editions[0].year}–${editions.at(-1).year}` : editions[0].year}`;
      const line = textOf(/<p class="hero-dek">([\s\S]*?)<\/p>/.exec(top)?.[1] ?? '').replace(/\u00a0/g, ' ');
      check(line === wantLine, where, `the top's line "${line}" is not "${wantLine}"`);
      const doors = [...top.matchAll(/<a\b([^>]*class="btn[^"]*"[^>]*)>([\s\S]*?)<\/a>/g)].map((m) => [attr(m[1], 'href'), textOf(m[2])]);
      check(JSON.stringify(doors) === '[["/runners","Find a runner’s results"],["/courses","Courses with pacing figures"]]', where, `the top's doors are ${JSON.stringify(doors)}`);
      check(norm(textOf(/<div class="course-hero-figure">([\s\S]*?)<\/div>/.exec(top)?.[1] ?? '')) === `${F.count(listTotal)} recorded results`, where, 'the top does not lead with the recorded results');
      check(!/reading-crumbs|t-kicker/.test(top) && !/class="chapter-next/.test(main) && !/data-reading/.test(body), where, 'a chapter kicker, a next-chapter card or the reading bar on a course with no figures');
    }
    // Each row: the year, then the edition's labels as the shared component draws them (their texts in order, the tier's
    // code on its label, each a link to the definitions).
    const labelsOf = (cell) => [...cell.matchAll(/<(?:a|span)\b([^>]*class="tier-(?:badge|chip)[^"]*"[^>]*)>([\s\S]*?)<\/(?:a|span)>/g)].map((m) => ({ text: textOf(m[2]), tier: attr(m[1], 'data-tier'), href: attr(m[1], 'href') }));
    // Since November 20, 2026 (lead decision D48) a label true of most rows is said once in the table's key.
    const listKey = tableKey(editions.map((e) => ({ year: e.year, tier: e.tier, split: e.split, gun: e.timing === 'gun' })));
    check(norm(textOf(keyText(sectionOf(body, 'editions') ?? '') ?? '')) === norm(listKey.text), where, `the edition table's key "${textOf(keyText(sectionOf(body, 'editions') ?? '') ?? '')}" is not "${listKey.text}"`);
    const keepOf = (e) => new Set(listKey.labels({ year: e.year, tier: e.tier, split: e.split, gun: e.timing === 'gun' }));
    const rows = [...withStatus(where, sectionOf(body, 'editions') ?? '', editions.some((e) => keepOf(e).size > 0)).matchAll(/<tr\b[^>]*><th scope="row">(\d{4})<\/th><td\b[^>]*>([\s\S]*?)<\/td>(?:<td\b[^>]*>[\s\S]*?<\/td>)?<\/tr>/g)].map((m) => [Number(m[1]), labelsOf(m[2])]);
    // 2026-12-23 (the finishing pass): newest year first, as every results page lists its editions (until then oldest first).
    check(JSON.stringify(rows.map(([year, labels]) => [year, labels.map((l) => l.text)])) === JSON.stringify([...editions].reverse().map((e) => [e.year, tierTexts(e, e.timing).filter((w) => keepOf(e).has(w))])), where,
      `the editions listed ${JSON.stringify(rows.map(([year, labels]) => [year, labels.map((l) => l.text)]))} are not the race's editions with their tier labels`);
    check(rows.every(([, labels]) => labels.every((l) => l.href === T.TIER_ANCHOR)), where, 'a tier label does not link to its definition');
    // A row that still shows its tier label carries the edition's tier code on it (restored November 20, 2026).
    for (const e of editions) {
      const shown = rows.find(([year]) => year === e.year)?.[1] ?? [];
      const want = tierTexts(e, e.timing).filter((w) => keepOf(e).has(w));
      if (want[0] === T.tierWords(e.tier, e.weaker)) check(shown[0]?.tier === e.tier, where, `the ${e.year} row's tier label carries ${shown[0]?.tier}, not ${e.tier}`);
    }
    checkKeyLabels(where, keyText(sectionOf(body, 'editions') ?? ''), listKey);
    // No number but the years and how many editions there are: nothing the page itself says is a share, a count of
    // finishes or a time. The page's own text is its hero (without the chapter crumbs, which carry the chapter's
    // number) and its editions section; the closing stack belongs to the chapter.
    const ownText = textOf(((/<section class="night[\s\S]*?<\/section>/.exec(body)?.[0] ?? '').replace(/<div class="reading-crumbs[\s\S]*?<\/div>/, '')).replace(/<data\b[\s\S]*?<\/data>/g, '') + (sectionOf(body, 'editions') ?? '').replace(/<data\b[\s\S]*?<\/data>/g, ''));
    const numbers = ownText.match(/\d[\d,.:]*%?/g) ?? [];
    const years = new Set(editions.map((e) => String(e.year)));
    check(numbers.every((n) => years.has(n) || n === String(editions.length)), where, `a number that is not one of the race's years: ${numbers.filter((n) => !years.has(n) && n !== String(editions.length)).join(', ')}`);
    // (The one total of recorded results is a <data> figure, checked above, and so is outside this text.)
    check(ownText.includes(race) && numbers.length >= editions.length, where, 'the page\'s own text does not name the race and each edition\'s year');
    check(/<p class="course-list-note">No pacing figures for this race\.<\/p>/.test(body), where, 'the page does not say that it has no pacing figures');
    check(sectionStart(body, 'other-courses') >= 0 && /data-track-section="hero"/.test(body), where, 'the hero or the closing stack is missing');
    for (const id of ['at-a-glance', 'finish-times', 'elevation', 'pacing', 'slowdown', 'goals', 'weather']) check(sectionStart(body, id) < 0, where, `section #${id} on a page with no counted edition`);
    const hrefs = [...main.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map((m) => decode(m[1]));
    for (const href of hrefs) {
      if (/^(https?:|mailto:|#)/.test(href)) continue;
      const url = new URL(href, 'https://splithappens.run');
      check(exported(url.pathname), where, `${href} is not an exported page`);
      check(!url.searchParams.has('course') && !url.searchParams.has('race'), where, `${href} opens a tool or an analysis on a course with no result`);
    }
    const rank = RANK.exec(textOf(main));
    check(!rank, where, `rank word "${rank && rank[0]}"`);
    for (const [pattern, label] of BANNED) check(!pattern.test(textOf(main)), where, `${label} on the page`);
    for (const [pattern, label] of METHOD) for (const m of main.matchAll(OWN_COPY)) check(!pattern.test(ownWords(textOf(m[2]))), where, `${label} in the page's own copy`);
    const types = [...full.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap((m) => [].concat(JSON.parse(m[1])).map((x) => x['@type']));
    check(JSON.stringify(types) === '["BreadcrumbList"]', where, `structured data ${types}`);
  }

  for (const city of PAGE_CITIES) {
    const f = facts.get(city);
    const slug = slugOf(city);
    const where = `/courses/${slug}`;
    const file = path.join(OUT, 'courses', `${slug}.html`);
    if (!fs.existsSync(file)) { fail(where, 'not exported'); continue; }
    const full = fs.readFileSync(file, 'utf8');
    const body = markup(full);
    const main = /<main\b[\s\S]*<\/main>/.exec(body)?.[0] ?? '';
    const visible = textOf(main);
    words.push([slug, visible.split(/\s+/).length]);

    // Headings: one H1, the race name; no empty heading anywhere.
    const h1 = [...body.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)];
    check(h1.length === 1, where, `${h1.length} H1 elements`);
    if (h1.length) check(innerText(h1[0][1]) === f.race, where, `H1 "${innerText(h1[0][1])}" is not the race name "${f.race}"`);
    for (const m of body.matchAll(/<(h[1-6])\b[^>]*>([\s\S]*?)<\/\1>/g)) check(textOf(m[2]).length > 0, where, `an empty <${m[1]}>`);

    // Sections: present exactly when the data gives them something to show (no heading over an empty chart), each with
    // its generic tracking id. The glance shows the rows whose guards hold (at most three, in order); with none it is
    // left out, and the page opens on its first difference.
    const GLANCE = ['course.start', 'course.late', 'course.signature'];
    // The start row stays out where #elevation's biggest climb is the same first 5K (one 5K, one climb said).
    const climbNugget = N.getNugget('course.climb', { city });
    const climbFirst = climbNugget.guard && Number(climbNugget.values.section) === 0;
    let glanceIds = GLANCE.filter((id) => { const n = N.getNugget(id, { city }); return n.guard && !!n.figure && (id !== 'course.start' || (!!f.route && !climbFirst)); });
    // The signature row stays out beside a row about the same stretch: the first 5K beside the start row, a section next
    // to the slowest 5K beside the late row.
    const sigAt = f.s.signature_section ? courses.sections.indexOf(f.s.signature_section) : -1, slowAt = f.s.slowest_section ? courses.sections.indexOf(f.s.slowest_section) : -1;
    if (glanceIds.includes('course.signature') && glanceIds.includes('course.late') && Math.abs(sigAt - slowAt) <= 1) glanceIds = glanceIds.filter((id) => id !== 'course.signature');
    // 2026-12-23 (the finishing pass): the start row stands only beside a pace curve of another stretch, never alone (Sydney's
    // section was one small unlabelled sparkline, of the descent the hero's profile already shows).
    if (glanceIds.includes('course.start')) {
      const curves = glanceIds.filter((id) => id !== 'course.start'), others = curves.filter((id) => id !== 'course.signature' || sigAt !== 0);
      glanceIds = others.length ? ['course.start', ...others] : curves;
    }
    const goalsShown = !!f.ctx && f.ctx.editions >= courseGoal.min_editions;
    // The race mornings show only as the warmest/coolest contrast (5 °C or more) over three or more of them.
    const pairGap = f.hotCool ? Math.round((f.hotCool.hot.temp - f.hotCool.cool.temp) * 10) / 10 : null;
    // #weather also needs its sentence's pair (course.weather's guard): a span of temperatures is no finding (round 6).
    const weatherShown = pairGap !== null && pairGap >= courses.weather.pairs.min_gap_c && f.weather.length >= 3 && N.getNugget('course.weather', { city }).guard;
    // #elevation: a route whose profile is sound, with a climb its heading can name (a flat course's beat only said no
    // 5K climbs much; its climb is the hero's; critic round 4).
    const elevationShown = !!f.route && !f.wet && climbNugget.guard;
    // 2026-12-23 (the finishing pass): nor where the supplied route and the corrected profile the hero draws are more than a fifth
    // apart on the climb the heading would name, both read every 0.5 km (Madrid: 272 ft against 189); its climbs by 5K are not printed either.
    const own = terrainFile?.courses.find((c) => c.slug === slug)?.strip ?? null;
    let parts = false;
    if (own && f.route && f.terrain) {
      const g = f.terrain.map((x) => x.gain_m), i = g.indexOf(Math.max(...g));
      const next = [i - 1, i + 1].filter((j) => g[j] !== undefined).sort((a, b) => g[b] - g[a])[0], pair = g[next] >= 0.9 * g[i];
      const a = Math.min(i, pair ? next : i) * 5, b = Math.min(42.195, Math.max(i, pair ? next : i) * 5 + 5), n = Math.round((b - a) / 0.5);
      const climbs = [[f.route.elevation_m, f.route.elevation_step_km, f.route.distance_km], [own.m, own.step_km, 42.195]].map(([m, step, len]) => {
        const at = (km) => { const t = Math.min(m.length - 1, (km * len) / 42.195 / step), k = Math.floor(t); return m[k] + ((m[k + 1] ?? m[k]) - m[k]) * (t - k); };
        return Array.from({ length: n }, (_, k) => Math.max(0, at(a + ((b - a) * (k + 1)) / n) - at(a + ((b - a) * k) / n))).reduce((x, y) => x + y, 0);
      });
      parts = Math.abs(climbs[0] - climbs[1]) > 0.2 * climbs[1];
    }
    check(!parts || !climbNugget.guard, where, 'the elevation heading names a climb the hero\'s profile does not show');
    if (parts) check(!/data-k="t\.(?:gain|loss)@/.test(main), where, 'a climb by 5K from a supplied route that parts from the hero\'s profile');
    // 2026-12-24: one net change for one 5K, on every course: the start row's (compared with the planner's above) and the
    // planner's ground. The 5K table gives the climb alone, and its climbs are the hills page's own, printed alike in both units.
    {
      const table = /id="numbers-sections-caption"[\s\S]*?<\/table>/.exec(main)?.[0] ?? '';
      const heads = [...table.matchAll(/<th\b[^>]*scope="col"[^>]*>([\s\S]*?)<\/th>/g)].map((m) => norm(textOf(m[1])));
      const climbs = f.terrain && !f.wet && !parts;
      check(!table ? !climbs : heads.join('|') === ['Section', ...(climbs ? ['Climb'] : []), 'Pace vs. avg.'].join('|'), where, `the 5K table's columns: ${heads.join(', ')}`);
      const file = guide.cities.find((c) => c.city === city)?.file;
      const pack = climbs && file && HILLS.has(city) ? read(`public/data/packs/ext_personalized_guide/tables/${file}`).terrain : null;
      if (pack) f.terrain.forEach((x, i) => {
        const hill = pack.find((t) => Math.abs(t.end - x.end_km) < 0.001)?.gain;
        for (const per of [0.3048, 1]) check(Math.round(hill / per) === Math.round(x.gain_m / per), where, `5K ${i + 1} climbs ${Math.round(x.gain_m / per)} ${per === 1 ? 'm' : 'ft'} here and ${Math.round(hill / per)} on the hills page`);
        climbsCompared += 1;
      });
    }
    const want = {
      'at-a-glance': glanceIds.length > 0, 'finish-times': f.cells.length >= 3 && N.getNugget('course.times', { city }).guard, elevation: elevationShown, pacing: !!f.types,
      goals: goalsShown, weather: weatherShown,
    };
    const hero = /<section class="night[\s\S]*?<\/section>/.exec(body)?.[0] ?? '';
    for (const id of SECTIONS) {
      if (IN_HERO.has(id)) {
        // The hero's action row, marked as the page's call to action, holding the planner for this course.
        const row = new RegExp(`<div id="${id}"[^>]*>[\\s\\S]*?</div>`).exec(hero)?.[0] ?? '';
        check(new RegExp(`^<div id="${id}"[^>]*data-track-section="${TRACK[id]}"`).test(row) && row.includes(`href="/tools/plan?course=${slug}"`), where, `#${id} is not the hero's planner, marked ${TRACK[id]}`);
        check(sectionStart(body, id) < 0, where, `#${id} is a section of its own again`);
        continue;
      }
      // 2026-12-23 (the site-ten review, round 5): with no route instrument the medians are the hero's own picture, as a results page's are.
      if (id === 'finish-times' && want[id] && !hero.includes('<figure class="cinst')) {
        check(new RegExp(`<div id="${id}"[^>]*data-track-section="${TRACK[id]}"[^>]*><h2 `).test(hero) && sectionStart(body, id) < 0, where, '#finish-times is not in the hero of a course with no instrument, or also a section');
        continue;
      }
      const present = sectionStart(body, id) >= 0;
      check(present === (want[id] ?? true), where, `section #${id} ${present ? 'present' : 'missing'}`);
      const fragment = present ? sectionOf(body, id) : null;
      if (fragment && TRACK[id]) check(new RegExp(`^<section[^>]*data-track-section="${TRACK[id]}"`).test(fragment), where, `#${id} is not marked ${TRACK[id]}`);
      if (fragment && !FOOT.has(id)) check(/<h2\b/.test(fragment), where, `#${id} has no H2`);
    }
    // The foot (2026-12-22 (the site-ten review, round 2): until then the next chapter's card, which sent a reader comparing races into a
    // chapter on weather): the courses paced most like this one, each door named and, since 2026-12-22
    // (round 3: its share of sustained slowdowns was another measure than the one the heading names), wearing its line of
    // pace by section over this course's own, both recounted from courses.json; the courses are recounted from the
    // nine-section fingerprints, then the strip every page ends on, its way back "All courses". No chapter card on a course page.
    {
      const foot = sectionOf(body, 'other-courses') ?? '';
      const self = courses.courses.find((c) => c.city === city);
      const near = self?.deviation?.length === 9 ? courses.courses.filter((c) => c.city !== city && PAGE_CITIES.includes(c.city) && c.deviation?.length === 9 && c.editions >= 5)
        .map((c) => ({ c, d: Math.hypot(...c.deviation.map((v, i) => v - self.deviation[i])) })).sort((a, b) => a.d - b.d || a.c.city.localeCompare(b.c.city)).slice(0, 3).map((x) => x.c) : [];
      const doors = [...foot.matchAll(/<a\b([^>]*class="course-door"[^>]*)>([\s\S]*?)<\/a>/g)].map((m) => [attr(m[1], 'href'), textOf(m[2])]);
      const wantDoors = [...near.map((c) => [`/courses/${slugOf(c.city)}`, NAMES.display(c.city)])];
      {
        const all = [self, ...near].flatMap((c) => c?.curve ?? []), lo = Math.min(...all), hi = Math.max(...all);
        const pathOf = (c) => c.curve.map((v, i) => `${i ? 'L' : 'M'}${(2 + (i / 8) * 108).toFixed(1)} ${(2 + ((hi - v) / Math.max(1, hi - lo)) * 32).toFixed(1)}`).join('');
        const drawn = [...foot.matchAll(/<svg class="door-shape"[^>]*>([\s\S]*?)<\/svg>/g)].map((m) => [...m[1].matchAll(/ d="([^"]+)"/g)].map((d) => d[1]));
        check(JSON.stringify(drawn) === JSON.stringify(near.map((c) => [pathOf(self), pathOf(c)])), where, 'the doors\' pace lines are not the courses\' own, over this course\'s');
        check(!near.length || textOf(foot).includes(`In grey, ${NAMES.the(city)}.`), where, 'the doors\' grey line is not named');
      }
      check(JSON.stringify(doors) === JSON.stringify(wantDoors), where, `the foot's doors ${JSON.stringify(doors)} are not ${JSON.stringify(wantDoors)}`);
      check(/<a\b[^>]*href="\/courses"[^>]*class="chapter-prev"|<a\b[^>]*class="chapter-prev"[^>]*href="\/courses"/.test(foot), where, 'the foot has no way back to every course');
      // The strip's own way back is a `chapter-end-links` line (EndStrip, December 22, 2026); the stack and its card are the whole class names.
      check((foot.match(/<h2\b/g) ?? []).length === (near.length ? 1 : 0) && !/class="chapter-(?:end|next)[" ]/.test(main), where, 'the foot has a heading over no course, or a chapter card');
    }
    {
    }
    check(/data-track-section="hero"/.test(body), where, 'the hero is not marked');
    // Each finding is its nugget's sentence, word for word (the default miles view), so a page says only what its
    // recount allows (scripts/nuggets/courses.cjs).
    const h2 = (id) => { const m = new RegExp(`<h2 id="${id}-title"[^>]*>([\\s\\S]*?)<\\/h2>`).exec(body); return m ? textOf(m[1]) : null; };
    for (const [id, nugget] of [['finish-times', 'course.times'], ['elevation', 'course.climb'], ['pacing', 'course.types'], ['slowdown', 'course.among'], ['goals', 'course.goal'], ['weather', 'course.weather']]) {
      if (sectionStart(body, id) < 0 && !(id === 'finish-times' && want[id])) continue;
      check(norm(h2(id) ?? '') === norm(said(nugget, city)), where, `#${id}'s finding "${h2(id)}" is not ${nugget}'s "${said(nugget, city)}"`);
    }
    // The hero's sentence is how far the share ran edition by edition (course.slowdown), shown only when its guard holds;
    // the year strip opens on the edition it accents. Where the course sits among the others is #slowdown's H2.
    // 2026-12-23 (the site-ten review, round 4): with its strip it is a second row of #slowdown, under a heading of its own (h3).
    const heroSentence = textOf(/<(p|h3) class="(?:course-h2 )?course-hero-sentence[^"]*"[^>]*>([\s\S]*?)<\/\1>/.exec(body)?.[2] ?? '');
    const range = N.getNugget('course.slowdown', { city });
    if (range.guard) check(norm(heroSentence) === norm(said('course.slowdown', city)), where, `the hero's sentence "${heroSentence}" is not course.slowdown's`);
    else check(!/class="(?:course-h2 )?course-hero-sentence/.test(body), where, `the hero shows course.slowdown's fallback "${heroSentence}"`);
    const heroFigure = N.getNugget('course.slowdown', { city }).figure;
    const shownFigure = innerText(/<span class="big-number[^"]*"><span aria-hidden="true">([\s\S]*?)<\/span><span class="sr-only">/.exec(/<section class="night[\s\S]*?<\/section>/.exec(body)?.[0] ?? '')?.[1] ?? '');
    check(heroFigure && shownFigure === `${heroFigure.value}${heroFigure.unit}` && shownFigure === F.pct0(f.s.slowdown), where, `the hero figure "${shownFigure}" is not the course's share in whole percent (${F.pct0(f.s.slowdown)})`);
    check((sectionOf(body, 'slowdown') ?? '').includes('<div class="course-second course-years"><h3 ') === (range.guard && f.cells.length >= 3), where, 'the edition strip is not a second row of #slowdown exactly where it has its sentence');
    // 2026-12-23 (the site-ten review, round 4): the line of medians draws what its sentence says. A trend has the averages
    // of its first and last three editions as two bars, each printed with its time, the last in signal; every other line has
    // none. No edition is orange but the one the sentence accents. The bars are read back off the plot against its own
    // labelled gridlines, and the two printed times are as many minutes apart as the sentence says.
    if (want['finish-times']) {
      const line = sectionOf(body, 'finish-times') ?? hero, v = N.getNugget('course.times', { city }).values;
      // Editions a sentence never names: the policy's list and the suspected copies, as scripts/nuggets/courses.cjs reads them.
      const heldYears = new Set([...policyKeys, ...(read('public/data/insights/manifest.json').duplicate_edition_screen ?? []).map((e) => key(e.city, e.year))]);
      const drawnBars = [...line.matchAll(/<rect class="average-bar (m-\w+)" data-years="(\d+)-(\d+)"[^>]*? y="([\d.]+)%"/g)].map((m) => ({ tone: m[1], from: Number(m[2]), to: Number(m[3]), y: Number(m[4]) }));
      const kept = f.cells.filter((c) => !heldYears.has(key(city, c.year))), mean = (xs) => xs.reduce((a, c) => a + c.median_s, 0) / xs.length;
      const sets = kept.length >= 6 && Math.abs(mean(kept.slice(-3)) - mean(kept.slice(0, 3))) >= 300 ? [kept.slice(0, 3), kept.slice(-3)] : [];
      check(JSON.stringify(drawnBars.map((b) => [b.tone, b.from, b.to])) === JSON.stringify(sets.map((s, i) => [i ? 'm-signal' : 'm-ink', s[0].year, s[2].year])), where, `the averages drawn ${JSON.stringify(drawnBars)} are not the first and last three editions'`);
      const grid = [...line.matchAll(/<text class="tick grid-label[^"]*" x="0" y="([\d.]+)%"[^>]*>(\d):(\d\d)<\/text>/g)].map((m) => [Number(m[1]), Number(m[2]) * 3600 + Number(m[3]) * 60]);
      if (sets.length) {
        check(grid.length >= 2, where, 'the averages have no labelled scale to be read on');
        const [a, b] = [grid[0], grid[grid.length - 1]];
        drawnBars.forEach((bar, i) => check(Math.abs(a[1] + ((bar.y - a[0]) * (b[1] - a[1])) / (b[0] - a[0]) - mean(sets[i] ?? [])) < 5, where, `the average bar ${bar.from}-${bar.to} is not at ${Math.round(mean(sets[i] ?? []))} s`));
        const printed = sets.map((s) => { const m = Math.floor(mean(s) / 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; });
        const text = textOf(line);
        check(text.includes(`First three: ${printed[0]}`) && text.includes(`Last three: ${printed[1]}`), where, `the averages are not printed as ${printed.join(' and ')}`);
        const min = (t) => Number(t.split(':')[0]) * 60 + Number(t.split(':')[1]);
        check(new RegExp(`got ${Math.abs(min(printed[1]) - min(printed[0]))} minutes ${min(printed[1]) < min(printed[0]) ? 'quicker' : 'slower'}`).test(text), where, `the sentence and its two averages (${printed.join(', ')}) do not add up`);
      }
      const orange = [...line.matchAll(/<circle class="m-signal/g)].length;
      check(orange === (Number.isFinite(v.accent_year) ? 1 : 0), where, `${orange} orange editions under a sentence that accents ${v.accent_year}`);
      check(!/gap-tick/.test(line + (sectionOf(body, 'slowdown') ?? '')), where, 'an unexplained tick on a year with no edition');
    }
    // The figure averages the editions' shares, so its words name the average edition (course.slowdown's key), never a
    // share pooled over every finish.
    const heroKey = norm(textOf(/<p class="course-hero-key"[^>]*>([\s\S]*?)<\/p>/.exec(body)?.[1] ?? ''));
    const averaged = f.cells.length === 1 ? new RegExp(`^of finishes in ${f.cells[0].year} had`) : f.cells.length === 2 ? /averaged over its two years,/ : /in an average year/;
    check(heroKey === norm(N.getNugget('course.slowdown', { city }).key) && averaged.test(heroKey), where, `the hero figure's words "${heroKey}" do not name what the figure averages`);
    // Where that share sits, one line under it (2026-12-22 (the site-ten review, round 2)), only under its own guard.
    const standing = N.getNugget('course.standing', { city });
    const standingLine = /<p class="course-hero-standing">([\s\S]*?)<\/p>/.exec(body)?.[1] ?? null;
    check(standing.guard ? standingLine !== null && norm(textOf(standingLine)) === norm(said('course.standing', city)) : standingLine === null, where, `the hero's comparison "${standingLine}" under a guard that ${standing.guard ? 'holds' : 'fails'}`);
    const glanceKeys = [...main.matchAll(/<span class="glance-key">([\s\S]*?)<\/span>/g)].map((m) => norm(textOf(m[1])));
    // One row is the section's finding: its sentence is the H2 and no key repeats it. Two or three each carry their key.
    if (glanceIds.length === 1) {
      check(norm(h2('at-a-glance') ?? '') === norm(said(glanceIds[0], city)) && glanceKeys.length === 0, where, `the one glance row ${glanceIds[0]}: the H2 "${h2('at-a-glance')}" is not its sentence, or a key repeats it`);
    } else {
      for (const id of GLANCE) {
        const n = N.getNugget(id, { city });
        const shown = glanceIds.includes(id);
        check(glanceKeys.includes(n.key) === shown, where, `glance row ${id}: ${shown ? 'missing' : 'shown without its guard'} ("${n.key}")`);
      }
      check(glanceKeys.length === glanceIds.length, where, `${glanceKeys.length} glance rows for ${glanceIds.length} guards`);
    }
    // A row's figure is a reading, never a section's name.
    // 2026-12-22 (the site-ten review, round 3): the course page and the planner print one first 5K. Boston's page said 238 ft (the supplied route)
    // and its planner's 5K row −235 ft (the corrected profile); both read the corrected profile at 5.000 km now, and the
    // two printed values are compared. 2026-12-24: on every course, not only one with a corrected profile: the start row reads the
    // profile the page's top draws, at 5.000 km of the marathon distance.
    {
      const n = N.getNugget('course.start', { city }), corrected = terrainFile?.courses.find((c) => c.slug === slug)?.strip;
      const strip = corrected ?? (f.route && !f.wet ? { m: f.route.elevation_m, step_km: (f.route.elevation_step_km * 42.195) / f.route.distance_km } : null);
      const glance = textOf(sectionOf(body, 'at-a-glance') ?? '');
      if (n.guard && strip && glanceIds.includes('course.start')) {
        const planner = PLAN.netLabel(PLAN.groundNet(strip, 0, 5), 'mi'), way = planner.startsWith('−') ? 'lower' : 'higher', far = planner.replace(/^[−+]/, '');
        check(glance.replace(/\u00a0/g, ' ').includes(far) && glance.includes(way), where, `the first 5K is ${planner} on ${corrected ? 'the planner' : 'the profile the page draws'}, not on the page: "${glance.slice(0, 120)}"`);
      }
    }
    for (const m of (sectionOf(body, 'at-a-glance') ?? '').matchAll(/<span class="glance-figure">([\s\S]*?)<\/span><\/span><\/span>/g)) check(!/\d+–\d+K|K–finish/.test(textOf(m[1])), where, `a glance figure names a section: "${textOf(m[1])}"`);
    const tracked = [...body.matchAll(/data-track-section="([^"]+)"/g)].map((m) => m[1]);
    check(new Set(tracked).size === tracked.length, where, `a section id repeats: ${tracked}`);

    // Every printed figure against its file.
    const seen = new Set();
    for (const m of main.matchAll(/<data\b([^>]*)>([\s\S]*?)<\/data>/g)) {
      const dataKey = attr(m[1], 'data-k');
      const value = attr(m[1], 'value');
      const shown = innerText(m[2]);
      factCount += 1;
      seen.add(dataKey);
      const kind = dataKey && kindOf(dataKey);
      const expected = kind ? resolve(dataKey, f) : undefined;
      if (!kind || expected === undefined || expected === null) { fail(where, `figure "${shown}" has an unknown key ${dataKey}`); continue; }
      check(value === String(expected), where, `${dataKey}: value ${value}, file ${expected}`);
      check(shown === F[kind](expected), where, `${dataKey}: shows "${shown}", expected "${F[kind](expected)}"`);
      if (/@(\d{4})$/.test(dataKey)) check(!isCopy(city, Number(dataKey.split('@')[1])), where, `${dataKey}: a copy edition printed with a number`);
    }
    for (const c of f.cells) for (const k of ['n', 'median', 'sd']) check(seen.has(`${k}@${c.year}`), where, `the ${c.year} row lacks ${k}`);
    for (const w of f.weather) for (const k of ['w.temp', 'w.dew', 'w.rh', 'w.wind']) check(seen.has(`${k}@${w.year}`), where, `the ${w.year} weather row lacks ${k}`);
    for (const [g, row] of f.goalRows) if (row && f.ctx && f.ctx.editions >= courseGoal.min_editions) check(seen.has(`g.n@${g}`) && seen.has(`g.sd@${g}`) && seen.has(`g.p50@${g}`), where, `goal ${g}: the row is not printed`);
    if (f.terrain && f.route && !f.wet && !parts) for (let i = 0; i < 9; i += 1) check(seen.has(`t.gain@${i}`), where, `section ${i} of the route is not printed`);
    for (const k of ['slowdown', 'block10', 'after20', 'median', ...(f.route && !f.wet ? [f.terrain ? 'route.gain' : 'geo.gain'] : [])]) check(seen.has(k), where, `${k} is not printed`);
    // A profile under water prints no climb, descent or net anywhere on the page.
    if (f.wet) check(![...seen].some((k) => /^(?:t\.(?:gain|loss|net)@|(?:route|geo|cg)\.(?:gain|loss))/.test(k)), where, 'a climb from a profile that reads the water under a bridge is printed');
    // One climb, everywhere on the page: every printed whole-route climb total is the same figure from the same key.
    const climbs = [...main.matchAll(/<data\b([^>]*)>/g)].map((m) => ({ k: attr(m[1], 'data-k'), v: attr(m[1], 'value') })).filter((d) => /^(?:geo|route|cg)\.gain$/.test(d.k ?? ''));
    check(new Set(climbs.map((d) => `${d.k}=${d.v}`)).size <= 1, where, `the page prints more than one whole-route climb: ${[...new Set(climbs.map((d) => `${d.k}=${d.v}`))].join(', ')}`);

    // Table cells hold figures, a dash or plain words; never another number.
    for (const table of main.matchAll(/<table class="[^"]*course-table[^"]*">([\s\S]*?)<\/table>/g)) {
      for (const td of table[1].matchAll(/<td\b([^>]*)>([\s\S]*?)<\/td>/g)) {
        const rest = innerText(td[2].replace(/<data\b[\s\S]*?<\/data>/g, ''));
        check(!/\d/.test(rest), where, `a table cell prints "${rest}" outside a checked figure`);
      }
    }
    // A goal with no published row says so in plain words, and only where the file has no row for it.
    for (const m of main.matchAll(/<td\b[^>]*class="course-reason"[^>]*data-goal="(\d+)"[^>]*>([\s\S]*?)<\/td>/g)) {
      check(!f.goalRows.get(Number(m[1])) && innerText(m[2]) === GOAL_GAP, where, `goal ${m[1]}: "${innerText(m[2])}" over a goal the file ${f.goalRows.get(Number(m[1])) ? 'has a row for' : 'has no row for'}`);
    }

    // The term is linked to its definition on /methodology at its first use, never defined or cited here.
    check(/sustained slowdown/i.test(visible), where, 'never says sustained slowdown');
    const firstUse = main.search(/sustained slowdown/i);
    const linked = new RegExp(`<a\\b[^>]*href="${SLOWDOWN_HREF}"[^>]*>sustained slowdown</a>`).exec(main);
    check(linked && main.slice(linked.index).search(/sustained slowdown/i) + linked.index === firstUse, where, `the first "sustained slowdown" is not linked to ${SLOWDOWN_HREF}`);
    check(!visible.includes(DOI) && !main.includes(DOI_URL) && !/at least 5 km after 20 km/.test(visible), where, 'the definition or its DOI is on the page');

    // The page's own text carries findings only: no method, source or coverage copy, and no "About this data".
    for (const copy of [...[...main.matchAll(OWN_COPY)].map((m) => m[2]), /<div class="course-glance">([\s\S]*?)<\/div>/.exec(main)?.[1] ?? ''].map(textOf)) {
      for (const [pattern, label] of METHOD) { const hit = pattern.exec(copy); check(!hit, where, `${label} ("${hit && hit[0]}"): ${copy.slice(0, 140)}`); }
    }
    check(!/About this data/i.test(visible) && sectionStart(body, 'data') < 0, where, 'an "About this data" section');

    const head = /<head\b[\s\S]*?<\/head>/.exec(full)?.[0] ?? '';
    // The course total is named with the editions that make it up (Amsterdam: 13 with 2023's 14 finishes, not the 12 with a
    // row): a paragraph, list item or stat list that prints it prints no other edition count or year list. The description too.
    const countedYears = f.counted.years.join(',');
    for (const m of main.matchAll(/<(p|li|dl)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
      if (!m[2].includes('data-k="finishes"')) continue;
      for (const d of m[2].matchAll(/<data\b([^>]*)>/g)) {
        const k = attr(d[1], 'data-k'), v = attr(d[1], 'value');
        if (k === 'editions' || k === 'counted.editions') check(Number(v) === f.counted.editions, where, `the course total of ${F.count(f.s.finishes)} finishes is printed with ${v} editions; ${f.counted.editions} make it up: ${textOf(m[2]).slice(0, 120)}`);
        if (k === 'years' || k === 'counted.years') check(v === countedYears, where, `the course total is printed with the years ${v}; ${countedYears} make it up`);
      }
    }
    const description = decode(/<meta name="description" content="([^"]*)"/.exec(head)?.[1] ?? '');
    const across = /across ([\d,]+) editions(?: \((\d{4})–(\d{4})\))?/.exec(description), inIts = /in its (\d{4}) edition/.exec(description);
    check(description.includes(`${F.count(f.s.finishes)} `), where, `the description does not print the course total: ${description}`);
    if (across) check(Number(across[1].replace(/,/g, '')) === f.counted.editions && (!across[2] || (Number(across[2]) === f.counted.years[0] && Number(across[3]) === f.counted.years[f.counted.years.length - 1])), where, `the description names ${across[0]}; ${f.counted.editions} editions (${f.counted.years[0]}–${f.counted.years[f.counted.years.length - 1]}) make up the total`);
    if (inIts) check(f.counted.editions === 1 && Number(inIts[1]) === f.counted.years[0], where, `the description names ${inIts[0]}; ${f.counted.editions} editions make up the total`);

    // Words: banned anywhere in the visible page or its head; rank words in the course content.
    const metaText = [...head.matchAll(/<title>([\s\S]*?)<\/title>|content="([^"]*)"/g)].map((m) => decode(m[1] ?? m[2] ?? '')).join(' ');
    for (const [pattern, label] of BANNED) check(!pattern.test(textOf(body)) && !pattern.test(metaText), where, `${label} on the page`);
    const rank = RANK.exec(visible);
    check(!rank, where, `rank word "${rank && rank[0]}": …${rank ? visible.slice(Math.max(0, rank.index - 60), rank.index + 40) : ''}…`);

    // Copy editions: never a row or a figure, never explained here (that is /methodology's), and no figure that still
    // counts them.
    const numbers = /<details[^>]*id="all-numbers"[\s\S]*?<\/details>/.exec(main)?.[0] ?? '';
    check(numbers.length > 0, where, 'no "All numbers"');
    const editionTable = /<table\b[\s\S]*?<\/table>/.exec(numbers.slice(numbers.indexOf('numbers-editions-caption') - 400))?.[0] ?? '';
    for (const copy of f.copies) {
      const table = editionTable;
      check(!table.includes(`<th scope="row">${copy.year}</th>`), where, `copy edition ${copy.year} has a row in the finish-times table`);
      check(!/largely repeat|shown as recorded times only/.test(visible), where, `copy edition ${copy.year}: the copy-edition sentence is on the page`);
      if (f.allFinisherPct) check(!visible.includes(f.allFinisherPct), where, `the all-finisher figure ${f.allFinisherPct}, which counts the copies, is printed`);
    }

    // Every edition with results has a row (since November 19, 2026; until then the counted editions with a row only):
    // its labels in the shared words (lead decisions D3 and D16), drawn by the shared component and linked to their
    // definition; a counted edition with a row keeps its figures, any other prints its recorded results and dashes.
    {
      const live = f.raceFile.editions.filter((e) => e.review !== 'copy');
      const liveRows = live.map((e) => ({ year: e.year, tier: e.tier, split: e.split_tier, gun: e.timing === 'gun' }));
      const courseKey = tableKey(liveRows);
      const trs = [...withStatus(where, editionTable, liveRows.some((r) => courseKey.labels(r).length > 0)).matchAll(/<tr\b([^>]*)><th scope="row">(\d{4})<\/th><td\b[^>]*>([\s\S]*?)<\/td>([\s\S]*?)<\/tr>/g)];
      check(JSON.stringify(trs.map((m) => Number(m[2]))) === JSON.stringify(live.map((e) => e.year)), where, `the edition table's years ${trs.map((m) => m[2]).join(', ')} are not every edition with results`);
      // Since November 20, 2026 (lead decision D48) a label true of most rows is said once in the key above the table, with
      // the years it is not true of, and each row shows only the labels the key does not say for it.
      const keyHtml = keyText(numbers.slice(0, numbers.indexOf('numbers-editions-caption')).split('</table>').pop());
      check(norm(textOf(keyHtml ?? '')) === norm(courseKey.text), where, `the edition table's key "${textOf(keyHtml ?? '')}" is not "${courseKey.text}"`);
      checkKeyLabels(where, keyHtml, courseKey);
      for (const m of trs) {
        const year = Number(m[2]);
        const e = live.find((x) => x.year === year);
        const labels = [...m[3].matchAll(/<a\b([^>]*class="tier-(?:badge|chip)[^"]*"[^>]*)>([\s\S]*?)<\/a>/g)].map((l) => ({ text: textOf(l[2]), tier: attr(l[1], 'data-tier'), href: attr(l[1], 'href') }));
        const want = e ? courseKey.labels({ year, tier: e.tier, split: e.split_tier, gun: e.timing === 'gun' }) : [];
        check(e && JSON.stringify(labels.map((l) => l.text)) === JSON.stringify(want) && (want[0] !== T.tierWords(e.tier) || labels[0]?.tier === e.tier) && labels.every((l) => l.href === T.TIER_ANCHOR), where, `the ${year} row's tier labels ${JSON.stringify(labels.map((l) => l.text))} are not ${JSON.stringify(want)}`);
        const cell = f.cells.find((c) => c.year === year);
        const keys = [...m[4].matchAll(/data-k="([^"]+)"/g)].map((k) => k[1].split('@')[0]);
        check(cell ? keys.includes('n') && keys.includes('rr') : JSON.stringify(keys) === '["rr"]', where, `the ${year} row prints ${keys.join(', ')}: ${cell ? 'a counted edition keeps its figures' : 'an edition without a row prints its recorded results and dashes only'}`);
        check(cell ? !attr(m[1], 'data-uncounted') : attr(m[1], 'data-uncounted') === '', where, `the ${year} row's mark disagrees with its figures`);
      }
      checkLinkedColumn(where, city, editionTable, trs.map((m) => [Number(m[2]), m[4]]));
      // 2026-12-23 (the finishing pass): the note says what "Fast year" compares, beside medians that seemed to deny it.
      check(/Linked runners: the same runners here against their other years, records linked by name\./.test(textOf(numbers)) === /Linked runners<\/th>/.test(editionTable), where, 'the note on linked runners does not stand with its column');
    }

    // Elevation: the two climb totals each under its own label where both are printed, and "two ways" only over two.
    if (f.route && elevationShown) {
      const elevation = textOf(sectionOf(body, 'elevation') ?? '');
      // 2026-12-22 (the site-ten review, round 3): the route's climb and descent are the hero's (checked below), so #elevation repeats no total.
      // Its profile has a height scale, titled, and the readout opens on the stretch the heading names, its own climb.
      check(!/<dl class="course-totals"|Whole route/.test(sectionOf(body, 'elevation') ?? ''), where, '#elevation repeats the route\'s totals');
      check(/<p class="frame-axis-title">Height, ft<\/p>/.test(sectionOf(body, 'elevation') ?? '') && ((sectionOf(body, 'elevation') ?? '').match(/class="height-label"/g) ?? []).length >= 2, where, 'the elevation profile has no titled height scale'); // 2026-12-23: its labels stand in a gutter beside the plot (site-ten review, round 4)
      {
        // 2026-12-23 (the site-ten review, round 5): in miles the readout names the stretch's miles too, as the hero counts.
        const milesOf = ({ section, section_to }) => { const a = section * 5, b = section_to === 8 ? 42.195 : section_to * 5 + 5, mi = (k) => Math.round(k / 1.609344); return a === 0 ? `the first ${mi(b)} miles` : section_to === 8 ? `mile ${mi(a)} to the finish` : `miles ${mi(a)} to ${mi(b)}`; };
        const n = N.getNugget('course.climb', { city }), stretch = /\*([^*]+)\*: ([\d,]+\u00a0ft)/.exec(n.headline.mi);
        const el = sectionOf(body, 'elevation') ?? '';
        check(stretch && textOf(/<span class="readout-key">([\s\S]*?)<\/span>/.exec(el)?.[1] ?? '') === `${stretch[1].replace(/\u2060/g, '')}, ${milesOf(n.values)}, climbing` && innerText(/<span class="readout-value[^"]*">([\s\S]*?)<\/span><\/span>/.exec(el)?.[1] ?? '').replace(/\u00a0/g, ' ') === stretch[2].replace(/\u00a0/g, ' '), where, `#elevation does not open on its heading's stretch: "${textOf(/<div class="readout-text"[\s\S]*?<\/div>/.exec(el)?.[0] ?? '').slice(0, 90)}" under "${n.headline.mi}"`);
      }
      // 2026-12-23 (the finishing pass): where the course has a corrected profile the section draws the hero's line on the hero's
      // height scale; the readout and the strip say whose pace they give.
      {
        const el = sectionOf(body, 'elevation') ?? '';
        const line = [...(/<path class="l-ink" d="([^"]+)"/.exec(el)?.[1] ?? '').matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
        if (own) {
          const heights = [...own.m, ...((own.m.length - 1) * own.step_km < 42.195 ? [own.m.at(-1)] : [])];
          const ys = line.map((p) => p[1]), [yLo, yHi, mLo, mHi] = [Math.max(...ys), Math.min(...ys), Math.min(...heights), Math.max(...heights)];
          check(line.length === heights.length && line.every(([, y], i) => Math.abs((yLo - y) / (yLo - yHi) - (heights[i] - mLo) / (mHi - mLo)) < 0.01), where, '#elevation does not draw the corrected profile the hero draws');
          const labels = [...el.matchAll(/class="height-label"[^>]*>([^<]*)</g)].map((m) => m[1]), ticks = [...hero.matchAll(/<div class="cprof-grid[^"]*"[^>]*><span>([^<]*)<\/span>/g)].map((m) => m[1]);
          check(JSON.stringify(labels) === JSON.stringify(ticks), where, `#elevation's heights ${labels} are not the hero's ${ticks}`);
        }
        check(!/class="pace-blocks-title"/.test(el) || (/(?:than|with|against) 4:00 finishes on all courses/.test(textOf(el)) && !/all courses combined/.test(el)), where, '#elevation does not say its paces are of 4:00 finishes');
      }
      if (f.terrain) check(f.terrain.every((x) => x.gain_m <= resolve('route.gain', f) + 0.05), where, 'a 5K section climbs more than the whole route');
      const promise = /\btwo ways\b|\b(?:both|two) (?:climb )?(?:totals|measures|measurements)\b/i.exec(elevation);
      check(!promise, where, `#elevation promises "${promise && promise[0]}"`);
    }
    if (f.route && !f.wet) check((/<section class="night[\s\S]*?<\/section>/.exec(body)?.[0] ?? '').includes(`data-k="${f.terrain ? 'route.gain' : 'geo.gain'}"`), where, 'the hero does not print the climb');
    // The top of the page (the site-ten spec, section 7; December 19, 2026), recounted here from the files on its own:
    // the dek's editions, years and finishes; the route instrument only where the course has a route and a profile that
    // can be drawn (the corrected one of tools/course-terrain.json where the course has one, else the route file's own
    // unless it reads the water under a bridge); the whole mile it opens on (the highest late one, or mile 13), its
    // height and, on a corrected profile only, its grade; the height scale; the route's climb and descent under it; one
    // primary action; and the tabs.
    {
      const hero = /<section class="night[\s\S]*?<\/section>/.exec(body)?.[0] ?? '';
      check(/^<section class="night course-top/.test(hero), where, 'the top of the page is not the night course-top section');
      const dek = textOf(/<p class="hero-dek">([\s\S]*?)<\/p>/.exec(hero)?.[1] ?? '');
      const years = f.cells.map((c) => c.year), span = years.length > 1 ? `${years[0]}–${years[years.length - 1]}` : String(years[0]);
      const counts = f.counted.editions === f.cells.length && f.cells.reduce((a, c) => a + c.n, 0) + f.smallFinishes === f.s.finishes;
      // 2026-12-22 (the site-ten review, round 2): the finishes first and "editions" alone, one line on a phone (until then
      // "10 counted editions, 2014–2026 · 257,269 finishes", whose dot ended the first of two lines). The editions are still
      // the counted ones; those that are not are named under #slowdown's strip.
      const wantDek = `${counts ? `${f.s.finishes.toLocaleString('en-US')} finishes, ` : ''}${f.cells.length === 1 ? `${counts ? 'o' : 'O'}ne edition` : `${f.cells.length} editions`}, ${span}`;
      check(norm(dek.replace(/\u00a0/g, ' ')) === wantDek, where, `the hero's dek "${dek}" is not "${wantDek}"`);
      check((hero.match(/<h1\b/g) ?? []).length === 1 && (body.match(/<h1\b/g) ?? []).length === 1 && textOf(/<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(hero)?.[1] ?? '') === f.race, where, 'the H1 is not the race, once');
      check(/<a class="course-back" href="\/courses">/.test(hero), where, 'no way back to /courses');
      check((hero.match(/class="btn btn-primary/g) ?? []).length === 1, where, 'the hero has not exactly one primary action');
      const strip = terrainFile?.courses.find((c) => c.slug === slug)?.strip ?? null;
      const profile = strip ? { m: strip.m, step: strip.step_km, len: 42.195 } : f.route && !f.wet ? { m: f.route.elevation_m, step: f.route.elevation_step_km, len: f.route.distance_km } : null;
      const drawn = !!f.route && !!profile;
      check(hero.includes('<figure class="cinst') === drawn, where, `the route instrument is ${drawn ? 'missing' : 'drawn without a route and a sound profile'}`);
      // 2026-12-23 (round 5): or the line of medians in its place.
      check(hero.includes('course-top is-plain') === (!drawn && !want['finish-times']), where, 'the hero\'s layout does not follow whether it has a picture');
      if (drawn) {
        const KM = 42.195, MILE = 1.609344;
        const elev = (km) => { const i = Math.min(profile.m.length - 1, Math.min(KM, Math.max(0, km)) * profile.len / KM / profile.step), a = Math.floor(i), b = Math.min(profile.m.length - 1, a + 1); return profile.m[a] + (profile.m[b] - profile.m[a]) * (i - a); };
        // The grade behind a mile: the rise over the mile that ends at it, to a tenth.
        const gradeBehind = (at) => { const a = at - MILE; return Math.round((elev(at) - elev(a)) / (MILE * profile.len / KM * 1000) * 1000) / 10; };
        // 2026-12-22 (the site-ten review, round 2): the instrument reads whole miles ("Mile 21", not "Mile 20.5") and opens on the highest
        // whole mile from 14 to 24, past halfway and more than two miles from the finish, where it stands 50 ft or more
        // above the route's median height; a flatter course opens on mile 13 (Berlin opened on a mile that is level). Until
        // then: the top of the steepest mile of the second half, or its highest tenth. Recounted here independently of
        // lib/course-profile.ts.
        const heights = [...profile.m].sort((a, b) => a - b), median = heights[Math.floor(heights.length / 2)];
        // 2026-12-23 (the site-ten review, round 5): a place that reads "level" says nothing, so the highest late mile holds only where its own mile
        // is not level; else the end of the steepest mile from 2 to 24; else, on a course level throughout, the start (until
        // then mile 13, whatever it was like).
        let place = 14;
        for (let m = 15; m <= 24; m += 1) if (elev(m * MILE) > elev(place * MILE) + 1e-9) place = m;
        if ((elev(place * MILE) - median) / 0.3048 < 50 || Math.abs(gradeBehind(place * MILE)) < 0.5) {
          const miles = Array.from({ length: 23 }, (_, i) => i + 2), steepest = Math.max(...miles.map((m) => Math.abs(gradeBehind(m * MILE))));
          place = steepest < 0.5 ? 0 : miles.find((m) => Math.abs(gradeBehind(m * MILE)) === steepest);
        }
        // 2026-12-22 (the site-ten review, round 3): the readout says what it reads ("Elevation at mile 21") and the stretch the grade covers
        // ("up 1.3% over the last mile", until then "climbing 1.3%", beside a line already falling), which is shaded.
        const label = `Elevation at ${place ? `mile ${place}` : 'the start'}`;
        const feet = Math.round(elev(place * MILE) / 0.3048) || 0;
        const height = `${feet < 0 ? '−' : ''}${Math.abs(feet).toLocaleString('en-US')}`;
        // The grade in plain words, on a corrected profile only; under 0.5% either way it reads "level over the last mile".
        const g = strip && place ? gradeBehind(place * MILE) : null;
        const grade = g === null ? null : `${Math.abs(g) < 0.5 ? 'level' : `${g > 0 ? 'up' : 'down'} ${Math.abs(g).toFixed(1)}%`} over the last mile`;
        const shade = /<i class="cprof-last" style="left:([\d.]+)%;right:([\d.]+)%"/.exec(hero);
        check(!!shade === (grade !== null) && (!shade || (Math.abs(Number(shade[1]) / 100 - ((place - 1) * MILE) / KM) < 1e-3 && Math.abs(1 - Number(shade[2]) / 100 - (place * MILE) / KM) < 1e-3)), where, 'the mile the grade is over is not the one shaded');
        const readout = norm(textOf(/<div class="cinst-readout-text"[^>]*>([\s\S]*?)<\/div>/.exec(hero)?.[1] ?? ''));
        const wantReadout = `${label} ${height} ft${grade ? ` ${grade}` : ''}`;
        check(readout === wantReadout, where, `the instrument opens on "${readout}", the recount gives "${wantReadout}" (${strip ? 'corrected profile' : 'route profile'})`);
        const slider = /<div class="cprof"[^>]*>/.exec(hero)?.[0] ?? '';
        const spoken = `${label}: ${height} feet${grade ? `, ${grade}` : ''}`;
        check(attr(slider, 'role') === 'slider' && attr(slider, 'tabindex') === '0' && attr(slider, 'aria-valuemin') === '0' && attr(slider, 'aria-valuemax') === '26.2' && attr(slider, 'aria-valuenow') === String(place) && attr(slider, 'aria-valuetext') === spoken && (attr(slider, 'aria-label') ?? '').includes(f.race), where, `the profile is not a slider that says "${spoken}": ${slider}`);
        check(/class="step-prev" aria-label="Previous mile"/.test(hero) && /class="step-next" aria-label="Next mile"/.test(hero), where, 'the instrument has no mile steppers');
        // The height scale: the shortest of two or three equal steps that holds the profile, from a round foot. Since
        // December 19, 2026 it spans 500 ft at least (until then 200 ft, in steps from 100 ft: Berlin's 240 ft of
        // climbing filled its plot as Boston's 817 ft did; the site-ten review, round 1), and the area under the line is
        // filled only on a scale whose foot is zero.
        const lo = Math.min(...profile.m) / 0.3048, hi = Math.max(...profile.m) / 0.3048;
        let scale = null;
        for (const step of [250, 500, 1000, 2000, 2500, 5000]) for (const n of [2, 3]) {
          const foot = Math.floor(lo / step) * step;
          if (step * n >= 500 && foot + step * n >= hi && (!scale || step * n < scale[scale.length - 1] - scale[0])) scale = Array.from({ length: n + 1 }, (_, i) => foot + i * step);
        }
        check(scale && scale[scale.length - 1] - scale[0] >= 500, where, 'the height scale spans under 500 ft');
        check(hero.includes('class="cprof-area"') === (scale?.[0] === 0), where, `the profile's area is ${hero.includes('class="cprof-area"') ? 'filled' : 'not filled'} on a scale from ${scale?.[0]} ft`);
        // The outline is named, with its north mark, so it is not read as a second chart.
        check(/<span class="cinst-corner is-route">Route<\/span>/.test(hero) && /<span class="cinst-corner is-north">[\s\S]*?N<\/span>/.test(hero), where, 'the route outline is not labelled "Route" with a north mark');
        const ticks = [...hero.matchAll(/<div class="cprof-grid[^"]*"[^>]*><span>([^<]*)<\/span>/g)].map((m) => decode(m[1]));
        const wantTicks = (scale ?? []).map((v) => `${v < 0 ? '−' : ''}${Math.abs(v).toLocaleString('en-US')}`);
        // The unit is the axis title's, which also says where a scale starts that does not start at zero.
        const axisTitle = textOf(/<span class="cprof-title">([\s\S]*?)<\/span>/.exec(hero)?.[1] ?? '');
        check(axisTitle === `Height above sea level, ft${scale?.[0] ? ` (from ${wantTicks[0]})` : ''}`, where, `the height scale is titled "${axisTitle}"`);
        check(JSON.stringify(ticks) === JSON.stringify(wantTicks), where, `the height scale reads ${ticks}, the recount ${wantTicks}`);
        check(scale && scale[0] <= lo && scale[scale.length - 1] >= hi, where, 'the height scale does not hold the profile');
        const xs = [...hero.matchAll(/<span class="cprof-x[^"]*"[^>]*>([^<]*)<\/span>/g)].map((m) => decode(m[1]));
        check(JSON.stringify(xs) === JSON.stringify(['Start', '5', '10', '15', '20', '26.2 mi']), where, `the distance axis reads ${xs}`);
        // The totals under the profile: the page's one climb and its descent, none on a profile under water.
        const totals = /<p class="cinst-totals">([\s\S]*?)<\/p>/.exec(hero)?.[1] ?? null;
        const gainKey = f.terrain ? 'route.gain' : 'geo.gain', lossKey = f.terrain ? 'route.loss' : 'geo.loss';
        if (f.wet) check(totals === null, where, 'the instrument prints a climb on a profile under water');
        else check(totals !== null && /^Climbs [\d,]+ ft Descends [\d,]+ ft$/.test(textOf(totals)) && totals.includes(`data-k="${gainKey}"`) && totals.includes(`data-k="${lossKey}"`), where, `the instrument's totals: "${totals === null ? 'missing' : textOf(totals)}"`);
        // The route's own copy names no place the files do not hold: its two ends are "Start" and "Finish".
        const names = [...hero.matchAll(/<span class="cinst-name"[^>]*>([^<]*)<\/span>/g)].map((m) => decode(m[1]));
        check(JSON.stringify(names) === '["Start","Finish"]' || JSON.stringify(names) === '["Start and finish"]', where, `the route names ${names}`);
        instruments.push(`${slug} ${strip ? 'corrected' : 'route'}`);
      }
      const toc = /<nav class="course-toc"[\s\S]*?<\/nav>/.exec(body)?.[0] ?? null;
      if (toc) {
        const tabs = [...toc.matchAll(/<a\b([^>]*)>([^<]*)<\/a>/g)].map((m) => ({ href: attr(m[1], 'href'), current: attr(m[1], 'aria-current'), text: decode(m[2]) }));
        check(tabs.length >= 4 && tabs.every((t) => /^#/.test(t.href ?? '') && sectionStart(body, t.href.slice(1)) >= 0), where, 'a tab names a section the page does not have');
        check(tabs.filter((t) => t.current).length === 1 && tabs[0].current === 'location', where, 'the first tab is not the one marked current');
      }
    }
    // The hero counts counted editions. The years with results that are not counted are named on one line linked to the
    // edition table (review M9, November 20, 2026): since December 19, 2026 that line is #slowdown's note, under the
    // edition strip that marks those years, not the hero's, and its link goes to the edition table inside "All numbers"
    // (#numbers-editions, which the link opens), not to the closed disclosure (the site-ten review, round 1).
    {
      const hero = /<section class="night[\s\S]*?<\/section>/.exec(body)?.[0] ?? '';
      const dek = textOf(/<p class="hero-dek">([\s\S]*?)<\/p>/.exec(hero)?.[1] ?? '');
      check(new RegExp(`(?:^|, )(?:[oO]ne edition|${f.cells.length} editions), `).test(dek), where, `the hero's dek "${dek}" does not count the ${f.cells.length} counted editions`); // 2026-12-22: "editions", as above
      // One hue, and the open ring kept for the reader's own mark (the site-ten spec, section 0.2; December 19, 2026):
      // no type colour and no hollow dot in the pacing rows, no ring on the goal bars, no hollow dot on the two strips
      // of #slowdown, no "%" in the elevation blocks (their line above names the unit), and no reading bar on the page.
      check(!/class="m-(?:type|hollow)/.test(sectionOf(body, 'pacing') ?? ''), where, 'a dot in a type colour or a hollow dot in the pacing rows');
      check(!/course-key-ring|goal-every[^"]*ring/.test(sectionOf(body, 'goals') ?? ''), where, 'a ring on the goal bars');
      check(!/m-hollow/.test(sectionOf(body, 'slowdown') ?? ''), where, 'a hollow dot in #slowdown');
      // 2026-12-22 (the site-ten review, round 2): no chart on a course page carries a key; each mark is named where it stands.
      check(!/class="viz-key/.test(main), where, 'a chart key on a course page');
// 2026-12-22 (the site-ten review, round 3): the pacing rows are titled, their two columns named over them, each type said in words and both
      // shares printed (until then the first row's dots carried the names and only this course's share was printed).
      {
        const pacing = sectionOf(body, 'pacing');
        if (pacing) {
          const head = [...(/<p class="types-head"[^>]*>([\s\S]*?)<\/p>/.exec(pacing)?.[1] ?? '').matchAll(/<span[^>]*>([^<]*)<\/span>/g)].map((m) => decode(m[1]));
          check(JSON.stringify(head) === JSON.stringify([NAMES.display(city), 'Elsewhere']), where, `the pacing columns are named ${head}`);
          check(/<p class="frame-axis-title">Share of finishes with each pacing shape<\/p>/.test(pacing), where, 'the pacing rows have no axis title');
          const rows = [...pacing.matchAll(/<li\b[\s\S]*?<\/li>/g)].map((m) => m[0]);
          check(rows.length === 6 && rows.every((row, i) => row.includes(`data-k="ty.share@${i}"`) && row.includes(`data-k="ty.else@${i}"`) && /<small>[^<]+<\/small>/.test(row)), where, 'a pacing row lacks its words or one of its two shares');
        }
      }
      // 2026-12-23 (the site-ten review, round 4): the goals chart is titled with what it measures, and its title names the tick
      // (until then the word stood under the first bar); the elevation blocks are measured against every course, this one in
      // the pool, and their title says so and which way "+" runs.
      { const goals = sectionOf(body, 'goals') ?? ''; check(!goals || norm(textOf(/<p class="frame-axis-title">([\s\S]*?)<\/p>/.exec(goals)?.[1] ?? '')) === 'Share of on-pace finishes that made each goal', where, 'the goals chart is not titled'); }
      // 2026-12-23 (the site-ten review, round 5): the tick is named once with its share on the lead goal's own bar, under the arrows' heading "Plan it"
      // (until then the title ended "Line: elsewhere." and nothing said where an arrow goes); the strip draws the courses its
      // heading counts and this one, no small dots; and the comparison is "all courses combined", never "every course", which
      // reads as each of them.
      { const goals = sectionOf(body, 'goals') ?? '', else240 = /<span class="goal-else[^"]*"[^>]*>([\s\S]*?)<\/span>/.exec(goals)?.[1] ?? null;
        check(!goals || />Plan it<\/span>/.test(goals), where, 'the goal rows\' arrows are not named');
        check(!goals || (resolve('g.every@240', f) !== undefined && f.goalRows.get(240) ? textOf(else240 ?? '') === `elsewhere ${F.pct0(resolve('g.every@240', f))}` : else240 === null), where, `the goals' tick reads "${textOf(else240 ?? '')}"`); }
      { const strip = sectionOf(body, 'slowdown') ?? '', among = N.getNugget('course.among', { city }).values, dots = [...(strip.split('course-years')[0]).matchAll(/<circle class="m-(?:context|signal)"/g)].length;
        check(dots === among.set + (f.cells.length >= 3 ? 0 : 1) && !/is-lesser|Small dots/.test(strip), where, `the strip draws ${dots} courses, its heading counts ${among.set}`); }
      { const el = sectionOf(body, 'elevation') ?? ''; check(!/class="pace-val/.test(el) || !/class="pace-blocks-title"/.test(el) || />Pace of 4:00 finishes against all courses, %\. Plus is slower\.</.test(el) && !/every course/.test(textOf(el)), where, 'the elevation blocks are not titled "Pace of 4:00 finishes against all courses, %. Plus is slower."'); check(!/class="pace-val/.test(el) || /class="pace-blocks-title"/.test(el) || !/pace-pct/.test(el), where, 'the elevation blocks carry no line naming their unit'); }
      check(!/data-reading/.test(body), where, 'the reading bar is on a course page');
      const also = /<p class="course-also">([\s\S]*?)<\/p>/.exec(sectionOf(body, 'slowdown') ?? '')?.[1] ?? null;
      const n = N.getNugget('course.also', { city });
      check(!/course-also/.test(hero) && (body.match(/class="course-also"/g) ?? []).length === (n.guard ? 1 : 0), where, 'the line of years not counted is in the hero, or on the page more than once');
      check(!n.guard || /<details\b[^>]*id="all-numbers"[\s\S]*?<div class="edition-table" id="numbers-editions" tabindex="-1">/.test(body), where, 'the edition table the line links to is not in "All numbers"');
      check(n.guard ? also !== null && norm(textOf(also)) === norm(`${f.cells.length >= 3 ? `${n.values.editions === 1 ? 'Dash' : 'Dashes'}: ` : ''}${said('course.also', city)}`) && /href="#numbers-editions"/.test(also) : also === null, where, `the line of years not counted: ${also === null ? 'missing' : `"${textOf(also)}"`} under a guard that ${n.guard ? 'holds' : 'fails'}`);
    }

    // Weather: the 5 °C gate, the slope sentence for the courses with one, and context.
    const gap = f.hotCool ? Math.round((f.hotCool.hot.temp - f.hotCool.cool.temp) * 10) / 10 : null;
    check(body.includes('class="course-hotcool"') === weatherShown, where, `the coolest/warmest sentence against a ${gap} °C gap over ${f.weather.length} mornings`);
    check(!body.includes('class="course-slope"'), where, 'the within-course slope sentence (cut under section 00) is back');
    if (!body.includes('class="course-hotcool"')) {
      const names = [...(sectionOf(body, 'weather') ?? '').matchAll(/\s(?:aria-label|title)="([^"]*)"/g)].map((m) => decode(m[1])).filter((n) => /warmest|coolest/i.test(n));
      check(!names.length, where, `the warmest/coolest pairing in an accessible name without the 5 °C gap: ${names[0]}`);
    }
    // The weather records' source and their "not independently verified" flag are /methodology's: no source link here.
    const sources = [...new Set(f.weather.map((w) => shards.get(key(city, w.year))?.weather?.documentation_url).filter(Boolean))];
    for (const url of sources) check(!main.includes(`href="${url}"`), where, `the weather source link ${url} is on the page`);

    // Links: exported pages only; course presets only where the target publishes the course.
    const hrefs = [...main.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map((m) => decode(m[1]));
    const ids = new Set([...body.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
    for (const href of hrefs) {
      if (href.startsWith('#')) { check(ids.has(href.slice(1)), where, `${href} has no target`); continue; }
      if (/^https?:/.test(href)) { check(href.startsWith('https://splithappens.run/') || /^https:\/\/github\.com\/koolkam00\//.test(href), where, `outside link ${href}`); continue; }
      if (href.startsWith('/data/')) { check(fs.existsSync(path.join(root, 'public', href.split('?')[0])), where, `${href} is not a published file`); continue; }
      // 2026-12-19: the share row's "Save image" links the page's own card, a picture and not a page; it must be the
      // course's card and a published file (verify-seo's share-card check holds the rest).
      // 2026-12-19 (later the same day): "Save image" hands over the course's tall card, as it does on a chart and a
      // story (public/share/courses/<slug>.png, a new card set); the wide card is only the picture the page shows.
      if (href.startsWith('/share/')) { check(href === `/share/courses/${slugOf(city)}.png` && fs.existsSync(path.join(root, 'public', href)), where, `${href} is not this course's published card`); continue; }
      if (href.startsWith('/og/')) { check(href === `/og/courses/${slugOf(city)}.png` && fs.existsSync(path.join(root, 'public', href)), where, `${href} is not this course's published card`); continue; }
      const url = new URL(href, 'https://splithappens.run');
      check(exported(url.pathname), where, `${href} is not an exported page`);
      check(!url.searchParams.has('units'), where, `${href} carries units`);
      const course = url.searchParams.get('course');
      if (course !== null) {
        const scope = { '/tools/plan': planSlugs, '/tools/pace-band': bandSlugs, '/tools/split-check': bandSlugs, '/tools/projector': projectorSlugs, '/tools/weather-match': weatherSlugs }[url.pathname];
        check(scope && scope.has(course) && course === slug, where, `${href}: course ${course} is not this course or not published by ${url.pathname}`);
      }
      const goal = url.searchParams.get('goal');
      if (goal !== null && url.pathname === '/tools/plan') check(/^\d:\d\d$/.test(goal) && P.COURSE_GOALS.some((g) => P.goalText(g) === goal), where, `${href}: goal`);
      const raceParam = url.searchParams.get('race');
      if (raceParam !== null) check(url.pathname.startsWith('/analyses/') && analysisCities.has(raceParam) && raceParam === city, where, `${href}: race ${raceParam}`);
      if (url.pathname === '/analyses/course-comparison' && raceParam !== null) check(COMPARE.has(city), where, `${href}: the course comparison has no result for ${city}`);
      if (url.pathname === '/analyses/hills-and-pacing' && raceParam !== null) check(HILLS_LINK.has(city), where, `${href}: hills and pacing has no route for ${city}`);
      const qualifying = /^\/tools\/qualifying\/([a-z]+)$/.exec(url.pathname);
      if (qualifying) check(QUALIFYING_COURSE[qualifying[1]] === city, where, `${href} is another race's qualifying page`);
    }
    check(hrefs.includes(`/tools/plan?course=${slug}`), where, 'no link to the planner for this course');
    check(new RegExp(`<a\\b[^>]*href="/tools/plan\\?course=${slug}"[^>]*>(?:<[^>]+>)*Plan your ${NAMES.noun(city)}<`).test(main), where, 'no "Plan your …" button to the planner');
    // One way into the tools: the planner (the hero's action and the goal rows), which carries the pace band and the
    // splits; no row of other tools (critic round 5). The tools stay one tap away in the menu.
    const tools = hrefs.filter((h) => h.startsWith('/tools/') && !h.startsWith('/tools/plan'));
    check(!tools.length, where, `a tool link other than the planner: ${tools.join(', ')}`);

    // Tables scroll sideways in a named region that takes keyboard focus, labelled by the table's caption.
    for (const m of main.matchAll(/<div\b([^>]*class="tool-table-wrap course-table-wrap"[^>]*)>\s*<table\b[^>]*>\s*<caption\b([^>]*)>/g)) {
      const labelledBy = attr(m[1], 'aria-labelledby');
      check(attr(m[1], 'role') === 'region' && attr(m[1], 'tabindex') === '0' && labelledBy && attr(m[2], 'id') === labelledBy, where, `a table region without its name: ${m[1]}`);
    }
    check((main.match(/class="tool-table-wrap course-table-wrap"/g) ?? []).length === (main.match(/<table class="[^"]*course-table/g) ?? []).length, where, 'a course table outside its region');
    // Goal links name where they go; the dek promises five rows only over the table.
    for (const m of main.matchAll(/<th scope="row"><a\b([^>]*)>([^<]*)<(?:svg|\/a)/g)) {
      if (/\/tools\/plan/.test(attr(m[1], 'href') ?? '')) check(attr(m[1], 'aria-label') === `Plan a ${m[2]} ${f.race}`, where, `goal link ${m[2]}: name "${attr(m[1], 'aria-label')}"`);
    }
    // The goal rows are #goals' chart: each of the five goals links to the planner for this course (S1 follows one).
    const goalsSection = sectionOf(body, 'goals') ?? '';
    const goalLinks = [...goalsSection.matchAll(/<tbody>[\s\S]*?<\/tbody>/g)].flatMap((t) => [...t[0].matchAll(/<th scope="row"><a\b[^>]*href="([^"]+)"/g)].map((m) => decode(m[1])));
    check(goalLinks.length === (goalsShown ? P.COURSE_GOALS.length : 0), where, `#goals links ${goalLinks.length} goals to the planner`);

    // Editions in the data with no row in courses.json (fewer than 100 finishes) are listed with their recorded results
    // and no finish figure (November 19, 2026: every edition with results is listed; until then they had no row).
    for (const year of f.smallYears) check(!new RegExp(`data-k="(?:n|median|sd)@${year}"`).test(editionTable), where, `${year}, under 100 finishes, prints a finish figure`);

    // Structured data: the breadcrumbs only.
    const types = [...full.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap((m) => [].concat(JSON.parse(m[1])).map((x) => x['@type']));
    check(JSON.stringify(types) === '["BreadcrumbList"]', where, `structured data ${types}`);
  }

  // The results pages (the second template; plan decision D15, November 19, 2026): the race's name (its label where the
  // platform's title misleads) as the H1, "Finish times only" under it exactly when no edition has checkpoint times,
  // its place and the count of its editions, the reading's figure only under race.reading's guard, the median by year
  // under race.range's heading, every edition with its labels and its figures against the race file, the runner search
  // and the planner with no preset, the closing stack; no pacing word in the page's own text, no other section.
  // Where a race is held: the reviewed table's place where the directory's key states no city, else the directory's (2026-12-22).
  const PLACES = JSON.parse(fs.readFileSync(path.join(root, 'analysis/race-places.json'), 'utf8')).places;
  const placeFor = (race) => PLACES.find((p) => p.label === race.label)?.place ?? race.place ?? '';
  // A race as the site names it: its name (its label where the platform's title misleads), no separator left at either end, its apostrophes typographic.
  const shownName = (race) => ((race.flags ?? []).includes('title_misleads') ? race.label : race.name).replace(/^[\s,:–—-]+|[\s,:–—-]+$/g, '').replace(/'/g, '’');
  const RESULTS_SECTIONS = ['finish-times', 'editions', 'find', 'other-courses'];
  const PACING = /\b(?:pac(?:e|es|ed|ing)|splits?|slowdowns?|checkpoints?|fades?|negative split)\b/i;
  for (const rp of RESULTS) {
    const where = `/courses/${rp.slug}`;
    const file = path.join(OUT, 'courses', `${rp.slug}.html`);
    if (!fs.existsSync(file)) { fail(where, 'not exported'); continue; }
    const full = fs.readFileSync(file, 'utf8');
    const body = markup(full);
    const main = /<main\b[\s\S]*<\/main>/.exec(body)?.[0] ?? '';
    const race = raceFileOf(rp.slug);
    const live = race.editions.filter((e) => e.review !== 'copy');
    // 2026-12-22 (the site-ten review, round 3): a name's apostrophes are printed as ’ ("Rock ’n’ Roll"), in shown text only (shownName).
    const name = shownName(race);
    const city = race.label;
    const h1 = [...body.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)];
    check(h1.length === 1 && innerText(h1[0][1]) === name, where, `the H1 is not the race "${name}"`);
    if ((race.flags ?? []).includes('title_misleads')) check(!textOf(body).includes(race.name), where, 'the platform\'s misleading title is printed');
    for (const m of body.matchAll(/<(h[1-6])\b[^>]*>([\s\S]*?)<\/\1>/g)) check(textOf(m[2]).length > 0, where, `an empty <${m[1]}>`);
    const hero = /<section class="night[\s\S]*?<\/section>/.exec(body)?.[0] ?? '';
    // 2026-12-22 (the site-ten review, round 3): the meta line's labels are the tier the reading's years share (said once, there; until then in
    // words in the reading and again in the line over the chart) and "Finish times only"; each links to its definition.
    const reading = N.getNugget('race.reading', { city });
    const usedTiers = [...new Set(race.editions.filter((e) => e.review !== 'copy' && ['stamped', 'stamped_weaker_source'].includes(e.tier) && e.in_universe && typeof e.median_s === 'number' && e.finishes >= 100).map((e) => e.tier))];
    // 2026-12-23 (the finishing pass): only where every listed edition carries it. Until then the badge was the reading's years'
    // alone, and stood under "44 editions" of which 36 are not verified.
    const heroTier = reading.guard && live.every((e) => e.tier === live[0].tier) ? live[0].tier : null;
    check(!heroTier || (usedTiers.length === 1 && usedTiers[0] === heroTier), where, `every edition is ${heroTier}, the reading's years are ${usedTiers}`);
    const heroLabels = [...(/<p class="hero-dek">([\s\S]*?)<\/p>/.exec(hero)?.[1] ?? '').matchAll(/<a\b([^>]*class="tier-(?:badge|chip)[^"]*"[^>]*)>([\s\S]*?)<\/a>/g)].map((m) => ({ text: textOf(m[2]), href: attr(m[1], 'href') }));
    const wantHero = [...(heroTier ? [T.tierWords(heroTier)] : []), ...(rp.with_checkpoint_times === 0 ? [T.FINISH_TIMES_ONLY] : [])];
    check(JSON.stringify(heroLabels.map((l) => l.text)) === JSON.stringify(wantHero) && heroLabels.every((l) => l.href === T.TIER_ANCHOR), where, `the meta line's labels ${JSON.stringify(heroLabels.map((l) => l.text))}, not ${JSON.stringify(wantHero)}`);
    check(!/verified/i.test(textOf(hero.replace(/<p class="hero-dek">[\s\S]*?<\/p>/, ''))), where, 'the hero says the editions\' tier outside its badge');
    const dek = textOf(/<p class="hero-dek">([\s\S]*?)<\/p>/.exec(hero)?.[1] ?? '');
    // 2026-12-22 (the site-ten review, round 2): the course page's own top. The place only where the race's name does not say it, and the
    // "Finish times only" label at the end of the same line.
    check(norm(dek) === norm(`${placeFor(race) && !name.includes(placeFor(race)) ? `${placeFor(race)} · ` : ''}${said('race.editions', city)}${wantHero.map((w) => ` ${w}`).join('')}`), where, `the dek "${dek}"`);
    check(/^<section class="night course-top/.test(hero) && /<a class="course-back" href="\/courses">/.test(hero) && !/reading-crumbs/.test(body) && !/data-reading/.test(body) && !/class="chapter-(?:end|next)[" ]/.test(main), where, 'the top is not the course page\'s, or a chapter kicker, card or reading bar is on the page');
    check((hero.match(/class="btn btn-primary/g) ?? []).length === 1 && /<a\b[^>]*href="\/tools\/plan"[^>]*>(?:<[^>]+>)*Plan any marathon</.test(hero), where, 'the hero has not its one action');
    check(/id="finish-times"/.test(hero) === live.filter((e) => typeof e.median_s === 'number').length >= 3, where, 'the median by year is not in the hero');
    const figure = /<div class="course-hero-figure">([\s\S]*?)<\/div>/.exec(hero);
    check(reading.guard ? !!figure && textOf(figure[1]).startsWith(reading.figure.value) && textOf(figure[1]).endsWith(reading.key) : !figure, where, `the hero's figure ${figure ? `"${textOf(figure[1])}"` : 'is missing'} under a guard that ${reading.guard ? 'holds' : 'fails'}`);
    // Sections: the line only with three edition medians; the others always; nothing else.
    const medians = live.filter((e) => typeof e.median_s === 'number');
    const ids = [...main.matchAll(/<section\b[^>]*\sid="([^"]+)"/g)].map((m) => m[1]);
    check(JSON.stringify(ids) === JSON.stringify(RESULTS_SECTIONS.filter((id) => id !== 'finish-times')), where, `sections ${ids.join(', ')}`);
    if (medians.length >= 3) check(norm(textOf(/<h2\b[^>]*>([\s\S]*?)<\/h2>/.exec(hero)?.[1] ?? '')) === norm(said('race.range', city)), where, 'the line\'s heading is not race.range');
    // Every edition with results, in order, its labels from the shared module, its figures against the race file.
    const liveRows = live.map((e) => ({ year: e.year, tier: e.tier, split: e.split_tier, gun: e.timing === 'gun' }));
    const resultsKey = tableKey(liveRows, wantHero);
    const trs = [...withStatus(where, sectionOf(body, 'editions') ?? '', liveRows.some((r) => resultsKey.labels(r).length > 0)).matchAll(/<tr\b[^>]*><th scope="row">(\d{4})<\/th><td\b[^>]*>([\s\S]*?)<\/td>([\s\S]*?)<\/tr>/g)];
    // Since 2026-11-20 (lead decision D54, second review E4) a results page lists its editions newest year first: every
    // edition with results exactly once, the years strictly descending (until then in the race file's order).
    const listedYears = trs.map((m) => Number(m[1]));
    check(JSON.stringify([...listedYears].sort((a, b) => a - b)) === JSON.stringify(live.map((e) => e.year).sort((a, b) => a - b)) && new Set(listedYears).size === listedYears.length, where, 'the edition table does not list every edition with results exactly once');
    check(listedYears.every((y, i) => i === 0 || y < listedYears[i - 1]), where, `the edition table's years ${listedYears.join(', ')} are not newest first`);
    // The key says a label true of most rows once (lead decision D48, November 20, 2026); rows show only the others.
    const resultsKeyHtml = keyText(sectionOf(body, 'editions') ?? '');
    check(norm(textOf(resultsKeyHtml ?? '')) === norm(resultsKey.text), where, `the edition table's key "${textOf(resultsKeyHtml ?? '')}" is not "${resultsKey.text}"`);
    checkKeyLabels(where, resultsKeyHtml, resultsKey);
    for (const m of trs) {
      const e = live.find((x) => x.year === Number(m[1]));
      const labels = [...m[2].matchAll(/<a\b([^>]*class="tier-(?:badge|chip)[^"]*"[^>]*)>([\s\S]*?)<\/a>/g)].map((l) => ({ text: textOf(l[2]), href: attr(l[1], 'href') }));
      const wantLabels = e ? resultsKey.labels({ year: e.year, tier: e.tier, split: e.split_tier, gun: e.timing === 'gun' }) : null;
      check(e && JSON.stringify(labels.map((l) => l.text)) === JSON.stringify(wantLabels) && labels.every((l) => l.href === T.TIER_ANCHOR), where, `${m[1]}: labels ${JSON.stringify(labels.map((l) => l.text))}, not ${JSON.stringify(wantLabels)}`);
      const keys = [...m[3].matchAll(/data-k="([^"]+)"/g)].map((k) => k[1].split('@')[0]);
      // 2026-12-22 (the site-ten review, round 3): one count column, the finishes, or the recorded results (marked "recorded") of a year without them;
      // where the file has both they are one number, so the page leaves nothing out.
      check(typeof e?.finishes !== 'number' || e.finishes === e.results, where, `${m[1]}: ${e?.results} recorded results beside ${e?.finishes} finishes, which the table no longer says`);
      const want = [...(typeof e?.median_s === 'number' ? ['rm', 'rq1', 'rq3'] : []), typeof e?.finishes === 'number' ? 'rf' : 'rr'];
      check(JSON.stringify(keys) === JSON.stringify(want), where, `${m[1]}: prints ${keys.join(', ')}, the file has ${want.join(', ')}`);
      const rest = textOf(m[3].replace(/<data\b[\s\S]*?<\/data>/g, ''));
      check(/recorded/.test(rest) === (typeof e?.finishes !== 'number'), where, `${m[1]}: "${rest}" beside the count`);
      check(!/\d/.test(rest), where, `${m[1]}: a number outside a checked figure: "${rest}"`);
    }
    const resultsTable = /<table\b[\s\S]*?<\/table>/.exec(sectionOf(body, 'editions') ?? '')?.[0] ?? '';
    // 2026-12-23 (the finishing pass): no linked runners' column on a results page (until then checkLinkedColumn, as on a course
    // page): "Fast year" stood beside medians it seemed to deny, unexplained. The story on fast and slow years keeps the readings.
    check(resultsTable && !/linked/i.test(sectionOf(body, 'editions') ?? ''), where, 'a linked-runners column or its note on a results page');
    const rf = { raceFile: race };
    for (const m of main.matchAll(/<data\b([^>]*)>([\s\S]*?)<\/data>/g)) {
      const k = attr(m[1], 'data-k') ?? '';
      const kind = kindOf(k);
      const expected = /^r[rfmq][13]?@\d{4}$/.test(k) ? resolve(k, rf) : undefined;
      factCount += 1;
      if (!kind || expected === undefined || expected === null) { fail(where, `figure "${innerText(m[2])}" has an unknown key ${k}`); continue; }
      check(attr(m[1], 'value') === String(expected) && innerText(m[2]) === F[kind](expected), where, `${k}: "${innerText(m[2])}" against the file's ${expected}`);
    }
    // No pacing word, banned word, rank word or method copy in the page's own text (the hero, the line, the table, the ways on).
    const own = textOf(main.replace(/<section id="other-courses"[\s\S]*$/, '').replace(/<div class="reading-crumbs[\s\S]*?<\/div>/, ''));
    const pacing = PACING.exec(own);
    check(!pacing, where, `a pacing word "${pacing && pacing[0]}": …${pacing ? own.slice(Math.max(0, pacing.index - 50), pacing.index + 30) : ''}…`);
    const rank = RANK.exec(own);
    check(!rank, where, `rank word "${rank && rank[0]}"`);
    for (const [pattern, label] of BANNED) check(!pattern.test(textOf(body)), where, `${label} on the page`);
    for (const [pattern, label] of METHOD) for (const m of main.matchAll(OWN_COPY)) check(!pattern.test(ownWords(textOf(m[2]))), where, `${label} in the page's own copy`);
    // The ways on: the runner search (2026-12-22 (the site-ten review, round 2): the planner is the hero's action), with no course preset; every link to an exported page.
    const ways = [...(sectionOf(body, 'find') ?? '').matchAll(/<a\b[^>]*href="([^"]+)"/g)].map((m) => decode(m[1]));
    check(JSON.stringify(ways) === JSON.stringify(['/runners']), where, `the ways on are ${ways.join(', ')}`);
    for (const href of [...main.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map((m) => decode(m[1]))) {
      if (/^(https?:|mailto:|#)/.test(href)) continue;
      const url = new URL(href, 'https://splithappens.run');
      check(exported(url.pathname), where, `${href} is not an exported page`);
      check(!url.searchParams.has('course') && !url.searchParams.has('race'), where, `${href} carries a course preset`);
    }
    const types = [...full.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap((m) => [].concat(JSON.parse(m[1])).map((x) => x['@type']));
    check(JSON.stringify(types) === '["BreadcrumbList"]', where, `structured data ${types}`);
  }

  // /courses: the ItemList of every course page in A to Z order, and the breadcrumbs.
  {
    const where = '/courses';
    const full = fs.readFileSync(path.join(OUT, 'courses.html'), 'utf8');
    const blocks = [...full.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap((m) => [].concat(JSON.parse(m[1])));
    const list = blocks.find((b) => b['@type'] === 'ItemList');
    check(blocks.some((b) => b['@type'] === 'BreadcrumbList'), where, 'no BreadcrumbList');
    // Every course page, full or list-only, A to Z.
    // 2026-12-24: every list A to Z sorts by the name shown, so the Marine Corps Marathon (keyed "Washington") stands under M.
    const byName = (a, b) => NAMES.display(a).localeCompare(NAMES.display(b));
    const alpha = [...PAGES].sort(byName);
    // The ItemList names every race with a page (course and results pages, November 19, 2026), A to Z by the name its row shows.
    const resultsNamed = RESULTS.map((p) => { const name = shownName(raceFileOf(p.slug)); return { key: name, slug: p.slug, name }; });
    const listed = [...alpha.map((city) => ({ key: city, slug: slugOf(city), name: null })), ...resultsNamed].sort((a, b) => byName(a.key, b.key));
    const raceOf = (city) => facts.get(city)?.race ?? (((cohort.editions.filter((e) => e.city === city && e.race).sort((a, b) => a.year - b.year).at(-1) ?? {}).race) || `${city} Marathon`).replace(/^PZU\s+/, '').replace(/^Washington Marathon$/, NAMES.noun(NAMES.MCM));
    check(list && list.numberOfItems === listed.length && list.itemListElement.length === listed.length && listed.length === RACE_PAGES.length, where, 'no ItemList of every race with a page');
    if (list) list.itemListElement.forEach((item, i) => {
      const it = listed[i];
      check(item['@type'] === 'ListItem' && item.position === i + 1 && item.url === `https://splithappens.run/courses/${it.slug}` && item.name === (it.name ?? raceOf(it.key)), where, `item ${i + 1}: ${JSON.stringify(item)}`);
    });
    // Each row's sustained-slowdown share is the one its course page leads with (the story data, without copy
    // editions, in whole percent), and no row carries coverage copy.
    const rows = new Map([...markup(full).matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].filter((m) => attr(m[1], 'class') === 'course-index-row')
      .map((m) => [(attr(m[1], 'href') ?? '').replace(/^\/courses\//, ''), m[2]]));
    // 2026-12-22: a course whose page has no finish time is a link under "Every marathon", not a row with nothing to say.
    check(rows.size === PAGE_CITIES.length + RESULTS.length, where, `${rows.size} rows for ${PAGE_CITIES.length} course pages and ${RESULTS.length} results pages`);
    // A results page's row: its figure the race's reading where race.reading's guard holds, else a dash; no pacing word.
    for (const rp of RESULTS) {
      const row = rows.get(rp.slug) ?? '';
      const n = N.getNugget('race.reading', { city: rp.label });
      // The reading is floored to the minute, as a race clock reads (3:59:36 is 3:59).
      const floorHm = (v) => { const m = Math.floor(v / 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
      const d = /<data\b([^>]*)>([\s\S]*?)<\/data>/.exec(row);
      check(n.guard ? !!d && attr(d[1], 'data-k') === `reading@${rp.slug}` && attr(d[1], 'value') === String(raceFileOf(rp.slug).reading.median_s) && innerText(d[2]) === floorHm(raceFileOf(rp.slug).reading.median_s) : !d, where, `the ${rp.label} row: ${d ? innerText(d[2]) : 'no figure'}`);
      check(!/\bpac(?:e|ing)\b|slowdown/i.test(textOf(row)), where, `the ${rp.label} row has a pacing word`);
      // 2026-12-22: the small line is the place and how many years the race's page lists, one edition a year; the breakdown
      // of its editions by tier ("6 editions: 5 verified, …") is on the race's own page.
      const own = raceFileOf(rp.slug).editions.filter((e) => e.review !== 'copy'), n1 = new Set(own.map((e) => e.year)).size;
      const meta = textOf(/<span class="course-index-meta">([\s\S]*?)<\/span><\/span>/.exec(row)?.[1] ?? '').replace(/\u00a0/g, ' ');
      check(own.length === n1 && new RegExp(`(?:^| )${n1} ${n1 === 1 ? 'year' : 'years'}$`).test(meta) && !/verified|editions/i.test(meta) && meta.replace(/ · /, ' ') === `${placeFor(raceFileOf(rp.slug)) ? `${placeFor(raceFileOf(rp.slug))} ` : ''}${n1} ${n1 === 1 ? 'year' : 'years'}`, where, `the ${rp.label} row's small line "${meta}" against ${n1} years`);
    }
    // Every marathon: the on-demand list, inside an element recordings leave out (AGENTS rule 18), with its filter;
    // none of its rows is in the first load (the list is fetched from directory.json), and no sort by tier exists.
    const every = sectionOf(markup(full), 'every-race') ?? '';
    // 2026-12-19: the search of every marathon moved to the top of the page (one path, a box, in place of a button and
    // a list); it stays inside an element recordings leave out, and the browsable list under "Every marathon" has no box.
    const find = /<section class="courses-find"[\s\S]*?<\/section>/.exec(markup(full))?.[0] ?? '';
    check(/class="race-finder is-search ph-no-capture"/.test(find) && /<input\b[^>]*id="race-find"/.test(find) && !/class="race-row"/.test(find), where, 'the search of every marathon is missing, ships rows, or recordings would hold what is typed');
    check(new RegExp(`placeholder="Search ${F.count(N.getNugget('courses.index').values.races)} marathons"`).test(find), where, 'the search box does not say how many marathons it searches');
    check(markup(full).indexOf('class="courses-find"') < markup(full).indexOf('class="course-index"'), where, 'the search is not above the lists');
    check(/class="race-finder ph-no-capture"/.test(every) && !/<input\b/.test(every), where, 'the list of every marathon is missing, or recordings would hold it');
    check(!/class="race-row"/.test(every), where, 'rows of every marathon ship in the first load');
    // December 19, 2026 (the site-ten review, round 1): one search on the page (the "Find any marathon" jump is gone)
    // and no row until the visitor types or asks for all; in their place the count, recounted from the directory.
    {
      const dirRaces = JSON.parse(fs.readFileSync(path.join(root, 'public/data/races/directory.json'), 'utf8')).races.length;
      // (Merged the same day with the index pages' review: the box is at the top of the page and says the count, and
      // "Every marathon" holds the one button that asks for all of them; both counts are the directory's.)
      const all = textOf(/<button\b[^>]*class="[^"]*race-finder-all[^"]*"[^>]*>([\s\S]*?)<\/button>/.exec(every)?.[1] ?? '');
      // 2026-12-22: it opens the first fifty, so it no longer promises all of them; the count stands in the heading.
      check(all === 'Browse the list', where, `the list's button "${all}" against ${dirRaces} races in the directory`);
      check(new RegExp(`placeholder="Search ${dirRaces.toLocaleString('en-US')} marathons"`).test(find), where, `the search box's count against ${dirRaces} races in the directory`);
      check(!/courses-jump|Find any marathon/.test(full) && (full.match(/type="search"/g) ?? []).length === 1, where, 'more than one search entry on /courses');
      check(!/data-reading/.test(full), where, 'the reading bar is on /courses');
    }
    check(!/sort[^"]*tier|tier[^"]*sort/i.test(every), where, 'a sort by tier');
    // 2026-12-22: the list-only courses, named with what their pages lack, in the line under "Every marathon".
    {
      const line = /<p class="course-index-key">([\s\S]*?)<\/p>/.exec(every)?.[1] ?? '';
      const linked = [...line.matchAll(/<a\b([^>]*)>/g)].map((m) => attr(m[1], 'href')).filter((h) => h?.startsWith('/courses/')).sort();
      check(JSON.stringify(linked) === JSON.stringify(LIST_CITIES.map((c) => `/courses/${slugOf(c)}`).sort()) && (!LIST_CITIES.length || /without finish times/.test(textOf(line))), where, `the courses without finish times are not linked under "Every marathon": ${linked}`);
    }
    for (const city of PAGE_CITIES) {
      const row = rows.get(slugOf(city)) ?? '';
      const data = [...row.matchAll(/<data\b([^>]*)>([\s\S]*?)<\/data>/g)], d = data.find((m) => attr(m[1], 'data-k') === 'slowdown.r');
      const s0 = facts.get(city).s.slowdown;
      { // 2026-12-22: under A–Z, the page's first view, the median finish (a share with no unit a newcomer knows was the default).
        const m0 = facts.get(city).s.median_s, min = Math.floor(m0 / 60), md = /<span class="f-median">([\s\S]*?)<\/data>/.exec(row)?.[0] ?? '', t = data.find((m) => attr(m[1], 'data-k') === `median@${slugOf(city)}`);
        check(md && t && attr(t[1], 'value') === String(m0) && innerText(t[2]) === `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`, where, `the ${city} row's median finish ${t ? innerText(t[2]) : 'is missing'} against ${m0} s`);
      }
      check(d && attr(d[1], 'data-k') === 'slowdown.r' && attr(d[1], 'value') === String(s0) && innerText(d[2]) === F.pct0(s0), where, `the ${city} row: ${d ? innerText(d[2]) : 'no share'} against the page's ${F.pct0(s0)}`);
      // 2026-12-22: "13 years · 114 ft climb": the years the figures rest on (round 3: no "counted", a word that asked why).
      {
        const n1 = facts.get(city).s.editions;
        const line = textOf(/<span class="m-default">([\s\S]*?)(?:<\/span>)/.exec(row)?.[1] ?? '').replace(/\u00a0/g, ' ').split(' · ')[0].trim();
        check(line === `${n1} ${n1 === 1 ? 'year' : 'years'}`, where, `the ${city} row's years "${line}" against ${n1}`);
        // The start temperature: the middle of the race mornings the course page uses, in degrees Fahrenheit, and their range.
        const t = courses.weather.editions.filter((e) => e.city === city).map((e) => e.temp).sort((a, b) => a - b), f1 = (c) => (c * 1.8 + 32).toFixed(0);
        const mid = t.length ? (t[Math.floor((t.length - 1) / 2)] + t[Math.ceil((t.length - 1) / 2)]) / 2 : null;
        const shown = textOf(/<span class="f-temp">([\s\S]*?)<\/span>/.exec(row)?.[1] ?? ''), range = textOf(/<span class="m-temp">([\s\S]*?)<\/span>/.exec(row)?.[1] ?? '');
        check(mid === null ? shown === 'Not recorded' : shown.startsWith(`${f1(mid)}°F`), where, `the ${city} row's typical start temperature "${shown}" against ${mid === null ? 'none' : f1(mid)}`);
        check(t.length < 2 || range === `${f1(t[0])}–${f1(t.at(-1))}°F over the years`, where, `the ${city} row's range of start temperatures "${range}"`);
      }
      check(!/with complete splits|supplied/i.test(textOf(row)), where, `the ${city} row carries coverage copy: "${textOf(row)}"`);
    }
    // The list opens A–Z (the share's order is course comparison's finding; critic round 4), and the courses with fewer than three editions are marked (their share drawn quieter).
    const index = /<ol class="course-index"[^>]*>([\s\S]*?)<\/ol>/.exec(markup(full));
    const order = [...(index?.[1] ?? '').matchAll(/href="\/courses\/([^"?#]+)/g)].map((m) => m[1]);
    // 2026-12-19: the sorted list holds the courses with pacing figures only; a course whose page lists its editions
    // has no figure to order by and sits with the results pages (it was an empty second row of a list headed by pacing).
    const alphaFull = [...PAGE_CITIES].sort((a, b) => NAMES.display(a).localeCompare(NAMES.display(b)));
    check(index && /data-sort="az"/.test(index[0]) && JSON.stringify(order) === JSON.stringify(alphaFull.map(slugOf)), where, `the list does not open A–Z: ${order.join(', ')}`);
    const second = /<ol class="course-index is-results"[^>]*>([\s\S]*?)<\/ol>/.exec(markup(full))?.[1] ?? '';
    const secondOrder = [...second.matchAll(/href="\/courses\/([^"?#]+)/g)].map((m) => m[1]);
    const secondWant = [...resultsNamed].map((r) => ({ key: r.name, slug: r.slug })).sort((a, b) => a.key.localeCompare(b.key)).map((r) => r.slug);
    check(JSON.stringify(secondOrder) === JSON.stringify(secondWant), where, `the second list is not the results pages, A–Z: ${secondOrder.join(', ')}`);
    // The counts the page prints are the lists' own rows, and they add up to every race with a page. 2026-12-22: the headings
    // say how many and what their pages hold (2026-12-23: "26 races with pace at every 5K"; neither "start to finish" nor "full pacing" said what sets them apart), and
    // the dek says what a page shows, so it holds no count.
    const h2s = [...markup(full).matchAll(/<h2[^>]*class="courses-h2"[^>]*>([\s\S]*?)<\/h2>/g)].map((m) => textOf(m[1]).replace(/\s+/g, ' ').trim());
    const everyRace = F.count(N.getNugget('courses.index').values.races);
    check(JSON.stringify(h2s) === JSON.stringify([`${order.length} races with pace at every 5K`, `${secondOrder.length} more races with finish times`, `Every marathon ${everyRace}`]), where, `the lists' headings read ${JSON.stringify(h2s)}; their rows ${order.length}, ${secondOrder.length} and ${everyRace}`);
    check(order.length + secondOrder.length + LIST_CITIES.length === RACE_PAGES.length, where, `the lists hold ${order.length} + ${secondOrder.length} and ${LIST_CITIES.length} without finish times of ${RACE_PAGES.length} pages`);
    // The figure has a label in the words of its sort at the head of every column (three in the markup, the style sheet shows
    // as many as there are columns; read out once), and no chapter plate or reading bar. 2026-12-22: one label over the
    // last of three columns left two unlabelled; "sustained slowdown" links its definition in the line over the list.
    // 2026-12-23: and what the small line counts at the left ("10 years" alone read as the race's age), on both lists.
    // 2026-12-23: the first list's years are those with full splits, which can be fewer than the page has results for
    // (London, Dubai), so its head says so; the second list's years are every year its page lists, checked above.
    const heads = (start) => { const cell = `<i>${start}</i> <b>Median finish</b></span>`; return `<p class="course-index-head"><span>${cell}<span aria-hidden="true">${cell}<span aria-hidden="true">${cell}</p>`; };
    for (const start of ['Years with full splits', 'Years of results']) check(markup(full).split(heads(start)).length === 2, where, `no head "${start}, Median finish" over each column of its list, once`);
    check(!/data-reading=|class="chapter-end"|reading-crumbs/.test(markup(full)), where, 'an index page carries the chapter plate, the reading bar or the chapter foot');
    // 2026-12-23: a course without a route says so in the picture's place (the slot was empty and read as a picture that failed to load); none is invented, so a course has the words exactly when it has no route.
    for (const city of PAGE_CITIES) {
      const cell = /<span class="course-index-face">([\s\S]*?)<\/span><span class="course-index-name">/.exec(rows.get(slugOf(city)) ?? '')?.[1];
      check(geometry.some((g) => g.city === city) ? /^<svg\b[^>]*class="route-face/.test(cell ?? '') : cell === '<small class="course-index-none">No map</small>', where, `the ${city} row's face is neither its route nor "No map": ${String(cell).slice(0, 80)}`);
    }
    check(!/<ol class="course-index is-foot"/.test(markup(full)), where, 'the A–Z list sets the fewer-edition courses apart');
    const fewMarked = [...(index?.[1] ?? '').matchAll(/<li class="is-few"><a\b[^>]*href="\/courses\/([^"?#]+)/g)].map((m) => m[1]).sort();
    // Fewer than three editions with a row, and the list-only courses (none): their place under the share's order is apart.
    const fewSlugs = PAGE_CITIES.filter((c) => facts.get(c).s.editions < 3).map(slugOf).sort();
    check(JSON.stringify(fewMarked) === JSON.stringify(fewSlugs), where, `the courses marked as fewer than three editions are ${fewMarked}, not ${fewSlugs}`);
    // 2026-12-22 (round 3): the first view needs no key: a median finish is a figure a runner knows.
    check(!/<p class="course-index-key"/.test(sectionOf(markup(full), 'pages') ?? ''), where, 'a key paragraph over the list on the page\'s first view');
    // One list (section 00): the H1 and the dek, then the courses. The spread across courses (19–46%) is course
    // comparison's finding alone, so /courses draws no reading figure (critic round 2).
    check(!/class="reading-figure/.test(markup(full)), where, '/courses draws a reading figure: the spread across courses belongs to course comparison');
    const dek = textOf(/<p class="index-dek">([\s\S]*?)<\/p>/.exec(markup(full))?.[1] ?? ''); // 2026-12-19: the index pages' one head
    check(dek.length > 0 && !/supplied|route file/i.test(dek), where, `the /courses dek names a data source or is missing: "${dek}"`);
    const main = /<main\b[\s\S]*<\/main>/.exec(markup(full))?.[0] ?? '';
    const rank = RANK.exec(textOf(main));
    check(!rank, where, `rank word "${rank && rank[0]}"`);
    for (const [pattern, label] of BANNED) check(!pattern.test(textOf(main)), where, `${label} on the page`);
  }
  // 2026-12-24: the hills page's table prints each 5K's climb, the same figure as the course page's, and no net change: its
  // supplied net (Boston's 0–5K −238 ft, 20–25K −22) was a second value for the planner's (−235 and −41).
  {
    const where = '/analyses/hills-and-pacing', main = markup(fs.readFileSync(path.join(OUT, 'analyses/hills-and-pacing.html'), 'utf8'));
    const [, name = '', table = ''] = /<p class="values-caption"[^>]*>([^<]*) by section: the climbing[\s\S]*?(<table\b[\s\S]*?<\/table>)/.exec(main) ?? [];
    const cells = (row, tag) => [...row.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => norm(textOf(m[1])));
    const rows = [...table.matchAll(/<tr\b[\s\S]*?<\/tr>/g)].map((m) => m[0]);
    check(cells(rows[0] ?? '', 'th').join('|') === 'Section|Climbing|Against elsewhere', where, `its table's columns: ${cells(rows[0] ?? '', 'th').join(', ') || 'missing'}`);
    const city = CITIES.find((c) => c === name);
    const terrain = city ? facts.get(city)?.terrain : null;
    check(!!terrain && rows.length === 10 && terrain.every((x, i) => cells(rows[i + 1], 'td')[0] === `+${F.ft(x.gain_m)}`), where, `its climbs are not ${city ?? 'a known course'}'s own, as the course page prints them`);
  }
  words.sort((a, b) => a[1] - b[1]);
  console.log(`Course pages: ${PAGE_CITIES.length} full pages and ${LIST_CITIES.length} that list their editions, ${RESULTS.length} results pages, ${factCount} printed figures checked; ${climbsCompared} climbs by 5K the same here and on the hills page; ${instruments.length} route instruments recounted (${instruments.filter((i) => / corrected$/.test(i)).length} on a corrected profile); ${words[0][1]}–${words[words.length - 1][1]} words of main text (${words[0][0]} to ${words[words.length - 1][0]}).`);
}

if (failures.length) {
  console.error(`verify-courses: ${failures.length} problem${failures.length === 1 ? '' : 's'}`);
  for (const line of failures.slice(0, 60)) console.error(`  ${line}`);
  process.exit(1);
}
console.log(html ? 'verify-courses --html: every course page and /courses passed.' : `verify-courses: helpers and the recount passed for ${CITIES.length} courses of the story data (${shards.size} runner-context shards), ${PAGE_CITIES.length} full course pages and ${LIST_CITIES.length} that list their editions.`);
