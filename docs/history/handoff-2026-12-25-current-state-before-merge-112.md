# Project handoff: the Current state of December 25, 2026, after #111 merged

Moved here unchanged on December 25, 2026 from [the project handoff](../PROJECT_HANDOFF.md), as `main` holds it at `ef1274350` (the squash merge of #112, 2026-12-25 22:52:38 UTC). It holds the Current state block (source lines 7–26), checked after #111 merged and before #112 did, and the lines that the merge of #112 made untrue (31, 33, 36, 37, 38, 39, 45, 55, 60, 65, 94, 167), replaced on the branch `claude/record-112`. Word for word; only the targets of relative links are re-pointed, so that they resolve from this folder.

## Current state (checked 2026-12-25, 14:45–14:50 UTC)

Source lines 7–26.

**Checked 2026-12-25, 14:45–14:50 UTC, after #111 merged** that morning. Keep four facts apart: release notes, measured results, repository state and deployed state. Never write "live" for anything without reading `/version.json` again. After a merge that changes a page, data, a contract or a workflow, replace this block, with its date, in the next pull request ([AGENTS.md](../../AGENTS.md) rule 19). The block checked on 2026-12-25 at 04:27–04:35 UTC, after #110 merged, is in [history](handoff-2026-12-25-current-state-before-merge-111.md); the blocks before it are listed under [History](../PROJECT_HANDOFF.md#history).

| Fact | Value | How it was checked |
| --- | --- | --- |
| `main` | `f427c1314` (`f427c1314e8de42458af7aa89376ecc7bc91b3e5`), "Analytics: count what readers do, keep and miss, and ask them what is missing (#111)", squash-merged 2026-12-25 10:49:00 UTC with its expected head `b1202e558`; the merged tree is that head's tree | the merge answer and `git rev-parse` of both trees; `git ls-remote origin refs/heads/main` (2026-12-25 14:50 UTC) |
| Production | `f427c1314`, ref `main`, built 2026-12-25T10:49:36.485Z; it served the merge commit by 10:51:18 UTC | `curl -s https://splithappens.run/version.json` (2026-12-25 10:51:18 and 14:45 UTC, the same three values) |
| Production data | As before: `release_tag` `pace-notes-marathon-half-20261113-1113`, schema 2, status ready, `as_of` 2026-11-19T17:07:30Z, `input_as_of` 2026-11-13T19:30:55Z, 7,820,442 records, 4,124,026 eligible finishes, `cohort_manifest_sha256` `a812fa41…e2299` | `curl -s https://splithappens.run/data/live.json` (2026-12-25 14:45 UTC) |
| Checks before the merge | On `b1202e558`: the type check, the build, `verify:data` (49 of 49 steps), `verify:analytics`, `verify:compat`, `verify:seo`, `verify:autopilot`, the Markdown links and S1 to S8 (117 of 117 jobs). CI on it: `verify`, `autopilot-guard` and `privacy-e2e` passed | the pull request's record; its check runs |
| Checks after the merge | `npm run autopilot:smoke -- --base https://splithappens.run --quick --expect-sha f427c1314…`: 27 pages, 56 of 56 checks, old Safari 27 of 27, no third-party request; home lab LCP 1.5 s, CLS 0.001, TBT 109 ms. `npm run verify:seo:live`: all 25 checks | the lead's runs (2026-12-25 10:51–10:53 UTC) |
| `main`'s own runs | "Website data validation" (run 51773061042): success, completed 11:15:06 UTC (`privacy-e2e` 11:02:37, `verify` 11:15:05). "Autopilot merge" (run 51776277635): success, 11:15:44 UTC, its merge jobs skipped | GitHub Actions, the runs whose head is `f427c1314` (read 2026-12-25 12:09 and 14:46 UTC) |
| Release intake | The newest release of `koolkam00/pace-notes` is `pace-notes-marathon-half-20261223-1812` (published 2026-12-24T12:49:43Z), and production does not use it yet: the draft below adopts it, measured in its [refresh record](../REFRESH_20261223_1812.md). `pace-notes-marathon-half-20261130-0925`, between the two, was read and is not adopted on its own: the newer release holds all of it. `koolkam00/pace-notes-db-backup` holds no newer data | GitHub releases of both repositories (2026-12-25 14:46 UTC) |
| Anonymous access | All 20 assets of `pace-notes-marathon-half-20261223-1812` answered a ranged GET with no token with 206; `https://doi.org/10.6084/m9.figshare.34858428.v5` answered 302 to version 5 of the figshare article. The same held for all 20 assets of `pace-notes-marathon-half-20261113-1113`, which production uses, at 04:34 UTC. No private control was read | [access checks](../OPERATIONS.md#access-checks) (2026-12-25 14:03:04–14:03:06 UTC; [receipt](../evidence/2026-12-25/release-20261223-1812/anonymous-access-2026-12-25.txt)) |
| Open pull requests | #112 (the draft that carries this block), #77 (draft), #49 (draft) and #29 | GitHub (2026-12-25 14:46 UTC, before #112 was opened) |
| Autopilot | Not paused: no open issue carries `autopilot:paused`. Its last runs were 2026-12-07 (#108) and 2026-12-15 (#109); the next is due on Monday, December 28, 2026, at about 13:00 UTC, the first on the `@v3` scorecard. Open and waiting for the owner: #97 (answered by `@v3`), #100 (its cause is fixed) and #106 | GitHub issues and pull requests (2026-12-25 14:46 UTC) |

- **The merge.** The owner asked for it on 2026-12-25 at 10:47 UTC: "yes merge it and make it live", in answer to a question that named the change to kilometres ([register](../OWNER_DECISIONS.md)). #111 was squash-merged at 10:49:00 UTC, pinned to its head.
- **What #111 brought** (deployed state since 10:51 UTC): the site counts the links visits follow, reading time, shares, copies, saved pictures, prints and buttons that did nothing, and says what kind of error a visit met; it asks for feedback on the home page, the lists and an empty runner search; a visitor outside the United States and the United Kingdom starts in kilometres; a name, goal, course or message typed before a page is ready is kept; and the autopilot is judged on readers only (`@v3` in `autopilot/metrics.md`). The first visit after the deploy came at 20:35 UTC (PostHog, read 21:09 UTC) and sent two of the new events, `link_followed` and `page_read`, with the fields [their contract](../ANALYTICS.md) names; the others wait for a visit that does what they count.
- **The PostHog project** was rebuilt the same night (it needs no deploy) and brought into line with #111 once that was live: one shared view gives a row per visit, automated visits are left out by default, and six dashboards, four alerts and four lists of recordings read it ([analytics](../ANALYTICS.md#the-posthog-project-december-25-2026); [what was changed, with the value before](../evidence/2026-12-25/posthog/README.md); [after the merge](../evidence/2026-12-25/posthog/after-the-merge.md)). Judge the new events after about January 8, 2027.
- **Known and left by #110**: at 320 px, ten row charts need a short sideways scroll to show the last value or header, and the home page's "Your race" line cuts the goal time for the longest race names.
- **On the branch, not merged:** #112 (`claude/data-20261223`) rebuilds the site on `pace-notes-marathon-half-20261223-1812`, at the owner's "Yes" of 2026-12-25, 12:38 UTC. The same 201 editions and 4,124,026 finishes are counted, so the charts and stories barely move; 380,065 more marathon results and 26,423 more half results can be looked up, Valencia, Philadelphia and Sacramento 2026 with their pacing; 20 races join the marathon list, and 89 that stood in it two to eight times are one each now, which makes 669 (804 before); Irving gets a page, and Québec's two pages are one, to which the old address forwards. The release's person-link file had lost readings of names and ages, and with them the runners of 25,303 results that had not changed; the branch gives 24,274 of them their runner back, and the file has to be issued again (item 14 of [remaining producer work](../PROJECT_HANDOFF.md#remaining-producer-work)). Measured on that branch, with what moved and why: [refresh record](../REFRESH_20261223_1812.md). It waits for the owner's word (rule 24).

## Open for the owner: the opening line and lines of items 1, 2, 3, 11 and 16

Source lines 31, 33, 36, 37, 38, 39, 45, 55 and 60.

What the merges of November 11, 2026 and the owner's requests of that day settled is in [history](state-sweep-2026-11-11.md#docsproject_handoffmd). Items 1 and 2 are of December 25, 2026 (the two that stood there that morning are in [history](handoff-2026-12-25-current-state-before-merge-111.md)); items 3 and 4 came with the combined release (November 20, 2026; the go is under [History](../PROJECT_HANDOFF.md#history)); the others are as `main` held them before it, with a dated note where their facts changed.

1. **Draft pull request #112** (the results of December 23, 2026): merge it or say what to change ([refresh record](../REFRESH_20261223_1812.md)). Three things to know first:

   - Every adoption adds the whole runner search to the repository again, 0.65 GB this time. GitHub gave the repository's size as 4.5 GB before this one (December 25, 2026) and recommends staying under 10 GB ([repository limits](https://docs.github.com/en/repositories/creating-and-managing-repositories/repository-limits)).

2. **Three lines in the autopilot's own files**, which only you edit:

   - Before its next run (Monday, December 28, 2026, about 13:00 UTC): `autopilot/CONSTITUTION.md` §3.3 still says "Miles are the default unit." Proposed: "Miles are the default unit in the United States and the United Kingdom, kilometers elsewhere." Without it a run could take the change you approved for a mistake.

   - With the merge of #112: §2.1 names the adopted release (it becomes `pace-notes-marathon-half-20261223-1812`), and §3.4 and `BANNED` in `scripts/autopilot-guard.cjs` list the release labels that stay out of copy (add `20261130` and `20261223`, each with a self-test case). The site's own checks already refuse both.

   - Hosting: the host takes the output (production since #101 on 2026-11-20). The build with the results of December 23 is 1,065 MB in 9,909 files (2026-12-25). Still open: the repository's size (item 1). The runner search is 645.2 MB in 7,849 files (index leaves 301.5 MB, profiles 343.2 MB; release `pace-notes-marathon-half-20261223-1812`, December 25, 2026), and the kept branch `claude/release-20261113` holds two versions of November's index leaves; moving the shards to a release asset fetched at build time is proposed for later.

11. **Open pull requests** (read 2026-12-25, 14:46 UTC): #112 (item 1); #77 (release 0829, not adopted, draft since October 21): close it or keep it; #49 (draft) and #29 have been open since September.

16. **The autopilot's own files.** Corrected on November 11, 2026 under your request of that day: constitution §2.1 (the adopted release and the half pin), §3.4 (the release labels `RELEASE_LABEL` holds) and §7 (the traffic figure, dated), and the guard's list of release labels; both lists gained the release of November 13 on November 20, 2026 (#103). What the release of December 23 and the kilometres need is item 2. Still proposed: the half dates `20261029` and `20261030` in §3.4, which need the same addition to `RELEASE_LABEL` in `scripts/lib/words.cjs`; protecting the contract and refresh documents in §6; and, in `autopilot/metrics.md`, labelling the registry example (`home-hero`, `started: '2026-10-19'`) as an example, since `lib/experiments.ts` holds no experiment.

## Subsystem index: its opening line

Source line 65.

Contract documents are the source of each rule; builders are in `analysis/`, verifiers in `scripts/` and workflows in `.github/workflows/`. "In `verify:data`" means the verifier runs in `npm run verify:data`, which CI runs on every pull request. This table describes `main` since #110 (the redesign, merged December 24, 2026); its opening line before that merge is in [history](handoff-2026-12-25-current-state-before-merge-110.md#subsystem-index-its-opening-line), and the table as `main` held it before #101 in [history](handoff-2026-11-20-current-state-before-release-20261113.md#subsystem-index-as-on-main-at-fbe41078). The refresh record it links is the one of the release draft #112 adopts; the record of the release production uses is [November's](../REFRESH_20261113_1113.md).

## Recent changes, the opening line

Source line 94.

Every merged pull request below is an ancestor of `f427c1314`, the production build checked above. The opening line before #111 merged is in [history](handoff-2026-12-25-current-state-before-merge-111.md#recent-changes-the-opening-line).

## Read in order: the data line

Source line 167.

- Data or a release: [data architecture](../DATA_ARCHITECTURE.md), [analysis/README.md](../../analysis/README.md), [export access](../../analysis/ACCESS.md), the [refresh record](../REFRESH_20261223_1812.md) of the release this branch adopts (production's is [`pace-notes-marathon-half-20261113-1113`](../REFRESH_20261113_1113.md)), [release intake](../OPERATIONS.md#release-intake) and the [evidence index](../evidence/README.md).
