> Moved verbatim on December 26, 2026 (`claude/autopilot-rebuild`, #114) from `autopilot/backlog.md`, all 111 lines at `9010e2219` (`main`), when the autopilot was rebuilt at the owner's request. The current list is [the queue](../../autopilot/backlog.md). Only the targets of its relative links are changed.

# Autopilot backlog

The autopilot re-ranks this list every run against fresh evidence, adds what it learns, and moves items between sections. Each item says:
- what is wrong and the evidence (aggregates, dated);
- the hypothesis;
- the metric it should move;
- reach, effort and risk.

The first entries were seeded on 2026-10-14 from a full diagnosis of the live site and 30 days of PostHog data. In that window there were about 510 visits: 78% on phones, 83% landing on the home page, mostly direct or from Instagram.

**Re-measured (2026-11-09, PostHog):** the 78% and 83% above no longer hold. Over 2026-10-21..2026-11-08 (19 days, from the first day of the present home page) there were 411 visits: 210 on desktop (51.1%), 201 on phones (48.9%) and none on tablets; 259 (63.0%) landed on the home page. The dated entry is in `autopilot/LEARNINGS.md`.

Score = reach × expected effect × evidence ÷ effort, adjusted for risk. Don't let the backlog grow past about 25 items: merge duplicates and drop stale ones, giving the reason in the item.

## In flight
Nothing (2026-12-07). The fix that was here is under Done.

Before that: nothing (2026-10-30). The two items that were here moved to Done, with the reason in each.

**Run of 2026-11-12:** no site change. The scorecard counts desktop visits that look automated (137 of 447 over 2026-10-21..2026-11-11; `autopilot/LEARNINGS.md`, 2026-11-12), so a before/after comparison would mostly measure their schedule. Issue #97 asks the owner for a scorecard without them. Until it is settled, prefer a fix (no before/after baseline) to a measured change, and give every rate with and without those visits.

**Run of 2026-11-19:** no site change, for the same reason: issue #97 has no answer yet, nothing was found broken (live smoke test passed, no `site_error` in the last 7 days), and no ledger entry is due. The scheduled run of Monday 2026-11-16 did not happen: its wake-up reached the session on 2026-11-19, together with this one.

**Run of 2026-11-23:** one fix (Done, below). Issue #97 still has no answer, so no measured change; issue #100 (the CI runner) was fixed by the owner in pull request #101 and is waiting to be closed.

**Run of 2026-11-26:** one fix (Done, below), and the bookkeeping for the 2026-11-23 fix. Issue #97 still has no answer, and its marker now misses some visits that look automated (`autopilot/LEARNINGS.md`, 2026-11-26), so still no measured change.

**Run of 2026-12-03:** one fix (Done, below), the bookkeeping for the 2026-11-26 fix, and issue #106 for a new kind of error (below, item 1). The scheduled run of Monday 2026-11-30 did not happen: its wake-up reached the session on 2026-12-03, together with this one. Issue #97 still has no answer, so still no measured change; 159 visits came from Instagram's link address in the last 7 days, 157 of them on phones and nearly all on 2026-12-01 and 2026-12-02, the first real sample in weeks (`autopilot/LEARNINGS.md`, 2026-12-03).

**Run of 2026-12-07:** no site change; bookkeeping for the 2026-12-03 fix only. Nothing was found broken: the live smoke test passed, a walk through the main phone path (the home form to the race planner, three courses, the goal steppers and the unit switch at 390 px) raised no error and no sideways scroll, and the runner search answered a search that finds nothing in 0.7 s on an unthrottled connection (one small thing was seen and left alone: a name submitted before the page's scripts have run, about 3 s on a throttled phone, is lost). The landings that looked like a problem (27 landings on `/tools/predictor` with no answer, 26 of them on phones) may be reopened phone tabs, not a first screen that fails (`autopilot/LEARNINGS.md`, 2026-12-07). Issues #97 and #106 have no answer yet, so still no measured change.

**Run of 2026-12-15:** no site change; bookkeeping only, and the 2026-11-26 fix concluded keep. The scheduled runs of 2026-12-10 and 2026-12-14 were blocked (the PostHog connector needed a new sign-in, done by the owner on 2026-12-15) and this run was started by the owner. Nothing was found broken: the live smoke test passed (253 of 253 checks), and there has been no `site_error` since 2026-12-05. Issue #97 still has no answer, and 71.5% of the 28 days' visits now carry its markers (`autopilot/LEARNINGS.md`, 2026-12-15), so still no measured change.

**Between runs (2026-12-25, the owner's session, not a run):** the list below was ranked again, and pull request #111 proposes the readers-only `@v3` scorecard that issue #97 asks for and the error detail that #106 asks for. Once the owner merges it, measured changes can start again. *(Merged at the owner's word on 2026-12-25 at 10:49 UTC and live by 10:51 UTC, so the `@v3` names hold from there and the new events start there.)*

## Ready (ranked)

Ranked again on 2026-12-25 on readers' visits (`@v3` in `metrics.md`: visits that look automated are left out). The list that stood here, with its dated updates, is in [docs/history/autopilot-backlog-2026-12-25.md](autopilot-backlog-2026-12-25.md); what became of each item is at the end of this section.

Read these three things before choosing:
- **The window.** Unless an item says otherwise, its numbers are for 2026-11-26..2026-12-23, four whole weeks: 399 reader visits, 171 of them answered (42.9%). They describe the site before the redesign, which went live on 2026-12-24 at 20:37 UTC. No before/after window may start earlier than that.
- **The volume.** About 400 reader visits in four weeks. Compare four weeks with four, expect only large changes to show, and do not run an A/B test.
- **The new events.** The items that say "wait for" name an event that is first sent by the deploy of pull request #111. The dashboard "What to fix next" (`docs/ANALYTICS.md`, the PostHog project) shows each one.

1. **Get more of the people who open the runner search to search**
   - **Evidence:** 86 visits opened `/runners`; 48 of them (56%) never searched, 38 did, and 20 opened a runner. Over 90 days, those who came from another page and never searched stayed a median of 8 s; those who opened a runner, 136 s. The old page ended in a card for `/stories/half-to-full`, where 17 of the 77 who never searched went next. The redesigned page has no such card, and #111 keeps a name typed before the page's scripts are ready.
   - **Change:** measure the redesigned page first (two weeks from 2026-12-25). If half still never search, read which links bring them (`link_followed`) and change one thing on the first screen.
   - **Metric:** the share of `/runners` visits with a search (`models.site_visits`, `opened_runner_search` and `searches`), answered_visit_rate@v3.
   - Reach: high. Effort: S. Risk: low.
2. **A search that finds nobody**
   - **Evidence:** 31 of 77 searches found nobody (40%), in 14 visits; 9 visits never found anyone. Races missing from the data are one cause, and the owner's (below). *(2026-12-25: the results of December 23 are live since 22:54 UTC (#112), 380,065 more marathon and 26,423 more half results to find, so this rate starts again from there.)*
   - **Change:** wait for `runner_search_missed` (which kind of race they looked for). One idea: when the typed text is a race's name, offer that race's page. Work it out in the browser alone; nothing typed, and nothing derived from it, may go into an event (rule 18).
   - **Metric:** no_match_search_rate@v3.
   - Reach: medium. Effort: S. Risk: low.
3. **Home page: the visits that leave from it**
   - **Evidence:** 253 of 399 visits land on it, and 64 of those (25%) saw no second page.
   - **Change:** measure the redesigned page first, then read which of its links are followed (`link_followed`) and how far down readers get (home_depth@v3), and change one thing.
   - **Metric:** home_continuation_rate@v3.
   - Reach: very high. Effort: S–M. Risk: medium (visual), so check screenshots carefully.
4. **iPhone landings on other pages that seem to do nothing**
   - **Evidence:** 106 visits in Mobile Safari landed on a page other than the home page; 91 did nothing, and for 77 PostHog has no time on the page. The most landed on: `/tools/predictor` (27 landings, 24 of them of that kind), `/tools/plan` (18; 17), `/stories/half-to-full` (17; 11). They may be tabs shown again and not readers (`LEARNINGS.md`, 2026-12-07).
   - **Change:** none yet. Wait for two weeks of `page_read`, which is sent when a phone puts the page away: a landing with a reading time was a reader. Choose a page only then.
   - **Metric:** one_page_no_action_rate@v3.
   - Reach: high if they are readers, none if they are not. Effort: S. Risk: low.
5. **Turn a plan into something the reader keeps**
   - **Evidence:** 140 visits opened the race planner and 70 changed the plan, the most used tool by far. 1 of the 399 visits kept anything from the site (a printed page or a copied link); 6 more went to the open data.
   - **Change:** wait for `pace_card_opened` and `page_shared`: is the pace card found, and is it saved or shared once open? Then change one thing.
   - **Metric:** the share of planner visits that opened the pace card or kept something, tool_engagement_rate@v3.
   - Reach: high. Effort: S. Risk: low.
6. **Errors readers meet**
   - **Evidence:** 4 of the 399 visits met an error (1.0%, a hair over the 1% guardrail), each a part of the page that did not load (`chunk_load`: 3 in Mobile Safari, 1 in desktop Chrome). 13 more had one only as the page was being left (`js_error`, all in the Instagram app on Android; issue #106), which nobody saw.
   - **Change:** wait for `phase` and `source` on `site_error`, which say when each error came and whose script it was, then fix the largest cause that is in page or component code. How errors are counted, caught or reloaded stays the owner's (below).
   - **Metric:** error_visit_rate@v3.
   - Reach: low, but this guardrail judges every other change. Effort: S–M. Risk: low.
7. **The most opened story is one of the least finished**
   - **Evidence:** 75 visits opened `/stories/half-to-full`; no other story had more than 13. Over 90 days 37% of its visits read it to the end, against 76% to 88% on `/stories/race-replay`, `/stories/race-morning`, `/stories/courses` and `/stories/round-numbers`. 32 of the 75 came from `/runners`, whose closing card for it is gone (item 1), so expect fewer openings.
   - **Change:** find where readers stop (`section_viewed`, `page_read`) and whether they use its guess and its race finder (`part_used`), then change that part only.
   - **Metric:** story_completion_rate@v3.
   - Reach: medium. Effort: S–M. Risk: low.
8. **Tools that are opened and not used**
   - **Evidence (90 days):** the split check was opened in 33 visits and used in 5, the pace band 16 and 3, the weather match 20 and 10. Small numbers.
   - **Change:** look at each first screen on a phone. Change one only if the reason is plain to see.
   - **Metric:** tool_engagement_rate@v3.
   - Reach: low. Effort: S. Risk: low.
9. **Measure the present pages before any speed work**
   - **Evidence:** none that is current. On phones the measured speed is good (28 days: LCP p75 under 0.9 s on every page with enough samples).
   - **Change:** a lab run of the home page's weight and of main-thread work with the page idle. Act only on what it shows.
   - **Metric:** web_vitals_p75@v3.
   - Reach: high. Effort: S. Risk: none.

**What became of the old list** (2026-12-25): "error visits" is item 6; "desktop visits" is dropped, since what was left of its evidence was automated (48 of the 399 readers used a computer); "a lighter home page" and "idle animation" wait for item 9; "shorten the 27-screen home story" is dropped, since that page is gone; "why totals differ" is dropped until a reader says numbers look wrong (no such answer in 90 days); "lighten `/runners`" is done, since the file it loads first is 27 KB (13.8 KB compressed), not 327 KB; "rage clicks on steppers" is dropped, since it rested on one recording of steppers that have been redrawn; "what next at the end of a story" was built by the redesign; "the predictor as a landing page" is item 4.

## Needs the owner (open an `autopilot:needs-owner` issue once; don't duplicate)
- **Script errors as the page is left, on Android Chrome** (added 2026-12-03; issue #106, open). The evidence is in the [old list](autopilot-backlog-2026-12-25.md), item 1. Counting, catching or describing errors is in protected files (`components/SiteAnalytics.*`, `lib/analytics-policy.*`, `autopilot/metrics.md`). **Proposed in #111 (2026-12-25):** `site_error` says when it happened (`phase`: load, use, hidden or exit) and whose script it was (`source`), and `error_visit_rate@v3` leaves out an error that came only as the page was being left.
- **Leave automated-looking visits out of the scorecard** (added 2026-11-12; issue #97, open). About 3 in 10 counted visits over 2026-10-21..2026-11-11 were desktop visits with a viewport exactly the size of the screen and no second page. `autopilot/metrics.md`, the analytics files and PostHog project settings are the owner's, so the issue proposes a `@v3` scorecard that leaves such visits out, or stopping them at their source if it is something the owner runs. **Proposed in #111 (2026-12-25):** the `@v3` scorecard in `metrics.md`; it takes effect when the owner merges it. The PostHog project already leaves such visits out of its charts.
- ~~**Adopt the newer data** (added 2026-12-25).~~ Done the same day, at the owner's word: pull request #112, merged at 22:52 UTC and live by 22:54 UTC. As it stood: Two combined releases are newer than the one the site uses (`pace-notes-marathon-half-20261113-1113`). By their release notes, `pace-notes-marathon-half-20261130-0925` adds 309,574 marathon results and `pace-notes-marathon-half-20261223-1812` 70,501 more (Valencia, Philadelphia, Florence, the California International Marathon, Memphis and Tulsa of the 2026 season). It is the most direct answer to searches that find nobody (Ready, item 2). *(Later the same day: at the owner's word the newer of the two is being adopted, in draft pull request #112, whose [record](../REFRESH_20261223_1812.md) has the measured counts. It waits for the owner's merge, and no run touches it.)*
- **Point each Instagram post at the story it previews**, with `utm_source=instagram&utm_medium=social&utm_content=post` (or `story`, `reel`, `bio`, `highlight`, `dm`). Instagram brings about a third of visits and they all land on the home page. This is owner-side: it changes the post links.
  - **Correction (2026-11-09):** `dm` is not a value the site accepts: `CAMPAIGN` in `lib/analytics-policy.ts` allows `utm_content` only as `bio`, `story`, `highlight`, `reel` or `post`, and a link sent in a direct message should carry no tags (`docs/ANALYTICS.md`, campaign tags). When read on 2026-11-09, PostHog had no page view with a campaign tag.
- **Start recording replays earlier** (protected: `lib/replay-policy.ts`). Recording starts at least 3 s after load plus an idle moment, so quick exits are never recorded.
- **Move the event sanitizer into the lazily loaded SDK chunk** (protected). This is an estimated 0.8–1.2 KB gzip saving on every page.
- ~~**Split the runner-search manifest** (data export).~~ Done with the combined release's search (November 2026): the first file is 27 KB.
- **Verify the site in Google Search Console and submit the sitemap; import into Bing Webmaster Tools.**
- **Any change to how errors are counted, caught or reloaded** (added 2026-11-09; protected: `lib/analytics.*`, `lib/data-fetch.*`, `lib/chunk-reload.*`, `components/SiteAnalytics.*`, `app/**/error.*`, `app/**/global-error.*`; a custom error boundary is an owner-only action). The error guardrail is past its threshold (Ready, item 6). A run fixes causes in page or component code that is not protected; a fix that has to change these files is the owner's.

## Done
- 2026-12-03: `/courses` holds the room for the list of every marathon while it loads (pull request #107, merged 2026-12-03, ledger `2026-12-03-courses-list-room`). After the merge a throttled scroll through the live page gave a layout shift of 0.000 at 390 px and at 411 px (0.63 and 0.54 before). A straight jump to the very bottom on a phone is not helped.
- 2026-11-26: the home page's first phone screen no longer drops when the web font arrives (pull request #105, merged 2026-11-26, ledger `2026-11-26-home-sentence-shift`). The live smoke test's home layout shift at 390 px went from 0.147 to 0.023 and was 0.023 again on 2026-12-03. Concluded keep on 2026-12-15 (0.023 again, captures whole).
- 2026-11-23: the keyboard focus ring on the chapter breadcrumb shows whole (pull request #104, merged 2026-11-23, ledger `2026-11-23-crumb-focus-ring`). The row clipped the ring's top and bottom edges; it now clips only sideways, where the browser can. Checked on the live `/half` page at 390 px after the merge.
- 2026-10-15: experiment `home-hero-v1` was dropped before merge and never ran; the home page shipped without it in PR #60, and its box is in git history at `03cc05b` (moved from In flight on 2026-10-30).
- 2026-10-15: the first improvement bundle (no-match search path, phone header, home-chapter links to tools, round mile ticks, hero copy, tool handoffs, the desktop font-swap fix) shipped in PR #60 (`cbd59f8`) without a ledger line, so it has no pre-registered evaluation; the home page it changed was replaced on 2026-10-16 (moved from In flight on 2026-10-30).
- 2026-10-14: old-Safari crash fix (79 of 115 pages crashed on iOS < 16.4), error pages with one-time reload, privacy-safe visit signals, experiments framework, browser privacy test in CI. This was the setup, shipped by the owner's session.
