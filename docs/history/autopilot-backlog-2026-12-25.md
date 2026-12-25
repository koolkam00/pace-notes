> Moved verbatim on December 25, 2026 (`claude/analytics-engine`, #111) from `autopilot/backlog.md`, lines 34–125 at `5654404aa` (`main`), when the list was ranked again on readers' visits and the site redesigned on December 24, 2026. The current list is [the autopilot's backlog](../../autopilot/backlog.md). Most of these numbers count automated visits as visits.

## Ready (ranked)

1. **Bring error visits back under the guardrail**
   - **Evidence (2026-11-09, PostHog):**
     - the guardrail `error_visit_rate@v1` must stay at 1% or less and must not double (`autopilot/metrics.md`);
     - 12 of 582 visits (2.06%) had at least one `site_error` over 2026-10-12..2026-11-08, and 11 of 411 (2.68%) over 2026-10-21..2026-11-08;
     - 1% of 582 visits is 5.82, so six visits with an error in 28 days are already past it;
     - the 17 `site_error` events from 2026-10-12 to 2026-11-09, by `category`: `chunk_load` 6, `js_error` 4, `unhandled_rejection` 3, `data_fetch` 2, `render` 2.
   - **Change:** find the cause of the largest kind first. A guess, not a finding: a tab opened before a deploy asks for a script file the new build no longer has, and the one-time reload then repairs it. A run may fix a cause in page or component code that is not protected. The files that count, catch and reload on errors are protected (`lib/analytics.*`, `lib/data-fetch.*`, `lib/chunk-reload.*`, `components/SiteAnalytics.*`, `app/**/error.*`, `app/**/global-error.*`), so any change to how errors are counted, caught or reloaded needs the owner (see Needs the owner).
   - **Metric:** error_visit_rate@v1.
   - Reach: every visit, because this guardrail judges every other change. Effort: S–M. Risk: low.
   - Until the rate is back at 1% or less, each new entry's decision rule says in advance, with the numbers, that this guardrail is already past its threshold, and names the part of its rule the entry will be judged on (skill, step 5.3).
   - **Update (2026-11-12, PostHog, 2026-10-21..2026-11-11):** 13 of 447 visits had a `site_error` (2.9%); without the 137 automated-looking desktop visits, 10 of 310 (3.2%), so leaving those out does not bring the rate down. The 17 events by `category`: `chunk_load` 7 (all Mobile Safari, on `/`, `/about`, `/stories` and `/runners`), `js_error` 3, `unhandled_rejection` 3, `data_fetch` 2, `render` 2 (desktop). A `site_error` carries only its category, so the cause is not in the data: reproduce it. The live smoke test on 2026-11-12 passed all of its 212 checks, so it does not reproduce any of them.
   - **Update (2026-11-19, PostHog, 2026-10-22..2026-11-18):** 12 of 479 visits had a `site_error` (2.5%); none of the 64 visits of the last 7 days did. All 7 `chunk_load` events (6 visits, all Mobile Safari) fired within a minute of their visit's first event, and 4 of the 6 visits were one page. A visit starts again after idle time, so the guess above (a tab opened before a deploy) is still possible; so are a page shown again from the browser's stored copy after a deploy and a first load that fails on a poor connection. The data cannot tell them apart: reproduce one before proposing anything. All three are handled in protected files (`lib/chunk-reload.*`, the error pages) or in hosting settings, so a fix is likely the owner's: bring a reproduction and a concrete proposal to an `autopilot:needs-owner` issue, not a guess.
   - **Update (2026-11-26, PostHog, 2026-10-29..2026-11-25):** 5 of 312 visits had a `site_error` (1.60%); the 8 days before that, 2026-10-21..2026-10-28, had 8 of 255 (3.14%), and both counts are small. The most recent `site_error` was on 2026-11-11, and none of the 56 visits of the last 7 days had one. Still above 1%, on few visits: 1% of 312 is 3.12. Nothing to reproduce this run; if no new error arrives, the 28-day rate falls under the threshold by itself around 2026-12-10, when the last error leaves the window.
   - **Update (2026-12-03, PostHog, 2026-11-05..2026-12-02):** 13 of 707 visits had a `site_error` (1.84%); phones in the last 7 days, 10 of 241 (4.15%). The forecast in the 2026-11-26 update did not hold, because a new kind arrived: 11 `js_error` events on 2026-12-01 and 2026-12-02, all on Chrome 158 on Android (10 of its 21 phone visits; 0 of 203 Mobile Safari visits), every one less than a second before the visit's `$pageleave`, and with nothing after that. 7 of those 10 visits were answered, so it looks like an error as the page is left, not one that stops a reader. Two emulated Android runs did not reproduce it (Chromium 153, analytics blocked or stubbed). The event carries only its category, so the cause is not in the data: issue #106 asks the owner for a look on a real phone and proposes how such errors could be told apart. Read the error rate with and without these until it is settled.
   - **Update (2026-12-07, PostHog, 2026-11-09..2026-12-06):** 16 of 1,014 visits had a `site_error` (1.58%); in the last 7 days 14 of 832 (1.68%), phones 13 of 275 (4.73%). The Android page-exit errors go on: 12 of the 24 Chrome-on-Android phone visits of the 7 days had one, including both such visits since 2026-12-03, each between 12 and 203 ms before the visit's last `$pageleave`; no other browser had a `js_error`. Two `chunk_load` events came on 2026-12-04 (one Mobile Safari, one desktop Chrome on Linux). Issue #106 has no answer yet.
   - **Update (2026-12-15, PostHog, 2026-11-17..2026-12-14):** 14 of 1,442 visits had a `site_error` (0.97%), but only because 1,031 marked visits fill the denominator: without them 14 of 411 (3.4%). 13 of the 15 events were the Android Chrome page-exit `js_error` of 2026-12-01..2026-12-05 (issue #106); the other 2 were `chunk_load` on 2026-12-04 (one desktop Chrome on a course page, one Mobile Safari on `/tools/predictor`). Nothing since 2026-12-05, and no Chrome-on-Android visit from 2026-12-06 to 2026-12-14 (one on 2026-12-15 had no error, too little to tell), so the cause is untested, not gone. Nothing to reproduce this run.
2. **Give desktop visits an answer on the first screen**
   - **Evidence (2026-11-09, PostHog, 2026-10-21..2026-11-08, 411 visits):**
     - desktop was 210 of the visits (51.1%), and 20 of them were answered (9.5%, `answered_visit_rate@v2`), against 65 of 201 on phones (32.3%);
     - 179 desktop visits (85.2%) were one page with no answer signal, against 113 on phones (56.2%);
     - 23 of 128 desktop home landings continued (18.0%, `home_continuation_rate@v2`), against 73 of 131 on phones (55.7%);
     - desktop LCP p75 was 2,178 ms over 2026-10-12..2026-11-08, against 804.5 ms on phones; by page on desktop: the home page 2,380 ms (107 samples), `/runners` 3,770 ms (23) and `/finish-times` 3,937 ms (18). The guardrail `web_vitals_p75@v1` reads phones only;
     - 29 of the 210 desktop visits were direct, one-page landings on `/finish-times` (15) and `/runners` (14) on the same six days between 2026-10-21 and 2026-11-02, so they may share one source. Who made them is not known: read desktop figures with and without them (`autopilot/LEARNINGS.md`, 2026-11-09).
   - **Update (2026-11-12): most of this evidence looks automated. Do not choose this item on the numbers above.** Over 2026-10-21..2026-11-11, 137 of the 229 desktop visits had a viewport exactly the size of the screen, none of them opened a second page, and they came on 12 of 22 days (`autopilot/LEARNINGS.md`, 2026-11-12; issue #97). The direct one-page landings on `/finish-times` and `/runners` noted above are almost all among them. Among the other 92 desktop visits, 22 were answered (23.9%, against 31.2% on phones) and 26 of 72 home landings continued (36.1%, against 81 of 142 on phones, 57.0%). What is left is a smaller question, about the home page: why fewer desktop home landings go on to a second page. 72 landings is too few to be sure of it. The desktop LCP figures above include the automated-looking visits too; re-measure them without.
   - **Change:** look at desktop recordings of the home page and at `home_depth@v2` by device first, then choose one change to the first screen a desktop visit sees.
   - **Metric:** answered_visit_rate@v2 on desktop, home_continuation_rate@v2.
   - Reach: very high. Effort: S–M. Risk: medium (visual), so check screenshots carefully.
3. **Make the home page lighter on phones**
   - **Evidence (2026-10-14, lab, 390 px, 4× CPU, 1.6 Mbps):**
     - total blocking time 1.6–4.1 s;
     - FCP/LCP 1.9–3.3 s;
     - page weight 895 KB, of which 395 KB is fonts and 325 KB is JS;
     - home HTML 667 KB raw, about 300 KB of it inline SVG (2,152 rects);
     - 3,929 elements before interactive;
     - 27 phone screens long.
   - **Change:**
     - Draw the below-the-fold charts (PacingBarcode, FinishHistogram, SecondsLens, GapGauge, BreakEven, GhostRace, Untangle) only when they come within about one screen, using fixed-height placeholders. Keep the text server-rendered.
     - Subset or trim the Fraunces "full" fonts (119 + 147 KB). Load the italic only where it is used.
   - **Metric:** quick_exit_rate, phone LCP p75, home_continuation_rate.
   - Reach: very high. Effort: M–L. Risk: medium (visual), so check screenshots carefully.
   - **Needs re-measure (2026-10-30):** the charts named above no longer exist after the October redesign (0 references in `app/`, `components/` and `lib/`), and the font files changed with it (`app/styles/fonts.css`). Measure the current home page before choosing this.
4. **Cut idle animation cost**
   - **Evidence:** with the page idle at 4× CPU, main-thread work per 10 s was 2.6 s on `/stories` and `/tools` (RunnerLane redraws 50×/s via React state in `components/art/useTicker.ts`) and 4.0 s on the home page with the replay playing.
   - **Change:** move RunnerLane to CSS or Web Animations transforms. Cap the replay at 30 fps and update its stats panel at 4 Hz or less. Pause animations that are off screen.
   - **Metric:** INP p75 and battery-friendliness; lab total blocking time.
   - Reach: high. Effort: S–M. Risk: low.
   - **Needs re-measure (2026-10-30):** `RunnerLane` no longer exists (0 references); `components/art/useTicker.ts` is still used by `components/viz/RaceReplay.tsx`, `components/SiteHeader.tsx` and `components/MotionToggle.tsx`. Measure idle main-thread work on the current pages first.
5. **Shorten or restructure the 27-screen home story for phones**
   - **Evidence:** in recordings, the deepest home scroll was 2,063–5,389 px out of 22.8k on phones. People who stay do read: before the redesign the median time before a second page was 6.5 s, after it 46.5 s.
   - **Change ideas** (pick one per run):
     - a sticky chapter index;
     - collapse each chapter to a "key finding" card with "read the full chapter";
     - move the strongest chapter first.
   - Use `home_depth@v1` and `section_viewed` to see where readers stop before choosing.
   - **Metric:** home_depth, answered_visit_rate.
   - Reach: very high. Effort: M. Risk: medium. Best run as an experiment after `home-hero-v1` concludes.
   - **Correction (2026-10-30):** `home-hero-v1` never ran (see Done). The 27-screen home described here was replaced by the StoryBrand home (#65, `b7a675c`, 2026-10-16), so re-measure first. `home_depth@v1` counts `chapter-*` sections, which that home no longer sends, so this item waits for the owner's `@v2` decision on the metrics (`docs/AUTOPILOT.md`, setup and prerequisites).
   - **Update (2026-11-09):** `autopilot/metrics.md` now has `@v2` definitions, written 2026-11-09 (pull request #92) and in force once the owner merges it. `home_depth@v2` counts how many of the home sections `stakes`, `guide` and `cta` a home landing saw (0 to 3), so the present home page can be measured. Over 2026-10-21..2026-11-08, of 259 home landings, 176 saw none of the three, 20 saw one, 21 two and 42 all three.
   - **Update (2026-11-11):** pull request #92 merged on 2026-11-11 at 01:17 UTC (`dc89b65c`), so the `@v2` definitions are in force. The owner lifted the autopilot's pause the same day; no full run has happened yet.
6. **Explain why totals differ**
   - **Evidence (refreshed October 17, 2026, release `htw-db-2026-10-16-1652`, from the built pages):** pages print different group totals without saying why: the home hero says "3.9 million"; `/research` and `/slowdown` print 3,871,767 finishes; `/stories/pacing-types` prints 3,733,382 (the pacing-type group); `/stories/final-kick` prints 3,710,359 (the final-kick group). The 0934-era figures (3,414,116, 3,517,336, 4.46 million, 3.26 million) are gone, and the tools page no longer prints a total. Since October 16 the explanation of each total lives only on `/methodology` (insights-only rule).
   - **Change:** link the first figure on each page that prints a group total to the matching /methodology anchor, so the difference is one tap away. No popover or method text on the page itself (insights-only rule), and no new calculations.
   - **Metric:** feedback `numbers_look_wrong` share, trust (qualitative).
   - Reach: medium. Effort: S. Risk: low.
   - **Update (2026-10-30):** the adopted release is now `private-export-20261021-1050`, whose eligible total is 4,108,749 (`/data/live.json`, `corpus.eligible_finishes`); the totals above are 1652's. Re-read which totals the pages print before choosing this.
   - **Update (2026-11-09):** the adopted release is now `master-20261103b`, whose eligible total is 4,222,246 (`/data/live.json`, `corpus.eligible_finishes`, read from production 2026-11-09 22:53 UTC); the 4,108,749 above is 1050's. Re-read which totals the pages print before choosing this.
7. **Lighten `/runners` (UI part only)**
   - **Evidence:**
     - it downloads a 326.7 KB `manifest.json` before search works, about 1 MB in total;
     - phone CLS is 0.078;
     - 23.6% of searches find nothing.
   - **Change:** reserve space for the coverage panel and show the search box immediately, with a clear "loading names…" state. Splitting the manifest touches the data export, so it needs the owner.
   - **Metric:** no_match_search_rate, `/runners` quick exits, CLS.
   - Reach: medium. Effort: S. Risk: low.
   - **Update (2026-10-30):** under 1050 the committed `public/data/runners/manifest.json` is 926,117 B (uncompressed). Re-measure what the page downloads before choosing this.
8. **Investigate rage clicks on tool steppers**
   - **Evidence:** one phone recording (2026-10) had 50 rage clicks across `/courses` and then the tools. They may come from repeated taps on stepper buttons.
   - **Change:** check whether stepper buttons need press-and-hold or larger steps on phones. Fix this only if recordings show frustration rather than deliberate repeated taps.
   - Reach: low–medium. Effort: S.
9. **Story pages: a clear "what next" at the end**
   - **Evidence:** 18 `/stories` → `/stories` moves were hidden before per-story paths existed. Story completion is now measurable (`story_completion_rate@v1`).
   - **Change:** at the end of each story, add one strong next step that matches the story: the related tool prefilled, or the next story. Consider a reading-progress cue.
   - **Metric:** story_completion_rate, answered_visit_rate.
   - Reach: medium. Effort: S.
10. **Predictor page as a landing page**
   - **Evidence:** the predictor is the most-opened tool (19 visits in 30 days) and the most common exit page after the home page. All 4 visits that landed on it left after one page.
   - **Change:** after a result, offer the two most useful next steps prominently: the pace band and "how did finishers near this time pace?". The tool handoffs in the setup bundle start this; evaluate them first.
   - Reach: medium. Effort: S.

   - **Update (2026-12-07): do not choose this on the landing numbers.** Over 2026-11-09..2026-12-06, 27 visits without both markers landed on `/tools/predictor` and none used it, but 26 of the 27 were on phones (25 Mobile Safari), 24 of the 27 had no referrer, 24 had no `$pageleave`, none saw a section, and 26 came on 2026-12-01..2026-12-05, the two days of the burst from Instagram and the three after. Phone visits that reached the predictor from another page used it in 38 of 40. The tools keep their inputs in the page's address, so a tab reopened later, or a page handed from an in-app browser to Safari, counts as a new, unanswered landing: that is a reading the data fits, not one it shows, and it is likelier than a first screen that fails (the page shows a worked example on arrival). `/tools/plan` (20 landings, 17 on phones, none with a `$pageleave`) and `/stories/half-to-full` (15, all Mobile Safari, none with a referrer) look alike on those counts.
