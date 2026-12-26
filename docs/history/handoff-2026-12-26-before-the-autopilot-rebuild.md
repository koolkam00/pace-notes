# Project handoff: lines of December 25, 2026, before the autopilot was rebuilt

Moved here unchanged on December 26, 2026 from [the project handoff](../PROJECT_HANDOFF.md), as `main` holds them at `9010e2219` (the squash merge of #113, 2026-12-26 19:00:40 UTC). They are the rows of its Current state block, checked on December 25 after #112 merged, and the lines of the other sections that #113 and the rebuild of the autopilot (#114) made untrue, replaced on the branch `claude/autopilot-rebuild`. Word for word; only the targets of relative links are re-pointed, so that they resolve from this folder.

## Current state

Source lines 7, 11, 12, 13, 14, 15, 16, 19, 20.

**Checked 2026-12-25, 22:54–23:26 UTC, after #112 merged** that evening. Keep four facts apart: release notes, measured results, repository state and deployed state. Never write "live" for anything without reading `/version.json` again. After a merge that changes a page, data, a contract or a workflow, replace this block, with its date, in the next pull request ([AGENTS.md](../../AGENTS.md) rule 19). The block checked on 2026-12-25 at 14:45–14:50 UTC, after #111 merged, is in [history](handoff-2026-12-25-current-state-before-merge-112.md); the blocks before it are listed under [History](../PROJECT_HANDOFF.md#history).

| Fact | Value | How it was checked |
| --- | --- | --- |
| `main` | `ef1274350` (`ef12743508ae56fee4390868dbfeb662fde2b351`), "Data: the race results of December 23, 2026 (#112)", squash-merged 2026-12-25 22:52:38 UTC with its expected head `dd4054cd7`; the merged tree is that head's tree | the merge answer and `git rev-parse` of both trees; `git ls-remote origin refs/heads/main` (2026-12-25 22:59 UTC) |
| Production | `ef1274350`, ref `main`, built 2026-12-25T22:53:28.063Z; it served the merge commit by 22:54:45 UTC | `curl -s https://splithappens.run/version.json` (2026-12-25 22:54:45 and 22:59 UTC, the same three values) |
| Production data | `release_tag` `pace-notes-marathon-half-20261223-1812`, schema 2, status ready, `as_of` 2026-12-25T20:45:08Z, `input_as_of` 2026-12-23T23:52:04Z, 8,200,507 records, 4,124,026 eligible finishes, `cohort_manifest_sha256` `ad4bba68…7497b` | `curl -s https://splithappens.run/data/live.json` (2026-12-25 22:59 UTC) |
| Checks before the merge | On `dd4054cd7`, in a clean checkout: the build (319 pages) and 29 of 29 steps; the full run was on the commit before it, which holds the same data ([receipts](../REFRESH_20261223_1812.md#checks-and-receipts)). CI on `dd4054cd7`: all 13 check runs passed. Its preview had the tested build's words on all 224 pages of the sitemap | the pull request's record; its check runs |
| Checks after the merge | `npm run autopilot:smoke -- --base https://splithappens.run --quick --expect-sha ef12743508…`: 27 pages, 56 of 56 checks, old Safari 27 of 27, no third-party request; home lab LCP 1.5 s, CLS 0.001, TBT 80 ms. `npm run verify:seo:live`: all 26 checks. All 224 pages of the sitemap have the tested build's words, and 128 data files (8 manifests among them) its bytes; `/courses/levis-quebec` forwards to `/courses/quebec` | the lead's runs (2026-12-25 22:55–22:57 UTC) |
| `main`'s own runs | "Website data validation" (run 51860251495): success, completed 23:25:07 UTC (`privacy-e2e` 23:06:19, `verify` 23:25:07). "Half marathon" (run 51860251509): success, 23:03:34 UTC (`check` 22:54:34; `source`, which rebuilds the half from the public files, 23:03:34). "Autopilot merge" (run 51863933623): success, 23:25:31 UTC, its merge jobs skipped | GitHub Actions, the runs whose head is `ef1274350` (read 2026-12-25 23:25 UTC) |
| Open pull requests | #113 (the draft that carries this block), #77 (draft), #49 (draft) and #29 | GitHub (2026-12-25 22:59 UTC, before it was opened) |
| Autopilot | Not paused: no open issue carries `autopilot:paused`. Its last runs were 2026-12-07 (#108) and 2026-12-15 (#109); the next is due on Monday, December 28, 2026, at about 13:00 UTC, the first on the `@v3` scorecard. Open and waiting for the owner: #97 (answered by `@v3`), #100 (its cause is fixed) and #106 | GitHub issues and pull requests (2026-12-25 23:01 UTC) |

## Open for the owner

Source lines 36, 46, 57.

2. **The autopilot.** Its own files are in step with the site since #113, at your request of December 26, 2026 ("yes add the autopilot edits and merge it"): the units rule, the adopted release and the labels of the releases of November 30 and December 23. In the same message you asked for it to be rebuilt from the ground up; that comes in a pull request of its own ([register](../OWNER_DECISIONS.md)).

5. **Autopilot.** It runs, and has shipped three changes since November 20 ([Current state](../PROJECT_HANDOFF.md#current-state)). To stop it, add `autopilot:paused` to any open issue. Small steps that are still yours: delete the branch `autopilot/2026-11-09-push-probe`, which a push test left behind (still there on December 25, 2026 at 04:34 UTC); do not archive or delete the standing session while its task is on ([optional hardening](autopilot-2026-12-26.md#optional-hardening-owner-steps)); close #100, whose cause is fixed (the browser jobs have run on `ubuntu-24.04` since #101, and `privacy-e2e` passed on #110, #111 and `main`), and #97, which `@v3` answers. `report` was added to the PostHog recording URL blocklist on December 25, 2026 at 03:18 UTC. The error guardrail is settled by `error_visit_rate@v3` since #111 merged.

16. **The autopilot's own files.** Corrected on November 11, 2026 under your request of that day: constitution §2.1 (the adopted release and the half pin), §3.4 (the release labels `RELEASE_LABEL` holds) and §7 (the traffic figure, dated), and the guard's list of release labels; both lists gained the release of November 13 on November 20, 2026 (#103). The releases of November 30 and December 23 and the kilometres followed on December 26, 2026 (#113). Still proposed: the half dates `20261029` and `20261030` in §3.4, which need the same addition to `RELEASE_LABEL` in `scripts/lib/words.cjs`; protecting the contract and refresh documents in §6; and, in `autopilot/metrics.md`, labelling the registry example (`home-hero`, `started: '2026-10-19'`) as an example, since `lib/experiments.ts` holds no experiment.

## Subsystem index

Source line 87.

| Subsystem | Contract | Builder | Verifier | Workflow |
| --- | --- | --- | --- | --- |
| Autopilot | [autopilot](autopilot-2026-12-26.md), `autopilot/CONSTITUTION.md`, `autopilot/metrics.md` (the metric definitions), the playbook `.claude/skills/pace-notes-autopilot/SKILL.md` | — | `verify:autopilot`, `autopilot-guard`, `autopilot-smoke` | `autopilot-guard.yml`, `autopilot-merge.yml`; a scheduled task in Claude, not a workflow, starts the runs ([setup](autopilot-2026-12-26.md#setup-and-prerequisites)) |

## Recent changes

Source lines 91, 104.

Every merged pull request below is an ancestor of `ef1274350`, the production build checked above. The opening line before #112 merged is in [history](handoff-2026-12-25-current-state-before-merge-112.md#recent-changes-the-opening-line).

- **#92, the autopilot repair** (`dc89b65c`, squash-merged 2026-11-11 01:17 UTC). The `@v2` metric definitions, a run in one standing session, the merge workflow's ready wait and its label creation. Record: [autopilot](autopilot-2026-12-26.md#setup-and-prerequisites) and [history](autopilot-2026-11-09.md).
