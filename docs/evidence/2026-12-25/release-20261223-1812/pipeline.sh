#!/bin/bash
# The adoption of pace-notes-marathon-half-20261223-1812, December 25, 2026 (UTC), on branch claude/data-20261223: every
# step, in the order its inputs need, as it was run. Not run as one script: each numbered step's output was read before the
# next one started, and a frozen list was written once, after its review (the commented lines).
#
# What this machine (4 processors, 16 GB) taught, worth keeping for the next release:
#   - DuckDB spills to `.tmp` in the CURRENT folder, or to $TMPDIR for the half: two builders in one folder overwrite each
#     other's temporary files (a crash, never a wrong number). Every builder below runs in an empty folder of its own (`run`).
#   - `python3 -I` leaves the script's own folder out of the path: it works for the scripts that set the path themselves
#     (adapter, registry, linked records, races, lookup, half). The others import their neighbours: `python3 -s`, from an
#     empty folder.
#   - Side by side only what fits: one part of the charts takes 5.8 GB at its peak and the lookup build 3.4 GB. Three chart
#     parts beside the lookup build ran out of memory and the system stopped one part, which was built again alone.
#   - A build with a cap on its temporary folder can pass alone and stop beside other work, since what spills depends on how
#     the threads take turns: the runner context spilled 3.5 GB alone and went past its 4 GB cap beside another build (the
#     cap is 6 GB now, analysis/build_runner_context.py).
set -euo pipefail
R=$(git rev-parse --show-toplevel); D=/home/user/pn-data
TAG=pace-notes-marathon-half-20261223-1812
REL=$D/rel-20261223-1812; CORE=$D/core-20261223-1812/$TAG; BASE=$D/base-1050/core; IN=$D/in-20261223-1812; B=$D/out-20261223
PREV=$D/in-20261113-1113; H=$D/half-20261223-1812; O=$D/lookup-20261223; E=$R/docs/evidence/2026-12-25/release-20261223-1812
LINKS=$REL/person-ids-v5.1-race_results_linked.parquet
LIVE=2026-11-19T17:07:30Z   # production /data/live.json as_of, read 2026-12-25 (its release_tag: pace-notes-marathon-half-20261113-1113)
run() { local d=$D/tmp/cwd-$1; shift; mkdir -p "$d"; (cd "$d" && "$@"); }

# 0. The proof that this machine gives the site's own numbers: the November release adapted, screened and built again before
#    anything of the new one, byte for byte what `main` holds (the adapted members, the policy file, the cohort's 235 files).
# 1. The release, fetched without a login and checked against its checksum list, then the CORE archive against its own.
get() { env -u GH_TOKEN -u GITHUB_TOKEN curl -sS -L --fail -C - --retry 3 --retry-delay 2 -o $REL/$1 https://github.com/koolkam00/pace-notes/releases/download/$TAG/$1; }
get RELEASE-SHA256SUMS-20261223-1812.txt && for a in $(awk '{print $2}' $REL/RELEASE-SHA256SUMS-20261223-1812.txt); do get $a; done
(cd $REL && sha256sum -c RELEASE-SHA256SUMS-20261223-1812.txt)
mkdir -p $D/core-20261223-1812 && tar -xzf $REL/pace-notes-CORE-20261223-1812.tar.gz -C $D/core-20261223-1812 && (cd $CORE && sha256sum -c SHA256SUMS.txt)

# 2. The reviewed repair of the person links, from November's link file and this one: the frozen file is rebuilt and compared.
#    (Everything from step 2 on ran four times that day. The first build took the link file as released; a review found what
#    it had lost, and the second build read it through a first repair. A second review found links that repair could not support
#    and races that stood in the list more than once, so the rule of the repair and the reviewed joins were written again for
#    the third; its review corrected ten races and took a clause out of the rule, and the fourth run, the one the site
#    holds, is what follows.
#    It went side by side where the steps allow it and the memory held them.)
run repair python3 -s $R/analysis/link_repairs.py --earlier $D/rel-20261113-1113/person-ids-v5.1-race_results_linked.parquet --later $LINKS --temp $D/tmp/spill-repair

#    The race registry, from the editions the adapter is about to write, then frozen with the reviewed joins, labels and flags.
run reg env PACE_NOTES_ADAPT_MEMORY=7GB python3 -I $R/analysis/adapt_combined.py --output $D/reg-20261223 --from-dir $REL --core-dir $CORE --baseline-dir $BASE --registry-editions $D/work/written-editions.json
# python3 -I analysis/race_registry.py --editions $D/work/written-editions.json --tag $TAG --write --reviewed <the reviewed joins, flags and labels>   (once, 2026-12-25)

# 3. Adapt: FULL, then CORE; both list the same member digests.
run adapt env PACE_NOTES_ADAPT_MEMORY=9GB python3 -I $R/analysis/adapt_combined.py --output $IN/full --from-dir $REL --core-dir $CORE --baseline-dir $BASE
run adapt env PACE_NOTES_ADAPT_MEMORY=6GB python3 -I $R/analysis/adapt_combined.py --output $IN/core --bundle CORE --from-dir $REL --core-dir $CORE --baseline-dir $BASE
cmp $IN/full/SHA256SUMS.txt $IN/core/SHA256SUMS.txt
cp $IN/full/RECONCILIATION.json $E/adapter-reconciliation.json
python3 -I analysis/race_registry.py --input $IN/full

# 4. The timing screens and the edition policy.
run screen python3 -I $R/docs/evidence/2026-10-21/release-0829/screen.py $IN/full $E/edition-screen.csv
# python3 -I $E/policy.py $IN/full $E/edition-screen.csv --write --exceptions <November's 44 and Dallas 2012>   (once, 2026-12-25; then its digest in analysis/source_quality.py)
run screen python3 -I $E/policy.py $IN/full $E/edition-screen.csv --review $E/edition-policy-review.json

# 5. Record status, identity over both distances, the names-free marathon cohort and its two verifiers.
run three python3 -s $R/analysis/build_record_status.py --input $IN/full --output $IN/record-status.parquet
run three python3 -s $R/analysis/build_identity.py --input $IN/full --output $IN/identity.parquet
cp $IN/identity.parquet.json analysis/identity.json      # its description, which the cohort's manifest names
run three python3 -s $R/analysis/build_cohort.py --input $IN/full --status $IN/record-status.parquet --identity $IN/identity.parquet --identity-description $R/analysis/identity.json --output $R/analysis/marathon-cohort
run three python3 -s $R/analysis/verify_cohort.py --cohort $R/analysis/marathon-cohort --status $IN/record-status.parquet --identity $IN/identity.parquet --input $IN/full
node scripts/verify-cohort.cjs

# 6. The audits (against the November release adapted again) and the cohort's readings.
run audit python3 -I $R/analysis/inspect_export.py --input $IN/full --output $B/inspection
run audit python3 -s $R/analysis/audit_expanded.py --input $IN/full --output $B/inspection
run audit2 python3 -s $R/analysis/audit_release.py --input $IN/full --core $IN/core --previous $PREV/full --output $B/inspection/release-contract.json
cp $B/inspection/release-contract.json $B/inspection/schema-coverage.json $B/inspection/expanded-audit.json $E/
run ce python3 -s $E/cohort.py $PREV/full - $E/cohort-previous-20261113-1113.json
run ce python3 -s $E/cohort.py $IN/full $E/edition-policy-review.json $E/cohort.json --previous $E/cohort-previous-20261113-1113.json --sensitivity $E/cohort-sensitivity.json
run ce python3 -I $E/row-exceptions.py $IN/full $IN/record-status.parquet $E/row-exceptions.json
run ce python3 -I $E/directory.py $IN/full $E/edition-screen.csv $E/edition-directory.json $E/race-registry-review.json      # stops on two races that look alike and have no reason in races-left-apart.json

# 7. Packs, the personalized guide, the weather screen, the not-counted list.
run policy python3 -s $R/analysis/build_edition_policy.py --input $IN/full --output $B/edition-policy.json && cp $B/edition-policy.json public/data/edition-policy.json
run pacing python3 -s $R/analysis/build_pacing.py --input $IN/full --output $B/aggregates --live-as-of $LIVE &
run weather python3 -s $R/analysis/build_weather.py --input $IN/full --output $B/weather/evidence.json &
wait
run extended env PACE_NOTES_EXTENDED_MEMORY=8GB python3 -s $R/analysis/build_extended.py --input $IN/full --output $B/aggregates --personalized-output $B/personalized --live-as-of $LIVE --identity $IN/identity.parquet; rm -rf $IN/full/extended-temp
python3 -s analysis/write_findings.py --output $B/aggregates
(cd $B/aggregates && zip -qr ../pacing-aggregate-packs.zip . && cd ../personalized && zip -qr ../pacing-personalized-aggregates.zip .)
python3 -s analysis/import_packs.py --archive $B/pacing-aggregate-packs.zip --expected-export $TAG
python3 -s analysis/import_personalized.py --archive $B/pacing-personalized-aggregates.zip --expected-export $TAG
cp $B/weather/evidence.json public/data/weather/evidence.json

# 8. Study and live.json, runner context, the all-finisher views; beside them the two fast-start files.
run study python3 -s $R/analysis/build_study.py --input $IN/full --identity $IN/identity.parquet --output $B/study-out --cohort $R/analysis/marathon-cohort
python3 -s analysis/import_study.py --input $B/study-out
run context python3 -s $R/analysis/build_runner_context.py --input $IN/full --output $B/runner-context --cohort $R/analysis/marathon-cohort
python3 -s analysis/import_runner_context.py --input $B/runner-context
python3 analysis/build_all_finisher_context.py --output public/data/all-finisher-context/evidence.json && node scripts/verify-all-finisher-context.cjs
python3 analysis/build_fast_start.py --output public/data/fast-start/evidence.json && node scripts/verify-fast-start.cjs
python3 analysis/build_fast_start_all.py --output public/data/fast-start/all-finishers.json && node scripts/verify-fast-start-all.cjs

# 9. The stories and tool data: eleven families in three processes with --only, one folder, the course geometry, the terrain
#    splits, the manifest. Then the charts the same way (every third chart in a part, --partial, then --only none), one part at a time.
python3 analysis/build_insights.py --output $B/ins-1 --only finish-times,archetypes,tool-projector,tool-weather-match
python3 analysis/build_insights.py --output $B/ins-2 --only replay,positions,tool-pace-band
python3 analysis/build_insights.py --output $B/ins-3 --only demographics,courses,kick,tool-course-goal     # then the three joined in $B/insights
python3 -s analysis/build_course_geometry.py --profiles $IN/full/course_profiles.parquet --output $B/insights/course-geometry.json
python3 -s analysis/build_course_terrain.py --profiles $IN/full/course_profiles.parquet --corrections analysis/course_terrain/corrections.json --output $B/insights/tools/course-terrain.json --pace-band $B/insights/tools/pace-band.json
python3 analysis/build_insights.py --output $B/insights --only manifest && cp -r $B/insights/. public/data/insights/
python3 analysis/build_charts.py --output $B/charts && cp $B/charts/*.json public/data/charts/ && node --max-old-space-size=4096 scripts/verify-charts.cjs
python3 -I analysis/build_compare.py && node scripts/verify-compare.cjs      # after the stories: its check asks that both read one cohort

# 10. The linked records, the duplicate-edition audit, the race directory and their recounts.
run linked python3 -I $R/analysis/build_linked.py --input $IN/full --links $LINKS --identity $IN/identity.parquet --out $B/linked && cp $B/linked/*.json public/data/linked/
python3 -I $E/linked-recount.py $IN/full $LINKS $IN/identity.parquet public/data/linked
run dup python3 -I $R/analysis/races_duplicates.py --input $IN/full --out $E/duplicate-editions.json     # its fourth pair was ruled on in analysis/race-notes.json, then the lookup and the races
run dup python3 -I $R/analysis/races_duplicates.py --input $IN/full --check-names
run races python3 -I $R/analysis/build_races.py --input $IN/full --accept-counts      # the count changes it printed were read first
run races2 python3 -I $R/analysis/races_recount.py --input $IN/full --out $E/races-recount.json
node scripts/verify-races.cjs --self-test && node scripts/verify-races.cjs

# 11. The runner search: build, audit against the release, verify, import.
run lookup python3 -I $R/analysis/build_runner_lookup.py --core $CORE --links $LINKS --status $IN/record-status.parquet --identity $IN/identity.parquet --output $O/runners --temp $D/tmp/lookup-build
run laudit python3 -I $R/analysis/lookup_audit.py --core $CORE --links $LINKS --status $IN/record-status.parquet --identity $IN/identity.parquet --build $O --never-shown $O/never-shown.json --receipt $O/audit.json
node scripts/verify-lookup.cjs --data-root $O --pipeline $IN --never-shown $O/never-shown.json
python3 -I analysis/import_runner_lookup.py --input $O --pipeline $IN --never-shown $O/never-shown.json

# 12. The half marathon, after the stories and the charts it reads: the extract for the Node recount (its digest is pinned),
#     the build (the policy's and set B's counts reviewed first), the recount from the source, the verifier.
export PACE_HALF_DIR=$H TMPDIR=$D/tmp/spill-half; mkdir -p $TMPDIR
run half python3 -I $R/analysis/half_extract.py --pin
run half python3 -I $R/analysis/build_half.py --accept-counts
npm run verify:half-source && node scripts/verify-half.cjs

# 13. The whole set of checks: npm run build, npm run verify:data, verify:seo, verify:analytics, the Python tests, tsc and
#     npm run autopilot:privacy (docs/OPERATIONS.md, checks by change type).
