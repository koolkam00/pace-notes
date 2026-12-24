#!/usr/bin/env node
// Independent reconciliation of the Top 100 charts (public/data/charts, /charts).
// It does not import the Python builders: the eligible finishes are rebuilt from the marathon cohort
// (analysis/marathon-cohort, read through scripts/lib/cohort.cjs by scripts/charts/cohort.cjs) and every chart's takeaway
// values and plotted numbers are recounted by its own function in scripts/charts/<module>.cjs. A registered chart without
// a recount fails. Before the recounts it checks provenance (the adopted release, the exact cohort manifest, the edition
// policy the cohort states, the catalog, the weather evidence, every script hash), the inventory, the group-size
// threshold, identifier fields, release labels in copy, the words every title and takeaway may not use, title and
// description lengths, and that no chart string equals a recorded runner name. A chart whose takeaway's guard does not
// hold is not an error: it must be in the fallback state in every slot (a neutral title, the fallback sentence, a
// drawing with no mark of the reading, no share card, no caption). The cohort holds no names: they are read
// through scripts/charts/names.cjs (the runner lookup of the adopted release through its own reader: the committed
// one, or until it is committed a build that PACE_NOTES_LOOKUP_DIR names; else the names file that
// PACE_NOTES_NAMES_FILE points at), and without a source the verifier fails; it never passes without asking.
//
//   node scripts/verify-charts.cjs [--input public/data/charts] [--data-root public/data] [--text-only] [--only slug,...]
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const assert = require('node:assert/strict'), Module = require('node:module');

const started = Date.now();
const root = path.resolve(__dirname, '..');
const argv = process.argv.slice(2), opt = {};
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--text-only') opt.textOnly = true;
  else if (['--input', '--data-root', '--only'].includes(a) && argv[i + 1]) opt[a.slice(2)] = argv[++i];
  else throw new Error('Usage: node scripts/verify-charts.cjs [--input dir] [--data-root dir] [--text-only] [--only slug,...]');
}
const dataRoot = path.resolve(opt['data-root'] || path.join(root, 'public/data'));
const input = path.resolve(opt.input || path.join(dataRoot, 'charts'));
const only = opt.only ? new Set(opt.only.split(',')) : null;
// With --only (development: one theme's charts built into a folder of their own), the inventory, text and recount checks
// cover the listed charts alone. A full run (CI, verify:data) covers the whole catalog.
const scope = (list) => (only ? list.filter((c) => only.has(c.slug)) : list);
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const hash = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const finite = (x) => typeof x === 'number' && Number.isFinite(x);
const { loadCohort, verifiedManifest, quantile, quantileSorted, median, normaliseName, MIN_CELL, LENGTHS, AGE_LABELS, GENDER_LABELS } = require('./charts/cohort.cjs');
let checks = 0;
const ok = (cond, message) => { assert.ok(cond, message); checks++; };

// ---------- 1. Catalog and provenance ----------
const catalog = read(path.join(root, 'lib/charts/catalog.json'));
const THEMES = ['finish-times', 'pacing', 'racing', 'courses', 'people', 'trends'];
assert.deepEqual(catalog.map((c) => c.number), catalog.map((_, i) => i + 1), 'The catalog numbers its charts 1…n in order');
ok(new Set(catalog.map((c) => c.slug)).size === catalog.length, 'Unique chart slugs');
for (const c of catalog) {
  ok(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(c.slug), `${c.slug}: a lowercase slug`);
  ok(THEMES.includes(c.theme), `${c.slug}: a known theme`);
  ok(/^charts_[a-z0-9_]+$/.test(c.module) && fs.existsSync(path.join(root, 'analysis', `${c.module}.py`)), `${c.slug}: its builder module exists`);
}
// The marathon cohort the charts must be built from (since November 14, 2026; before it, the runner lookup's manifest):
// the adopted release's, with its checkpoints, identity contract, script list, counts and edition policy checked.
const { pin, manifest: cohort, sha256: cohortSha } = verifiedManifest(root);
const manifest = read(path.join(input, 'manifest.json'));
assert.equal(manifest.schema_version, 1, 'Charts manifest schema');
assert.equal(manifest.release_tag, pin.tag, 'Charts use the adopted release');
// The field keeps its name from the lookup's time; it holds the SHA-256 of analysis/marathon-cohort/manifest.json.
assert.equal(manifest.runner_manifest_sha256, cohortSha, 'Exact marathon cohort binding');
assert.equal(manifest.runner_manifest_as_of, cohort.as_of); assert.equal(manifest.input_as_of, cohort.input_as_of);
// The edition policy and the scripts of the cohort, as the charts state them (the policy's digests and counts were
// checked against the published list, public/data/edition-policy.json, when the cohort manifest was read).
assert.deepEqual(manifest.source_quality, cohort.source_quality, 'The charts state the edition policy of the cohort they were built from');
assert.deepEqual(manifest.source_scripts, cohort.scripts, 'The charts state the scripts that wrote the cohort');
// With --only (development), other charts' catalog rows may have changed since this folder was built; the listed charts'
// rows are still checked file by file below. A full run requires the exact catalog.
const catalogSha = hash(fs.readFileSync(path.join(root, 'lib/charts/catalog.json')));
if (only && manifest.catalog_sha256 !== catalogSha) console.warn('Note: the catalog changed since this folder was built (development run).');
else assert.equal(manifest.catalog_sha256, catalogSha, 'The charts were built from the current catalog');
assert.equal(manifest.weather.release_tag, read(path.join(root, 'analysis/weather-release.json')).tag, 'Weather evidence pin');
assert.equal(manifest.weather.evidence_sha256, hash(fs.readFileSync(path.join(dataRoot, 'weather/evidence.json'))), 'Exact weather evidence binding');
// The course geometry chart 17 reads (public/data/insights/course-geometry.json; chart 85's too, until December 23, 2026), bound like the weather evidence.
const geometryFile = path.join(dataRoot, 'insights/course-geometry.json');
ok(manifest.geometry && fs.existsSync(geometryFile), 'The charts bind the course geometry, and the file is there');
assert.equal(manifest.geometry.release_tag, manifest.release_tag, 'Course geometry of the adopted release');
assert.equal(manifest.geometry.context_manifest_sha256, read(geometryFile).context_manifest_sha256, 'Course geometry: its runner-context binding');
assert.equal(manifest.geometry.geometry_sha256, hash(fs.readFileSync(geometryFile)), 'Exact course geometry binding');
// The courses' climbs chart 85 reads (public/data/insights/tools/course-goal.json, December 23, 2026), bound the same way.
const climbFile = path.join(dataRoot, 'insights/tools/course-goal.json');
ok(manifest.course_climb && fs.existsSync(climbFile), 'The charts bind the course climbs, and the file is there');
assert.equal(manifest.course_climb.release_tag, manifest.release_tag, 'Course climbs of the adopted release');
assert.equal(read(climbFile).release_tag, manifest.release_tag, 'The course climbs file is of the adopted release');
assert.equal(manifest.course_climb.runner_manifest_sha256, cohortSha, 'Course climbs: their cohort binding');
assert.equal(read(climbFile).runner_manifest_sha256, cohortSha, 'The course climbs file is of the same cohort');
assert.equal(manifest.course_climb.climb_sha256, hash(fs.readFileSync(climbFile)), 'Exact course climbs binding');
assert.equal(manifest.eligible_records, cohort.eligible_records, 'Eligible source records');
assert.deepEqual(manifest.genders, GENDER_LABELS); assert.deepEqual(manifest.ages, AGE_LABELS);
assert.deepEqual(manifest.duplicate_edition_screen, [], 'No duplicate-edition screen in this release');
const analysisDir = path.join(root, 'analysis');
// insights_kick.py since 2026-12-24: chart 71 takes the final-kick story's grid screen from it.
for (const name of ['build_charts.py', 'charts_common.py', 'build_insights.py', 'insights_data.py', 'insights_kick.py', 'insights_stats.py', 'build_fast_start.py']) ok(name in manifest.scripts, `Shared script bound: ${name}`);
const unbound = fs.readdirSync(analysisDir).filter((n) => /^charts_.*\.py$/.test(n) && !(n in manifest.scripts));
assert.deepEqual(unbound, [], 'Every charts_*.py module is bound to the manifest');
// With --only, other themes' modules may have moved on since this folder was built; only the listed charts' modules count.
const ownModules = only ? new Set(catalog.filter((c) => only.has(c.slug)).map((c) => `${c.module}.py`)) : null;
const bound = Object.entries({ ...cohort.scripts, ...manifest.scripts }).filter(([name]) => !ownModules || !/^charts_/.test(name) || name === 'charts_common.py' || ownModules.has(name));
for (const [name, digest] of bound) {
  assert.match(name, /^[a-z0-9_]+\.py$/);
  assert.equal(digest, hash(fs.readFileSync(path.join(analysisDir, name))), `Stale calculation script: ${name}`);
}

// ---------- 2. Inventory ----------
const present = fs.readdirSync(input).filter((f) => f !== 'manifest.json').sort();
if (!only) {
  assert.deepEqual(present, catalog.map((c) => `${c.slug}.json`).sort(), 'Exactly one file per catalog chart, and nothing else');
  assert.deepEqual(Object.keys(manifest.files), present, 'The manifest lists every chart file');
}
const files = new Map();
for (const c of scope(catalog)) {
  const bytes = fs.readFileSync(path.join(input, `${c.slug}.json`));
  assert.equal(bytes.length, manifest.files[`${c.slug}.json`].bytes, `${c.slug}: bytes`);
  assert.equal(hash(bytes), manifest.files[`${c.slug}.json`].sha256, `${c.slug}: checksum`);
  const doc = JSON.parse(bytes);
  for (const k of ['release_tag', 'runner_manifest_sha256', 'input_as_of', 'runner_manifest_as_of', 'eligible_records', 'analysis_n']) assert.equal(doc[k], manifest[k], `${c.slug}: ${k}`);
  assert.deepEqual([doc.family, doc.number, doc.slug, doc.theme], ['chart', c.number, c.slug, c.theme], `${c.slug}: its catalog row`);
  ok(Number.isSafeInteger(doc.cohort_n) && doc.cohort_n >= MIN_CELL, `${c.slug}: cohort_n`);
  ok(['pooled', 'editions-equal', 'pairs'].includes(doc.weighting), `${c.slug}: weighting`);
  ok(typeof doc.method === 'string' && doc.method.length > 20, `${c.slug}: a method line for /methodology`);
  // A line stays on its axes (December 21, 2026: chart 63's ran past its last year and top gridline, into its own names).
  if (doc.plot.form === 'lines') for (const s of doc.plot.series) for (const [x, y] of s.points) ok(x >= doc.plot.x.min && x <= doc.plot.x.max && y >= doc.plot.y.min && y <= doc.plot.y.max, `${c.slug}: ${s.label} at ${x} is outside the plot's axes`);
  files.set(c.slug, doc);
}

// ---------- 3. Structure and copy ----------
const identityKey = /^(ids?|rids?|record_?ids?|profile_?ids?|runners?|runner_?ids?|bibs?|bib_?(no|number)|names?|(full|first|last|given|family)_?names?|participants?|participant_?ids?|persons?|person_?ids?)$/i;
const groupKey = (key) => key === 'n' || /^(women|men|young|older)_n$/.test(key) || key === 'n_comparison' || key === 'matched_weight';
// The words every title and takeaway may not use, and the release labels copy may not cite: scripts/lib/words.cjs,
// shared with scripts/verify-half.cjs.
const { BANNED, RELEASE_LABEL } = require('./lib/words.cjs');
// Every chart string the name guard asks about: its normalised form, where it appears and the text as written.
const strings = new Map();
function scan(value, where, key) {
  if (Array.isArray(value)) return value.forEach((v, i) => scan(v, `${where}[${i}]`, key));
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      ok(!identityKey.test(k), `${where}.${k}: a record identifier or name field`);
      if (groupKey(k)) { const vs = Array.isArray(v) ? v : [v]; ok(vs.every((x) => finite(x) && x >= MIN_CELL), `${where}.${k}: a published group below ${MIN_CELL} finishes`); }
      scan(v, `${where}.${k}`, k);
    }
    return;
  }
  if (typeof value === 'number') ok(Number.isFinite(value), `${where}: finite number`);
  if (typeof value === 'string') {
    if (key !== 'release_tag') ok(!RELEASE_LABEL.test(value), `${where}: copy cites an internal export label`);
    if (key !== 'method' && key !== 'refused' && !['release_tag', 'runner_manifest_sha256', 'input_as_of', 'runner_manifest_as_of', 'theme', 'slug', 'family', 'weighting', 'form', 'fmt', 'tone', 'mark', 'anchor', 'axis'].includes(key)) {
      for (const [re, what] of BANNED) ok(!re.test(value), `${where}: ${what}: ${value}`);
    }
    const norm = normaliseName(value);
    if (norm && norm.includes(' ')) strings.set(norm, { where, text: value });
  }
}
for (const [slug, doc] of files) scan(doc, slug, null);

// Linked charts (the same runner in two or more races) store their values on high-confidence links alone beside their
// values (lead rulings R6 and D38): exactly the charts of the list, each with every value of the chart, or with the
// builder's refusal when a group falls under a floor on high links alone (the floor is not lowered for it).
const { LINKED_CHARTS } = require('./charts/helpers.cjs');
for (const slug of LINKED_CHARTS) ok(catalog.some((c) => c.slug === slug), `${slug}: a linked chart the catalog does not hold`);
const highRefused = [];
for (const [slug, doc] of files) {
  const linked = LINKED_CHARTS.includes(slug);
  ok(('high_links' in doc) === linked, linked ? `${slug}: follows linked records, so it must store its values on high links alone (high_links)` : `${slug}: carries high_links but is not a linked chart`);
  if (!linked) continue;
  const high = doc.high_links;
  if (high.values === null) {
    ok(typeof high.refused === 'string' && high.refused.length > 0 && Object.keys(high).length === 2, `${slug}.high_links: no values, so the builder's refusal and nothing else`);
    highRefused.push({ chart: catalog.find((c) => c.slug === slug).number, slug, refused: high.refused });
  } else {
    assert.deepEqual(Object.keys(high), ['values', 'cohort_n'], `${slug}.high_links: values and cohort_n`);
    assert.deepEqual(Object.keys(high.values).sort(), Object.keys(doc.values).sort(), `${slug}.high_links: every value of the chart, and no other`);
    ok(Number.isSafeInteger(high.cohort_n) && high.cohort_n >= MIN_CELL, `${slug}.high_links: cohort_n`);
  }
}

// The words on the pages: titles and takeaways from lib/charts/text, rendered with each chart's values.
const ts = require('typescript');
for (const ext of ['.ts', '.tsx']) require.extensions[ext] = (m, f) => m._compile(ts.transpileModule(fs.readFileSync(f, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX, resolveJsonModule: true },
}).outputText, f);
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) { return resolveFilename.call(this, request.startsWith('@/') ? path.join(root, request.slice(2)) : request, ...rest); };
const { CHART_TEXT, chartWords } = require(path.join(root, 'lib/charts/registry.ts'));
const { readingMarks } = require(path.join(root, 'lib/charts/neutral.ts'));
const { chartPageState, chartCardPath, PAGE_CANVAS } = require(path.join(root, 'lib/charts/page.ts'));
const { THEME_NAMES } = require(path.join(root, 'lib/charts/types.ts'));
const { typo } = require(path.join(root, 'lib/charts/typo.ts'));
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const ChartFrame = require(path.join(root, 'components/charts/ChartFrame.tsx'));
const { walkOf, walkText, mainSeries, accentOf, bigInBars } = require(path.join(root, 'lib/charts/walk.ts'));
const { tableOf, stopNames, lineXs: xsOf } = require(path.join(root, 'lib/charts/table.ts'));
const { PAGE_WORDS, markName, otherWords } = require(path.join(root, 'lib/charts/page-words.ts'));
const { markShareCards, markTall } = require(path.join(root, 'lib/share-card.ts'));
const { MARK_CHART, MARKS, markStates } = require(path.join(root, 'lib/charts/marks.ts'));
const { cellOpacity, cellInk } = require(path.join(root, 'components/charts/grid.tsx'));
const { chartRings } = require(path.join(root, 'components/charts/ChartSvg.tsx'));
// The frame as the page draws it (components/charts/ChartPage.tsx hands ChartFrame the same state; before December 18,
// 2026 the page drew a night card, which is now only the image), as text and markup.
// Since December 19, 2026 the frame's H1 is the takeaway sentence (the title names the chart in the tab, the hub and the
// pager), and the drawing is `state.drawing`: the plot with the page's own direct labels where the chart's words give them.
const { HEAD_MAX, PAGE_HEADS } = require(path.join(root, 'lib/charts/text/page-heads.ts'));
for (const slug of Object.keys(PAGE_HEADS)) assert.ok(catalog.some((c) => c.slug === slug), `Page headlines: no chart ${slug}`);
const drawn = (c, state) => renderToStaticMarkup(React.createElement(ChartFrame.default, { number: c.number, total: catalog.length, theme: THEME_NAMES[c.theme],
  takeaway: state.words.lead.replace(/\*/g, ''), dek: state.words.dek, body: React.createElement(ChartFrame.ChartBody, { spec: state.plot, drawing: state.drawing, label: state.words.plain, units: 'mi', plain: !state.words.guard, words: state.words.page, reading: accentOf(state.words.lead) }) }));
const textOf = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ');
const titles = new Set(), descriptions = new Set();
// Every chart carries its page words (lib/charts/page-words.ts, December 22, 2026): one axis title, over its plot, that
// names no reading; and none for a chart the catalog does not hold.
assert.deepEqual(Object.keys(PAGE_WORDS).sort(), catalog.map((c) => c.slug).sort(), 'Page words for every chart of the catalog and no other');
for (const [slug, w] of Object.entries(PAGE_WORDS)) for (const t of [w.axis, w.group, w.value, ...Object.values(w.read ?? {}).filter((v) => typeof v === 'string'), ...Object.values(w.names ?? {}), ...Object.values(w.says ?? {})].filter(Boolean)) {
  for (const [re, what] of BANNED) ok(!re.test(t), `${slug} page words: ${what}: ${t}`);
  ok(!RELEASE_LABEL.test(t) && !/\b(dark|light|orange|black|grey|gray)\b/i.test(t), `${slug} page words: a colour or an export label (${t})`);
}
// A heatmap's values read on their cells: at least 4.5:1 on the page in both themes (December 22, 2026: at night-only
// colours the dark cells of charts 32, 52 and 60 read 1.1:1 on paper). The colours are the tokens' own.
const luminance = (rgb) => { const f = rgb.map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const tokensCss = fs.readFileSync(path.join(root, 'app/styles/tokens.css'), 'utf8');
const hexIn = (css, name) => { const m = new RegExp(`--${name}:\\s*#([0-9A-Fa-f]{6})`).exec(css); assert.ok(m, `tokens.css holds --${name}`); return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)); };
const darkCss = tokensCss.slice(tokensCss.indexOf('\n[data-theme="dark"] {'));
// The page by day, the page at night, and the night card (the share image).
const grounds = [['light', tokensCss, 'paper', 'ink'], ['dark', darkCss, 'paper', 'ink'], ['card', tokensCss, 'night', 'night-ink']]
  .map(([name, css, ground, ink]) => ({ name, ground: hexIn(css, ground), ink: hexIn(css, ink) })).map((g) => ({ ...g, mid: g.name === 'light' ? g.ink : g.ground }));
let cellsMeasured = 0;
function heatmapReads(slug, spec) {
  const [d0, d1] = spec.domain;
  for (const v of spec.cells.flat()) {
    if (v === null) continue;
    const l = Math.max(0, Math.min(1, (v - d0) / (d1 - d0 || 1))), o = cellOpacity(l), cls = cellInk(l).trim();
    for (const g of grounds) {
      const cell = g.ground.map((c, i) => c + (g.ink[i] - c) * o), text = cls === '' ? g.ink : cls === 'is-mid' ? g.mid : g.ground;
      ok(contrast(cell, text) >= 4.5, `${slug}: a heatmap value reads ${contrast(cell, text).toFixed(2)}:1 on its cell in the ${g.name} theme (${v})`);
    }
    cellsMeasured++;
  }
}
// The numbers of a sentence, each as its value, so "15.0%" and "15%" are one and a range's two ends are two.
const numbersIn = (text) => (text.replace(/\u2060/g, '').match(/\d[\d,.:½]*/g) || []).map((x) => x.replace(/,(?=\d{3})/g, '').replace(/[.,:]+$/, '')).map((x) => (/^[\d.]+$/.test(x) ? String(Number(x)) : x));
// The deks that may name a value their drawing prints, each with its reason.
// 2026-12-23: what every chart's table owes a reader who opens it (lib/charts/table.ts): a head on each column that says
// what it holds, a dot's own name in place of its position, a number in every column, no share printed 0% that is more than
// nothing, bin edges that are the bins' own, and the parts of a whole with their rest.
function checkTable(slug, table, plot, units) {
  const where = `${slug} table (${units})`, heads = table.columns.map((c) => c.label);
  heads.forEach((h, j) => {
    ok(typeof h === 'string' && h.trim().length > 0, `${where}: column ${j + 1} has no head`);
    ok(!/^(point|x|y)$/i.test(h), `${where}: a column is headed "${h}", which names nothing`);
    ok(table.rows.some((r) => r[j] !== '—'), `${where}: the column "${h}" holds no number`);
  });
  ok(new Set(heads).size === heads.length, `${where}: two columns of one name (${heads.join(', ')})`);
  ok(table.rows.every((r) => r.length === heads.length && r.every((x) => typeof x === 'string' && x.length > 0) && r.some((x, j) => j > 0 && x !== '—')), `${where}: a row with an empty cell or no number`);
  if (plot.form === 'scatter' || plot.form === 'strip') {
    const dots = plot.form === 'scatter' ? plot.points : plot.groups.flatMap((g) => g.dots);
    ok(plot.called === heads[0] && dots.every((d, i) => typeof d.called === 'string' && d.called.length > 0 && table.rows[i][0] === d.called), `${where}: a row that does not carry its dot's name`);
  }
  if (plot.form === 'waffle' && plot.rest) {
    const tenths = table.rows.map((r) => Math.round(Number(r[1].replace('%', '')) * 10));
    ok(table.rows.length === plot.parts.length + 1 && table.rows[plot.parts.length][0] === plot.rest && tenths.reduce((a, b) => a + b, 0) === 1000, `${where}: the parts and the rest are not 100%`);
  }
  const drawnShares = plot.form === 'columns' ? plot.cols.map((x) => x.value) : plot.form === 'bars' ? plot.rows.map((x) => x.value) : plot.form === 'histogram' ? plot.bins.map((x) => x.v) : null;
  if (drawnShares) drawnShares.forEach((v, i) => { const said = table.rows[i][heads.length - 1]; if (v > 0) ok(!/^0(\.0+)?%$/.test(said), `${where}: ${v} prints as ${said}`); });
  if (plot.form === 'histogram' && ['dmins', 'dpct'].includes(plot.x.fmt)) {
    // Read back, an edge is the bin's own: minutes and seconds, or percent.
    const back = (t) => { const s = t.replace(/\u2212/g, '-').replace(/ min$/, ''), sign = s.startsWith('-') ? -1 : 1, x = s.replace(/^[+-]/, ''); return sign * (plot.x.fmt === 'dpct' ? Number(x.replace('%', '')) / 100 : x.includes(':') ? x.split(':').reduce((t, p) => t * 60 + Number(p), 0) : Number(x) * 60); };
    plot.bins.forEach((b, i) => ok(Math.abs(back(table.rows[i][0]) - b.x0) < 1e-6 && Math.abs(back(table.rows[i][1]) - b.x1) < 1e-6, `${where}: "${table.rows[i][0]} to ${table.rows[i][1]}" is not the bin ${b.x0} to ${b.x1}`));
  }
}
// 2026-12-24: a ratio printed beside the two values it compares is the ratio of those values as they are printed (chart 2
// said "2.2×" over 21% and 45%, chart 78 "2.0×" over 19% and 37%). On a dumbbell that is a ratio note on a row; on a big
// figure, a ratio over its two bars. A distance's sign is not part of its size (chart 24's minutes either side of the median).
function checkRatios(slug, spec) {
  const { fmt } = require(path.join(root, 'lib/charts/fmt.ts'));
  const isRatio = (f) => f === 'ratio' || f === 'ratio2';
  const size = (text) => Number(text.replace(/\u2212/g, '-').replace(/[^\d.]/g, ''));
  const agree = (value, format, a, b, of) => {
    const said = fmt(value, format, 'mi'), [x, y] = [a, b].map((v) => fmt(v, of, 'mi'));
    ok([x, y].every((t) => /^[+\u2212-]?[\d.,]+(%|\u00a0?×| ?\u00a0?min)?$/.test(t)), `${slug}: this check reads ${x} and ${y}`);
    ok([size(x) / size(y), size(y) / size(x)].some((r) => fmt(r, format, 'mi') === said), `${slug}: it prints ${said} beside ${x} and ${y}, which make ${(size(y) / size(x)).toFixed(3)}`);
    ratiosRead++;
  };
  if (spec.form === 'dumbbell') for (const note of spec.notes ?? []) if (isRatio(note.fmt) && note.row !== undefined) agree(note.value, note.fmt, spec.rows[note.row].a, spec.rows[note.row].b, spec.fmt);
  if (spec.form === 'big' && isRatio(spec.fmt) && spec.compare?.length === 2) agree(spec.value, spec.fmt, spec.compare[0].value, spec.compare[1].value, spec.compareFmt);
}
let ratiosRead = 0;
const DEK_REPEATS = { 'gap-widest-at-the-front': 'the other end of the gap the headline names, which says little alone',
  'new-york-sped-up-at-25k': 'the 2% is the margin that counts as sped up, a definition; a race whose own share is 2% only happens to match it' };
// The charts whose takeaway's guard does not hold on these values. They are in the fallback state (AGENTS rule 13): a
// guard is never loosened to keep a headline, and no slot may still state the reading it rejected. Each slot the words
// and the drawing feed is checked here; the card and the caption are checked against the files below.
const fallen = [];
for (const c of scope(catalog)) {
  const text = CHART_TEXT[c.slug];
  ok(text, `${c.slug}: its words are registered in lib/charts/text`);
  const doc = files.get(c.slug);
  const words = chartWords(c, doc);
  // What the page shows (lib/charts/page.ts): the same words, the spec it draws and the card it links.
  const state = chartPageState(c, doc);
  assert.deepEqual(state.words, words, `${c.slug}: the page's words are the chart's words`);
  const html = drawn(c, state);
  checkRatios(c.slug, state.plot);
  // 2026-12-19: the expectation moved with the page. The H1 was the title with the takeaway as a dek under it; the frame
  // now sets the takeaway sentence itself as its one headline (the site-ten spec, sections 0.5 and 4), so the reading's
  // number is printed once over the readout. Exactly one H1, and it is the takeaway (the fallback sentence when the guard fails).
  ok((html.match(/<h1[\s>]/g) || []).length === 1 && textOf(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html)[1]).trim() === words.lead.replace(/\*/g, ''), `${c.slug}: the page's one H1 is the page headline`);
  // 2026-12-23 (round 4): the H1 is the page's own short headline (lib/charts/text/page-heads.ts), since the whole takeaway
  // ran to four to seven lines: one claim, one accent, at most HEAD_MAX characters, and a dek with the rest. Nothing in
  // either is new: every number stands in the takeaway, which the recounts below hold to the data, and a chart of linked
  // records says so in one of the two. In the fallback state the H1 is the fallback sentence and there is no dek.
  if (words.guard) {
    const said = `${words.lead} ${words.dek ?? ''}`.replace(/\*/g, '');
    ok(words.lead.replace(/\*/g, '').length <= HEAD_MAX, `${c.slug}: the page headline is ${words.lead.replace(/\*/g, '').length} characters (at most ${HEAD_MAX}, three lines)`);
    ok((words.lead.match(/\*/g) || []).length === 2 && !(words.dek ?? '').includes('*'), `${c.slug}: the page headline has the one *…* accent`);
    const missing = numbersIn(said).filter((x) => !numbersIn(words.plain).includes(x));
    ok(missing.length === 0, `${c.slug}: a number of the page headline or its dek is not in the takeaway (${missing.join(', ')})`);
    ok(!/linked by name/i.test(words.plain) || /linked by name/i.test(said), `${c.slug}: the page headline and its dek leave out "linked by name"`);
    ok(!/\b(because|caused?|due to|thanks to|leads? to|led to)\b/i.test(said), `${c.slug}: the page headline claims a cause (${said})`);
    for (const [re, what] of BANNED) ok(!re.test(said), `${c.slug} page headline: ${what}: ${said}`);
    ok(!RELEASE_LABEL.test(said), `${c.slug} page headline: an internal export label`);
  } else ok(words.lead === words.fallback && words.dek === undefined && !/cframe-dek/.test(html), `${c.slug}: in the fallback state the page headline is the fallback sentence, with no dek`);
  // 2026-12-22: one axis title over the plot, in the chart's page words.
  ok((html.match(/class="frame-axis-title"/g) || []).length === 1 && textOf(/class="frame-axis-title"[^>]*>([\s\S]*?)<\/p>/.exec(html)[1]).replace(/\u2060/g, '').trim() === words.page.axis, `${c.slug}: the plot stands under its one axis title`);
  if (state.plot.form === 'heatmap') heatmapReads(c.slug, state.plot);
  ok(!/class="cframe-take"/.test(html), `${c.slug}: the frame repeats the takeaway as a dek under its headline`);
  // The page's direct labels are words: the sentence and the readout carry the figure, so a label never repeats a number.
  if (state.drawing !== state.plot) {
    ok(words.guard, `${c.slug}: page labels on a chart in the fallback state`);
    const { notes: pageNotes, ...restDrawing } = state.drawing, { notes: _own, ...restPlot } = state.plot;
    assert.deepEqual(restDrawing, restPlot, `${c.slug}: the page's drawing differs from the plot in more than its labels`);
    for (const nt of pageNotes) ok(!/\d|\{v\}/.test(nt.text) && nt.value === undefined, `${c.slug}: a page label carries a number (${nt.text})`);
  }
  if (words.guard) {
    ok((words.headline.match(/\*/g) || []).length === 2, `${c.slug}: the takeaway has exactly one *…* accent`);
    ok(state.plot === doc.plot && state.card === chartCardPath(c.number), `${c.slug}: the page draws the chart's own spec and links its card`);
  } else {
    fallen.push(c);
    // The title: most titles state the reading, so the chart needs a title that names what it shows and no more.
    ok(typeof text.neutral === 'string' && text.neutral.trim().length > 0, `${c.slug}: the takeaway's guard does not hold on these values, so the chart is in the fallback state, and it has no neutral title: add \`neutral\` to its words in lib/charts/text (its fallback sentence: ${words.fallback})`);
    ok(text.neutral !== text.title, `${c.slug}: the neutral title is the title that states the reading`);
    ok(words.title === typo(text.neutral), `${c.slug}: in the fallback state the title is the neutral title`);
    // The takeaway, the chart's accessible name and the search description: the fallback sentence, with no accent.
    ok(words.headline === words.fallback && words.plain === words.fallback && words.description === words.fallback, `${c.slug}: in the fallback state the takeaway and the description are the fallback sentence`);
    ok(!words.fallback.includes('*'), `${c.slug}: a fallback sentence has no accent`);
    // The drawing and its table twin: no signal mark, no accent series, no note, no ring, no signal figure, in the
    // spec the page draws and in the markup that comes out of it; and no card to save.
    const left = readingMarks(state.plot);
    ok(left.length === 0, `${c.slug}: the fallback drawing still marks a reading (${left.join(', ')})`);
    const mark = /tf-signal|ts-signal|is-signal|is-lit|cx-notes|cx-cell-ring|class="cx-big"/.exec(html);
    ok(!mark, `${c.slug}: the fallback drawing's markup still carries a reading's mark (${mark && mark[0]})`);
    ok(state.card === null, `${c.slug}: in the fallback state the page links no share card`);
    // 2026-12-24: the method note on /methodology follows the state. It is written once, by the builder, so it may speak of
    // bars, dots or lines only where the fallback draws them (chart 23's note named bars its page did not draw).
    const drawsForm = { bars: /\bbars?\b/i, dots: /\bdots?\b/i, lines: /\blines?\b/i }, has = { bars: ['bars', 'columns', 'histogram', 'stacked'].includes(state.plot.form) || (state.plot.form === 'big' && !!state.plot.compare?.length), dots: ['scatter', 'strip', 'dumbbell', 'range'].includes(state.plot.form), lines: ['lines', 'multiples', 'slope', 'ridgeline'].includes(state.plot.form) };
    for (const [mark, re] of Object.entries(drawsForm)) ok(has[mark] || !re.test(doc.method), `${c.slug}: its method note speaks of ${mark} its fallback does not draw`);
    // A fallback figure stands beside at least one other: one count alone is no picture, and its table is one row.
    ok(tableOf(state.plot, 'mi', words.page).rows.length >= 2, `${c.slug}: the fallback draws one figure alone`);
  }
  // The readout (lib/charts/walk.ts; the site-ten spec, section 4), recounted from the chart's file in both unit
  // systems: every mark is a row of the table twin and its figure is that row's own text; a count histogram's
  // comparison line is the next bar's count; a line that names another mark quotes that mark's figure; in
  // the fallback state no mark carries a comparison line, and the markup holds none. A form with a readout has a ring
  // for every mark, inside the drawing.
  for (const units of ['mi', 'km']) {
    // 2026-12-19: the page lays the drawing out on its own canvases (lib/charts/page.ts PAGE_CANVAS) instead of scaling
    // the card's, so the rings are checked on each of them, in the page's drawing mode.
    // 2026-12-22: the readout speaks in the chart's phrases, and a chart whose few marks are all printed on the drawing
    // (six bars or columns or fewer, a big figure's bars) has none, though its drawing still knows where each mark is.
    const reading = accentOf(words.lead);
    const walk = walkOf(state.plot, units, words.page, { plain: !words.guard, reading }), table = tableOf(state.plot, units, words.page);
    const ringSets = PAGE_CANVAS.map((cv) => chartRings(state.drawing, units, true, cv.w, true));
    const plot = state.plot, form = plot.form;
    const listed = form === 'bars' ? plot.rows.length : form === 'columns' ? plot.cols.length : 0;
    // 2026-12-23 (round 4): twelve for bars in rows, which print a name and a value on every line; six for columns.
    const expected = ['histogram', 'dumbbell', 'range', 'lines'].includes(form) || listed > (form === 'bars' ? 12 : 6);
    checkTable(c.slug, table, plot, units);
    ok((walk !== null) === expected, `${c.slug}: a readout exactly where the drawing does not print every mark`);
    if (!walk) { ok(!/cframe-readout/.test(html), `${c.slug}: a readout in the markup of a chart with none`); continue; }
    // 2026-12-23: of several signal rows the readout opens on the one whose two values lie furthest apart (chart 86).
    if (form === 'dumbbell') {
      const signal = plot.rows.filter((r) => r.tone === 'signal'), apart = (r) => Math.abs(r.b - r.a);
      ok(signal.length === 0 ? walk.start === 0 : plot.rows[walk.start].tone === 'signal' && signal.every((r) => apart(r) <= apart(plot.rows[walk.start])), `${c.slug}: the readout opens on the signal row with the widest gap`);
    }
    ok(walk.marks.length >= 2 && walk.start >= 0 && walk.start < walk.marks.length, `${c.slug}: a first mark among the readout's marks`);
    for (const rings of ringSets) {
      ok(rings && rings.length === walk.marks.length, `${c.slug}: a ring for each of the readout's marks`);
      ok(rings.every((r) => r.x >= 0 && r.x <= 1 && r.y >= 0 && r.y <= 1), `${c.slug}: a ring outside the drawing`);
    }
    const lineXs = form === 'lines' ? xsOf(plot) : [];
    const stops = form === 'lines' ? stopNames(plot, lineXs, units, words.page) : [];
    const accent = reading.replace(/[()]/g, '').split(/\s+/);
    walk.marks.forEach((m, i) => {
      const where = `${c.slug} readout mark ${i + 1} (${units})`;
      // A line chart's marks are its main series' points: the table lists every series' x in order, one row each.
      const k = form === 'lines' ? lineXs.indexOf(mainSeries(plot).points[i][0]) : i;
      const row = table.rows[k];
      ok(row && row.includes(m.figure), `${where}: its figure ${m.figure} is not in its row of the table`);
      // 2026-12-22: the label is the row's name inside the chart's phrase ("Recorded age 26").
      const wide = form === 'histogram' && plot.bins[0].x1 - plot.bins[0].x0;
      const own = form === 'lines' ? stops[k] : form !== 'histogram' ? row[0] : (wide === 60 && ['hm', 'hms'].includes(plot.x.fmt)) || (plot.x.fmt === 'int' && wide === 1) ? row[0] : `${row[0]} to ${row[1]}`;
      ok(m.label === markName(words.page, own), `${where}: its label "${m.label}" is not its row's name (${own})`);
      ok(m.unit === words.page.read.unit && m.unit.length > 0, `${where}: its figure has the chart's unit`);
      if (!words.guard) ok(m.cmp === undefined, `${where}: a comparison line in the fallback state`);
      // The signal ink only where the comparison's number is the headline's own accent.
      if (m.cmp?.lit) ok(words.guard && accent.includes(m.cmp.lead), `${where}: ${m.cmp.lead} is lit but is not the headline's reading (${reading})`);
      if (m.cmp && form === 'histogram') {
        const a = plot.bins[i].v, b = plot.bins[i + 1].v;
        // 2026-12-22 (round 3): the line is the next bar's count ("10,679 in the next minute"); it repeated the headline's ratio.
        ok(plot.y.fmt === 'count' && m.cmp.lead === b.toLocaleString('en-US') && !m.cmp.lit && m.cmp.rest === ` ${words.page.read.other}` && m.figure === a.toLocaleString('en-US'), `${where}: ${m.cmp.lead}${m.cmp.rest} is not the ${b} of the next bar`);
      } else if (m.cmp && form === 'lines') {
        // The other series the line names, by the column of the table that holds its number at this stop.
        // 2026-12-23: found by the column's own head. The table leaves out a series that only marks the drawing and lists age
        // and time bands in their order, so a column's place is no longer its series' place.
        const named = plot.series.find((se) => m.cmp.rest === ` ${otherWords(words.page, se.label)}` && se !== mainSeries(plot));
        const column = named ? table.columns.findIndex((col) => typo(col.label) === typo(named.label)) : -1;
        ok(column > 0 && row[column] === m.cmp.lead, `${where}: the comparison's ${m.cmp.lead}${m.cmp.rest} is not that series' number in its row`);
      } else if (m.cmp && form === 'dumbbell') {
        ok(m.cmp.lead === row[1] && m.figure === row[2] && m.cmp.rest === ` ${words.page.read.other}`, `${where}: the comparison's ${m.cmp.lead} is not the row's other value`);
      } else if (m.cmp && form === 'range') {
        const q = plot.rows[i], half = q.q1 !== undefined && q.q3 !== undefined, { fmt } = require(path.join(root, 'lib/charts/fmt.ts'));
        const [lo, hi] = (half ? [q.q1, q.q3] : [q.lo, q.hi]).map((v) => fmt(v, plot.fmt, units));
        ok(m.cmp.before === words.page.read.before && m.cmp.lead === `${lo} to ${hi}` && m.cmp.rest === (words.page.read.other ? ` ${words.page.read.other}` : ''), `${where}: the comparison is not the row's ${half ? 'middle half' : 'two ends'}`);
        // 2026-12-23: both ends stand in the bold part ("3:46 to 5:17"); the second had read as the start of the words after it.
        // The phrase says which run it is: "middle half" only where the row holds its quartiles.
        ok((m.cmp.before === 'middle half') === half, `${where}: "${m.cmp.before}" over ${half ? 'quartiles' : 'the two ends'}`);
      } else if (m.cmp) {
        // 2026-12-19: the signal mark's own line names the chart's one ink mark (the comparator the sentence names),
        // where there is exactly one; every other mark names the one signal mark. The tones are read from the spec.
        const rows = form === 'bars' ? plot.rows : plot.cols;
        const only1 = (tone) => { const hit = rows.map((t, j) => (t.tone === tone ? j : -1)).filter((j) => j >= 0); return hit.length === 1 ? hit[0] : -1; };
        const lit = only1('signal'), ink = only1('ink'), named = i === lit ? ink : lit;
        ok(lit >= 0 && named >= 0 && m.cmp.lead === walk.marks[named].figure && m.cmp.rest === ` ${otherWords(words.page, table.rows[named][0])}`, `${where}: the comparison names a mark that is not the chart's one signal mark (or, on it, its one ink mark)`);
      }
      for (const [re, what] of BANNED) ok(!re.test(walkText(m)), `${where}: ${what}`);
    });
  }
  // 2026-12-23 (round 5): a figure is said once. The dek holds a second figure only where the drawing prints it nowhere:
  // not the readout's opening figure or comparison, and, where every mark is printed with its value (no readout), none of
  // those values, exact or rounded. Conditions (a count of races, a year, an age, a name's own number) are not values.
  if (words.guard && words.dek && !DEK_REPEATS[c.slug]) {
    const walk = walkOf(state.plot, 'mi', words.page, { reading: accentOf(words.lead) });
    const open = walk && walk.marks[walk.start];
    const shown = open ? [open.figure, open.cmp?.lead] : tableOf(state.plot, 'mi', words.page).rows.flatMap((r) => r.slice(1));
    const figure = (x) => /^[\d.,]+(%|×| min| points| pts)$/.test(x) || /^\d{1,3}(,\d{3})+$/.test(x);
    const forms = shown.filter((x) => typeof x === 'string').map((x) => x.replace(/\u2060/g, '').replace(/\u00a0/g, ' ').trim()).filter(figure)
      .flatMap((x) => [x, x.replace(/^[\d.]+/, (d) => String(Math.round(Number(d))))]);
    const dek = words.dek.replace(/\u2060/g, '').replace(/\u00a0/g, ' ');
    const twice = [...new Set(forms)].filter((x) => new RegExp(`(^|[^\\d.,])${x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\d])`).test(dek));
    ok(twice.length === 0, `${c.slug}: the dek repeats a figure the page prints beside it (${twice.join(', ')}): ${dek}`);
  }
  // 2026-12-23 (round 5): "rose to X" is told to the last point the line draws. The page of chart 63 said a share rose to
  // the figure of an edition two before the last one on its own plot.
  if (words.guard && state.plot.form === 'lines' && /\brose to\b/.test(words.lead)) {
    const { fmt } = require(path.join(root, 'lib/charts/fmt.ts')), said = accentOf(words.lead), main = mainSeries(state.plot), end = main.points[main.points.length - 1][1];
    ok([fmt(end, state.plot.y.fmt, 'mi'), `${Math.round(end * 100)}%`].includes(said), `${c.slug}: the headline says it rose to ${said}, but its line ends at ${fmt(end, state.plot.y.fmt, 'mi')}`);
  }
  if (!words.guard) ok(!/cframe-cmp"><b/.test(html), `${c.slug}: the fallback readout still carries a comparison line`);
  ok(textOf(html.replace(/<!-- -->/g, '').replace(/<\/?span[^>]*>/g, '')).includes(`Marathon chart ${c.number} of ${catalog.length} · ${THEME_NAMES[c.theme]}`), `${c.slug}: the kicker names the distance and its place among the ${catalog.length} charts`); // 2026-12-22 (round 3): "Marathon", so every chart names its distance on its first screen
  if (text.neutral !== undefined) {
    ok(typo(text.neutral).length <= 47, `${c.slug}: the neutral title is ${typo(text.neutral).length} characters (at most 47)`);
    for (const [re, what] of BANNED) ok(!re.test(text.neutral), `${c.slug} neutral title: ${what}: ${text.neutral}`);
    ok(!RELEASE_LABEL.test(text.neutral), `${c.slug} neutral title: an internal export label`);
  }
  ok(words.title.length <= 47, `${c.slug}: the title is ${words.title.length} characters (at most 47, so the page title fits 60)`);
  ok(words.description.length <= 155, `${c.slug}: the description is ${words.description.length} characters (at most 155)`);
  ok(words.plain.length <= 150, `${c.slug}: the takeaway is ${words.plain.length} characters (at most 150, two lines on the card)`);
  ok(!titles.has(words.title) && !descriptions.has(words.description), `${c.slug}: a unique title and description`);
  titles.add(words.title); descriptions.add(words.description);
  for (const [field, value] of [['title', words.title], ['takeaway', words.plain], ['fallback', words.fallback], ['description', words.description]]) {
    for (const [re, what] of BANNED) ok(!re.test(value), `${c.slug} ${field}: ${what}: ${value}`);
    ok(!RELEASE_LABEL.test(value), `${c.slug} ${field}: an internal export label`);
    ok(!/\bsustained slowdown is\b|25% slower|5–20 km pace|doi:/i.test(value), `${c.slug} ${field}: the slowdown definition belongs on /methodology`);
    const norm = normaliseName(value);
    if (norm) strings.set(norm, { where: `${c.slug} ${field}`, text: value });
  }
}
// Chart 71 and the final-kick story print one share of all finishes that sped up after 40K, over the same finishes
// (2026-12-24: 76% of 186 editions stood beside 75% of 184). The recount below holds chart 71 to the cohort.
if (files.has('kick-but-not-early-pace')) {
  const chart = files.get('kick-but-not-early-pace'), story = JSON.parse(fs.readFileSync(path.join(dataRoot, 'insights/kick.json'), 'utf8'));
  assert.deepEqual([chart.values.kick, chart.values.slow_kick, chart.values.slow_early, chart.cohort_n, chart.editions_n],
    [story.kick.share, story.kick.slowdown_share, story.kick.slowdown_final_below_baseline, story.cohort_n, story.editions], 'Chart 71 reads the final-kick story\'s finishes');
  checks++;
}
// Chart 1's marks (lib/charts/marks.ts, December 22, 2026): each window is the insights file's minute counts, 3:00's are
// the chart file's own bins, and every ratio, guard and sentence is recounted here. The cohort recount is below.
// Chart 23's fallback (December 24, 2026) draws records by the finishes they hold: its three bars are the file's counts,
// which are recounted from the cohort below, and they make up every record.
if (files.has('most-records-appear-once') && fallen.some((c) => c.slug === 'most-records-appear-once')) {
  const doc = files.get('most-records-appear-once'), v = doc.values, { plot } = chartPageState(catalog.find((c) => c.slug === doc.slug), doc);
  assert.deepEqual(plot.rows, [['One finish', v.records1], ['Two finishes', v.records2], ['Three or more', v.records3]].map(([label, value]) => ({ label, value })), 'Chart 23: its fallback bars are its counts');
  ok(v.records1 + v.records2 + v.records3 === v.records && plot.rows.every((r) => r.value >= MIN_CELL && r.value <= plot.x.max), 'Chart 23: its fallback bars add up to every record and fit their axis');
}
const markWindows = [];
if (!only || only.has(MARK_CHART)) {
  const item = catalog.find((c) => c.slug === MARK_CHART), doc = files.get(MARK_CHART), own = chartPageState(item, doc);
  const insight = read(path.join(dataRoot, 'insights/finish-times.json'));
  assert.equal(insight.release_tag, manifest.release_tag, 'Chart 1 marks: the minute counts of the adopted release');
  const at = new Map(insight.histogram.map((h) => [h.minute, h.all]));
  const states = markStates(doc, own, insight.histogram, (p, v) => CHART_TEXT[MARK_CHART].pageNotes?.(p, v));
  assert.deepEqual(states.map((s) => s.mark), ['3:00', '3:30', '4:00', '4:30', '5:00'], 'Chart 1 marks');
  assert.deepEqual(doc.plot.bins.map((b) => b.v), doc.plot.bins.map((b) => at.get(b.x0 / 60)), 'Chart 1: its bins are the minute counts of the finish-times file');
  states.forEach((s, i) => {
    const bins = s.plot.bins, start = MARKS[i] - 20;
    assert.deepEqual(bins.map((b) => [b.x0, b.x1, b.v]), Array.from({ length: 30 }, (_, k) => [(start + k) * 60, (start + k + 1) * 60, at.get(start + k)]), `Chart 1, ${s.mark}: its 30 minutes`);
    const falls = bins.slice(0, -1).map((b, k) => b.v / bins[k + 1].v), ratio = falls[19];
    const holds = bins[20].v >= MIN_CELL && ratio > 1.1 && falls.every((f, k) => k === 19 || f < ratio);
    if (i > 0) ok(s.guard === holds, `Chart 1, ${s.mark}: its guard`);
    const said = s.headline.replace(/\*/g, '');
    if (s.guard) ok(holds && said.includes(s.mark) && accentOf(s.headline) === `${ratio.toFixed(2)}×` && bins[19].tone === 'signal', `Chart 1, ${s.mark}: "${said}" is not ${ratio.toFixed(2)}×`);
    else ok(!/\d×/.test(said) && said.includes(s.mark) && readingMarks(s.plot).length === 0, `Chart 1, ${s.mark}: a fallback that states a reading`);
    for (const [re, what] of BANNED) ok(!re.test(said), `Chart 1, ${s.mark}: ${what}`);
    markWindows.push([s.mark, start, bins.map((b) => b.v)]);
  });
}
// The share cards and the captions of the published charts (not of a folder built elsewhere): a chart has its card and
// its caption exactly while its guard holds. scripts/build-chart-cards.cjs --check holds each card to its stamp.
if (!opt.input) {
  const captions = fs.readFileSync(path.join(root, 'docs/CHARTS_INSTAGRAM.md'), 'utf8');
  for (const c of scope(catalog)) {
    const words = chartWords(c, files.get(c.slug));
    const png = fs.existsSync(path.join(root, 'public/charts/cards', `${c.number}.png`));
    // 2026-12-22 (round 3): chart 1 has a card for each mark its page offers, exactly while that mark's guard holds.
    for (const { mark, card } of markShareCards(c, files.get(c.slug))) {
      const at = markTall(c.number, mark);
      ok(!!card === fs.existsSync(path.join(root, 'public', at)), `${c.slug} at ${mark}: public${at} ${card ? 'is missing' : 'must go'} (node scripts/build-chart-cards.cjs)`);
    }
    ok(words.guard === png, words.guard ? `${c.slug}: its guard holds but public/charts/cards/${c.number}.png is missing (node scripts/build-chart-cards.cjs)`
      : `${c.slug}: the takeaway's guard fails on the published values, so the card is withdrawn; public/charts/cards/${c.number}.png must go (node scripts/build-chart-cards.cjs removes it)`);
    const heading = new RegExp(`^## ${c.number}\\. `, 'm');
    if (words.guard) ok(captions.includes(`\n## ${c.number}. ${words.title}\n\n${words.plain}\n\nChart ${c.number} of ${catalog.length} from Pace Notes.`), `${c.slug}: its caption in docs/CHARTS_INSTAGRAM.md is not its title and takeaway (node scripts/build-chart-cards.cjs --captions)`);
    else ok(!heading.test(captions), `${c.slug}: its card is withdrawn, but docs/CHARTS_INSTAGRAM.md still carries a caption for chart ${c.number} (node scripts/build-chart-cards.cjs --captions)`);
  }
}
// Each linked chart's own guard, read on its values on high links alone. A guard that holds on every link and fails
// on high links alone is reported here and changes nothing: the takeaway is published on the links the release keys
// (high and medium) and its guard is not altered; the two readings sit side by side on /methodology.
const highGuards = [];
for (const c of scope(catalog)) {
  const doc = files.get(c.slug);
  if (!LINKED_CHARTS.includes(c.slug) || doc.high_links.values === null) continue;
  const all = CHART_TEXT[c.slug].takeaway(doc.values), high = CHART_TEXT[c.slug].takeaway(doc.high_links.values);
  ok(typeof high.guard === 'boolean' && typeof high.headline === 'string', `${c.slug}: its takeaway reads on the high-links values`);
  highGuards.push({ chart: c.number, slug: c.slug, guard: all.guard, guard_high_links: high.guard });
}
const highOnlyFails = highGuards.filter((g) => g.guard && !g.guard_high_links).map((g) => g.chart);
console.log(JSON.stringify({ text: 'ok', charts: scope(catalog).length, fallback: fallen.map((c) => c.number), heatmap_cells: cellsMeasured, ratios: ratiosRead,
  high_links: { charts: highGuards.length + highRefused.length, refused: highRefused.map((h) => h.chart), guard_fails_on_high_links_alone: highOnlyFails }, checks }));
if (opt.textOnly) process.exit(0);

// Chart 85's climbs are the course pages' own (December 23, 2026: the chart read the drawn profile's total, so Copenhagen
// climbed 16 ft on /charts/85 and 170 ft on /courses). Every dot's climb, as its table prints it in feet and in metres,
// is what /courses prints for that course, and a course /courses prints no climb for has no dot.
if (files.has('climb-a-loose-guide')) {
  const { coursePages, routeClimb } = require(path.join(root, 'lib/course-page.ts'));
  const { profileUnderWater } = require(path.join(root, 'lib/nuggets/courses.ts'));
  // The page's own component, with the reader's units given to it in place of the browser's preference.
  const { Elevation } = require(path.join(root, 'components/story/Units.tsx')), provider = require(path.join(root, 'components/UnitsProvider.tsx'));
  const pagesByCity = new Map([...coursePages().values()].map((p) => [p.city, p]));
  const { plot } = files.get('climb-a-loose-guide');
  const readerUnits = provider.useUnits;
  for (const units of ['mi', 'km']) {
    provider.useUnits = () => ({ units });
    const table = tableOf(plot, units, PAGE_WORDS['climb-a-loose-guide']), at = table.columns.findIndex((c) => c.label === plot.x.head);
    ok(at > 0, 'Chart 85: its table has a climb column');
    plot.points.forEach((p, i) => {
      const page = pagesByCity.get(p.called), climb = page && !profileUnderWater(page) ? routeClimb(page) : null;
      ok(climb, `Chart 85: ${p.called} has a dot, but its course page prints no climb`);
      assert.equal(table.rows[i][at].replace(/\u00a0/g, ' '), renderToStaticMarkup(React.createElement(Elevation, { metres: climb.gain_m })).replace(/\u00a0/g, ' '), `Chart 85: ${p.called}'s climb is not the one /courses prints`); checks++;
    });
  }
  provider.useUnits = readerUnits;
}

// ---------- 4. Cohort and recounts ----------
const C = loadCohort({ root, dataRoot, strings });
assert.equal(C.manifestSha, cohortSha, 'The cohort did not change while it was read');
assert.ok(C.names.names > 0 && C.names.asked === strings.size, 'The name guard asked every chart string against the recorded names');
assert.deepEqual(C.nameHits, [], 'A chart string equals a recorded runner name');
assert.equal(C.n, manifest.analysis_n, 'The story cohort (no duplicate-edition screen in this release)');
// The cohort counts the manifest states (/methodology#top-charts prints them), recounted from the cohort.
{
  const withFinishes = C.editions.map((_, e) => e).filter((e) => C.edN[e] > 0);
  const sum = (flags) => { let total = 0; for (let i = 0; i < C.n; i++) total += flags[i]; return total; };
  assert.deepEqual(manifest.cohort, {
    eligible: C.n, after_duplicate_screen: C.n, editions: withFinishes.length, cities: new Set(withFinishes.map((e) => C.ed.city[e])).size,
    shape: sum(C.shapeKeep), shape_editions_left_out: C.shapeFlagged.length, exact_age: sum(C.exactAgeOk), exact_age_editions: C.granular.size,
  }, 'The cohort counts in the charts manifest');
  checks++;
}
// Chart 1's five windows, recounted minute by minute from the cohort (December 22, 2026).
for (const [mark, start, counts] of markWindows) {
  const mine = new Array(30).fill(0);
  for (let i = 0; i < C.n; i++) { const k = Math.floor(C.finish[i] / 60) - start; if (k >= 0 && k < 30) mine[k]++; }
  assert.deepEqual(counts, mine, `Chart 1, ${mark}: its minutes from the cohort`); checks++;
}
const H = require('./charts/helpers.cjs')(C);
const recounts = {};
// Every recount module in scripts/charts/ (one per builder module); the cohort reader, the helpers and the name
// guard's reader aside.
for (const name of fs.readdirSync(path.join(__dirname, 'charts')).filter((f) => f.endsWith('.cjs') && !['cohort.cjs', 'helpers.cjs', 'names.cjs'].includes(f)).sort()) {
  const file = path.join(__dirname, 'charts', name);
  for (const [slug, fn] of Object.entries(require(file))) {
    assert.ok(!recounts[slug], `${slug}: recounted twice`);
    recounts[slug] = fn;
  }
}
const missing = scope(catalog).filter((c) => !recounts[c.slug]).map((c) => c.slug);
assert.deepEqual(missing, [], 'Every registered chart has a recount');
if (!only) for (const slug of Object.keys(recounts)) ok(files.has(slug), `${slug}: a recount for a chart the catalog does not hold`);
const timings = [];
for (const c of scope(catalog)) {
  const t = Date.now(), doc = files.get(c.slug);
  const mine = recounts[c.slug](C, doc, H);
  H.compare(doc, mine, c.slug);
  if (LINKED_CHARTS.includes(c.slug) && doc.high_links.values !== null) {
    // The same recount on the cohort whose linked records are keyed by high links only.
    assert.ok(C.highLinks, 'The charts store values on high links alone, but the cohort states no link class');
    const high = recounts[c.slug](C.highLinks, doc, H);
    H.compare({ values: doc.high_links.values, cohort_n: doc.high_links.cohort_n, plot: {} }, high, `${c.slug} (high links alone)`);
  }
  timings.push([c.slug, Date.now() - t]);
  checks++;
}
const slowest = timings.sort((a, b) => b[1] - a[1]).slice(0, 5);
console.log(JSON.stringify({ charts: timings.length, fallback: fallen.map((c) => c.number),
  high_links: { charts: highGuards.length + highRefused.length, refused: highRefused, guard_fails_on_high_links_alone: highOnlyFails },
  checks: checks + H.counted(), cohort: C.n, names: { source: C.names.source, where: C.names.where, names: C.names.names, asked: C.names.asked }, seconds: Math.round((Date.now() - started) / 100) / 10, slowest }));
