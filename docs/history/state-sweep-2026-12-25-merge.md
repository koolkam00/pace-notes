# The state sweep of December 25, 2026, after the merge of #112

The lines of the documents below that still said the release of December 23, 2026 stood on a branch, waited for a merge or was not live, word for word as `main` holds them at `ef1274350`, the squash merge of #112, and the line of `AGENTS.md` that dated the guard's list of labels. The branch `claude/record-112` replaced them. The lines of the [project handoff](../PROJECT_HANDOFF.md) are in [their own file](handoff-2026-12-25-current-state-before-merge-112.md). Only the targets of relative links are re-pointed, so that they resolve from this folder. Counts belong to the release they name.

## `AGENTS.md`

Line 40.

17. **Words the site never uses.** The owner does not want the word "arithmetic" anywhere on the site. Never "the wall" or "hit the wall" (say "sustained slowdown"), never "your chance" in any form, and never a release tag or its date in visible copy. The one exception is `/methodology`, which states the date of the input it uses (the marathon input's "as of" date and the day the half snapshot was taken; owner decision of November 20, 2026, on the lead's recommendation: a reader of the methods should see how current the data is). No other page prints a release's date. Enforced by `verify-tools` ("arithmetic" in `app/`, `components/` and `lib/`), `verify-seo` `banned-words` (the three phrases in every built page's text, metadata and JSON-LD), `verify-courses` (the phrases and the marathon release labels, on course pages), `scripts/lib/words.cjs` (`BANNED` and `RELEASE_LABEL`, the one full list of labels, including `pace-notes-marathon-half`, `20261113`, `20261130` and `20261223`, in `verify-charts`, `verify-half`, `verify-linked` and `verify-races`), the label checks of `verify-insights`, `verify-lookup`, `verify-tiers` and the two `-client` verifiers, and `scripts/autopilot-guard.cjs` (the same labels, each tag with what follows its prefix, on autopilot pull requests; the owner edits it, last on November 20, 2026 for the combined release).

## `analysis/ACCESS.md`

Line 3.

Updated December 25, 2026 for **`pace-notes-marathon-half-20261223-1812`**, the release the three pins name on the branch `claude/data-20261223` (the owner asked for this update on December 25, 2026). What production serves is recorded in the [project handoff](../PROJECT_HANDOFF.md#current-state). The release before it, `pace-notes-marathon-half-20261113-1113`, has its section [below](../../analysis/ACCESS.md#pace-notes-marathon-half-20261113-1113-adopted-on-the-branch). Full source records, recorded names, overlays and the producer's documents are public research material. Files are compressed or plain, never encrypted.

## `analysis/README.md`

Line 15.

The three pins name **`pace-notes-marathon-half-20261223-1812`** in `koolkam00/pace-notes` (on the branch `claude/data-20261223`, December 25, 2026), a combined release read through `analysis/adapt_combined.py` ([below](../../analysis/README.md#combined-release-adapted-input-identity-record-status-and-cohort)); its source, calculation and import evidence is in the [refresh record](../REFRESH_20261223_1812.md). The release before it is `pace-notes-marathon-half-20261113-1113` (on `main` since #101, merged November 20, 2026; [refresh record](../REFRESH_20261113_1113.md)), whose pin is kept as `release-pace-notes-marathon-half-20261113-1113.json`; the one before that, `master-20261103b` ([refresh record](../REFRESH_20261103b.md)), as `release-master-20261103b.json`. A pin selects an input. It does not certify a calculation, an import or a deployment: what production serves is a separate fact, recorded in the handoff's [Current state](../PROJECT_HANDOFF.md#current-state). The half-marathon pages read their own pin, `half-release.json` ([below](../../analysis/README.md#half-marathons-public-source-pages-show-aggregates)), which names the same release. Source files, calculations and output metadata keep metric units; miles and per-mile paces are website display conversions.

## `autopilot/backlog.md`

Line 96.

- **Adopt the newer data** (added 2026-12-25). Two combined releases are newer than the one the site uses (`pace-notes-marathon-half-20261113-1113`). By their release notes, `pace-notes-marathon-half-20261130-0925` adds 309,574 marathon results and `pace-notes-marathon-half-20261223-1812` 70,501 more (Valencia, Philadelphia, Florence, the California International Marathon, Memphis and Tulsa of the 2026 season). It is the most direct answer to searches that find nobody (Ready, item 2). *(Later the same day: at the owner's word the newer of the two is being adopted, in draft pull request #112, whose [record](../REFRESH_20261223_1812.md) has the measured counts. It waits for the owner's merge, and no run touches it.)*

## `docs/ANALYSIS_CATALOG.md`

Line 7.

Every calculated output below is rebuilt from the release adopted in [`analysis/release.json`](../../analysis/release.json): `pace-notes-marathon-half-20261223-1812`, on the branch `claude/data-20261223` since December 25, 2026 ([refresh record](../REFRESH_20261223_1812.md)); before it, `main` held `pace-notes-marathon-half-20261113-1113` ([refresh record](../REFRESH_20261113_1113.md)).

## `docs/ANALYTICS.md`

Line 202.

- **Annotations** mark the redesign's deploy (December 24, 2026, 20:37 UTC), the moment automated visits left the charts (December 25, 03:15 UTC) and the burst of visits from Instagram on December 1. Add one for every deploy that changes what a chart means.

## `docs/DATA_ARCHITECTURE.md`

Line 5.

**Adopted: `pace-notes-marathon-half-20261223-1812`**, on the branch `claude/data-20261223` (December 25, 2026), a combined release for both distances with the person links v5.1, read through `analysis/adapt_combined.py` (8,200,507 written marathon records in 2,861 editions, 4,124,026 counted finishes in 201 editions; [refresh record](../REFRESH_20261223_1812.md)). [analysis/release.json](../../analysis/release.json), [analysis/weather-release.json](../../analysis/weather-release.json) and [analysis/half-release.json](../../analysis/half-release.json) name it in `tag`. **The release before it: `pace-notes-marathon-half-20261113-1113`** (on `main` since #101, merged November 20, 2026; the same 201 counted editions; [refresh record](../REFRESH_20261113_1113.md)). What production's `/data/live.json` names now is checked, with its date, in the handoff's [Current state](../PROJECT_HANDOFF.md#current-state). Earlier sources are in the [release history](../DATA_ARCHITECTURE.md#release-history).

Line 142.

| `pace-notes-marathon-half-20261223-1812` | December 24 | 8,200,507 (written marathon rows) | 2,861 (201 counted) | 4,124,026 | Adopted on `claude/data-20261223` (December 25); through `analysis/adapt_combined.py` | [record of December](../REFRESH_20261223_1812.md) |

## `docs/HALF_MARATHON.md`

Line 130.

- **Repository state.** Built on the branch `claude/data-20261223` from `main` at `f427c1314`, for draft pull request #112 (the owner asked for the update on December 25, 2026, not yet for its merge). The pin `analysis/half-release.json` names `pace-notes-marathon-half-20261223-1812` (key and tag), the identity file of that release's person links v5.1 and its marathon cohort; the policy is `analysis/half-policy-20261223-1812.json`. No rule, floor, window or guard changed. Against November's policy the frozen lists differ in one line, New York 2022, still a partial load, which now holds 19,508 finishes (9,800 before), and in the counts below.

## `docs/KNOWN_ISSUES.md`

Line 7.

Updated October 30, 2026; source line December 25, 2026. The source is `pace-notes-marathon-half-20261223-1812`, adopted on the branch `claude/data-20261223` on December 25, 2026 at the owner's word of that day ([register](../OWNER_DECISIONS.md), [refresh record](../REFRESH_20261223_1812.md)); before it, `main` held `pace-notes-marathon-half-20261113-1113` (#101, merged November 20, 2026) and `master-20261103b` (#89, November 5, 2026); what production serves is in the handoff's [Current state](../PROJECT_HANDOFF.md#current-state). A row measured in 1050 or earlier was not re-measured under a later release unless the row says so. The [record of this release](../REFRESH_20261223_1812.md), the [combined record](../REFRESH_20261113_1113.md) and the [master record](../REFRESH_20261103b.md) separate source, calculation, import and production evidence; the [1050 record](../REFRESH_20261021_1050.md), the [1652 record](../REFRESH_20261016_1652.md), the [0934 record](../REFRESH_20260912_0934.md) and the other implementation records remain dated historical evidence. **Measured in** names the release or source each row's evidence comes from: a row measured in an earlier release was not re-measured unless it says so. Site issues are in [their own table](../KNOWN_ISSUES.md#site).

Line 11.

| Open, on the branch (December 25, 2026) | Every owned output rebuilt from `pace-notes-marathon-half-20261223-1812` | `pace-notes-marathon-half-20261223-1812` | Policy, identity, cohort, every marathon family, the half, the runner lookup, the race list, the charts and the share cards built and verified ([refresh record](../REFRESH_20261223_1812.md#checks-and-receipts)) | The owner decides the merge; the merge and the read of production are then recorded in the handoff's [Current state](../PROJECT_HANDOFF.md#current-state) |

Line 21.

| Known (November 14, 2026; re-measured December 25, 2026) | Every adoption adds the whole runner lookup to Git again | `pace-notes-marathon-half-20261223-1812` | This build is 645.2 MB in 7,849 compressed files, 634.0 MB in 7,784 in November; no file repeats November's bytes. The repository stood at 4.47 GB on GitHub on December 25, 2026 before this branch (`size` of the repository, REST API); GitHub recommends at most 10 GB on disk and refuses a push over 2 GB ([repository limits](https://docs.github.com/en/repositories/creating-and-managing-repositories/repository-limits), read that day). The host is no limit so far: it took the 1,013 MB, 9,657-file output of November 20, 2026 ([handoff](../PROJECT_HANDOFF.md#current-state)); this build's output is 1,065 MB in 9,912 files | Room for about five more adoptions; before then, move the shards to a release asset or a separate repository (proposed November 14, 2026) |

Line 24.

| Known (December 25, 2026) | Pages whose copy changed carry December 25, 2026 in the sitemap (`CONTENT_DATES` and `RESULTS_PAGES_REWRITTEN` in `lib/seo-routes.ts`) | `pace-notes-marathon-half-20261223-1812` | Every page whose visible text changed was compared with the live site's and has the date | If the merge falls on a later day, move the dates to it in the merge-ready commit |

## `docs/OPERATIONS.md`

Line 280.

Use [analysis/README.md](../../analysis/README.md) for the complete calculation and import contracts. The adopted source is the tag in `analysis/release.json` (repository `koolkam00/pace-notes`). On the branch `claude/data-20261223` it is **`pace-notes-marathon-half-20261223-1812`**, adopted there on December 25, 2026 at the owner's word of that day; before it, `main` held **`pace-notes-marathon-half-20261113-1113`** (#101, merged November 20, 2026) and **`master-20261103b`** (#89, `b35789b8`, November 5, 2026). What production serves is recorded in the [project handoff](../PROJECT_HANDOFF.md#current-state). The [record of this release](../REFRESH_20261223_1812.md) holds its source, calculation and import evidence; the [combined refresh](../REFRESH_20261113_1113.md), the [master refresh](../REFRESH_20261103b.md), the [1050 refresh](../REFRESH_20261021_1050.md) and the [1652 refresh](../REFRESH_20261016_1652.md) keep their own; `private-export-20261021-0829` was reviewed and **not adopted** ([review](../REFRESH_20261021_0829.md)).

## `docs/OWNER_DECISIONS.md`

Line 51.

| 2026-12-25 | New data, at 12:38 UTC, verbatim: "Yes", in answer to "do you want me to start updating the site to the December 23 race results?" Applied as: the adoption of `pace-notes-marathon-half-20261223-1812` for the marathon and the half, under the rules of November (the edition policy, the identity rule and the floors are unchanged), as a draft pull request. The answer starts the work and names no pull request, so the merge waits for the owner's word | Answers item 2 of the handoff's list of that morning; lifts no rule | `analysis/release.json`, `analysis/half-release.json`, `analysis/edition-policy-20261223-1812.json`; [AGENTS.md](../../AGENTS.md) rules 5, 11 and 24 | [refresh record](../REFRESH_20261223_1812.md); pull request #112 |

## `docs/RACES.md`

Line 23.

  Rebuilt on the branch `claude/data-20261223` for the release of December 23, 2026 (the owner, December 25, 2026: "Yes").

## `docs/REFRESH_20261223_1812.md`

Line 5.

**Repository state (December 25, 2026):** on the branch `claude/data-20261223`, started from `main` at `f427c1314`, the head of **draft pull request #112**; not merged, not deployed.

Line 6.

**Deployed state:** read 2026-12-25 14:45 UTC: `https://splithappens.run/version.json` names `f427c1314` (`main`, built 2026-12-25T10:49:36Z) and `/data/live.json` names `pace-notes-marathon-half-20261113-1113` (`as_of` 2026-11-19T17:07:30Z). Nothing of this adoption is live.

## `docs/RUNNERS_AND_REPORT.md`

Line 5.

**State on December 25, 2026.** This document describes **runner lookup version 2**, on `main` and live since pull request #101 (merged November 20, 2026): its builder (`analysis/build_runner_lookup.py`), format (`analysis/lookup_format.py`), reference decoder and search planner (`scripts/lib/lookup.cjs`, with `scripts/lib/lookup-files.cjs` for Node scripts), verifier (`scripts/verify-lookup.cjs`), source-side audit (`analysis/lookup_audit.py`) and browser client (`lib/runner-search.ts`, `components/RunnerSearch.tsx`, `components/runner/`). The branch `claude/data-20261223` holds the build of `pace-notes-marathon-half-20261223-1812`, imported December 25, 2026: the format, the search and the rules are unchanged, the builder and the audit read the person links through [the repair of this release's link file](../REFRESH_20261223_1812.md#the-person-links-and-their-repair), and three reviewed lists took this release's entries (`lookup-timing.json` two wordings of a timing basis, `lookup-placeholders.json` and `lookup-half-records.json` their counts). What production serves is in the handoff's [Current state](../PROJECT_HANDOFF.md#current-state). Version 1's contract is kept word for word under [History](../RUNNERS_AND_REPORT.md#history), as are this line's earlier wordings. The sections [Copy editions](../RUNNERS_AND_REPORT.md#copy-editions) and [Race report](../RUNNERS_AND_REPORT.md#race-report) describe pages the new release does not change.
