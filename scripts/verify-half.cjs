#!/usr/bin/env node
'use strict';
// Layer 1 of the half-marathon verification (docs/HALF_MARATHON.md; spec 1.6). It runs from the repository alone, without
// the half snapshot or its links (the owner's public releases, which the workflow's `source` job and the local source
// recount read) and without importing the Python builders:
//
//   1. Provenance: the manifest against the pin (analysis/half-release.json), the adopted marathon release, the runner
//      manifest, the weather evidence and the cited marathon files; every builder script's sha (a changed builder
//      without a rebuild fails); every published file's bytes and sha; the reviewed policy file.
//   2. Floors and bans: identifier and name keys, strings only under allow-listed keys, no release labels, every shown
//      group at least 100 finishes or pairs and 3 editions; the words list (scripts/lib/words.cjs) on every file string,
//      nugget, dek, tool sentence and card word (lib/charts/text/half.ts, with the card rules of the Top 100).
//   3. Exact recounts from the published aggregates: every share under a time from the minute histogram and the sex
//      bins, the quantiles against their bins, the densest 30 minutes, the round marks (the smooth curve refitted in
//      Node within 0.05), the women's band medians and crossing, the same-city shares, and the marathon side of every
//      same-city pair recounted from the public runner shards (scripts/charts/cohort.cjs) under the charts' sex rule.
//   4. Consistency of the linked aggregates (their source rows are not in the repository): floors, monotone quantiles, mark shares inside
//      the bounds their quantile levels allow, exact share fractions, contiguous ranges, edge slices, sexes summing to
//      all, the goal rows recomputed from the windows with clean crossings, the battery against the checks, the tool
//      file equal to linked.json window for window, the cards equal to their sources.
//   5. The source-recount receipt (docs/evidence/half/source-recount.json, written by scripts/verify-half-source.cjs
//      from the source files): status pass, no mismatches, and bound to the current manifest, recount scripts, half
//      snapshot, links extract, stamp reference and edition_meta CSV, runner manifest and policy. A rebuild or a changed recount without a fresh local recount
//      fails.
//   6. `--html` (after `npm run build`): the scope chip and status words (spec 9), the reading links, "records linked by
//      name" as a term link, "Not a prediction.", and every /methodology#half-* anchor.
//
//   node scripts/verify-half.cjs [--html] [--out <folder>] [--no-shards] [--data <half folder>]
//
// `--no-shards` skips the same-city marathon recount (about 20 s) and `--data` reads another copy of the half folder
// (mutation tests of this verifier); both are for development only. CI runs the full check on public/data/half.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Module = require('node:module');

const ROOT = path.resolve(__dirname, '..');
process.chdir(ROOT); // lib/half-server.ts reads public/data/half from the working folder
const args = process.argv.slice(2);
const opt = { html: args.includes('--html'), shards: !args.includes('--no-shards'), out: path.join(ROOT, 'out'), data: path.join(ROOT, 'public/data/half') };
const USAGE = 'Usage: node scripts/verify-half.cjs [--html] [--out <folder>] [--no-shards] [--data <half folder>]';
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--out' && args[i + 1]) opt.out = path.resolve(args[++i]);
  else if (args[i] === '--data' && args[i + 1]) opt.data = path.resolve(args[++i]);
  else if (!['--html', '--no-shards'].includes(args[i])) throw new Error(USAGE);
}
const D = require('./half/derive.cjs');
const W = require('./lib/words.cjs');
// The distance label's words, read from the one place they are written (owner decision, November 5, 2026: "label each
// one as a comparison between distances").
const DISTANCE = (/DISTANCE_LABEL = '([^']+)'/.exec(fs.readFileSync(path.join(ROOT, 'components/tools/DistanceTag.tsx'), 'utf8')) || [])[1];
if (!DISTANCE) throw new Error('verify-half: DISTANCE_LABEL not found in components/tools/DistanceTag.tsx');

const started = Date.now();
const problems = [];
let checks = 0;
const ok = (cond, message) => { checks++; if (!cond) problems.push(message); return !!cond; };
// Deep equality with keys in any order (the published files sort their keys; recounts build objects in their own order).
const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
const eq = (a, b, message) => ok(JSON.stringify(canon(a)) === JSON.stringify(canon(b)), `${message}: ${JSON.stringify(canon(a))} vs ${JSON.stringify(canon(b))}`);
const close = (a, b, tol, message) => ok(Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol, `${message}: ${a} vs ${b} (tolerance ${tol})`);
const rel = (p) => path.join(ROOT, p);
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const fileSha = (p) => sha(fs.readFileSync(rel(p)));
const readJson = (p) => JSON.parse(fs.readFileSync(rel(p), 'utf8'));
const finite = (x) => typeof x === 'number' && Number.isFinite(x);
const int = (x, min = 0) => Number.isSafeInteger(x) && x >= min;

const pin = readJson('analysis/half-release.json');
const release = readJson('analysis/release.json');
const manifestBytes = fs.readFileSync(path.join(opt.data, 'manifest.json'));
const manifest = JSON.parse(manifestBytes);

// ---------- 0. Parity with the Python builders (scripts/half/fixtures/parity.json, also checked by analysis/test_half.py) ----------
{
  const parity = readJson('scripts/half/fixtures/parity.json');
  for (const [i, c] of parity.cases.entries()) {
    const sorted = D.ascending(c.values);
    eq(parity.levels.map((q) => D.quantileSorted(sorted, q)), c.quantiles, `parity case ${i}: the linear quantile`);
    eq(c.quantiles.map(D.sec), c.published, `parity case ${i}: seconds as published (Python rounding, ties to even)`);
  }
  eq([D.sec(100.25), D.sec(7040), D.sh(1 / 2048), D.r(2.20145, 4)], [100.2, 7040, 0.0004882812, 2.2014], 'Python rounding of exact and inexact ties (2.20145 is stored just under the tie)');
}

// ---------- 1. Provenance ----------
// Pin schema 4: the half rows, the edition tiers and the person links are assets of the combined release the site adopts,
// so `half.tag`, `half.key` and `marathon_release` are that release's tag; `links.key` names the link build (what the
// reviewed counts are keyed by); `private_tag` and `doi` are provenance, null where none exists.
eq([manifest.schema_version, manifest.family], [3, 'half'], 'half manifest schema');
eq([manifest.half.tag, manifest.half.key, manifest.half.private_tag, manifest.half.core_sha256sums_sha256], [pin.half.tag, pin.half.key, pin.half.private_tag, pin.half.core.sha256sums_sha256], 'the manifest binds the pinned release');
eq(manifest.half.members, pin.half.core.members, 'the manifest binds the CORE members the builders read, by the pinned sha256');
eq(Object.keys(pin.half.core.members).sort(), ['EDITION-TIERS.csv', 'RELEASE-ROW-EXCLUSIONS.parquet', 'edition_meta.parquet', 'pending_review_flags.parquet', 'qa_row_flags.parquet', 'race_records.parquet', 'record_flags.parquet'], 'the pinned CORE members');
eq([manifest.links.tag, manifest.links.key, manifest.links.private_tag, manifest.links.applies_to, manifest.links.extract_content_sha256],
  [pin.links.tag, pin.links.key, pin.links.private_tag, pin.links.applies_to, pin.links.extract_content_sha256], 'the manifest binds the pinned link build and the extract');
eq(manifest.links.assets, Object.fromEntries(['person-ids-v5.1-race_results_linked.parquet', 'person-ids-v5.1-persons.parquet'].map((n) => [n, pin.links.assets[n]])), 'the manifest binds the two person-link files, by the pinned sha256');
ok(/^[0-9a-f]{64}$/.test(pin.links.extract_content_sha256 || ''), 'the pin holds the extract digest');
// The reviewed repair of the release's link file (analysis/link_repairs.py), where it has one: the link tables read the file
// through the repair the identity file was built with, and that is the file in the repository.
{
  const repairs = readJson('analysis/identity.json').link_repairs ?? null;
  eq(manifest.links.repairs ?? null, repairs, 'the manifest names the repair of the link file the identity file was built with');
  if (repairs) eq(fileSha(repairs.file), repairs.sha256, `${repairs.file} is that repair`);
}
eq(pin.links.applies_to, pin.half.key, 'the pinned link build applies to the pinned half rows');
// The source is the owner's public release (owner decision, October 30, 2026: "publish everything and full merge").
eq([pin.schema_version, pin.repository, pin.license, pin.access], [4, 'koolkam00/pace-notes', 'CC BY 4.0', 'public (CC BY 4.0), owner releases; pages publish aggregates'], 'the pin names the owner’s public release and its access');
eq([manifest.repository, manifest.license, manifest.access], [pin.repository, pin.license, pin.access], 'the manifest names the pinned public source');
eq([pin.half.tag, pin.half.key, pin.links.tag, pin.marathon_release, manifest.marathon.release_tag], Array(5).fill(release.tag), 'the half rows, their links and the marathon side are one adopted release');
ok([pin.half, pin.links].every((x) => /^[a-z0-9.]+(-[a-z0-9.]+)+$/.test(x.key) && Object.values(x.assets).every((d) => /^[0-9a-f]{64}$/.test(d))), 'the pin names keys and asset digests');
ok([pin.half, pin.links].every((x) => x.private_tag === null || /^[a-z0-9.]+(-[a-z0-9.]+)+$/.test(x.private_tag)) && (pin.half.doi === null || typeof pin.half.doi === 'string'), 'private_tag and doi are a name or null');
// Every digest the marathon pin also holds is the same file (one release, pinned twice).
for (const [name, digest] of Object.entries({ ...pin.half.assets, ...pin.links.assets })) eq(digest, release.assets?.[name], `the half pin and the marathon pin name the same ${name}`);
eq([pin.half.core.sha256sums_sha256, pin.half.checksums], [release.core?.sha256sums_sha256, release.checksums], 'the half pin and the marathon pin name the same checksum files');
// The archives /methodology#downloads-half names, and the producer's evaluation it cites: claims transcribed from the
// pinned documents (analysis/test_half.py compares the evaluation with the file where it is on disk).
const DOI = /^10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+$/;
ok(pin.half.doi === null || DOI.test(pin.half.doi), 'half.doi: a DOI or null');
{
  const rv = pin.links.producer_review;
  const share = (x) => finite(x) && x >= 0 && x <= 1;
  ok(rv == null || (pin.links.assets[rv.source] && Array.isArray(rv.labelled_sets) && rv.labelled_sets.length > 0
    && rv.labelled_sets.every((s) => typeof s.set === 'string' && int(s.pairs, 1) && int(s.same, 1) && s.same <= s.pairs && share(s.precision) && share(s.recall)
      && [s.precision_ci95, s.recall_ci95].every((ci) => Array.isArray(ci) && ci.length === 2 && share(ci[0]) && share(ci[1]) && ci[0] <= ci[1]))
    && int(rv.false_links_in_labelled_sets) && int(rv.hand_checked_people?.people, 1)
    && ['elite', 'non_elite'].every((k) => { const g = rv.hand_checked_people[k]; return g && int(g.people, 1) && share(g.pair_recall) && Array.isArray(g.pairs) && g.pairs.length === 2 && g.pairs[0] <= g.pairs[1] && Math.abs(g.pairs[0] / g.pairs[1] - g.pair_recall) < 0.001 && int(g.known_wrong_pairs_linked); })),
  'links.producer_review: a pinned source file, the labelled sets with their shares and intervals, and the hand-checked people');
}
const VERIFIED_RULE = "verified = tier stamped or stamped_weaker_source in the release's EDITION-TIERS.csv, equal to the policy's reviewed list, never an edition of the frozen never-stamp list";
eq([manifest.stamps, pin.stamps?.rule], [{ rule: VERIFIED_RULE }, VERIFIED_RULE], 'the manifest and the pin state the rule of a verified edition');
const stamp = /(\d{4})(\d{2})(\d{2})-\d{4}$/.exec(pin.half.key);
eq(manifest.as_of, stamp && `${stamp[1]}-${stamp[2]}-${stamp[3]}`, 'as_of is the release date (from half.key)');
// The marathon side: the checked-in marathon cohort (names-free), bound by the sha256 of its manifest's exact bytes;
// through it the counted list, the edition policy and the identity file the cohort was built on.
const cohortBytes = fs.readFileSync(rel('analysis/marathon-cohort/manifest.json'));
const cohortManifest = JSON.parse(cohortBytes);
eq(cohortManifest.release_tag, release.tag, 'the marathon cohort is of the adopted release');
eq(manifest.marathon.cohort_manifest_sha256, sha(cohortBytes), 'the exact marathon cohort manifest');
eq([manifest.marathon.cohort_as_of, manifest.marathon.counted_list_sha256, manifest.marathon.edition_policy_sha256],
  [cohortManifest.as_of, cohortManifest.source_quality.editions_sha256, cohortManifest.source_quality.policy_sha256], 'the cohort’s timestamp, counted list and edition policy');
eq(manifest.links.identity_sha256, cohortManifest.inputs?.identity?.sha256, 'the half and the marathon cohort were built on one identity file');
eq(manifest.marathon.counts?.eligible, cohortManifest.eligible_records, 'the marathon side is every counted record of the cohort');
ok(int(manifest.marathon.counts?.sustained, 1) && manifest.marathon.counts.sustained < manifest.marathon.counts.eligible && int(manifest.marathon.counts?.dated_editions, 1), 'the marathon side’s counts');
eq(Object.keys(manifest.marathon.inputs).sort(), ['charts/womens-share-by-finish-time.json', 'insights/finish-times.json'], 'the cited marathon files');
for (const [name, digest] of Object.entries(manifest.marathon.inputs)) eq(digest, fileSha(`public/data/${name}`), `the cited marathon file ${name}`);
const policyBytes = fs.readFileSync(rel(pin.policy));
const policy = JSON.parse(policyBytes);
eq([manifest.policy.file, manifest.policy.sha256], [pin.policy, sha(policyBytes)], 'the reviewed half policy file');
eq([policy.tag, policy.schema_version], [pin.half.key, 3], 'the policy is the release’s');
// The flagship battery's pre-registered verified-half members (October 30, 2026): the rules in words and the reviewed
// off-road labels; the weaker-source stamps are the policy's tiers.weaker_source.
eq(Object.keys(policy.battery || {}).sort(), ['leave_outs', 'off_road_labels', 'reviewed', 'verified_federation', 'verified_road'], 'the policy states the battery’s verified-half members and leave-outs');
ok(Array.isArray(policy.battery?.off_road_labels) && policy.battery.off_road_labels.length > 0 && policy.battery.off_road_labels.every((l) => typeof l === 'string' && l.length > 0)
  && new Set(policy.battery.off_road_labels).size === policy.battery.off_road_labels.length, 'the policy’s off-road labels: distinct label strings');
{
  // The tier check in the policy (schema 3): the reviewed badge-tier list, the frozen never-stamp rows (none a badge
  // tier), the weaker-source stamps (each a badge tier), the gun-time editions and the course-suspected-short ones (the
  // latter badge tiers that supply nothing), with the counts the recount asserts.
  const T = policy.tiers || {};
  eq(T.rule, pin.stamps?.rule, 'the policy’s rule of a verified edition is the pinned one');
  const NS = pin.stamps?.never_stamp || {};
  eq([T.never_stamp_from?.tag, T.never_stamp_from?.asset, T.never_stamp_from?.sha256, (T.never_stamp || []).length], [NS.reference?.tag, NS.reference?.asset, NS.reference?.sha256, NS.rows], 'the frozen never-stamp list is the one the pin names');
  const badge = new Set(T.stamped || []);
  eq(badge.size, (T.stamped || []).length, 'the badge-tier list: one entry per edition');
  const row = (r) => int(r.edition_id, 1) && typeof r.city === 'string' && int(r.year, 1900);
  ok((T.never_stamp || []).length > 0 && T.never_stamp.every((r) => row(r) && !badge.has(r.edition_id) && typeof r.reason === 'string' && typeof r.added_at === 'string'), 'the never-stamp rows: none a badge tier');
  ok((T.weaker_source || []).length > 0 && T.weaker_source.every((x) => row(x) && badge.has(x.edition_id) && typeof x.source === 'string' && x.source.length > 0 && x.source.length <= 160), 'the weaker-source stamps are badge tiers, each with its source');
  ok((T.gross_timing || []).length > 0 && T.gross_timing.every((x) => row(x) && !badge.has(x.edition_id)), 'the gun-time editions carry no badge tier');
  ok((T.course_suspected_short || []).every((x) => row(x)), 'the course-suspected-short editions');
  const E = policy.expected?.tier_check || {};
  eq([E.badge, E.weaker_source, E.never_stamp, E.gross_timing, E.course_suspected_short],
    [badge.size, (T.weaker_source || []).length, (T.never_stamp || []).length, (T.gross_timing || []).length, (T.course_suspected_short || []).length], 'the tier_check counts are the policy’s lists');
  // A course-suspected-short edition is a frozen E2 entry and supplies nothing; with the other badge tiers a rule removes
  // it explains the difference between the badge tiers and the verified usable editions.
  const frozenIds = new Set(policy.edition_rules.editions.map((e) => e.edition_id));
  ok((T.course_suspected_short || []).every((x) => policy.edition_rules.editions.some((e) => e.edition_id === x.edition_id && e.rule === 'E2' && e.category === 'course_suspected_short')), 'each course-suspected-short edition is a frozen E2 entry');
  eq(E.verified_usable, [...badge].filter((id) => !frozenIds.has(id)).length, 'the verified usable editions are the badge tiers no frozen rule removes');
  // The half record rule, stated once: the row rule R8 and the block the runner lookup reads are one list.
  const R8 = policy.record_rules?.R8 || {}, L = policy.half_records?.left_out || {};
  eq([L.pending_review_flags, L.qa_row_flags, L.kept_when_edition_wide, L.finish_not_a_positive_time], [R8.pending_review_flags, R8.qa_row_flags, R8.kept_when_edition_wide, true], 'half_records.left_out is the R8 row rule');
  const NC = policy.half_records?.no_comparison || {};
  eq([(NC.gun_times?.editions || []).map((e) => `${e[1]} ${e[2]}`).sort(), (NC.course_suspected_short?.editions || []).map((e) => `${e[1]} ${e[2]}`).sort()],
    [(T.gross_timing || []).map((x) => `${x.city} ${x.year}`).sort(), (T.course_suspected_short || []).map((x) => `${x.city} ${x.year}`).sort()], 'half_records.no_comparison lists the gun-time and course-suspected-short editions');
  // The row rule is the pipeline's frozen constant (lead decision D28): read from analysis/adapt_combined.py's text.
  const adapter = fs.readFileSync(rel('analysis/adapt_combined.py'), 'utf8');
  const block = /^HALF_ROW_RULE = \{([\s\S]*?)^\}/m.exec(adapter)?.[1];
  if (ok(block !== undefined, 'analysis/adapt_combined.py holds HALF_ROW_RULE (the half row rule R8 imports it)')) {
    const list = (key) => [...(new RegExp(`'${key}': \\[([^\\]]*)\\]`).exec(block)?.[1] || '').matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]);
    eq([R8.pending_review_flags, R8.qa_row_flags, R8.kept_when_edition_wide], [list('pending_review_flags'), list('qa_row_flags'), list('kept_when_edition_wide')], 'the policy’s R8 lists are HALF_ROW_RULE of analysis/adapt_combined.py');
  }
}
eq(manifest.policy.module_sha256, sha(Buffer.concat(['analysis/half_quality.py', 'analysis/half_policy_lists.py'].map((p) => fs.readFileSync(rel(p))))), 'the policy modules');
const counts = manifest.policy.counts;
const { set_b: setB, ...policyCounts } = counts;
eq(policyCounts, policy.expected, 'the manifest’s policy counts are the reviewed ones');
// Every half builder module is bound, and each sha is the file in the repository. half_extract.py cuts the Node
// recount's input and is not read by the build; the receipt binds the extract's content instead.
// half_races.py builds the race list, a family of its own whose manifest binds it (section 4c); half_duplicates.py is an audit; half_race_registry.py builds the registry the race list binds.
const NOT_BUILDERS = new Set(['analysis/half_extract.py', 'analysis/half_races.py', 'analysis/half_duplicates.py', 'analysis/half_race_registry.py']);
const halfModules = fs.readdirSync(rel('analysis')).filter((n) => /^(half_.*|build_half)\.py$/.test(n)).map((n) => `analysis/${n}`).filter((n) => !NOT_BUILDERS.has(n)).sort();
eq(Object.keys(manifest.scripts).sort(), halfModules, 'every half builder module is bound to the manifest');
for (const [name, digest] of Object.entries(manifest.scripts)) ok(digest === fileSha(name), `stale half data: ${name} changed after the build (rerun analysis/build_half.py)`);
// Set B's link rule on person links v5.1 and the one identity file (recorded 2026-11-14 before any build;
// analysis/half_pairs.py LINK_RULES).
eq(manifest.link_rules, {
  tiers: ['high_elite', 'high', 'medium'], row_tiers: ['high_elite', 'high', 'medium'], ns_keys_max: 3,
  identity: "both rows of a pair are keyed rows of one runner key in the pipeline's identity file: the link's confidence is high_elite, high or medium, no row rule leaves the row out, and the person passes the three screens over both distances (one recorded sex, birth years within two, one result per edition)",
  ns_keys: "distinct age keys per normalized name and sex over every row of the link build; a person takes the largest over the person's rows whose own confidence is high_elite, high or medium (either distance, whatever the record's status)",
  never_pairs: 'a row whose link method contains variant_union',
  window_days: [21, 112], pairing: 'nearest prior half, one pair per person and marathon',
  conflicts: 'over every linked row of the person in the link file, whatever its confidence or status',
  unions: 'applied by the link build',
}, 'the link rule of set B');
ok(/^[0-9a-f]{64}$/.test(manifest.links.ns_keys_sql_sha256 || '') && int(manifest.links.tables?.people, 1) && int(manifest.links.tables?.links, 1), 'the manifest names the frozen ns_keys SQL and the link tables’ rows');
eq(manifest.cohort, { linked: { half_editions: setB.half_editions, marathon_editions: setB.marathon_editions, pairs: setB.pairs }, usable: counts.use_finish, verified: counts.verified }, 'the manifest cohort is its policy counts');
// Set B's reviewed counts (analysis/half_pairs.EXPECTED), with review R6's two signals, counted and never excluded (lead
// rulings, October 31, 2026): halves that serve two or more pairs, and pairs whose person has another eligible marathon
// within 13 days. Each is a count of set B and at most what it counts.
eq(Object.keys(setB).sort(), ['half_editions', 'halves_in_two_or_more_pairs', 'marathon_editions', 'pairs', 'pairs_with_a_close_marathon', 'people'], 'set B: its reviewed counts and the two R6 signals');
ok(Object.values(setB).every((v) => int(v)) && setB.people <= setB.pairs && setB.half_editions <= setB.pairs && 2 * setB.halves_in_two_or_more_pairs <= setB.pairs
  && setB.pairs_with_a_close_marathon <= setB.pairs, 'set B: counts within the pairs (a half serving two pairs counts once)');
// The policy counts add up.
eq(counts.raw - counts.R1 - counts.R8 - counts.R2 - counts.R3 - counts.R4 - counts.R5_fast - counts.R5_slow - counts.R6, counts.record_usable, 'R1, R8 and R2–R6 leave the record-usable rows');
eq(counts.record_usable - counts.R7, counts.record_usable_after_R7, 'R7 leaves the record-usable rows after R7');
// Every record-usable finish after R7 is used or removed by one edition rule (verify round 1, October 31, 2026: a status
// without a rule, such as the producer's empty placeholder holding rows, would otherwise drop finishes unnoticed).
eq(counts.use_finish.finishes + counts.E0_finishes + counts.E1_held_finishes + counts.E2_E8_finishes, counts.record_usable_after_R7, 'the editions account for every record-usable finish after R7 (used, E0, E1 held, E2–E8)');
ok(typeof policy.empty_status === 'string', 'the policy states that an empty status holds no rows');
ok(counts.verified.finishes <= counts.use_finish.finishes && counts.verified_use_sex.finishes <= counts.verified.finishes, 'verified ⊂ usable, sex ⊂ verified');
eq(counts.verified.editions, counts.tier_check.verified_usable, 'the verified editions with a finish are the verified usable editions');
const frozen = policy.edition_rules.editions;
eq(frozen.filter((e) => e.rule !== 'E0').length, counts.E2_E8_editions, 'the frozen E2–E8 list');
eq(frozen.filter((e) => e.rule !== 'E0').reduce((a, e) => a + e.finishes, 0), counts.E2_E8_finishes, 'the frozen E2–E8 finishes');
eq(frozen.filter((e) => e.rule === 'E0').reduce((a, e) => a + e.finishes, 0), counts.E0_finishes, 'the frozen E0 finishes');

// ---------- 2. Inventory ----------
const SCOPES = { 'field.json': 'verified', 'women.json': 'verified', 'linked.json': 'linked', 'tools/half-to-full.json': 'linked', 'cards.json': 'per-card', 'pacing.json': 'usable' };
// Published only while the family meets its builder floors (analysis/half_pacing.py): under one it is left out with its beat.
const OPTIONAL = new Set(['pacing.json']);
const present = [];
// races/ is the half race list, a family of its own with its own manifest (section 4c).
(function walk(dir, prefix) { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { if (e.isDirectory()) { if (`${prefix}${e.name}` !== 'races') walk(path.join(dir, e.name), `${prefix}${e.name}/`); } else present.push(`${prefix}${e.name}`); } })(opt.data, '');
eq(present.filter((f) => f !== 'manifest.json').sort(), Object.keys(manifest.files).sort(), 'exactly the manifest’s files are published, and nothing else');
eq(Object.keys(manifest.files).filter((f) => !OPTIONAL.has(f)).sort(), Object.keys(SCOPES).filter((f) => !OPTIONAL.has(f)).sort(), 'the half families');
ok(Object.keys(manifest.files).every((f) => f in SCOPES), 'no family the verifier does not know');
const files = {};
for (const [name, meta] of Object.entries(manifest.files)) {
  const bytes = fs.readFileSync(path.join(opt.data, name));
  eq([bytes.length, sha(bytes)], [meta.bytes, meta.sha256], `${name}: bytes and sha256`);
  eq(meta.scope, SCOPES[name], `${name}: scope`);
  ok(bytes.length < 400_000, `${name}: ${bytes.length} bytes (aggregates only, about 300 KB in all)`);
  ok(bytes[bytes.length - 1] === 0x0a, `${name}: deterministic JSON ends with a newline`);
  files[name] = JSON.parse(bytes);
  if (meta.scope !== 'per-card') eq(files[name].scope, meta.scope, `${name}: the file’s own scope`);
}
const field = files['field.json'], women = files['women.json'], linked = files['linked.json'], tool = files['tools/half-to-full.json'], cards = files['cards.json'];
const pacing = files['pacing.json'] || null;
eq(field.policy, { sha256: manifest.policy.sha256, module_sha256: manifest.policy.module_sha256 }, 'field.json binds the policy');

// ---------- 3. Bans: keys, strings, labels, floors (analysis/half_common.check_published, independently) ----------
const IDENTITY_KEY = /^(ids?|rids?|record_?ids?|profile_?ids?|runners?|runner_?ids?|bibs?|bib_?(no|number)|names?|(full|first|last|given|family)_?names?|participants?|participant_?ids?|persons?|person_?ids?|edition_?ids?|h_record_id|m_record_id|series_key|urls?|source_url)$/i;
const STRING_KEYS = new Set(['city', 'label', 'mark', 'scope', 'family', 'file', 'weighting', 'id', 'slug', 'path']);
const PLOT_STRING_KEYS = new Set(['form', 'tone', 'rest', 'fmt', 'a', 'b']);
// verified_federation and verified_road were pre-registered on October 30, 2026 (the policy's `battery`).
const BATTERY_IDS = new Set(['pooled', 'verified_halves', 'verified_federation', 'verified_road', 'other_marathons', 'ns_keys_1', 'one_per_person', 'editions_equal_20', 'editions_equal_100', 'city_equal']);
// The one place a family file names an edition: a worst leave-out variant, by its integer edition id (no label).
const HALF_EDITION_AT = /^linked\.json\.checks\.battery\.leave_outs\.(verified_halves|verified_federation)\.worst\.[a-z_]+$/;
const fileStrings = [];
function scan(value, where, { inRule = false, plot = false } = {}) {
  if (Array.isArray(value)) {
    value.forEach((v, i) => { ok(typeof v !== 'string' || inRule, `${where}[${i}]: a bare string in a list`); scan(v, `${where}[${i}]`, { inRule, plot }); });
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (k === 'id') ok(BATTERY_IDS.has(v), `${where}.id: only the battery members may use "id" (${JSON.stringify(v)})`);
      else if (k === 'half_edition') ok(Number.isSafeInteger(v) && v >= 0 && HALF_EDITION_AT.test(where), `${where}.half_edition: an edition id only as an integer naming a worst leave-out variant (${JSON.stringify(v)})`);
      else ok(!IDENTITY_KEY.test(k), `${where}.${k}: an identifier or name key`);
      if (typeof v === 'string') {
        if (k === 'sha256' || k === 'module_sha256') ok(/^[0-9a-f]{64}$/.test(v), `${where}.${k}: not a sha256 digest`);
        else ok(inRule || k === 'rule' || STRING_KEYS.has(k) || (plot && PLOT_STRING_KEYS.has(k)), `${where}.${k}: a string under a key that may not hold one (${JSON.stringify(v)})`);
        ok(!W.RELEASE_LABEL.test(v), `${where}.${k}: a release label in a family file`);
        // A race label of the pacing family is the release's own key: a name is data and passes no copy word rule.
        if (!/sha256$/.test(k) && k !== 'scope' && k !== 'id' && !(k === 'label' && /^pacing\.json\.(labels|screen\.removed)\[\d+\]$/.test(where))) fileStrings.push([`${where}.${k}`, v]);
      }
      scan(v, `${where}.${k}`, { inRule: inRule || k === 'rule', plot });
    }
  } else if (typeof value === 'number') ok(Number.isFinite(value), `${where}: a non-finite number`);
  else ok(value === null || typeof value === 'boolean' || typeof value === 'string', `${where}: an unexpected value`);
}
for (const [name, doc] of Object.entries(files)) scan(doc, name, { plot: name === 'cards.json' });
// Manifest strings are provenance: tags, digests and paths, each checked above against the pin or the files.
for (const [where, v] of fileStrings) {
  const problemsHere = W.wordProblems(v, [...W.BANNED, ...W.HALF_BANNED, ...W.STATUS_WORDS, ...W.VERIFICATION_WORDS]);
  ok(!problemsHere.length, `${where}: ${problemsHere.join(', ')}: ${v}`);
}

// ---------- 4b. pacing.json: how halves are paced, recounted from the file (docs/HALF_MARATHON.md, rule R5) ----------
if (pacing) {
  const P = pacing, R = P.rules, C = P.cohort, O = P.overall;
  eq([P.family, P.schema_version, P.scope], ['half-pacing', 1, 'usable'], 'pacing: family, schema and scope (every usable result, verified or not)');
  // The frozen rules (recorded November 14, 2026, before any build).
  eq(R, { first_km: 10, last_km: 11.0975, pace_s_per_km: [120, 1200], edition_min_results: 500, edition_min_share: 0.5, screen: [-0.06, 0.12], slower: 0.1,
    band_s: 1200, bands_from_s: 3600, bands_to_s: 12000, min_band_labels: 3, family_min_editions: 20, family_min_labels: 10, family_max_label_share: 0.5 }, 'pacing: the frozen rules');
  for (const text of Object.values(P.rule)) ok(!/sustained slowdown|halfway|half-way|second half|first half/i.test(text), `pacing: a rule text names a half of the race or the marathon’s metric: ${text}`);
  // The family floors.
  ok(C.editions >= R.family_min_editions && C.labels >= R.family_min_labels, `pacing: the family floors (${C.editions} editions, ${C.labels} labels)`);
  ok(P.labels.every((l) => l.n <= R.family_max_label_share * C.results), 'pacing: no race label holds over half of the results');
  // The funnel adds up, and the cohort is what the rows hold.
  const F = C.funnel;
  eq(F.unparsed + F.flagged + F.out_of_order + F.out_of_pace_bounds + F.qualifying, F.with_10km_time, 'pacing: every result with a 10 km time is counted once');
  ok(C.results <= F.qualifying && C.results <= C.usable_finishes, 'pacing: the cohort is within the qualifying results and within its editions’ usable finishes');
  ok(2 * C.results >= C.usable_finishes && C.usable_finishes <= counts.use_finish.finishes, 'pacing: the qualifying results are at least half of their editions’ usable finishes');
  eq([O.n, O.e, O.l], [C.results, C.editions, C.labels], 'pacing: the overall group is the cohort');
  eq([P.edition_rows.length, P.edition_rows.reduce((a, r) => a + r.n, 0)], [C.editions, C.results], 'pacing: the unnamed edition rows hold every result once');
  eq([P.labels.length, P.labels.reduce((a, l) => a + l.n, 0), P.labels.reduce((a, l) => a + l.e, 0)], [C.labels, C.results, C.editions], 'pacing: the race labels hold every result and edition once');
  ok(C.verified.editions <= C.editions && C.verified.results <= C.results && C.verified.results <= counts.verified.finishes, 'pacing: the verified counts lie within the cohort');
  eq(P.screen.candidates, C.editions + P.screen.removed.length, 'pacing: the screen’s candidates are the kept and the removed editions');
  ok(P.screen.removed.every((x) => int(x.n, R.edition_min_results) && typeof x.below === 'boolean' && Number.isInteger(x.year)), 'pacing: every edition the screen removes met the size rule');
  eq(P.screen.removed.map((x) => `${x.label}\u0000${x.year}`), P.screen.removed.map((x) => `${x.label}\u0000${x.year}`).sort((a, b) => { const [la, ya] = a.split('\u0000'), [lb, yb] = b.split('\u0000'); return la < lb ? -1 : la > lb ? 1 : ya - yb; }), 'pacing: the removed editions in label and year order');

  // A group: its floors, its histogram (every bin and tail at least 100) and its values restated from the bins.
  const group = (g, where, band) => {
    ok(int(g.n, D.MIN_CELL) && int(g.e, D.MIN_EDITIONS) && int(g.l, band ? R.min_band_labels : 1), `${where}: at least 100 results from 3 editions${band ? ' of 3 labels' : ''}`);
    const h = g.hist;
    ok(Number.isInteger(h.lo) && Number.isInteger(h.hi) && h.counts.length === h.hi - h.lo && h.lo <= 0 && h.hi >= 10, `${where}: whole-point bins that hold the edges 0 and +10`);
    ok(h.counts.every((c) => int(c, D.MIN_CELL)) && int(h.under_lo, D.MIN_CELL) && int(h.at_or_over_hi, D.MIN_CELL), `${where}: every bin and both open tails hold at least 100 results`);
    eq(h.under_lo + h.counts.reduce((a, b) => a + b, 0) + h.at_or_over_hi, g.n, `${where}: the histogram holds every result`);
    const below = h.under_lo + h.counts.slice(0, -h.lo).reduce((a, b) => a + b, 0);
    const over = h.at_or_over_hi + h.counts.slice(10 - h.lo).reduce((a, b) => a + b, 0);
    eq(g.faster, D.sh(below / g.n), `${where}: the share faster is the bins below zero`);
    eq(g.slower10, D.sh(over / g.n), `${where}: the share over +10% is the bins from +10`);
    // The median lies in the bin of the middle result (between the two middle ones when the count is even).
    const binOf = (rank) => { let seen = h.under_lo; if (rank < seen) return h.lo - 1; for (let i = 0; i < h.counts.length; i++) { seen += h.counts[i]; if (rank < seen) return h.lo + i; } return h.hi; };
    const a = binOf(Math.floor((g.n - 1) / 2)), b = binOf(Math.floor(g.n / 2)), m = Math.floor(g.median * 100);
    ok(m >= a && m <= b && a >= h.lo && b < h.hi, `${where}: the median ${g.median} lies in the bin of the middle result (${a} to ${b})`);
    ok(g.faster > 0 && g.faster < 1 && g.slower10 > 0 && g.slower10 < 1 && g.faster + g.slower10 < 1, `${where}: the two shares are shares of one group`);
  };
  group(O, 'pacing overall', false);
  const grid = Array.from({ length: (R.bands_to_s - R.bands_from_s) / R.band_s }, (_, i) => R.bands_from_s + i * R.band_s);
  ok(P.bands.every((b, i) => grid.includes(b.lo_s) && (!i || b.lo_s > P.bands[i - 1].lo_s)), 'pacing: the bands are 20-minute finish bands from 1:00 to 3:19, in order');
  for (const b of P.bands) group(b, `pacing band ${D.clock(b.lo_s)}`, true);
  ok(P.bands.reduce((a, b) => a + b.n, 0) <= O.n && P.bands.every((b) => b.e <= O.e && b.l <= O.l), 'pacing: the bands lie within the cohort');

  // Editions weighted equally: the medians of the unnamed rows.
  const E = P.editions_equal, rows = P.edition_rows;
  ok(rows.every((r) => int(r.n, R.edition_min_results) && r.median >= R.screen[0] && r.median <= R.screen[1]), 'pacing: every edition row meets the size rule and the screen');
  eq(rows.map((r) => [r.n, r.median, r.faster, r.slower10]), [...rows].sort((a, b) => a.n - b.n || a.median - b.median || a.faster - b.faster || a.slower10 - b.slower10).map((r) => [r.n, r.median, r.faster, r.slower10]), 'pacing: the edition rows are unnamed and in value order');
  eq([E.editions, E.median, E.faster, E.slower10, E.above_zero], [rows.length, ...['median', 'faster', 'slower10'].map((k) => D.sh(D.npMedian(rows.map((r) => r[k])))), rows.filter((r) => r.median > 0).length], 'pacing: editions weighted equally, from the rows');

  // Race labels: most results first; a label's own values only from 100 results of 3 editions; the leave-out range.
  const L = P.labels;
  eq(L.map((l) => l.label), [...L].sort((a, b) => b.n - a.n || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0)).map((l) => l.label), 'pacing: the labels, most results first');
  eq(new Set(L.map((l) => l.label)).size, L.length, 'pacing: each race label once');
  for (const l of L) {
    eq(l.share, D.sh(l.n / C.results), `pacing ${l.label}: its share of the results`);
    const shown = l.n >= D.MIN_CELL && l.e >= D.MIN_EDITIONS;
    ok([l.median, l.faster, l.slower10].every((v) => (v === null) === !shown), `pacing ${l.label}: its own values exactly when it holds 100 results of 3 editions`);
    ok(Number.isFinite(l.without.median) && l.without.faster > 0 && l.without.faster < 1, `pacing ${l.label}: the rest’s values`);
  }
  eq(P.labels_equal.labels, L.length, 'pacing: labels weighted equally counts every label');
  if (L.every((l) => l.median !== null)) eq([P.labels_equal.median, P.labels_equal.faster, P.labels_equal.slower10], ['median', 'faster', 'slower10'].map((k) => D.sh(D.npMedian(L.map((l) => l[k])))), 'pacing: labels weighted equally, from the rows');
  eq(P.leave_label_out, { median_min: Math.min(...L.map((l) => l.without.median)), median_max: Math.max(...L.map((l) => l.without.median)),
    faster_min: Math.min(...L.map((l) => l.without.faster)), faster_max: Math.max(...L.map((l) => l.without.faster)) }, 'pacing: the leave-one-label-out range');
}

// ---------- 4. field.json: exact recounts ----------
const M = field.minutes;
eq([M.lo, M.hi, M.counts.length], [70, 200, 130], 'field: the minute histogram spans 1:10 to 3:19 (every minute and both tails at least 100 since the stamp correction)');
eq(D.tailedTotal(M), field.cohort.finishes, 'field: the histogram holds every verified finish');
ok(M.counts.every((c) => int(c, D.MIN_CELL)), 'field: every published minute holds at least 100 finishes');
ok(int(M.under_lo, D.MIN_CELL) && int(M.at_or_over_hi, D.MIN_CELL), `field: both tails of the minute histogram hold at least 100 finishes (${M.under_lo}, ${M.at_or_over_hi})`);
ok(int(field.cohort.finishes, D.MIN_CELL) && int(field.cohort.editions, D.MIN_EDITIONS) && int(field.cohort.sex_editions, D.MIN_EDITIONS), 'field: the cohort floors');
eq([field.cohort.finishes, field.cohort.editions], [counts.verified.finishes, counts.verified.editions], 'field: the cohort is the verified policy count');
eq([field.cohort.sex_finishes, field.cohort.sex_editions], [counts.verified_use_sex.finishes, counts.verified_use_sex.editions], 'field: the sex cohort is the policy count');
const B = field.sex_bins;
eq([B.bin_s, B.lo_s, B.hi_s], [300, 4500, 12600], 'field: the 5-minute sex bins (from 1:15, the first published mark)');
eq(D.tailedTotal(B.F) + D.tailedTotal(B.M), field.cohort.sex_finishes, 'field: the sex bins hold every recorded finish of the sex editions');
for (const g of ['F', 'M']) {
  eq(B[g].counts.length, (B.hi_s - B.lo_s) / B.bin_s, `field: ${g} bins`);
  ok(B[g].counts.every((c) => int(c, D.MIN_CELL)), `field: every published ${g} bin holds at least 100 finishes`);
  ok(int(B[g].under_lo, D.MIN_CELL) && int(B[g].at_or_over_hi, D.MIN_CELL), `field: both tails of the ${g} bins hold at least 100 finishes (${B[g].under_lo}, ${B[g].at_or_over_hi})`);
}
const nAll = D.tailedTotal(M), nF = D.tailedTotal(B.F), nM = D.tailedTotal(B.M);
eq(field.under.map((u) => u.s), Array.from({ length: (10800 - 4500) / 300 + 1 }, (_, i) => 4500 + 300 * i), 'field: a share under every 5 minutes from 1:15 to 3:00');
for (const u of field.under) {
  eq(u.all, D.sh(D.underMinutes(M, u.s) / nAll), `field.under ${u.s}: all, from the histogram`);
  eq(u.F, D.sh(D.underBins(B, B.F, u.s) / nF), `field.under ${u.s}: recorded women’s, from the bins`);
  eq(u.M, D.sh(D.underBins(B, B.M, u.s) / nM), `field.under ${u.s}: recorded men’s, from the bins`);
}
for (const [g, levels] of [['all', [0.1, 0.25, 0.5, 0.75, 0.9]], ['F', [0.25, 0.5, 0.75]], ['M', [0.25, 0.5, 0.75]]]) {
  eq(Object.keys(field.quantiles[g]).sort(), levels.map((q) => `p${Math.round(q * 100)}`).sort(), `field.quantiles.${g}: levels`);
  for (const q of levels) {
    const v = field.quantiles[g][`p${Math.round(q * 100)}`];
    const bounds = g === 'all' ? D.quantileBounds(M, M.lo * 60, 60, q) : D.quantileBounds(B[g], B.lo_s, B.bin_s, q);
    ok(bounds && v >= bounds[0] && v < bounds[1], `field.quantiles.${g}.p${Math.round(q * 100)} ${v} lies in its bins ${JSON.stringify(bounds)}`);
    ok(Number.isInteger(v) || Number.isInteger(Math.round(v * 10)), `field.quantiles.${g}: seconds or one decimal`);
  }
}
{
  // The median minute is where the cumulative count first reaches half the finishes.
  let seen = M.under_lo, minute = null;
  for (let i = 0; i < M.counts.length && minute === null; i++) { seen += M.counts[i]; if (seen >= nAll / 2) minute = M.lo + i; }
  eq(Math.floor(field.quantiles.all.p50 / 60), minute, 'field: the median sits in the minute where the cumulative count crosses one half');
}
{
  const best = D.densest(M, 30, 40, 300);
  ok(best, 'field.window30: the densest 30 minutes are decided by the published histogram');
  if (best) eq([field.window30.lo_minute, field.window30.share], [best.lo, D.sh(best.count / nAll)], 'field.window30');
}
eq(field.marks.map((m) => m.minutes), [90, 105, 120, 135, 150], 'field: the five round marks');
const count = (m) => (m >= M.lo && m < M.hi ? M.counts[m - M.lo] : NaN);
// A mark whose 50-minute fit window (25 either side) reaches under the published minutes cannot be refitted here: those
// minutes sit in the open tail because each holds under 100 finishes (1:05 held 82 after the stamp correction). Its
// expected count is recounted by the source recount instead, and section 8 requires a fresh passing receipt for it.
const sourceOnlyFits = [];
for (const m of field.marks) {
  eq(m.mark, D.clock(60 * m.minutes), `field.marks ${m.minutes}: label`);
  eq([m.minute_before, m.minute_after], [count(m.minutes - 1), count(m.minutes)], `field.marks ${m.mark}: the minutes either side, from the histogram`);
  if (m.minutes - 25 >= M.lo && m.minutes + 24 < M.hi) {
    const fit = D.localFit(count, m.minutes);
    close(m.expected_minute_before, fit.exp_pre1, 0.05, `field.marks ${m.mark}: the smooth curve refitted in Node`);
  } else {
    ok(m.minutes - 25 < M.lo && m.minutes + 24 < M.hi && M.lo - (m.minutes - 25) <= 5, `field.marks ${m.mark}: only the first minutes of its fit window lie under the published histogram`);
    sourceOnlyFits.push(m.mark);
  }
  close(m.ratio, m.minute_before / m.expected_minute_before, 6e-5, `field.marks ${m.mark}: the ratio is the minute over its expectation`);
  ok(m.ratio_ci95[0] <= m.ratio && m.ratio <= m.ratio_ci95[1] && m.ratio_ci95[0] > 0, `field.marks ${m.mark}: the ratio lies in its bootstrap interval`);
  close(m.cliff, D.r(D.cliffIndex(count, m.minutes), 4), 1e-4, `field.marks ${m.mark}: the cliff index from the histogram`);
}
{
  const a = field.checks.all_usable, e = field.checks.editions_equal;
  eq([a.finishes, a.editions], [counts.use_finish.finishes, counts.use_finish.editions], 'field.checks.all_usable: the usable policy counts');
  ok(a.finishes >= field.cohort.finishes && [a.under_7200, a.under_6300].every((s) => D.isShareOf(s, a.finishes)), 'field.checks.all_usable: exact shares of the usable finishes');
  ok(int(e.editions, D.MIN_EDITIONS) && e.editions <= field.cohort.editions && e.min_finishes === 1000, 'field.checks.editions_equal: editions');
  // /methodology only: every verified edition weighted equally, the same race in verified and unverified years, the
  // verified finishes by country (source-only values; their floors and shapes here, their values in the recount).
  const ea = field.checks.editions_equal_all;
  eq(ea.editions, field.cohort.editions, 'field.checks.editions_equal_all: every verified edition');
  ok(ea.under_7200 > 0 && ea.under_7200 < 1, 'field.checks.editions_equal_all: a share');
  const sr = field.checks.same_race;
  ok(int(sr.races, D.MIN_EDITIONS) && finite(sr.diff_s.p25) && sr.diff_s.p25 <= sr.diff_s.p50 && sr.diff_s.p50 <= sr.diff_s.p75, 'field.checks.same_race: races and ordered quartiles');
  const cs = field.checks.countries;
  ok(cs.length >= 1 && cs.every((c) => /^[A-Z]{2}$/.test(c.label) && int(c.editions, D.MIN_EDITIONS) && int(c.small_editions) && c.small_editions <= c.editions
    && D.isShareOf(c.share, field.cohort.finishes) && Math.round(c.share * field.cohort.finishes) >= D.MIN_CELL), 'field.checks.countries: codes, floors and exact shares of the verified finishes');
  ok(cs.every((c, i) => !i || c.share < cs[i - 1].share || (c.share === cs[i - 1].share && c.label > cs[i - 1].label)), 'field.checks.countries: by share');
  ok(cs.reduce((a, c) => a + c.share, 0) <= 1 + 1e-9 && cs.reduce((a, c) => a + c.editions, 0) <= field.cohort.editions, 'field.checks.countries: within the verified finishes and editions');
  eq(new Set(cs.map((c) => c.label)).size, cs.length, 'field.checks.countries: one row per country');
}

// ---------- 5. women.json: exact recounts; the same-city marathon side from the shards ----------
eq(women.bands.map((b) => [b.lo_s, b.hi_s, b.label]), [[0, 5400, 'Under 1:30'], [5400, 6300, '1:30'], [6300, 7200, '1:45'], [7200, 8100, '2:00'], [8100, 9000, '2:15'], [9000, 9900, '2:30'], [9900, 10800, '2:45'], [10800, null, '3:00+']], 'women: the bands');
eq(women.band_rule, { max_unrecorded: 0.02, min_finishes: 2000, min_recorded_per_band: 100 }, 'women: the band rule');
// The band medians are published from at least 20 editions (analysis/half_women.py MIN_BAND_EDITIONS) and then only
// while the crossing holds with any one edition left out; with fewer qualifying they are left out, never published from
// fewer (15 qualify since the stamp correction, October 30, 2026; review of that day: the floor had been lowered to 3).
eq(women.min_band_editions, 20, 'women: the band medians need 20 editions');
ok(int(women.band_editions_qualifying) && women.band_editions_qualifying <= field.cohort.editions, `women: ${women.band_editions_qualifying} qualifying band editions`);
const bandsPublished = women.band_editions_qualifying >= women.min_band_editions;
if (bandsPublished) {
  eq(women.band_editions.length, women.band_editions_qualifying, `women: all ${women.band_editions_qualifying} qualifying band editions are published`);
  const medians = (rows) => women.bands.map((_, j) => D.npMedian(rows.map((row) => row.F[j] / row.n[j])));
  const cross = D.crossing(medians(women.band_editions), women.bands);
  ok(women.band_editions.every((_, i) => D.crossing(medians(women.band_editions.filter((__, k) => k !== i)), women.bands) === cross), 'women: the crossing holds with any one band edition left out');
} else {
  eq([women.band_editions.length, women.median_share.length, women.cross_s], [0, 0, null], `women: ${women.band_editions_qualifying} band editions are under the 20 the medians need, so none is published`);
}
for (const [i, row] of women.band_editions.entries()) {
  ok(row.n.length === 8 && row.F.length === 8 && row.n.every((v, j) => int(v, women.band_rule.min_recorded_per_band) && int(row.F[j]) && row.F[j] <= v), `women.band_editions[${i}]: eight bands, each at least 100 recorded finishes`);
  ok(row.n.reduce((a, b) => a + b, 0) >= women.band_rule.min_finishes * (1 - women.band_rule.max_unrecorded), `women.band_editions[${i}]: an edition of at least 2,000 finishes`);
}
if (bandsPublished) {
  const bandShares = women.bands.map((_, j) => D.npMedian(women.band_editions.map((row) => row.F[j] / row.n[j])));
  eq(women.median_share, bandShares.map(D.sh), 'women: the median share of each band from the unnamed rows');
  eq(women.cross_s, D.crossing(bandShares, women.bands), 'women: the crossing from the band medians');
}
const womensChart = readJson(`public/data/${women.marathon.file}`);
eq([women.marathon.file, women.marathon.sha256], ['charts/womens-share-by-finish-time.json', manifest.marathon.inputs['charts/womens-share-by-finish-time.json']], 'women: the cited marathon chart');
eq([women.marathon.cross_s, women.marathon.sub3], [womensChart.values.cross, womensChart.values.sub3], 'women: the marathon values equal the cited chart');
const SC = women.same_city;
eq(SC.rule, { half: 'use_sex, >=1,000 finishes, >=100 recorded women and men', marathon: 'not a gender-gap edition, <=2% unrecorded, >=80% of raw records kept, >=1,000 finishes, >=100 of each sex' }, 'women.same_city: the rule');
const labelCities = new Set(Object.keys(policy.same_city_labels));
const pairKeys = new Set();
for (const p of SC.pairs) {
  const where = `women.same_city ${p.city} ${p.year}`;
  ok(labelCities.has(p.city), `${where}: a marathon city of the reviewed label list`);
  ok(!pairKeys.has(`${p.city} ${p.year}`), `${where}: one pair per city and year`);
  pairKeys.add(`${p.city} ${p.year}`);
  for (const side of ['half', 'marathon']) {
    const c = p[side];
    ok(int(c.n, 1000) && int(c.F, D.MIN_CELL) && int(c.M, D.MIN_CELL) && c.F + c.M <= c.n, `${where}: the ${side} side holds at least 1,000 finishes and 100 of each recorded sex`);
  }
  ok(1 - (p.half.F + p.half.M) / p.half.n <= 0.05, `${where}: the half edition’s sex is at least 95% recorded`);
}
eq(SC.pairs.map((p) => `${p.city}\u0000${p.year}`), SC.pairs.map((p) => `${p.city}\u0000${p.year}`).sort(), 'women.same_city: pairs in city and year order');
eq(SC.summary, D.sameCitySummary(SC.pairs), 'women.same_city.summary from the pair counts');
eq(SC.cities, D.cityRows(SC.pairs), 'women.same_city.cities: the mean of each city’s pairs');
ok(SC.all_scope_check.pairs >= SC.summary.pairs && SC.all_scope_check.cities >= SC.summary.cities && SC.all_scope_check.half_higher <= SC.all_scope_check.pairs, 'women.same_city.all_scope_check: a superset of the verified pairs');
let cohort = null;
if (opt.shards) {
  // The marathon side, recounted from the checked-in marathon cohort (scripts/half/marathon.cjs; the cohort holds no
  // name). The check that no half file string equals a recorded runner name read the lookup's profile shards; it runs
  // again from the lookup's name index once that index is checked in (see docs/HALF_MARATHON.md, how it is verified).
  const { loadMarathons } = require('./half/marathon.cjs');
  const { GENDER_GAP } = require('./half/families.cjs');
  cohort = loadMarathons(ROOT);
  eq(cohort.manifestSha, manifest.marathon.cohort_manifest_sha256, 'the cohort read is the bound marathon cohort');
  eq({ eligible: cohort.n, sustained: cohort.slowdowns, dated_editions: cohort.datedEditions, ...(cohort.undated.length ? { undated: cohort.undated } : {}) }, manifest.marathon.counts,
    'the marathon side’s counts, recounted from the cohort');
  const E = cohort.editions.length, n = new Int32Array(E), f = new Int32Array(E), m = new Int32Array(E);
  for (let i = 0; i < cohort.n; i++) { const e = cohort.edition[i]; n[e]++; if (cohort.gender[i] === 2) f[e]++; else if (cohort.gender[i] === 1) m[e]++; }
  const byKey = new Map(cohort.editions.map((ed, e) => [`${ed.city}\u0000${ed.year}`, e]));
  for (const p of SC.pairs) {
    const e = byKey.get(`${p.city}\u0000${p.year}`);
    if (!ok(e !== undefined, `women.same_city ${p.city} ${p.year}: a marathon edition of the adopted release`)) continue;
    eq(p.marathon, { F: f[e], M: m[e], n: n[e] }, `women.same_city ${p.city} ${p.year}: the marathon side recounted from the marathon cohort`);
    const passes = !GENDER_GAP.has(`${p.city}\u0000${p.year}`) && 1 - (f[e] + m[e]) / n[e] <= 0.02 && n[e] >= 0.8 * cohort.rawN[e] && n[e] >= 1000 && f[e] >= 100 && m[e] >= 100;
    ok(passes, `women.same_city ${p.city} ${p.year}: the marathon passes the charts’ sex rule`);
  }
}

// ---------- 6. linked.json and the tool file: consistency ----------
const Q = linked.Q;
eq(Q, Array.from({ length: 19 }, (_, i) => Math.round(0.05 * (i + 1) * 100) / 100), 'linked: the 19 quantile levels');
const S = linked.set;
eq([S.pairs, S.people, S.marathon_editions, S.half_editions], [setB.pairs, setB.people, setB.marathon_editions, setB.half_editions], 'linked.set: the manifest’s set B');
eq(S.women_pairs + S.men_pairs, S.pairs, 'linked.set: recorded women’s and men’s pairs make every pair');
ok(int(S.pairs, D.MIN_CELL) && int(S.marathon_editions, D.MIN_EDITIONS) && S.people <= S.pairs && S.marathon_cities <= S.marathon_editions, 'linked.set: floors');
eq(S.window_days, manifest.link_rules.window_days, 'linked.set: the pairing window');
eq(S.verified_half_share, D.sh(linked.checks.verified.pairs / S.pairs), 'linked.set: the verified half share is the verified pairs over all pairs');
const ov = linked.overall;
const xs = ['p10', 'p25', 'p50', 'p75', 'p90'].map((k) => ov.extra_s[k]);
ok(xs.every((v, i) => !i || v >= xs[i - 1]), 'linked.overall: the extra over double rises with its level');
const ud = ['0', '10', '20', '30', '40'].map((k) => ov.under_double_plus_min[k]);
ok(ud.every((v, i) => D.isShareOf(v, S.pairs) && (!i || v >= ud[i - 1])), 'linked.overall: within double plus 0–40 minutes rises, each an exact share of the pairs');
ok(D.isShareOf(ov.sustained, S.pairs), 'linked.overall: the sustained-slowdown share is an exact share of the pairs');
ok((ov.ratio_p50 > 2) === (ov.extra_s.p50 > 0), 'linked.overall: the multiple and the minutes over double agree in sign');

const GROUP_N = { all: S.pairs, F: S.women_pairs, M: S.men_pairs };
const byH = {};
for (const g of ['all', 'F', 'M']) {
  const ws = linked.windows[g];
  byH[g] = new Map(ws.map((w) => [w.h, w]));
  ok(ws.length >= 2, `linked.windows.${g}: a published range`);
  ws.forEach((w, i) => {
    const where = `linked.windows.${g} ${D.clock(w.h)}`;
    ok(w.h % 60 === 0 && w.h >= 4200 && w.h <= 9900 && (!i || w.h === ws[i - 1].h + 60), `${where}: whole minutes, contiguous, inside 1:10–2:45`);
    ok(int(w.n, D.MIN_CELL) && int(w.e, D.MIN_EDITIONS) && w.e <= w.n && w.e <= S.marathon_editions && w.n <= GROUP_N[g], `${where}: at least 100 pairs from 3 marathon editions`);
    ok(int(w.edge_min, D.MIN_EDGE_SLICE), `${where}: every one-minute edge slice holds at least 10 pairs`);
    ok(w.q.length === 19 && w.q.every((v, k) => finite(v) && (!k || v >= w.q[k - 1])), `${where}: 19 non-decreasing quantiles`);
    ok(w.q.every((v) => Number.isInteger(v) || Math.abs(v * 10 - Math.round(v * 10)) < 1e-6), `${where}: quantiles in seconds or one decimal`);
    ok(D.isShareOf(w.sus, w.n) && D.isShareOf(w.under_double, w.n), `${where}: exact shares of its pairs`);
    ok(finite(w.extra_p50), `${where}: the extra over double`);
    const times = w.marks.map(([t]) => t);
    eq(times, D.markTimes(w.q), `${where}: the marks are the quarter-hours inside p05–p95 nearest the median`);
    w.marks.forEach(([t, s], k) => {
      ok(D.isShareOf(s, w.n), `${where}: the share under ${D.clock(t)} is an exact share of its pairs`);
      const [lo, hi] = D.shareBounds(w.q, Q, t, w.n);
      ok(s >= lo - 1e-12 && s <= hi + 1e-12, `${where}: the share under ${D.clock(t)} (${s}) keeps the bounds of its quantiles [${lo}, ${hi}]`);
      ok(!k || (t > w.marks[k - 1][0] && s >= w.marks[k - 1][1]), `${where}: marks rise with time`);
    });
  });
}
for (const [h, w] of byH.all) {
  const f = byH.F.get(h), m = byH.M.get(h);
  if (f && m) eq(f.n + m.n, w.n, `linked.windows ${D.clock(h)}: recorded women’s and men’s pairs make every pair`);
  if (f) ok(f.n < w.n, `linked.windows ${D.clock(h)}: women’s within all`);
  if (m) ok(m.n < w.n, `linked.windows ${D.clock(h)}: men’s within all`);
}
for (const g of ['F', 'M']) for (const h of byH[g].keys()) ok(byH.all.has(h), `linked.windows.${g} ${D.clock(h)}: inside the all-pairs range`);
// The goal rows: the slowest window whose median is under the goal, recomputed, with clean crossings.
eq(linked.goals.map((g) => g.goal_s), [10800, 12600, 14400, 16200, 18000], 'linked.goals: the five goal pages');
for (const goal of linked.goals) {
  const where = `linked.goals ${D.clock(goal.goal_s)}`;
  const all = D.goalRow(linked.windows.all, goal.goal_s, true);
  ok(all && all.clean, `${where}: a clean crossing in the all-pairs windows`);
  eq(goal.all, all && all.row, `${where}: all pairs`);
  for (const g of ['F', 'M']) {
    const row = D.goalRow(linked.windows[g], goal.goal_s, false);
    ok(!row || row.clean, `${where}: a clean ${g} crossing`);
    eq(goal[g], row ? row.row : null, `${where}: recorded ${g}`);
  }
}
// The sex strata and the checks.
const sx = linked.sexes;
eq(sx.rule, 'half band x marathon city, >=20 pairs per sex', 'linked.sexes: rule');
ok(int(sx.strata, 1) && int(sx.women_lower) && sx.women_lower <= sx.strata, 'linked.sexes: women lower in at most every stratum');
close(sx.diff_points, 100 * (sx.men_std - sx.women_std), 1e-6, 'linked.sexes: the gap is men’s minus women’s');
const C = linked.checks;
ok(C.verified.sexes.women_lower <= C.verified.sexes.strata && C.verified.sexes.strata <= sx.strata, 'linked.checks.verified.sexes: a subset of strata');
const bat = Object.fromEntries(C.battery.members.map((m) => [m.id, m]));
eq(Object.keys(bat), [...BATTERY_IDS], 'linked.checks.battery: the ten weighting members (spec 2.4; verified_federation and verified_road pre-registered October 30, 2026)');
eq([bat.pooled.n, bat.pooled.extra_p50_s, bat.pooled.multiple_p50, bat.pooled.under_double], [S.pairs, ov.extra_s.p50, ov.ratio_p50, ov.under_double_plus_min['0']], 'battery: the pooled member is the overall reading');
eq([bat.verified_halves.n, bat.verified_halves.extra_p50_s, bat.verified_halves.under_double], [C.verified.pairs, C.verified.extra_p50_s, C.verified.under_double], 'battery: verified halves are the verified check');
eq([bat.other_marathons.n, bat.other_marathons.extra_p50_s], [C.other_marathons.pairs, C.other_marathons.extra_p50_s], 'battery: other marathons');
eq([bat.ns_keys_1.n, bat.one_per_person.n], [C.ns_keys_1.pairs, C.one_per_person.pairs], 'battery: rarest names and one pair per person');
eq(C.one_per_person.pairs, S.people, 'linked.checks.one_per_person: one pair per person');
eq([bat.editions_equal_20.n, bat.editions_equal_20.extra_p50_s, bat.editions_equal_20.under_double], [C.editions_equal.editions, C.editions_equal.extra_p50_s, C.editions_equal.under_double], 'battery: editions equal (20 pairs) is the editions-equal check');
ok(bat.editions_equal_100.n <= bat.editions_equal_20.n && bat.city_equal.n <= S.marathon_cities, 'battery: group counts');
for (const m of Object.values(bat)) {
  ok(m.id.startsWith('editions_equal') || m.id === 'city_equal' ? int(m.n, D.MIN_EDITIONS) : int(m.n, D.MIN_CELL), `battery ${m.id}: floors`);
  if (m.id !== 'pooled' && !m.id.startsWith('editions') && m.id !== 'city_equal') ok(m.n < bat.pooled.n, `battery ${m.id}: a subset of the pairs`);
  ok(finite(m.multiple_p50) && finite(m.extra_p50_s) && m.under_double >= 0 && m.under_double < 1, `battery ${m.id}: values`);
  if (!m.id.startsWith('editions') && m.id !== 'city_equal') ok(D.isShareOf(m.under_double, m.n), `battery ${m.id}: an exact share of its pairs`);
}
ok(!!bat.verified_federation && !!bat.verified_road && bat.verified_federation.n <= bat.verified_halves.n && bat.verified_road.n <= bat.verified_halves.n, 'battery: verified_federation and verified_road are subsets of the verified halves');
// The one-verified-half-edition-out variants of verified_halves and verified_federation (pre-registered October 30,
// 2026): the clauses each must pass, as its member does; counts that add up; the worst variant of each clause is the
// member without one edition, at or over the floor, an exact share of its pairs; a clause no variant fails is one its worst
// variant passes, and one some variant fails is one its worst variant fails.
{
  const LO = C.battery.leave_outs || {};
  eq(Object.keys(LO).sort(), Object.keys(D.LEAVE_OUTS).sort(), 'battery.leave_outs: verified_halves and verified_federation');
  const pooledExtra = bat.pooled.extra_p50_s, half = C.battery.pooled_half_p50_s;
  for (const [id, clauses] of Object.entries(D.LEAVE_OUTS)) {
    const x = LO[id];
    if (!ok(x && typeof x === 'object' && bat[id], `battery.leave_outs.${id}: present, with its member`)) continue;
    const keys = clauses.flatMap((c) => D.WORST[c]);
    eq([Object.keys(x.failing).sort(), Object.keys(x.worst).sort()], [[...clauses].sort(), [...keys].sort()], `battery.leave_outs.${id}: its clauses and worst variants`);
    ok(int(x.variants, 1) && int(x.under_floor) && x.under_floor <= x.variants && int(x.failed) && x.failed <= x.variants && x.failed >= x.under_floor, `battery.leave_outs.${id}: counts`);
    ok(x.variants <= bat[id].n && x.variants <= S.half_editions, `battery.leave_outs.${id}: at most one variant per half edition of the member`);
    for (const c of clauses) {
      ok(int(x.failing[c]) && x.failing[c] <= x.failed - x.under_floor, `battery.leave_outs.${id}: failing ${c}`);
      for (const k of D.WORST[c]) {
        const w = x.worst[k];
        if (w === null) { ok(x.under_floor === x.variants && x.failing[c] === 0, `battery.leave_outs.${id}.worst.${k}: null only when every variant is under the floor`); continue; }
        ok(int(w.half_edition) && int(w.left_out, 1) && int(w.n, D.MIN_CELL) && w.n + w.left_out === bat[id].n, `battery.leave_outs.${id}.worst.${k}: the member without one edition, at or over the floor`);
        ok(finite(w.multiple_p50) && finite(w.extra_p50_s) && D.isShareOf(w.under_double, w.n), `battery.leave_outs.${id}.worst.${k}: values, an exact share of its pairs`);
      }
      const worst = D.WORST[c].map((k) => x.worst[k]);
      if (worst.every(Boolean)) eq(worst.every((w) => D.passes(c, w, pooledExtra, half)), x.failing[c] === 0, `battery.leave_outs.${id}: its worst variants pass ${c} exactly when no variant fails it`);
    }
    if (x.worst.multiple_low && x.worst.multiple_high) ok(x.worst.multiple_low.multiple_p50 <= x.worst.multiple_high.multiple_p50, `battery.leave_outs.${id}: the band's two sides in order`);
  }
}
ok(C.no_union_people.pairs <= S.pairs && C.ns_keys_1.pairs <= S.pairs && C.other_marathons.pairs < S.pairs, 'linked.checks: subsets of set B');
// Ruling R6 (lead decision D38, November 14, 2026): every set B reading recounted on the pairs whose two rows both carry
// a high link. A published sensitivity (no guard reads it): a subset of set B over the floors, exact shares, and a null
// where a group is under the floor.
{
  const HL = C.high_links;
  if (HL !== null && ok(HL && typeof HL === 'object', 'linked.checks.high_links: the block or null')) {
    ok(int(HL.pairs, D.MIN_CELL) && HL.pairs <= S.pairs && int(HL.marathon_editions, D.MIN_EDITIONS) && HL.marathon_editions <= S.marathon_editions, 'linked.checks.high_links: a subset of set B over the floors');
    eq(HL.share, D.sh(HL.pairs / S.pairs), 'linked.checks.high_links.share: its pairs over set B’s');
    ok(D.isShareOf(HL.under_double, HL.pairs) && D.isShareOf(HL.sustained, HL.pairs) && finite(HL.multiple_p50) && HL.multiple_p50 > 1 && finite(HL.extra_p50_s), 'linked.checks.high_links: its typical multiple, minutes and exact shares');
    ok(HL.w105 === null || (int(HL.w105.n, D.MIN_CELL) && HL.w105.n <= HL.pairs && D.isShareOf(HL.w105.under_14400, HL.w105.n)), 'linked.checks.high_links.w105: at least 100 pairs and an exact share, or null');
    ok(HL.sexes === null || (int(HL.sexes.strata, 1) && int(HL.sexes.women_lower) && HL.sexes.women_lower <= HL.sexes.strata && Math.abs(100 * (HL.sexes.men_std - HL.sexes.women_std) - HL.sexes.diff_points) < 1e-6), 'linked.checks.high_links.sexes: strata and the standardised gap, or null');
    eq(HL.flagship?.h, Math.floor(C.battery.pooled_half_p50_s / 300 + 0.5) * 300, 'linked.checks.high_links.flagship: the flagship half');
    for (const g of ['F', 'M']) ok(HL.flagship[g] === null || (int(HL.flagship[g].n, D.MIN_CELL) && D.isShareOf(HL.flagship[g].sus, HL.flagship[g].n)), `linked.checks.high_links.flagship.${g}: at least 100 pairs and an exact share, or null`);
  }
}
for (const k of ['verified', 'editions_equal', 'other_marathons', 'ns_keys_1', 'one_per_person']) ok(C[k].w105_under_14400 > 0 && C[k].w105_under_14400 < 1, `linked.checks.${k}: the 1:45 check share`);
ok(C.battery.pooled_half_p50_s >= linked.windows.all[0].h && C.battery.pooled_half_p50_s <= linked.windows.all.at(-1).h, 'linked.checks.battery: the pooled median half lies in the published range');
// /methodology only: the multiple by 5-minute band, the marathon cities, link coverage by city.
{
  const bands = C.multiple_by_band, all = linked.windows.all;
  eq(bands.map((b) => b.h), all.filter((w) => w.h % 300 === 0).map((w) => w.h), 'linked.checks.multiple_by_band: every 5-minute band of the all-pairs range');
  for (const b of bands) {
    const w = all.find((x) => x.h === b.h);
    // Every half in the window lies in [h − 150, h + 150), so the median multiple lies between the median marathon over those ends.
    ok(w && b.ratio_p50 >= D.r(w.q[9] / (b.h + 150), 4) && b.ratio_p50 <= D.r(w.q[9] / (b.h - 150), 4), `linked.checks.multiple_by_band ${b.h}: within the bounds its window's median allows`);
  }
  const cities = C.by_city;
  ok(cities.every((c) => int(c.pairs, D.MIN_CELL) && int(c.e, D.MIN_EDITIONS) && finite(c.multiple_p50) && finite(c.extra_p50_s) && D.isShareOf(c.under_double, c.pairs) && D.isShareOf(c.verified_half_share, c.pairs)
    && (c.mid === null || (int(c.mid.pairs, D.MIN_CELL) && int(c.mid.e, D.MIN_EDITIONS) && c.mid.pairs <= c.pairs && c.mid.e <= c.e && finite(c.mid.extra_p50_s)))), 'linked.checks.by_city: floors and exact shares');
  eq(cities.map((c) => c.city), cities.map((c) => c.city).sort(), 'linked.checks.by_city: in city order');
  ok(cities.reduce((a, c) => a + c.pairs, 0) <= S.pairs && cities.length <= S.marathon_cities && cities.reduce((a, c) => a + c.e, 0) <= S.marathon_editions, 'linked.checks.by_city: within set B');
  // The battery's city_equal member is the median over exactly these cities.
  eq(bat.city_equal.n, cities.length, 'linked.checks.by_city: the city_equal member’s cities');
  close(bat.city_equal.extra_p50_s, D.npMedian(cities.map((c) => c.extra_p50_s)), 0.05, 'linked.checks.by_city: city_equal’s minutes are the median city’s');
  close(bat.city_equal.multiple_p50, D.npMedian(cities.map((c) => c.multiple_p50)), 5e-5, 'linked.checks.by_city: city_equal’s multiple is the median city’s');
  close(bat.city_equal.under_double, D.npMedian(cities.map((c) => c.under_double)), 1e-9, 'linked.checks.by_city: city_equal’s under-double share is the median city’s');
  // Where the pairs come from (verify round 1, October 31, 2026), over every marathon city: the fewest cities, most pairs
  // first (ties by name), holding more than half of the pairs, each at least 100 pairs, no more pairs or editions than set
  // B, and a city that is also in by_city carries by_city's pairs and editions. Minimal: without the last city they hold
  // half or less, and no city outside them holds more pairs than the last (the list is the largest ones).
  const PF = C.pairs_from;
  if (PF !== null) {
    ok(Array.isArray(PF.cities) && PF.cities.length > 0 && PF.cities.length <= S.marathon_cities && PF.cities.every((c) => typeof c.city === 'string' && int(c.pairs, D.MIN_CELL) && int(c.e, 1))
      && new Set(PF.cities.map((c) => c.city)).size === PF.cities.length, 'linked.checks.pairs_from: distinct cities of at least 100 pairs');
    eq(PF.pairs, PF.cities.reduce((a, c) => a + c.pairs, 0), 'linked.checks.pairs_from: its pairs are its cities’');
    ok(PF.cities.every((c, i) => !i || c.pairs < PF.cities[i - 1].pairs || (c.pairs === PF.cities[i - 1].pairs && c.city > PF.cities[i - 1].city)), 'linked.checks.pairs_from: most pairs first, ties by name');
    ok(2 * PF.pairs > S.pairs && 2 * (PF.pairs - PF.cities.at(-1).pairs) <= S.pairs && PF.pairs <= S.pairs && PF.cities.reduce((a, c) => a + c.e, 0) <= S.marathon_editions, 'linked.checks.pairs_from: the fewest cities holding more than half of the pairs');
    for (const c of PF.cities) { const b = cities.find((x) => x.city === c.city); if (b) eq([c.pairs, c.e], [b.pairs, b.e], `linked.checks.pairs_from ${c.city}: by_city’s pairs and editions`); }
    // A by_city city not in the list holds no more pairs than the list's last (the list takes the largest first).
    ok(cities.every((b) => PF.cities.some((c) => c.city === b.city) || b.pairs < PF.cities.at(-1).pairs || (b.pairs === PF.cities.at(-1).pairs && b.city > PF.cities.at(-1).city)), 'linked.checks.pairs_from: no city of by_city outside it holds more pairs than its last');
    if (cohort) for (const c of PF.cities) ok(cohort.editions.some((e) => e.city === c.city), `linked.checks.pairs_from ${c.city}: a marathon city of the adopted release`);
  }
  // other_marathons: set B without the two marathon cities that hold the most pairs (ties by name), named from the data
  // (recorded 2026-11-14 before any build). pairs_from lists the largest cities first under the same order, so its first
  // cities are the ones left out, and the pairs left out are theirs.
  {
    const OW = C.other_marathons.without;
    if (ok(Array.isArray(OW) && OW.length === 2 && OW.every((x) => x && typeof x.city === 'string' && Object.keys(x).length === 1) && OW[0].city !== OW[1].city, 'linked.checks.other_marathons.without: two marathon cities')) {
      const known = new Map([...(PF ? PF.cities : []), ...cities].map((c) => [c.city, c.pairs]));
      if (PF) eq(OW.slice(0, Math.min(2, PF.cities.length)).map((x) => x.city), PF.cities.slice(0, 2).map((c) => c.city), 'linked.checks.other_marathons.without: the cities with the most pairs, as pairs_from orders them');
      if (OW.every((x) => known.has(x.city))) eq(S.pairs - C.other_marathons.pairs, OW.reduce((a, x) => a + known.get(x.city), 0), 'linked.checks.other_marathons: set B without those two cities’ pairs');
      ok(cities.every((b) => OW.some((x) => x.city === b.city) || OW.every((x) => !known.has(x.city) || b.pairs < known.get(x.city) || (b.pairs === known.get(x.city) && b.city > x.city))), 'linked.checks.other_marathons.without: no other city of by_city holds more pairs');
      if (cohort) for (const x of OW) ok(cohort.editions.some((e) => e.city === x.city), `linked.checks.other_marathons.without ${x.city}: a marathon city of the adopted release`);
    }
  }
  const cov = C.coverage;
  ok(Array.isArray(cov) && cov.length >= 2 && cov.every((c) => int(c.finishes, 1000) && D.isShareOf(c.share, c.finishes) && Math.round(c.share * c.finishes) >= D.MIN_CELL), 'linked.checks.coverage: floors (1,000 finishes, 100 linked) and exact shares');
  ok(cov.every((c, i) => !i || c.share < cov[i - 1].share || (c.share === cov[i - 1].share && c.city > cov[i - 1].city)), 'linked.checks.coverage: by share');
  if (cohort) {
    const eligible = new Map();
    for (let i = 0; i < cohort.n; i++) { const city = cohort.editions[cohort.edition[i]].city; eligible.set(city, (eligible.get(city) || 0) + 1); }
    for (const c of cov) eq(c.finishes, eligible.get(c.city), `linked.checks.coverage ${c.city}: the eligible finishes, recounted from the marathon cohort`);
    for (const c of cities) ok(eligible.has(c.city), `linked.checks.by_city ${c.city}: a marathon city of the adopted release`);
  }
}
const guard = D.flagshipGuard(linked);
console.log(JSON.stringify({ flagship_guard: guard }));

// The tool file is linked.json, window for window.
eq([tool.schema_version, tool.family, tool.scope, tool.window_s, tool.Q], [1, 'half-tool', 'linked', 300, Q], 'tools/half-to-full.json: header');
eq(Object.keys(tool.groups).sort(), ['F', 'M', 'all'], 'tools/half-to-full.json: groups');
for (const g of ['all', 'F', 'M']) {
  const ws = linked.windows[g], t = tool.groups[g];
  eq([t.from, t.to], [ws[0].h, ws.at(-1).h], `tools/half-to-full.json ${g}: its range is linked.json’s`);
  eq(t.w, ws.map((w) => [w.n, w.e, w.sus, w.q, w.marks]), `tools/half-to-full.json ${g}: every window equals linked.json’s`);
  const probe = D.windowFor(tool, t.from + 89, g);
  eq(probe && probe.h, t.from + 60, `tools/half-to-full.json ${g}: a typed half reads its nearest whole minute`);
  eq(D.windowFor(tool, t.from - 31, g), null, `tools/half-to-full.json ${g}: nothing outside the range`);
}

// The cards draw their sources' values.
eq(cards.family, 'half-cards', 'cards.json: family');
const card = Object.fromEntries(cards.cards.map((c) => [c.slug, c]));
eq(Object.keys(card), ['half-under-2', 'half-more-women', 'half-double', 'half-same-half'], 'cards.json: the four unnumbered cards');
{
  const u = field.under.find((x) => x.s === 7200);
  const c1 = card['half-under-2'];
  eq([c1.scope, c1.source, c1.values, c1.plot.parts[0].share], ['verified', { file: 'field.json', path: 'under[s=7200].all' },
    { editions: field.cohort.editions, finishes: field.cohort.finishes, men_under_7200: u.M, under_7200: u.all, women_under_7200: u.F }, u.all], 'card half-under-2');
  const c2 = card['half-more-women'];
  // The marathon is the hollow ring and the half the filled dot (the page's key), under the two medians as a signal row.
  eq([c2.scope, c2.plot.a, c2.plot.b, c2.plot.rows], ['verified', 'Marathon', 'Half',
    [{ a: SC.summary.marathon_median, b: SC.summary.half_median, label: 'Typical', tone: 'signal' }, ...SC.cities.map((c) => ({ a: c.marathon, b: c.half, label: c.city }))]],
  'card half-more-women: the typical row and the city rows');
  eq(c2.values, { cities: SC.summary.cities, half_higher: SC.summary.half_higher, half_median: SC.summary.half_median, marathon_median: SC.summary.marathon_median, pairs: SC.summary.pairs }, 'card half-more-women: values');
  const c3 = card['half-double'];
  const [u0, u20] = [ov.under_double_plus_min['0'], ov.under_double_plus_min['20']];
  eq([c3.scope, c3.plot.parts.map((p) => [p.share, p.tone]), c3.values], ['linked', [[u0, 'signal'], [D.sh(u20 - u0), 'ink']],
    { extra_p50_s: ov.extra_s.p50, pairs: S.pairs, under_double: u0, within_20: u20 }], 'card half-double: under double, then within 20 minutes over it');
  const c4 = card['half-same-half'];
  const rows = [5400, 6300, 7200, 8100].filter((h) => byH.F.has(h) && byH.M.has(h));
  const flag = Math.round(linked.checks.battery.pooled_half_p50_s / 300) * 300;
  eq(c4.scope, 'linked', 'card half-same-half: scope');
  // The men's share is the ring and the women's the filled dot, which the signal row lights: the women's share the
  // takeaway prints in orange is the orange mark (round 2 review).
  eq([c4.plot.a, c4.plot.b], ['Recorded men’s', 'Recorded women’s'], 'card half-same-half: the ring is the men’s share, the filled dot the women’s');
  eq(c4.plot.rows, rows.map((h) => ({ a: byH.M.get(h).sus, b: byH.F.get(h).sus, label: D.clock(h), ...(h === flag ? { tone: 'signal' } : {}) })),
    'card half-same-half: the windows at 1:30, 1:45, 2:00 and 2:15, the flagship band the signal row');
  eq(c4.values, Object.fromEntries(rows.flatMap((h) => [[`F_${h}`, byH.F.get(h).sus], [`M_${h}`, byH.M.get(h).sus]]).sort(([a], [b]) => (a < b ? -1 : 1))), 'card half-same-half: values');
}

const withdrawnCards = [];
// The guards the --html page rules follow (section 9), read from the nuggets in section 7.
const pageGuards = {};
// ---------- 7. Words: the half nuggets, deks and tool sentences ----------
{
  const ts = require('typescript');
  for (const ext of ['.ts', '.tsx']) require.extensions[ext] = (mod, filename) => mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX, resolveJsonModule: true },
  }).outputText, filename);
  const resolve = Module._resolveFilename;
  Module._resolveFilename = function (request, ...rest) { return resolve.call(this, request.startsWith('@/') ? path.join(ROOT, request.slice(2)) : request, ...rest); };
  const N = require(path.join(ROOT, 'lib/nuggets/half.ts'));
  const T = require(path.join(ROOT, 'lib/tools/half-to-full.ts'));
  const texts = [];
  const plain = (s) => String(s).replace(/\*/g, '');
  for (const [id, build] of Object.entries(N.HALF_NUGGETS)) {
    const n = build();
    texts.push([`${id} headline`, n.headline], [`${id} fallback`, n.fallback]);
    if (n.key) texts.push([`${id} key`, n.key]);
    if (n.figure) texts.push([`${id} figure`, `${n.figure.value} ${n.figure.sr || ''}`]);
    ok((String(n.headline).match(/\*/g) || []).length <= 2, `${id}: at most one accent`);
  }
  for (const [k, v] of Object.entries(N.halfDeks())) if (typeof v === 'string') texts.push([`deks.${k}`, v]);
  const sexes = N.halfSexesFrom(linked);
  Object.assign(pageGuards, { cities: N.halfCitiesFrom(women).guard, extra: N.halfExtraFrom(linked).guard, sexes: sexes.guard, sexesHeadline: plain(sexes.headline), sexesFallback: plain(sexes.fallback),
    guess: N.halfSexesGuessFrom(linked).guard && N.halfDeks().guess !== null });
  for (const g of ['all', 'F', 'M']) {
    for (const w of linked.windows[g]) {
      const win = T.fromLinked(w);
      texts.push([`tool ${g} ${w.h}`, T.linkedSentence(win, Q, g)], [`tool ${g} ${w.h} slowdown`, T.slowdownSentence(win, g)], ...T.markLabels(win).map((s) => [`tool ${g} mark`, s]));
      // A sex's sentences name recorded sex where they name the marathons (round 4 review, October 30, 2026).
      if (g !== 'all') for (const said of [T.linkedSentence(win, Q, g), T.slowdownSentence(win, g)]) ok(said.includes(`recorded ${g === 'F' ? 'women’s' : 'men’s'} marathon`), `tool ${g} ${w.h}: names recorded sex: ${said}`);
    }
  }
  for (const g of ['F', 'M']) texts.push([`tool too few ${g}`, T.tooFewSentence(tool, g)], [`tool too few ${g} near a half`, T.tooFewSentence(tool, g, 5100)]);
  texts.push(['tool linked line', T.LINKED_LINE], ['tool out of range', T.outOfRangeSentence(tool.groups.all)]);
  for (const goal of linked.goals) for (const [k, v] of Object.entries(T.goalLines(goal))) if (v && k !== 'link') texts.push([`goal ${goal.goal_s} ${k}`, v]);
  texts.push(['not a prediction', T.NOT_A_PREDICTION]);
  // The words of the "From the half" cards (lib/charts/text/half.ts), held to the Top 100's card rules: the guard
  // holds for this build, titles fit 47 characters, one accent, a takeaway of at most 150 characters; a card of records
  // linked by name says so (and it carries both chips, lib/share-pages.ts; scripts/verify-share.cjs checks them); a verified card does not.
  // A card whose takeaway's guard fails for this build is withdrawn, never drawn with words its page has fallen back
  // from: no PNG (the half set of scripts/share/cards.cjs draws only holding cards; --check reports a leftover as an orphan) and no
  // "Save the image" link (--html, section 9).
  const CW = require(path.join(ROOT, 'lib/charts/text/half.ts'));
  const docs = { field, women, linked };
  // The published captions (docs/CHARTS_INSTAGRAM.md, written by node scripts/build-chart-cards.cjs --captions) are the
  // cards' own words: a drawn card's caption is its title and its takeaway as the PNG prints it, and a withdrawn card
  // has none (post-merge review, round 2, October 31, 2026: half-under-2 was re-stamped with new words while its caption
  // kept the old ones).
  const captionsDoc = fs.existsSync(rel('docs/CHARTS_INSTAGRAM.md')) ? fs.readFileSync(rel('docs/CHARTS_INSTAGRAM.md'), 'utf8') : '';
  const halfCaptions = captionsDoc.slice(Math.max(0, captionsDoc.indexOf('\n## From the half (not numbered)\n')));
  for (const c of cards.cards) {
    const said = CW.HALF_CARD_TEXT[c.slug].words(c.values, docs);
    const words = CW.halfCardWords(c, docs);
    const png = fs.existsSync(rel(`public/charts/cards/${c.slug}.png`));
    if (said.guard) ok(halfCaptions.includes(`\n### ${words.title}\n\n\`${c.slug}.png\`\n\n${words.plain}\n`), `card ${c.slug}: its caption in docs/CHARTS_INSTAGRAM.md is not its title and takeaway (node scripts/build-chart-cards.cjs --captions)`);
    else ok(!halfCaptions.includes(`\`${c.slug}.png\``), `card ${c.slug}: withdrawn, but docs/CHARTS_INSTAGRAM.md still carries its caption (node scripts/build-chart-cards.cjs --captions)`);
    ok(said.guard === png, said.guard ? `card ${c.slug}: its guard holds but public/charts/cards/${c.slug}.png is missing (node scripts/build-chart-cards.cjs --set half)`
      : `card ${c.slug}: the takeaway's guard fails for this build, so the card is withdrawn; delete public/charts/cards/${c.slug}.png or rewrite the card's words (${said.fallback})`);
    if (!said.guard) withdrawnCards.push(c.slug);
    for (const t of [said.title, said.titleFallback]) ok(t.length <= 47, `card ${c.slug}: the title "${t}" is over 47 characters`);
    ok((said.headline.match(/\*/g) || []).length === 2, `card ${c.slug}: the takeaway has exactly one *…* accent`);
    ok(words.plain.length <= 150, `card ${c.slug}: the takeaway is ${words.plain.length} characters (at most 150)`);
    ok(/records linked by name/.test(words.plain) === (c.scope === 'linked'), `card ${c.slug}: "records linked by name" exactly when the card is linked`);
    eq(words.chip, c.scope === 'linked' ? 'Includes unverified half results' : null, `card ${c.slug}: the chip only on a linked card`);
    // Each half-to-marathon pair is labelled a comparison between distances (owner decision, November 5, 2026).
    eq(words.distance, c.scope === 'linked' ? DISTANCE : null, `card ${c.slug}: the distance label only on a linked card`);
    // A dumbbell card's key reads in the order its marks run across every row: the form's own key names the ring (a)
    // first, so where b's dot sits left of a's ring in every row the card carries its own key, dot first (post-merge
    // review, round 6, October 31, 2026: half-same-half's key read "○ Recorded men's ● Recorded women's" over rows whose
    // women's dot was always on the left).
    if (c.plot.form === 'dumbbell' && !c.plot.arrow) {
      const bLeft = c.plot.rows.every((r) => r.b < r.a), aLeft = c.plot.rows.every((r) => r.a < r.b);
      const own = [{ label: c.plot.a, tone: 'quiet', mark: 'ring' }, { label: c.plot.b, tone: 'ink', mark: 'dot' }];
      if (bLeft) eq(words.key, [own[1], own[0]], `card ${c.slug}: the b dot sits left of the a ring in every row, so the key names it first`);
      else ok(words.key === null || JSON.stringify(words.key) === JSON.stringify(own) || !aLeft, `card ${c.slug}: the a ring sits left in every row, so the key names it first`);
    }
    texts.push([`card ${c.slug} title`, said.title], [`card ${c.slug} title fallback`, said.titleFallback], [`card ${c.slug} takeaway`, said.headline],
      [`card ${c.slug} fallback`, said.fallback], [`card ${c.slug} kicker`, `${words.kicker} ${words.theme}`]);
  }
  const rules =[...W.BANNED, ...W.HALF_BANNED, ...W.STATUS_WORDS, ...W.VERIFICATION_WORDS];
  for (const [where, text] of texts) {
    const found = W.wordProblems(plain(text), rules);
    ok(!found.length, `${where}: ${found.join(', ')}: ${text}`);
    ok(!W.RELEASE_LABEL.test(text), `${where}: a release label`);
    ok(!/\bran\b/.test(plain(text)) || !/records/.test(plain(text)), `${where}: records are linked, they never ran: ${text}`);
  }
  ok(texts.length > 300, `words: ${texts.length} half sentences checked`);
  // The client sources whose strings show on a half surface (the loader's messages, the predictor's half panel, the
  // story's predictor link, the strip): their string literals and JSX text, comments removed, keep the status and
  // verification words off, since --html sees only the server render (round 4 review, October 30, 2026: the loader's
  // "could not be verified" showed under the chip on a digest mismatch).
  for (const file of ['lib/half.ts', 'components/tools/LinkedPanel.tsx', 'components/half/PredictorLink.client.tsx', 'components/tools/FinishStrip.tsx']) {
    const src = fs.readFileSync(rel(file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
    const strings = [...src.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`|>([^<>{}]*[A-Za-z][^<>{}]*)</g)]
      .map((m) => m[1] ?? m[2] ?? m[3] ?? m[4]).filter((t) => /[A-Za-z]{2,}\s+[A-Za-z]/.test(t));
    ok(strings.length > 0, `${file}: its client strings were read`);
    for (const t of strings) for (const [re, what] of [...W.STATUS_WORDS, ...W.VERIFICATION_WORDS]) ok(!re.test(t), `${file}: ${what} in a string a half surface shows: ${t}`);
  }
}

// ---------- 7b. races/: the half race list, a family of its own (scripts/half/races.cjs; docs/HALF_MARATHON.md rule R6) ----------
const TIERS = require(path.join(ROOT, 'lib/tiers.ts'));
const racesChecked = require('./half/races.cjs').checkRaces({ root: ROOT, dir: opt.data, pin, manifest, policy, T: TIERS, ok, eq });

// ---------- 8. The source-recount receipt ----------
{
  const receiptPath = 'docs/evidence/half/source-recount.json';
  if (ok(fs.existsSync(rel(receiptPath)), `${receiptPath} is missing: run npm run verify:half-source locally (docs/HALF_MARATHON.md)`)) {
    const receipt = readJson(receiptPath);
    eq([receipt.schema_version, receipt.family, receipt.status, receipt.mismatches], [2, 'half-source-recount', 'pass', 0], 'the source recount passed with no mismatches');
    ok(/^\d{4}-\d{2}-\d{2}$/.test(receipt.date), 'the receipt carries a date only');
    const stale = (what) => `the source-recount receipt is stale (${what}): rerun npm run verify:half-source locally`;
    ok(receipt.manifest_sha256 === sha(manifestBytes), stale('the half data were rebuilt'));
    ok(receipt.verify_half_source_sha256 === fileSha('scripts/verify-half-source.cjs'), stale('scripts/verify-half-source.cjs changed'));
    ok(receipt.recount_scripts && receipt.recount_scripts['scripts/verify-half-source.cjs'] === receipt.verify_half_source_sha256, 'the receipt lists the recount script');
    for (const [name, digest] of Object.entries(receipt.recount_scripts || {})) ok(fs.existsSync(rel(name)) && digest === fileSha(name), stale(`${name} changed`));
    ok(receipt.extract_content_sha256 === pin.links.extract_content_sha256, stale('another extract'));
    ok(receipt.identity_sha256 === manifest.links.identity_sha256 && receipt.tier_table_sha256 === pin.half.core.members['EDITION-TIERS.csv'], stale('another identity file or tier table'));
    // The marks whose fit windows reach under the published minutes are recounted only there (section 4).
    if (sourceOnlyFits.length) ok(receipt.files && receipt.files['field.json'] && receipt.files['field.json'].mismatches === 0 && receipt.tolerances && receipt.tolerances['field.json marks[].expected_minute_before'] === 0.05,
      `field.marks ${sourceOnlyFits.join(', ')}: the source recount refits their smooth curve within 0.05`);
    ok(receipt.cohort_manifest_sha256 === sha(cohortBytes), stale('the marathon cohort changed'));
    ok(receipt.policy_sha256 === sha(policyBytes), stale('the policy changed'));
    ok(int(receipt.values_checked, 1000), 'the receipt counts the values it checked');
    if (receipt.counts) {
      const { set_b: recountedSetB, marathon: recountedMarathon, ...recounted } = receipt.counts;
      eq(recounted, policyCounts, 'the recounted policy counts are the manifest’s');
      eq(recountedSetB, setB, 'the recounted set B is the manifest’s');
      eq(recountedMarathon, manifest.marathon.counts, 'the recounted marathon side is the manifest’s');
    } else ok(false, 'the receipt carries its recounted counts');
    eq(Object.keys(receipt.files || {}).sort(), Object.keys(manifest.files).sort(), 'the receipt recounted every published file');
    for (const [name, c] of Object.entries(receipt.files || {})) ok(int(c.values, 1) && c.mismatches === 0, `the receipt recounted ${name} without a mismatch`);
    const text = fs.readFileSync(rel(receiptPath), 'utf8');
    ok(!/"(person_id|record_id|edition_id|runner|name|bib|url)"/.test(text), 'the receipt holds no row data');
  }
}

// ---------- 9. --html: the built pages (spec 9) ----------
if (opt.html) {
  const page = (route) => [`${route.slice(1) || 'index'}.html`, `${route.slice(1)}/index.html`].map((f) => path.join(opt.out, f)).find((f) => fs.existsSync(f));
  ok(page('/half') && page('/stories/half-to-full') && page('/methodology'), `--html needs the build in ${path.relative(ROOT, opt.out)}: run npm run build first`);
  const pages = [];
  (function walk(dir) { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const f = path.join(dir, e.name); if (e.isDirectory()) { if (e.name !== '_next') walk(f); } else if (e.name.endsWith('.html')) pages.push(f); } })(opt.out);
  const routeOf = (file) => '/' + path.relative(opt.out, file).replace(/\\/g, '/').replace(/(\/index)?\.html$/, '').replace(/^index$/, '');
  const noScripts = (html) => html.replace(/<script\b[\s\S]*?<\/script>/g, '').replace(/<template\b[\s\S]*?<\/template>/g, '');
  const textOf = (html) => html.replace(/<span class="sr-only">[\s\S]*?<\/span>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;| /g, ' ').replace(/&amp;/g, '&').replace(/&#x27;|&rsquo;|&#39;/g, '’').replace(/&quot;/g, '"').replace(/\s+/g, ' ');
  // The element that starts at `start` (its start tag) up to its matching end tag.
  const elementAt = (html, start) => {
    const name = /^<([a-zA-Z][\w-]*)/.exec(html.slice(start))[1];
    const re = new RegExp(`<(/?)${name}\\b[^>]*?(/?)>`, 'g');
    re.lastIndex = start;
    let depth = 0, m;
    while ((m = re.exec(html))) {
      if (m[2] === '/') { if (!depth) return html.slice(start, re.lastIndex); continue; }
      depth += m[1] ? -1 : 1;
      if (!depth) return html.slice(start, re.lastIndex);
    }
    return html.slice(start);
  };
  const elements = (html, attrRe) => {
    const out = [];
    // An attribute pattern, or a start-tag pattern when it begins with '<' (/<nav\\b/).
    const re = new RegExp(attrRe.source.startsWith('<') ? `${attrRe.source}[^>]*>` : `<[a-zA-Z][\\w-]*\\b[^>]*${attrRe.source}[^>]*>`, 'g');
    let m;
    while ((m = re.exec(html))) { out.push({ tag: m[0], html: elementAt(html, m.index), index: m.index }); }
    return out;
  };
  const remove = (html, attrRe) => { let h = html; for (const el of elements(h, attrRe).reverse()) h = h.slice(0, el.index) + ' ' + h.slice(el.index + el.html.length); return h; };
  const CHIP = /class="[^"]*\bscope-chip\b[^"]*"/;
  // The distance label (DistanceTag): once on every linked surface and inside every reading repeated as a link that
  // shows a figure or states a reading; never on a half-only figure (owner decision, November 5, 2026).
  const DIST = /class="[^"]*\bdistance-chip\b[^"]*"/;
  // Spec copy that names the tool by its short name (spec 3.2: "Your own half in the predictor →").
  const HTML_ALLOWED = ['Your own half in the predictor'];
  const LINKED_ROUTES = ['/stories/half-to-full'];
  const linkedHref = (href) => LINKED_ROUTES.some((r) => href === r || href.startsWith(`${r}#`) || href.startsWith(`${r}?`));
  const LINKED_FIGURES = [/double it plus/i, /under double the half/i, /linked by name/i, /over double the half/i];
  const methodology = fs.existsSync(path.join(opt.out, 'methodology.html')) ? fs.readFileSync(path.join(opt.out, 'methodology.html'), 'utf8') : '';
  const ids = new Set([...methodology.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  for (const id of ['half-data', 'half-coverage', 'half-linking', 'half-multiple', 'half-field', 'story-half-to-full', 'downloads-half', 'half-cards', 'evidence', 'sustained-slowdown']) ok(ids.has(id), `/methodology has #${id} (spec 5)`);
  // /methodology's half sentences, recounted from the files they read (v4 adoption, October 31, 2026).
  {
    const mtext = textOf(noScripts(methodology));
    const section = (id) => { const at = methodology.search(new RegExp(`\\sid="${id}"`)); return at < 0 ? '' : textOf(noScripts(elementAt(methodology, methodology.lastIndexOf('<', at)))); };
    // AGENTS rule 17: no release tag, no person-ids- name and no snapshot stamp in the page's visible text (the links keep
    // the names in their hrefs; the round-3 review found the half downloads printing them).
    ok(!W.RELEASE_LABEL.test(mtext) && !/\b20\d{6}-\d{4}\b/.test(mtext), `/methodology: a release tag or a snapshot stamp in the visible text (${(mtext.match(W.RELEASE_LABEL) || mtext.match(/\b20\d{6}-\d{4}\b/) || [''])[0]})`);
    const andList = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
    const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
    const word = (k) => WORDS[k] ?? k.toLocaleString('en-US');
    // Where the pairs come from (the limits sentence, twice): linked.checks.pairs_from, the fewest marathon cities, over
    // every marathon city, holding more than half of all pairs ("most pairs are from the Valencia and Warsaw marathons" was
    // runner links v1's reading; verify round 1, October 31, 2026: by_city's cities alone left out the second-largest).
    const PFH = C.pairs_from;
    const top = PFH ? PFH.cities.map((c) => c.city) : [];
    const from = PFH && PFH.pairs * 2 > S.pairs && top.length ? `more than half of the pairs are from ${top.length === 1 ? 'one marathon' : `${word(top.length)} marathons`} (${andList(top)})` : 'the pairs come unevenly from the marathons';
    eq(mtext.split(from).length - 1, 2, `/methodology: the two limits sentences say "${from}"`);
    ok(!/most pairs (?:are|come) from/.test(mtext), '/methodology: no "most pairs are from" left from an earlier link build');
    // The story's method: while the flagship guard fails, the sentence names the clauses that fail, not an earlier build's.
    const story = section('story-half-to-full');
    const pooledM = C.battery.members.find((x) => x.id === 'pooled'), vh = C.battery.members.find((x) => x.id === 'verified_halves');
    if (!D.flagshipGuard(linked)) {
      ok(/so the story shows the pairs under a plain heading and states no reading of its own: its figure is the number of pairs\./.test(story), '#story-half-to-full: the fallback sentence, with the figure as the count');
      eq(/with verified halves only \(/.test(story), !D.passes('extra', vh, pooledM.extra_p50_s, C.battery.pooled_half_p50_s), '#story-half-to-full: names the verified-halves minutes as a reason exactly when that clause fails');
      for (const [id, clauses] of Object.entries(D.LEAVE_OUTS)) {
        const x = C.battery.leave_outs[id];
        for (const c of clauses) {
          const fails = !D.WORST[c].every((k) => x.worst[k] && D.passes(c, x.worst[k], pooledM.extra_p50_s, C.battery.pooled_half_p50_s));
          eq(story.includes(`${x.failing[c].toLocaleString('en-US')} of the ${x.variants.toLocaleString('en-US')} reruns of`) && fails, fails, `#story-half-to-full: names the failing reruns of ${id} (${c}) exactly when they fail`);
        }
      }
    } else ok(/The story states only the pooled reading\./.test(story), '#story-half-to-full: the holding guard\'s sentence');
    // How records are linked: the link-build editions, the two set B signals (review R6) and the producer's hand review.
    const linking = section('half-linking');
    const policyJson = readJson(manifest.policy.file);
    // No coverage boundary and no link editions any more (the link file holds one row for every row of the release), so
    // the page must not carry the 1904 build's sentences about them.
    ok(!/loaded partly before the link build|reloaded after it|loaded after the link build/.test(linking), '#half-linking: no sentence about link-partial or re-timed editions or a coverage boundary');
    ok(/one recorded sex, birth years within two years of each other, and one result per edition/.test(linking), '#half-linking: the identity rule’s three screens');
    ok(new RegExp(`at most ${manifest.link_rules.ns_keys_max} age keys per name and recorded sex`).test(linking) && /spelling variant of the name/.test(linking), '#half-linking: the age-key cap and the variant-union clause');
    {
      const coverage = section('half-coverage');
      const tc = manifest.policy.counts.tier_check;
      ok(coverage.includes(`${tc.badge.toLocaleString('en-US')} half-marathon editions carry that tier`), '#half-coverage: the badge-tier editions, counted');
      ok(coverage.includes(`${tc.never_stamp.toLocaleString('en-US')} editions, among them`), '#half-coverage: the never-stamp list, counted');
      if (tc.badge !== tc.verified_usable) ok(coverage.includes(`${tc.verified_usable.toLocaleString('en-US')} of the ${tc.badge.toLocaleString('en-US')} editions supply the verified figures`), '#half-coverage: both numbers of the verified pool, and why they differ');
      for (const x of policyJson.tiers.course_suspected_short) ok(coverage.includes(String(x.year)) && coverage.includes(x.city), `#half-coverage: names the course-suspected-short edition ${x.city} ${x.year}`);
      ok(!/snapshot’s edition metadata|earlier corrected metadata/.test(coverage), '#half-coverage: no sentence about the 1904 snapshot’s stamps');
    }
    const sb = manifest.policy.counts.set_b;
    const closeDays = Number(/^CLOSE_MARATHON_DAYS = (\d+)$/m.exec(fs.readFileSync(rel('analysis/half_pairs.py'), 'utf8'))?.[1]);
    ok(linking.includes(`${sb.halves_in_two_or_more_pairs.toLocaleString('en-US')} halves are in two or more pairs, and ${sb.pairs_with_a_close_marathon.toLocaleString('en-US')} pairs have another eligible marathon of the record within ${closeDays} days`), '#half-linking: the two set B signals (review R6) with the builder\'s window');
    ok(/accepted or rejected some merges on how a half time fits a marathon time, so the tails of the multiple partly reflect the link build/.test(linking), '#half-linking: the time-screened links (review R5)');
    {
      const flat = linking.replace(/\s+/g, ' ').replace(/“ /g, '“').replace(/ ”/g, '”');
      ok(flat.includes(`a comparison between distances, so every figure of pairs carries the label “${DISTANCE}”, and no statistic on these pages pools half and marathon finishes`), '#half-linking: says each pair is a comparison between distances, names the label and that no statistic pools both distances');
    }
    ok(!/1\.85|outside .{0,20}3\.0|false links? (?:at|of) about/.test(linking), '#half-linking: no ratio-based false-link figure (review R5)');
    // The producer's evaluation (the pin's producer_review, a claim): the hold-out set's size and recall, and the
    // variant hold-out's recall, as the pin holds them.
    const rv = pin.links.producer_review;
    if (rv) {
      const pctOf = (x) => `${(x * 100).toFixed(1)}%`;
      const B = rv.labelled_sets.find((x) => /^B\b/.test(x.set)), Dv = rv.labelled_sets.find((x) => /^D\b/.test(x.set));
      if (ok(!!B, 'the pin’s producer review names a hold-out set (B)')) {
        ok(linking.includes(`hold-out set of ${B.pairs.toLocaleString('en-US')} pairs`) && linking.includes(`linked ${pctOf(B.recall)} of the pairs that were`), '#half-linking: the producer’s hold-out set and its recall');
        if (Dv) ok(linking.includes(`it linked ${pctOf(Dv.recall)}`), '#half-linking: the producer’s recall on nickname and spelling-variant pairs');
      }
    }
  }
  // /methodology names the half releases and the policy file in words, their tags in the addresses only (AGENTS.md rule
  // 17; round 4 review, October 31, 2026: three tags were link text). Tags are removed with no space, so a name broken
  // into parts for wrapping still reads whole.
  if (methodology) {
    const plain = noScripts(methodology).replace(/<style\b[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, '');
    const hit = /half-dataset-|half-snapshot-|runner-links-|half-policy-|pace-notes-marathon-half|pace-notes-CORE-|person-ids-/.exec(plain);
    ok(!hit, `/methodology: a half release tag or the policy file's dated name in visible copy: …${hit ? plain.slice(Math.max(0, hit.index - 60), hit.index + 40) : ''}…`);
    // Nor a file name that carries a pinned release's date stamp ("half-20261029-1133.sqlite.zst.part00"; round 5: the
    // source files' names were link text). The stamps are read from every tag and asset name in the pin (schema 3 since
    // the v4 adoption: the stamp reference replaces metadata_correction, applies_to replaces pairs_with; merged from
    // fix/half-followups round 5, October 31, 2026).
    const ref = ((pin.stamps || {}).never_stamp || {}).reference || {};
    const stamps = [...new Set([pin.half.tag, pin.half.key, pin.half.private_tag, pin.links.tag, pin.links.key, pin.links.private_tag, pin.links.applies_to, ref.tag, ref.asset,
      pin.half.checksums?.asset, pin.half.core?.asset, pin.half.core?.folder, '20261112',
      ...Object.keys(pin.half.assets || {}), ...Object.keys(pin.links.assets || {})]
      .flatMap((name) => String(name || '').match(/20\d{6}/g) || []))];
    ok(stamps.length > 0, '/methodology: the pin names its date stamps');
    for (const stamp of stamps) {
      const at = plain.indexOf(stamp);
      ok(at < 0, `/methodology: a half release's date stamp ${stamp} in visible copy: …${at >= 0 ? plain.slice(Math.max(0, at - 60), at + 40) : ''}…`);
    }
    // While half.cities falls back, the methodology sentence about /half's same-city beat states no direction either
    // (AGENTS.md rule 13; round 5: it gave "the half had the larger women's share in 9 of them, by a median 16.8
    // points" and "the half was higher in 42 of 42 pairs" under /half's plain heading).
    if (pageGuards.cities === false) {
      const field = elements(noScripts(methodology), /id="half-field"/)[0];
      const said = field ? textOf(field.html) : '';
      ok(field && /same city, same year/i.test(said), '/methodology: #half-field has its same-city paragraph');
      const hitCity = /larger women’s share in \d|half was higher|half had the larger|by a median [\d.]+ points|more women/i.exec(said);
      ok(!hitCity, `/methodology: the same-city sentence states a direction while half.cities falls back: …${hitCity ? said.slice(Math.max(0, hitCity.index - 60), hitCity.index + 60) : ''}…`);
    }
    // How many years each city's same-city row pools is coverage, so /methodology says it (from women.json's pairs) and
    // /half does not (AGENTS.md rule 15; November 4, 2026: /half had put "6 years" under each city).
    {
      const field = elements(noScripts(methodology), /id="half-field"/)[0];
      const said = field ? textOf(field.html.replace(/<!--[\s\S]*?-->/g, '')).replace(/\s+/g, ' ') : '';
      const runsOf = (ys) => {
        const out = [];
        for (let i = 0; i < ys.length;) { let j = i; while (j + 1 < ys.length && ys[j + 1] === ys[j] + 1) j++; out.push(j > i ? `${ys[i]}–${ys[j]}` : String(ys[i])); i = j + 1; }
        return out.length < 2 ? out.join('') : `${out.slice(0, -1).join(', ')} and ${out[out.length - 1]}`;
      };
      const items = SC.cities.map((c, i) => {
        const ys = [...new Set(SC.pairs.filter((p) => p.city === c.city).map((p) => p.year))].sort((a, b) => a - b);
        eq(ys.length, c.pairs, `women.same_city ${c.city}: a pair a year`);
        return `${c.city}’s${i ? '' : ' row pools'} ${c.pairs.toLocaleString('en-US')} ${c.pairs === 1 ? 'year' : 'years'} (${runsOf(ys)})`;
      });
      const want = `one a year, so ${items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`}.`;
      ok(said.includes(want), `/methodology: #half-field says the years each city's row pools, from women.json ("${want}")`);
    }
  }
  let surfaces = 0, readings = 0;
  for (const file of pages) {
    const route = routeOf(file);
    const raw = fs.readFileSync(file, 'utf8');
    const html = noScripts(raw);
    for (const m of html.matchAll(/href="\/methodology#((?:story-)?half-[\w-]+)"/g)) ok(ids.has(m[1]), `${route}: links /methodology#${m[1]}, which /methodology does not have`);
    // A link that opens the pace calculator or the predictor on a half names the time too: without one the calculator
    // showed its marathon default, a half marathon in 4:00:00 (post-merge review, round 2, October 31, 2026), and the
    // predictor its built-in example half without the example's label (round 3).
    for (const m of html.matchAll(/href="(\/tools\/(?:pace-calculator|predictor)\?[^"]*)"/g)) {
      const q = new URLSearchParams(m[1].split('?')[1].replace(/&amp;/g, '&'));
      if (q.get('d') === 'half') ok(/^\d:\d\d:\d\d$/.test(q.get('t') || ''), `${route}: the tool link ${m[1]} opens on a half with no time (t=H:MM:SS)`);
    }
    for (const slug of withdrawnCards) ok(!html.includes(`/charts/cards/${slug}.png`), `${route}: links the withdrawn card ${slug}`);
    const scoped = elements(html, /data-half-scope="(?:verified|linked|usable|races)"/);
    const links = elements(html, /data-half-link="linked"/);
    for (const el of links) {
      readings++;
      const own = /^<a\b/.test(el.tag) ? [/href="([^"]*)"/.exec(el.tag)?.[1] || ''] : [];
      const inner = [...el.html.slice(el.tag.length).matchAll(/<a\b[^>]*href="([^"]*)"/g)].map((m) => m[1]);
      const toLinked = [...own, ...inner].filter(linkedHref);
      ok(own.length ? linkedHref(own[0]) && !inner.some(linkedHref) : toLinked.length === 1, `${route}: a reading marked data-half-link is a link to a linked page, or wraps exactly one (${JSON.stringify([...own, ...inner])})`);
      ok(!CHIP.test(el.html), `${route}: a reading repeated as a link carries no chip`);
      // A reading link that shows a figure carries the distance label as plain words inside it (a link holds no link);
      // a figure-free pointer carries none.
      const labels = elements(el.html, DIST);
      // The index rows (/research, /stories) set their figure in .irow-figure since the shared row (December 22, 2026).
      const figure = /class="[^"]*\b(?:big-number|irow-figure)\b/.test(el.html);
      eq(labels.length, figure ? 1 : 0, `${route}: a reading repeated as a link carries the distance label exactly when it shows a figure`);
      for (const l of labels) ok(!/^<a\b/.test(l.tag), `${route}: the distance label inside a reading link is not a link`);
      ok(!/half marathon finishes|half finishes|came in under 2:00/i.test(textOf(el.html)), `${route}: a reading link holds no other half figure`);
    }
    // A stated half reading outside the half pages (who holds pace's way into the half story) carries one label beside
    // its link.
    for (const el of elements(html, /data-half-said="stated"/)) eq(elements(el.html, DIST).length, 1, `${route}: a stated half reading carries the distance label`);
    // Outside the half surfaces the label appears only in a reading link or beside a stated reading.
    {
      let rest = html;
      for (const re of [/data-half-scope="(?:verified|linked|usable|races)"/, /data-half-link="linked"/, /data-half-said="stated"/]) rest = remove(rest, re);
      if (route !== '/methodology') ok(!DIST.test(rest), `${route}: a distance label outside a half-to-marathon figure`);
    }
    if (!scoped.length) {
      if (route !== '/methodology') ok(!CHIP.test(html), `${route}: a scope chip outside any half surface`);
      continue;
    }
    for (const whole of scoped) {
      surfaces++;
      const scope = /data-half-scope="(verified|linked|usable|races)"/.exec(whole.tag)[1];
      // A surface of every usable result (how halves are paced) sits at the foot of a verified page: each is read apart.
      const el = scope === 'usable' || scope === 'races' ? whole : { tag: whole.tag, html: remove(whole.html, /data-half-scope="usable"/) };
      const chips = elements(el.html, CHIP).length;
      const own = elements(remove(el.html, /data-half-link="linked"/), DIST).length;
      if (scope === 'linked') {
        eq(chips, 1, `${route}: a linked surface carries exactly one scope chip`);
        eq(own, 1, `${route}: a linked surface carries exactly one distance label ("${DISTANCE}")`);
      } else if (scope === 'usable') {
        // Mostly unverified results: the chip is not optional. No pair of distances, so no distance label; and the 10 km
        // time is never a half of the race, a split of it or the marathon's metric (docs/HALF_MARATHON.md, rule R5).
        eq(chips, 1, `${route}: the pacing surface carries exactly one scope chip`);
        eq(own, 0, `${route}: the pacing surface carries no distance label`);
        ok(Boolean(pacing), `${route}: a pacing surface without a published pacing family`);
        const said = textOf(remove(el.html, CHIP));
        for (const [re, what] of [[/sustained slowdowns?/i, '"sustained slowdown"'], [/\bhalfway\b|\bhalf-way\b/i, '"halfway"'], [/\bsecond half\b|\bfirst half\b/i, 'a half of the race'], [/\bsplits?\b/i, '"split"'], [/\bmarathons?\b(?<!half marathons?)/i, 'the marathon']]) {
          const hit = re.exec(said);
          ok(!hit, `${route}: ${what} on the pacing surface: …${hit ? said.slice(Math.max(0, hit.index - 40), hit.index + 40) : ''}…`);
        }
        for (const re of LINKED_FIGURES) ok(!re.test(said), `${route}: the pacing surface shows a linked figure (${re})`);
      } else if (scope === 'races') {
        // The race list: every year carries its own tier label (the tier module's elements), so no chip; no pair of
        // distances; no pooled figure. A time stands only in a row whose label is a verified tier and whose labels
        // name no gun timing and no mark; the list ranks nothing.
        eq(chips, 0, `${route}: the race list carries no scope chip (each year carries its tier)`);
        eq(own, 0, `${route}: the race list carries no distance label`);
        ok(elements(el.html, TIERS.TIER_LABEL_CLASS).length > 0, `${route}: the race list draws its labels with the tier module`);
        const said = textOf(el.html);
        for (const re of LINKED_FIGURES) ok(!re.test(said), `${route}: the race list shows a linked figure (${re})`);
        for (const row of el.html.match(/<tr\b[\s\S]*?<\/tr>/g) || []) {
          const cells = (row.match(/<t[dh]\b[\s\S]*?<\/t[dh]>/g) || []);
          if (cells.length !== 4 || /<th\b[^>]*scope="col"/.test(row)) continue;
          const time = textOf(cells[3]).trim();
          if (time === '—') continue;
          ok(/^\d:\d\d:\d\d$/.test(time), `${route}: a median finish as h:mm:ss (${time})`);
          ok(/data-tier="stamped(?:_weaker_source)?"/.test(cells[1]) && !/data-timing=/.test(cells[1]) && !/suspected/i.test(textOf(cells[1])), `${route}: a time on a year that may not show one: ${textOf(row).slice(0, 80)}`);
        }
        for (const [re, what] of [[/\bfastest\b|\bslowest\b|\bquickest\b/i, 'a ranking word'], [/\brank(?:ed|ing|s)?\b/i, 'a rank'], [/\bwinners?\b|\bbib\b/i, 'a winner or a bib']]) ok(!re.test(said), `${route}: ${what} on the race list`);
      } else {
        eq(chips, 0, `${route}: a verified surface carries no scope chip`);
        eq(own, 0, `${route}: a half-only surface carries no distance label outside a reading link`);
        const rest = textOf(remove(el.html, /data-half-link="linked"/));
        for (const re of LINKED_FIGURES) ok(!re.test(rest), `${route}: a verified surface shows a linked figure outside a reading link (${re})`);
      }
      if (route !== '/methodology') {
        // The tier module's label elements say "Verified", "Unverified" and "Held for review" by design: exempt as the chip is, and nothing else.
        const words = textOf(remove(remove(remove(el.html, CHIP), DIST), TIERS.TIER_LABEL_CLASS));
        for (const [re, what] of [...W.STATUS_WORDS, ...W.VERIFICATION_WORDS]) ok(!re.test(words), `${route}: ${what} on a half surface`);
        // The word rules apply to the half content itself: the chapter rail, navigation, the chapter's next card, the
        // feedback block and reading links repeat other pages' words.
        let content = el.html;
        // On the race list a race's name and place are the release's own words: data, not copy.
        for (const re of [/<aside\b/, /<nav\b/, /class="[^"]*\bchapter-end\b[^"]*"/, /class="[^"]*crumbs\b[^"]*"/, /class="[^"]*\bpage-feedback\b[^"]*"/, /data-half-link="linked"/, CHIP, DIST,
          ...(scope === 'races' ? [/class="[^"]*\brace-(?:name|place)\b[^"]*"/] : [])]) content = remove(content, re);
        const t = [...W.ALLOWED, ...HTML_ALLOWED].reduce((acc, a) => acc.split(a).join(' '), textOf(content));
        for (const [re, what] of [...W.BANNED, ...W.HALF_BANNED]) {
          const hit = re.exec(t);
          ok(!hit, `${route}: ${what} on a half surface: …${hit ? t.slice(Math.max(0, hit.index - 40), hit.index + 40) : ''}…`);
        }
      }
    }
    for (const el of elements(html, CHIP)) {
      ok(/Includes unverified half results/.test(textOf(el.html)) && /href="\/methodology#half-coverage"/.test(el.html), `${route}: the chip reads "Includes unverified half results" and links /methodology#half-coverage`);
      ok(!/\d/.test(textOf(el.html)), `${route}: the chip carries no numbers`);
    }
    for (const el of elements(html, DIST)) {
      eq(textOf(el.html).trim(), DISTANCE, `${route}: the distance label's words`);
      if (/^<a\b/.test(el.tag)) ok(/href="\/methodology#half-linking"/.test(el.tag), `${route}: the distance label links /methodology#half-linking`);
    }
    // "Records linked by name": the first mention on a page is the term link to /methodology#half-linking.
    // The distance label links /methodology#half-linking too; the term link is the first link in running text.
    const main = remove(html.slice(Math.max(0, html.indexOf('<main'))), DIST);
    const at = textOf(main).search(/linked by name/i);
    if (at >= 0) {
      const firstLink = /<a\b[^>]*href="\/methodology#half-linking"[^>]*>([\s\S]*?)<\/a>/.exec(main);
      ok(firstLink && /linked by name/i.test(textOf(firstLink[1])) && textOf(main.slice(0, firstLink.index)).search(/linked by name/i) < 0, `${route}: the first "records linked by name" is the term link to /methodology#half-linking`);
    }
    if (route === '/stories/half-to-full') {
      ok(at >= 0, `${route}: says "records linked by name"`);
      ok(textOf(main).includes('Not a prediction.'), `${route}: "Not a prediction." under the scrubbed chart`);
      // The table's "Over double" adds up with its row: Typical − 2 × Half, in the printed whole minutes (round 4
      // review, October 30, 2026: after a 2:45 half "5:57" beside "+30 min" made 6:00).
      const bands = elements(html, /id="hf-bands"/)[0];
      const minutesOf = (t) => { const m = /^(\d+):(\d\d)$/.exec(t.trim()); return m ? Number(m[1]) * 60 + Number(m[2]) : NaN; };
      const heads = bands ? [...bands.html.matchAll(/<th scope="col">([\s\S]*?)<\/th>/g)].map((m) => textOf(m[1]).trim()) : [];
      const [hi, ti, xi] = ['Half', 'Typical', 'Over double'].map((h) => heads.indexOf(h));
      const rows = bands ? [...bands.html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => textOf(c[1]).trim())).filter((r) => r.length === heads.length && r[0] !== 'Half') : [];
      ok(hi === 0 && ti > 0 && xi > 0 && rows.length >= 10, `${route}: the half-by-half table has its Half, Typical and Over double columns (${rows.length} rows)`);
      for (const r of rows) {
        const over = Number(r[xi].replace(/\s*min$/, '').replace('−', '-'));
        ok(minutesOf(r[ti]) - 2 * minutesOf(r[hi]) === over, `${route}: after a ${r[hi]} half, Typical ${r[ti]} is double plus ${r[xi]}`);
      }
      ok(!/more after a slower one/.test(textOf(main)), `${route}: the scale note promises no rise the windows do not show`);
      // While half.extra falls back, no slot states its reading: not the line under the scrubbed chart either ("Typical:
      // double the half plus 24 min …; 5 in 100 came in under double."; post-merge review, round 2, October 31, 2026).
      if (pageGuards.extra === false) ok(!/double the half (plus|minus)|came in under double/i.test(textOf(main)), `${route}: no "double the half plus" or "under double" reading while half.extra falls back`);
    }
    for (const el of elements(html, /id="goal-pace-half"/)) {
      ok(/data-half-scope="linked"/.test(el.tag), `${route}: the half-before panel is a linked surface`);
      ok(textOf(el.html).includes('Not a prediction.'), `${route}: "Not a prediction." in the half-before panel`);
      // Its heading names the half and states no reading: the share under the goal it had led with had no guard of its
      // own (round 4 review, October 31, 2026).
      const h2 = /<h2\b[^>]*id="goal-pace-half-title"[^>]*>([\s\S]*?)<\/h2>/.exec(el.html);
      const said = h2 ? textOf(h2[1]).trim() : '';
      ok(/^Marathons after a \d:\d\d half marathon\.$/.test(said), `${route}: the half-before heading states no reading ("${said}")`);
    }
    for (const el of elements(html, /id="half-field"/)) ok(/data-half-scope="verified"/.test(el.tag), `${route}: the observed half panel is a verified surface`);
    // The same-city table's gap is the row's Half minus its Marathon as printed (round 4 review, October 31, 2026: from
    // the unrounded shares three rows did not add up, Berlin 2016 25.7% and 38.6% beside +13.0).
    if (route === '/half') {
      const t = elements(html, /id="hf-cities"/)[0];
      const heads = t ? [...t.html.matchAll(/<th scope="col"[^>]*>([\s\S]*?)<\/th>/g)].map((m) => textOf(m[1]).trim()) : [];
      const [mi, hi, di] = ['Marathon', 'Half', 'Gap, points'].map((h) => heads.indexOf(h));
      const rows = t ? [...t.html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => textOf(c[1]).trim())).filter((r) => r.length === heads.length && r[0] !== 'City') : [];
      ok(mi > 0 && hi > 0 && di > 0 && rows.length === women.same_city.pairs.length, `${route}: the same-city table has its Marathon, Half and Gap columns, a row per pair (${rows.length})`);
      const tenths = (v) => Math.round(Number(v.replace('%', '').replace('−', '-').replace('+', '')) * 10);
      for (const r of rows) ok(tenths(r[hi]) - tenths(r[mi]) === tenths(r[di]), `${route}: ${r[0]} ${r[1]}: Half ${r[hi]} minus Marathon ${r[mi]} is the printed gap ${r[di]}`);
    }
    // The charts' own figures, recounted from the published files (December 23, 2026, review round 4): the opening
    // histogram's two shares add to 100; each round time's extra finishes are its count less the whole expected count, so
    // the column and the two counts of the line over it add up, with 2:00's the tallest while its column is the signal;
    // and the change of pace names its median and the two sides of level, one hundred between them.
    if (route === '/half') {
      const opener = elements(html, /id="finish-times"/)[0];
      const faster = Math.round(pacing ? pacing.overall.faster * 100 : NaN), median = Math.round(pacing ? pacing.overall.median * 100 : NaN);
      const under = /(\d+)% under 2:00/.exec(opener ? textOf(opener.html).replace(/\s+/g, ' ') : ''), rest = /(\d+)% at 2:00 or over/.exec(opener ? textOf(opener.html) : '');
      const share2 = field.under.find((u) => u.s === 7200).all;
      ok(rest && Number(rest[1]) === 100 - Math.round(share2 * 100) && (!under || Number(under[1]) + Number(rest[1]) === 100), `${route}: the opening histogram's share at 2:00 or over is one hundred less the share under it (${rest && rest[0]})`);
      const extra = elements(html, /class="[^"]*\bhalf-extra\b/)[0];
      const shown = extra ? [...extra.html.matchAll(/<text\b[^>]*class="viz-label[^"]*"[^>]*>([+−][\d,]+)<\/text>/g)].map((m) => m[1]) : [];
      const want = field.marks.map((m) => m.minute_before - Math.round(m.expected_minute_before));
      eq(shown, want.map((v) => `${v < 0 ? '−' : '+'}${Math.abs(v).toLocaleString('en-US')}`), `${route}: the extra finishes over the round times' columns`);
      const lit = extra ? [...extra.html.matchAll(/half-extra-bar (m-signal|m-context)/g)].map((m) => m[1] === 'm-signal') : [];
      const two = field.marks.findIndex((m) => m.minutes === 120);
      ok(lit.length === want.length && lit.every((on, i) => !on || (i === two && want.every((v, j) => j === i || v < want[i]))), `${route}: the signal column is 2:00's, and the tallest`);
      const change = elements(html, /id="pace"/)[0];
      const words = change ? textOf(change.html).replace(/\s+/g, ' ') : '';
      if (/the typical half\D/.test(words) && /class="half-typical"/.test(change.html)) {
        ok(words.includes(`${median}% slower, the typical half`) && new RegExp(`${faster}% of halves ?sped up`).test(words) && new RegExp(`${100 - faster}% of halves ?slowed`).test(words), `${route}: the change of pace names its median (${median}%) and the shares either side of level (${faster}%, ${100 - faster}%)`);
        // 2026-12-23 (round 5): each names the share ("28% of halves sped up"); "28% faster" beside "3% slower" read as a pace.
        // The shares divide at the ink line at 0%, not at the orange median (December 23, 2026): the line stands left of
        // the median and each share is written outside it, the faster one left and the slower one right.
        const place = (re) => Number(re.exec(change.html)?.[1]);
        const level = place(/class="half-level" x="([\d.]+)%"/), middle = place(/class="half-typical" x="([\d.]+)%"/);
        const left = place(new RegExp(`x="([\\d.]+)%"[^>]*>${faster}% of halves<`)), right = place(new RegExp(`x="([\\d.]+)%"[^>]*>${100 - faster}% of halves<`));
        ok(left < level && level < middle && middle < right, `${route}: the shares stand either side of the line at no change (${left} < ${level} < ${middle} < ${right})`);
      }
    }
    // The same-city beat names each city alone: how many years a row pools is coverage, said on /methodology only
    // (AGENTS.md rule 15; November 4, 2026: round 2 had put "6 years" under each city and "Oslo over 6 years" in the
    // chart's label).
    if (route === '/half') {
      const beat = elements(html, /id="two-distances"/)[0];
      const labels = beat ? [...beat.html.matchAll(/aria-label="([^"]*)"/g)].map((m) => textOf(m[1])).join(' ') : '';
      const seen = beat ? `${textOf(beat.html)} ${labels}` : '';
      const hit = /\b\d+\s+years?\b|\bover\s+\d/i.exec(seen);
      ok(beat && !hit && !/dumbbell-note/.test(beat.html), `${route}: the same-city beat states no coverage (years pooled) in its rows or label: …${hit ? seen.slice(Math.max(0, hit.index - 40), hit.index + 40) : ''}…`);
    }
    // While half.cities falls back, its beat states no direction in any slot: no "typically" in the dumbbell's label,
    // no Typical row and no row drawn as the signal (post-merge review, October 30, 2026: the row and the label still
    // gave the two medians the dek had withdrawn).
    if (route === '/half' && pageGuards.cities === false) {
      const beat = elements(html, /id="two-distances"/)[0];
      ok(beat && !/typically/i.test(beat.html) && !/>Typical</.test(beat.html) && !/is-highlight|is-signal/.test(beat.html), `${route}: the same-city beat states no reading while half.cities falls back`);
    }
    // The guess's heading never gives its answer away: while the guess is up, the beat's H2 is half.sexes's neutral
    // line, and its reading comes with the reveal (post-merge review, October 30, 2026). The static page carries that
    // reveal too, in a <noscript>, while half.sexes holds (round 3: without JavaScript no element held the reading).
    if (route === '/stories/half-to-full' && pageGuards.guess) {
      const h2 = /<h2\b[^>]*id="women-men-title"[^>]*>([\s\S]*?)<\/h2>/.exec(html);
      const said = h2 ? textOf(h2[1]).replace(/\s+/g, ' ').trim() : '';
      ok(said === pageGuards.sexesFallback && said !== pageGuards.sexesHeadline, `${route}: the guess's heading is the neutral line, not the reading ("${said}")`);
      const quiet = [...html.matchAll(/<noscript>([\s\S]*?)<\/noscript>/g)].map((m) => textOf(m[1]).trim()).join(' ');
      ok(quiet.includes(pageGuards.sexesHeadline) === pageGuards.sexes, `${route}: the guess's no-script answer carries half.sexes's reading exactly while its guard holds (${pageGuards.sexes})`);
    }
    // The story's search description: half.extra's reading only under its guard, then half.sexes's under its own, else
    // the neutral line; a linked reading there names its scope (post-merge review, round 3, October 31, 2026).
    if (route === '/stories/half-to-full') {
      const meta = /<meta name="description" content="([^"]*)"/.exec(raw);
      const desc = meta ? textOf(meta[1]) : '';
      if (pageGuards.extra === false) ok(!/double it plus|over double|under double/i.test(desc), `${route}: no half.extra reading in the description while it falls back ("${desc}")`);
      if (pageGuards.extra === false) {
        const stated = desc.startsWith(pageGuards.sexesHeadline.replace(/\.$/, ''));
        ok(stated === pageGuards.sexes && (!stated || /records linked by name/.test(desc)) && (pageGuards.sexes || !/fewer|more/i.test(desc)), `${route}: the description states half.sexes's reading, with its scope, exactly while its guard holds (${pageGuards.sexes}): "${desc}"`);
      }
    }
    // Who holds pace's way into the half story states a direction ("recorded women’s marathons had fewer sustained
    // slowdowns after a half marathon in the same time, too"; round 6, October 31, 2026: "after the same half marathon"
    // read as the same race under "Same race, same finish minute"), naming whose marathons, its measure and, as its term link before it,
    // its scope, only while the H1's reading (holds.title), the beat's (holds.unmask) and half.sexes's guards all hold,
    // recounted here from demographics.json; otherwise it is a pointer with no direction (post-merge review, round 3,
    // October 31, 2026: the link followed no guard; round 4: under the H2's recorded men "fewer … too" named no group).
    if (route === '/stories/who-holds-pace') {
      const o = readJson('public/data/insights/demographics.json').overall;
      const pooled = o.pooled_men_block - o.pooled_women_block, matched = o.men_block - o.women_block;
      const stateIt = o.women_slowdown > 0 && o.men_slowdown > 1.5 * o.women_slowdown && pooled > 0 && matched > 0 && matched / pooled >= 2 && pageGuards.sexes;
      const ways = links.map((el) => textOf(el.html).trim());
      ok(ways.length === 1, `${route}: one way into the half story (${JSON.stringify(ways)})`);
      for (const way of ways) {
        ok(!/\bsame half(?: marathon)?\b(?! time)/i.test(way), `${route}: the way into the half story names the half's time as what was held equal, not "the same half marathon" (read as the same race; round 6): "${way}"`);
        if (stateIt) {
          const line = elements(html, /data-half-said="stated"/)[0];
          ok(/^recorded women’s marathons had fewer sustained slowdowns\b/i.test(way) && /\btoo\b/.test(way) && line && /<a\b[^>]*href="\/methodology#half-linking"[^>]*>records linked by name<\/a>/.test(line.html), `${route}: the stated way names whose marathons, its measure and its scope ("${way}")`);
        } else ok(!/\b(?:too|fewer|more|less|far)\b/i.test(way) && !elements(html, /data-half-said="stated"/).length, `${route}: a guard fails, so the way into the half story states no direction ("${way}")`);
      }
    }
  }
  ok(surfaces >= 2 && readings >= 1, `--html: ${surfaces} half surfaces and ${readings} reading links found`);
  console.log(JSON.stringify({ html: { pages: pages.length, surfaces, readings } }));
}

const seconds = Math.round((Date.now() - started) / 100) / 10;
if (problems.length) {
  console.error(`verify-half: ${problems.length} problem${problems.length === 1 ? '' : 's'} in ${checks} checks:`);
  for (const p of problems.slice(0, 60)) console.error(`  - ${p}`);
  if (problems.length > 60) console.error(`  … and ${problems.length - 60} more`);
  process.exit(1);
}
console.log(JSON.stringify({ half: 'ok', checks, files: Object.keys(files).length, shards: !!cohort, seconds }));
