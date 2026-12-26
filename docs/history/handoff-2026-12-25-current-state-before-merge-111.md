# Project handoff: the Current state of December 25, 2026, after #110 merged

Moved here unchanged on December 25, 2026 from [the project handoff](../PROJECT_HANDOFF.md), as `main` holds it at `f427c1314` (the squash merge of #111, 2026-12-25 10:49:00 UTC). It holds the Current state block (source lines 7–27), checked after #110 merged and before #111 did, and the lines that #111 and the results of December 23, 2026 made untrue (32, 34, 35, 41, 42, 44, 45, 51, 56, 61, 65, 66, 90, 122, 130 and 149), replaced on the branch `claude/data-20261223` (#112). Word for word; only the targets of relative links are re-pointed, so that they resolve from this folder.

## Current state (checked 2026-12-25, 04:27–04:35 UTC)

Source lines 7–27.

**Checked 2026-12-25, 04:27–04:35 UTC, after #110 merged** on December 24. Keep four facts apart: release notes, measured results, repository state and deployed state. Never write "live" for anything without reading `/version.json` again. After a merge that changes a page, data, a contract or a workflow, replace this block, with its date, in the next pull request ([AGENTS.md](../../AGENTS.md) rule 19). The block checked on 2026-11-20 at 18:28–18:31 UTC, after #101 merged, is in [history](handoff-2026-12-25-current-state-before-merge-110.md); the blocks before it are listed under [History](../PROJECT_HANDOFF.md#history).

| Fact | Value | How it was checked |
| --- | --- | --- |
| `main` | `5654404aa` (`5654404aadcfaf35a987726d926b808f60f56b4b`), "Site redesign: every page rebuilt to one specification (#110)", squash-merged 2026-12-24 20:36:49 UTC with its expected head `806e17a5d`; the merged tree is that head's tree | the merge answer and `git rev-parse` of both trees (2026-12-24 20:39 UTC); `git ls-remote origin refs/heads/main` (2026-12-25 04:27 UTC) |
| Production | `5654404aa`, ref `main`, built 2026-12-24T20:37:28.117Z; it served the merge commit by 20:39:10 UTC | `curl -s https://splithappens.run/version.json` (2026-12-24 20:39:10 and 21:08:27 UTC; 2026-12-25 04:27:41 UTC, the same three values) |
| Production data | As before the redesign: `release_tag` `pace-notes-marathon-half-20261113-1113`, schema 2, status ready, `as_of` 2026-11-19T17:07:30Z, `input_as_of` 2026-11-13T19:30:55Z, 7,820,442 records, 4,124,026 eligible finishes, `cohort_manifest_sha256` `a812fa41…e2299` | `curl -s https://splithappens.run/data/live.json` (2026-12-24 20:39 UTC; 2026-12-25 04:27 UTC) |
| Checks before the merge | On `97c7a8a9c`: the type check, the build, `verify:data`, `verify:analytics`, `verify:compat`, `verify:seo`, `verify:css`, `verify:autopilot`, `og:check`, the Markdown links, the Python tests (500 run, 8 skipped) and S1 to S8 (110 of 110 jobs). On `806e17a5d`, which adds the merge-day dates and the owner's request: the type check, the build, `verify:seo`, `verify:compat`, `verify:analytics`, `og:check`. CI on `806e17a5d`: every job that ran passed, the last (`verify`) at 20:36:30 UTC. `verify:half-source` was not run locally; CI's `source` job passed | the pull request's record; its check runs |
| Checks after the merge | `npm run autopilot:smoke -- --base https://splithappens.run --quick --expect-sha 5654404aa…`: 27 pages, 56 of 56 checks, old Safari 27 of 27, no third-party request; home lab LCP 1.6 s, CLS 0.001, TBT 247 ms. `npm run verify:seo:live`: all 25 checks | the lead's runs (2026-12-24 20:39–20:41 UTC) |
| `main`'s own runs | "Website data validation" (run 51662859017): success, completed 20:57:46 UTC. "Half marathon" (run 51662858967): success, 20:52:46 UTC. "Autopilot merge" (run 51665777446): success, 20:58:10 UTC, its merge jobs skipped | GitHub Actions, the runs whose head is `5654404aa` (read 2026-12-24 21:08 and 2026-12-25 04:27 UTC) |
| Release intake | **Two releases are newer than the pinned one and are not adopted**: `pace-notes-marathon-half-20261130-0925` (published 2026-11-30T16:21:01Z) and `pace-notes-marathon-half-20261223-1812` (2026-12-24T12:49:43Z). By their notes and change reports (release-note claims, not measured here) they only add: 167 and then 6 marathon editions, New York's 2022 half completed, 2 half editions, 10 editions newly stamped, no row removed and no stamp withdrawn; the December one adds Valencia, Sacramento, Philadelphia, Florence, Tulsa and Memphis 2026 and fills in `age_or_group` | GitHub releases of `koolkam00/pace-notes` and `koolkam00/pace-notes-db-backup`, and both `CHANGE-REPORT.md` files (2026-12-25 04:34 UTC) |
| Anonymous access | All 20 assets of `pace-notes-marathon-half-20261113-1113` answered a ranged GET with no token with 206; `https://doi.org/10.6084/m9.figshare.34858428.v3` answered 302 to figshare article 34858428, version 3. No private control was read this time | [access checks](../OPERATIONS.md#access-checks) (2026-12-25 04:34:02–04:34:04 UTC) |
| Open pull requests | #111 (the draft that carries this block), #77 (draft), #49 (draft) and #29 | GitHub (2026-12-25 04:34 UTC) |
| Autopilot | Not paused: no open issue carries `autopilot:paused`. It ran on 2026-11-23, 11-26, 12-03, 12-07 and 12-15 (#104, #105, #107, #108, #109). Open and waiting for the owner: #97, #100 and #106 | GitHub issues and pull requests (2026-12-25 04:34 UTC) |

- **The merge.** The owner asked for it on 2026-12-24 at 20:02 UTC: "yes merge it and make it live" ([register](../OWNER_DECISIONS.md)). #110 was squash-merged at 20:36:49 UTC, pinned to its head.
- **What the redesign brought** (repository state on `main` since #110): every page type rebuilt to one [specification](../design/site-ten/SPEC.md): home, planner and pace card, compare, runner search and report, courses, charts, stories, research, half marathon, tools, methods, about, header and menu; one reader for typed times on every tool; one row of share actions, and share cards drawn from one kit; the race the data keys "Washington" shown as the Marine Corps Marathon ([races](../RACES.md)). The release, its counts and the cohort are those of #101.
- **Between #101 and #110**: the record of #101 (#102) and the autopilot's release labels (#103), three bookkeeping merges (#99, #108, #109) and three changes the autopilot shipped: the breadcrumb's focus ring (#104, 2026-11-23), the home page's first phone screen, which no longer drops when the font arrives (#105, 2026-11-26), and room held for the list of every marathon (#107, 2026-12-03).
- **Known and left by #110**: at 320 px, ten row charts need a short sideways scroll to show the last value or header, and the home page's "Your race" line cuts the goal time for the longest race names.
- **The PostHog project was rebuilt on December 25, 2026** (in effect; it needs no deploy): automated visits are left out by default, one shared view gives a row per visit, and six dashboards, four alerts and four lists of recordings read it ([analytics](../ANALYTICS.md#the-posthog-project-december-25-2026); [what was changed, with the value before](../evidence/2026-12-25/posthog/README.md)).
- **On the branch, not merged:** #111 (`claude/analytics-engine`) counts the links visits follow, reading time, shares, copies, saved pictures, prints and buttons that did nothing, says what kind of error a visit met, asks for feedback on the home page, the lists and an empty runner search, starts visitors outside the United States and the United Kingdom in kilometres, keeps a name, goal, course or message typed before a page is ready, ranks the autopilot's backlog again on readers' visits, and proposes the readers-only `@v3` scorecard. It waits for the owner's word (rule 24).

## Open for the owner: the opening line and seven items

Source lines 32, 34, 35, 41, 42, 44, 45, 51 and 56.

What the merges of November 11, 2026 and the owner's requests of that day settled is in [history](state-sweep-2026-11-11.md#docsproject_handoffmd). Items 1 and 2 are of December 25, 2026; items 3 and 4 came with the combined release (November 20, 2026; the go is under [History](../PROJECT_HANDOFF.md#history)); the others are as `main` held them before it, with a dated note where their facts changed.

1. **Draft pull request #111** (tracking, feedback, kilometres): merge it or say what to change. Two parts are choices of the lead that deserve a look: visitors whose device is set to a place outside the United States and the United Kingdom start in kilometres, and `autopilot/metrics.md` gains the `@v3` definitions, which count readers and leave out visits that look automated ([register](../OWNER_DECISIONS.md#defaults-not-owner-decisions)). Merging it answers the autopilot's #97 and the counting half of #106.

2. **Two newer data releases are out** (November 30 and December 24, 2026; the Release intake row above). The site still runs on the release of November 13. Nothing it shows is made wrong by them, but runners of Valencia, Sacramento, Philadelphia, Florence, Tulsa and Memphis 2026 cannot find themselves: say whether to adopt `pace-notes-marathon-half-20261223-1812` ([release intake](../OPERATIONS.md#release-intake)).

   - Hosting: the host took the output. The build of the merge-ready head was 1,013 MB in 9,657 files; its Vercel preview was ready three minutes after the push (2026-11-20 17:58:31 UTC) and served eleven sampled data files byte for byte, and production served the merge commit at 18:23:38 UTC ([Current state](../PROJECT_HANDOFF.md#current-state)). Still open: the repository's size. The runner lookup is 634.0 MB in 7,784 files (index leaves 296.4 MB, profiles 337.1 MB; release `pace-notes-marathon-half-20261113-1113`, November 20, 2026), about 0.7 GB more in Git, and the kept branch `claude/release-20261113` holds two versions of the index leaves; moving the shards to a release asset fetched at build time is proposed for later.

   - The half: weaker-source stamps in the verified pool; the pacing beat on unverified results with the chip; `half.extra`'s return; `half.sexes`, `half.women`, `half.cities` and `half.range` in fallback ([half marathon](../HALF_MARATHON.md#owner-questions)).

4. **The database lead's list** for this release is under [remaining producer work](../PROJECT_HANDOFF.md#remaining-producer-work): pass it on.

5. **Autopilot.** It runs, and has shipped three changes since November 20 ([Current state](../PROJECT_HANDOFF.md#current-state)). To stop it, add `autopilot:paused` to any open issue. Small steps that are still yours: delete the branch `autopilot/2026-11-09-push-probe`, which a push test left behind (still there on December 25, 2026 at 04:34 UTC); do not archive or delete the standing session while its task is on ([optional hardening](autopilot-2026-12-26.md#optional-hardening-owner-steps)); close #100, whose cause is fixed (the browser jobs have run on `ubuntu-24.04` since #101, and `privacy-e2e` passed on #110 and on `main`). `report` was added to the PostHog recording URL blocklist on December 25, 2026 at 03:18 UTC. The error guardrail is settled by `error_visit_rate@v3` if #111 merges.

11. **Open pull requests** (read 2026-12-25, 04:34 UTC): #111 (item 1); #77 (release 0829, not adopted, draft since October 21): close it or keep it; #49 (draft) and #29 have been open since September.

16. **The autopilot's own files.** Corrected on November 11, 2026 under your request of that day: constitution §2.1 (the adopted release and the half pin), §3.4 (the release labels `RELEASE_LABEL` holds) and §7 (the traffic figure, dated), and the guard's list of release labels. Still proposed: the half dates `20261029` and `20261030` in §3.4, which need the same addition to `RELEASE_LABEL` in `scripts/lib/words.cjs`; protecting the contract and refresh documents in §6; and, in `autopilot/metrics.md`, labelling the registry example (`home-hero`, `started: '2026-10-19'`) as an example, since `lib/experiments.ts` holds no experiment.

## Subsystem index: its opening line and two rows

Source lines 61, 65 and 66.

Contract documents are the source of each rule; builders are in `analysis/`, verifiers in `scripts/` and workflows in `.github/workflows/`. "In `verify:data`" means the verifier runs in `npm run verify:data`, which CI runs on every pull request. This table describes `main` since #110 (the redesign, merged December 24, 2026); its opening line before that merge is in [history](handoff-2026-12-25-current-state-before-merge-110.md#subsystem-index-its-opening-line), and the table as `main` held it before #101 in [history](handoff-2026-11-20-current-state-before-release-20261113.md#subsystem-index-as-on-main-at-fbe41078).

| Subsystem | Contract | Builder | Verifier | Workflow |
| --- | --- | --- | --- | --- |
| Releases, adapter and access | [refresh record](../REFRESH_20261113_1113.md), [analysis/ACCESS.md](../../analysis/ACCESS.md), [data architecture](../DATA_ARCHITECTURE.md) | `download_release.py`, `adapt_combined.py` (a combined release; `adapt_master.py` for a `master-*` one) | `audit_release.py`, `inspect_export.py`, the adapter's reconciliation | `pacing-analysis.yml`, `inspect-full-export.yml` |
| Edition policy and race registry | [refresh record](../REFRESH_20261113_1113.md#edition-policy), [races](../RACES.md) | `build_edition_policy.py`, `source_quality.py`; `analysis/race-registry.json`, `analysis/race-notes.json` | the policy's own recount (`policy.py` in the evidence folder), `verify-tiers` (in `verify:data`) | `pacing-analysis.yml` |

## Recent changes, the opening line

Source line 90.

Every merged pull request below is an ancestor of `5654404aa`, the production build checked above. The opening line before #110 merged is in [history](handoff-2026-12-25-current-state-before-merge-110.md#recent-changes-the-opening-line).

## Remaining producer work: two lines

Source lines 122 and 130.

- **For the database lead, measured in `pace-notes-marathon-half-20261113-1113`** (November 14 to 19, 2026; [refresh record](../REFRESH_20261113_1113.md#deferred-and-open)); the owner passes them on:

  8. 80 editions of the linked family's finish-time universe state no timing basis (12 of Chicago's 20 fitted) ([linked records](../LINKED_RECORDS.md)); the half's open asks are in [half marathon](../HALF_MARATHON.md#for-the-producer).

## Read in order: the data line

Source line 149.

- Data or a release: [data architecture](../DATA_ARCHITECTURE.md), [analysis/README.md](../../analysis/README.md), [export access](../../analysis/ACCESS.md), the [refresh record](../REFRESH_20261113_1113.md) of the adopted release (the one before it is [`master-20261103b`](../REFRESH_20261103b.md)), [release intake](../OPERATIONS.md#release-intake) and the [evidence index](../evidence/README.md).
