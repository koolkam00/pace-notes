# PostHog project 614669 on December 25, 2026

What the overnight work of December 25, 2026 (UTC) set in the project, and the original value of everything it changed but did not create, so each can be put back. The owner's request is in the [register](../../../OWNER_DECISIONS.md); what the project holds and how to read it is in [analytics](../../../ANALYTICS.md#the-posthog-project-december-25-2026).

- `site_visits.sql`: the query of the view `models.site_visits`, as saved at 05:44 UTC. Its numbers for October 13 to December 24, 2026 were the same before and after the new events were added to it at 04:26 UTC and the parts used (`parts_used`) at 05:24 UTC (2,224 visits, 908 of them readers', 311 of those answered, 477 of the readers' with one page and no action). At 05:44 UTC some of its rules were made stricter ([below](#rules-made-stricter-at-0544-utc)).

## Changed, with the original value

| What | Before | After | When (UTC) |
| --- | --- | --- | --- |
| Internal-traffic filter (`test_account_filters`) | `[{"key":"id","type":"cohort","value":576737,"operator":"not_in"}]` | that entry and the reader rule of `autopilot/metrics.md` (`@v3`), the bot flag `$virt_is_bot` included, as one SQL condition | 03:14; the bot flag was a filter of its own until 04:43, which emptied chart 12831700 ("Pages people land on from search engines", 26 visits in 90 days once it was moved) |
| The filter is on by default for new charts (`test_account_filters_default_checked`) | not set | on | 03:18 |
| Recording URL blocklist, first pattern | `^https?://[^/]+/(runners\|your-race)(/\|\?\|#\|$)` | `^https?://[^/]+/(runners\|your-race\|report)(/\|\?\|#\|$)`; the second pattern (`via=runner`) unchanged | 03:18 |
| Primary dashboard | 2107347 | 2557067 ("Pace Notes: start here") | 03:34 |
| Chart 12830559 "Pageviews by section" | the sections below | `/stories/*` counted as Stories, "Research and analyses" with `/research` and `/charts`, "Runner search" with `/report`, "Races" (`/courses/*`), "Half marathon" (`/half/*`); its description carries the date | 03:34 |
| Chart 12830562 "Tools opened" | eight tools: pace calculator, predictor, pace band, course chooser, weather match, projector, split check, qualifying | those and the race planner and Compare your finish | 03:34 |
| Chart 12831699 "What visits do" | the same eight tools; stories only `/stories`, `/slowdown`, `/htw` | the ten tools; every story page | 03:34 |
| Descriptions, tags and the verified mark of 12 events (`tool_used`, `section_viewed`, `analysis_filters_applied`, `runner_search_submitted`, `runner_search_completed`, `runner_profile_opened`, `race_comparison_opened`, `units_changed`, `data_download_clicked`, `page_feedback`, `page_feedback_reason`, `site_error`) | `tool_used` had none of the three; the other eleven were not read before the change | a description of what the event means, the tag `pace-notes` and, where it applies, `got-something`, `feedback` or `health`; marked verified | 04:47 |

The breakdown of chart 12830559 before:

```sql
multiIf(properties.$pathname = '/', 'Home', properties.$pathname IN ('/stories', '/slowdown', '/htw'), 'Stories', properties.$pathname IN ('/finish-times', '/tools/marathon-pace-chart', '/tools/half-marathon-pace-chart') OR startsWith(properties.$pathname, '/tools/marathon-pace/') OR startsWith(properties.$pathname, '/tools/qualifying/'), 'Search pages', properties.$pathname = '/tools' OR startsWith(properties.$pathname, '/tools/'), 'Tools', properties.$pathname IN ('/analyses', '/research/personalized', '/packs', '/your-race') OR startsWith(properties.$pathname, '/analyses/'), 'Analyses', properties.$pathname = '/runners', 'Runner search', properties.$pathname = '/courses', 'Courses', 'About and other')
```

Descriptions before: 12830559 "Pageviews in the last 30 days grouped into the site's sections. Search pages are the pace charts, goal-pace pages, qualifying-race pages and finish-times page built for Google."; 12830562 "Visits in the last 30 days that opened each of the eight tools. This shows that a tool page was opened, not that it was used."; 12831699 "Share of visits in the last 30 days that did each thing at least once. A visit can do several, so the bars do not add up to 100%."

## Created

Delete any of these to undo it; nothing on the site depends on them.

- The view `models.site_visits` (`site_visits.sql`).
- Dashboards 2557067 (start here), 2557068 (journeys), 2557069 (pages, stories and tools), 2557070 (speed, errors and data health), 2557071 (autopilot scorecard) and 2557284 (what to fix next), with their charts.
- Actions 562584 to 562590, which name what the charts count (562590 has been "Kept something: printed, copied, saved or shared" since 05:50 UTC, below).
- Four alerts, checked daily at 12:00 UTC, sent to the owner.
- Four annotations: 720362, 720363, 720364 and 721038 (the burst of visits from Instagram on December 1, added at 06:25 UTC).
- Four pinned lists of recordings, 04:44 UTC: 4467958 (readers who met an error), 4467965 (phone visitors who left the home page fast), 4467966 (race planner: changed the plan) and 4467967 (readers who answered a question).
- One notebook, `4gYy9YRa`, 05:06 UTC ("What readers do on Pace Notes, and what to fix first").
- Eight event definitions, for the events the site sends from the deploy of #111 or had not described: `page_shared`, `link_followed`, `page_read`, `button_failed`, `runner_search_missed`, `pace_card_opened` and `report_exported` at 04:47 UTC, and `part_used` at 05:23 UTC. The words of `site_error` and `part_used` were made more exact at 07:02 UTC (a refused button is `button_failed`; a guess skipped is not counted).

Nothing was deleted, and no paid product, survey, autocapture or heatmap was turned on.

## Rules made stricter at 05:44 UTC

An independent review of the night's work found that the view, one action and the scorecard counted three things too generously. Over every visit up to 05:00 UTC that day (2,718, of them 1,370 readers'), the visits, readers, answers (468), one-page visits (2,050), page views (5,641) and searches (345) are the same under the old rules and the new; these moved:

| Column of `models.site_visits` | Before | Now | Visits |
| --- | --- | --- | --- |
| `errors`, `first_error` | every error, once the site says when it came all but those with `phase = 'exit'` | an error a reader could meet: not `exit`; one from before errors carried a `phase` counts unless the page was left within a second of it | 28 → 18 |
| `errors_while_leaving` | empty for visits before the deploy of #111 | every other error, whenever it came | 0 → 11 |
| `kept_something` | a print, a copied link, a race report saved or shared, a page shared, and opening the open data | the same without the open data, which is an answer but keeps nothing of the site's | 30 → 10 |
| `home_sections_seen` | of four sections, one of which (`paths`) nearly every visit sees | of three: `stakes`, `guide`, `cta` | at most 4 → at most 3 |
| `answered`, `first_answer` | "Yes" to either question was an answer | "Yes" to "Did you find what you came for?" is no answer of its own, as in the scorecard; that question is first asked by #111 | none |

What uses them was changed with them, 05:44 to 05:50 UTC, all of it created that night: chart 15958843 ("Errors readers met, week by week"), 15958911 ("Errors in detail", with when each came), 15960680 ("Every error, by moment and by whose script", until then "What kind of errors readers meet"), the recording list 4467958, the notebook's tables and its paragraph on what to fix first, and action 562590 ("Kept something: printed, copied, saved or shared"), which gained a page shared and lost the open data.

At 06:24 UTC chart 15958836 on "Pace Notes: start here", until then "How visits go, week by week" (the shares that opened a second page and that got something), became "Got something, week by week: Instagram and everyone else", with a point only for ten visits or more, and the notebook's first paragraph says that the month's rise came from Instagram: 167 visits on December 1 and 2, from about 120 places, which looks like one post; without Instagram 213 visits against 195, and 42 of them got something against 49. Those last counts are of the 28 days to December 24 against the 28 before them, while the notebook's ranked list is on November 26 to December 23. At 06:51 UTC the paragraph was put on the list's weeks, after a review found the two apart: without Instagram 208 visits against 203 (October 29 to November 25), and 40 of them got something against 52. The reading is the same: about as many readers, and a smaller share that got something.

## Made ready for the site's second question, 07:42 to 07:55 UTC

The pull request adds a second question, "Did you find what you came for?", so what counts answers was read again before it goes live. All of it was created that night, and none of its past numbers moved.

- Action 562584 ("Got something from the site") follows the `@v3` answer signals: a page shared counts, and a Yes to the second question does not (07:53). Its past is the same under both rules: 1,297 events in 430 visits from September 1 to December 25, 07:00 UTC, automated visits included.
- Chart 15958841, until then "Was this useful? Answers by page", became "What readers answered, page by page": one line for each page and question, with the reasons that belong to it (07:54). Over the same 90 days readers' answers are the same four Yes and one No. The reader rule leaves out one more Yes, on `/tools/plan` (October 22, a Linux desktop whose window was as wide as its screen), and 14 No on `/runners`, October 21 to November 13, from 14 visits whose page filled a screen of exactly 1,920 × 1,080. A browser window does that only in full screen, so they look like scripts that press the buttons they find.
- The alert "a reader answered Was this useful" is now "a reader answered a question on the site" (07:54). Its rule is the same and counts both questions.
- Two paragraphs of the notebook say who searched in vain (07:42): 9 of the 38 visits that searched for a runner never found anyone, 8 of them from Instagram, and four searches in ten came back empty, against one in eight in the four weeks before.
