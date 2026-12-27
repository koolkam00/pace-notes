# Project handoff: lines of December 26, 2026, before the rebuilt autopilot was switched on

Moved here unchanged on December 27, 2026 from [the project handoff](../PROJECT_HANDOFF.md), as `main` holds them at `a18b550b7` (the squash merge of #115). They are the rows of its Current state block, checked on December 26 at 20:31 UTC after #113 merged, and the lines of the other sections that the merges of #116, #114 and #115 and the switch of the scheduled task made untrue, replaced on the branch `claude/record-autopilot-on`. Word for word; only the targets of relative links are re-pointed, so that they resolve from this folder.

## Current state

Source lines 7, 11, 12, 13, 16, 19, 20, 22, 23, 24.

**Checked 2026-12-26, 20:31 UTC, after #113 merged** that evening. #113 changed rules and documents, no page: the rows on checks, releases and access are still those of #112, with their own times. Keep four facts apart: release notes, measured results, repository state and deployed state. Never write "live" for anything without reading `/version.json` again. After a merge that changes a page, data, a contract or a workflow, replace this block, with its date, in the next pull request ([AGENTS.md](../../AGENTS.md) rule 19). The lines this block held after #112 merged are in [history](handoff-2026-12-26-before-the-autopilot-rebuild.md); the blocks before it are listed under [History](../PROJECT_HANDOFF.md#history).

| Fact | Value | How it was checked |
| --- | --- | --- |
| `main` | `9010e2219` (`9010e221971f7ac51b0a23c247959c86578a6f6e`), "Autopilot rules in step with the site, and the record of #112 (#113)", squash-merged 2026-12-26 19:00:40 UTC with its expected head `16789da47`. The site's code and data are those of `ef1274350` (#112) | the merge answer; `git diff --stat ef1274350 9010e2219`; `git ls-remote origin refs/heads/main` (2026-12-26 20:31 UTC) |
| Production | `9010e2219`, ref `main`, built 2026-12-26T19:01:24.789Z | `curl -s https://splithappens.run/version.json` (2026-12-26 20:31 UTC) |
| Production data | `release_tag` `pace-notes-marathon-half-20261223-1812`, schema 2, status ready, `as_of` 2026-12-25T20:45:08Z, `input_as_of` 2026-12-23T23:52:04Z, 8,200,507 records, 4,124,026 eligible finishes, `cohort_manifest_sha256` `ad4bba68…7497b` | `curl -s https://splithappens.run/data/live.json` (2026-12-26 20:31 UTC, unchanged since 2026-12-25 22:59 UTC) |
| `main`'s own runs | "Website data validation" (run 51993779842): success, completed 2026-12-26 19:28:06 UTC (`privacy-e2e` 19:14:14, `verify` 19:28:06), 27 minutes after the merge; since #114 its work is spread over several jobs ([operations](../OPERATIONS.md#checks-by-change-type)). "Half marathon" last ran on `ef1274350`: success, 2026-12-25 23:03:34 UTC | GitHub Actions, the runs whose head is `9010e2219` (2026-12-26 20:31 UTC) |
| Open pull requests | #114 (the draft that carries this block), #115 (the trial run of the new autopilot, a draft on #114's branch, held by the label `do-not-merge`), #77 (draft), #49 (draft) and #29 | GitHub (2026-12-26 20:31 UTC) |
| Autopilot | Rebuilt from the ground up by #114 ([guide](../AUTOPILOT.md)). The scheduled task of the one before it runs until #114 is merged and the new one is switched on; its next run is due on Monday, December 28, 2026, at about 13:00 UTC. Its last pull requests were #108 (2026-12-07) and #109 (2026-12-15); its runs of 2026-12-17, 2026-12-21 and 2026-12-24 changed nothing. Not paused: no open issue carries `autopilot:paused`. #97, #100 and #106 are still open; #111 answered the first and the last, #101 fixed the second, and they close with the switch | GitHub issues and pull requests (2026-12-26 20:31 UTC), the log issue's comments (22:41 UTC) |

- **The merge.** The owner asked for it on 2026-12-25 at 22:51 UTC: "Yea", in answer to "Do you want me to merge pull request #112 and make the December 23 race results live on the site?" ([register](../OWNER_DECISIONS.md)). #112 was squash-merged at 22:52:38 UTC, pinned to its head. The automatic code review of that head, started when the draft was marked ready, finished at 22:59 UTC, after the merge, with no findings.

- **What #112 brought** (deployed state since 22:54 UTC): the site runs on `pace-notes-marathon-half-20261223-1812`. The same 201 editions and 4,124,026 finishes are counted, so the charts and stories barely move; 380,065 more marathon results and 26,423 more half results can be looked up, Valencia, Philadelphia and Sacramento 2026 with their pacing; 20 races joined the marathon list, and 89 that stood in it two to eight times are one each now, which makes 669 (804 before); Irving has a page, and Québec's two pages are one, to which the old address forwards. The release's person-link file had lost readings of names and ages, and with them the runners of 25,303 results that had not changed; a reviewed repair gives 24,274 of them their runner back, and the file has to be issued again (item 14 of [remaining producer work](../PROJECT_HANDOFF.md#remaining-producer-work)). What moved and why, measured: [refresh record](../REFRESH_20261223_1812.md).

- **What to read in PostHog next.** Annotation 723292 marks the deploy: fewer searches should find nobody from there on. The events #111 added are to be judged after about January 8, 2027 ([analytics](../ANALYTICS.md#the-posthog-project-december-25-2026)).

## Open for the owner

Source lines 36, 46.

2. **Switching on the rebuilt autopilot** (#114). You asked for it on December 26, 2026: "remake the autopilot form the ground up sotis fully optimzed" ([register](../OWNER_DECISIONS.md)). It takes your word for two things: the merge of #114, and the scheduled task that starts its runs ([how a run starts](../AUTOPILOT.md#how-a-run-starts)). What is yours to do with it afterwards fits in [one table](../AUTOPILOT.md#for-the-owner).

5. **Small steps for the autopilot.** Delete two branches that tests left behind, `autopilot/2026-11-09-push-probe` and `claude/vercel-bot-author-test` (one empty commit of December 26, 2026, which showed that Vercel deploys what a workflow commits; both were there that day). Do not archive or delete the session "Pace Notes autopilot: starter" while the new scheduled task is on; the old standing session "Pace Notes autopilot" may go once the old task is off. What would make it safer still is under [optional hardening](../AUTOPILOT.md#optional-hardening-owner-steps).

## Recent changes

Source line 91.

Every merged pull request below is an ancestor of `9010e2219`, the production build checked above. The opening line before #112 merged is in [history](handoff-2026-12-25-current-state-before-merge-112.md#recent-changes-the-opening-line).
