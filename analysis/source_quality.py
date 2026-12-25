"""Reviewed, release-specific edition exclusions; never infer them from row counts.

The complete source export is retained. These rules select the analytical cohort,
independently of the feature engine's gender-dependent ``valid_splits`` flag.
"""
import hashlib
import json
from pathlib import Path


RELEASE = 'private-export-20260911-1107'
RULES = [
    ('Honolulu', 2016, 'invalid_split_grid', 'Producer explicitly force-dropped this incomplete 5 km grid.'),
    ('Rotterdam', 2012, 'invalid_split_grid', 'Producer explicitly force-dropped this incomplete 5 km grid.'),
    ('Eindhoven', 2009, 'invalid_split_grid', 'Producer explicitly force-dropped this incomplete 5 km grid.'),
    ('Eindhoven', 2010, 'invalid_split_grid', 'Producer explicitly force-dropped this incomplete 5 km grid.'),
    ('Frankfurt', 2019, 'invalid_split_grid', 'Producer explicitly force-dropped this 5 km grid; numerically plausible rows are not reinstated.'),
    ('New York', 2008, 'incomplete_ingestion', 'Release notes identify a partial live-ingestion snapshot of only 200 records.'),
    ('Chicago', 2016, 'incomplete_ingestion', 'Producer handoff identifies this 6,512-record edition as incomplete and on HOLD.'),
    ('Tokyo', 2026, 'selected_field', 'Source notes identify top-500 PDFs, not a representative full marathon field.'),
    ('Amsterdam', 2025, 'unreconciled_hold', 'Source audit marks HOLD: 23,328 listed versus 23,325 retrieved. This conservative hold does not establish a large bias from the three missing records.'),
    ('Valencia', 2017, 'incomplete_ingestion', 'Source audit marks HOLD: 3,373 listed detail pages missing; the observed records also lack 20 km.'),
]
LATEST_RELEASE = 'private-export-20260912-0934'
LATEST_RULES = [
    (city, year, 'unreconciled_hold',
     'Previously partial ingestion has grown to 38,047 records, but source-total reconciliation and explicit completion evidence are absent; keep the prior hold pending review.')
    if (city, year) == ('New York', 2008) else (city, year, category, reason)
    for city, year, category, reason in RULES
] + [
    ('Valencia', 2018, 'incomplete_ingestion', 'Producer handoff retains an incomplete/HOLD status; the edition also lacks the observed 20 km checkpoint.'),
]

# Reviewed October 16, 2026 for htw-db-2026-10-16-1652 (docs/REFRESH_20261016_1652.md and
# docs/evidence/2026-10-16/refresh-1652/edition-policy-review.json hold the measured evidence).
# The release is not append-only: Chicago 2018/2019 and Frankfurt 2019 were reloaded with new IDs,
# and Paris 2014-2018 checkpoints were rewritten in place. Decisions, in brief:
# - Carried unchanged: the four producer force-dropped grids, New York 2008 (no new evidence since
#   the reviewed 0934 hold), Amsterdam 2025, Valencia 2017 and 2018.
# - Chicago 2016 is released: its 0934 hold described a 6,512-record partial load. It is now 40,554
#   records, both finish-order lists run to their slowest finishers with no gaps, it sits 31 above
#   the outside finisher total, and the producer's freeze notes and the owner name only Chicago 2015
#   as partial in this snapshot.
# - Frankfurt 2019 changes to a hold: its records are now the real 2019 race (the producer's registry
#   says complete and winner-verified), but the producer's feature engine still force-drops it.
# - New, from producer flags: Chicago 2015 (partial), Oslo 2026 (INCOMPLETE), Amsterdam 2020 (virtual).
# - New, from top-finisher lists or a cut-off finisher set: Tokyo 2016-2018 (500 per sex, as Tokyo
#   2026) and Boston 2013 (the race was stopped, so no finish is slower than 4:45).
# - New, from three audit screens applied to every edition (thresholds fixed before reading the
#   results by edition; none uses edition size):
#   (a) residue: under 5% of an edition's finishers have a usable grid (Paris 2014-2018);
#   (b) outcome-selective timing: at least 75% of the fastest finish quartile but under 50% of the
#       slowest passes the timing checks (Gold Coast 2024, Auckland 2018, Dubai 2025, plus Barcelona
#       2019 and Eindhoven 2026), the next edition is Washington 2017 at 55.6% (kept, noted);
#   (c) mixed timing bases: at least 25% of complete grids finish at or before 40 km or run the last
#       2.195 km faster than 2:00/km (New York 2007, Barcelona 2019, Eindhoven 2026); the next
#       edition is Warsaw 2025 at 12.4% (kept, noted).
#   Plus two loads the audit found broken: Amsterdam 2023 (finish loaded on 17 of 16,030 records)
#   and Melbourne 2015 (about 500 of some 6,000 finishers, 26 repeated records).
# Reasons are shown to visitors (/runners, course pages), so they avoid rank words ("fastest" and the like), which the
# course pages' copy check rejects; reworded October 17, 2026 before the final calculation, decisions unchanged.
_PARIS_1652 = {2014: (40, 38672, 99), 2015: (70, 40261, 98), 2016: (526, 41795, 97), 2017: (11, 41734, 99), 2018: (11, 42522, 98)}
RELEASE_1652 = 'htw-db-2026-10-16-1652'
RULES_1652 = [
    rule for rule in LATEST_RULES if rule[:2] not in {('Chicago', 2016), ('Frankfurt', 2019), ('Tokyo', 2026)}
] + [
    ('Frankfurt', 2019, 'unreconciled_hold',
     'The earlier, wrongly dated records were replaced by the real 2019 race, which the producer lists as complete, '
     'but the producer\u2019s feature engine still drops this edition from its valid set. Held until the producer reconciles the two.'),
    ('Tokyo', 2026, 'selected_field',
     'Source notes identify top-500 result PDFs, not a representative full marathon field; the 770 records are all men.'),
    ('Chicago', 2015, 'incomplete_ingestion',
     'Producer notes say this edition was still being loaded when the snapshot was taken: 27,186 records, loaded in finish '
     'order and stopping at 5:31:05 for women and 4:45:16 for men, about three quarters of the field.'),
    ('Oslo', 2026, 'incomplete_ingestion',
     'Producer marks this edition INCOMPLETE: 3,461 of 3,462 listed runners were retrieved. One missing record is unlikely '
     'to bias the results; the edition is held until the producer completes it.'),
    ('Amsterdam', 2020, 'invalid_split_grid',
     'Producer notes mark this a virtual edition (the race on the course was cancelled in 2020), so these times are not '
     'checkpoint timings from the race course.'),
    ('Amsterdam', 2023, 'incomplete_ingestion',
     'The finish time was loaded for only 17 of 16,030 records, although 40 km is present for 16,008; the 14 complete '
     'grids are what is left, not a sample of the field.'),
    ('Melbourne', 2015, 'incomplete_ingestion',
     'Only about 500 of the roughly 6,000 finishers were loaded, from individual result pages, and 24 runners appear two or '
     'three times under name variants; the records are neither the full field nor a sample of it.'),
    ('Boston', 2013, 'selected_field',
     'The race was stopped after the bombings near the finish, so the recorded finishers are only those who finished before '
     'the course closed (none slower than 4:45). A finisher set cut off by finish time is not comparable with other editions.'),
] + [
    ('Tokyo', year, 'selected_field',
     f'Exactly 500 women and 500 men, the first 500 of each to finish (the last at {slowest}): a top-finisher list, not the '
     'full field of more than 30,000 finishers.')
    for year, slowest in [(2016, '3:35:49'), (2017, '3:29:26'), (2018, '3:27:07')]
] + [
    ('Paris', year, 'invalid_split_grid',
     f'This release rewrote the edition\u2019s 10\u201340 km checkpoints in place; 25 km is now blank for about {blank}% of '
     f'records, and the {kept:,} complete grids left of {finishers:,} finishes include leftover impossible timings, so they '
     'are not a sample of the field.')
    for year, (kept, finishers, blank) in sorted(_PARIS_1652.items())
] + [
    ('New York', 2007, 'invalid_split_grid',
     'The 25\u201340 km checkpoints are missing for about a third of finishers, and 40% of the complete grids have an impossible '
     'last section (checkpoint times include the start delay, the finish does not). The 40% of finishers that pass the '
     'timing checks are not a sample of the field.'),
    ('Barcelona', 2019, 'invalid_split_grid',
     'The checkpoint times include the start delay but the finish does not: half of the complete grids have an impossible '
     'last section, and the finishers that pass the timing checks are mostly the faster, earlier starters (80% of the quarter '
     'with the shortest finish times, 18% of the quarter with the longest).'),
    ('Eindhoven', 2026, 'invalid_split_grid',
     'Our audit, not the producer, flags this edition: its checkpoints mix two timing bases (the 5 km reading came from '
     'separate runner pages). 1,880 of 4,466 complete grids put the finish at or before 40 km, and the rows that pass the '
     'timing checks still run 5\u201310 km up to about 30% slower than 10\u201315 km.'),
    ('Gold Coast', 2024, 'invalid_split_grid',
     'The 35 km mat stopped recording partway through the field: 35 km is missing for 2,729 of 8,665 finishers, almost all '
     'of them slower ones, so complete timings survive for 95% of the quarter with the shortest finish times but 1% of the '
     'quarter with the longest.'),
    ('Auckland', 2018, 'invalid_split_grid',
     'The 40 km mat stopped recording partway through the field: 40 km is missing for 685 of 1,654 finishers, so complete '
     'timings survive for 97% of the quarter with the shortest finish times and none of the quarter with the longest.'),
    ('Dubai', 2025, 'invalid_split_grid',
     'The 40 km mat stopped recording late in the race: 40 km is missing for 267 of 1,809 finishers, almost all of them '
     'slower ones, so complete timings survive for nearly all of the three quarters with the shortest finish times but 41% '
     'of the quarter with the longest.'),
]
# Reviewed October 21, 2026 for private-export-20261021-1050 (docs/REFRESH_20261021_1050.md; the screens ran on
# 0829, whose race records 1050 repeats except the sex of 7,356 Valencia 2025 women, set from their category).
# Against 1652 the release is append-only apart from the virtual Amsterdam 2020, which it drops: 412,943 records are
# added (Chicago 2005-2014 and 2021, Valencia 2025, the rest of Chicago 2015) and no kept record changed.
# - Released: Chicago 2015 (load finished, 0.7% above the official count), Frankfurt 2019 (the producer's feature
#   engine that dropped it is gone; listed complete), Amsterdam 2025 (producer hold lifted) and Oslo 2026 (the
#   shortfall is official finishers with no 5 km split, who cannot pass the timing checks).
# - New producer holds: London 2015-2018 and 2021-2024, Stockholm 2025, Vienna 2022-2024. Owner decision (October 21,
#   2026, verbatim "Keep London 2025-26"): London 2025 and 2026 stay in despite the hold (2.8% and 0.5% short).
# - New from producer record flags: Madrid 2023 (25 km mat about 0.6 km early) and Auckland 2017 (30 km mat about
#   0.4 km late) shift a checkpoint for every finisher.
# - Chicago 2005: the mirror image of screen (b): 15 km is missing mostly for faster finishers.
# - Chicago 2007: the heat-shortened race. The producer flags 1,734 finishes as re-routed onto a shortened course; the
#   whole edition leaves, as Boston 2013 did, because the finishers with full timings are cut off by the closure.
# New York 2008 and Amsterdam 2023, now producer holds, stay out; their reasons now cite the producer's hold.
RELEASE_1050 = 'private-export-20261021-1050'
_RELEASED_1050 = {('Chicago', 2015), ('Frankfurt', 2019), ('Amsterdam', 2025), ('Oslo', 2026), ('Amsterdam', 2020)}
_REWORDED_1050 = {
    ('New York', 2008):
        'Producer marks this edition HOLD while it re-checks the official finisher count: 38,047 records against 37,790 '
        'listed finishers.',
    ('Amsterdam', 2023):
        'Producer marks this edition HOLD for a re-pull of the finish times: the finish was loaded for only 17 of 16,030 '
        'records, although 40 km is present for 16,008, so the 14 complete grids are what is left, not a sample of the field.',
}
_LONDON_1050 = {2021: (22226, 35596, '37.6', 37), 2022: (31145, 40619, '23.3', 39), 2023: (34064, 43965, '22.5', 31),
                2024: (46567, 53000, '12.1', None)}
_VIENNA_1050 = {2022: (2574, 4803, '46.4'), 2023: (5659, 6111, '7.4'), 2024: (6111, 7459, '18.1')}
RULES_1050 = [
    (city, year, category, _REWORDED_1050.get((city, year), reason))
    for city, year, category, reason in RULES_1652 if (city, year) not in _RELEASED_1050
] + [
    ('London', year, 'unreconciled_hold',
     f'Producer marks this edition HOLD: only {loaded:,} of about {official:,} official finishers were loaded, without '
     '5 km splits, so no finish has a complete set of checkpoint timings.')
    for year, (loaded, official) in [(2015, (1200, 37793)), (2016, (909, 39140)), (2017, (1520, 39487)),
                                     (2018, (33995, 40220))]
] + [
    ('London', year, 'unreconciled_hold',
     f'Producer marks this edition HOLD: {loaded:,} of {official:,} official finishers were loaded ({short}% short)'
     + (f', and women are {women}% of them against 42–44% in 2019, 2025 and 2026' if women else '')
     + '. Held until the producer re-pulls it.')
    for year, (loaded, official, short, women) in sorted(_LONDON_1050.items())
] + [
    ('Stockholm', 2025, 'unreconciled_hold',
     'Producer marks this edition HOLD: 17,051 of 18,864 official finishers were loaded (9.6% short). Held until the '
     'producer re-pulls it.'),
] + [
    ('Vienna', year, 'unreconciled_hold',
     f'Producer marks this edition HOLD: {loaded:,} of {official:,} official finishers were loaded ({short}% short), and '
     'the producer is checking whether the official count includes other categories. Held until the two are reconciled.')
    for year, (loaded, official, short) in sorted(_VIENNA_1050.items())
] + [
    ('Madrid', 2023, 'invalid_split_grid',
     'The producer flags the 25 km mat as sitting about 0.6 km early, so every finisher’s 20–25 km section is short '
     'and 25–30 km long; the checkpoint timings do not measure the sections they are labelled with.'),
    ('Auckland', 2017, 'invalid_split_grid',
     'The producer flags the 30 km mat as sitting about 0.4 km late, so every finisher’s 25–30 km section is long '
     'and 30–35 km short; the checkpoint timings do not measure the sections they are labelled with.'),
    ('Chicago', 2005, 'invalid_split_grid',
     '15 km is missing for 58.7% of finishers, more often for those with shorter finish times, so complete timings survive '
     'for 16% of the quarter with the shortest finish times and 52% of the quarter with the longest: they are not a sample '
     'of the field.'),
    ('Chicago', 2007, 'selected_field',
     'The race was cut short in the heat: the course closed after about 3.5 hours and runners still on it were re-routed. '
     'The producer flags 1,734 recorded finishes, missing their 30–40 km checkpoints, as finishes on a shortened course, '
     'and no recorded finish is slower than 7:13 (8:15 or later in every other Chicago year). A finisher set cut off when a '
     'race was stopped is not comparable with other editions.'),
]
# Reviewed November 4, 2026 for master-20261103b, adapted by analysis/adapt_master.py (docs/REFRESH_20261103b.md;
# evidence in docs/evidence/2026-11-04/release-master-20261103b/). Against 1050 the adapted records repeat every 1050
# record byte for byte except Amsterdam 2023 (16,013 finishes filled in place, 39 records added) and add New York 2026
# (61,062 records); the per-edition checksums of the other 297 editions are unchanged. The virtual Amsterdam 2020 stays
# out of CORE, as in 1050. RULES_1050 carries forward, decisions unchanged, with these changes:
# - Released: New York 2008 (the producer now lists it complete: 38,047 finishes against 38,096 official, -0.13%; the
#   1050 hold was this re-check, and the earlier 200-record partial load is long replaced) and Amsterdam 2023 (complete:
#   16,069 against 16,069; the finish column, whose absence was the 1050 reason, is filled). Both pass the timing screens
#   (98.27% and 98.82% timing-eligible; 98.3/96.7% and 98.9/98.4% of the quarters with the shortest and longest finishes;
#   1 and 0 mixed-basis grids). New York 2026 is new and not listed: the producer stamped it (-0.14% against the
#   provisional official count) and it passes the screens (98.64%, 99.8/95.2%, 0).
# - Master carries no hold field, so the reasons that said "Producer marks this edition HOLD" now cite the producer's
#   current status, which for every one of them is partial; counts and the other words are unchanged. The two Valencia
#   reasons, which cited older hold notes, cite the same status and the facts its reason gives.
# - London 2025 and 2026 stay in under the owner's October 21, 2026 decision ("Keep London 2025-26"; lib/kept-holds.json).
RELEASE_MASTER_20261103B = 'master-20261103b'
_RELEASED_MASTER_20261103B = {('New York', 2008), ('Amsterdam', 2023)}
_PARTIAL = 'The producer lists this edition as partial'
_REWORDED_MASTER_20261103B = {
    ('Valencia', 2017):
        f'{_PARTIAL}: 3,373 listed detail pages returned errors and were not loaded; the observed records also lack 20 km.',
    ('Valencia', 2018):
        f'{_PARTIAL} and its source note says incomplete; the edition also lacks the observed 20 km checkpoint.',
}
RULES_MASTER_20261103B = [
    (city, year, category, _REWORDED_MASTER_20261103B.get((city, year), reason.replace('Producer marks this edition HOLD', _PARTIAL)))
    for city, year, category, reason in RULES_1050 if (city, year) not in _RELEASED_MASTER_20261103B
]
# Reviewed November 14, 2026 for pace-notes-marathon-half-20261113-1113, adapted by analysis/adapt_combined.py (evidence
# in docs/evidence/2026-11-14/release-20261113-1113/). The release widens the marathon side from 299 editions to 2,688
# with rows (2,684 once the adapter's row rule is applied) and gives every edition a verification tier, so this policy
# is a rule, not a hand list (lead decision D3 of the adoption plan, 2026-11-14). An edition is counted only when
# (1) its split tier is `splits`; (2) its tier is stamped, weaker-source stamped or partial; (3) it is stamped, or it
# is partial and its finishes with a time are within 5% of its official finisher count; (4) it passes the three
# screens of the October 16 review, with the thresholds fixed then (under 5% usable; at least 75% against under 50%;
# at least 25% mixed); and (5) it is not a reviewed exception. Every other edition with rows is listed, with one
# category and a reason a visitor can read. The list is frozen as data in analysis/edition-policy-20261113-1113.json
# (the rule in words, the thresholds, the reviewed exceptions, the counted editions and the list, each with a digest);
# docs/evidence/2026-11-14/release-20261113-1113/policy.py rebuilds it from the adapted input and the screens and
# fails on any difference, and this module refuses the file when its digest is not the one pinned here.
# - Reviewed exceptions: the 39 decisions of RULES_MASTER_20261103B, categories unchanged and reasons word for word
#   except two whose numbers follow the adapted records (Eindhoven 2026: 1,877 of 4,463 complete grids; Tokyo 2018:
#   seven of its 1,000 rows are left out by the row rule), and Honolulu 2021-2025 (`mixed_distance_list`: the producer
#   says non-marathon rows may remain after the 2,158 it removed).
# - London 2025 and 2026 need no exception: the producer lists them as partial with 97.2% and 99.5% of the official
#   count, so the rule counts them and the owner's October 21, 2026 decision ("Keep London 2025-26") holds by rule;
#   lib/kept-holds.json has no entry for this release.
# - New categories, all from the rule: finish_time_only, held_for_review, unverified, partial_coverage.
# Changed the same day by the lead's rulings on the first reconciliation (adoption plan, "M1 result and the lead's
# rulings"):
# - R2 and D19: the adapter keeps four small editions whose every row carried a layout flag, and writes each race's
#   registry label as `city`, so the policy names an edition by that label and lists 2,487 of 2,688 editions.
# - R4, two levels of use: an edition left out only because it is unverified, or partial and outside the coverage band,
#   whose split grid passes the three screens, keeps an own-record view (`own_record` in the frozen file and in
#   OWN_RECORD below): a runner's own sections may be shown with the edition's tier, and nothing of it enters a pooled
#   statistic or a peer comparison. Every other edition that is not counted gives recorded times only.
# - R8: an output of this release carries the policy's digest and counts, not the list; the list, with each edition's
#   counts, is one published file (public/data/edition-policy.json, analysis/build_edition_policy.py), and every
#   reader checks that file against the digest its output states.
RELEASE_20261113_1113 = 'pace-notes-marathon-half-20261113-1113'
POLICY_FILE_20261113_1113 = Path(__file__).with_name('edition-policy-20261113-1113.json')
POLICY_FILE_SHA256_20261113_1113 = 'fe5707e1e436ef894726e7fd6bcb6f1482762f360539af001f9721a971f475a2'
# Reviewed December 25, 2026 for pace-notes-marathon-half-20261223-1812 (evidence in docs/evidence/2026-12-25/
# release-20261223-1812/): the rule, its thresholds and its 44 reviewed exceptions are the November release's, unchanged.
# The release adds 173 marathon editions and removes none, and changes no record of the others, so every decision above
# stands with the same reason. One exception is added, for one of the new editions: Dallas 2012, whose 327 results are one
# division of the field (selected_field; by the rule alone it would read as unverified). The 201 counted editions are the
# same: the only new editions that are verified and have
# split times (The Woodlands 2018 and 2019) have checkpoints at 10 and 30 km alone, so no finish has a complete grid
# (screen a). Three unverified December editions with full grids (Valencia, Philadelphia and Sacramento 2026) keep an
# own-record view, which makes 35.
RELEASE_20261223_1812 = 'pace-notes-marathon-half-20261223-1812'
POLICY_FILE_20261223_1812 = Path(__file__).with_name('edition-policy-20261223-1812.json')
POLICY_FILE_SHA256_20261223_1812 = '7884b4d0e57a680a84fc11f5d3ba4db029e2048738668db193324743dbe065ab'


def frozen_policy(path, sha256, tag):
    """The (city, year, category, reason) rules of a frozen policy file and the editions among them that keep an
    own-record view, refused when the file is not the reviewed one."""
    data = Path(path).read_bytes()
    if hashlib.sha256(data).hexdigest() != sha256:
        raise RuntimeError(f'{Path(path).name} is not the reviewed edition policy (its digest differs from the one analysis/source_quality.py pins); '
                           'rebuild it with its policy.py and review the difference before any calculation')
    document = json.loads(data)
    if document['tag'] != tag:
        raise RuntimeError(f'{Path(path).name} is the policy of another release')
    rules = [(row['city'], row['year'], row['category'], row['reason']) for row in document['editions']]
    return rules, frozenset((row['city'], row['year']) for row in document['editions'] if row['own_record'])


RULES_20261113_1113, OWN_RECORD_20261113_1113 = frozen_policy(POLICY_FILE_20261113_1113, POLICY_FILE_SHA256_20261113_1113, RELEASE_20261113_1113)
RULES_20261223_1812, OWN_RECORD_20261223_1812 = frozen_policy(POLICY_FILE_20261223_1812, POLICY_FILE_SHA256_20261223_1812, RELEASE_20261223_1812)
REVIEWED_POLICIES = {RELEASE: RULES, LATEST_RELEASE: LATEST_RULES, RELEASE_1652: RULES_1652, RELEASE_1050: RULES_1050,
                     RELEASE_MASTER_20261103B: RULES_MASTER_20261103B, RELEASE_20261113_1113: RULES_20261113_1113,
                     RELEASE_20261223_1812: RULES_20261223_1812}
# The frozen policy file of each release that has one: linked_universe reads the adopted release's.
POLICY_FILES = {RELEASE_20261113_1113: POLICY_FILE_20261113_1113, RELEASE_20261223_1812: POLICY_FILE_20261223_1812}
# Releases whose policy says, for each edition it leaves out, whether a record of it keeps an own-record view (R4).
OWN_RECORD = {RELEASE_20261113_1113: OWN_RECORD_20261113_1113, RELEASE_20261223_1812: OWN_RECORD_20261223_1812}
# Releases whose outputs carry the policy's digest and counts while the list is one published file (R8).
LISTED_IN_ONE_FILE = {RELEASE_20261113_1113, RELEASE_20261223_1812}
EDITIONS_FILE = 'edition-policy.json'   # under public/data
EDITION_COLUMNS = ['city', 'year', 'category', 'reason', 'own_record', 'raw_records', 'deduplicated_records', 'timing_eligible_excluded']
METHOD = ('Apply the reviewed source-quality edition exclusions for this exact export after the timing checks. '
          'Known invalid split grids (including grids with no complete set of checkpoints, grids that mix timing bases, a '
          'checkpoint that stopped recording partway through the field and a virtual edition), incomplete ingestion, '
          'finish-time-only editions, editions not reconciled with the official finisher count (held for review, never '
          'checked against an independent count, or listed by the producer as partial and outside the margin the '
          'edition policy allows), lists that mix in other distances and selected fields '
          '(a top-finisher list, or finishers cut off when a race was stopped) do not contribute to the analyses or prior '
          'benchmarks. Report source exclusions separately; an already invalid timing row is not counted twice. Missing age '
          'or recorded gender alone does not exclude an otherwise eligible finish from the overall cohort. Other sparse '
          'editions are not declared incomplete merely from their size.')


def release_tag(source):
    provenance = Path(source) / 'provenance.json'
    return json.loads(provenance.read_text()).get('release_tag') if provenance.exists() else None


def canonical_sha256(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=False).encode()).hexdigest()


def policy_metadata(tag):
    """The policy of a release as data: its rules and their digest. Version 2 (a release in OWN_RECORD) adds to each
    rule whether the edition keeps an own-record view; version 1 is unchanged, so the digests of earlier releases are."""
    active = tag in REVIEWED_POLICIES
    own = OWN_RECORD.get(tag)
    rules = [{'city': city, 'year': year, 'category': category, 'reason': reason, **({} if own is None else {'own_record': (city, year) in own})}
             for city, year, category, reason in REVIEWED_POLICIES[tag]] if active else []
    payload = {'version': 1 if own is None else 2, 'release_tag': tag, 'reviewed_edition_policy': active, 'editions': rules}
    payload['policy_sha256'] = canonical_sha256(payload)
    payload['script_sha256'] = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
    return payload


def install_policy(db, source):
    policy = policy_metadata(release_tag(source))
    db.execute('CREATE TEMP TABLE source_quality_editions (city VARCHAR, year INTEGER, category VARCHAR, reason VARCHAR, own_record BOOLEAN)')
    if policy['editions']:
        db.executemany('INSERT INTO source_quality_editions VALUES (?,?,?,?,?)',
                       [[row['city'], row['year'], row['category'], row['reason'], row.get('own_record', False)] for row in policy['editions']])
    return policy


def edition_report(db, source):
    """The policy with each listed edition's counts in the prepared cohort (raw, deduplicated and timing-eligible
    records it leaves out), without exporting runner records."""
    policy = policy_metadata(release_tag(source))
    raw = dict(((city, year), n) for city, year, n in db.execute(
        'SELECT city,year,count(*) FROM read_parquet(?) GROUP BY city,year',
        [str(Path(source) / 'race_records.parquet')]).fetchall())
    deduplicated = dict(((city, year), n) for city, year, n in db.execute(
        'SELECT city,year,count(*) FROM unique_records GROUP BY city,year').fetchall())
    timing = dict(((city, year), n) for city, year, n in db.execute(
        'SELECT city,year,count(*) FROM timing_eligible GROUP BY city,year').fetchall())
    for row in policy['editions']:
        key = row['city'], row['year']
        row.update(raw_records=raw.get(key, 0), deduplicated_records=deduplicated.get(key, 0),
                   timing_eligible_excluded=timing.get(key, 0))
    return policy


def edition_counts(editions):
    """What an output states about the listed editions when it does not carry the list."""
    by_category = {}
    for row in editions:
        c = by_category.setdefault(row['category'], {'editions': 0, 'own_record_editions': 0, 'timing_eligible_excluded': 0})
        c['editions'] += 1
        c['own_record_editions'] += bool(row.get('own_record'))
        c['timing_eligible_excluded'] += row['timing_eligible_excluded']
    return {'editions': len(editions), 'own_record_editions': sum(bool(row.get('own_record')) for row in editions),
            'raw_records': sum(row['raw_records'] for row in editions), 'deduplicated_records': sum(row['deduplicated_records'] for row in editions),
            'timing_eligible_excluded': sum(row['timing_eligible_excluded'] for row in editions),
            'timing_eligible_own_record': sum(row['timing_eligible_excluded'] for row in editions if row.get('own_record')),
            'by_category': dict(sorted(by_category.items()))}


def source_quality_report(db, source):
    """What an output records about the edition policy applied to its cohort. For a release in LISTED_IN_ONE_FILE: the
    policy's digests and counts, and the digest of the list with each edition's counts, which is published once
    (editions_document); for every earlier release: the list itself, as before."""
    policy = edition_report(db, source)
    if policy['release_tag'] not in LISTED_IN_ONE_FILE:
        return policy
    editions = policy.pop('editions')
    return {**policy, 'editions_file': EDITIONS_FILE, 'editions_sha256': canonical_sha256(editions), 'counts': edition_counts(editions)}


def editions_document(db, source):
    """The one published file of a release in LISTED_IN_ONE_FILE: every edition the policy leaves out, with its
    category, reason, own-record flag and counts in the prepared cohort. Rows are arrays in the order of `columns`,
    with the reason as an index into `reasons`; `editions_sha256` is the digest of the same rows as objects, which is
    what every output of the release states."""
    policy = edition_report(db, source)
    assert policy['release_tag'] in LISTED_IN_ONE_FILE, 'this release carries its edition list in each output'
    editions = policy.pop('editions')
    reasons = sorted({row['reason'] for row in editions})
    at = {reason: i for i, reason in enumerate(reasons)}
    return {**policy, 'editions_sha256': canonical_sha256(editions), 'counts': edition_counts(editions), 'columns': EDITION_COLUMNS, 'reasons': reasons,
            'editions': [[at[row[c]] if c == 'reason' else row[c] for c in EDITION_COLUMNS] for row in editions]}


def published_editions(report, path=None):
    """The listed editions of an output that states only digests, read from the published file and refused unless that
    file is the one the output was built with: same release, policy, script and list digest, and the same counts."""
    path = Path(path) if path else Path(__file__).resolve().parents[1] / 'public' / 'data' / report['editions_file']
    document = json.loads(path.read_text())
    for key in ('version', 'release_tag', 'reviewed_edition_policy', 'policy_sha256', 'script_sha256', 'editions_sha256', 'counts'):
        assert document[key] == report[key], f'{path.name} is not the edition list this output was built with ({key})'
    assert document['columns'] == EDITION_COLUMNS, f'{path.name} has other columns'
    editions = [{c: (document['reasons'][v] if c == 'reason' else v) for c, v in zip(EDITION_COLUMNS, row)} for row in document['editions']]
    assert canonical_sha256(editions) == report['editions_sha256'], f'{path.name} does not hash to the digest this output states'
    assert edition_counts(editions) == report['counts'], f'{path.name} does not give the counts this output states'
    return editions


def validate_source_quality(meta, editions_file=None):
    """Validate policy provenance and disjoint exclusion counts during import. An output that states only the policy's
    digests is checked against the published list (`editions_file`, default public/data/edition-policy.json)."""
    tag = meta['input_export_id'].replace('private-', 'private-export-', 1)
    count = meta['cohort'].get('source_quality_excluded', 0)
    report = meta.get('source_quality')
    if report is None:
        assert tag not in REVIEWED_POLICIES and count == 0, 'Missing reviewed source-quality provenance'
        return
    expected = policy_metadata(tag)
    for key in ('version', 'release_tag', 'reviewed_edition_policy', 'policy_sha256', 'script_sha256'):
        assert report[key] == expected[key], f'Source-quality {key} mismatch'
    assert meta['source_quality_script_sha256'] == expected['script_sha256'], 'Source-quality script mismatch'
    assert ('editions' in report) == (tag not in LISTED_IN_ONE_FILE), 'The edition list is in the wrong place for this release'
    editions = report['editions'] if 'editions' in report else published_editions(report, editions_file)
    assert len(editions) == len(expected['editions']), 'Source-quality edition count mismatch'
    for row, rule in zip(editions, expected['editions']):
        assert all(row[key] == value for key, value in rule.items()), 'Source-quality edition rule mismatch'
        sizes = [row[key] for key in ('raw_records', 'deduplicated_records', 'timing_eligible_excluded')]
        assert all(isinstance(n, int) and not isinstance(n, bool) and n >= 0 for n in sizes), 'Invalid source-quality counts'
        assert sizes[0] >= sizes[1] >= sizes[2], 'Source-quality counts do not nest'
    assert sum(row['timing_eligible_excluded'] for row in editions) == count, 'Source-quality exclusions do not reconcile'
    assert meta['cohort']['timing_eligible'] == meta['cohort']['eligible'] + count, 'Timing and source eligibility do not reconcile'
