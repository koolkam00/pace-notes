// Independent reconciliation of the Pace Notes story analyses (public/data/insights).
// It does not import the Python builders or trust their cohorts: the eligible
// finishes are rebuilt from the checksum-verified marathon cohort (analysis/marathon-cohort,
// read through scripts/lib/cohort.cjs; from the runner lookup's profile shards until
// November 14, 2026) and held once in bounded typed arrays (one Float64Array of nine
// cumulative times per finish).
// Families without a recount here (for example a later kick.json)
// still receive the provenance, inventory, threshold, identity and copy checks and
// are named in the summary, so they are never mistaken for recounted results.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const zlib = require('node:zlib'), assert = require('node:assert/strict');
const cohortReader = require('./lib/cohort.cjs');
const { policyEditions, policySha256 } = require('./lib/edition-policy.cjs');

const started = Date.now();
const root = path.resolve(__dirname, '..'), args = process.argv.slice(2), options = {};
const usage = 'Usage: node scripts/verify-insights.cjs [--input insights-directory] [--data-root public-data-directory] [--cohort cohort-directory]';
assert.ok(args.length % 2 === 0 && args.length <= 6, usage);
for (let i = 0; i < args.length; i += 2) {
  assert.ok(['--input', '--data-root', '--cohort'].includes(args[i]) && !(args[i] in options) && args[i + 1], usage);
  options[args[i]] = path.resolve(args[i + 1]);
}
const dataRoot = options['--data-root'] || path.join(root, 'public/data');
const input = options['--input'] || path.join(dataRoot, 'insights');
const cohortRoot = options['--cohort'] || cohortReader.ROOT;
const analysisDir = path.join(root, 'analysis');

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const finite = x => typeof x === 'number' && Number.isFinite(x);
const integer = (x, minimum = 0) => Number.isSafeInteger(x) && x >= minimum;
const near = (actual, expected, label, tolerance = 1.1e-6) => assert.ok(finite(actual) && finite(expected)
  && Math.abs(actual - expected) <= tolerance, `${label}: ${actual} != ${expected}`);
const sum = values => values.reduce((a, b) => a + b, 0);
// A share a page prints with one decimal must print as the exact recount does: the page rounds the stored value once
// (lib/course-page.ts pct), so the stored digits must not round it a first time (insights_stats.SHARE_DIGITS).
const pct1 = share => (share * 100).toFixed(1);
const printedOnce = (stored, exact, label) => assert.equal(pct1(stored), pct1(exact),
  `${label}: the stored share prints as ${pct1(stored)}% but the exact share is ${pct1(exact)}%`);
// Method prose counts: insights_stats.count_phrase.
const countPhrase = (n, noun) => (n === 0 ? `no ${noun}s` : n === 1 ? `1 ${noun}` : `${n.toLocaleString('en-US')} ${noun}s`);
const MIN_CELL = 100, REPLAY_SAMPLE = 1500;
const points = [5, 10, 15, 20, 25, 30, 35, 40, 42.195];
// The builder's np.diff([0, *points]) makes the last section 2.1950000000000003 km.
// Using the same doubles reproduces relative paces, letters and centroids bit for bit.
const lengths = points.map((km, i) => km - (i ? points[i - 1] : 0));
const weights = lengths.map(km => Math.sqrt(km / 5));
// insights_data.faster_pace: strictly faster, with an exact tie not faster. In those doubles a final 2.195 km at
// exactly the 35–40 km pace (439 s against 1,000 s) divides out 1e-16 faster.
const PACE_TIE = 1e-12;
const fasterPace = (pace, reference) => pace / reference - 1 < -PACE_TIE;
const ageLabels = ['Unknown', '18–24', ...Array.from({ length: 13 }, (_, i) => `${25 + 5 * i}–${29 + 5 * i}`)];
// Same normalisation as analysis/build_fast_start.py gender_code: 0 other/not recorded, 1 men, 2 women.
function genderCode(sex) {
  assert.ok(sex === null || sex === undefined || typeof sex === 'string', 'Recorded gender is text or missing');
  const value = (sex || '').trim().toLowerCase();
  return ['m', 'male', 'man', 'men'].includes(value) ? 1 : ['f', 'female', 'woman', 'women'].includes(value) ? 2 : 0;
}
const exactAge = age => typeof age === 'number' && Number.isInteger(age) && age >= 18 && age < 90;
// Python round() and np.round: round half to even on the exact double.
function rint(value) {
  const floor = Math.floor(value), rest = value - floor;
  return rest > .5 ? floor + 1 : rest < .5 ? floor : floor % 2 === 0 ? floor : floor + 1;
}
function median(values) {
  const sorted = Float64Array.from(values).sort(), half = sorted.length >> 1;
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
}
const quantile = (sorted, fraction) => {
  const position = (sorted.length - 1) * fraction, lower = Math.floor(position), upper = Math.min(lower + 1, sorted.length - 1);
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
};
function bound(sorted, value, inclusive) {
  let lo = 0, hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < value || inclusive && sorted[mid] === value) lo = mid + 1; else hi = mid;
  }
  return lo;
}
// 1-based rank among a sorted field, ties sharing the mean of their positions.
const averageRank = (sorted, value) => (bound(sorted, value, false) + 1 + bound(sorted, value, true)) / 2;
// Index j of [start + width*j, start + width*(j+1)) using exact comparisons, or -1.
function bandIndex(value, start, width, count) {
  if (!(value >= start)) return -1;
  let j = Math.floor((value - start) / width);
  while (j > 0 && value < start + width * j) j--;
  while (value >= start + width * (j + 1)) j++;
  return j < count ? j : -1;
}
const clock = minutes => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
const markKind = K => K % 60 === 0 ? 'hour' : K % 30 === 0 ? 'half-hour' : K % 15 === 0 ? 'quarter'
  : K % 10 === 0 ? 'ten' : K % 5 === 0 ? 'five' : 'minute';
// insights_round.cliff_index: the step into the mark against the neighbouring steps.
const cliffIndex = (count, K) => Math.exp(Math.log(count(K - 1) / count(K))
  - .5 * (Math.log(count(K - 3) / count(K - 2)) + Math.log(count(K + 2) / count(K + 3))));
const EVEN_SENTENCE = (3 ** 9 - 1) / 2; // nine 'E' letters
const decode = code => Array.from({ length: 9 }, (_, k) => 'FES'[Math.floor(code / 3 ** (8 - k)) % 3]).join('');
const normaliseName = text => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Per-finish measures read nine cumulative times at offset o of a Float64Array.
function relativePace(times, o, out) {
  const average = times[o + 8] / 42.195;
  for (let k = 0; k < 9; k++) out[k] = 100 * ((times[o + k] - (k ? times[o + k - 1] : 0)) / lengths[k] / average - 1);
  return out;
}
function sustained(times, o) {
  const baseline = (times[o + 3] - times[o]) / 15;
  for (let k = 4; k < 8; k++) if ((times[o + k] - times[o + k - 1]) / lengths[k] / baseline - 1 + 1e-12 >= .25) return true;
  return false;
}
function sentence(R) {
  let code = 0;
  for (let k = 0; k < 9; k++) code = code * 3 + (R[k] < -3 ? 0 : R[k] > 3 ? 2 : 1);
  return code;
}
function nearest(R, classifier) {
  let best = -1, bestDistance = Infinity;
  classifier.centroids.forEach((centroid, j) => {
    let distance = 0;
    for (let k = 0; k < 9; k++) {
      const d = Math.min(Math.max(R[k], classifier.clip_lo[k]), classifier.clip_hi[k]) * weights[k] - centroid[k];
      distance += d * d;
    }
    if (distance < bestDistance) { best = j; bestDistance = distance; }
  });
  return best;
}
const mean = values => sum(values) / values.length;
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
// Sorts a (sub)array in place and returns np.median (the mean of the two middle values for even n).
function sortedMedian(values) {
  values.sort();
  const half = values.length >> 1;
  return values.length % 2 ? values[half] : (values[half - 1] + values[half]) / 2;
}
// Python str.strip().casefold() for race names (upper then lower also folds ß and final sigma).
const foldName = text => text.trim().toUpperCase().toLowerCase();
// np.polyfit(x, y, 1) slope with R² about the mean (insights_courses.pooled_fit).
function pooledFit(x, y) {
  const mx = mean(x), my = mean(y);
  let sxy = 0, sxx = 0, syy = 0;
  x.forEach((v, i) => { sxy += (v - mx) * (y[i] - my); sxx += (v - mx) ** 2; syy += (y[i] - my) ** 2; });
  const slope = sxy / sxx;
  return { slope, r2: 1 - sum(x.map((v, i) => (y[i] - my - slope * (v - mx)) ** 2)) / syy };
}
// Course-demeaned OLS with one regressor (insights_courses.Within): groups are [x values, y values] per course.
function withinFit(groups) {
  const X = [], Y = [];
  for (const [xs, ys] of groups) {
    const mx = mean(xs), my = mean(ys);
    xs.forEach((v, i) => { X.push(v - mx); Y.push(ys[i] - my); });
  }
  const slope = sum(X.map((v, i) => v * Y[i])) / sum(X.map(v => v * v));
  return { slope, r2: 1 - sum(X.map((v, i) => (Y[i] - slope * v) ** 2)) / sum(Y.map(v => v * v)) };
}
// insights_replay.position: distance at a clock time, at constant speed within each recorded section.
const KM = [0, ...points];
function position(times, o, clockS) {
  if (clockS >= times[o + 8]) return 42.195;
  let j = 0;
  while (times[o + j] <= clockS) j++;
  const start = j ? times[o + j - 1] : 0;
  return KM[j] + (clockS - start) / (times[o + j] - start) * (KM[j + 1] - KM[j]);
}

// Boundary and counterexample checks protect the re-implemented definitions.
assert.deepEqual([null, 'M', ' female ', 'Men', 'W', 'X'].map(genderCode), [0, 1, 2, 1, 0, 0]);
assert.deepEqual([0.5, 1.5, 2.5, 2.4999999, 2.5000001, 7].map(rint), [0, 2, 2, 2, 3, 7], 'Half-to-even rounding');
assert.deepEqual([null, 17, 18, 35.5, 89, 90].map(exactAge), [false, false, true, false, true, false]);
const tieField = Float64Array.from([3, 1, 3, 2]).sort();
assert.deepEqual([3, 1, 3, 2].map(v => averageRank(tieField, v)), [3.5, 1, 3.5, 2], 'Tied clock times share the average rank');
assert.deepEqual([149.999, 150, 164.999, 165, 389.999, 390].map(v => bandIndex(v, 150, 15, 16)), [-1, 0, 0, 1, 15, -1]);
const even = Float64Array.from(points, km => km * 300);
assert.ok(relativePace(even, 0, new Float64Array(9)).every(v => Math.abs(v) < 1e-9), 'Even pacing has zero relative pace');
assert.equal(decode(sentence([-3.0000001, -3, 3, 3.0000001, 0, 0, 0, 0, 0])), 'FEESEEEEE', 'Letters are strict beyond ±3%');
assert.equal(sentence(new Float64Array(9)), EVEN_SENTENCE);
assert.ok(439 / lengths[8] < 1000 / 5 && !fasterPace(439 / lengths[8], 1000 / 5) && fasterPace(438 / lengths[8], 1000 / 5), 'An exact pace tie is not faster');
assert.deepEqual([pct1(0.3025), pct1(0.3024828147)], ['30.3', '30.2'], 'Four stored digits round Chicago 2018 twice; ten do not');
assert.deepEqual([0, 1, 15, 1234].map(n => countPhrase(n, 'edition')), ['no editions', '1 edition', '15 editions', '1,234 editions']);
assert.equal(sustained(even, 0), false);
assert.equal(sustained(Float64Array.from(even, (t, i) => t + (i >= 7 ? 375 : 0)), 0), true, 'Exactly 25% over 35–40 km qualifies');
assert.equal(sustained(Float64Array.from(even, (t, i) => t + (i === 8 ? 2000 : 0)), 0), false, 'The final 2.195 km alone cannot qualify');
near(cliffIndex(m => 1000 * 1.1 ** -m, 200), 1, 'A smooth geometric histogram has no cliff', 1e-9);
assert.deepEqual([240, 210, 165, 170, 175, 151].map(markKind), ['hour', 'half-hour', 'quarter', 'ten', 'five', 'minute']);
assert.equal(clock(225), '3:45');
assert.equal(sortedMedian(Float64Array.from([4, 1, 3, 2])), 2.5); assert.equal(sortedMedian(Float64Array.from([5, 1, 3])), 3);
assert.equal(foldName(' Straße Marathon '), foldName('STRASSE marathon'), 'Race names compare trimmed and case-folded');
const lineFit = pooledFit([1, 2, 3, 4], [3, 5, 7, 9]);
near(lineFit.slope, 2, 'Pooled slope of an exact line', 1e-12); near(lineFit.r2, 1, 'Pooled R² of an exact line', 1e-12);
const shiftedFit = withinFit([[[1, 2, 3], [10, 13, 16]], [[5, 7], [0, 6]], [[4], [99]]]);
near(shiftedFit.slope, 3, 'Course intercepts and a single-edition course do not move the within slope', 1e-12); near(shiftedFit.r2, 1, 'Within R²', 1e-12);
near(position(even, 0, 300 * 21.0975), 21.0975, 'Even runner at half the finish clock', 1e-9);
near(position(even, 0, 300 * 41), 41, 'Position inside the final 2.195 km section', 1e-9);
assert.equal(position(even, 0, even[8]), 42.195, 'Finished runners stand at 42.195 km');

// 1. Provenance: adopted release, exact cohort and context manifests, the edition policy, every script hash.
// The marathon cohort (analysis/marathon-cohort) is what the stories read since November 14, 2026. The insights
// manifest and every family file keep the field names they had while the stories read the runner lookup:
// `runner_manifest_sha256` is the SHA-256 of the cohort manifest's exact bytes and `runner_manifest_as_of` its `as_of`.
const pin = read(path.join(analysisDir, 'release.json'));
// verifiedManifest makes the reader's checks: the adopted release, the nine checkpoints, the canonical record join,
// every script the cohort names against the checkout, counts that agree and a race date for every counted edition.
const { manifest: cohort, sha256: cohortSha } = cohortReader.verifiedManifest(pin, cohortRoot, analysisDir);
const contextPath = path.join(dataRoot, 'runner-context/manifest.json');
const contextBytes = fs.readFileSync(contextPath);
const context = JSON.parse(contextBytes);
const contextSha = hash(contextBytes);
const manifest = read(path.join(input, 'manifest.json'));
assert.equal(manifest.schema_version, 1, 'Insights manifest schema');
assert.equal(cohort.release_tag, pin.tag, 'Adopted marathon cohort'); assert.equal(context.release_tag, pin.tag, 'Adopted runner context');
assert.equal(manifest.release_tag, pin.tag, 'Insights use the adopted release');
assert.equal(manifest.runner_manifest_sha256, cohortSha, 'Exact cohort manifest binding');
assert.equal(manifest.context_manifest_sha256, contextSha, 'Exact runner-context manifest binding');
assert.equal(context.runner_manifest_sha256, cohortSha, 'Context manifest describes the same cohort manifest');
assert.equal(manifest.runner_manifest_as_of, cohort.as_of); assert.equal(manifest.input_as_of, cohort.input_as_of);
assert.ok(Number.isFinite(Date.parse(manifest.as_of)), 'Calculation timestamp');
assert.deepEqual(cohort.points_km, points);
assert.equal(cohort.linkage.record_join_method, 'canonical_record_id', 'The cohort joins records by their canonical id');
// The builder binds every insights_*.py present when it ran plus its shared builders.
// A module added since (a family still in progress) is reported, never silently trusted.
const boundScripts = Object.keys(manifest.scripts);
for (const name of ['build_insights.py', 'build_fast_start.py', 'insights_data.py', 'insights_stats.py']) assert.ok(boundScripts.includes(name), `Shared script bound: ${name}`);
// The terrain-split builder and model are bound with tools/course-terrain.json (checkCourseTerrain).
const TERRAIN_FILE = 'tools/course-terrain.json', TERRAIN_SCRIPTS = ['build_course_terrain.py', 'terrain_model.py'];
assert.ok(boundScripts.every(name => /^insights_[a-z_]+\.py$/.test(name) || ['build_insights.py', 'build_fast_start.py', ...TERRAIN_SCRIPTS].includes(name)), 'Only story scripts are bound');
const unboundModules = fs.readdirSync(analysisDir).filter(name => /^insights_.*\.py$/.test(name) && !boundScripts.includes(name)).sort();
// The scripts that wrote the cohort (its builder, its reader, the timing rule, the edition policy, the status and
// identity files): the story manifest repeats them, and each must be the checkout's.
const COHORT_SCRIPTS = cohortReader.SCRIPTS;
assert.ok(COHORT_SCRIPTS.length >= 6);
for (const name of COHORT_SCRIPTS) assert.ok(name in cohort.scripts, `Cohort script bound: ${name}`);
assert.deepEqual(manifest.source_scripts, cohort.scripts, 'Cohort source scripts');
for (const [name, digest] of Object.entries({ ...cohort.scripts, ...manifest.scripts })) {
  assert.match(name, /^[a-z_]+\.py$/);
  assert.equal(digest, hash(fs.readFileSync(path.join(analysisDir, name))), `Stale calculation script: ${name}`);
}
assert.equal(manifest.eligible_records, cohort.eligible_records, 'Eligible source records');
// The edition policy the cohort was cut by: the story manifest states its digests and counts (lead ruling R8), the
// list is the one published file those digests name, and the list hashes to the policy digest.
assert.deepEqual(manifest.source_quality, cohort.source_quality, 'The story manifest states the cohort\'s edition policy');
assert.equal(cohort.source_quality.release_tag, pin.tag, 'The edition policy is the adopted release\'s');
const policyRows = policyEditions(cohort.source_quality, 'marathon cohort');
assert.equal(policySha256(cohort.source_quality, policyRows), cohort.source_quality.policy_sha256, 'The published edition list hashes to the policy digest');
assert.deepEqual(manifest.genders, ['Other / not recorded', 'Men', 'Women']); assert.deepEqual(manifest.ages, ageLabels);
assert.ok(Array.isArray(manifest.methodology) && manifest.methodology.every(line => typeof line === 'string' && line.length));

// Inventory: exactly the listed files exist (recursively), each with matching bytes and checksum.
function inventory(directory, prefix = '') {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const relative = prefix + entry.name;
    if (entry.isDirectory()) return inventory(path.join(directory, entry.name), relative + '/');
    assert.ok(entry.isFile(), `${relative}: unexpected non-regular entry in the insights folder`);
    return [relative];
  });
}
const listed = Object.keys(manifest.files), present = inventory(input).filter(file => file !== 'manifest.json');
assert.deepEqual(listed, [...listed].sort(), 'Sorted manifest file map');
assert.deepEqual(present.filter(file => !(file in manifest.files)).sort(), [], 'Unlisted files under the insights folder');
assert.deepEqual(listed.filter(file => !present.includes(file)), [], 'Listed insights files are missing');
const docs = new Map();
for (const file of listed) {
  assert.match(file, /^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)?\.json$|^tools\/[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*){0,2}\.json$/, `${file}: published path`);
  const meta = manifest.files[file], bytes = fs.readFileSync(path.join(input, file));
  assert.deepEqual(Object.keys(meta).sort(), ['bytes', 'sha256'], `${file}: file metadata`);
  assert.equal(bytes.length, meta.bytes, `${file}: bytes`);
  assert.equal(hash(bytes), meta.sha256, `${file}: sha256`);
  try { docs.set(file, JSON.parse(bytes.toString('utf8'))); } catch (error) { assert.fail(`${file}: strict JSON without NaN/Infinity (${error.message})`); }
}
// The builder registers these modules: a module bound at build time must have published its
// family file, and a published family must bind the module that calculated it.
const modules = { 'finish-times': 'insights_round.py', replay: 'insights_replay.py', archetypes: 'insights_archetypes.py',
  positions: 'insights_positions.py', demographics: 'insights_demographics.py', courses: 'insights_courses.py', kick: 'insights_kick.py' };
for (const [family, module] of Object.entries(modules)) {
  assert.equal(`${family}.json` in manifest.files, module in manifest.scripts, `${family}.json is published exactly when ${module} is bound`);
}
// Runner tools: family 'tool-x' publishes tools/x.json (an index listing every shard under tools/x/ with its SHA-256).
const toolModules = { 'tool-projector': ['tools/projector.json', 'insights_tool_projector.py'], 'tool-pace-band': ['tools/pace-band.json', 'insights_tool_paceband.py'],
  'tool-weather-match': ['tools/weather-match.json', 'insights_tool_weather.py'], 'tool-course-goal': ['tools/course-goal.json', 'insights_tool_coursegoal.py'] };
for (const [family, [file, module]] of Object.entries(toolModules)) {
  assert.equal(file in manifest.files, module in manifest.scripts, `${file} is published exactly when ${module} is bound`);
}
const familyOf = file => {
  const parts = file.split('/');
  if (parts[0] === 'tools') return { family: `tool-${parts[1].replace(/\.json$/, '')}`, index: `tools/${parts[1].replace(/\.json$/, '')}.json`, shard: parts.length > 2 };
  return { family: parts[1] ? parts[0] : parts[0].replace(/\.json$/, ''), index: `${parts[0].replace(/\.json$/, '')}.json`, shard: parts.length > 1 };
};
const families = new Map();
for (const [file, doc] of docs) {
  if (file === 'course-geometry.json' || file === TERRAIN_FILE) continue; // own provenance; checked below
  const { family, index, shard } = familyOf(file);
  assert.equal(doc.family, family, `${file}: family label`);
  assert.equal(doc.release_tag, pin.tag, `${file}: release`);
  assert.equal(doc.runner_manifest_sha256, cohortSha, `${file}: exact cohort manifest`);
  if (shard) {
    assert.ok(index in manifest.files, `${file}: belongs to a listed family`);
    if (family.startsWith('tool-')) assert.equal(docs.get(index).shards?.[file], manifest.files[file].sha256, `${file}: listed with its SHA-256 in ${index}`);
    continue;
  }
  if (family.startsWith('tool-')) {
    const listedShards = Object.keys(doc.shards || {}), onDisk = listed.filter(f => f.startsWith(file.replace(/\.json$/, '/')));
    assert.deepEqual(listedShards.sort(), onDisk.sort(), `${file}: index lists exactly its shards`);
  }
  for (const key of ['schema_version', 'input_as_of', 'runner_manifest_as_of', 'eligible_records', 'analysis_n', 'duplicate_edition_screen']) {
    assert.deepEqual(doc[key], manifest[key], `${file}: shared provenance ${key}`);
  }
  assert.ok(typeof doc.method === 'string' && doc.method.length, `${file}: method copy`);
  families.set(family, doc);
}
const geometry = docs.get('course-geometry.json');
if (geometry) {
  assert.equal(geometry.schema_version, 1); assert.equal(geometry.release_tag, pin.tag); assert.equal(geometry.input_as_of, context.input_as_of);
  assert.equal(geometry.course_profiles_sha256, context.input_files['course_profiles.parquet'], 'Course profiles are the adopted context input');
  assert.equal(geometry.script_sha256, hash(fs.readFileSync(path.join(analysisDir, 'build_course_geometry.py'))), 'Stale course geometry script');
  assert.equal(geometry.context_manifest_sha256, contextSha, 'Course geometry binds the current context manifest');
  assert.ok(Number.isFinite(Date.parse(geometry.as_of)) && Array.isArray(geometry.courses) && geometry.courses.length);
  assert.equal(new Set(geometry.courses.map(course => course.city)).size, geometry.courses.length, 'One supplied route per city');
  for (const course of geometry.courses) {
    assert.equal(course.historical_validity_known, false, `${course.city}: route validity is never asserted`);
    assert.ok(course.route.length >= 2 && course.route.length === course.route_km.length && course.route_km[0] === 0);
    assert.ok(course.route.every(xy => xy.length === 2 && xy.every(v => v >= 0 && v <= 1)), `${course.city}: unit-box route`);
    assert.ok(course.route_km.every((km, i) => !i || km >= course.route_km[i - 1]), `${course.city}: route distances increase`);
    assert.equal(course.elevation_m.length, Math.floor(course.distance_km / course.elevation_step_km) + 1, `${course.city}: elevation samples`);
  }
}

// The audited correction registry behind the terrain splits. Its curated structures (bridges) are the only
// id and name fields the terrain file may carry.
const terrainRegistryBytes = fs.readFileSync(path.join(analysisDir, 'course_terrain/corrections.json'));
const terrainRegistry = JSON.parse(terrainRegistryBytes);
const terrainFeatures = new Map(terrainRegistry.courses.map(c => [c.slug, c.features || []]));
const terrainFeatureAt = where => {
  const m = where.match(/^tools\/course-terrain\.json\.courses\[(\d+)\]\.features\[(\d+)\]$/);
  return m ? terrainFeatures.get(docs.get(TERRAIN_FILE)?.courses?.[Number(m[1])]?.slug)?.[Number(m[2])] ?? null : undefined;
};

// 8. Structure: finite numbers, published groups >= 100, no identifiers or names, clean copy.
const identityKey = /^(ids?|rids?|record_?ids?|profile_?ids?|runners?|runner_?ids?|bibs?|bib_?(no|number)|names?|(full|first|last|given|family)_?names?|participants?|participant_?ids?|persons?|person_?ids?)$/i;
// Group sizes: every `n`, plus the named matched-group sizes. Audit rows that carry a
// `reason` (screened or excluded editions) document removals and are not published groups.
const groupKey = key => key === 'n' || /^(women|men|young|older)_n$/.test(key) || key === 'n_comparison' || key === 'matched_weight';
const labelNames = new Set(families.get('archetypes')?.classifier?.names || []);
const copyStrings = new Map();
// The same strings as written, for the runner lookup's own comparison (it drops a trailing country code before it
// normalises, so it is asked about the text itself as well as about the normalised form).
const copyTexts = new Map();
let scannedValues = 0;
function scan(value, where, key) {
  if (Array.isArray(value)) return value.forEach((item, i) => scan(item, `${where}[${i}]`, key));
  if (value && typeof value === 'object') {
    for (const [name, item] of Object.entries(value)) {
      if (name === 'id' && where.startsWith('tools/weather-match.json.editions[')) {
        assert.equal(item, Number(where.match(/\[(\d+)\]$/)[1]), `${where}.id: edition row index`);
      } else if (name === 'name' && where === `${TERRAIN_FILE}.model`) {
        assert.equal(item, 'strava-2017-quadratic', `${where}.name: the terrain model's name`);
      } else if ((name === 'id' || name === 'name') && terrainFeatureAt(where) !== undefined) {
        // A terrain feature: a curated structure from corrections.json, in the same course and order.
        assert.ok(terrainFeatureAt(where) && item === terrainFeatureAt(where)[name], `${where}.${name}: a curated structure from corrections.json`);
      } else if (identityKey.test(name)) {
        // Only the archetype labels may use a name field; anything else could carry a runner identity.
        const values = Array.isArray(item) ? item : [item];
        assert.ok(['name', 'names'].includes(name) && values.every(x => labelNames.has(x)), `${where}.${name}: record identifier or name field`);
      }
      if (groupKey(name) && typeof value.reason !== 'string') {
        // Tool shards store column arrays: one entry per published cell.
        const values = Array.isArray(item) ? item : [item];
        assert.ok(values.length && values.every(x => finite(x) && x >= MIN_CELL), `${where}.${name}: published group below ${MIN_CELL} finishes`);
      }
      scan(item, `${where}.${name}`, name);
    }
    return;
  }
  scannedValues++;
  if (typeof value === 'number') assert.ok(Number.isFinite(value), `${where}: finite number`);
  if (typeof value === 'string') {
    if (key !== 'release_tag') assert.ok(!/private-export|20260912|htw-db-|20261016|20261021|half-snapshot-|runner-links-|master-\d{8}|20261103|pace-notes-marathon-half|20261113|20261130|20261223/.test(value), `${where}: copy cites an internal export label`);
    const normalised = normaliseName(value);
    if (normalised) { copyStrings.set(normalised, where); copyTexts.set(value, where); }
  }
}
for (const [file, doc] of [['manifest.json', manifest], ...docs]) scan(doc, file, null);

// 2. Cohort: read every checksum-verified edition file of the marathon cohort and rebuild the eligible finishes.
// The cohort manifest's `editions` (the editions with a file: counted, or kept for an own-record view) is the edition
// index of every family file, as the runner manifest's list was; an own-record edition is listed and has no finish here.
const editions = cohort.editions, editionKey = (city, year) => `${city}\u0000${year}`;
const editionIndex = new Map(editions.map((edition, i) => [editionKey(edition.city, edition.year), i]));
assert.equal(editionIndex.size, editions.length, 'Editions are unique by city and year');
const screen = manifest.duplicate_edition_screen;
// Retired with the htw-db-2026-10-16-1652 release, which reloaded Chicago 2018 and 2019 (the 0934 screen listed both as copies of 2024).
assert.deepEqual(screen.map(rule => [rule.city, rule.year, rule.duplicate_of]), [], 'Documented duplicate-edition screen');
const duplicate = new Uint8Array(editions.length);
for (const rule of screen) {
  assert.ok(editionIndex.has(editionKey(rule.city, rule.year)) && editionIndex.has(editionKey(rule.city, rule.duplicate_of)), 'Screen matches exactly one edition and its source');
  duplicate[editionIndex.get(editionKey(rule.city, rule.year))] = 1;
}
// The edition policy against the cohort's own lists: a counted edition is not on the policy's list; an own-record
// edition is on it with the own-record flag; every other written edition is on it without the flag, in the category
// the cohort manifest gives it; and the list names no edition the cohort does not know.
const policyByKey = new Map(policyRows.map(row => [editionKey(row.city, row.year), row]));
assert.equal(policyByKey.size, policyRows.length, 'The edition policy lists an edition once');
const excluded = new Set(policyByKey.keys());
assert.deepEqual(cohort.other_editions.columns, cohortReader.OTHER_COLUMNS, 'Columns of the editions without a cohort file');
assert.deepEqual(cohortReader.OTHER_COLUMNS.slice(0, 4), ['city', 'year', 'raw', 'category'], 'The first four columns are the edition, its written records and its policy category');
const otherEditions = cohort.other_editions.rows;
for (const edition of editions) {
  const listed = policyByKey.get(editionKey(edition.city, edition.year));
  assert.ok(['counted', 'own_record'].includes(edition.use), `${edition.city} ${edition.year}: use`);
  if (edition.use === 'counted') assert.equal(listed, undefined, `${edition.city} ${edition.year}: a counted edition is on the edition policy's list`);
  else assert.ok(listed && listed.own_record === true, `${edition.city} ${edition.year}: an own-record edition must be listed by the policy with its own-record flag`);
}
for (const [city, year, , category] of otherEditions) {
  const listed = policyByKey.get(editionKey(city, year));
  assert.ok(listed && listed.own_record === false && listed.category === category && !editionIndex.has(editionKey(city, year)),
    `${city} ${year}: an edition without a cohort file must be listed by the policy, in the same category, without an own-record view`);
}
assert.equal(policyRows.length, otherEditions.length + editions.filter(edition => edition.use === 'own_record').length, 'The policy lists exactly the editions that are not counted');
// The unreconciled (producer-held or partial) editions /methodology names as kept (lib/kept-holds.json, read as JSON so this verifier needs
// no TypeScript or packages): in this release and outside its policy.
for (const { city, year } of read(path.join(root, 'lib', 'kept-holds.json'))[pin.tag] ?? []) {
  assert.ok(editionIndex.has(editionKey(city, year)) && !excluded.has(editionKey(city, year)), `${city} ${year}: a kept hold must be in the release and outside the edition policy`);
}
const capacity = cohort.eligible_records;
const times = new Float64Array(capacity * 9), editionOf = new Uint16Array(capacity), genderOf = new Uint8Array(capacity);
const heldRecords = cohort.timing_eligible_records_held + cohort.other_records_held;
const recordIds = new Float64Array(heldRecords), runnerOf = new Float64Array(capacity);
// The runner key when only links of the tiers high_elite and high join records (insights_kick.high_link_profile): the
// runner's id for a record whose link is of one of those tiers (the cohort's link class `h`), else the negative of the
// record's own id, which no runner id can equal.
const runnerHighOf = new Float64Array(capacity);
let held = 0, raw = 0, eligible = 0, storyExactAge = 0, keyedRecords = 0, highRecords = 0;
assert.ok(editions.length < 65536 && editions.some(edition => edition.use === 'counted'));
cohortReader.forEachEdition((edition, entry, index) => {
  // readEdition has checked the file's size and SHA-256, its edition and its two record counts against the manifest.
  const counted = entry.use === 'counted', label = `${entry.city} ${entry.year}`;
  assert.equal(entry.raw, edition.ids.length + edition.otherIds.length, `${label}: every written record is in the file`);
  assert.deepEqual([entry.eligible, entry.own_record], counted ? [edition.ids.length, 0] : [0, edition.ids.length], `${label}: counted and own-record records`);
  raw += entry.raw;
  for (const id of edition.otherIds) { assert.ok(held < heldRecords && integer(id, 1), 'Valid record ID and declared count'); recordIds[held++] = id; }
  edition.ids.forEach((id, k) => {
    assert.ok(held < heldRecords && integer(id, 1), 'Valid record ID and declared count');
    recordIds[held++] = id;
    const runner = edition.runner[k];
    assert.ok(runner === 0 || integer(runner, 1) && runner <= id, `${label}: a runner is named by the smallest record id of its key`);
    if (!counted) return;
    const t = edition.times[k];
    assert.ok(!excluded.has(editionKey(entry.city, entry.year)), 'Reviewed source exclusions cannot contribute');
    assert.ok(eligible < capacity && Array.isArray(t) && t.length === 9 && t.every(finite) && t[8] >= 5400 && t[8] <= 43200, 'Eligible timing contract');
    for (let j = 0; j < 9; j++) {
      const pace = (t[j] - (j ? t[j - 1] : 0)) / lengths[j];
      assert.ok(pace >= 120 - 1e-8 && pace <= 1200 + 1e-8, 'Eligible section pace bounds');
    }
    times.set(t, eligible * 9);
    editionOf[eligible] = index;
    genderOf[eligible] = genderCode(edition.sex[k]);
    // A record without a runner key is a runner of its own: its own id, which no keyed runner can share.
    runnerOf[eligible] = runner || id;
    const link = edition.link[k];
    assert.ok(runner ? link === 'h' || link === 'm' : link === null, `${label}: a record has a link class exactly when it has a runner`);
    runnerHighOf[eligible] = link === 'h' ? runner : -id;
    if (runner) keyedRecords++;
    if (link === 'h') highRecords++;
    if (!duplicate[index] && exactAge(edition.age[k])) storyExactAge++;
    eligible++;
  });
}, cohortRoot);
assert.equal(held, heldRecords, 'Every record the cohort holds');
assert.equal(raw + sum(otherEditions.map(row => row[2])), cohort.raw_records, 'Complete source traversal: the cohort\'s editions and the editions without a file hold every written record');
assert.equal(cohort.raw_records, cohort.cohort.raw, 'Written records agree with the timing cohort');
assert.equal(eligible, cohort.eligible_records, 'Eligible finishes reconcile with the cohort manifest');
assert.equal(cohort.eligible_records, cohort.cohort.eligible, 'Counted records are the eligible cohort');
recordIds.sort();
for (let i = 1; i < recordIds.length; i++) assert.notEqual(recordIds[i], recordIds[i - 1], 'Unique record IDs');
// Every screened runner (the cohort's identity; candidates, not verified people): the counted records with a key, the
// runners with a counted record, those with two or more and their records, against the cohort manifest's linkage; then
// the same four on high links alone (`linkage.high_links`, added November 14, 2026 with the cohort's link class). A
// record that is not joined stands alone under its own key, so it is one runner with one record and never a repeat.
{
  const linkageCounts = (keys, joined) => {
    const sorted = keys.slice(0, eligible).sort();
    let runners = 0, repeat = 0, repeatRecords = 0;
    for (let i = 0; i < sorted.length;) {
      let j = i + 1;
      while (j < sorted.length && sorted[j] === sorted[i]) j++;
      runners++;
      if (j - i >= 2) { repeat++; repeatRecords += j - i; }
      i = j;
    }
    return [joined, runners - (eligible - joined), repeat, repeatRecords];
  };
  const stated = (block) => [block.counted_records_with_a_runner, block.runners_with_a_counted_record, block.runners_with_two_or_more_counted_records, block.counted_records_of_those_runners];
  assert.deepEqual(linkageCounts(runnerOf, keyedRecords), stated(cohort.linkage), 'Every screened runner of the cohort: keyed records, runners, runners with two or more and their records');
  assert.deepEqual(linkageCounts(runnerHighOf, highRecords), stated(cohort.linkage.high_links), 'The same on high links alone: records with a high link, their runners, runners with two or more and their records');
}

// The year of each finish's edition, for the readings that follow a runner from one year's race to the next.
const rowYear = Int16Array.from(editionOf.subarray(0, eligible), e => editions[e].year);
// Rows grouped by edition, keeping cohort order: the manifest's editions, then record id (the builder's stable order).
const editionCount = new Uint32Array(editions.length), editionStart = new Uint32Array(editions.length + 1);
for (let i = 0; i < eligible; i++) editionCount[editionOf[i]]++;
for (let e = 0; e < editions.length; e++) editionStart[e + 1] = editionStart[e] + editionCount[e];
const byEdition = new Uint32Array(eligible), cursor = editionStart.slice(0, -1);
for (let i = 0; i < eligible; i++) byEdition[cursor[editionOf[i]]++] = i;
const rowsOf = e => byEdition.subarray(editionStart[e], editionStart[e + 1]);
const twinKey = i => Array.from(times.subarray(i * 9, i * 9 + 9), v => rint(v * 1000) / 1000).join(',');
let removed = 0;
for (const rule of screen) {
  const index = editionIndex.get(editionKey(rule.city, rule.year)), source = editionIndex.get(editionKey(rule.city, rule.duplicate_of));
  const target = new Set(Array.from(rowsOf(source), twinKey));
  let twins = 0;
  for (const i of rowsOf(index)) if (target.has(twinKey(i))) twins++;
  assert.equal(rule.eligible_removed, editionCount[index], `${rule.city} ${rule.year}: removed eligible finishes`);
  assert.equal(rule.identical_nine_time_twins, twins, `${rule.city} ${rule.year}: nine-time twins in ${rule.duplicate_of}`);
  assert.ok(editionCount[index] >= MIN_CELL && twins >= .95 * editionCount[index], `${rule.city} ${rule.year}: duplicate evidence`);
  removed += editionCount[index];
}
const storyN = eligible - removed, storyEditions = [], storyCount = new Uint32Array(editions.length), sexCounts = [0, 0, 0];
for (let e = 0; e < editions.length; e++) {
  if (duplicate[e] || !editionCount[e]) continue;
  storyEditions.push(e); storyCount[e] = editionCount[e];
  for (const i of rowsOf(e)) sexCounts[genderOf[i]]++;
}
assert.equal(manifest.analysis_n, storyN, 'Duplicate-edition screen yields the story cohort');
assert.deepEqual(manifest.cohort, {
  eligible, after_duplicate_screen: storyN, editions: storyEditions.length, cities: new Set(storyEditions.map(e => editions[e].city)).size,
  men: sexCounts[1], women: sexCounts[2], other_or_not_recorded: sexCounts[0], exact_age: storyExactAge,
}, 'Independent story cohort composition');

// Start-offset screen (shape stories): edition median r(0–5 km) − median r(5–10 km) above 10 points.
const R = new Float64Array(9), flagged = [];
for (const e of storyEditions) {
  const rows = rowsOf(e);
  if (rows.length < MIN_CELL) continue;
  const first = new Float64Array(rows.length), second = new Float64Array(rows.length);
  rows.forEach((i, j) => { relativePace(times, i * 9, R); first[j] = R[0]; second[j] = R[1]; });
  const gap = median(first) - median(second);
  if (gap > 10) flagged.push({ edition: e, city: editions[e].city, year: editions[e].year, finishes: rows.length, gap });
}
flagged.sort((a, b) => (a.city < b.city ? -1 : a.city > b.city ? 1 : 0) || a.year - b.year);
const flaggedSet = new Set(flagged.map(row => row.edition)), shapeEditions = storyEditions.filter(e => !flaggedSet.has(e));
const shapeN = sum(shapeEditions.map(e => storyCount[e]));
function eachRow(editionList, visit) { for (const e of editionList) for (const i of rowsOf(e)) visit(i, e); }

// 3. finish-times.json: one-minute histogram, marks and cliff indexes.
function checkFinishTimes(doc) {
  const all = new Float64Array(721), men = new Float64Array(721), women = new Float64Array(721);
  const lenses = doc.seconds.map(lens => ({ start: lens.minutes * 60 - 1500, bins: new Float64Array(300) }));
  const bubbles = doc.bubble.map(() => ({ over: [0, 0], under: [0, 0], premium: Array.from({ length: 24 }, () => [0, 0]) }));
  eachRow(storyEditions, i => {
    const o = i * 9, finish = times[o + 8], minute = Math.floor(finish / 60), sex = genderOf[i];
    all[minute]++;
    if (sex === 1) men[minute]++; else if (sex === 2) women[minute]++;
    for (const lens of lenses) if (finish >= lens.start && finish < lens.start + 3000) lens.bins[Math.floor((finish - lens.start) / 10)]++;
    const projected = times[o + 7] + 2.195 * (times[o + 7] - times[o + 6]) / 5;
    doc.bubble.forEach((bubble, b) => {
      const mark = bubble.minutes * 60, margin = projected - mark, under = finish < mark ? 1 : 0;
      if (margin >= 0 && margin < 120) { bubbles[b].over[0]++; bubbles[b].over[1] += under; }
      if (margin >= -120 && margin < 0) { bubbles[b].under[0]++; bubbles[b].under[1] += under; }
      const j = bandIndex(margin, -120, 15, 24);
      if (j >= 0) { bubbles[b].premium[j][0]++; bubbles[b].premium[j][1] += under; }
    });
  });
  assert.ok(Array.isArray(doc.histogram) && doc.histogram.length);
  doc.histogram.forEach((row, j) => {
    const minute = doc.histogram[0].minute + j;
    assert.deepEqual(row, { minute, all: all[minute], men: men[minute], women: women[minute] }, `Histogram minute ${minute}`);
  });
  const count = K => all[K];
  assert.ok(doc.marks.length && doc.marks.every((mark, j) => !j || mark.minutes > doc.marks[j - 1].minutes), 'Ordered marks');
  for (const mark of doc.marks) {
    const B = mark.minutes;
    assert.ok(integer(B, 4) && B + 3 <= 720 && mark.mark === clock(B) && mark.kind === markKind(B), `${mark.mark}: mark label`);
    assert.equal(mark.minute_before, all[B - 1], `${mark.mark}: minute before`);
    assert.equal(mark.minute_after, all[B], `${mark.mark}: minute after`);
    assert.equal(mark.women_minute_before, women[B - 1], `${mark.mark}: women in the minute before`);
    assert.equal(mark.women_ratio === null, women[B - 1] < MIN_CELL, `${mark.mark}: sparse women ratio withheld`);
    near(mark.cliff, cliffIndex(count, B), `${mark.mark}: cliff index`, 1e-4);
    assert.ok(finite(mark.ratio) && mark.ratio_ci95[0] <= mark.ratio_ci95[1], `${mark.mark}: ratio interval`);
  }
  const cliffs = [];
  for (let K = 140; K <= 400; K++) if (Math.min(...all.subarray(K - 3, K + 4)) >= MIN_CELL) cliffs.push(K);
  assert.deepEqual(doc.cliff_index.map(row => row.minute), cliffs, 'Cliff index minutes with at least 100 finishes in every window minute');
  for (const row of doc.cliff_index) {
    assert.equal(row.kind, markKind(row.minute));
    near(row.cliff, cliffIndex(count, row.minute), `Cliff index ${row.minute}`, 1e-4);
  }
  doc.seconds.forEach((lens, s) => {
    assert.equal(lens.mark, clock(lens.minutes));
    assert.deepEqual(lens.bins.map(bin => bin.offset_s), Array.from({ length: 60 }, (_, j) => 10 * j - 300));
    for (const bin of lens.bins) assert.equal(bin.n, lenses[s].bins[(bin.offset_s + 1500) / 10], `${lens.mark}${bin.offset_s}s: ten-second count`);
  });
  doc.bubble.forEach((bubble, b) => {
    const counts = bubbles[b];
    for (const side of ['over', 'under']) {
      assert.equal(bubble[side].n, counts[side][0], `${bubble.mark} ${side}: projected finishes`);
      near(bubble[side].share_under, counts[side][1] / counts[side][0], `${bubble.mark} ${side}: share under`, 1e-4);
    }
    const premium = counts.premium.map(([n, under], j) => ({ margin: 15 * j - 120, n, under })).filter(row => row.n >= MIN_CELL);
    assert.deepEqual(bubble.premium.map(row => [row.margin_s, row.n]), premium.map(row => [row.margin, row.n]), `${bubble.mark}: projected-margin rows`);
    bubble.premium.forEach((row, j) => near(row.share_under, premium[j].under / premium[j].n, `${bubble.mark} ${row.margin_s}s: share under`, 1e-4));
  });
  return { histogram_minutes: doc.histogram.length, marks: doc.marks.length, cliffs: cliffs.length };
}

// 4. archetypes.json: published nearest-centroid classifier and pacing sentences on the shape cohort.
function checkArchetypes(doc) {
  const classifier = doc.classifier, k6 = classifier.centroids.length;
  assert.deepEqual(classifier.section_km, lengths, 'Classifier section lengths');
  assert.ok([classifier.clip_lo, classifier.clip_hi, classifier.weights].every(row => row.length === 9 && row.every(finite)));
  assert.ok(classifier.clip_lo.every((lo, k) => lo < classifier.clip_hi[k]), 'Ordered clip limits');
  classifier.weights.forEach((weight, k) => near(weight, weights[k], `Classifier weight ${k}`, 5.1e-9));
  assert.ok(k6 >= 2 && classifier.centroids.every(row => row.length === 9 && row.every(finite)));
  assert.deepEqual(classifier.names, doc.archetypes.map(row => row.name)); assert.equal(new Set(classifier.names).size, k6);
  assert.deepEqual(doc.start_offset_editions.map(row => [row.city, row.year, row.finishes]), flagged.map(row => [row.city, row.year, row.finishes]),
    'Independent start-offset editions');
  doc.start_offset_editions.forEach((row, j) => near(row.median_gap_points, flagged[j].gap, `${row.city} ${row.year}: start gap`, .0051));
  assert.ok(doc.method.includes(`Left out of these shape statistics: ${countPhrase(flagged.length, 'edition')} whose first 5 km appears to include start delay.`),
    'Archetypes method names the start-offset count from the data');
  const counts = new Float64Array(k6), slow = new Float64Array(k6), profile = Array.from({ length: k6 }, () => new Float64Array(9));
  const sentences = new Int32Array(3 ** 9), riverStarts = Array.from({ length: 16 }, (_, j) => 150 + 15 * j);
  const river = riverStarts.map(() => new Float64Array(k6));
  const typeOf = new Uint8Array(eligible), shapeRows = new Uint32Array(shapeN);
  let shapeAt = 0;
  eachRow(shapeEditions, i => {
    const o = i * 9, label = nearest(relativePace(times, o, R), classifier);
    typeOf[i] = label; shapeRows[shapeAt++] = i;
    counts[label]++;
    for (let k = 0; k < 9; k++) profile[label][k] += R[k];
    if (sustained(times, o)) slow[label]++;
    sentences[sentence(R)]++;
    const band = bandIndex(times[o + 8] / 60, 150, 15, 16);
    if (band >= 0) river[band][label]++;
  });
  assert.equal(doc.cohort_n, shapeN, 'Shape cohort: story cohort without start-offset editions');
  assert.equal(sum(doc.archetypes.map(row => row.n)), doc.cohort_n, 'Archetypes partition the shape cohort');
  doc.archetypes.forEach((row, j) => {
    assert.equal(row.n, counts[j], `${row.name}: independently classified finishes`);
    near(row.share, counts[j] / shapeN, `${row.name}: share`, 1.1e-5);
    near(row.slowdown_share, slow[j] / counts[j], `${row.name}: sustained slowdown share`, 1.1e-5);
    row.profile.forEach((value, k) => near(value, profile[j][k] / counts[j], `${row.name}: mean relative pace ${k}`, 1e-3));
  });
  const ranked = [];
  let distinct = 0;
  sentences.forEach((n, code) => { if (n) distinct++; if (n >= MIN_CELL) ranked.push([code, n]); });
  ranked.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const published = doc.sentences.published;
  assert.ok(published.length >= Math.min(20, ranked.length), 'At least the top 20 sentences are published');
  assert.deepEqual(published.map(row => [row.sentence, row.n]), ranked.slice(0, published.length).map(([code, n]) => [decode(code), n]), 'Ranked pacing sentences');
  assert.equal(doc.sentences.total_distinct, distinct, 'Distinct pacing sentences');
  assert.equal(doc.sentences.published_n, sum(published.map(row => row.n)));
  assert.equal(doc.sentences.all_even_n, sentences[EVEN_SENTENCE], 'All-even sentence count');
  // Transitions (insights_archetypes.repeat_pairs): within one runner key, the races of the years that hold exactly
  // one of its finishes, in year order; each race and the next, 1 to 3 years apart, is a pair from its type to the
  // next one's. Recounted for the runner key in use and for the key on high links alone (lead ruling R6, November 14,
  // 2026); until then this table was checked for structure only.
  {
    const yearOfRow = i => rowYear[i];
    const recount = keys => {
      const order = shapeRows.slice().sort((a, b) => keys[a] - keys[b] || rowYear[a] - rowYear[b]);
      const matrix = Array.from({ length: k6 }, () => new Float64Array(k6));
      for (let start = 0; start < order.length;) {
        let end = start + 1;
        while (end < order.length && keys[order[end]] === keys[order[start]]) end++;
        let previous = -1;
        for (let p = start; p < end; p++) {
          const year = yearOfRow(order[p]);
          const alone = (p === start || yearOfRow(order[p - 1]) !== year) && (p + 1 === end || yearOfRow(order[p + 1]) !== year);
          if (!alone) continue;
          if (previous >= 0) { const gap = year - yearOfRow(order[previous]); if (gap >= 1 && gap <= 3) matrix[typeOf[order[previous]]][typeOf[order[p]]]++; }
          previous = p;
        }
        start = end;
      }
      return matrix;
    };
    const compare = (published, matrix, label) => {
      const total = sum(matrix.map(row => sum([...row])));
      assert.equal(published.pairs, total, `${label}: pairs`);
      near(published.repeat_share, sum(matrix.map((row, x) => row[x])) / Math.max(1, total), `${label}: share of pairs that repeat their type`, 1e-9);
      assert.deepEqual(published.rows.map(row => row.name), classifier.names, `${label}: one row per pacing type`);
      published.rows.forEach((row, x) => {
        const out = sum([...matrix[x]]);
        assert.equal(row.pairs, out, `${label} ${row.name}: pairs`);
        row.next_shares.forEach((share, y) => near(share, out ? matrix[x][y] / out : 0, `${label} ${row.name}: share next run as ${classifier.names[y]}`, 1e-9));
        assert.equal(row.repeat_share === null, out === 0, `${label} ${row.name}: repeat share exactly where the type has pairs`);
        if (out) near(row.repeat_share, matrix[x][x] / out, `${label} ${row.name}: repeat share`, 1e-9);
        near(row.overall_share, sum(matrix.map(from => from[x])) / Math.max(1, total), `${label} ${row.name}: share of all next races`, 1e-9);
      });
    };
    assert.ok(doc.transitions.high_links_only, 'Transitions carry their high-links-only variant');
    compare(doc.transitions, recount(runnerOf), 'Transitions');
    compare(doc.transitions.high_links_only, recount(runnerHighOf), 'Transitions on high links alone');
  }
  const bands = riverStarts.map((lo, j) => ({ lo, counts: river[j], n: sum([...river[j]]) })).filter(row => row.n >= MIN_CELL);
  assert.deepEqual(doc.river.map(row => [row.lo_min, row.label, row.n]), bands.map(row => [row.lo, `${clock(row.lo)}–${clock(row.lo + 15)}`, row.n]), 'Finish-band mix counts');
  doc.river.forEach((row, j) => row.shares.forEach((share, k) => near(share, bands[j].counts[k] / bands[j].n, `${row.label}: archetype ${k} share`, 1.1e-5)));
  return { cohort_n: shapeN, archetypes: k6, sentences_ranked: published.length, start_offset_editions: flagged.length };
}

// 5. positions.json: within-edition average clock ranks at 30 km and the finish.
function checkPositions(doc) {
  const list = shapeEditions.filter(e => storyCount[e] >= MIN_CELL), n = sum(list.map(e => storyCount[e]));
  assert.equal(doc.cohort_n, n, 'Positions cohort'); assert.equal(doc.editions_n, list.length, 'Positions editions');
  assert.equal(doc.start_offset_editions, flagged.length, 'Start-offset editions left out');
  let gained = 0, surgers = 0, sinkers = 0, women = 0, womenSurgers = 0, womenSinkers = 0;
  const genderRows = [];
  for (const e of list) {
    const rows = rowsOf(e), N = rows.length;
    const at30 = Float64Array.from(rows, i => times[i * 9 + 5]).sort(), atFinish = Float64Array.from(rows, i => times[i * 9 + 8]).sort();
    const sums = [0, 0, 0], counts = [0, 0, 0];
    for (const i of rows) {
      const gain = 100 * (averageRank(at30, times[i * 9 + 5]) - averageRank(atFinish, times[i * 9 + 8])) / (N - 1), sex = genderOf[i];
      if (gain > 0) gained++;
      if (gain >= 10) { surgers++; if (sex === 2) womenSurgers++; }
      if (gain <= -10) { sinkers++; if (sex === 2) womenSinkers++; }
      if (sex === 2) women++;
      sums[sex] += gain; counts[sex]++;
    }
    if (counts[2] >= MIN_CELL && counts[1] >= MIN_CELL) {
      genderRows.push({ city: editions[e].city, year: editions[e].year, women: sums[2] / counts[2], men: sums[1] / counts[1], women_n: counts[2], men_n: counts[1] });
    }
  }
  near(doc.gained_share, gained / n, 'Share gaining places after 30 km', 1e-4);
  near(doc.surger_share, surgers / n, 'Surger share', 1e-4); near(doc.sinker_share, sinkers / n, 'Sinker share', 1e-4);
  assert.equal(doc.surgers, surgers, 'Surgers'); assert.equal(doc.sinkers, sinkers, 'Sinkers');
  near(doc.women_share, women / n, 'Women share', 1e-4);
  near(doc.women_share_of_surgers, womenSurgers / surgers, 'Women share of surgers', 1e-4);
  near(doc.women_share_of_sinkers, womenSinkers / sinkers, 'Women share of sinkers', 1e-4);
  const key = row => [row.city, row.year, row.women_n, row.men_n];
  assert.deepEqual(doc.gender_editions.map(key), genderRows.map(key), 'Editions with at least 100 women and 100 men');
  doc.gender_editions.forEach((row, j) => {
    near(row.women, genderRows[j].women, `${row.city} ${row.year}: women mean points gained`, 1e-3);
    near(row.men, genderRows[j].men, `${row.city} ${row.year}: men mean points gained`, 1e-3);
  });
  assert.equal(doc.women_ahead_editions, genderRows.filter(row => row.women > row.men).length, 'Editions where women gain more places');
  return { cohort_n: n, editions: list.length, gender_editions: genderRows.length };
}

// 6. demographics.json: women and men matched within edition × whole finish minute.
function checkDemographics(doc) {
  const size = editions.length * 1000, fields = 10, cells = new Float64Array(size * fields); // [n, slowdown, block, kick, negative] × women, men
  let inRange = 0;
  eachRow(shapeEditions, (i, e) => {
    const o = i * 9, finish = times[o + 8], sex = genderOf[i];
    if (!(finish >= 9000 && finish < 21600 && (sex === 1 || sex === 2))) return;
    inRange++;
    const block = 100 * ((times[o + 7] - times[o + 3]) / times[o + 3] - 1);
    const base = (e * 1000 + Math.floor(finish / 60)) * fields + (sex === 2 ? 0 : 5);
    cells[base]++;
    cells[base + 1] += sustained(times, o) ? 1 : 0;
    cells[base + 2] += block;
    cells[base + 3] += fasterPace((finish - times[o + 7]) / lengths[8], times[o + 7] / 40) ? 1 : 0;
    cells[base + 4] += block < 0 ? 1 : 0;
  });
  const bandStarts = Array.from({ length: 21 }, (_, j) => 150 + 10 * j);
  const blank = () => ({ weight: 0, women_n: 0, men_n: 0, sums: new Float64Array(8) });
  const overall = blank(), bands = bandStarts.map(blank), matchedEditions = new Set();
  for (let c = 0; c < size; c++) {
    const o = c * fields, nW = cells[o], nM = cells[o + 5];
    if (!nW && !nM) continue;
    const minute = c % 1000, band = bandIndex(minute, 150, 10, 21), w = Math.min(nW, nM);
    for (const target of band >= 0 ? [overall, bands[band]] : [overall]) {
      target.women_n += nW; target.men_n += nM; target.weight += w;
      if (w) for (let k = 0; k < 4; k++) { target.sums[k] += w * cells[o + 1 + k] / nW; target.sums[4 + k] += w * cells[o + 6 + k] / nM; }
    }
    if (w) matchedEditions.add(Math.floor(c / 1000));
  }
  const rate = (target, k) => target.sums[k] / target.weight;
  assert.equal(doc.cohort_n, inRange, 'Women and men finishing 2:30–6:00 in the shape cohort');
  const o = doc.overall;
  assert.equal(o.matched_weight, overall.weight, 'Matched weight'); assert.equal(o.editions, matchedEditions.size, 'Matched editions');
  near(o.women_slowdown, rate(overall, 0), 'Matched women sustained slowdown', 1e-4); near(o.men_slowdown, rate(overall, 4), 'Matched men sustained slowdown', 1e-4);
  near(o.women_block, rate(overall, 1), 'Matched women 20–40 km block', 1e-3); near(o.men_block, rate(overall, 5), 'Matched men 20–40 km block', 1e-3);
  near(o.women_kick, rate(overall, 2), 'Matched women kick', 1e-4); near(o.men_kick, rate(overall, 6), 'Matched men kick', 1e-4);
  near(o.women_negative, rate(overall, 3), 'Matched women negative block', 1e-4); near(o.men_negative, rate(overall, 7), 'Matched men negative block', 1e-4);
  const expected = bandStarts.map((lo, j) => ({ lo, ...bands[j] })).filter(row => row.weight >= MIN_CELL);
  const key = row => [row.lo_min, row.label, row.matched_weight, row.women_n, row.men_n];
  assert.deepEqual(doc.bands.map(key), expected.map(row => [row.lo, `${clock(row.lo)}–${clock(row.lo + 10)}`, row.weight, row.women_n, row.men_n]), 'Matched ten-minute bands');
  doc.bands.forEach((row, j) => {
    near(row.women_slowdown, rate(expected[j], 0), `${row.label}: women slowdown`, 1e-4); near(row.men_slowdown, rate(expected[j], 4), `${row.label}: men slowdown`, 1e-4);
    near(row.women_block, rate(expected[j], 1), `${row.label}: women block`, 1e-3); near(row.men_block, rate(expected[j], 5), `${row.label}: men block`, 1e-3);
  });
  return { cohort_n: inRange, matched_weight: overall.weight, bands: expected.length };
}

// 7. replay: every sampled row is a whole-second eligible finish of its edition.
function replayRow(i) {
  const row = Array.from(times.subarray(i * 9, i * 9 + 9), rint);
  for (let k = 1; k < 9; k++) if (row[k] <= row[k - 1]) row[k] = row[k - 1] + 1;
  row.push(genderOf[i]);
  return row;
}
// Clock moments, emptying course, even-pace ghosts and the 10 km pack, each on the edition's full field.
function checkReplayFields(entry, list, finishes) {
  const n = list.length, slug = entry.slug, M = entry.moments, first = finishes[0], minutes = new Uint32Array(721);
  let not20 = 0, not10 = 0, past30 = 0, back = Infinity;
  for (const i of list) {
    const o = i * 9;
    if (times[o + 3] > first) not20++;
    if (times[o + 1] > first) not10++;
    if (times[o + 5] <= first) past30++;
    back = Math.min(back, position(times, o, first));
    minutes[Math.floor(times[o + 8] / 60)]++;
  }
  let peak = 0;
  for (let m = 1; m < minutes.length; m++) if (minutes[m] > minutes[peak]) peak = m;
  near(M.first_finish_s, first, `${slug} moments: first finish`, .051);
  assert.deepEqual([M.not_past_20_at_first, M.not_past_10_at_first, M.past_30_at_first], [not20, not10, past30],
    `${slug} moments: runners not past 20 km, not past 10 km and past 30 km when the first runner finishes`);
  near(M.back_km_at_first, back, `${slug} moments: back of the field at the first finish`, .0051);
  const half = finishes[Math.ceil(n / 2) - 1];
  near(M.half_home_s, half, `${slug} moments: half the field home`, .051);
  near(M.half_home_ratio, half / first, `${slug} moments: half-home against first-finish ratio`, 5.1e-4);
  assert.deepEqual(Object.keys(M.finish_quantiles_s), ['0.01', '0.1', '0.5', '0.9', '0.99'], `${slug} moments: finish quantile keys`);
  for (const q of [.01, .1, .5, .9, .99]) near(M.finish_quantiles_s[String(q)], quantile(finishes, q), `${slug} moments: finish quantile ${q}`, .051);
  assert.deepEqual([M.peak_minute, M.peak_minute_n, M.minute_240_n], [peak, minutes[peak], minutes[240]],
    `${slug} moments: busiest finish minute (ties to the earliest), its count and the 4:00 minute`);

  // Emptying course: runners still out at each clock time, their current and whole-race speeds.
  const clocks = [600, ...Array.from({ length: 13 }, (_, h) => (h + 2) * 1800)], expected = [];
  for (const clockS of clocks) {
    let out = 0, current = 0, whole = 0;
    for (const i of list) {
      const o = i * 9;
      if (!(times[o + 8] > clockS)) continue;
      let j = 0;
      while (times[o + j] <= clockS) j++;
      out++;
      current += lengths[j] / (times[o + j] - (j ? times[o + j - 1] : 0)) * 3600;
      whole += 42.195 / times[o + 8] * 3600;
    }
    if (out < MIN_CELL) break;
    expected.push({ clock_s: clockS, on_course: out, current: current / out, whole: whole / out });
  }
  assert.deepEqual(entry.composition.map(row => [row.clock_s, row.on_course]), expected.map(row => [row.clock_s, row.on_course]),
    `${slug} composition: runners still on course at each clock time (until fewer than ${MIN_CELL})`);
  const base = entry.composition[0];
  entry.composition.forEach((row, j) => {
    near(row.current_kmh, expected[j].current, `${slug} composition ${row.clock_s}s: current speed`, 5.1e-4);
    near(row.whole_race_kmh, expected[j].whole, `${slug} composition ${row.clock_s}s: whole-race speed`, 5.1e-4);
    if (!j) return assert.ok(!('composition_share' in row), `${slug} composition: the first clock is the baseline`);
    const drop = base.current_kmh - row.current_kmh;
    if (drop > .05) near(row.composition_share, (base.whole_race_kmh - row.whole_race_kmh) / drop, `${slug} composition ${row.clock_s}s: composition share`, 5.1e-5);
    else assert.equal(row.composition_share, null, `${slug} composition ${row.clock_s}s: share withheld while speeds barely drop`);
  });

  // Even-pace ghosts: share of the field strictly ahead of each ghost at every checkpoint.
  assert.deepEqual(entry.ghosts.map(ghost => ghost.target_s), Array.from({ length: 15 }, (_, j) => (150 + 15 * j) * 60), `${slug} ghosts: targets`);
  for (const ghost of entry.ghosts) {
    const target = ghost.target_s, limits = points.map(km => target * km / 42.195), ahead = new Array(9).fill(0), ratios = [];
    const label = `${slug} ${clock(target / 60)} ghost`;
    for (const i of list) {
      const o = i * 9;
      for (let k = 0; k < 9; k++) if (times[o + k] < limits[k]) ahead[k]++;
      if (Math.abs(times[o + 8] - target) <= 150) ratios.push(times[o + 3] / times[o + 8]);
    }
    assert.equal(ghost.ahead.length, 9, `${label}: nine checkpoints`);
    ghost.ahead.forEach((share, k) => near(share, ahead[k] / n, `${label}: share ahead at ${points[k]} km`, 5.1e-5));
    assert.equal(ghost.net_passes, ahead[0] - ahead[8], `${label}: net passes (ahead at 5 km minus ahead at the finish)`);
    near(ghost.even_20km_s, target * 20 / 42.195, `${label}: even 20 km time`, .051);
    if (ratios.length >= MIN_CELL) {
      assert.equal(ghost.near_n, ratios.length, `${label}: finishes within 150 s of the target`);
      near(ghost.typical_20km_s, median(ratios) * target, `${label}: typical-shape 20 km time`, .051);
    } else assert.ok(ghost.near_n === null && ghost.typical_20km_s === null, `${label}: sparse typical shape withheld`);
  }

  // The 30-second clock pack around the median 10 km time.
  const start = Math.floor(quantile(Float64Array.from(list, i => times[i * 9 + 1]).sort(), .5) / 30) * 30;
  const members = Array.from(list).filter(i => Math.floor(times[i * 9 + 1] / 30) * 30 === start), P = entry.pack;
  assert.deepEqual([P.checkpoint_km, P.window_start_s, P.n], [10, start, members.length], `${slug} pack: 30-second bin of the median 10 km time and its size`);
  assert.deepEqual(P.quantiles.map(row => row.km), points, `${slug} pack: checkpoints`);
  P.quantiles.forEach((row, k) => {
    const column = Float64Array.from(members, i => times[i * 9 + k]).sort();
    for (const [key, q] of [['p10_s', .1], ['p50_s', .5], ['p90_s', .9]]) near(row[key], quantile(column, q), `${slug} pack ${row.km} km: ${key}`, .051);
    if (k === 8) near(P.finish_window_min, (quantile(column, .9) - quantile(column, .1)) / 60, `${slug} pack: finish window`, .0051);
  });
  return { composition_rows: expected.length, ghosts: entry.ghosts.length, pack_n: members.length };
}
// Field stretch: P90/P10 of the 20–40 km block against P90/P10 of the 20 km time, editions of at least 1,000 outside the start-offset screen.
function checkStretch(S) {
  const expected = [];
  for (const e of shapeEditions) {
    const list = rowsOf(e);
    if (list.length < 1000) continue;
    const a = Float64Array.from(list, i => times[i * 9 + 3]).sort(), b = Float64Array.from(list, i => times[i * 9 + 7] - times[i * 9 + 3]).sort();
    expected.push({ city: editions[e].city, year: editions[e].year, n: list.length, value: (quantile(b, .9) / quantile(b, .1)) / (quantile(a, .9) / quantile(a, .1)) });
  }
  assert.deepEqual(S.editions.map(row => [row.city, row.year, row.n]), expected.map(row => [row.city, row.year, row.n]),
    'Stretch editions: at least 1,000 finishes, start-offset editions left out');
  S.editions.forEach((row, j) => near(row.stretch, expected[j].value, `${row.city} ${row.year}: stretch`, 5.1e-5));
  const wider = expected.filter(row => row.value > 1).length;
  assert.equal(S.wider_after_20, wider, 'Stretch: editions wider after 20 km');
  near(S.mean, mean(expected.map(row => row.value)), 'Stretch: mean across editions', 1.1e-4);
  const values = S.editions.map(row => row.stretch);
  assert.deepEqual(S.min, S.editions.find(row => row.stretch === Math.min(...values)), 'Stretch: narrowest edition');
  assert.deepEqual(S.max, S.editions.find(row => row.stretch === Math.max(...values)), 'Stretch: widest edition');
  assert.equal(S.start_offset_excluded, flagged.length, 'Stretch: start-offset editions left out (printed under the chart)');
  return { editions: expected.length, wider_after_20: wider };
}
function checkReplay(doc) {
  const cities = new Set(), fields = [];
  let rowsChecked = 0;
  assert.ok(Array.isArray(doc.editions) && doc.editions.length, 'Replay editions');
  for (const entry of doc.editions) {
    const e = editionIndex.get(editionKey(entry.city, entry.year)), n = e === undefined ? 0 : storyCount[e];
    assert.ok(n > 0 && !cities.has(entry.city), `${entry.city} ${entry.year}: one story edition per replay city`);
    cities.add(entry.city);
    assert.equal(entry.race, editions[e].race);
    assert.ok(n >= 5000 && storyEditions.every(other => editions[other].city !== entry.city || storyCount[other] < n
      || storyCount[other] === n && editions[other].year <= entry.year), `${entry.slug}: largest eligible field of its city`);
    assert.equal(entry.slug, `${entry.city.toLowerCase().replace(/ /g, '-')}-${entry.year}`);
    assert.equal(entry.file, `replay/${entry.slug}.json`);
    assert.equal(entry.finishes, n, `${entry.slug}: eligible finishes`);
    assert.equal(entry.sample, Math.min(REPLAY_SAMPLE, n), `${entry.slug}: sample size`);
    const order = Array.from(rowsOf(e)).sort((a, b) => times[a * 9 + 8] - times[b * 9 + 8] || a - b);
    const finishes = Float64Array.from(order, i => times[i * 9 + 8]);
    near(entry.first_finish_s, finishes[0], `${entry.slug}: first finish`, .051);
    near(entry.median_finish_s, quantile(finishes, .5), `${entry.slug}: median finish`, .051);
    near(entry.last_finish_s, finishes[n - 1], `${entry.slug}: last finish`, .051);
    assert.deepEqual(entry.snapshots.map(row => row.clock_s), [1, 2, 3, 4, 5, 6].map(hour => hour * 3600));
    for (const row of entry.snapshots) near(row.finished_share, (bound(finishes, row.clock_s, true)) / n, `${entry.slug}: finished by ${row.clock_s}s`, 1e-4);
    fields.push(checkReplayFields(entry, rowsOf(e), finishes));
    const replay = docs.get(entry.file);
    assert.ok(replay, `${entry.file}: listed replay file`);
    assert.deepEqual(Object.keys(replay).sort(), ['city', 'family', 'finishes', 'release_tag', 'rows', 'runner_manifest_sha256', 'sample', 'slug', 'year']);
    for (const field of ['slug', 'city', 'year', 'finishes', 'sample']) assert.equal(replay[field], entry[field], `${entry.file}: ${field}`);
    assert.ok(replay.sample <= REPLAY_SAMPLE && replay.rows.length === replay.sample, `${entry.file}: sample rows`);
    const available = new Map();
    for (const i of order) { const key = replayRow(i).join(','); available.set(key, (available.get(key) || 0) + 1); }
    replay.rows.forEach((row, j) => {
      assert.ok(row.length === 10 && row.every(v => integer(v)) && [0, 1, 2].includes(row[9]), `${entry.file} row ${j}: nine whole seconds and a gender code`);
      assert.ok(row.slice(1, 9).every((v, k) => v > row[k]) && (j === 0 || row[8] >= replay.rows[j - 1][8]), `${entry.file} row ${j}: increasing times in finish order`);
      const key = row.join(','), left = available.get(key) || 0;
      assert.ok(left > 0, `${entry.file} row ${j}: not an eligible finish of ${entry.city} ${entry.year}`);
      available.set(key, left - 1);
    });
    // Evenly spaced finish-time ranks: np.round(np.linspace(0, n − 1, sample)) over the stable finish order.
    const step = (n - 1) / (entry.sample - 1);
    replay.rows.forEach((row, j) => assert.deepEqual(row, replayRow(order[j === entry.sample - 1 ? n - 1 : rint(j * step)]), `${entry.file} row ${j}: stratified rank`));
    rowsChecked += replay.rows.length;
  }
  assert.deepEqual(listed.filter(file => file.startsWith('replay/')), doc.editions.map(entry => entry.file).sort(), 'Every replay sample file is indexed');
  return {
    editions: doc.editions.length, rows: rowsChecked, moments: fields.length, composition_rows: sum(fields.map(x => x.composition_rows)),
    ghosts: sum(fields.map(x => x.ghosts)), packs: fields.length, stretch: checkStretch(doc.stretch),
  };
}

// 9. courses.json: edition table, course curves, weather pairing and fits, matched 5–20 km pace bands and the years.
const MATCH_BANDS = [[240, 270], [270, 300], [300, 330], [330, 360], [360, 420]]; // 5–20 km pace, s/km
// Weather rows from the runner-context shards, verified against the bound context manifest. The context lists a file
// only for a counted edition that has peers, weather or terrain (lead ruling D24.8): an edition it does not list has no
// weather row, exactly as an edition whose shard says so.
const countedEditionKeys = new Set(editions.flatMap((edition, e) => (edition.use === 'counted' ? [String(e)] : [])));
assert.ok(Object.keys(context.editions).every(key => countedEditionKeys.has(key)), 'Context shards are listed for counted editions only');
function contextWeather(list) {
  const out = new Map();
  for (const e of list) {
    const item = context.editions[String(e)], edition = editions[e];
    if (item === undefined) { out.set(e, null); continue; }
    assert.match(item.file, /^editions\/[a-z0-9]+(-[a-z0-9]+)*\.json\.gz$/, `Context shard path for edition ${e}`);
    const bytes = fs.readFileSync(path.join(dataRoot, 'runner-context', item.file));
    assert.equal(bytes.length, item.bytes, `${item.file}: context bytes`);
    assert.equal(hash(bytes), item.sha256, `${item.file}: context checksum`);
    const shard = JSON.parse(zlib.gunzipSync(bytes)), w = shard.weather;
    assert.equal(shard.release_tag, pin.tag, `${item.file}: context release`);
    assert.deepEqual(shard.edition, { index: e, city: edition.city, year: edition.year, race: edition.race }, `${item.file}: context edition identity`);
    assert.ok(w === null || w.city === edition.city && w.year === edition.year && finite(w.temp_c) && typeof w.weather_race === 'string'
      && w.personal_exposure === false, `${item.file}: weather row for its edition`);
    out.set(e, w);
  }
  return out;
}
function checkCourses(doc) {
  // Edition table: story editions with at least 100 finishes, in edition order (insights_courses.edition_rows).
  const largest = Math.max(...storyEditions.map(e => storyCount[e]));
  const finishBuffer = new Float64Array(largest), curveBuffers = Array.from({ length: 9 }, () => new Float64Array(largest));
  const rows = [];
  for (const e of storyEditions) {
    const list = rowsOf(e), n = list.length, shape = !flaggedSet.has(e);
    if (n < MIN_CELL) continue;
    const bands = MATCH_BANDS.map(() => ({ n: 0, slow: 0, baseline: 0 }));
    let slow = 0;
    list.forEach((i, j) => {
      const o = i * 9, hit = sustained(times, o) ? 1 : 0, baseline = (times[o + 3] - times[o]) / 15;
      finishBuffer[j] = times[o + 8];
      slow += hit;
      if (shape) { relativePace(times, o, R); for (let k = 0; k < 9; k++) curveBuffers[k][j] = R[k]; }
      const b = MATCH_BANDS.findIndex(([lo, hi]) => baseline >= lo && baseline < hi);
      if (b >= 0) { bands[b].n++; bands[b].slow += hit; bands[b].baseline += baseline; }
    });
    rows.push({ e, city: editions[e].city, year: editions[e].year, race: editions[e].race ?? '', n, shape, bands,
      median: sortedMedian(finishBuffer.subarray(0, n)), slowdown: slow / n,
      curve: shape ? curveBuffers.map(buffer => sortedMedian(buffer.subarray(0, n))) : null });
  }
  const cities = [...new Set(rows.map(p => p.city))].sort(byText), sections = doc.sections;
  assert.equal(sections.length, 9, 'Nine section labels');
  assert.deepEqual(doc.edition_cohort, { editions: rows.length, courses: cities.length, finishes: sum(rows.map(p => p.n)) },
    'Courses edition cohort: story editions with at least 100 finishes');

  // Course curves: mean of each course's shape-edition median relative-pace curves; typical curve = median across courses.
  const shape = rows.filter(p => p.shape), shapeCities = [...new Set(shape.map(p => p.city))].sort(byText);
  assert.deepEqual([doc.shape_cohort.editions, doc.shape_cohort.courses, doc.shape_cohort.finishes], [shape.length, shapeCities.length, sum(shape.map(p => p.n))],
    'Courses shape cohort: edition cohort without start-offset editions');
  assert.deepEqual(doc.shape_cohort.start_offset_editions.map(row => [row.city, row.year, row.finishes]), flagged.map(row => [row.city, row.year, row.finishes]),
    'Courses start-offset editions');
  assert.ok(doc.method.includes(`Left out of the shape statistics: ${countPhrase(flagged.length, 'edition')} whose first 5 km looks inflated.`),
    'Courses method names the start-offset count from the data');
  const cityCurve = new Map(shapeCities.map(c => {
    const g = shape.filter(p => p.city === c);
    return [c, Array.from({ length: 9 }, (_, k) => mean(g.map(p => p.curve[k])))];
  }));
  const typical = Array.from({ length: 9 }, (_, k) => median(shapeCities.map(c => cityCurve.get(c)[k])));
  assert.equal(doc.typical_curve.length, 9, 'Typical curve has nine sections');
  doc.typical_curve.forEach((v, k) => near(v, typical[k], `Typical course curve ${sections[k]} km`, 5.1e-4));
  const cityFinishes = new Map();
  for (const e of storyEditions) cityFinishes.set(editions[e].city, (cityFinishes.get(editions[e].city) || 0) + storyCount[e]);
  assert.deepEqual(doc.courses.map(course => course.city), [...cities].sort((a, b) => cityFinishes.get(b) - cityFinishes.get(a)),
    'Courses: one entry per course, ordered by eligible finishes');
  for (const course of doc.courses) {
    const c = course.city, g = rows.filter(p => p.city === c), gs = g.filter(p => p.shape);
    assert.deepEqual([course.race, course.finishes, course.editions, course.years, course.shape_editions],
      [g[g.length - 1].race, cityFinishes.get(c), g.length, g.map(p => p.year), gs.length], `${c}: race, finishes (all editions), editions, years and shape editions`);
    near(course.median_s, mean(g.map(p => p.median)), `${c}: mean edition median finish`, .5 + 1e-6);
    near(course.slowdown, mean(g.map(p => p.slowdown)), `${c}: mean edition sustained slowdown share`, 5.1e-5);
    printedOnce(course.slowdown, mean(g.map(p => p.slowdown)), `${c}: mean edition sustained slowdown share`);
    printedOnce(course.slowdown_range[0], Math.min(...g.map(p => p.slowdown)), `${c}: lowest edition sustained slowdown share`);
    printedOnce(course.slowdown_range[1], Math.max(...g.map(p => p.slowdown)), `${c}: highest edition sustained slowdown share`);
    assert.equal('curve' in course && 'deviation' in course, gs.length > 0, `${c}: a curve is published exactly when the course has shape editions`);
    if (!gs.length) continue;
    const curve = cityCurve.get(c);
    assert.ok(course.curve.length === 9 && course.deviation.length === 9, `${c}: nine-section curve and deviation`);
    curve.forEach((v, k) => {
      near(course.curve[k], v, `${c} ${sections[k]} km: course curve (mean of edition medians)`, 5.1e-3);
      near(course.deviation[k], v - typical[k], `${c} ${sections[k]} km: deviation from the typical curve`, 5.1e-3);
    });
  }

  // Weather editions: a valid modelled weather row whose race name (trimmed, case-folded) is the edition's race.
  const weather = contextWeather(rows.map(p => p.e));
  for (const p of rows) {
    const w = weather.get(p.e);
    p.weather = w && foldName(w.weather_race) === foldName(p.race) ? w : null;
    p.reason = !w ? 'No valid weather row' : p.weather ? null : 'Weather race name differs';
  }
  const W = doc.weather, weatherRows = rows.filter(p => p.weather), weatherCities = [...new Set(weatherRows.map(p => p.city))].sort(byText);
  assert.deepEqual(W.cohort, { editions: weatherRows.length, courses: weatherCities.length, finishes: sum(weatherRows.map(p => p.n)) }, 'Weather cohort');
  const weatherExclusions = rows.filter(p => p.reason).map(p => [p.city, p.year, p.n, p.reason]).sort((a, b) => byText(a[0], b[0]) || a[1] - b[1]);
  assert.deepEqual(W.excluded.filter(x => x.reason !== 'Fewer than 100 finishes').map(x => [x.city, x.year, x.n, x.reason]), weatherExclusions,
    'Weather exclusions among editions with at least 100 finishes');
  for (const x of W.excluded.filter(row => row.reason === 'Fewer than 100 finishes')) {
    const e = editionIndex.get(editionKey(x.city, x.year));
    assert.ok(e !== undefined && storyCount[e] === x.n && x.n < MIN_CELL, `${x.city} ${x.year}: listed as under ${MIN_CELL} finishes`);
  }
  assert.deepEqual(W.editions.map(x => [x.city, x.year, x.n]), weatherRows.map(p => [p.city, p.year, p.n]), 'Weather editions');
  W.editions.forEach((x, j) => {
    const p = weatherRows[j];
    near(x.temp, p.weather.temp_c, `${p.city} ${p.year}: weather temperature`, .05 + 1e-9);
    near(x.slowdown, p.slowdown, `${p.city} ${p.year}: weather-edition slowdown share`, 5.1e-5);
    printedOnce(x.slowdown, p.slowdown, `${p.city} ${p.year}: weather-edition slowdown share`);
    // The builder rounds (median / 60) * 60 here, so an exact .5 median may round either way (Dubai 2016: 15594.5 s).
    near(x.median_s, p.median, `${p.city} ${p.year}: weather-edition median finish`, .5 + 1e-6);
  });
  const temps = weatherRows.map(p => p.weather.temp_c), slowPoints = weatherRows.map(p => 100 * p.slowdown);
  near(W.mean_start_temp, mean(temps), 'Mean start temperature of weather editions', .005 + 1e-9);

  // Within-course pairs at least 5 °C apart: did the hotter edition slow more?
  const pairs = [];
  for (const c of weatherCities) {
    const g = weatherRows.filter(p => p.city === c).sort((a, b) => a.year - b.year);
    for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
      if (!(Math.abs(g[i].weather.temp_c - g[j].weather.temp_c) >= 5)) continue;
      const [hot, cool] = g[i].weather.temp_c > g[j].weather.temp_c ? [g[i], g[j]] : [g[j], g[i]];
      pairs.push({ city: c, hot, cool, hit: 100 * hot.slowdown > 100 * cool.slowdown });
    }
  }
  const agree = pairs.filter(x => x.hit).length;
  assert.equal(W.pairs.min_gap_c, 5, 'Weather pair gap');
  assert.equal(W.pairs.total, pairs.length, 'Weather pairs: same-course editions at least 5 °C apart');
  assert.equal(W.pairs.hotter_slowed_more, agree, 'Weather pairs where the hotter edition slowed more');
  assert.deepEqual(W.pairs.list.map(x => [x.city, x.hot_year, x.cool_year, x.hotter_slowed_more]), pairs.map(x => [x.city, x.hot.year, x.cool.year, x.hit]),
    'Weather pair list');
  W.pairs.list.forEach((x, j) => {
    const label = `${x.city} ${x.hot_year}/${x.cool_year} pair`, { hot, cool } = pairs[j];
    near(x.hot_temp, hot.weather.temp_c, `${label}: hot temperature`, .05 + 1e-9); near(x.cool_temp, cool.weather.temp_c, `${label}: cool temperature`, .05 + 1e-9);
    near(x.hot_slowdown, hot.slowdown, `${label}: hot slowdown`, 5.1e-5); near(x.cool_slowdown, cool.slowdown, `${label}: cool slowdown`, 5.1e-5);
    printedOnce(x.hot_slowdown, hot.slowdown, `${label}: hot slowdown`); printedOnce(x.cool_slowdown, cool.slowdown, `${label}: cool slowdown`);
  });
  // Warmest and coolest edition of each course with at least three weather editions (the course pages print both).
  const hotCoolCities = weatherCities.filter(c => weatherRows.filter(p => p.city === c).length >= 3);
  assert.deepEqual(W.hot_cool.map(x => x.city).sort(byText), hotCoolCities, 'Warmest and coolest pairs: courses with at least three weather editions');
  for (const x of W.hot_cool) {
    const g = weatherRows.filter(p => p.city === x.city);
    const hot = g.reduce((a, b) => (b.weather.temp_c > a.weather.temp_c ? b : a)), cool = g.reduce((a, b) => (b.weather.temp_c < a.weather.temp_c ? b : a));
    assert.deepEqual([x.editions, x.hot.year, x.cool.year], [g.length, hot.year, cool.year], `${x.city}: warmest and coolest editions`);
    for (const [side, p] of [['hot', hot], ['cool', cool]]) {
      near(x[side].temp, p.weather.temp_c, `${x.city} ${side}: temperature`, .05 + 1e-9);
      near(x[side].slowdown, p.slowdown, `${x.city} ${side}: slowdown share`, 5.1e-5);
      printedOnce(x[side].slowdown, p.slowdown, `${x.city} ${p.year} (${side}): slowdown share`);
    }
  }

  // Slowdown (percent) on start temperature: pooled across editions, and course-demeaned.
  const across = pooledFit(temps, slowPoints), A = W.fits.slowdown_across;
  assert.equal(A.editions, weatherRows.length, 'Across-edition fit editions');
  near(A.slope, across.slope, 'Across-edition slowdown slope (points per °C)', 1e-4); near(A.r2, across.r2, 'Across-edition slowdown R²', 1e-4);
  const within = withinFit(weatherCities.map(c => {
    const g = weatherRows.filter(p => p.city === c);
    return [g.map(p => p.weather.temp_c), g.map(p => 100 * p.slowdown)];
  })), V = W.fits.slowdown_within;
  assert.deepEqual([V.editions, V.courses], [weatherRows.length, weatherCities.length], 'Within-course fit editions and courses');
  near(V.slope, within.slope, 'Within-course slowdown slope (points per °C)', 1e-4); near(V.r2, within.r2, 'Within-course slowdown R²', 1e-4);
  assert.ok(V.ci95[0] < within.slope && within.slope < V.ci95[1], `Within-course slope ${within.slope} lies inside its course-bootstrap interval [${V.ci95}]`);

  // Matched first 20 km: edition × 5–20 km pace band cells of at least 100, editions weighted equally.
  assert.deepEqual(doc.matched.map(band => [band.lo_s, band.hi_s]), MATCH_BANDS, 'Matched 5–20 km pace bands');
  const matchedCourses = {};
  doc.matched.forEach((band, b) => {
    const expected = new Map();
    for (const p of rows) if (p.bands[b].n >= MIN_CELL) expected.set(p.city, [...expected.get(p.city) || [], p.bands[b]]);
    assert.deepEqual(band.courses.map(course => course.city).sort(byText), [...expected.keys()].sort(byText), `${band.label}: courses with an edition cell of at least ${MIN_CELL}`);
    band.courses.forEach((course, j) => {
      const cells = expected.get(course.city), label = `${band.label} ${course.city}`;
      assert.deepEqual([course.editions, course.finishes], [cells.length, sum(cells.map(x => x.n))], `${label}: matched editions and finishes`);
      near(course.slowdown, mean(cells.map(x => x.slow / x.n)), `${label}: mean edition-cell slowdown share`, 5.1e-5);
      printedOnce(course.slowdown, mean(cells.map(x => x.slow / x.n)), `${label}: mean edition-cell slowdown share`);
      near(course.mean_baseline_s, mean(cells.map(x => x.baseline / x.n)), `${label}: mean 5–20 km pace`, .05 + 1e-6);
      const previous = band.courses[j - 1];
      assert.ok(!j || previous.slowdown < course.slowdown || previous.slowdown === course.slowdown && previous.city < course.city, `${label}: ordered by slowdown`);
    });
    matchedCourses[band.lo_s] = band.courses.length;
  });

  // Identification: the tested pool is every shape edition of a course with at least three, and the tallies follow the published predictions.
  const I = doc.identification, shapeCount = new Map(shapeCities.map(c => [c, shape.filter(p => p.city === c).length]));
  const pool = shape.filter(p => shapeCount.get(p.city) >= 3), poolCities = [...new Set(pool.map(p => p.city))].sort(byText);
  assert.deepEqual(I.editions.map(x => [x.city, x.year, x.n]), pool.map(p => [p.city, p.year, p.n]), 'Identification: shape editions of courses with at least three');
  assert.deepEqual([I.editions_tested, I.courses], [pool.length, poolCities.length], 'Identification: editions and courses tested');
  I.editions.forEach(x => assert.ok(poolCities.includes(x.predicted) && integer(x.rank, 1) && x.rank <= poolCities.length && (x.rank === 1) === (x.predicted === x.city),
    `${x.city} ${x.year}: prediction is a tested course and rank 1 means correct`));
  assert.equal(I.correct, I.editions.filter(x => x.predicted === x.city).length, 'Identification: correct = editions predicted as their own course');
  assert.equal(I.top3, I.editions.filter(x => x.rank <= 3).length, 'Identification: top three');
  near(I.chance, 1 / poolCities.length, 'Identification: chance rate', 5.1e-5);
  const perCourse = poolCities.map(c => ({ city: c, editions: I.editions.filter(x => x.city === c).length, correct: I.editions.filter(x => x.city === c && x.predicted === c).length }));
  assert.deepEqual(I.per_course, perCourse, 'Identification per course');
  assert.deepEqual([sum(I.per_course.map(x => x.editions)), sum(I.per_course.map(x => x.correct))], [I.editions_tested, I.correct], 'Identification per-course sums');
  for (const course of doc.courses) {
    const ident = perCourse.find(x => x.city === course.city);
    assert.deepEqual(course.identified, ident && { editions: ident.editions, correct: ident.correct }, `${course.city}: identification tally`);
  }

  // Years: edition cells, and per-year rows with a pooled median over every story finish of the year.
  assert.deepEqual(doc.years.cells.map(cell => [cell.city, cell.year, cell.n]), rows.map(p => [p.city, p.year, p.n]), 'Year cells: one per edition with at least 100 finishes');
  doc.years.cells.forEach((cell, j) => {
    const p = rows[j], label = `${p.city} ${p.year}`;
    assert.equal(cell.median_s, rint(p.median), `${label}: edition median finish`);
    near(cell.slowdown, p.slowdown, `${label}: edition sustained slowdown share`, 5.1e-5);
    printedOnce(cell.slowdown, p.slowdown, `${label}: edition sustained slowdown share`);
    if (p.weather) near(cell.temp, p.weather.temp_c, `${label}: start temperature`, .05 + 1e-9);
    else assert.equal(cell.temp, null, `${label}: no paired weather row, so no temperature`);
  });
  const years = [...new Set(rows.map(p => p.year))].sort((a, b) => a - b);
  assert.deepEqual(doc.years.by_year.map(row => [row.year, row.editions, row.courses, row.finishes]), years.map(y => {
    const g = rows.filter(p => p.year === y);
    return [y, g.length, new Set(g.map(p => p.city)).size, sum(g.map(p => p.n))];
  }), 'Years: editions, courses and finishes');
  for (const row of doc.years.by_year) {
    const g = rows.filter(p => p.year === row.year), all = storyEditions.filter(e => editions[e].year === row.year);
    const pooled = new Float64Array(sum(all.map(e => storyCount[e])));
    let j = 0;
    for (const e of all) for (const i of rowsOf(e)) pooled[j++] = times[i * 9 + 8];
    assert.equal(row.pooled_median_s, rint(sortedMedian(pooled)), `${row.year}: pooled median over every story finish of the year`);
    near(row.median_s, mean(g.map(p => p.median)), `${row.year}: mean of edition medians`, .5 + 1e-6);
    near(row.slowdown, mean(g.map(p => p.slowdown)), `${row.year}: mean edition slowdown share`, 5.1e-5);
    printedOnce(row.slowdown, mean(g.map(p => p.slowdown)), `${row.year}: mean edition slowdown share`);
  }
  return {
    editions: rows.length, courses: cities.length, shape_editions: shape.length, typical_sections: typical.length, weather_editions: weatherRows.length,
    weather_pairs: pairs.length, hotter_slowed_more: agree, within_slope: Math.round(within.slope * 1e4) / 1e4, matched_courses: matchedCourses,
    identification_tested: pool.length, years: years.length,
  };
}

// kick.json: grid screen, kick and magnet shares, section breaks, warning lights, stay rates, cost and gender counts.
function checkKick(doc) {
  const pace = (o, k) => (times[o + k] - (k ? times[o + k - 1] : 0)) / lengths[k];
  const rel = (o, k) => pace(o, k) / ((times[o + 3] - times[o]) / 15) - 1;
  const grid = [];
  for (const e of shapeEditions) {
    const rows = rowsOf(e);
    if (rows.length < MIN_CELL) continue;
    const kicks = new Float64Array(rows.length), secs = [4, 5, 6, 7].map(() => new Float64Array(rows.length));
    rows.forEach((i, j) => { const o = i * 9; kicks[j] = pace(o, 8) / pace(o, 7) - 1; secs.forEach((a, k) => { a[j] = rel(o, k + 4); }); });
    const mk = median(kicks), mr = secs.map(median), low = Math.min(...mr);
    if (mk < -0.15 || low < -0.05) grid.push({ edition: e, city: editions[e].city, year: editions[e].year, finishes: rows.length });
  }
  assert.deepEqual(doc.grid_screen.map(g => [g.city, g.year, g.finishes]).sort(), grid.map(g => [g.city, g.year, g.finishes]).sort(), 'Kick grid screen editions');
  doc.grid_screen.forEach(g => assert.equal(typeof g.reason, 'string', `${g.city} ${g.year}: grid screen reason`));
  const gridSet = new Set(grid.map(g => g.edition)), kickEditions = shapeEditions.filter(e => !gridSet.has(e));
  const n = sum(kickEditions.map(e => storyCount[e]));
  assert.equal(doc.cohort_n, n, 'Kick cohort: shape cohort without grid-screened editions');
  assert.ok(doc.method.includes(`Left out: ${countPhrase(flagged.length, 'start-offset edition')} and ${countPhrase(grid.length, 'edition')} whose timing grid looks shifted.`),
    'Kick method names the start-offset and grid-screen counts from the data');
  assert.equal(doc.editions, kickEditions.filter(e => storyCount[e] > 0).length, 'Kick editions');
  let faster = 0, slow = 0, slowFaster = 0;
  const mAll = new Float64Array(5), mSlow = new Float64Array(5), over10 = new Float64Array(9), over25 = new Float64Array(9);
  const warn = [4, 5, 6].map(() => Array.from({ length: 6 }, () => [0, 0]));
  const bins = [-10, 0, 0.05, 0.10, 0.15, 0.20, 0.25];
  const stay = [5, 6].map(() => [0, 0]);
  const gk = new Map();
  const bandEdges = [150, 180, 210, 240, 270, 300, 330, 360];
  eachRow(kickEditions, i => {
    const o = i * 9, R9 = Array.from({ length: 9 }, (_, k) => rel(o, k));
    const hit = [4, 5, 6, 7].map(k => R9[k] + 1e-12 >= .25), d = hit.some(Boolean);
    const isFaster = fasterPace(pace(o, 8), pace(o, 7));
    if (isFaster) faster++;
    if (d) { slow++; if (isFaster) slowFaster++; }
    for (let k = 4; k < 9; k++) { const f = fasterPace(pace(o, k), pace(o, k - 1)) ? 1 : 0; mAll[k - 4] += f; if (d) mSlow[k - 4] += f; }
    for (let k = 0; k < 9; k++) { if (R9[k] > .10) over10[k]++; if (R9[k] + 1e-12 >= .25) over25[k]++; }
    [4, 5, 6].forEach((sec, w) => {
      if (hit.slice(0, sec - 3).some(Boolean)) return;
      const b = bins.findIndex((lo, j) => j < 6 && R9[sec] >= lo && R9[sec] < bins[j + 1]);
      if (b < 0) return;
      warn[w][b][0]++; if (hit.slice(sec - 3).some(Boolean)) warn[w][b][1]++;
    });
    [5, 6].forEach((sec, j) => { if (R9[sec] + 1e-12 >= .25) { stay[j][0]++; if (R9[sec + 1] + 1e-12 >= .25) stay[j][1]++; } });
    const sex = genderOf[i];
    if (sex === 1 || sex === 2) {
      const band = bandEdges.filter(edge => ((times[o + 3] - times[o]) / 15) * 42.195 / 60 >= edge).length;
      const key = `${band}:${sex}`, cell = gk.get(key) || [0, 0];
      cell[0]++; if (isFaster) cell[1]++; gk.set(key, cell);
    }
  });
  const K = doc.kick;
  assert.deepEqual([K.n, K.faster, K.slowdown_n, K.slowdown_faster], [n, faster, slow, slowFaster], 'Kick counts');
  near(K.share, faster / n, 'Kick share', 1e-4); near(K.slowdown_share, slowFaster / slow, 'Kick share among sustained slowdowns', 1e-4);
  printedOnce(K.share, faster / n, 'Kick share'); printedOnce(K.slowdown_share, slowFaster / slow, 'Kick share among sustained slowdowns');
  doc.magnet.forEach((row, j) => { near(row.all, mAll[j] / n, `${row.section}: faster than previous`, 1e-4); near(row.slowdown, mSlow[j] / slow, `${row.section}: faster than previous among slowdowns`, 1e-4); });
  doc.breaks.all.sections.forEach((row, k) => { near(row.over10, over10[k] / n, `${row.section}: more than 10% slower`, 1e-4); near(row.over25, over25[k] / n, `${row.section}: 25% or more slower`, 1e-4); });
  assert.equal(doc.breaks.all.n, n, 'Break chart cohort');
  doc.warning.forEach((block, w) => {
    const labels = ['Faster', '0–5% slower', '5–10% slower', '10–15% slower', '15–20% slower', '20–25% slower'];
    const expected = warn[w].map((cell, b) => ({ label: labels[b], n: cell[0], later: cell[1] / cell[0] })).filter(row => row.n >= MIN_CELL);
    assert.deepEqual(block.rows.map(row => [row.label, row.n]), expected.map(row => [row.label, row.n]), `Warning after ${block.after}: rows`);
    block.rows.forEach((row, j) => {
      near(row.later, expected[j].later, `Warning after ${block.after} ${row.label}`, 1e-4);
      printedOnce(row.later, expected[j].later, `Warning after ${block.after} ${row.label}`);
    });
  });
  doc.recovery.stay.forEach((row, j) => { assert.equal(row.n, stay[j][0], `Stay ${row.source}: finishes at sustained-slowdown pace`); near(row.stay, stay[j][1] / stay[j][0], `Stay ${row.source}`, 1e-4); });
  doc.gender_kick.forEach(row => {
    const band = ['Under 2:30', '2:30–3:00', '3:00–3:30', '3:30–4:00', '4:00–4:30', '4:30–5:00', '5:00–5:30', '5:30–6:00', '6:00 and over'].indexOf(row.label);
    const w = gk.get(`${band}:2`), m = gk.get(`${band}:1`);
    assert.deepEqual([row.women_n, row.men_n], [w[0], m[0]], `${row.label}: women and men counts`);
    near(row.women, w[1] / w[0], `${row.label}: women kick share`, 1e-4); near(row.men, m[1] / m[0], `${row.label}: men kick share`, 1e-4);
    printedOnce(row.women, w[1] / w[0], `${row.label}: women kick share`); printedOnce(row.men, m[1] / m[0], `${row.label}: men kick share`);
  });
  // Recurrence (insights_kick.follow): consecutive races of one runner key, 1 to 3 years apart, neither year holding
  // another finish of that runner; the later race must sit in a stratum (its edition and 5 s/km band of 5–20 km pace)
  // of at least 100 finishes, whose leave-one-out share of sustained slowdowns is what the later race is expected to
  // show. Recounted for the runner key in use and for the key on high links alone (lead ruling R6, November 14, 2026).
  {
    const count = n, idx = new Uint32Array(count), slowed = new Uint8Array(count), stratum = new Float64Array(count);
    const strata = new Map();
    let j = 0;
    eachRow(kickEditions, (i, e) => {
      const o = i * 9, d = [4, 5, 6, 7].some(k => rel(o, k) + 1e-12 >= .25) ? 1 : 0;
      const key = e * 1000 + Math.floor((times[o + 3] - times[o]) / 15 / 5);
      idx[j] = i; slowed[j] = d; stratum[j] = key;
      const cell = strata.get(key) || [0, 0];
      cell[0]++; cell[1] += d; strata.set(key, cell);
      j++;
    });
    const yearOf = j => rowYear[idx[j]], cityOf = j => editions[editionOf[idx[j]]].city;
    const recount = keys => {
      // Ordered by runner key, then year (two finishes of one key in one year are both left out, so their order is immaterial).
      const years = Int16Array.from({ length: count }, (_, j) => yearOf(j));
      const order = Uint32Array.from({ length: count }, (_, j) => j).sort((a, b) => keys[idx[a]] - keys[idx[b]] || years[a] - years[b]);
      const same = (a, b) => keys[idx[a]] === keys[idx[b]];
      const single = p => !(p > 0 && same(order[p], order[p - 1]) && years[order[p]] === years[order[p - 1]])
        && !(p + 1 < count && same(order[p], order[p + 1]) && years[order[p]] === years[order[p + 1]]);
      const cells = { after_slowdown: [0, 0, 0], after_none: [0, 0, 0], after_slowdown_same_course: [0, 0, 0], after_slowdown_other_course: [0, 0, 0] };
      let pairs = 0;
      for (let p = 0; p + 1 < count; p++) {
        const a = order[p], b = order[p + 1], gap = years[b] - years[a];
        if (!same(a, b) || gap < 1 || gap > 3 || !single(p) || !single(p + 1)) continue;
        const [size, hits] = strata.get(stratum[b]);
        if (size < MIN_CELL) continue;
        pairs++;
        const expected = (hits - slowed[b]) / Math.max(size - 1, 1);
        const into = slowed[a] ? ['after_slowdown', cityOf(a) === cityOf(b) ? 'after_slowdown_same_course' : 'after_slowdown_other_course'] : ['after_none'];
        for (const name of into) { cells[name][0]++; cells[name][1] += slowed[b]; cells[name][2] += expected; }
      }
      return { pairs, cells };
    };
    const compare = (published, recounted, label) => {
      assert.equal(published.pairs, recounted.pairs, `${label}: pairs`);
      for (const [name, [pairs, observed, expected]] of Object.entries(recounted.cells)) {
        const cell = published[name];
        assert.equal(cell === null, pairs < MIN_CELL, `${label} ${name}: published exactly from ${MIN_CELL} pairs`);
        if (cell === null) continue;
        assert.equal(cell.pairs, pairs, `${label} ${name}: pairs`);
        near(cell.observed, observed / pairs, `${label} ${name}: observed share`, 1e-9); near(cell.expected, expected / pairs, `${label} ${name}: expected share`, 1e-9);
      }
    };
    const high = doc.recurrence.high_links_only;
    assert.ok(high && typeof high.note === 'string' && typeof doc.recurrence.note === 'string', 'Recurrence carries its high-links-only variant and both notes');
    compare(doc.recurrence, recount(runnerOf), 'Recurrence');
    compare(high, recount(runnerHighOf), 'Recurrence on high links alone');
  }
  // Cost bands use the story cohort: same 5–20 km pace (15-minute marathon equivalent), with and without a sustained slowdown.
  const cost = new Map();
  eachRow(storyEditions, i => {
    const o = i * 9, equiv = ((times[o + 3] - times[o]) / 15) * 42.195 / 60, lo = 150 + 15 * Math.floor((equiv - 150) / 15);
    if (equiv < 150 || lo >= 360) return;
    const cell = cost.get(lo) || [0, 0]; cell[sustained(times, o) ? 0 : 1]++; cost.set(lo, cell);
  });
  doc.cost.bands.forEach(row => assert.deepEqual([row.slowdown_n, row.other_n], cost.get(row.lo_min), `${row.label}: cost-band counts`));
  return { cohort_n: n, grid_screen: grid.length, faster, slowdown_n: slow, warning_rows: sum(doc.warning.map(b => b.rows.length)), cost_bands: doc.cost.bands.length };
}

// 11. Runner tools: the final-kick cohort (story cohort without start-offset and grid-screened editions).
let toolEditionCache = null;
function toolEditions() {
  if (toolEditionCache) return toolEditionCache;
  const pace = (o, k) => (times[o + k] - (k ? times[o + k - 1] : 0)) / lengths[k];
  const grid = new Set();
  for (const e of shapeEditions) {
    const rows = rowsOf(e);
    if (rows.length < MIN_CELL) continue;
    const kicks = new Float64Array(rows.length), secs = [4, 5, 6, 7].map(() => new Float64Array(rows.length));
    rows.forEach((i, j) => { const o = i * 9, base = (times[o + 3] - times[o]) / 15; kicks[j] = pace(o, 8) / pace(o, 7) - 1; secs.forEach((a, k) => { a[j] = pace(o, k + 4) / base - 1; }); });
    if (median(kicks) < -0.15 || Math.min(...secs.map(median)) < -0.05) grid.add(e);
  }
  toolEditionCache = shapeEditions.filter(e => !grid.has(e) && storyCount[e] > 0);
  return toolEditionCache;
}
const slugify = name => name.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
// numpy.quantile (linear) on a sorted array
const npQuantile = (sorted, p) => { const h = (sorted.length - 1) * p, lo = Math.floor(h); return lo + 1 < sorted.length ? sorted[lo] + (h - lo) * (sorted[lo + 1] - sorted[lo]) : sorted[lo]; };
const toolSlowdown = o => sustained(times, o);
function onsetKm(o) {
  const base = (times[o + 3] - times[o]) / 15;
  for (let k = 4; k < 8; k++) if ((times[o + k] - times[o + k - 1]) / 5 / base - 1 + 1e-12 >= .25) return 20 + 5 * (k - 4);
  return -1;
}
function toolCohortCheck(doc, label) {
  const eds = toolEditions(), n = sum(eds.map(e => storyCount[e]));
  assert.equal(doc.cohort_n, n, `${label}: tool cohort is the final-kick cohort`);
  return eds;
}

function checkProjector(doc) {
  const eds = toolCohortCheck(doc, 'Projector');
  const MATS = [5, 10, 15, 20, 25, 30, 35, 40], VARIANTS = ['all', 'men', 'women', 'faster', 'similar', 'slower'];
  const slugOf = new Map(eds.map(e => [e, slugify(editions[e].city)]));
  let cells = 0, sampled = 0;
  for (let k = 0; k < 8; k++) {
    const km = MATS[k], counts = new Map(), sample = new Map();
    eachRow(eds, (i, e) => {
      const o = i * 9, t = times[o + k], band = Math.floor(t * 42.195 / km / 120);
      const variants = ['all'];
      if (genderOf[i] === 1) variants.push('men'); else if (genderOf[i] === 2) variants.push('women');
      if (k > 0) { const r = ((t - times[o + k - 1]) / 5) / (t / km) - 1; variants.push(r < -0.02 ? 'faster' : Math.abs(r) <= 0.02 ? 'similar' : 'slower'); }
      for (const scope of ['all', slugOf.get(e)]) for (const v of variants) {
        if (scope !== 'all' && (v === 'men' || v === 'women')) continue;
        const key = `${scope}|${v}|${band}`, c = counts.get(key) || { n: 0, eds: new Set() };
        c.n++; c.eds.add(e); counts.set(key, c);
      }
      if (km === 20 || km === 30) { const key = band; const list = sample.get(key) || []; list.push(i); sample.set(key, list); }
    });
    // every published cell matches the recount; every recount group of 100+ is published
    const published = new Set();
    for (const [file, sha] of Object.entries(doc.shards)) {
      const m = file.match(/^tools\/projector\/([a-z0-9-]+)\/(\d+)\.json$/);
      assert.ok(m, `${file}: projector shard path`);
      if (Number(m[2]) !== km) continue;
      const shard = docs.get(file);
      assert.equal(shard.mat_km, km); assert.equal(shard.scope, m[1]); assert.equal(shard.band_s, 120);
      for (const [v, col] of Object.entries(shard.cells)) {
        assert.ok(VARIANTS.includes(v), `${file}: variant ${v}`);
        col.b.forEach((b, j) => {
          const c = counts.get(`${m[1]}|${v}|${b / 120}`);
          assert.ok(c, `${file} ${v} ${b}: band exists in the cohort`);
          assert.equal(col.n[j], c.n, `${file} ${v} ${b}: finishes`); assert.equal(col.ed[j], c.eds.size, `${file} ${v} ${b}: editions`);
          assert.equal(col.q[j].length, 19); assert.ok(col.q[j].every((x, h) => !h || x >= col.q[j][h - 1]), `${file} ${v} ${b}: percentiles increase`);
          assert.equal(col.later[j].length, 7 - k, `${file} ${v} ${b}: later mats`);
          published.add(`${m[1]}|${v}|${b / 120}`); cells++;
        });
      }
    }
    for (const [key, c] of counts) if (c.n >= MIN_CELL) assert.ok(published.has(key), `Projector ${km} km ${key}: a group of ${c.n} finishes is missing`);
    if (km === 20 || km === 30) {
      // Exact percentiles, slowdown split and remaining pace for every All-courses, all-finishes cell at 20 and 30 km.
      const col = docs.get(`tools/projector/all/${km}.json`).cells.all;
      col.b.forEach((b, j) => {
        const rows = sample.get(b / 120); const fin = Float64Array.from(rows, i => times[i * 9 + 8]).sort();
        doc.quantiles.forEach((p, h) => assert.ok(Math.abs(col.q[j][h] - npQuantile(fin, p)) <= 0.51, `Projector ${km} km ${b}: p${Math.round(p * 100)}`));
        let already = 0, later = 0;
        const rem = Float64Array.from(rows, i => (times[i * 9 + 8] - times[i * 9 + k]) / (42.195 - km)).sort();
        rows.forEach(i => { const on = onsetKm(i * 9); if (on >= 0) { if (on + 5 <= km) already++; else later++; } });
        near(col.sd[j][0], already / rows.length, `Projector ${km} km ${b}: slowdown already recorded`, 1e-4);
        near(col.sd[j][1], later / rows.length, `Projector ${km} km ${b}: slowdown after this mat`, 1e-4);
        near(col.rp[j], npQuantile(rem, 0.5), `Projector ${km} km ${b}: median remaining pace`, 0.051);
        sampled++;
      });
    }
  }
  assert.ok(doc.validation.length >= 15 && doc.validation.every(v => v.coverage_p10_p90 > 0.7 && v.coverage_p10_p90 < 0.9), 'Projector held-out validation is reported');
  return { cells, sampled_exact: sampled, scopes: doc.scopes.length, validation_rows: doc.validation.length };
}

function checkPaceBand(doc) {
  const eds = toolCohortCheck(doc, 'Pace band');
  const counts = new Map(), slugOf = new Map(eds.map(e => [e, slugify(editions[e].city)]));
  const SAMPLE = new Set([180, 210, 240, 270, 300]), sample = new Map();
  eachRow(eds, (i, e) => {
    const o = i * 9, F = times[o + 8], slow = toolSlowdown(o) ? 'slowdown' : 'held';
    const g = genderOf[i] === 1 ? 'men' : genderOf[i] === 2 ? 'women' : null;
    for (let G = Math.floor(F / 60) + 1; G * 60 - 300 <= F; G++) {
      if (G < 150 || G > 390) continue;
      for (const scope of ['all', slugOf.get(e)]) for (const gender of g ? ['all', g] : ['all']) for (const group of ['all', slow]) {
        const key = `${scope}|${gender}|${group}|${G}`; counts.set(key, (counts.get(key) || 0) + 1);
      }
      if (SAMPLE.has(G)) { const list = sample.get(G) || []; list.push(i); sample.set(G, list); }
    }
  });
  let groups = 0;
  const published = new Set();
  for (const file of Object.keys(doc.shards)) {
    const m = file.match(/^tools\/pace-band\/([a-z0-9-]+)\/(all|men|women)\.json$/);
    assert.ok(m, `${file}: pace band shard path`);
    const shard = docs.get(file);
    assert.equal(shard.window_s, 300);
    for (const [group, col] of Object.entries(shard.groups)) {
      col.g.forEach((G, j) => {
        assert.equal(col.n[j], counts.get(`${m[1]}|${m[2]}|${group}|${G}`), `${file} ${group} ${G}: finishes in [G − 5:00, G)`);
        assert.equal(col.e50[j].length, 9); assert.ok(col.e50[j].every((x, h) => !h || x > col.e50[j][h - 1]), `${file} ${group} ${G}: elapsed medians increase`);
        published.add(`${m[1]}|${m[2]}|${group}|${G}`); groups++;
      });
    }
  }
  // A goal is listed when its all-finishes window has 100+; held and slowdown appear only where they reach 100 on their own.
  for (const [key, n] of counts) {
    const [scope, gender, group, G] = key.split('|');
    if (n >= MIN_CELL && (group === 'all' || (counts.get(`${scope}|${gender}|all|${G}`) || 0) >= MIN_CELL)) assert.ok(published.has(key), `Pace band ${key}: a group of ${n} finishes is missing`);
  }
  const all = docs.get('tools/pace-band/all/all.json').groups.all;
  for (const [G, rows] of sample) {
    const j = all.g.indexOf(G);
    assert.ok(j >= 0, `Pace band ${G}: sampled goal is published`);
    for (let k = 0; k < 9; k++) {
      const v = Float64Array.from(rows, i => times[i * 9 + k]).sort();
      assert.ok(Math.abs(all.e50[j][k] - npQuantile(v, 0.5)) <= 0.51, `Pace band ${G}: median elapsed at point ${k}`);
    }
    near(all.sd[j], rows.filter(i => toolSlowdown(i * 9)).length / rows.length, `Pace band ${G}: sustained-slowdown share`, 1e-4);
    printedOnce(all.sd[j], rows.filter(i => toolSlowdown(i * 9)).length / rows.length, `Pace band ${G}: sustained-slowdown share`);
  }
  return { groups, sampled_goals: sample.size };
}

function toolWeather(eds) {
  const weather = contextWeather(eds), out = new Map();
  for (const e of eds) {
    const w = weather.get(e);
    if (w && foldName(w.weather_race) === foldName(editions[e].race || '')) out.set(e, w);
  }
  return out;
}

function checkWeatherMatch(doc) {
  const eds = toolCohortCheck(doc, 'Weather match'), valid = toolWeather(eds);
  assert.deepEqual(doc.editions.map(r => [r.city, r.year]), eds.filter(e => valid.has(e)).map(e => [editions[e].city, editions[e].year]), 'Weather match: editions with a valid, matching weather row');
  const byId = doc.editions.map(r => editionIndex.get(editionKey(r.city, r.year)));
  doc.editions.forEach((r, j) => {
    const w = valid.get(byId[j]);
    near(r.temp_c, Math.round(w.temp_c * 10) / 10, `${r.city} ${r.year}: start temperature`, 1e-9);
    // Wind keeps the source's two decimals, so the tool prints the mph the course pages print (October 22, 2026: rounded
    // to 0.1 m/s first, 106 of 197 editions printed another mph); dew point and warming are rounded to one.
    for (const [key, source, tolerance] of [['wind_mps', 'wind_mps', 1e-9], ['dew_c', 'dewpoint_c', .05 + 1e-9], ['warming_c', 'warming_c', .05 + 1e-9]]) {
      if (w[source] == null) assert.equal(r[key], null, `${r.city} ${r.year}: ${key} without a source value`);
      else near(r[key], w[source], `${r.city} ${r.year}: ${key}`, tolerance);
    }
  });
  const per = new Map();
  for (const e of byId) {
    const bands = new Map();
    for (const i of rowsOf(e)) {
      const o = i * 9, base = (times[o + 3] - times[o]) / 15, k = Math.floor((base - 180) / 15);
      if (k < 0 || k >= 33) continue;
      const b = bands.get(k) || []; b.push(i); bands.set(k, b);
    }
    per.set(e, bands);
  }
  const expected = [];
  for (let c = -2; c <= 28; c++) for (const hw of [2, 3]) for (let k = 0; k < 33; k++) {
    const matched = byId.map((e, id) => [e, id]).filter(([e]) => Math.abs(valid.get(e).temp_c - c) <= hw + 1e-9 && (per.get(e).get(k)?.length || 0) >= 20);
    const n = sum(matched.map(([e]) => per.get(e).get(k).length));
    if (matched.length >= 3 && n >= MIN_CELL) expected.push({ c, hw, pace: 180 + 15 * k, n, ed: matched.map(([, id]) => id), sd: mean(matched.map(([e]) => per.get(e).get(k).filter(i => toolSlowdown(i * 9)).length / per.get(e).get(k).length)) });
  }
  assert.deepEqual(doc.rows.map(r => [r.c, r.hw, r.pace, r.n, r.ed]), expected.map(r => [r.c, r.hw, r.pace, r.n, r.ed]), 'Weather match rows, finishes and matched editions');
  doc.rows.forEach((r, j) => near(r.sd, expected[j].sd, `Weather ${r.c}±${r.hw} °C, ${r.pace} s/km: edition-balanced slowdown share`, 1e-4));
  return { editions: doc.editions.length, rows: doc.rows.length };
}

function checkCourseGoal(doc) {
  const eds = toolCohortCheck(doc, 'Course goal');
  const cities = [...new Set(eds.map(e => editions[e].city))].sort(byText);
  const expectedRows = [], expectedGaps = [];
  for (const city of cities) {
    const cityEds = eds.filter(e => editions[e].city === city);
    for (let G = 150; G <= 390; G += 5) {
      const g = G * 60 / 42.195, parts = [];
      for (const e of cityEds) {
        const sel = Array.from(rowsOf(e)).filter(i => Math.abs(((times[i * 9 + 3] - times[i * 9]) / 15) / g - 1) <= 0.02);
        if (sel.length >= 20) parts.push(sel);
      }
      const n = sum(parts.map(p => p.length));
      if (parts.length < 3 || n < MIN_CELL) { expectedGaps.push([G, city]); continue; }
      const pooled = parts.flat();
      expectedRows.push({ goal: G, city, n, ed: parts.length, under: pooled.filter(i => times[i * 9 + 8] < G * 60).length / n,
        sd: mean(parts.map(p => p.filter(i => toolSlowdown(i * 9)).length / p.length)) });
    }
  }
  assert.deepEqual(doc.rows.map(r => [r.goal, r.city, r.n, r.ed]), expectedRows.map(r => [r.goal, r.city, r.n, r.ed]), 'Course goal rows');
  doc.rows.forEach((r, j) => {
    near(r.under, expectedRows[j].under, `${r.city} ${r.goal}: under goal`, 1e-4); near(r.sd, expectedRows[j].sd, `${r.city} ${r.goal}: slowdown share`, 1e-4);
    printedOnce(r.under, expectedRows[j].under, `${r.city} ${r.goal}: under goal`); printedOnce(r.sd, expectedRows[j].sd, `${r.city} ${r.goal}: slowdown share`);
  });
  assert.deepEqual(doc.unavailable.map(u => [u.goal, u.city]), expectedGaps, 'Course goal unavailable rows');
  assert.deepEqual(doc.courses.map(c => c.city), cities, 'Course goal course list');
  // Each course's context: its editions and finishes in the tool cohort, its race months (the cohort's reviewed race
  // date of each edition, else its matched weather row's date) and the start temperatures of its matched weather rows.
  const weather = toolWeather(eds);
  for (const course of doc.courses) {
    const cityEds = eds.filter(e => editions[e].city === course.city), months = new Set(), temps = [];
    for (const e of cityEds) {
      const w = weather.get(e);
      if (w) temps.push(w.temp_c);
      const dated = editions[e].race_date || (w ? w.date : null);
      if (dated) months.add(Number(dated.slice(5, 7)));
    }
    assert.deepEqual([course.slug, course.editions, course.finishes, course.months, course.weather_editions],
      [slugify(course.city), cityEds.length, sum(cityEds.map(e => storyCount[e])), [...months].sort((a, b) => a - b), temps.length], `${course.city}: course context (editions, finishes, race months, weather editions)`);
    assert.equal(course.start_temp_c === null, temps.length === 0, `${course.city}: start temperatures exactly where a weather row matched`);
    if (temps.length) { near(course.start_temp_c[0], Math.min(...temps), `${course.city}: coolest start`, .051); near(course.start_temp_c[1], Math.max(...temps), `${course.city}: warmest start`, .051); }
  }
  return { rows: doc.rows.length, unavailable: doc.unavailable.length, courses: doc.courses.length };
}

// Terrain splits (tools/course-terrain.json): the visitor's goal spread over a corrected route profile with one published
// grade curve. No finish data enters it. Bound to the adopted release, the runner-context manifest's course profiles, the
// audited correction registry and its two scripts; the model is recomputed independently in verify-tools.
const TERRAIN_SLUGS = ['amsterdam', 'austin', 'boston', 'chicago', 'eindhoven', 'london', 'madrid', 'new-york', 'rotterdam', 'valencia'];
const TERRAIN_MODEL = { name: 'strava-2017-quadratic', a1: 0.02869556, a2: 0.001520768, clamp_pct: [-10, 10], grid_points: 4221, median_samples: 21,
  sigma_samples: 10, kernel_half_width: 40, edges: 'nearest', grade: 'central-differences', weights: 'trapezoid' };
// Deck guards on the published model input, official axis (route km x 42.195 / route length), against published clearances:
// Verrazzano 69.5 m (228 ft, Britannica / Wikipedia), Pulaski 11.9 m (39 ft, Coast Guard drawbridge rule), Queensboro 39.9 m
// (131 ft, Waterway Guide), Willis Ave 7.3 m (24 ft) and Madison Ave 7.6 m (25 ft, 33 CFR 117.789); Erasmusbrug is a
// regression guard on its 16.5 m deck. A supplied ground model reads each of them near water level, and each window holds
// only the span over the water, so the uncorrected supplied profile fails every guard (test_course_terrain.py asserts it
// on the release's profile): the Willis window stops at the swing span (0-1.8 m uncorrected), short of the Bronx approach,
// whose ground already reaches 10.5 m.
const TERRAIN_DECKS = [['new-york', 'Verrazzano', 0.9, 1.5, 75], ['new-york', 'Pulaski', 20.6, 21.6, 14], ['new-york', 'Queensboro', 23.3, 25.8, 40],
  ['new-york', 'Willis Ave', 31.0, 31.45, 9], ['new-york', 'Madison Ave', 33.1, 33.9, 7.6],
  ['rotterdam', 'Erasmusbrug 1', 0.3, 0.9, 14], ['rotterdam', 'Erasmusbrug 2', 26.2, 27.2, 14]];
const strictlyIncreasing = values => values.every((v, i) => !i || v > values[i - 1]);
function checkCourseTerrain(doc) {
  assert.ok(doc, `${TERRAIN_FILE} is published`);
  assert.deepEqual(TERRAIN_SCRIPTS.filter(name => !(name in manifest.scripts)), [], `${TERRAIN_FILE} binds its builder and model in the manifest`);
  assert.deepEqual(Object.keys(doc).sort(), ['context_manifest_sha256', 'corrections_sha256', 'corrections_version', 'course_profiles_sha256', 'courses',
    'even', 'family', 'input_as_of', 'model', 'release_tag', 'schema_version', 'scripts'], 'Terrain file fields');
  assert.equal(doc.family, 'tool-course-terrain'); assert.equal(doc.schema_version, 1);
  assert.equal(doc.release_tag, pin.tag, 'Terrain splits use the adopted release');
  assert.equal(doc.input_as_of, context.input_as_of, 'Terrain splits: runner-context input timestamp');
  assert.equal(doc.context_manifest_sha256, contextSha, 'Terrain splits bind the current runner-context manifest');
  assert.equal(doc.course_profiles_sha256, context.input_files['course_profiles.parquet'], 'Terrain splits use the adopted course profiles');
  assert.equal(terrainRegistry.input.sha256, doc.course_profiles_sha256, 'The correction registry was audited against the adopted course profiles');
  assert.equal(doc.corrections_sha256, hash(terrainRegistryBytes), 'Stale correction registry');
  assert.equal(doc.corrections_version, terrainRegistry.version, 'Correction registry version');
  assert.deepEqual(Object.keys(doc.scripts).sort(), TERRAIN_SCRIPTS, 'Terrain scripts');
  for (const name of TERRAIN_SCRIPTS) {
    const digest = hash(fs.readFileSync(path.join(analysisDir, name)));
    assert.equal(doc.scripts[name], digest, `Stale terrain script: ${name}`); assert.equal(manifest.scripts[name], digest, `Manifest binds ${name}`);
  }
  assert.deepEqual(doc.model, TERRAIN_MODEL, 'Terrain model constants');
  // Course sets: exactly the ten terrain courses; every other registry course at even pace with its reason.
  const registry = new Map(terrainRegistry.courses.map(c => [c.slug, c]));
  assert.equal(registry.size, terrainRegistry.courses.length, 'One registry entry per course');
  assert.deepEqual(doc.courses.map(c => c.slug), TERRAIN_SLUGS, 'Terrain courses');
  assert.deepEqual(terrainRegistry.courses.filter(c => c.band === 'terrain').map(c => c.slug).sort(), TERRAIN_SLUGS, 'Registry terrain courses');
  assert.deepEqual(doc.even, terrainRegistry.courses.filter(c => c.band !== 'terrain').map(c => ({ slug: c.slug, city: c.city, why: c.why }))
    .sort((a, b) => byText(a.slug, b.slug)), 'Even-pace courses and reasons');
  assert.ok(doc.even.every(c => registry.get(c.slug).band === 'even' && ['held', 'profile'].includes(c.why)), 'Even-pace reasons');
  assert.deepEqual(doc.even.filter(c => c.why === 'held').map(c => c.slug), ['oslo', 'warsaw'], 'Held courses');
  const paceBand = docs.get('tools/pace-band.json');
  const scopes = new Set((paceBand?.scopes || []).map(s => s.slug));
  let points = 0;
  for (const c of doc.courses) {
    const r = registry.get(c.slug), label = `Terrain ${c.city}`;
    assert.deepEqual(Object.keys(c).sort(), ['city', 'class', 'features', 'flags', 'half', 'km', 'max_grade_pct', 'mi', 'race', 'route', 'route_km',
      'slug', 'smoothed_gain_m', 'sources', 'strip'], `${label}: fields`);
    assert.equal(c.city, r.city); assert.equal(c.class, r.class); assert.ok(['a', 'b'].includes(c.class), `${label}: class a or b`);
    assert.equal(r.band, 'terrain'); assert.ok(!('why' in r), `${label}: a terrain course has no why`);
    assert.ok(scopes.has(c.slug), `${label}: a pace-band scope`);
    assert.ok(typeof c.race === 'string' && c.race.length, `${label}: race name`);
    assert.ok(c.sources.length && c.sources.every(s => ['dataset', 'url', 'licence', 'retrieved'].every(k => typeof s[k] === 'string' && s[k].length)
      && /^https:\/\//.test(s.url) && /^\d{4}-\d{2}-\d{2}$/.test(s.retrieved)), `${label}: sources with url, licence and retrieved`);
    assert.deepEqual(c.sources, r.sources, `${label}: sources as in the registry`);
    assert.deepEqual(c.flags, r.flags || [], `${label}: flags as in the registry`);
    // Shapes: u at whole km and whole miles, strictly increasing inside (0, 1), in distance order.
    assert.equal(c.km.length, 42, `${label}: 42 km shares`); assert.equal(c.mi.length, 26, `${label}: 26 mile shares`);
    const byDistance = [...c.km.map((u, i) => [i + 1, u]), ...c.mi.map((u, i) => [(i + 1) * 1.609344, u]), [21.0975, c.half]].sort((a, b) => a[0] - b[0]);
    assert.ok([...c.km, ...c.mi, c.half].every(u => finite(u) && u > 0 && u < 1 && Math.abs(u * 1e7 - Math.round(u * 1e7)) < 1e-6), `${label}: shares in (0, 1), 7 decimals`);
    assert.ok(strictlyIncreasing(c.km) && strictlyIncreasing(c.mi) && strictlyIncreasing(byDistance.map(p => p[1])), `${label}: shares increase with distance`);
    assert.ok(c.km[20] < c.half && c.half < c.km[21], `${label}: halfway between 21 and 22 km`);
    assert.ok(finite(c.max_grade_pct) && c.max_grade_pct >= 0 && c.max_grade_pct <= 8, `${label}: smoothed grade at most 8%`);
    // The published model input: the corrected route, on its own axis.
    const d = c.route.d_km, m = c.route.m;
    assert.ok(Array.isArray(d) && d.length >= 20 && d.length === m.length && d.every(finite) && m.every(finite), `${label}: route input`);
    assert.ok(strictlyIncreasing(d) && d[0] === 0, `${label}: route distances start at 0 and increase`);
    assert.equal(c.route_km, Math.round((d[d.length - 1] - d[0]) * 1000) / 1000, `${label}: route length`);
    assert.ok(d.every(v => Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-6) && m.every(v => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6), `${label}: route rounded to 0.001 km and 0.01 m`);
    points += d.length;
    assert.equal(c.strip.step_km, 0.5); assert.equal(c.strip.m.length, 85, `${label}: strip every 0.5 km to 42 km`);
    assert.ok(c.strip.m.every(finite) && c.strip.min <= Math.min(...c.strip.m) + 0.05 && c.strip.max >= Math.max(...c.strip.m) - 0.05, `${label}: strip range`);
    assert.ok(c.strip.min >= Math.min(...m) - 0.05 && c.strip.max <= Math.max(...m) + 0.05, `${label}: smoothing stays inside the route input`);
    assert.ok(finite(c.strip.gain) && finite(c.strip.loss) && c.strip.gain >= 0 && c.strip.loss >= 0 && c.smoothed_gain_m === c.strip.gain, `${label}: gain and loss`);
    // Features: curated structures, inside one range correction or applied structure, mapped to the official axis.
    const official = km => Math.round((km - d[0]) * 42.195 / (d[d.length - 1] - d[0]) * 1000) / 1000;
    const ranges = [...(r.corrections || []).filter(x => (x.mode || 'replace_range') !== 'replace_all').map(x => [x.km_from, x.km_to]),
      ...(r.structures_applied || []).map(x => [x.d_from, x.d_to])];
    assert.deepEqual(c.features, (r.features || []).map(f => ({ id: f.id, name: f.name, short: f.short, from_km: official(f.km_from), to_km: official(f.km_to) })), `${label}: features`);
    for (const f of r.features || []) {
      assert.ok(f.km_from < f.km_to && ranges.some(([a, b]) => a - 1e-9 <= f.km_from && f.km_to <= b + 1e-9), `${label}: ${f.id} lies inside a correction range`);
    }
    assert.ok(strictlyIncreasing(c.features.map(f => f.from_km)), `${label}: features in race order`);
  }
  const ny = doc.courses.find(c => c.slug === 'new-york');
  assert.deepEqual(ny.features.map(f => f.id), ['nyc-verrazzano', 'nyc-pulaski', 'nyc-queensboro', 'nyc-willis', 'nyc-madison'], 'New York features');
  const decks = {};
  for (const [slug, name, from, to, floor] of TERRAIN_DECKS) {
    const c = doc.courses.find(x => x.slug === slug), d = c.route.d_km, L = d[d.length - 1] - d[0];
    const inWindow = c.route.m.filter((_, i) => { const km = (d[i] - d[0]) * 42.195 / L; return km >= from && km <= to; });
    assert.ok(inWindow.length >= 2 && Math.max(...inWindow) >= floor, `${c.city} ${name}: corrected deck reaches ${floor} m between ${from} and ${to} km`);
    decks[`${slug}:${name}`] = Math.max(...inWindow);
  }
  // Every registry course outside the terrain set carries no features; a class c course is never terrain.
  assert.ok(terrainRegistry.courses.every(c => c.band === 'terrain' ? c.class !== 'c' : !(c.features || []).length), 'Registry bands and features');
  return { courses: doc.courses.length, even: doc.even.length, route_points: points, decks };
}

const checkers = { 'finish-times': checkFinishTimes, archetypes: checkArchetypes, positions: checkPositions, demographics: checkDemographics, replay: checkReplay, courses: checkCourses, kick: checkKick,
  'tool-projector': checkProjector, 'tool-pace-band': checkPaceBand, 'tool-weather-match': checkWeatherMatch, 'tool-course-goal': checkCourseGoal };
const recounted = {}, genericOnly = [];
for (const [family, doc] of families) {
  if (checkers[family]) recounted[family] = checkers[family](doc); else genericOnly.push(family);
}
recounted['tool-course-terrain'] = checkCourseTerrain(docs.get(TERRAIN_FILE));
assert.ok('finish-times' in recounted && 'replay' in recounted, 'Core story families are present');

// 10. No published string equals a recorded runner name. The cohort holds no names (it is names-free by design), so
// the guard reads them where the release's names are. It reads every source it is given and needs at least one:
//
//   1. The runner lookup, through the lookup's own Node reader (scripts/lib/lookup-files.cjs; every file it opens is
//      checked against the manifest's hash chain). The folder is the one PACE_NOTES_LOOKUP_DIR names (the `runners`
//      folder of a lookup build) or, without the variable, the data root's `runners` once that is a schema-2 lookup;
//      it must be the adopted release's. Each published string is asked of it twice (`nameExists`): as written, so a
//      trailing country code is dropped as the lookup drops it, and in this verifier's normalised form. A string
//      matches when some search name has exactly its search words (word order, case, accents and a repeated word
//      aside), over the release's marathon and half results. First source since November 14, 2026 (lead routing):
//      the workflow needs no names file once the lookup of the adopted release is committed.
//   2. The names file PACE_NOTES_NAMES_FILE names (gzip text, one recorded marathon name per line;
//      scripts/charts/extract-names.py writes it from the adapted input, with a sidecar <file>.json that states the
//      input it came from), kept for now as the second source: read as well whenever the variable is set, and alone
//      while no schema-2 lookup can be read. Every string value of every file was normalised into `copyStrings`
//      above; each recorded name is normalised the same way and looked up there.
//
// It is the last check, so everything above is recounted first, and without a source this verifier fails: it never
// passes without having compared the names.
//
// Reviewed coincidences. The release holds 7.8 million marathon records and 2.5 million half records (5.4 million
// records in the lookup this guard read until November 14, 2026), and a few of the site's own fixed labels are also
// somebody's recorded name. Each entry was read on November 14, 2026 against pace-notes-marathon-half-20261113-1113
// and is allowed only while the string is one of the labels the files are pinned to carry (a race label of the cohort
// manifest, the manifest's fixed sex and age-band labels, or a class code of the audited terrain registry, all
// checked below): free text can never be excused, and a new coincidence fails until it is read. "Madrid", "London"
// and "b" were added with the lookup as a source: it compares search words, so a repeated word counts once, and it
// holds the half results too.
const NAME_COINCIDENCES = new Map([
  ['paris', 'the race label Paris; one record of another race (VnExpress Marathon Hue 2023) is recorded under the one-word name "Paris", and one half record (Semi Marathon de Montargis 2019) as "PARIS PARIS"'],
  ['unknown', 'the age-band label Unknown; five records of four races are recorded as "Unknown" or "UNKNOWN", a placeholder on the runner lookup\'s reviewed list (lead decision D24.6), so only the names file holds it'],
  ['madrid', 'the race label Madrid; one record of Madrid 2019 is recorded under the name "MADRID MADRID"'],
  ['london', 'the race label London; one half record (Himmelgeister Brückenlauf 2018) is recorded under the one-word name "London"'],
  ['b', 'the terrain registry\'s class code b (tools/course-terrain.json, a course\'s `class`); seven search names of the lookup are "B" or "B B"'],
]);
const LOOKUP_ENV = 'PACE_NOTES_LOOKUP_DIR', NAMES_ENV = 'PACE_NOTES_NAMES_FILE';
const asciiName = text => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
assert.deepEqual(['  Mary-Jane O\'Neil ', 'A.B. 3rd'].map(asciiName), ['  Mary-Jane O\'Neil ', 'A.B. 3rd'].map(normaliseName), 'The fast path for unaccented names normalises as the full rule does');

/** The runner lookup as a source of names: the folder to read, or the sentence that says why there is none. */
function lookupFolder() {
  if (process.env[LOOKUP_ENV]) return { folder: path.resolve(process.env[LOOKUP_ENV]), where: LOOKUP_ENV };
  const folder = path.join(dataRoot, 'runners'), file = path.join(folder, 'manifest.json');
  if (!fs.existsSync(file)) return { reason: `no runner lookup under ${path.relative(root, folder) || folder}` };
  const version = read(file).schema_version ?? 1;
  // A schema-1 lookup is an earlier release's (it has no index the reader can ask); it is no source, not an error.
  if (version !== 2) return { reason: `the runner lookup under ${path.relative(root, folder) || folder} is schema ${version}, an earlier release's` };
  return { folder, where: path.relative(root, folder) || folder };
}

/** Source 1: every published string asked of the runner lookup. `seen(name)` records a match by its normalised form. */
function namesFromLookup({ folder, where }, seen) {
  const { openLookup } = require('./lib/lookup-files.cjs');
  // openLookup refuses a folder that is not a schema-2 lookup or not the adopted release's; a folder named in the
  // environment that cannot be read is an error, never a silent fall back to the other source.
  const lookup = openLookup(folder, { tag: pin.tag, leafCache: 256 });
  const counts = lookup.manifest.counts;
  assert.ok(integer(counts.names, 1) && integer(counts.search_names, 1), 'The runner lookup states how many names it holds');
  let asked = 0;
  for (const text of copyTexts.keys()) {
    asked++;
    const normalised = normaliseName(text);
    if (lookup.nameExists(text) || lookup.nameExists(normalised)) seen(normalised);
  }
  assert.ok(asked > 0 && asked === copyTexts.size, 'Every published string was asked of the runner lookup');
  // Which records the lookup was built from: this cohort, the adapted input the cohort came from, or another issue of
  // the adopted release's inputs (a development build). Stated, not required: the release is what the names are of.
  const built = lookup.manifest.cohort?.manifest_sha256 === cohortSha ? 'this cohort'
    : lookup.manifest.pipeline?.input_manifest_sha256 === cohort.input_manifest_sha256 ? 'the adapted input of this cohort' : 'another issue of the adopted release\'s inputs';
  return { source: 'runner lookup', where, lookup_manifest_sha256: lookup.manifestSha256, lookup_as_of: lookup.manifest.as_of, built_from: built,
    names: counts.names, search_names: counts.search_names, strings_asked: asked };
}

/** Source 2: every recorded name of the names file looked up among the published strings. */
function namesFromFile(file, seen) {
  const bytes = fs.readFileSync(file), sidecar = read(`${file}.json`);
  assert.deepEqual([sidecar.bytes, sidecar.sha256], [bytes.length, hash(bytes)], `${file}: the names file is not the one its sidecar describes`);
  assert.equal(sidecar.input_manifest_sha256, cohort.input_manifest_sha256, `${file}: the names are from another adapted input than the cohort's`);
  const text = zlib.gunzipSync(bytes);
  let names = 0, start = 0;
  while (start < text.length) {
    let end = start, ascii = true;
    while (end < text.length && text[end] !== 10) { if (text[end] > 127) ascii = false; end++; }
    if (end > start) {
      names++;
      // A name of unaccented letters (most of them) needs no Unicode pass: the two rules agree on it (asserted above).
      const name = ascii ? asciiName(text.latin1Slice(start, end)) : normaliseName(text.toString('utf8', start, end));
      if (copyStrings.has(name)) seen(name);
    }
    start = end + 1;
  }
  assert.ok(names > 0 && names === sidecar.names, `${file}: ${names} names read, its sidecar states ${sidecar.names}`);
  return { source: 'names file of the adapted input', where: NAMES_ENV, names };
}

function recordedNameGuard() {
  const siteLabels = new Set([...editions.map(edition => edition.city), ...manifest.genders, ...manifest.ages, ...terrainRegistry.courses.map(course => course.class)].map(normaliseName));
  for (const label of NAME_COINCIDENCES.keys()) assert.ok(siteLabels.has(label), `"${label}": a reviewed coincidence must be a race label, a fixed sex or age-band label or a terrain class code`);
  const hits = new Map(), excused = new Set();
  const seen = name => { if (NAME_COINCIDENCES.has(name)) excused.add(name); else hits.set(name, copyStrings.get(name)); };
  const sources = [], lookup = lookupFolder(), file = process.env[NAMES_ENV];
  if (!lookup.reason) sources.push(namesFromLookup(lookup, seen));
  if (file) sources.push(namesFromFile(file, seen));
  assert.ok(sources.length > 0, `The name guard has no source of recorded names: the marathon cohort holds none. The lookup: ${lookup.reason}. The names file: ${NAMES_ENV} is not set. `
    + `Set ${LOOKUP_ENV} to the \`runners\` folder of a lookup build of the adopted release, or ${NAMES_ENV} to the names file of the adapted input `
    + '(scripts/charts/extract-names.py writes it), and run again; this check is never skipped.');
  assert.deepEqual([...hits].map(([name, where]) => `${where}: "${name}"`), [], 'Insights text matches a recorded runner name');
  return { sources, reviewed_coincidences: [...excused].sort() };
}
const nameGuard = recordedNameGuard();
console.log(JSON.stringify({
  verified: 'insights', release_tag: pin.tag, input: input.startsWith(root + path.sep) ? path.relative(root, input) : input, files: listed.length, scanned_values: scannedValues,
  cohort_editions: editions.length, cohort_records: held, raw_records: cohort.raw_records, eligible_records: eligible, recorded_names: nameGuard, story_n: storyN, shape_n: shapeN,
  start_offset_editions: flagged.length, recounted, generic_only: genericOnly, unbound_modules: unboundModules, course_geometry: Boolean(geometry),
  seconds: Math.round((Date.now() - started) / 100) / 10,
}));
