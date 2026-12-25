#!/usr/bin/env node
'use strict';
// Verification of the linked-records family (public/data/linked; docs/LINKED_RECORDS.md). It runs from the repository
// alone, without the adapted input, and imports no Python builder:
//
//   1. Provenance: the manifest against the pins (analysis/release.json, the frozen edition policy and the digest
//      analysis/source_quality.py pins for it, analysis/race-registry.json, the adapted input the policy names, the
//      release's link file); every builder script's sha256 (a changed builder without a rebuild fails); every published
//      file's bytes and sha256; the frozen numbers against the copy below.
//   2. Shape, floors and bans: every group at least 100 finishes, results or pairs; three editions behind every reading;
//      no identifier, name, rank, order or converted-time key; strings only as closed codes or registry labels; no person
//      id, release label or banned word in any string; "recorded" in every key that says best or first; races in label
//      order.
//   3. Verdicts: every verdict recomputed from the published numbers (a fast or slow year, a race read faster, slower or
//      about the same, a share against what an uninformative order would give, an age band whose rate is stated, the
//      whole-field check, the matched comparison); a race's interval from its reading, standard error and Student's t;
//      every share from its counts.
//   4. Recounts: the checks from their published points (the relation with temperature and with the whole field's
//      sustained-slowdown share inside races, the other fits), the summaries from the rows, and the files against each
//      other and against the manifest.
//   5. The marathon cohort (analysis/marathon-cohort, lead ruling D24 item 1, read with scripts/lib/cohort.cjs). The
//      family is not built from it (the cohort has no file for an edition that gives recorded times only), but both come
//      from one adapted input and one identity file: the two manifests must name the same release, input and identity
//      file, which is what shows an identity file rebuilt outside the repository. And the counted editions' finishes
//      and sustained slowdowns, with every edition of the whole-field check, are counted again from the cohort's
//      records, not from any number this family published.
//   6. Series (plan decision D29). A label whose registry entry carries a reviewed `series` note (a list of name,
//      first_year, last_year) holds two or more races: every edition row of the label names its series, is compared
//      with the other years of that series only, and the label's readings are per series (`series` in races.json, never
//      `races`). The note is read here from the registry, not from the family, and the cohort manifest's rows must say
//      the same.
//   7. Who is recorded again (recorded_again.json): its finishes are the unmatched finishes of return.json; every row is
//      one of the frozen bands with its floors, its share from its counts, its difference from its two shares inside its
//      interval, its five variants, and its verdict recomputed. A table by sex is refused (the contract says why).
//   8. Reviews (rulings of the lead of 2026-11-14; analysis/linked_reviews.py). The reviewed entries are this file's own
//      copy: New York 2022 released, Warsaw 2020 excluded. A released edition carries `reviewed_release`, has a reading,
//      and its six conditions are checked again from the published measurements, the whole-field share against the
//      cohort's records; an excluded edition has no reading and is in no check; every held edition carries the same
//      measurements. No other row may carry the flag.
//   9. The built /stories/fast-and-slow-years, when the export is there (since December 24, 2026): the year it opens on
//      with its percent and minutes, the count under the chart, each race's strip where it opens (the slowest year, in
//      words) with its years too close to call, and every row of the table, counted again from editions.json.
//
//   node scripts/verify-linked.cjs [--data <folder>] [--self-test] [--registry <file> --family-only]
//
// `--data` reads another copy of the family (development only). `--self-test` checks that the verifier itself refuses
// broken files: it copies the family to a temp folder, breaks one thing at a time and expects a failure each time.
// `--family-only` (tests only, with `--registry`) checks a family's own files against another registry and skips what
// binds the family to this repository's pins; it never stands for the real check.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const RACES = require('./lib/race-names.cjs');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const W = require('./lib/words.cjs');
const cohortFiles = require('./lib/cohort.cjs');
const args = process.argv.slice(2);
const opt = { data: path.join(ROOT, 'public/data/linked'), selfTest: args.includes('--self-test'), familyOnly: args.includes('--family-only'), registry: null };
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--data' && args[i + 1]) opt.data = path.resolve(args[++i]);
  else if (args[i] === '--registry' && args[i + 1]) opt.registry = path.resolve(args[++i]);
  else if (args[i] !== '--self-test' && args[i] !== '--family-only') throw new Error('Usage: node scripts/verify-linked.cjs [--data <folder>] [--self-test] [--registry <file> --family-only]');
}
if ((opt.registry !== null) !== opt.familyOnly || (opt.familyOnly && opt.selfTest)) throw new Error('--registry and --family-only go together (tests only), and never with --self-test');

// ---------- The frozen numbers (analysis/linked_common.py holds the same; the manifest must carry them) ----------
const MIN_CELL = 100;
const MIN_EDITIONS = 3;
const MIN_MATCH_SIDE = 20;
const YEAR_MARGIN_PCT = 1.0;
const RACE_BAND_PCT = 2.0;
const OUTLIER_PCT = 6.0;
const FIELD_R_MIN = 0.7;
const BESTS_MARGIN = 0.01;
const AGE_AGREE_PCT = 0.3;
// The recorded-again table (docs/LINKED_RECORDS.md, "Who is recorded again"; analysis/linked_again.py holds the same).
// The reviews (docs/LINKED_RECORDS.md, "Reviews"): this verifier's own copy of the entries the builders hold.
const REVIEWED_RELEASES = [['New York', 2022]];
const REVIEWED_EXCLUSIONS = [['Warsaw', 2020, 'another_course']];
const OFFICIAL_TOLERANCE_PCT = 0.5;
const REVIEW_CONDITIONS = ['stamped', 'timing_as_its_group', 'official_within_half_pct', 'slow_side', 'field_share_highest', 'start_warmest'];
const REVIEW_FIELDS = [...REVIEW_CONDITIONS, 'official_difference_pct', 'field_share_pct', 'counted_years', 'counted_years_as_high', 'start_temperature_c', 'weather_years',
  'weather_years_as_warm', 'meets_every_condition'];
const AGAIN_MARGIN_POINTS = 1.0;
const AGAIN_MIN_OTHERS = 100;
const AGAIN_VARIANTS = ['verified', 'high', 'same_race', 'men', 'women'];
const AGAIN_FINISH_BANDS = [[null, 9000], ...Array.from({ length: 24 }, (_, i) => [9000 + 600 * i, 9600 + 600 * i]), [23400, null]];   // under 2:30, ten-minute bands, 6:30 and over
const AGAIN_FINISH_GROUPS = [[null, 12600], [12600, 14400], [14400, 16200], [16200, 18000], [18000, null]];                            // the five groups of return.json
const AGAIN_AGE_BANDS = [[18, 24], [25, 29], [30, 34], [35, 39], [40, 44], [45, 49], [50, 54], [55, 59], [60, 64], [65, 69], [70, 85]];   // the bands of age.json
const T975 = [12.7062, 4.3027, 3.1824, 2.7764, 2.5706, 2.4469, 2.3646, 2.3060, 2.2622, 2.2281, 2.2010, 2.1788, 2.1604, 2.1448,
  2.1314, 2.1199, 2.1098, 2.1009, 2.0930, 2.0860, 2.0796, 2.0739, 2.0687, 2.0639, 2.0595, 2.0555, 2.0518, 2.0484,
  2.0452, 2.0423, 2.0395, 2.0369, 2.0345, 2.0322, 2.0301, 2.0281, 2.0262, 2.0244, 2.0227, 2.0211, 2.0195, 2.0181,
  2.0167, 2.0154, 2.0141, 2.0129, 2.0117, 2.0106, 2.0096, 2.0086, 2.0076, 2.0066, 2.0057, 2.0049, 2.0040, 2.0032,
  2.0025, 2.0017, 2.0010, 2.0003];
const DEFINITIONS = {
  min_cell: MIN_CELL, min_editions: MIN_EDITIONS, min_connected: 100, min_match_side: MIN_MATCH_SIDE, max_years_apart: 2,
  finish_range_s: [7200, 43200], link_tiers: ['high_elite', 'high', 'medium'], high_tiers: ['high_elite', 'high'],
  universe_tiers: ['stamped', 'stamped_weaker_source', 'partial'], coverage: [0.95, 1.05],
  never_for_a_reason_other_than_the_split_grid: ['incomplete_ingestion', 'mixed_distance_list', 'selected_field', 'unreconciled_hold'],
  year_margin_pct: YEAR_MARGIN_PCT, race_band_pct: RACE_BAND_PCT, outlier_pct: OUTLIER_PCT, field_r_min: FIELD_R_MIN, bests_margin: BESTS_MARGIN,
  age_agree_pct: AGE_AGREE_PCT, age_range: [18, 85], pair_years: [1, 3], step_max_years_apart: 2, seed: 20261114, t975: T975, bootstrap_draws: 400,
};
const F_TIERS = ['stamped', 'stamped_weaker_source', 'partial'];
const VERIFIED_TIERS = ['stamped', 'stamped_weaker_source'];
const TIMING_BASIS = { chip: 'chip_or_net', chip_fallback: 'chip_or_net', gun: 'gun', mixed: null, not_stated: 'not_stated' };
const TIMING_CODES = Object.keys(TIMING_BASIS);
const FILES = ['editions.json', 'races.json', 'bests.json', 'age.json', 'return.json', 'recorded_again.json', 'checks.json'];
const REQUIRED = ['editions.json', 'races.json', 'bests.json', 'age.json', 'checks.json'];   // return.json and recorded_again.json are left out when their floors fail
const BUILDERS = /^(build_linked|linked_.*)\.py$/;
const SHARED = ['analysis/build_pacing.py', 'analysis/build_public_explorer.py'];   // the cohort and the sustained-slowdown test the builders import

// ---------- What a family file may hold ----------
const IDENTITY_KEY = /^(ids?|rids?|record_?ids?|profile_?ids?|runners?|runner_?ids?|bibs?|bib_?(no|number)|names?|(full|first|last|given|family)_?names?|participants?|participant_?ids?|persons?|person_?ids?|edition_?ids?|match_?keys?|series_key|urls?|source_url)$/i;
const RANK_KEY = /(^|_)(rank(s|ed|ing)?|order(ed|ing)?|position|place|top|bottom|fastest|slowest|league|equivalent|converted|adjusted)(_|$)/i;
const PERSON_ID = /\bp\d+_[0-9a-f]{8,}\b/;
const CODES = {
  tier: new Set(F_TIERS), timing: new Set(TIMING_CODES), basis: new Set(['chip_or_net', 'gun', 'not_stated']),
  verdict: new Set(['fast', 'slow', 'usual', 'faster', 'slower', 'about_the_same', 'more_often', 'less_often', 'as_often', 'stated', 'holds']),
  family: new Set(['linked']), file: new Set(FILES), reason: new Set(['another_course', 'virtual_run']),
};
// The scout's "must not print" lists, beside the site's word rules (scripts/lib/words.cjs BANNED).
const LINKED_BANNED = [
  [/\bslowest\b|\brank|\bleague\b|\btop \d|\bquickest\b/i, 'a rank word'],
  [/\bequivalent\b|\bconver(?:sion|t|ts|ted|ting)\b|\badjust/i, 'an equivalent or adjusted time'],
  [/\bPBs?\b|\bpersonal (?:best|record)s?\b|\bPRs?\b/i, '"personal best" (a best is a recorded best)'],
  [/\bdebut/i, '"debut" (a first is a first recorded marathon)'],
  [/\blearn|\bexperience makes\b|\bputs? (?:runners|people) off\b|\bnever run another\b/i, 'a claim the records cannot carry'],
  [/\bage?ing\b/i, 'an ageing claim'],
];
const wordsOf = (text) => {
  const found = W.wordProblems(text, [...W.BANNED, ...LINKED_BANNED]);
  if (/\b(bests?|firsts?)\b/i.test(text.replace(/_/g, ' ')) && !/recorded/i.test(text)) found.push('"best" or "first" without "recorded"');
  return found;
};

// ---------- Small helpers ----------
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const finite = (x) => typeof x === 'number' && Number.isFinite(x);
const int = (x, min = 0) => Number.isSafeInteger(x) && x >= min;
const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
const byCodePoint = (a, b) => { const x = Array.from(a), y = Array.from(b); for (let i = 0; i < Math.min(x.length, y.length); i++) { const d = x[i].codePointAt(0) - y[i].codePointAt(0); if (d) return d; } return x.length - y.length; };
const logOf = (pct) => Math.log1p(pct / 100);
const pctOf = (delta) => 100 * Math.expm1(delta);
const tMultiplier = (n) => (n - 1 <= T975.length ? T975[n - 2] : 2.0);

function yearVerdict(lo, hi, high) {
  if (lo > YEAR_MARGIN_PCT && (high === null || high > 0)) return 'slow';
  if (hi < -YEAR_MARGIN_PCT && (high === null || high < 0)) return 'fast';
  if (lo > -YEAR_MARGIN_PCT && hi < YEAR_MARGIN_PCT) return 'usual';
  return null;
}
function raceVerdict(r) {
  const variants = ['verified', 'high'].map((k) => r.variants[k]).filter((v) => v !== null).map((v) => v.reading_pct);
  for (const [sign, word] of [[-1, 'faster'], [1, 'slower']]) {
    if ([r.reading_pct, r.earlier_pct, r.later_pct, ...variants].every((x) => sign * x > 0)
      && (sign < 0 ? r.hi_pct < 0 && r.boot_hi_pct < 0 : r.lo_pct > 0 && r.boot_lo_pct > 0)) return word;
  }
  if ([r.lo_pct, r.hi_pct, r.boot_lo_pct, r.boot_hi_pct, r.earlier_pct, r.later_pct].every((x) => x > -RACE_BAND_PCT && x < RACE_BAND_PCT)) return 'about_the_same';
  return null;
}
/** A recorded-again row: more or less often than the other finishes of the same editions only from one point, with the
 *  interval clear of zero and all five variants there and on the same side. */
function againVerdict(row) {
  const variants = AGAIN_VARIANTS.map((name) => row[name]);
  if (variants.some((v) => v === null || v === undefined)) return null;
  if (row.difference_points >= AGAIN_MARGIN_POINTS && row.lo_points > 0 && variants.every((v) => v.difference_points > 0)) return 'more_often';
  if (row.difference_points <= -AGAIN_MARGIN_POINTS && row.hi_points < 0 && variants.every((v) => v.difference_points < 0)) return 'less_often';
  return null;
}
function shareVerdict(k, n, expected, variantShares) {
  if (n < MIN_CELL) return null;
  const diff = k / n - expected;
  const se = Math.sqrt(expected * (1 - expected) / n);
  const others = variantShares.filter((v) => v !== null).map((v) => v - expected);
  if (Math.abs(diff) > BESTS_MARGIN && Math.abs(diff) > 1.96 * se && others.every((v) => v * diff > 0)) return diff > 0 ? 'more_often' : 'less_often';
  if (Math.abs(diff) + 1.96 * se <= BESTS_MARGIN) return 'as_often';
  return null;
}
/** Correlation and slope of y on x after removing each group's mean. */
function withinRelation(points, key, x, y, minEditions) {
  const groups = new Map();
  for (const p of points) { const k = key(p); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); }
  let sxx = 0, syy = 0, sxy = 0, n = 0, g = 0;
  for (const rows of groups.values()) {
    if (rows.length < minEditions) continue;
    const mx = rows.reduce((a, p) => a + x(p), 0) / rows.length, my = rows.reduce((a, p) => a + y(p), 0) / rows.length;
    for (const p of rows) { const dx = x(p) - mx, dy = y(p) - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
    n += rows.length; g += 1;
  }
  return sxx > 0 && syy > 0 ? { editions: n, groups: g, r: sxy / Math.sqrt(sxx * syy), slope: sxy / sxx } : null;
}
function corr(pairs) {
  if (pairs.length < MIN_EDITIONS) return null;
  const mx = pairs.reduce((a, p) => a + p[0], 0) / pairs.length, my = pairs.reduce((a, p) => a + p[1], 0) / pairs.length;
  let sxx = 0, syy = 0, sxy = 0;
  for (const [a, b] of pairs) { sxx += (a - mx) ** 2; syy += (b - my) ** 2; sxy += (a - mx) * (b - my); }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : null;
}
const sd = (xs) => { const m = xs.reduce((a, b) => a + b, 0) / xs.length; return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1)); };
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// ---------- The counted editions, counted again from the marathon cohort's records (once per run) ----------
// A sustained slowdown is a whole recorded 5 km section after 20 km at least 25% slower than the 5 to 20 km pace: the
// test of analysis/build_public_explorer.py threshold_sql(.25, 5), written as scripts/half/marathon.cjs writes it.
let cohortCount = null;
function countedFromCohort() {
  if (cohortCount) return cohortCount;
  const out = { error: null, manifest: null, editions: new Map(), rows: new Map(), eligible: 0, slow: 0 };
  try {
    out.manifest = cohortFiles.readManifest().manifest;
    for (const entry of out.manifest.editions) {
      out.rows.set(`${entry.city}|${entry.year}`, entry);
      if (entry.use !== 'counted') continue;
      const { times } = cohortFiles.readEdition(entry);   // the reader checks the file's size and sha256 first
      let slow = 0;
      for (const t of times) {
        const baseline = (t[3] - t[0]) / 15;
        for (let j = 4; j < 8; j++) if ((t[j] - t[j - 1]) / 5 / baseline - 1 + 1e-12 >= 0.25) { slow++; break; }
      }
      out.editions.set(`${entry.city}|${entry.year}`, { eligible: times.length, slow });
      out.eligible += times.length;
      out.slow += slow;
    }
  } catch (error) { out.error = error.message; }
  cohortCount = out;
  return out;
}

// ---------- The check ----------
function verify(dataDir, { pins = true, registryPath = null } = {}) {
  const problems = [];
  const notes = [];
  let checks = 0;
  const ok = (cond, message) => { checks++; if (!cond) problems.push(message); return !!cond; };
  const eq = (a, b, message) => ok(JSON.stringify(canon(a)) === JSON.stringify(canon(b)), `${message}: ${JSON.stringify(canon(a))} vs ${JSON.stringify(canon(b))}`);
  const close = (a, b, tol, message) => ok(finite(a) && finite(b) && Math.abs(a - b) <= tol, `${message}: ${a} vs ${b} (tolerance ${tol})`);
  const rel = (p) => path.join(ROOT, p);
  const read = (p) => fs.readFileSync(rel(p));

  if (!fs.existsSync(path.join(dataDir, 'manifest.json'))) { problems.push(`${dataDir}: no manifest.json (the family is not built)`); return { problems, checks, notes }; }
  const manifest = JSON.parse(fs.readFileSync(path.join(dataDir, 'manifest.json')));

  // ---------- 1. Provenance ----------
  const release = JSON.parse(read('analysis/release.json'));
  const registryBytes = registryPath === null ? read('analysis/race-registry.json') : fs.readFileSync(registryPath);
  const registry = JSON.parse(registryBytes);
  const labels = new Set(registry.races.map((r) => r.label));
  // Series (plan decision D29): the note is a list on the race entry, one object per series with name, first_year and
  // last_year. Any other shape is a problem, and so is a registry that names series while no race entry carries a note.
  const seriesNotes = new Map();
  for (const race of registry.races) {
    if (race.series === undefined || race.series === null) continue;
    const spans = Array.isArray(race.series) ? race.series.map((x) => ({ name: x?.name, first: x?.first_year, last: x?.last_year })).sort((a, b) => a.first - b.first) : [];
    const good = spans.length >= 2 && spans.every((x) => typeof x.name === 'string' && x.name !== '' && x.name.trim() === x.name && int(x.first) && int(x.last) && x.first <= x.last)
      && new Set(spans.map((x) => x.name)).size === spans.length && spans.every((x, i) => i === 0 || spans[i - 1].last < x.first);
    if (ok(good, `the registry’s series note of ${race.label} is a list of two or more series (name, first_year, last_year) that share no year`)) seriesNotes.set(race.label, spans);
  }
  const registryFields = new Set([...Object.keys(registry), ...['rule', 'expected', 'reviewed'].flatMap((k) => (registry[k] && typeof registry[k] === 'object' ? Object.keys(registry[k]) : []))]);
  for (const race of registry.races) for (const k of Object.keys(race)) if (k !== 'series') registryFields.add(k);
  ok(seriesNotes.size > 0 || ![...registryFields].some((k) => /series/i.test(k)), 'the registry names series, but no race entry carries a series note this verifier reads (a list of name, first_year, last_year)');
  const seriesNames = new Set([...seriesNotes.values()].flatMap((spans) => spans.map((x) => x.name)));
  /** The series of an edition: null where the label has no note, undefined where the note does not place the year in one series. */
  const seriesOf = (label, year) => {
    const spans = seriesNotes.get(label);
    if (!spans) return null;
    const inside = spans.filter((x) => x.first <= year && year <= x.last);
    return inside.length === 1 ? inside[0].name : undefined;
  };
  const raceOf = (x) => `${x.label}|${x.series ?? ''}`;     // the race an edition row or a point belongs to
  eq([manifest.schema_version, manifest.family], [1, 'linked'], 'the manifest’s schema and family');
  let policy = null;
  let fromCohort = null;
  if (pins) {
    eq(manifest.release_tag, release.tag, 'the family is built on the adopted release');
    const policyFile = manifest.policy?.file || '';
    ok(/^analysis\/edition-policy-[0-9-]+\.json$/.test(policyFile) && fs.existsSync(rel(policyFile)), `the manifest names a frozen edition policy file (${policyFile})`);
    if (fs.existsSync(rel(policyFile))) {
      const policyBytes = read(policyFile);
      policy = JSON.parse(policyBytes);
      eq(manifest.policy.sha256, sha(policyBytes), 'the exact edition policy file');
      eq(policy.tag, release.tag, 'the edition policy is the adopted release’s');
      ok(read('analysis/source_quality.py').toString().includes(`'${sha(policyBytes)}'`), 'analysis/source_quality.py pins the same policy digest');
      eq(manifest.input?.manifest_sha256, policy.inputs?.adapted_manifest_sha256, 'the adapted input is the one the edition policy was frozen on');
      eq(policy.inputs?.race_registry_sha256, sha(registryBytes), 'the edition policy names the race registry in the repository');
    }
    eq([manifest.registry?.file, manifest.registry?.sha256], ['analysis/race-registry.json', sha(registryBytes)], 'the exact race registry');
    eq(registry.tag, release.tag, 'the race registry is the adopted release’s');
    eq([manifest.links?.file, manifest.links?.sha256], ['person-ids-v5.1-race_results_linked.parquet', release.assets?.['person-ids-v5.1-race_results_linked.parquet']], 'the link file is the pinned release asset');
    eq(manifest.links?.repairs ?? null, JSON.parse(read('analysis/identity.json')).link_repairs ?? null, 'the link file was read through the repair the identity file was built with (analysis/link_repairs.py), or neither has one');
    // The runner keys come from the release's identity file (analysis/build_identity.py), which lives outside the repository:
    // the manifest states its digest and the digest of the builder that wrote it, and that builder must be the repository's.
    eq([manifest.identity?.file, manifest.identity?.builder], ['identity.parquet', 'analysis/build_identity.py'], 'the manifest names the identity file and its builder');
    ok(/^[0-9a-f]{64}$/.test(manifest.identity?.sha256 || ''), 'the manifest states the identity file’s digest');
    ok(manifest.identity?.builder_sha256 === sha(read('analysis/build_identity.py')), 'stale linked data: analysis/build_identity.py changed after the identity file was built (rebuild the identity file, then the family)');
    // The repository describes the adoption's one identity file (analysis/identity.json): the family is built on that file.
    if (ok(fs.existsSync(rel('analysis/identity.json')), 'analysis/identity.json describes the identity file')) {
      const described = JSON.parse(read('analysis/identity.json'));
      eq([described.release_tag, described.input_manifest_sha256, described.file?.name, described.file?.sha256, described.scripts?.['build_identity.py'], described.link_file?.sha256],
        [manifest.release_tag, manifest.input?.manifest_sha256, manifest.identity?.file, manifest.identity?.sha256, manifest.identity?.builder_sha256, manifest.links?.sha256],
        'stale linked data: the family is not built on the identity file analysis/identity.json describes (release, input, file, builder, link file)');
    }
    ok(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(manifest.input_as_of || ''), 'input_as_of is the adapted input’s time');
    // The marathon cohort is in the repository and names the identity file it was built on, so it is what shows an identity
    // file rebuilt with an unchanged builder: the family and the cohort must be built on one input and one identity file.
    fromCohort = countedFromCohort();
    if (ok(fromCohort.error === null, `the marathon cohort (analysis/marathon-cohort) reads: ${fromCohort.error}`)) {
      const made = fromCohort.manifest;
      eq([made.release_tag, made.input_manifest_sha256, made.input_as_of], [manifest.release_tag, manifest.input?.manifest_sha256, manifest.input_as_of], 'the marathon cohort and the family are built on one adapted input');
      ok(made.inputs?.identity?.sha256 === manifest.identity?.sha256, 'stale linked data: the marathon cohort and the family name different identity files (build both on the current identity.parquet; rebuild the older one)');
    } else fromCohort = null;
    const builders = fs.readdirSync(rel('analysis')).filter((n) => BUILDERS.test(n)).map((n) => `analysis/${n}`);
    eq(Object.keys(manifest.scripts || {}).sort(), [...builders, ...SHARED].sort(), 'every linked builder module and each shared definition is bound to the manifest');
    for (const [name, digest] of Object.entries(manifest.scripts || {})) ok(fs.existsSync(rel(name)) && digest === sha(read(name)), `stale linked data: ${name} changed after the build (rerun analysis/build_linked.py)`);
    const { timing_classes: timingClasses, ...numbers } = manifest.definitions || {};
    eq(numbers, DEFINITIONS, 'the manifest’s frozen numbers are this verifier’s');
    ok(timingClasses && Object.values(timingClasses).every((c) => TIMING_CODES.includes(c)) && timingClasses[''] === 'not_stated', 'the manifest’s timing classes use the five codes');
  }

  // ---------- 2. Inventory ----------
  const present = fs.readdirSync(dataDir).filter((n) => n !== 'manifest.json').sort();
  eq(present, Object.keys(manifest.files || {}).sort(), 'exactly the manifest’s files are published, and nothing else');
  ok(REQUIRED.every((n) => present.includes(n)) && present.every((n) => FILES.includes(n)), `the family’s files (${present.join(', ')})`);
  const files = {};
  const raw = {};
  for (const [name, meta] of Object.entries(manifest.files || {})) {
    if (!fs.existsSync(path.join(dataDir, name))) continue;
    const bytes = fs.readFileSync(path.join(dataDir, name));
    eq([bytes.length, sha(bytes)], [meta.bytes, meta.sha256], `${name}: bytes and sha256`);
    ok(bytes[bytes.length - 1] === 0x0a, `${name}: deterministic JSON ends with a newline`);
    ok(bytes.length < 400_000, `${name}: ${bytes.length} bytes (aggregates only)`);
    raw[name] = bytes.toString('utf8');
    files[name] = JSON.parse(raw[name]);
    eq([files[name].family, files[name].file, files[name].schema_version], ['linked', name, 1], `${name}: its own family, file and schema`);
  }
  if (!REQUIRED.every((n) => files[n])) return { problems, checks, notes };
  const E = files['editions.json'], R = files['races.json'], B = files['bests.json'], A = files['age.json'], C = files['checks.json'], back = files['return.json'] || null;

  // ---------- 3. Bans: keys, strings, labels ----------
  const strings = [];
  const scan = (value, where, keyedBy) => {
    if (Array.isArray(value)) {
      value.forEach((v, i) => { ok(typeof v !== 'string', `${where}[${i}]: a bare string in a list`); scan(v, `${where}[${i}]`, false); });
    } else if (value && typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) {
        if (keyedBy === 'label') ok(labels.has(k), `${where}: "${k}" is not a registry label`);
        else if (keyedBy === 'series') ok(seriesNames.has(k), `${where}: "${k}" is not a series name of the registry`);
        else {
          ok(!IDENTITY_KEY.test(k), `${where}.${k}: an identifier or name key`);
          ok(!RANK_KEY.test(k), `${where}.${k}: a rank, order or converted-time key`);
          ok(!/\b(bests?|firsts?)\b/i.test(k.replace(/_/g, ' ')) || /recorded/i.test(k), `${where}.${k}: a key that says best or first without "recorded"`);
        }
        if (typeof v === 'string') {
          ok(!PERSON_ID.test(v), `${where}.${k}: a person id`);
          ok(!W.RELEASE_LABEL.test(v), `${where}.${k}: a release label in a family file`);
          if (k === 'label') ok(labels.has(v), `${where}.${k}: "${v}" is not a registry label`);
          else if (k === 'series') ok(seriesNames.has(v), `${where}.${k}: "${v}" is not a series name of the registry`);
          else if (k === 'reviewed_on') ok(/^20\d{2}-[01]\d-[0-3]\d$/.test(v), `${where}.${k}: "${v}" is not a day`);
          else if (k === 'quoted_note') ok(where.startsWith('checks.json.reviewed.exclusions'), `${where}.${k}: a quoted note outside the reviewed exclusions`);
          else if (CODES[k]) ok(CODES[k].has(v), `${where}.${k}: "${v}" is not one of the codes this key may hold`);
          else ok(false, `${where}.${k}: a string under a key that may not hold one (${JSON.stringify(v)})`);
          strings.push([`${where}.${k}`, v, k]);
        }
        // maps keyed by label: `races` in the two reading files and `series` in races.json; under a label of `series`, by series name
        const byLabel = (k === 'races' && (where === 'editions.json' || where === 'races.json')) || (k === 'series' && where === 'races.json');
        scan(v, `${where}.${k}`, byLabel ? 'label' : keyedBy === 'label' && where === 'races.json.series' ? 'series' : false);
      }
    } else if (typeof value === 'number') ok(Number.isFinite(value), `${where}: a non-finite number`);
    else ok(value === null || typeof value === 'boolean' || typeof value === 'string', `${where}: an unexpected value`);
  };
  for (const [name, doc] of Object.entries(files)) scan(doc, name, false);
  // The "must not print" words: on every string that is not a registry label or a closed code, and on every key.
  for (const [where, v, k] of strings) {
    if (k === 'label' || k === 'series' || k === 'reviewed_on' || CODES[k]) continue;
    const found = wordsOf(v);
    ok(!found.length, `${where}: ${found.join(', ')}: ${v}`);
  }
  for (const name of Object.keys(files)) {
    ok(!W.RELEASE_LABEL.test(raw[name]), `${name}: a release label`);
    ok(!/"(?:rank|ranking|fastest|slowest|equivalent[a-z_]*|converted[a-z_]*)"\s*:/i.test(raw[name]), `${name}: a rank or converted-time field`);
  }

  // ---------- 4. editions.json: fast years and slow years ----------
  eq([E.margin_pct, E.min_editions, E.min_finishes], [YEAR_MARGIN_PCT, MIN_EDITIONS, MIN_CELL], 'editions.json: its margin and floors');
  const reviewed = C.reviewed && typeof C.reviewed === 'object' ? C.reviewed : {};
  const releasedKeys = new Set((Array.isArray(reviewed.releases) ? reviewed.releases : []).filter((r) => r && r.applies === true).map((r) => `${r.label}|${r.year}`));
  const editionRows = [];
  for (const [label, years] of Object.entries(E.races || {})) {
    const groups = {};
    for (const [year, row] of Object.entries(years)) {
      const where = `editions.json ${label} ${year}`;
      ok(/^(19|20)\d{2}$/.test(year), `${where}: a year key`);
      const fields = ['basis', 'finishes', 'hi_pct', 'high_pct', 'lo_pct', 'others', 'reading_pct', 'tier', 'timing', 'verdict', 'year_sd_pct'];
      const released = releasedKeys.has(`${label}|${Number(year)}`);
      eq(Object.keys(row).sort(), [...fields, ...(seriesNotes.has(label) ? ['series'] : []), ...(released ? ['reviewed_release'] : [])].sort(),
        `${where}: its fields (a series only where the registry notes one; reviewed_release only on an edition a review released)`);
      if (released) ok(row.reviewed_release === true, `${where}: the flag of a reviewed release`);
      const series = seriesOf(label, Number(year));
      ok(series !== undefined && (row.series ?? null) === series, `${where}: its series is the registry’s (${row.series ?? null} vs ${series})`);
      ok(F_TIERS.includes(row.tier), `${where}: a tier of the finish-time universe (${row.tier})`);
      ok(TIMING_CODES.includes(row.timing) && TIMING_BASIS[row.timing] === row.basis && row.basis !== null, `${where}: timing ${row.timing} on basis ${row.basis}`);
      ok(int(row.finishes, MIN_CELL), `${where}: ${row.finishes} finishes, under the floor of ${MIN_CELL}`);
      ok(int(row.others, MIN_EDITIONS - 1), `${where}: compared with ${row.others} other editions, under the floor`);
      ok([row.reading_pct, row.lo_pct, row.hi_pct].every(finite) && row.lo_pct <= row.reading_pct && row.reading_pct <= row.hi_pct, `${where}: the reading inside its interval`);
      ok(row.high_pct === null || finite(row.high_pct), `${where}: the high-links reading`);
      if ([row.lo_pct, row.hi_pct].every(finite)) eq(row.verdict, yearVerdict(row.lo_pct, row.hi_pct, row.high_pct), `${where}: the verdict recomputed`);
      (groups[row.series === undefined ? row.basis : `${row.basis}, ${row.series}`] ||= []).push(row);   // compared inside one series and one basis
      editionRows.push({ label, year: Number(year), ...row });
    }
    for (const [basis, rows] of Object.entries(groups)) {
      ok(rows.every((r) => r.others === rows.length - 1), `editions.json ${label} (${basis}): each edition is compared with the ${rows.length - 1} others on its basis`);
      // each reading is the edition against the mean of the others, so the log readings of a group sum to zero
      close(rows.reduce((a, r) => a + logOf(r.reading_pct), 0), 0, 2e-5 * rows.length, `editions.json ${label} (${basis}): the readings against the other years sum to zero`);
      // ... and the spread of the group's model readings is the spread of those log readings times (n - 1) / n
      const n = rows.length;
      ok(rows.every((r) => finite(r.year_sd_pct) && r.year_sd_pct === rows[0].year_sd_pct), `editions.json ${label} (${basis}): one year-to-year spread for the group`);
      close(rows[0].year_sd_pct, 100 * sd(rows.map((r) => logOf(r.reading_pct))) * (n - 1) / n, 2e-3, `editions.json ${label} (${basis}): the year-to-year spread recounted from the readings`);
    }
  }
  const tally = (rows, key, values) => Object.fromEntries(values.map((v) => [v, rows.filter((r) => r[key] === v).length]));
  eq(E.summary, { editions: editionRows.length, races: new Set(editionRows.map(raceOf)).size, by_tier: tally(editionRows, 'tier', F_TIERS),
    by_verdict: tally(editionRows, 'verdict', ['fast', 'slow', 'usual']), no_verdict: editionRows.filter((r) => r.verdict === null).length }, 'editions.json: the summary recounted');
  ok(editionRows.length > 0, 'editions.json holds readings');

  // ---------- 5. races.json: the same linked runners at different races ----------
  eq([R.band_pct, R.min_editions, R.min_people_each_way], [RACE_BAND_PCT, MIN_EDITIONS, MIN_CELL], 'races.json: its band and floors');
  const raceLabels = Object.keys(R.races || {});
  eq(raceLabels, [...raceLabels].sort(byCodePoint), 'races.json: races in label order');
  const raceFields = ['boot_hi_pct', 'boot_lo_pct', 'earlier_pct', 'editions', 'editions_fitted', 'finishes', 'held_for_review', 'hi_pct', 'later_pct', 'lo_pct', 'people',
    'people_earlier', 'people_later', 'reading_pct', 'se', 'tiers', 'timing', 'trail_or_mountain', 'variants', 'verdict', 'year_sd_pct', 'years'];
  // A reading per race: a label without a series note under `races`, each series of a label that has one under `series`.
  const readings = Object.entries(R.races || {}).map(([label, r]) => [label, null, r]);
  ok(raceLabels.every((label) => !seriesNotes.has(label)), 'races.json: a label with a series note has no reading of its own');
  ok(R.series === undefined || (R.series !== null && typeof R.series === 'object' && Object.keys(R.series).length > 0), 'races.json: a series map only when a series is read');
  for (const [label, byName] of Object.entries(R.series || {})) {
    const names = Object.keys(byName || {});
    ok(seriesNotes.has(label) && names.length > 0 && names.every((name) => seriesNotes.get(label).some((x) => x.name === name)), `races.json series ${label}: its series are the registry’s`);
    eq(names, [...names].sort(byCodePoint), `races.json series ${label}: series in name order`);
    for (const name of names) readings.push([label, name, byName[name]]);
  }
  eq(Object.keys(R.series || {}), Object.keys(R.series || {}).sort(byCodePoint), 'races.json: series in label order');
  for (const [label, series, r] of readings) {
    const where = series === null ? `races.json ${label}` : `races.json ${label} (${series})`;
    if (!eq(Object.keys(r || {}).sort(), raceFields, `${where}: its fields`)) continue;
    const ofRace = editionRows.filter((e) => e.label === label && (e.series ?? null) === series);
    const mine = ofRace.filter((e) => e.basis === 'chip_or_net');
    ok(int(r.editions, MIN_EDITIONS), `${where}: ${r.editions} editions, under the floor of ${MIN_EDITIONS}`);
    eq(r.editions, mine.length, `${where}: its editions are its chip- or net-timed readings in editions.json`);
    eq(r.tiers, tally(mine, 'tier', F_TIERS), `${where}: the tier mix of its editions`);
    eq(r.years, [Math.min(...mine.map((e) => e.year)), Math.max(...mine.map((e) => e.year))], `${where}: its first and last year`);
    eq(r.finishes, mine.reduce((a, e) => a + e.finishes, 0), `${where}: its finishes`);
    ok(mine.every((e) => e.year_sd_pct === r.year_sd_pct), `${where}: the year-to-year spread of its editions`);
    eq(Object.keys(r.timing).sort(), [...TIMING_CODES].sort(), `${where}: the timing codes of its fitted editions`);
    ok(Object.values(r.timing).every((n) => int(n)) && Object.values(r.timing).reduce((a, b) => a + b, 0) === r.editions_fitted, `${where}: the timing codes add up to its fitted editions`);
    ok(int(r.held_for_review) && r.editions_fitted >= ofRace.length + r.held_for_review, `${where}: fitted editions hold its readings and its held editions`);
    ok(int(r.people_earlier, MIN_CELL) && int(r.people_later, MIN_CELL), `${where}: ${r.people_earlier} and ${r.people_later} linked runners tie it to other races, under the floor each way`);
    ok(int(r.people) && r.people >= Math.max(r.people_earlier, r.people_later) && r.people <= r.finishes, `${where}: people within its finishes`);
    ok(typeof r.trail_or_mountain === 'boolean', `${where}: the trail-or-mountain flag`);
    eq(r.trail_or_mountain, (registry.races.find((x) => x.label === label)?.flags || []).some((f) => f === 'mountain_or_trail_course' || f === 'trail_or_mountain_word_in_title'), `${where}: the registry’s trail or mountain flags`);
    ok([r.reading_pct, r.se, r.lo_pct, r.hi_pct, r.boot_lo_pct, r.boot_hi_pct, r.earlier_pct, r.later_pct, r.year_sd_pct].every(finite) && r.se >= 0 && r.year_sd_pct >= 0, `${where}: finite numbers`);
    const t = tMultiplier(r.editions);
    close(r.lo_pct, pctOf(logOf(r.reading_pct) - t * r.se / 100), 0.003, `${where}: the lower end from the reading, its standard error and Student’s t (${t})`);
    close(r.hi_pct, pctOf(logOf(r.reading_pct) + t * r.se / 100), 0.003, `${where}: the upper end from the reading, its standard error and Student’s t (${t})`);
    ok(r.boot_lo_pct <= r.reading_pct && r.reading_pct <= r.boot_hi_pct, `${where}: the reading inside its runner-bootstrap interval`);
    close(logOf(r.earlier_pct) + logOf(r.later_pct), 2 * logOf(r.reading_pct), 4e-5, `${where}: the reading is the mean of the earlier and later readings`);
    eq(Object.keys(r.variants).sort(), ['high', 'verified', 'wider'], `${where}: its variants`);
    for (const [name, v] of Object.entries(r.variants)) ok(v === null || (int(v.editions, MIN_EDITIONS) && finite(v.reading_pct)), `${where}: the ${name} variant rests on three editions`);
    eq(r.verdict, raceVerdict(r), `${where}: the verdict recomputed`);
  }
  const raceRows = readings.map((x) => x[2]);
  if (raceRows.every((r) => r && typeof r.editions === 'number')) {
    const { under_the_floor_each_way: under, ...summary } = R.summary || {};
    eq(summary, { races: raceRows.length, by_verdict: tally(raceRows, 'verdict', ['faster', 'slower', 'about_the_same']), no_verdict: raceRows.filter((r) => r.verdict === null).length }, 'races.json: the summary recounted');
    ok(int(under), 'races.json: the count of races under the floor each way');
  }

  // ---------- 6. checks.json: the evidence, recounted from its points ----------
  const hasEdition = (label, year) => E.races?.[label]?.[String(year)] !== undefined;
  const inItsSeries = (p) => { const series = seriesOf(p.label, p.year); return series !== undefined && (p.series ?? null) === series && (series === null) === (p.series === undefined); };
  eq(C.outlier_pct, OUTLIER_PCT, 'checks.json: the outlier bar');
  {
    const s = C.slowdown;
    if (ok(s && Array.isArray(s.points) && s.relation, 'checks.json: the whole-field check is published')) {
      eq([s.bar, s.min_eligible, s.min_share_of_finishes, s.min_editions], [FIELD_R_MIN, 1000, 0.5, 4], 'checks.json slowdown: its bar and floors');
      ok(s.points.every((p) => labels.has(p.label) && int(p.eligible, s.min_eligible) && int(p.slow) && p.slow <= p.eligible && finite(p.level) && hasEdition(p.label, p.year)), 'checks.json slowdown: every point is a published edition with at least 1,000 eligible finishes');
      ok(s.points.every(inItsSeries), 'checks.json slowdown: every point names the series the registry gives its edition, or none');
      if (policy) { const counted = new Set(policy.counted.map(([c, y]) => `${c}|${y}`)); ok(s.points.every((p) => counted.has(`${p.label}|${p.year}`)), 'checks.json slowdown: every point is a counted edition of the policy'); }
      if (fromCohort) {
        for (const p of s.points) {
          const again = fromCohort.editions.get(`${p.label}|${p.year}`);
          eq([p.eligible, p.slow], again ? [again.eligible, again.slow] : null, `checks.json slowdown: ${p.label} ${p.year}, its finishes and sustained slowdowns against the marathon cohort’s records`);
        }
      }
      const again = withinRelation(s.points, (p) => `${raceOf(p)}|${p.basis}`, (p) => p.level, (p) => 100 * p.slow / p.eligible, s.min_editions);
      if (ok(again !== null, 'checks.json slowdown: the relation can be recounted')) {
        eq([s.relation.editions, s.relation.groups], [again.editions, again.groups], 'checks.json slowdown: editions and groups recounted');
        eq(again.editions, s.points.length, 'checks.json slowdown: every point sits in a group of at least four');
        close(s.relation.r, again.r, 1e-4, 'checks.json slowdown: the correlation inside races, recounted');
        close(s.relation.slope, again.slope, 1e-4 * Math.max(1, Math.abs(again.slope)), 'checks.json slowdown: the slope, recounted');
        eq(s.verdict, s.relation.r >= FIELD_R_MIN ? 'holds' : null, 'checks.json slowdown: the verdict recomputed');
      }
    }
    const t = C.temperature;
    if (ok(t && Array.isArray(t.points) && t.window, 'checks.json: the temperature check is published')) {
      ok(t.points.every((p) => labels.has(p.label) && finite(p.temp_window) && (p.temp_start === null || finite(p.temp_start)) && finite(p.level)), 'checks.json temperature: its points');
      ok(t.points.every(inItsSeries), 'checks.json temperature: every point names the series the registry gives its edition, or none');
      const key = (p) => `${raceOf(p)}|${p.basis}`;
      const again = withinRelation(t.points, key, (p) => p.temp_window, (p) => p.level, MIN_EDITIONS);
      if (ok(again !== null, 'checks.json temperature: the relation can be recounted')) {
        eq([t.window.editions, t.window.groups], [again.editions, again.groups], 'checks.json temperature: editions and groups recounted');
        close(t.window.r, again.r, 1e-4, 'checks.json temperature: the correlation with the race-window temperature, recounted');
        close(t.window.slope, again.slope, 1e-4, 'checks.json temperature: the slope per degree, recounted');
      }
      const start = withinRelation(t.points.filter((p) => p.temp_start !== null), key, (p) => p.temp_start, (p) => p.level, MIN_EDITIONS);
      ok((t.start === null) === (start === null) && (start === null || Math.abs(t.start.r - start.r) <= 1e-4), 'checks.json temperature: the correlation with the start temperature, recounted');
      const means = new Map();
      for (const p of t.points) { const k = key(p); if (!means.has(k)) means.set(k, []); means.get(k).push(p.level); }
      const dev = (p) => p.level - means.get(key(p)).reduce((a, b) => a + b, 0) / means.get(key(p)).length;
      eq(t.bands.map((b) => [b.temp_from, b.temp_to]), [[null, 8], [8, 12], [12, 16], [16, 20], [20, null]], 'checks.json temperature: its bands');
      for (const b of t.bands) {
        const inBand = t.points.filter((p) => p.temp_window >= (b.temp_from ?? -Infinity) && p.temp_window < (b.temp_to ?? Infinity));
        eq([b.editions, b.races], [inBand.length, new Set(inBand.map(raceOf)).size], `checks.json temperature ${b.temp_from}–${b.temp_to}: editions and races recounted`);
        if (inBand.length >= MIN_EDITIONS) close(b.mean_pct, inBand.reduce((a, p) => a + dev(p), 0) / inBand.length, 2e-3, `checks.json temperature ${b.temp_from}–${b.temp_to}: the mean against the race’s own mean`);
        else eq(b.mean_pct, null, `checks.json temperature ${b.temp_from}–${b.temp_to}: under three editions, no mean`);
      }
    }
    eq(Object.keys(C.fits || {}).sort(), ['high', 'verified', 'wider'], 'checks.json: the three other fits');
    for (const [name, f] of Object.entries(C.fits || {})) {
      ok(int(f.pairs, 1) && int(f.people, 1) && int(f.editions_fitted, 1), `checks.json fits.${name}: its counts`);
      for (const part of ['editions', 'races']) {
        const x = f[part];
        eq(x.both, x.points.length, `checks.json fits.${name}.${part}: its points`);
        const again = corr(x.points);
        ok((x.r === null) === (again === null) && (again === null || Math.abs(x.r - again) <= 1e-4), `checks.json fits.${name}.${part}: the correlation with the main fit, recounted (${x.r} vs ${again})`);
      }
      const rp = f.races.points;
      eq(f.races.same_sign, rp.filter(([a, b]) => a * b > 0).length, `checks.json fits.${name}.races: readings with the main sign`);
      if (rp.length >= MIN_EDITIONS) close(f.races.sd_of_difference, sd(rp.map(([a, b]) => b - a)), 1e-3, `checks.json fits.${name}.races: the spread of the differences`);
      const mine = raceRows.filter((r) => r.variants?.[name]).map((r) => [r.reading_pct, r.variants[name].reading_pct]);
      eq([...rp].sort((a, b) => a[0] - b[0] || a[1] - b[1]), mine.sort((a, b) => a[0] - b[0] || a[1] - b[1]), `checks.json fits.${name}.races: the same pairs as races.json`);
    }
    if (C.fits?.high) {
      const mine = editionRows.filter((e) => e.high_pct !== null).map((e) => [e.reading_pct, e.high_pct]);
      const order = (a, b) => a[0] - b[0] || a[1] - b[1];
      eq([...C.fits.high.editions.points].sort(order), mine.sort(order), 'checks.json fits.high.editions: the same pairs as editions.json');
    }
    const verified = editionRows.filter((e) => VERIFIED_TIERS.includes(e.tier));
    eq(C.beyond, { editions: editionRows.length, verified_editions: verified.length,
      over_2_pct: editionRows.filter((e) => Math.abs(e.reading_pct) > 2).length, verified_over_2_pct: verified.filter((e) => Math.abs(e.reading_pct) > 2).length,
      over_3_pct: editionRows.filter((e) => Math.abs(e.reading_pct) > 3).length, verified_over_3_pct: verified.filter((e) => Math.abs(e.reading_pct) > 3).length }, 'checks.json: the editions beyond 2% and 3%, recounted');
    if (raceRows.length >= MIN_EDITIONS && raceRows.every((r) => finite(r.year_sd_pct) && finite(r.reading_pct))) {
      eq(C.spread.races, raceRows.length, 'checks.json spread: its races');
      close(C.spread.median_year_sd_pct, median(raceRows.map((r) => r.year_sd_pct)), 1e-3, 'checks.json spread: the median year-to-year spread');
      close(C.spread.race_sd_pct, sd(raceRows.map((r) => r.reading_pct)), 1e-3, 'checks.json spread: the spread between races');
    }
    const five = raceRows.filter((r) => r.editions >= 5);
    eq(C.floor_of_five, { min_editions: 5, races: five.length, by_verdict: tally(five, 'verdict', ['faster', 'slower', 'about_the_same']), no_verdict: five.filter((r) => r.verdict === null).length }, 'checks.json: a floor of five editions, recounted');
    const plain = C.plain_mean_and_two_standard_errors;
    ok(plain && plain.points.length === raceRows.length && plain.faster + plain.slower + plain.neither === raceRows.length, 'checks.json: the plain-mean rule covers the same races');
    if (plain && plain.points.length >= MIN_EDITIONS) close(plain.r, corr(plain.points), 1e-4, 'checks.json: the plain means against the readings, recounted');
    ok(Array.isArray(C.year_levels) && C.year_levels.every((y, i) => int(y.year, 1900) && int(y.editions, 1) && (i === 0 || y.year > C.year_levels[i - 1].year) && ((y.level_pct === null) === (y.editions < MIN_EDITIONS))), 'checks.json: year levels in year order, none under three editions');
    ok(Array.isArray(C.held_for_review) && C.held_for_review.every((h) => labels.has(h.label) && inItsSeries(h) && !hasEdition(h.label, h.year) && F_TIERS.includes(h.tier) && int(h.finishes, MIN_CELL)
      && finite(h.from_median_pct) && Math.abs(h.from_median_pct) > OUTLIER_PCT), 'checks.json: an edition held for review is more than 6% from its race’s median and has no reading');
    eq(raceRows.reduce((a, r) => a + (r.held_for_review || 0), 0) <= (C.held_for_review || []).length, true, 'checks.json: the held editions cover those the races count');

    // The reviews. A review is measured, never asserted: every condition of a release is checked again here.
    const reviewOk = (v, where) => ok(v && eq(Object.keys(v).sort(), [...REVIEW_FIELDS].sort(), `${where}: the fields of its review`)
      && REVIEW_CONDITIONS.every((k) => typeof v[k] === 'boolean') && v.meets_every_condition === REVIEW_CONDITIONS.every((k) => v[k])
      && (v.official_difference_pct === null || finite(v.official_difference_pct)) && v.official_within_half_pct === (v.official_difference_pct !== null && Math.abs(v.official_difference_pct) <= OFFICIAL_TOLERANCE_PCT)
      && int(v.counted_years) && (v.field_share_pct === null ? v.counted_years_as_high === null : finite(v.field_share_pct) && int(v.counted_years_as_high))
      && v.field_share_highest === (v.field_share_pct !== null && v.counted_years >= MIN_EDITIONS && v.counted_years_as_high === 0)
      && int(v.weather_years) && (v.start_temperature_c === null ? v.weather_years_as_warm === null : finite(v.start_temperature_c) && int(v.weather_years_as_warm))
      && v.start_warmest === (v.start_temperature_c !== null && v.weather_years >= MIN_EDITIONS && v.weather_years_as_warm === 0), `${where}: its review, each condition from its own measurement`);
    for (const h of C.held_for_review || []) reviewOk(h.review, `checks.json held ${h.label} ${h.year}`);
    if (ok(Array.isArray(reviewed.releases) && Array.isArray(reviewed.exclusions) && reviewed.official_tolerance_pct === OFFICIAL_TOLERANCE_PCT, 'checks.json: the reviews are published (releases, exclusions, the tolerance)')) {
      if (pins) {
        eq(reviewed.releases.map((r) => [r.label, r.year]), REVIEWED_RELEASES, 'checks.json: the reviewed releases are this verifier’s');
        eq(reviewed.exclusions.map((x) => [x.label, x.year, x.reason]), REVIEWED_EXCLUSIONS, 'checks.json: the reviewed exclusions are this verifier’s');
      }
      for (const r of reviewed.releases) {
        const where = `checks.json reviewed release ${r.label} ${r.year}`;
        const row = E.races?.[r.label]?.[String(r.year)];
        ok(labels.has(r.label) && inItsSeries(r) && typeof r.applies === 'boolean', `${where}: a label, a year, its series`);
        if (r.applies) {
          eq(Object.keys(r).sort(), ['applies', 'from_median_pct', 'label', 'review', 'reviewed_on', 'year', ...(r.series === undefined ? [] : ['series'])].sort(), `${where}: its fields`);
          ok(row !== undefined && row.reviewed_release === true && row.tier === 'stamped', `${where}: the edition has a reading, carries the flag and is stamped`);
          ok(finite(r.from_median_pct) && r.from_median_pct > OUTLIER_PCT, `${where}: the screen held it, on the slow side`);
          if (reviewOk(r.review, where)) ok(r.review.meets_every_condition === true, `${where}: every condition of its release holds`);
          // the whole field again, from the cohort's records: its share, and no counted year of the race as high
          if (fromCohort && r.review) {
            const mine = fromCohort.editions.get(`${r.label}|${r.year}`);
            const race = [...fromCohort.editions.entries()].filter(([key]) => { const [city, year] = [key.slice(0, key.lastIndexOf('|')), Number(key.slice(key.lastIndexOf('|') + 1))]; return city === r.label && (seriesOf(city, year) ?? null) === (r.series ?? null); });
            if (ok(mine !== undefined, `${where}: a counted edition of the cohort`)) {
              close(r.review.field_share_pct, 100 * mine.slow / mine.eligible, 0.005, `${where}: its whole-field share against the cohort’s records`);
              eq([race.length, race.filter(([key, v]) => key !== `${r.label}|${r.year}` && v.slow / v.eligible >= mine.slow / mine.eligible).length], [r.review.counted_years, 0],
                `${where}: the counted years of its race, and none with a share as high, against the cohort’s records`);
            }
          }
          // the start temperature against the published points of the same race
          const points = (C.temperature?.points || []).filter((p) => raceOf(p) === raceOf(r));
          const own = points.find((p) => p.year === r.year);
          ok(own !== undefined && r.review && own.temp_start !== null && Math.abs(own.temp_start - r.review.start_temperature_c) <= 0.005
            && points.every((p) => p.year === r.year || p.temp_start === null || p.temp_start < own.temp_start), `${where}: its start temperature is the published point’s, and no point of its race is as warm`);
        } else {
          eq(Object.keys(r).sort(), ['applies', 'label', 'reviewed_on', 'year', ...(r.series === undefined ? [] : ['series'])].sort(), `${where}: its fields when the screen does not hold it`);
          ok(row === undefined || row.reviewed_release === undefined, `${where}: no flag on an edition the screen does not hold`);
        }
      }
      for (const x of reviewed.exclusions) {
        const where = `checks.json reviewed exclusion ${x.label} ${x.year}`;
        eq(Object.keys(x).sort(), ['label', 'quoted_note', 'reason', 'reviewed_on', 'year', ...(x.series === undefined ? [] : ['series'])].sort(), `${where}: its fields`);
        ok(labels.has(x.label) && inItsSeries(x) && typeof x.quoted_note === 'string' && x.quoted_note.length > 0, `${where}: a label, a year, its series and the producer’s sentence`);
        ok(!hasEdition(x.label, x.year) && ![...(C.temperature?.points || []), ...(C.slowdown?.points || []), ...(C.held_for_review || [])].some((p) => p.label === x.label && p.year === x.year),
          `${where}: an excluded edition has no reading and is in no check`);
      }
      eq([...releasedKeys].sort(), editionRows.filter((e) => e.reviewed_release !== undefined).map((e) => `${e.label}|${e.year}`).sort(), 'checks.json: the released editions are exactly the rows that carry the flag');
    }
  }

  // ---------- 7. bests.json: recorded bests and steps ----------
  {
    eq([B.margin, B.min_results], [BESTS_MARGIN, MIN_CELL], 'bests.json: its margin and floor');
    const variantShare = (v, k, n) => (v === null ? null : v[k] / v[n]);
    const attempts = B.by_recorded_attempt || [];
    eq(attempts.map((r) => r.recorded_attempt), attempts.map((_, i) => i + 2), 'bests.json: recorded attempts from the second, none skipped');
    attempts.forEach((r, i) => {
      const where = `bests.json recorded attempt ${r.recorded_attempt}`;
      ok(int(r.results, MIN_CELL) && int(r.recorded_bests) && r.recorded_bests <= r.results, `${where}: ${r.results} results, under the floor`);
      close(r.share, r.recorded_bests / r.results, 1e-9, `${where}: the share from its counts`);
      close(r.shuffled_share, 1 / r.recorded_attempt, 1e-9, `${where}: one in ${r.recorded_attempt}`);
      eq(Object.keys(r.variants).sort(), ['complete', 'high', 'verified'], `${where}: its variants`);
      for (const [name, v] of Object.entries(r.variants)) ok(v === null || (int(v.results, MIN_CELL) && int(v.recorded_bests) && v.recorded_bests <= v.results), `${where}: the ${name} variant under the floor`);
      eq(r.verdict, shareVerdict(r.recorded_bests, r.results, 1 / r.recorded_attempt, Object.values(r.variants).map((v) => variantShare(v, 'recorded_bests', 'results'))), `${where}: the verdict recomputed`);
      if (i > 0) ok(r.results <= attempts[i - 1].results, `${where}: no more results than the attempt before`);
    });
    const years = B.by_years_since_previous_recorded_best || [];
    eq(years.map((r) => [r.years, r.or_more]), years.map((_, i) => [i + 1, i === years.length - 1]), 'bests.json: years since the previous recorded best from one, the last bin open');
    const VARIANT_NAMES = ['complete', 'high', 'verified'];
    const countsOk = (v) => v === null || (int(v.results, MIN_CELL) && int(v.recorded_bests) && v.recorded_bests <= v.results);
    for (const r of years) {
      ok(int(r.results, MIN_CELL) && int(r.recorded_bests) && r.recorded_bests <= r.results, `bests.json ${r.years} years since: under the floor`);
      close(r.share, r.recorded_bests / r.results, 1e-9, `bests.json ${r.years} years since: the share`);
      ok(JSON.stringify(Object.keys(r.variants || {}).sort()) === JSON.stringify(VARIANT_NAMES) && Object.values(r.variants).every(countsOk), `bests.json ${r.years} years since: a variant under the floor`);
    }
    const size = B.new_recorded_best_size || {};
    ok(int(size.recorded_bests, MIN_CELL) && size.q25_pct <= size.median_pct && size.median_pct <= size.q75_pct && size.q25_minutes <= size.median_minutes && size.median_minutes <= size.q75_minutes
      && size.q25_pct > 0 && int(size.under_one_minute) && size.under_one_minute <= size.recorded_bests, 'bests.json: the size of a new recorded best');
    ok(JSON.stringify(Object.keys(size.variants || {}).sort()) === JSON.stringify(VARIANT_NAMES)
      && Object.values(size.variants).every((v) => v === null || (int(v.recorded_bests, MIN_CELL) && finite(v.median_pct) && v.median_pct > 0 && finite(v.median_minutes) && v.median_minutes > 0)),
    'bests.json: the size of a new recorded best on each variant, none under the floor');
    const cohort = B.cohort || {};
    eq(size.recorded_bests, cohort.recorded_bests, 'bests.json: every new recorded best is sized');
    ok(attempts.reduce((a, r) => a + r.recorded_bests, 0) <= cohort.recorded_bests && attempts.reduce((a, r) => a + r.results, 0) <= cohort.results_with_an_earlier_recorded_marathon, 'bests.json: the attempts within the cohort');
    eq(attempts[0]?.results, cohort.people_with_two_or_more, 'bests.json: one second recorded marathon per runner with two or more');
    eq(Object.values(cohort.tiers || {}).reduce((a, b) => a + b, 0), cohort.results_with_an_earlier_recorded_marathon, 'bests.json: the tier mix adds up');
    eq(Object.keys(cohort.tiers || {}).sort(), [...F_TIERS].sort(), 'bests.json: the tiers of the finish-time universe');
    const steps = B.steps?.by_step || [];
    eq(B.steps?.max_years_apart, 2, 'bests.json steps: at most two years apart');
    eq(steps.map((r) => r.from_recorded_attempt), steps.map((_, i) => i + 1), 'bests.json: steps from the first recorded marathon, none skipped');
    const stepOk = (r, where) => ok(int(r.pairs, MIN_CELL) && int(r.faster) && r.faster <= r.pairs && r.q25_pct <= r.median_pct && r.median_pct <= r.q75_pct, `${where}: its pairs and quartiles`);
    steps.forEach((r, i) => {
      const where = `bests.json step from recorded attempt ${r.from_recorded_attempt}`;
      stepOk(r, where);
      close(r.share_faster, r.faster / r.pairs, 1e-9, `${where}: the share faster`);
      for (const [name, v] of Object.entries(r.variants)) ok(v === null || stepOk(v, `${where} (${name})`), `${where}: the ${name} variant`);
      eq(r.verdict, shareVerdict(r.faster, r.pairs, 0.5, Object.values(r.variants).map((v) => variantShare(v, 'faster', 'pairs'))), `${where}: the verdict recomputed`);
      if (attempts[i]) ok(r.pairs <= attempts[i].results, `${where}: no more pairs than results of the later attempt`);
    });
    const stepVariants = (r, where) => ok(JSON.stringify(Object.keys(r.variants || {}).sort()) === JSON.stringify(VARIANT_NAMES)
      && Object.entries(r.variants).every(([name, v]) => v === null || stepOk(v, `${where} (${name})`)), `${where}: its variants, none under the floor`);
    const any = B.steps?.first_recorded_to_second_any_years_apart || {};
    ok(stepOk(any, 'bests.json first recorded to second, any years apart') && any.pairs >= (steps[0]?.pairs ?? Infinity) && Math.abs(any.share_faster - any.faster / any.pairs) <= 1e-9, 'bests.json: the first step over any years apart holds the two-year pairs');
    stepVariants(any, 'bests.json first recorded to second, any years apart');
    eq(any.pairs, attempts[0]?.results, 'bests.json: one first-to-second pair per second recorded marathon');
    const bands = B.steps?.first_recorded_to_second_by_mean_finish || [];
    ok(bands.length > 0 && bands.every((b, i) => stepOk(b, `bests.json mean-finish band ${i}`) && Math.abs(b.share_faster - b.faster / b.pairs) <= 1e-9 && (i === 0 || b.mean_finish_from_s === bands[i - 1].mean_finish_to_s)), 'bests.json: the bands of the mean finish are contiguous');
    ok(bands.reduce((a, b) => a + b.pairs, 0) <= (steps[0]?.pairs ?? 0), 'bests.json: the bands hold no more than the first step');
    bands.forEach((b, i) => stepVariants(b, `bests.json mean-finish band ${i}`));
    ok(!/"(?:first|second)_finish_(?:from|to)_s"/.test(raw['bests.json']), 'bests.json: no banding by the first or the second finish alone');
  }

  // ---------- 8. age.json ----------
  {
    eq([A.agree_pct, A.min_pairs, A.years_apart, A.age_range], [AGE_AGREE_PCT, MIN_CELL, [1, 3], [18, 85]], 'age.json: its margin, floor and ranges');
    const bands = A.bands || [];
    ok(bands.length > 0 && bands.every((b, i) => i === 0 || b.age_from === bands[i - 1].age_to + 1), 'age.json: age bands in order, none skipped');
    for (const b of bands) {
      const where = `age.json ${b.age_from}–${b.age_to}`;
      ok(int(b.pairs, MIN_CELL) && finite(b.median_pct_per_year) && int(b.slower) && b.slower <= b.pairs, `${where}: ${b.pairs} pairs, under the floor`);
      const part = (v, max) => v === null || (int(v.pairs, MIN_CELL) && v.pairs <= max && finite(v.median_pct_per_year));
      ok(part(b.same_race, b.pairs) && part(b.verified, b.pairs) && part(b.high, b.pairs) && part(b.by_sex.F, b.pairs) && part(b.by_sex.M, b.pairs), `${where}: a variant or a sex under the floor`);
      ok(int(b.all_pairs.pairs, b.pairs) && finite(b.all_pairs.median_pct_per_year), `${where}: every pair, the first recorded steps included`);
      if (b.by_sex.F && b.by_sex.M) eq(b.by_sex.F.pairs + b.by_sex.M.pairs, b.pairs, `${where}: the two recorded sexes add up`);
      for (const s of ['F', 'M']) ok(b.cross_section[s] === null || (int(b.cross_section[s].results, MIN_CELL) && finite(b.cross_section[s].pct_per_year)), `${where}: the cross-section (${s}) under the floor`);
      const agree = [b.same_race, b.verified, b.high].every((v) => v !== null && Math.abs(v.median_pct_per_year - b.median_pct_per_year) <= AGE_AGREE_PCT + 1e-9);
      eq(b.verdict, agree ? 'stated' : null, `${where}: the verdict recomputed`);
    }
    const cohort = A.cohort || {};
    ok(bands.reduce((a, b) => a + b.pairs, 0) <= cohort.pairs_from_the_third_recorded_marathon && cohort.pairs_from_the_third_recorded_marathon <= cohort.pairs, 'age.json: the bands within the cohort');
    eq(Object.values(cohort.tiers || {}).reduce((a, b) => a + b, 0), cohort.pairs_from_the_third_recorded_marathon, 'age.json: the tier mix adds up');
    const sv = A.survivorship;
    ok(sv === null || (int(sv.seen_again.pairs, MIN_CELL) && int(sv.not_seen_again.pairs, MIN_CELL) && finite(sv.seen_again.median_pct_per_year) && finite(sv.not_seen_again.median_pct_per_year)), 'age.json: the survivorship check under the floor');
  }

  // ---------- 9. return.json ----------
  if (back) {
    eq([back.years, back.within_years, back.band_seconds, back.min_each_side], [[2010, 2019], 2, 600, MIN_MATCH_SIDE], 'return.json: its years, window and cell floor');
    const part = (x, where) => ok(int(x.cells, 1) && int(x.editions, MIN_EDITIONS) && int(x.with_slowdown.finishes, MIN_CELL) && int(x.with_slowdown.seen_again) && x.with_slowdown.seen_again <= x.with_slowdown.finishes
      && Math.abs(x.with_slowdown.share - x.with_slowdown.seen_again / x.with_slowdown.finishes) <= 1e-9 && x.matched_without.share >= 0 && x.matched_without.share <= 1
      && int(x.matched_without.finishes, MIN_MATCH_SIDE * x.cells) && x.with_slowdown.finishes >= MIN_MATCH_SIDE * x.cells
      && Math.abs(x.difference_points - 100 * (x.with_slowdown.share - x.matched_without.share)) <= 1e-3, `${where}: floors, shares and the difference`);
    part(back, 'return.json');
    ok(back.difference_lo_points <= back.difference_points && back.difference_points <= back.difference_hi_points, 'return.json: the difference inside its interval');
    ok(back.high === null || part(back.high, 'return.json high links'), 'return.json: the high-links variant');
    ok(back.verified === null || part(back.verified, 'return.json verified tiers'), 'return.json: the verified-tiers variant');
    const others = [back.verified, back.high].filter((v) => v !== null).map((v) => v.difference_points);
    eq(back.verdict, back.difference_hi_points < 0 && others.every((v) => v < 0) ? 'less_often' : back.difference_lo_points > 0 && others.every((v) => v > 0) ? 'more_often' : null, 'return.json: the verdict recomputed');
    ok(Array.isArray(back.by_finish) && back.by_finish.every((b) => part(b, `return.json finish band from ${b.finish_from_s}`)) && back.by_finish.reduce((a, b) => a + b.with_slowdown.finishes, 0) <= back.with_slowdown.finishes, 'return.json: the finish bands within the whole');
    eq(Object.values(back.tiers).reduce((a, b) => a + b, 0), back.editions, 'return.json: the tier mix adds up');
    ok(back.unmatched.with_slowdown.finishes >= back.with_slowdown.finishes && back.unmatched.without.finishes >= back.matched_without.finishes, 'return.json: the matched cells within the unmatched counts');
  }

  // ---------- 9b. recorded_again.json: who is recorded again ----------
  const again = files['recorded_again.json'] || null;
  if (again) {
    eq(Object.keys(again).sort(), ['age_cohort', 'band_seconds', 'bootstrap_draws', 'by_age_band', 'by_finish', 'by_finish_band', 'cohort', 'family', 'file', 'margin_points', 'min_editions',
      'min_finishes', 'min_others', 'schema_version', 'within_years', 'years'], 'recorded_again.json: its fields (and no table by sex: the sexes are not compared, the contract says why)');
    eq([again.years, again.within_years, again.band_seconds, again.margin_points, again.min_finishes, again.min_editions, again.min_others],
      [[2010, 2019], 2, 600, AGAIN_MARGIN_POINTS, MIN_CELL, MIN_EDITIONS, AGAIN_MIN_OTHERS], 'recorded_again.json: its years, window, margin and floors');
    const whole = (x, where) => ok(x && int(x.finishes, MIN_CELL) && int(x.recorded_again) && x.recorded_again <= x.finishes && int(x.editions, MIN_EDITIONS)
      && Math.abs(x.share - x.recorded_again / x.finishes) <= 1e-9, `${where}: its counts and its share`);
    whole(again.cohort, 'recorded_again.json cohort');
    // the finishes are the matched comparison's before matching: the two files must count the same finishes
    if (ok(back !== null, 'recorded_again.json stands beside return.json')) {
      eq([again.cohort.finishes, again.cohort.recorded_again], [back.unmatched.with_slowdown.finishes + back.unmatched.without.finishes,
        back.unmatched.with_slowdown.seen_again + back.unmatched.without.seen_again], 'recorded_again.json cohort: the unmatched finishes of return.json, and those seen again');
    }
    ok(again.age_cohort && int(again.age_cohort.finishes) && again.age_cohort.finishes <= again.cohort.finishes && int(again.age_cohort.recorded_again)
      && again.age_cohort.recorded_again <= Math.min(again.age_cohort.finishes, again.cohort.recorded_again), 'recorded_again.json: the finishes with an age of their own, within the cohort');
    const tables = [['by_finish_band', AGAIN_FINISH_BANDS, ['finish_from_s', 'finish_to_s'], again.cohort], ['by_finish', AGAIN_FINISH_GROUPS, ['finish_from_s', 'finish_to_s'], again.cohort],
      ['by_age_band', AGAIN_AGE_BANDS, ['age_from', 'age_to'], again.age_cohort]];
    const rowFields = ['all_finishes', 'difference_points', 'editions', 'expected_share', 'finishes', 'hi_points', 'lo_points', 'recorded_again', 'share', 'verdict', ...AGAIN_VARIANTS];
    for (const [name, bands, [from, to], cohort] of tables) {
      const rows = again[name];
      if (!ok(Array.isArray(rows), `recorded_again.json ${name}: a list of rows`)) continue;
      const places = rows.map((r) => bands.findIndex(([a, b]) => a === r[from] && b === r[to]));
      ok(places.every((i, k) => i >= 0 && (k === 0 || i > places[k - 1])), `recorded_again.json ${name}: its rows are the frozen bands, in order, none twice`);
      ok(rows.reduce((a, r) => a + r.finishes, 0) <= cohort.finishes && rows.reduce((a, r) => a + r.recorded_again, 0) <= cohort.recorded_again, `recorded_again.json ${name}: the rows within the finishes they are cut from`);
      for (const r of rows) {
        const where = `recorded_again.json ${name} ${r[from] ?? 'under'}–${r[to] ?? 'over'}`;
        if (!eq(Object.keys(r).sort(), [...rowFields, from, to].sort(), `${where}: its fields`)) continue;
        ok(int(r.finishes, MIN_CELL) && int(r.editions, MIN_EDITIONS), `${where}: ${r.finishes} finishes in ${r.editions} editions, under a floor`);
        ok(int(r.recorded_again) && r.recorded_again <= r.finishes && Math.abs(r.share - r.recorded_again / r.finishes) <= 1e-9, `${where}: the share from its counts`);
        ok(int(r.all_finishes) && r.all_finishes >= r.finishes, `${where}: the linked finishes within every finish of the band in the same editions`);
        ok(finite(r.expected_share) && r.expected_share >= 0 && r.expected_share <= 1, `${where}: the share of the other finishes of the same editions`);
        close(r.difference_points, 100 * (r.share - r.expected_share), 1e-3, `${where}: the difference from the two shares`);
        ok([r.lo_points, r.hi_points].every(finite) && r.lo_points <= r.difference_points && r.difference_points <= r.hi_points, `${where}: the difference inside its interval`);
        for (const variant of AGAIN_VARIANTS) {
          const v = r[variant];
          ok(v === null || (eq(Object.keys(v).sort(), ['difference_points', 'editions', 'finishes'], `${where} ${variant}: its fields`) && int(v.finishes, MIN_CELL) && v.finishes <= r.finishes
            && int(v.editions, MIN_EDITIONS) && finite(v.difference_points)), `${where}: the ${variant} variant rests on 100 finishes and 3 editions, within the row`);
        }
        ok(r.same_race === null || (r.same_race.finishes === r.finishes && r.same_race.editions === r.editions), `${where}: the same-race variant is on the row’s own finishes`);
        ok(r.men === null || r.women === null || r.men.finishes + r.women.finishes <= r.finishes, `${where}: men and women within the row`);
        eq(r.verdict, againVerdict(r), `${where}: the verdict recomputed`);
      }
    }
    ok(tables.some(([name]) => (again[name] || []).length > 0), 'recorded_again.json holds a row');
  }

  // ---------- 10. The manifest's counts against the files ----------
  {
    const c = manifest.cohort || {};
    eq(c.editions, E.summary, 'manifest: the edition summary is the file’s');
    eq(c.races, R.summary, 'manifest: the race summary is the file’s');
    eq(c.bests, { results_with_an_earlier_recorded_marathon: B.cohort.results_with_an_earlier_recorded_marathon, people_with_two_or_more: B.cohort.people_with_two_or_more, recorded_bests: B.cohort.recorded_bests }, 'manifest: the recorded-bests counts are the file’s');
    eq(c.age, { people_with_an_exact_birth_year: A.cohort.people_with_an_exact_birth_year, pairs: A.cohort.pairs, pairs_from_the_third_recorded_marathon: A.cohort.pairs_from_the_third_recorded_marathon }, 'manifest: the age counts are the file’s');
    eq(c.return, back ? { cells: back.cells, editions: back.editions, finishes_with_slowdown: back.with_slowdown.finishes } : null, 'manifest: the return counts are the file’s');
    eq(c.recorded_again ?? null, again ? { finishes: again.cohort.finishes, recorded_again: again.cohort.recorded_again, editions: again.cohort.editions,
      rows: { by_finish_band: again.by_finish_band.length, by_finish: again.by_finish.length, by_age_band: again.by_age_band.length } } : null, 'manifest: the recorded-again counts are the file’s');
    const u = c.universe || {};
    ok(u.F && u.verified && u.wider && u.verified.editions <= u.F.editions && u.F.editions <= u.wider.editions && u.F.editions <= u.editions_with_rows, 'manifest: verified within F within the wider set');
    ok(int(u.linked_runners, 1) && u.linked_runners <= u.keys_before_the_screens && u.keyed_records <= u.keyed_records_before_the_screens && u.F && u.F.people <= u.linked_runners
      && u.F.kept_results <= u.keyed_records, 'manifest: the kept results within the keyed records, the linked runners within the keys the screens saw');
    ok(u.F && Object.keys(u.F.editions_by_tier).every((t) => F_TIERS.includes(t)) && Object.values(u.F.editions_by_tier).reduce((a, b) => a + b, 0) === u.F.editions, 'manifest: F holds stamped, weaker-source and partial editions only');
    ok(u.F && c.fit && c.fit.editions_fitted <= u.F.editions && E.summary.editions + c.fit.held_for_review <= c.fit.editions_fitted, 'manifest: the readings within the fitted editions within F');
    eq(c.fit?.held_for_review, (C.held_for_review || []).length, 'manifest: the held editions are those checks.json lists');
    eq([c.fit?.released_by_review, c.fit?.excluded_by_review], [releasedKeys.size, (reviewed.exclusions || []).length], 'manifest: the editions released and excluded by review are those checks.json lists');
    eq(c.fit?.bootstrap_draws, manifest.definitions?.bootstrap_draws, 'manifest: the bootstrap draws of the fit');
    if (policy) {
      eq(u.counted?.editions, policy.counted.length, 'manifest: the counted editions are the policy’s');
      eq(u.editions_with_rows, policy.expected.editions_with_rows, 'manifest: the editions with rows are the policy’s');
      // The counted cohort is the site's own (build_pacing.prepare). The release's published edition-policy list states the
      // same cohort and the same adapted input, and so does the runner lookup once it is rebuilt on the release.
      const listed = fs.existsSync(rel('public/data/edition-policy.json')) ? JSON.parse(read('public/data/edition-policy.json')) : null;
      if (ok(listed !== null && listed.release_tag === manifest.release_tag, 'public/data/edition-policy.json is the adopted release’s list')) {
        eq([listed.input_manifest_sha256, listed.cohort?.eligible, listed.editions_counted, listed.editions_with_records],
          [manifest.input?.manifest_sha256, u.counted?.eligible_finishes, u.counted?.editions, u.editions_with_rows], 'manifest: the adapted input, the counted finishes and the edition counts are the published edition-policy list’s');
      }
      // The cohort manifest carries the series of an edition too (null where the label has none): the two must agree.
      if (fromCohort) {
        const differ = editionRows.filter((e) => fromCohort.rows.has(`${e.label}|${e.year}`) && (fromCohort.rows.get(`${e.label}|${e.year}`).series ?? null) !== (e.series ?? null));
        ok(differ.length === 0, `the series of ${differ.length} edition rows differ from the marathon cohort manifest’s (first: ${differ[0]?.label} ${differ[0]?.year})`);
        const noted = [...fromCohort.rows.values()].filter((e) => (e.series ?? null) !== (seriesOf(e.city, e.year) ?? null));
        ok(noted.length === 0, `the series of ${noted.length} cohort editions differ from the registry’s note as this verifier reads it (first: ${noted[0]?.city} ${noted[0]?.year})`);
      }
      // And the same three numbers counted again from the marathon cohort's records.
      if (fromCohort) eq([u.counted?.editions, u.counted?.eligible_finishes, u.counted?.sustained_slowdowns], [fromCohort.editions.size, fromCohort.eligible, fromCohort.slow], 'manifest: the counted editions, finishes and sustained slowdowns against the marathon cohort’s records');
      const runners = JSON.parse(read('public/data/runners/manifest.json'));
      const lookupEligible = runners.eligible_records ?? runners.cohort?.eligible_records;   // the second form is the lookup's next layout
      if (runners.release_tag === manifest.release_tag && int(lookupEligible)) eq(u.counted.eligible_finishes, lookupEligible, 'manifest: the counted finishes are the runner lookup’s eligible records');
      else notes.push(`the counted finishes (${u.counted?.eligible_finishes}) are not compared with the runner lookup (${runners.release_tag})`);
    }
  }
  return { problems, checks, notes };
}

// ---------- 9. The built page on fast and slow years, against editions.json ----------
const YEARS_PAGE = path.join(ROOT, 'out/stories/fast-and-slow-years.html');
function yearsPage(html, editions) {
  const problems = [];
  let checks = 0;
  const same = (got, want, what) => { checks++; if (got !== want) problems.push(`${what}: "${got}", not "${want}"`); };
  const text = (s) => (s ?? '').replace(/<!--[\s\S]*?-->|<[^>]+>/g, '').replace(/&nbsp;|\u00a0/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\u2060/g, '').replace(/\s+/g, ' ').trim();
  const signed = (v) => { const s = Math.abs(v).toFixed(1); return `${Number(s) === 0 ? '' : v > 0 ? '+' : '−'}${s}%`; };
  const NAMES = { slow: 'Slow year', fast: 'Fast year', usual: 'Usual year' };
  const all = Object.values(editions.races).flatMap((y) => Object.values(y)), n = (v) => all.filter((r) => r.verdict === v).length;
  // 2026-12-24: the marathon keyed "Washington" is shown as the Marine Corps Marathon (the owner's decision of that day): the lists sort
  // by the name shown, the table prints it, and the keys stay in data-race.
  const labels = Object.keys(editions.races).sort((a, b) => RACES.display(a).localeCompare(RACES.display(b), 'en'));
  const wanted = [], tableRows = [];
  let open = null;
  for (const label of labels) {
    const chip = Object.entries(editions.races[label]).filter(([, r]) => r.basis === 'chip_or_net').sort((a, b) => a[0] - b[0]);
    const read = chip.filter(([, r]) => r.verdict);
    if (!read.length) continue;
    const [year, row] = read.reduce((a, b) => (b[1].reading_pct > a[1].reading_pct ? b : a));
    const pct = Math.abs(row.reading_pct).toFixed(1), min = Math.round(Number(pct) * 2.4);   // the printed percent of 240 minutes
    const words = Number(pct) === 0 ? 'Level with its other years' : `${pct}% ${row.reading_pct > 0 ? 'slower' : 'faster'} than its other years, ${min ? `about ${min} min` : 'under 1 min'} on a 4:00 marathon`;
    wanted.push({ label, open: `${year}: ${NAMES[row.verdict]}, ${words}`, close: chip.length - read.length });
    if (!open || Object.keys(editions.races[label]).length > open.size) open = { label, year, pct, min, size: Object.keys(editions.races[label]).length };
    for (const [y, r] of read) tableRows.push([RACES.short(label), y, signed(r.reading_pct), `${signed(r.lo_pct)} to ${signed(r.hi_pct)}`, NAMES[r.verdict]].join('|'));
  }
  // Under a failed guard the page states no year and no share (scripts/nuggets/linked.cjs recounts the guards): the
  // headline is then the story's plain title and only the strips and the table are read here.
  const h1 = text(/<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(html)?.[1]);
  if (h1 !== 'Fast years and slow years') {
    same(h1, `${open.label} ${open.year} was a slow year.`, 'the headline');
    same(text(/<p class="reading-dek">([\s\S]*?)<\/p>/.exec(html)?.[1]), `Runners whose records are linked by name finished ${open.pct}% slower than in ${open.label}’s other years: about ${open.min} minutes on a 4:00 marathon.`, 'the sentence');
  }
  const line = text(/<p class="linked-count">([\s\S]*?)<\/p>/.exec(html)?.[1]);
  if (line.includes('%')) same(line, `Across every race, ${n('fast') + n('slow')} of the ${all.length} years compared (${Math.round(100 * (n('fast') + n('slow')) / all.length)}%) were fast or slow; ${n('usual')} were usual and ${n(null)} too close to call.`, 'the count under the chart');
  const picker = html.slice(html.indexOf('class="linked-picker"'), html.indexOf('class="linked-count"'));
  const panels = picker.split(/(?=<div data-race=")/).slice(1);
  same(panels.length, wanted.length, 'the races of the picker');
  wanted.forEach((w, i) => {
    const panel = panels[i] ?? '';
    same(text(/data-race="([^"]*)"/.exec(panel)?.[1]), w.label, `panel ${i + 1}`);
    same(text(/aria-valuetext="([^"]*)"/.exec(panel)?.[1]), w.open, `${w.label}: the year its strip opens on`);
    same((panel.match(/class="m-stub"/g) || []).length, w.close, `${w.label}: its years too close to call`);
  });
  const table = html.slice(html.indexOf('id="fy-years"'));
  const rows = [...table.slice(0, table.indexOf('</table>')).matchAll(/<tr>(<th scope="row"[\s\S]*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => text(c[1])).join('|'));
  same(rows.length, tableRows.length, 'the rows of the table');
  tableRows.forEach((want, i) => same(rows[i], want, `table row ${i + 1}`));
  return { problems, checks };
}

// ---------- 10. The built page on races against races: its table, against races.json (December 25, 2026) ----------
const RACES_PAGE = path.join(ROOT, 'out/stories/race-to-race.html');
function racesPage(html, races) {
  const problems = [];
  let checks = 0;
  const same = (got, want, what) => { checks++; if (got !== want) problems.push(`${what}: "${got}", not "${want}"`); };
  const text = (s) => (s ?? '').replace(/<!--[\s\S]*?-->|<[^>]+>/g, '').replace(/&nbsp;|\u00a0/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\u2060/g, '').replace(/\s+/g, ' ').trim();
  const signed = (v) => { const s = Math.abs(v).toFixed(1); return `${Number(s) === 0 ? '' : v > 0 ? '+' : '−'}${s}%`; };
  // An end that is not zero never reads as zero: the verdict beside it can rest on its side of zero.
  const end = (v) => (Number(Math.abs(v).toFixed(1)) !== 0 || v === 0 ? signed(v) : v < 0 ? 'just below 0' : 'just above 0');
  const NAMES = { faster: 'Faster', slower: 'Slower', about_the_same: 'About the same' };
  const all = Object.entries(races.races).map(([label, row]) => ({ label, series: '', row }));
  for (const [label, named] of Object.entries(races.series ?? {})) for (const [series, row] of Object.entries(named)) all.push({ label, series, row });
  all.sort((a, b) => RACES.display(a.label).localeCompare(RACES.display(b.label), 'en') || a.series.localeCompare(b.series, 'en'));
  const wanted = all.map(({ label, series, row: r }) => [series ? `${label} · ${series}, ${r.years[0]}–${r.years[1]}` : RACES.short(label), r.verdict ? signed(r.reading_pct) : '—',
    `${end(r.lo_pct)} to ${end(r.hi_pct)}`, r.verdict ? NAMES[r.verdict] : 'No reading', String(r.editions), r.finishes.toLocaleString('en-US')].join('|'));
  const table = html.slice(html.indexOf('id="rr-races"'));
  const rows = [...table.slice(0, table.indexOf('</table>')).matchAll(/<tr>(<th scope="row"[\s\S]*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => text(c[1])).join('|'));
  same(rows.length, wanted.length, 'the rows of the table');
  wanted.forEach((want, i) => same(rows[i], want, `table row ${i + 1}`));
  return { problems, checks };
}

// ---------- The self-test: the verifier must refuse each broken copy ----------
function selfTest() {
  const base = verify(opt.data);
  if (base.problems.length) throw new Error(`self-test needs a family that passes first (${base.problems.length} problems)`);
  const E0 = JSON.parse(fs.readFileSync(path.join(opt.data, 'editions.json'), 'utf8'));
  const mutations = [
    ['an edition under the floor of finishes', 'editions.json', (d) => { const row = Object.values(Object.values(d.races)[0])[0]; row.finishes = 99; }],
    ['a verdict the numbers do not carry', 'editions.json', (d) => { const row = Object.values(d.races).flatMap((y) => Object.values(y)).find((r) => r.verdict === null || r.verdict === 'usual'); row.verdict = 'slow'; }],
    ['a rank field', 'races.json', (d) => { Object.values(d.races)[0].rank = 1; }],
    ['a race verdict the numbers do not carry', 'races.json', (d) => { const r = Object.values(d.races).find((x) => x.verdict !== 'faster'); r.verdict = 'faster'; }],
    ['a race interval narrower than Student’s t', 'races.json', (d) => { const r = Object.values(d.races)[0]; r.lo_pct = r.reading_pct - 0.01; r.hi_pct = r.reading_pct + 0.01; }],
    ['a race reading on two editions', 'races.json', (d) => { Object.values(d.races)[0].editions = 2; }],
    ['a person id', 'races.json', (d) => { Object.values(d.races)[0].note = 'p51_6a939b600f1cf575'; }],
    ['a label that is not in the registry', 'races.json', (d) => { d.races['No Such Race Anywhere'] = Object.values(d.races)[0]; }],
    ['a best without "recorded"', 'bests.json', (d) => { d.best_share = 0.5; }],
    ['an attempt under the floor', 'bests.json', (d) => { const r = d.by_recorded_attempt[d.by_recorded_attempt.length - 1]; r.results = 99; r.recorded_bests = Math.min(r.recorded_bests, 99); }],
    ['a share that is not its counts', 'bests.json', (d) => { d.by_recorded_attempt[0].share += 0.01; }],
    ['an age band under the floor', 'age.json', (d) => { d.bands[0].pairs = 99; }],
    ['an age verdict without agreement', 'age.json', (d) => { const b = d.bands[0]; b.verdict = 'stated'; b.same_race = null; }],
    ['a whole-field correlation that is not its points', 'checks.json', (d) => { d.slowdown.relation.r = 0.99; }],
    ['a banned word in a string', 'checks.json', (d) => { d.temperature.note = 'the heat cost five percent'; }],
    ['the flag of a reviewed release on an edition no review released', 'editions.json', (d) => { const row = Object.values(d.races).flatMap((y) => Object.values(y)).find((r) => r.reviewed_release === undefined); row.reviewed_release = true; }],
    ['a reviewed release whose condition fails', 'checks.json', (d) => { const r = d.reviewed.releases.find((x) => x.applies); if (r) { r.review.start_warmest = false; r.review.weather_years_as_warm = 1; r.review.meets_every_condition = false; } else d.reviewed.releases.push({ label: 'Berlin', year: 2025, applies: true, reviewed_on: '2026-11-14' }); }],
    ['a reading for an edition a review excluded', 'checks.json', (d) => { const label = Object.keys(E0.races)[0]; d.reviewed.exclusions.push({ label, year: Number(Object.keys(E0.races[label])[0]), reason: 'another_course', quoted_note: 'run on a loop', reviewed_on: '2026-11-14' }); }],
    ['a series on a label the registry gives none', 'editions.json', (d) => { Object.values(Object.values(d.races)[0])[0].series = 'Spring Marathon'; }],
    ['a sustained-slowdown count that is not the cohort’s', 'checks.json', (d) => { const p = d.slowdown.points[0]; p.slow += p.slow < p.eligible ? 1 : -1; }],
    ['an identity file that is not the cohort’s', 'manifest.json', (d) => { d.identity.sha256 = d.identity.sha256.replace(/^./, (c) => (c === '0' ? '1' : '0')); }],
    ['a counted total that is not the cohort’s', 'manifest.json', (d) => { d.cohort.universe.counted.sustained_slowdowns += 1; }],
  ];
  if (fs.existsSync(path.join(opt.data, 'recorded_again.json'))) {
    const firstRow = (d) => ['by_finish', 'by_finish_band', 'by_age_band'].map((name) => d[name]).find((rows) => rows.length)[0];
    mutations.push(
      ['a recorded-again verdict the numbers do not carry', 'recorded_again.json', (d) => { const r = firstRow(d); r.verdict = r.verdict === 'more_often' ? 'less_often' : 'more_often'; }],
      ['a recorded-again row under the floor', 'recorded_again.json', (d) => { const r = firstRow(d); r.finishes = 99; r.recorded_again = Math.min(r.recorded_again, 99); r.share = r.recorded_again / 99; }],
      ['a recorded-again difference that is not its two shares', 'recorded_again.json', (d) => { firstRow(d).expected_share += 0.02; }],
      ['a recorded-again table by sex', 'recorded_again.json', (d) => { d.by_sex = d.by_finish; }],
    );
  }
  let failed = 0;
  for (const [what, file, mutate] of mutations) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-linked-'));
    try {
      for (const name of fs.readdirSync(opt.data)) fs.copyFileSync(path.join(opt.data, name), path.join(dir, name));
      const doc = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
      mutate(doc);
      const bytes = Buffer.from(`${JSON.stringify(doc)}\n`);
      fs.writeFileSync(path.join(dir, file), bytes);
      if (file !== 'manifest.json') {
        const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
        manifest.files[file] = { bytes: bytes.length, sha256: sha(bytes) };   // so that only the broken content can fail
        fs.writeFileSync(path.join(dir, 'manifest.json'), `${JSON.stringify(manifest)}\n`);
      }
      const result = verify(dir);
      if (!result.problems.length) { failed++; console.error(`self-test: ${what} was not refused`); }
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }
  if (fs.existsSync(YEARS_PAGE)) {
    const html = fs.readFileSync(YEARS_PAGE, 'utf8');
    if (yearsPage(html, E0).problems.length) { failed++; console.error('self-test: the built years page does not pass first'); }
    for (const [what, from] of [['minutes', / (\d+) minutes on a 4:00/], ['strip', /% slower than its other years, about (\d+) min/], ['share', /<b>(\d+)(?:<!-- -->)?%<\/b>/]]) {
      const broken = html.replace(from, (m, d) => m.replace(d, String(Number(d) + 1)));
      if (broken === html || !yearsPage(broken, E0).problems.length) { failed++; console.error(`self-test: a wrong number in the years page (${what}) was not refused`); }
    }
  }
  if (fs.existsSync(RACES_PAGE)) {
    const html = fs.readFileSync(RACES_PAGE, 'utf8'), R0 = JSON.parse(fs.readFileSync(path.join(opt.data, 'races.json'), 'utf8'));
    if (racesPage(html, R0).problems.length) { failed++; console.error('self-test: the built races page does not pass first'); }
    const broken = html.replace(/just below 0(?=<\/td>)/, '0.0%').replace(/−(\d+\.\d)%(?= to )/, '−99.9%');
    if (broken === html || !racesPage(broken, R0).problems.length) { failed++; console.error('self-test: a wrong interval in the races page was not refused'); }
  }
  if (failed) { console.error(`verify-linked self-test: ${failed} of ${mutations.length} broken copies passed`); process.exit(1); }
  console.log(`verify-linked self-test: ${mutations.length} broken copies refused`);
}

if (require.main === module) {
  const started = Date.now();
  if (opt.selfTest) selfTest();
  else {
    const result = verify(opt.data, opt.familyOnly ? { pins: false, registryPath: opt.registry } : {});
    const { problems, notes } = result;
    let { checks } = result;
    if (!opt.familyOnly && fs.existsSync(YEARS_PAGE)) {
      const page = yearsPage(fs.readFileSync(YEARS_PAGE, 'utf8'), JSON.parse(fs.readFileSync(path.join(opt.data, 'editions.json'), 'utf8')));
      checks += page.checks;
      problems.push(...page.problems.map((p) => `/stories/fast-and-slow-years: ${p}`));
    } else if (!opt.familyOnly) notes.push('no export: /stories/fast-and-slow-years is not recounted');
    if (!opt.familyOnly && fs.existsSync(RACES_PAGE)) {
      const page = racesPage(fs.readFileSync(RACES_PAGE, 'utf8'), JSON.parse(fs.readFileSync(path.join(opt.data, 'races.json'), 'utf8')));
      checks += page.checks;
      problems.push(...page.problems.map((p) => `/stories/race-to-race: ${p}`));
    } else if (!opt.familyOnly) notes.push('no export: /stories/race-to-race is not recounted');
    if (opt.familyOnly) notes.push('family-only mode (tests): the pins of this repository were not checked');
    for (const note of notes) console.log(`verify-linked: note: ${note}`);
    if (problems.length) {
      console.error(`verify-linked: ${problems.length} of ${checks} checks failed`);
      for (const p of problems) console.error(`  - ${p}`);
      process.exit(1);
    }
    console.log(`verify-linked: ${checks} checks passed in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  }
}
module.exports = { verify, countedFromCohort, yearVerdict, raceVerdict, shareVerdict, againVerdict, tMultiplier };
