> Moved verbatim on December 26, 2026 (`claude/autopilot-rebuild`, #114) from `autopilot/metrics.md`, all 543 lines at `9010e2219` (`main`), when the autopilot was rebuilt at the owner's request. The current words are in [the metrics page](../../autopilot/metrics.md), and its queries in [their own files](../../autopilot/queries/scorecard.sql).

# Pace Notes autopilot: metrics (owner-set; protected)

These definitions are fixed so that every run measures the same way. If a definition has to change, add a new version (`@v2`) next to the old one. Keep evaluating entries registered on `@v1` with `@v1`. Only the owner edits this file.

**Versions.** `@v2` was added on November 9, 2026, for five definitions: `answered_visit_rate`, `one_page_no_action_rate`, `quick_exit_rate`, `home_continuation_rate` and `home_depth`. Two things had changed under `@v1`:
- The home page has sent no `chapter-*` section since its redesign (pull request #65, October 16, 2026), so the `@v1` home-chapter answer signal and `home_depth@v1` can only read zero.
- Two answers the site gives were in no `@v1` signal: a pace plan seen by a visit that chose the planner, and a race report.

New ledger entries use the `@v2` name wherever one exists; `answered_visit_rate@v2` is the north star. An entry registered on a `@v1` name is still judged with the `@v1` queries (§2, §3). The home page has had its present sections only since October 21, 2026, so a window that starts earlier mixes two home pages: start a `@v2` baseline on or after that day.

Measured on November 9, 2026, over October 12 to November 8, 2026 (28 days, 582 visits): `@v1` counts 118 answered visits (20.3%) and `@v2` 127 (21.8%). Nine visits fall out (three home chapters was their only signal, all before October 17) and 18 come in (a pace plan seen after choosing the planner).

**`@v3`** was proposed on December 25, 2026, in the pull request that added the events it reads, and takes effect when the owner merges that pull request. It answers issue #97. Every `@v3` name counts **reader visits** only (below), and three things are counted differently:
- a page, a picture or a link kept or passed on (`page_shared`) is an answer signal;
- an error that came as the page was being left is not counted, because nobody sees it (issue #106): one whose `phase` is `exit` or, among the errors from before that merge, which carry no `phase`, one within a second of its visit's `$pageleave`;
- the time on a page also comes from `page_read`, which a page sends as it leaves the screen. Before it, a phone visit that ended without opening another page often had no time at all.

From that merge, new ledger entries use the `@v3` name wherever one exists, with `answered_visit_rate@v3` as the north star. An entry registered on a `@v1` or `@v2` name is still judged with that version's queries.

**Comparing across that merge.** `page_shared` and `page_read` start with it, so a window from before it has no shares and fewer times. For a before-window that starts earlier:
- judge an answer-based metric (`answered_visit_rate@v3`, `one_page_no_action_rate@v3`, `home_continuation_rate@v3`) by running the scorecard for both windows without `'page_shared'` in `action_events`;
- do not use `quick_exit_rate@v3`: start its baseline after the merge;
- `error_visit_rate@v3` needs no such care, because both kinds of error are judged by the same second.

Three things that start with the same merge leave the names as they are. The home page and the lists now ask "Did you find what you came for?" (`page_feedback` with `question = 'found'`). A Yes to it is no `@v3` answer signal, so the north star cannot rise because the site asks in more places; `feedback_yes_share@v3` reports it. `part_used` (a chart moved, a table opened, a guess made) is no answer signal in any version: it says a reader looked, not that they got what they came for. The two pace charts now send `tool_used` when their columns are switched or the page is printed, which every version counts; 5 visits opened one of those pages in the 90 days before, so no series moves.

Measured on December 25, 2026, over November 26 to December 23, 2026 (28 days): `@v3` counts 171 answered visits of 399 (42.9%); `@v2` counts 177 of 1,462 (12.1%), because 1,063 of those visits look automated.

Data source: PostHog project 614669. Analytics fires only on `splithappens.run` and `www.splithappens.run` (and `htw-live-study.vercel.app`, which redirects). Run every query through `mcp__PostHog__exec` → `call execute-sql {"query": "..."}`. Replace `{start}` and `{end}` with UTC timestamps such as `'2026-10-01 00:00:00'`, end exclusive.

**Units.**
- A **visit** is one `$session_id` with at least one `$pageview`. The site uses per-tab anonymous IDs, so never count "people" or "users".
- A **reader visit** (`@v3`) is a visit that does not look automated. One looks automated when PostHog marks its first page view as a bot's (`$virt_is_bot`), or when that page view reports one of these:
  - no screen size, or a screen of 800 by 600;
  - a computer (`$device_type = 'Desktop'`) whose screen is almost square: its width is 0.82 to 1.22 times its height;
  - a window exactly the size of the screen, except in Chrome on an iPhone and inside the Instagram and Facebook apps, which always report it so;
  - Linux with a window as wide as the screen, within 1 pixel.

  These are marks, not proof, and a real reader can show one. From October 21 to December 24, 2026 they left out 1,303 of 2,059 visits: 8 of those had an answer signal, against 274 of the 756 kept. The PostHog project's test-account filter holds the same rule (set December 25, 2026), and so does `is_reader` in `models.site_visits`, the view the project's dashboards read.
- Treat each share as an observed share of visits.
- Report n every time.

**Windows.**
- Use whole UTC days.
- The standard windows are the last 7 days, the last 28 days and the 28 days before that.
- Ledger entries use the windows written into the entry.

## 1. Definitions

| Metric | Definition | Direction |
|---|---|---|
| `answered_visit_rate@v1` (**north star**) | Share of visits with at least one answer signal (listed below this table). | Higher is better. |
| `answered_visit_rate@v2` (**north star** since November 9, 2026) | Share of visits with at least one `@v2` answer signal (listed below this table). | Higher is better. |
| `answered_visit_rate@v3` (**north star** once `@v3` is merged) | Share of reader visits with at least one `@v3` answer signal (listed below this table). | Higher is better. |
| `one_page_no_action_rate@v1` (guardrail) | Share of visits with exactly 1 `$pageview` and no answer signal. | Lower is better. Must not rise by more than 5 points with P(worse) ≥ 0.9. |
| `one_page_no_action_rate@v2` (guardrail) | Share of visits with exactly 1 `$pageview` and no `@v2` answer signal. | Lower is better. Must not rise by more than 5 points with P(worse) ≥ 0.9. |
| `one_page_no_action_rate@v3` (guardrail) | Share of reader visits with exactly 1 `$pageview` and no `@v3` answer signal. | Lower is better. Must not rise by more than 5 points with P(worse) ≥ 0.9. |
| `quick_exit_rate@v1` (guardrail) | Of visits that recorded a page duration: share with 1 page view, no answer signal, and the longest recorded `$prev_pageview_duration` under 10 s. | Lower is better. |
| `quick_exit_rate@v2` (guardrail) | Of visits that recorded a page duration: share with 1 page view, no `@v2` answer signal, and the longest recorded `$prev_pageview_duration` under 10 s. | Lower is better. |
| `quick_exit_rate@v3` (guardrail) | Of reader visits that recorded a time on a page: share with 1 page view, no `@v3` answer signal, and the longest recorded time (`$prev_pageview_duration`, or `seconds` of `page_read`) under 10 s. | Lower is better. |
| `error_visit_rate@v1` (guardrail) | Share of visits with at least one `site_error`. | Must stay ≤ 1%, and must not double. |
| `error_visit_rate@v3` (guardrail) | Share of reader visits with at least one `site_error` a reader could meet: its `phase` is not `exit` or, for an error without a `phase`, no `$pageleave` of the visit came within a second of it. | Must stay ≤ 1%, and must not double. |
| `web_vitals_p75@v1` (guardrail) | p75 of `$web_vitals_LCP_value` (ms), `$web_vitals_INP_value` (ms) and `$web_vitals_CLS_value` on phones (`$device_type = 'Mobile'`), across all page views in the window. | LCP ≤ 2500, INP ≤ 200, CLS ≤ 0.1. Must not get worse by more than 10%. |
| `web_vitals_p75@v3` (guardrail) | `web_vitals_p75@v1` over reader visits. | LCP ≤ 2500, INP ≤ 200, CLS ≤ 0.1. Must not get worse by more than 10%. |
| `no_match_search_rate@v1` (guardrail) | `runner_search_completed` with `outcome = 'no_matches'` ÷ all `runner_search_completed`. | Lower is better. |
| `no_match_search_rate@v3` (guardrail) | `no_match_search_rate@v1` over reader visits. | Lower is better. |
| `home_continuation_rate@v1` | Of visits that land on `/`: share with at least 2 page views, or at least 1 answer signal. | Higher is better. |
| `home_continuation_rate@v2` | Of visits that land on `/`: share with at least 2 page views, or at least 1 `@v2` answer signal. | Higher is better. |
| `home_continuation_rate@v3` | Of reader visits that land on `/`: share with at least 2 page views, or at least 1 `@v3` answer signal. | Higher is better. |
| `home_depth@v1` | Of visits that land on `/`: the distribution of how many distinct `chapter-*` sections they saw (`section_viewed`). | Higher is better. |
| `home_depth@v2` | Of visits that land on `/`: the distribution of how many of the three home sections `stakes`, `guide` and `cta` they saw (`section_viewed`), 0 to 3. | Higher is better. |
| `home_depth@v3` | `home_depth@v2` over reader visits. | Higher is better. |
| `story_completion_rate@v1` | Of story page views (`$prev_pageview_pathname` starting `/stories/` on a `$pageleave` or the next `$pageview`): share with `$prev_pageview_max_scroll_percentage` ≥ 0.9. | Higher is better. |
| `story_completion_rate@v3` | `story_completion_rate@v1` over reader visits. | Higher is better. |
| `tool_engagement_rate@v1` | Of visits that view any `/tools/<tool>` page: share with at least one `tool_used`. | Higher is better. |
| `tool_engagement_rate@v3` | `tool_engagement_rate@v1` over reader visits. | Higher is better. |
| `feedback_yes_share@v1` | `page_feedback` with `answer = 'yes'` ÷ all `page_feedback`, by `$pathname`. | Higher is better. Only report it at n ≥ 20. |
| `feedback_yes_share@v3` | `feedback_yes_share@v1` over reader visits, by `$pathname` and `question`: the home page and the lists ask "Did you find what you came for?" (`found`), every other page "Was this useful?" (`useful`). On `/runners`, after a search that found nobody, it waits until that search's own question is answered. | Higher is better. Only report it at n ≥ 20. |
| `kept_visit_rate@v1` | Share of reader visits that kept or passed something on: `page_shared`, `report_exported`, or `tool_used` with `action` print or copy_link. Going to the open data (`data_download_clicked`) is not one. | Higher is better. |

**Answer signals** (`@v1`): a visit has one if any of these happened:
- `analysis_filters_applied`;
- `runner_profile_opened`;
- `race_comparison_opened`;
- `data_download_clicked`;
- `tool_used` (any action);
- `page_feedback` with `answer = 'yes'`;
- a story read to the end: `$prev_pageview_pathname` starting with `/stories/` and `$prev_pageview_max_scroll_percentage` ≥ 0.9;
- at least 3 distinct home chapters seen: `section_viewed` on `$pathname = '/'` with `section` starting `chapter-`.

**Answer signals** (`@v2`): a visit has one if any of these happened:
- any `@v1` signal except the home chapters: `analysis_filters_applied`, `runner_profile_opened`, `race_comparison_opened`, `data_download_clicked`, `tool_used` (any action), `page_feedback` with `answer = 'yes'`, or a story read to the end;
- `report_exported`;
- a runner's race report seen: `section_viewed` with `section = 'report'` on `$pathname = '/runners'`;
- a pace plan seen after choosing the planner: `section_viewed` with `section = 'result'` on `$pathname = '/tools/plan'`, in a visit that did not land on `/tools/plan`. A landing there shows an example plan before the visitor has done anything, so in that visit only `tool_used` counts;
- a race report seen after making it: `section_viewed` with `section = 'report'` on `$pathname = '/report'`, in a visit that did not land on `/report`. A link to a report opens it at once, so a landing there does not count.

**Answer signals** (`@v3`): a reader visit has one if any of these happened:
- any `@v2` signal, with `page_feedback` counted only for "Was this useful?", not for "Did you find what you came for?" (`question = 'found'`);
- `page_shared`: a page, a picture or a link shared, copied or saved. A press the browser refused (`button_failed`) is not one.

## 2. Scorecard query (all visit-level metrics in one pass)

**`@v3`** (every run reads this one, once it is merged):

```sql
WITH v AS (
  SELECT
    `$session_id` AS sid,
    countIf(event = '$pageview') AS pageviews,
    argMinIf(toString(properties.$pathname), timestamp, event = '$pageview') AS landing,
    argMinIf(toString(properties.$device_type), timestamp, event = '$pageview') AS device,
    argMinIf(if(
      properties.$virt_is_bot
      OR ifNull(toFloat(properties.$screen_width), 0) <= 0
      OR (toFloat(properties.$screen_width) = 800 AND toFloat(properties.$screen_height) = 600)
      OR (properties.$device_type = 'Desktop' AND ifNull(toFloat(properties.$screen_width) / nullIf(toFloat(properties.$screen_height), 0), 0) BETWEEN 0.82 AND 1.22)
      OR (toFloat(properties.$screen_width) = toFloat(properties.$viewport_width) AND toFloat(properties.$screen_height) = toFloat(properties.$viewport_height)
          AND NOT match(properties.$raw_user_agent, 'CriOS|Instagram|FBAN|FBAV'))
      OR (properties.$raw_user_agent LIKE '%X11; Linux%' AND abs(toFloat(properties.$screen_width) - toFloat(properties.$viewport_width)) <= 1),
      1, 0), timestamp, event = '$pageview') AS automated,
    countIf(event IN ('analysis_filters_applied', 'runner_profile_opened', 'race_comparison_opened', 'data_download_clicked', 'tool_used', 'report_exported', 'page_shared')
      OR (event = 'page_feedback' AND properties.answer = 'yes' AND ifNull(toString(properties.question), '') != 'found')
      OR (event = 'section_viewed' AND properties.$pathname = '/runners' AND properties.section = 'report')
      OR (event IN ('$pageview', '$pageleave')
          AND startsWith(toString(properties.$prev_pageview_pathname), '/stories/')
          AND toFloat(properties.$prev_pageview_max_scroll_percentage) >= 0.9)) AS action_events,
    countIf(event = 'section_viewed' AND properties.$pathname = '/tools/plan' AND properties.section = 'result') AS plan_results,
    countIf(event = 'section_viewed' AND properties.$pathname = '/report' AND properties.section = 'report') AS report_results,
    uniqIf(toString(properties.section), event = 'section_viewed' AND properties.$pathname = '/' AND properties.section IN ('stakes', 'guide', 'cta')) AS home_sections,
    maxIf(if(event = 'page_read', toFloat(properties.seconds), toFloat(properties.$prev_pageview_duration)), event IN ('$pageview', '$pageleave', 'page_read')) AS max_duration,
    countIf((event IN ('$pageview', '$pageleave') AND properties.$prev_pageview_duration IS NOT NULL) OR event = 'page_read') AS duration_events,
    countIf(event = 'site_error' AND ifNull(toString(properties.phase), '') NOT IN ('', 'exit')) AS errors,
    groupArrayIf(timestamp, event = 'site_error' AND ifNull(toString(properties.phase), '') = '') AS older_errors,
    groupArrayIf(timestamp, event = '$pageleave') AS leaves,
    countIf(event IN ('page_shared', 'report_exported') OR (event = 'tool_used' AND properties.action IN ('print', 'copy_link'))) AS kept
  FROM events
  WHERE timestamp >= toDateTime({start}) AND timestamp < toDateTime({end})
    AND notEmpty(toString(`$session_id`))
  GROUP BY sid
  HAVING pageviews > 0 AND automated = 0
)
SELECT
  device,
  count() AS visits,
  countIf(action_events > 0 OR (plan_results > 0 AND landing != '/tools/plan') OR (report_results > 0 AND landing != '/report')) AS answered,
  round(answered / visits, 4) AS answered_visit_rate,
  countIf(pageviews = 1 AND action_events = 0) AS one_page_no_action,
  round(one_page_no_action / visits, 4) AS one_page_no_action_rate,
  countIf(duration_events > 0) AS visits_with_duration,
  countIf(duration_events > 0 AND pageviews = 1 AND action_events = 0 AND max_duration < 10) AS quick_exits,
  round(quick_exits / nullIf(visits_with_duration, 0), 4) AS quick_exit_rate,
  countIf(errors > 0 OR arrayExists(e -> NOT arrayExists(l -> abs(dateDiff('millisecond', e, l)) <= 1000, leaves), older_errors)) AS error_visits,
  round(error_visits / visits, 4) AS error_visit_rate,
  countIf(kept > 0) AS kept_visits,
  round(kept_visits / visits, 4) AS kept_visit_rate,
  countIf(landing = '/') AS home_landings,
  countIf(landing = '/' AND (pageviews >= 2 OR action_events > 0)) AS home_continued,
  round(home_continued / nullIf(home_landings, 0), 4) AS home_continuation_rate,
  countIf(landing = '/' AND home_sections = 0) AS home_depth_0,
  countIf(landing = '/' AND home_sections = 1) AS home_depth_1,
  countIf(landing = '/' AND home_sections = 2) AS home_depth_2,
  countIf(landing = '/' AND home_sections = 3) AS home_depth_3
FROM v
GROUP BY ROLLUP(device)
ORDER BY device
```

The visit is judged by its first page view. `kept_visit_rate` is `kept_visit_rate@v1`; `home_depth_0` to `home_depth_3` are `home_depth@v3`.

**The other `@v3` metrics** come from the queries after the scorecards (web vitals, errors, searches and feedback, story completion, tool engagement, landing pages), read over readers: add `AND {filters}` to the `WHERE`, and pass the project's filter beside the query, as in `call execute-sql {"query": "SELECT count() FROM events WHERE event = 'runner_search_completed' AND {filters} LIMIT 1", "filters": {"filterTestAccounts": true}}`.

**What readers kept, could not do, missed and said** (events since `@v3`):
```sql
SELECT event, toString(properties.$pathname) AS page,
       arrayStringConcat(arrayFilter(x -> notEmpty(x), [ifNull(toString(properties.item), ''), ifNull(toString(properties.method), ''), ifNull(toString(properties.action), ''),
         ifNull(toString(properties.looking_for), ''), ifNull(toString(properties.question), ''), ifNull(toString(properties.answer), ''), ifNull(toString(properties.reason), ''),
         ifNull(toString(properties.category), ''), ifNull(toString(properties.phase), ''), ifNull(toString(properties.source), '')]), ', ') AS what,
       uniq(`$session_id`) AS visits, count() AS n
FROM events
WHERE event IN ('page_shared', 'button_failed', 'runner_search_missed', 'page_feedback', 'page_feedback_reason', 'site_error')
  AND timestamp >= toDateTime({start}) AND timestamp < toDateTime({end}) AND {filters}
GROUP BY event, page, what ORDER BY event, visits DESC LIMIT 100
```

**The links readers followed** (`link_followed`, since `@v3`): from which page and which part of it, to where.
```sql
SELECT toString(properties.$pathname) AS page, toString(properties.link_from) AS link_from, toString(properties.link_to) AS link_to,
       uniq(`$session_id`) AS visits
FROM events
WHERE event = 'link_followed' AND timestamp >= toDateTime({start}) AND timestamp < toDateTime({end}) AND {filters}
GROUP BY page, link_from, link_to ORDER BY visits DESC LIMIT 60
```

**`@v2`** (kept for entries registered on `@v2` names; until `@v3` is merged, every run reads this one):

```sql
WITH v AS (
  SELECT
    `$session_id` AS sid,
    countIf(event = '$pageview') AS pageviews,
    argMinIf(toString(properties.$pathname), timestamp, event = '$pageview') AS landing,
    argMinIf(toString(properties.$device_type), timestamp, event = '$pageview') AS device,
    countIf(event IN ('analysis_filters_applied', 'runner_profile_opened', 'race_comparison_opened', 'data_download_clicked', 'tool_used', 'report_exported')
      OR (event = 'page_feedback' AND properties.answer = 'yes')
      OR (event = 'section_viewed' AND properties.$pathname = '/runners' AND properties.section = 'report')
      OR (event IN ('$pageview', '$pageleave')
          AND startsWith(toString(properties.$prev_pageview_pathname), '/stories/')
          AND toFloat(properties.$prev_pageview_max_scroll_percentage) >= 0.9)) AS action_events,
    countIf(event = 'section_viewed' AND properties.$pathname = '/tools/plan' AND properties.section = 'result') AS plan_results,
    countIf(event = 'section_viewed' AND properties.$pathname = '/report' AND properties.section = 'report') AS report_results,
    uniqIf(toString(properties.section), event = 'section_viewed' AND properties.$pathname = '/' AND properties.section IN ('stakes', 'guide', 'cta')) AS home_sections,
    maxIf(toFloat(properties.$prev_pageview_duration), event IN ('$pageview', '$pageleave')) AS max_duration,
    countIf(event IN ('$pageview', '$pageleave') AND properties.$prev_pageview_duration IS NOT NULL) AS duration_events,
    countIf(event = 'site_error') AS errors
  FROM events
  WHERE timestamp >= toDateTime({start}) AND timestamp < toDateTime({end})
    AND notEmpty(toString(`$session_id`))
  GROUP BY sid
  HAVING pageviews > 0
)
SELECT
  device,
  count() AS visits,
  countIf(action_events > 0 OR (plan_results > 0 AND landing != '/tools/plan') OR (report_results > 0 AND landing != '/report')) AS answered,
  round(answered / visits, 4) AS answered_visit_rate,
  countIf(pageviews = 1 AND action_events = 0) AS one_page_no_action,
  round(one_page_no_action / visits, 4) AS one_page_no_action_rate,
  countIf(duration_events > 0) AS visits_with_duration,
  countIf(duration_events > 0 AND pageviews = 1 AND action_events = 0 AND max_duration < 10) AS quick_exits,
  round(quick_exits / nullIf(visits_with_duration, 0), 4) AS quick_exit_rate,
  countIf(errors > 0) AS error_visits,
  round(error_visits / visits, 4) AS error_visit_rate,
  countIf(landing = '/') AS home_landings,
  countIf(landing = '/' AND (pageviews >= 2 OR action_events > 0)) AS home_continued,
  round(home_continued / nullIf(home_landings, 0), 4) AS home_continuation_rate,
  countIf(landing = '/' AND home_sections = 0) AS home_depth_0,
  countIf(landing = '/' AND home_sections = 1) AS home_depth_1,
  countIf(landing = '/' AND home_sections = 2) AS home_depth_2,
  countIf(landing = '/' AND home_sections = 3) AS home_depth_3
FROM v
GROUP BY ROLLUP(device)
ORDER BY device
```

A visit with one page view landed on its only page, so neither landing-dependent signal can apply to it: `pageviews = 1 AND action_events = 0` is the whole one-page-no-action test. `home_depth_0` to `home_depth_3` are `home_depth@v2`: the visits that landed on `/` and saw none, one, two or all three of `stakes`, `guide` and `cta`.

**`@v1`** (kept for entries registered on `@v1` names; its home-chapter terms have read zero since October 17, 2026):

```sql
WITH v AS (
  SELECT
    `$session_id` AS sid,
    countIf(event = '$pageview') AS pageviews,
    argMinIf(properties.$pathname, timestamp, event = '$pageview') AS landing,
    argMinIf(properties.$device_type, timestamp, event = '$pageview') AS device,
    countIf(event IN ('analysis_filters_applied', 'runner_profile_opened', 'race_comparison_opened', 'data_download_clicked', 'tool_used')
      OR (event = 'page_feedback' AND properties.answer = 'yes')
      OR (event IN ('$pageview', '$pageleave')
          AND startsWith(toString(properties.$prev_pageview_pathname), '/stories/')
          AND toFloat(properties.$prev_pageview_max_scroll_percentage) >= 0.9)) AS action_events,
    uniqIf(toString(properties.section), event = 'section_viewed' AND properties.$pathname = '/' AND startsWith(toString(properties.section), 'chapter-')) AS home_chapters,
    maxIf(toFloat(properties.$prev_pageview_duration), event IN ('$pageview', '$pageleave')) AS max_duration,
    countIf(event IN ('$pageview', '$pageleave') AND properties.$prev_pageview_duration IS NOT NULL) AS duration_events,
    countIf(event = 'site_error') AS errors
  FROM events
  WHERE timestamp >= toDateTime({start}) AND timestamp < toDateTime({end})
    AND notEmpty(toString(`$session_id`))
  GROUP BY sid
  HAVING pageviews > 0
)
SELECT
  device,
  count() AS visits,
  countIf(action_events > 0 OR home_chapters >= 3) AS answered,
  round(answered / visits, 4) AS answered_visit_rate,
  countIf(pageviews = 1 AND action_events = 0 AND home_chapters < 3) AS one_page_no_action,
  round(one_page_no_action / visits, 4) AS one_page_no_action_rate,
  countIf(duration_events > 0) AS visits_with_duration,
  countIf(duration_events > 0 AND pageviews = 1 AND action_events = 0 AND home_chapters < 3 AND max_duration < 10) AS quick_exits,
  round(quick_exits / nullIf(visits_with_duration, 0), 4) AS quick_exit_rate,
  countIf(errors > 0) AS error_visits,
  round(error_visits / visits, 4) AS error_visit_rate,
  countIf(landing = '/') AS home_landings,
  countIf(landing = '/' AND (pageviews >= 2 OR action_events > 0 OR home_chapters >= 3)) AS home_continued,
  round(home_continued / nullIf(home_landings, 0), 4) AS home_continuation_rate
FROM v
GROUP BY ROLLUP(device)
ORDER BY device
```

In all three scorecards the `ROLLUP` row whose `device` is null is the all-device total.

**Web vitals p75** (phones):
```sql
SELECT
  count() AS samples,
  quantileIf(0.75)(toFloat(properties.$web_vitals_LCP_value), properties.$web_vitals_LCP_value IS NOT NULL) AS lcp_p75_ms,
  quantileIf(0.75)(toFloat(properties.$web_vitals_INP_value), properties.$web_vitals_INP_value IS NOT NULL) AS inp_p75_ms,
  quantileIf(0.75)(toFloat(properties.$web_vitals_CLS_value), properties.$web_vitals_CLS_value IS NOT NULL) AS cls_p75
FROM events
WHERE event = '$web_vitals' AND properties.$device_type = 'Mobile'
  AND timestamp >= toDateTime({start}) AND timestamp < toDateTime({end})
```

**Errors by category, searches, feedback:**
```sql
SELECT event, toString(properties.category) AS category, toString(properties.outcome) AS outcome,
       toString(properties.results) AS results, toString(properties.answer) AS answer,
       toString(properties.reason) AS reason, count() AS n
FROM events
WHERE event IN ('site_error', 'runner_search_completed', 'page_feedback', 'page_feedback_reason')
  AND timestamp >= toDateTime({start}) AND timestamp < toDateTime({end})
GROUP BY event, category, outcome, results, answer, reason
ORDER BY event, n DESC
```

**Home depth, `@v1`** (landings on `/`; `home_depth@v2` comes from the `@v2` scorecard above):
```sql
WITH v AS (
  SELECT `$session_id` AS sid,
    argMinIf(properties.$pathname, timestamp, event = '$pageview') AS landing,
    uniqIf(toString(properties.section), event = 'section_viewed' AND properties.$pathname = '/' AND startsWith(toString(properties.section), 'chapter-')) AS chapters
  FROM events
  WHERE timestamp >= toDateTime({start}) AND timestamp < toDateTime({end}) AND notEmpty(toString(`$session_id`))
  GROUP BY sid
)
SELECT chapters, count() AS visits FROM v WHERE landing = '/' GROUP BY chapters ORDER BY chapters
```

**Story completion and tool engagement:**
```sql
SELECT
  toString(properties.$prev_pageview_pathname) AS page,
  count() AS views_closed,
  countIf(toFloat(properties.$prev_pageview_max_scroll_percentage) >= 0.9) AS read_to_end,
  round(read_to_end / views_closed, 3) AS completion,
  quantile(0.5)(toFloat(properties.$prev_pageview_duration)) AS median_seconds
FROM events
WHERE event IN ('$pageview', '$pageleave') AND properties.$prev_pageview_pathname IS NOT NULL
  AND timestamp >= toDateTime({start}) AND timestamp < toDateTime({end})
GROUP BY page HAVING views_closed >= 10 ORDER BY views_closed DESC
```
```sql
WITH v AS (
  SELECT `$session_id` AS sid,
    countIf(event = '$pageview' AND startsWith(toString(properties.$pathname), '/tools/')) AS tool_views,
    countIf(event = 'tool_used') AS uses
  FROM events
  WHERE timestamp >= toDateTime({start}) AND timestamp < toDateTime({end}) AND notEmpty(toString(`$session_id`))
  GROUP BY sid
)
SELECT countIf(tool_views > 0) AS tool_visits, countIf(tool_views > 0 AND uses > 0) AS engaged,
       round(engaged / nullIf(tool_visits, 0), 4) AS tool_engagement_rate
FROM v
```

**Landing pages and sources** (context for choosing work):
```sql
WITH v AS (
  SELECT `$session_id` AS sid,
    argMinIf(properties.$pathname, timestamp, event = '$pageview') AS landing,
    argMinIf(properties.$referring_domain, timestamp, event = '$pageview') AS ref,
    argMinIf(toString(properties.utm_content), timestamp, event = '$pageview') AS utm_content
  FROM events
  WHERE event = '$pageview' AND timestamp >= toDateTime({start}) AND timestamp < toDateTime({end})
  GROUP BY sid
)
SELECT landing, ref, utm_content, count() AS visits FROM v GROUP BY landing, ref, utm_content ORDER BY visits DESC LIMIT 40
```

## 3. Experiment readout

For an experiment `<key>` whose `pages` are listed in `lib/experiments.ts`:
- Exposed visits are those with a `$pageview` on one of those pages that carries `$feature/<key>`.
- The primary metric is the answered-visit rate among exposed visits, by variant.
- The guardrails are the one-page-no-action rate and the error-visit rate, by variant.

Count from the experiment's start, its `started` date or its ledger entry's `shipped_on` if that is later, for at most `max_days` days: `{end}` is the start + `max_days`, however late it is judged. The pull request that registers the experiment sets its `started`, `variants` and `weights`, and they never change while it runs (§4).

**`@v3`** (an experiment registered on `@v3` names):

```sql
WITH v AS (
  SELECT `$session_id` AS sid,
    argMinIf(toString(properties['$feature/<key>']), timestamp, event = '$pageview' AND properties.$pathname IN (<pages>) AND properties['$feature/<key>'] IS NOT NULL) AS variant,
    argMinIf(toString(properties.$pathname), timestamp, event = '$pageview') AS landing,
    countIf(event = '$pageview') AS pageviews,
    argMinIf(if(
      properties.$virt_is_bot
      OR ifNull(toFloat(properties.$screen_width), 0) <= 0
      OR (toFloat(properties.$screen_width) = 800 AND toFloat(properties.$screen_height) = 600)
      OR (properties.$device_type = 'Desktop' AND ifNull(toFloat(properties.$screen_width) / nullIf(toFloat(properties.$screen_height), 0), 0) BETWEEN 0.82 AND 1.22)
      OR (toFloat(properties.$screen_width) = toFloat(properties.$viewport_width) AND toFloat(properties.$screen_height) = toFloat(properties.$viewport_height)
          AND NOT match(properties.$raw_user_agent, 'CriOS|Instagram|FBAN|FBAV'))
      OR (properties.$raw_user_agent LIKE '%X11; Linux%' AND abs(toFloat(properties.$screen_width) - toFloat(properties.$viewport_width)) <= 1),
      1, 0), timestamp, event = '$pageview') AS automated,
    countIf(event IN ('analysis_filters_applied', 'runner_profile_opened', 'race_comparison_opened', 'data_download_clicked', 'tool_used', 'report_exported', 'page_shared')
      OR (event = 'page_feedback' AND properties.answer = 'yes' AND ifNull(toString(properties.question), '') != 'found')
      OR (event = 'section_viewed' AND properties.$pathname = '/runners' AND properties.section = 'report')
      OR (event IN ('$pageview', '$pageleave')
          AND startsWith(toString(properties.$prev_pageview_pathname), '/stories/')
          AND toFloat(properties.$prev_pageview_max_scroll_percentage) >= 0.9)) AS action_events,
    countIf(event = 'section_viewed' AND properties.$pathname = '/tools/plan' AND properties.section = 'result') AS plan_results,
    countIf(event = 'section_viewed' AND properties.$pathname = '/report' AND properties.section = 'report') AS report_results,
    countIf(event = 'site_error' AND ifNull(toString(properties.phase), '') != 'exit') AS errors
  FROM events
  WHERE timestamp >= toDateTime({start}) AND timestamp < toDateTime({end}) AND notEmpty(toString(`$session_id`))
  GROUP BY sid
  HAVING automated = 0
)
SELECT variant, count() AS visits,
  countIf(action_events > 0 OR (plan_results > 0 AND landing != '/tools/plan') OR (report_results > 0 AND landing != '/report')) AS answered,
  countIf(pageviews = 1 AND action_events = 0) AS one_page_no_action,
  countIf(errors > 0) AS error_visits
FROM v WHERE notEmpty(variant) GROUP BY variant ORDER BY variant
```

**`@v2`** (an experiment registered on `@v2` names):

```sql
WITH v AS (
  SELECT `$session_id` AS sid,
    argMinIf(toString(properties['$feature/<key>']), timestamp, event = '$pageview' AND properties.$pathname IN (<pages>) AND properties['$feature/<key>'] IS NOT NULL) AS variant,
    argMinIf(toString(properties.$pathname), timestamp, event = '$pageview') AS landing,
    countIf(event = '$pageview') AS pageviews,
    countIf(event IN ('analysis_filters_applied', 'runner_profile_opened', 'race_comparison_opened', 'data_download_clicked', 'tool_used', 'report_exported')
      OR (event = 'page_feedback' AND properties.answer = 'yes')
      OR (event = 'section_viewed' AND properties.$pathname = '/runners' AND properties.section = 'report')
      OR (event IN ('$pageview', '$pageleave') AND startsWith(toString(properties.$prev_pageview_pathname), '/stories/') AND toFloat(properties.$prev_pageview_max_scroll_percentage) >= 0.9)) AS action_events,
    countIf(event = 'section_viewed' AND properties.$pathname = '/tools/plan' AND properties.section = 'result') AS plan_results,
    countIf(event = 'section_viewed' AND properties.$pathname = '/report' AND properties.section = 'report') AS report_results,
    countIf(event = 'site_error') AS errors
  FROM events
  WHERE timestamp >= toDateTime({start}) AND timestamp < toDateTime({end}) AND notEmpty(toString(`$session_id`))
  GROUP BY sid
)
SELECT variant, count() AS visits,
  countIf(action_events > 0 OR (plan_results > 0 AND landing != '/tools/plan') OR (report_results > 0 AND landing != '/report')) AS answered,
  countIf(pageviews = 1 AND action_events = 0) AS one_page_no_action,
  countIf(errors > 0) AS error_visits
FROM v WHERE notEmpty(variant) GROUP BY variant ORDER BY variant
```

**`@v1`** (an experiment registered on `@v1` names):

```sql
WITH v AS (
  SELECT `$session_id` AS sid,
    argMinIf(toString(properties['$feature/<key>']), timestamp, event = '$pageview' AND properties.$pathname IN (<pages>) AND properties['$feature/<key>'] IS NOT NULL) AS variant,
    countIf(event = '$pageview') AS pageviews,
    countIf(event IN ('analysis_filters_applied', 'runner_profile_opened', 'race_comparison_opened', 'data_download_clicked', 'tool_used')
      OR (event = 'page_feedback' AND properties.answer = 'yes')
      OR (event IN ('$pageview', '$pageleave') AND startsWith(toString(properties.$prev_pageview_pathname), '/stories/') AND toFloat(properties.$prev_pageview_max_scroll_percentage) >= 0.9)) AS action_events,
    uniqIf(toString(properties.section), event = 'section_viewed' AND properties.$pathname = '/' AND startsWith(toString(properties.section), 'chapter-')) AS home_chapters,
    countIf(event = 'site_error') AS errors
  FROM events
  WHERE timestamp >= toDateTime({start}) AND timestamp < toDateTime({end}) AND notEmpty(toString(`$session_id`))
  GROUP BY sid
)
SELECT variant, count() AS visits,
  countIf(action_events > 0 OR home_chapters >= 3) AS answered,
  countIf(pageviews = 1 AND action_events = 0 AND home_chapters < 3) AS one_page_no_action,
  countIf(errors > 0) AS error_visits
FROM v WHERE notEmpty(variant) GROUP BY variant ORDER BY variant
```

Then run `npm run autopilot:stats -- ab --a <answered>/<visits of control> --b <answered>/<visits of variant>`.

**Defaults** for a new experiment unless its ledger entry says otherwise:
- minimum 150 exposed visits per arm;
- maximum 42 days;
- decision rule: ship the variant at P(variant better) ≥ 0.90 with guardrails intact, keep control at P ≤ 0.10, otherwise inconclusive at the maximum.

**Before/after changes:** compare the entry's `window_days` (14 or 28) full days before its `shipped_on` date with the same number of full days starting the day after it. Use `npm run autopilot:stats -- prepost`. Each window needs at least the entry's `min_sample` visits; with fewer, the verdict is `inconclusive`.

## 4. Ledger line schema (`autopilot/ledger.jsonl`, one JSON object per line)

Each entry is a single line. The line below is an example, not an entry in the ledger; it is one line too (scroll sideways):

```json
{"id":"2026-11-09-desktop-first-screen","date":"2026-11-09","kind":"change","title":"A personal path on the desktop first screen","pages":["/"],"hypothesis":"Desktop visitors who land on the home page find a personal path sooner when the first screen offers one.","primary_metric":"answered_visit_rate@v2","guardrails":["one_page_no_action_rate@v2","error_visit_rate@v1","web_vitals_p75@v1"],"baseline":{"window":"2026-10-21..2026-11-08","answered":85,"visits":411},"min_sample":150,"window_days":14,"max_days":null,"decision_rule":"Keep if not worse (P(worse) < 0.9) and guardrails hold; revert if P(worse) >= 0.9 or a guardrail breaks.","evaluate_after":"2026-11-24","status":"proposed","pr":null,"shipped_on":null,"verdict":null,"result":null}
```

**Fields, by kind.** Every field a later step reads is registered here, so none can be missing, blank, out of range or at odds with another field when the entry is written. The guard checks every new entry, every edited line and every repaired line against this table (`LEDGER_SCHEMA` in `scripts/autopilot-guard.cjs`, which has the same rules). "Date + N" means N days after the entry's `date`. "Today" is the UTC day of the check: the head commit's, or the clock's if that is earlier, since anyone can set a commit's date.

| Field | `change` | `experiment` | `fix`, `revert`, `conclude` |
|---|---|---|---|
| `id` | `YYYY-MM-DD-slug`, unique: a new or repaired line never takes an id another line uses. A new entry's is its branch name without `autopilot/`, so its pull request can be found later | same | same |
| `kind` | a before/after change, judged later | an A/B experiment, judged later | a fix, a revert, or the conclusion of an experiment: not judged later |
| `date` | the UTC day the entry is written (`date -u +%F`): within 2 days of the branch date, and not after today | same | same |
| `title`, `hypothesis`, `decision_rule` | text, never blank | same | same |
| `primary_metric` | one name from the §1 table, exactly, version included (`answered_visit_rate@v2`) | same | same |
| `guardrails` | a list of §1 names, at least one | at least one | may be empty |
| `baseline` | measured before the entry: `window`, `"YYYY-MM-DD..YYYY-MM-DD"`, 7 to 56 whole UTC days counting both ends, ending on or before `date`; `visits` (or `n`; if both, the same), the visits in that window, a positive whole number; any other numbers non-negative and finite. Text, and lists and objects of numbers and text, are fine; leave out a number you do not have | measured, as for a change | any object, such as `{"note": "…"}` |
| `min_sample` | the fewest visits each before/after window needs, a positive whole number | the fewest exposed visits each arm needs, a positive whole number | null or left out (or a positive whole number) |
| `window_days` | `14` or `28`: the full days in each before/after window (§3) | null or left out | null or left out |
| `max_days` | null or left out | the maximum duration, a whole number from 1 to 42 | null or left out |
| `evaluate_after` | date + 14 to date + 90, and at least date + `window_days` | its planned end: date + 7 (or + `max_days`, if shorter) to date + `max_days` + 1 (a day to ship; a later ship moves the due date instead) | null: nothing registers windows or a sample to judge it on |
| `experiment` | optional: a registry key it names | its key in `lib/experiments.ts` (lower-case words joined by hyphens) | optional, as for a change |
| `pages`, `area` | optional, as for an experiment | `pages`: nonempty, unique canonical paths (`/`, `/tools`) or `"*"` for all pages; `area`: optional, a lower-case hyphenated slug or `"*"`. An omitted area reserves the whole page | optional, as for an experiment |
| `status` | `proposed`, `shipped`, `reverted` or `concluded` (see below) | same | same |
| `pr` | null or the pull request's number | same | same |
| `shipped_on` | null, or the UTC day its pull request merged: on or after `date`, and not after today (a day of slack for clocks). Set on a line already on `main`, it is the UTC day of the commit that put the line there (its merge); on a repaired line, the same day if the line parsed on `main` before (a hand edit broke it later), else the day its broken text reached `main`. A `reverted` entry without it never shipped and never gains one | same | same |
| `verdict` | null, or `keep`, `revert`, `inconclusive` or `iterate` | null, or `ship-variant`, `keep-control`, `inconclusive` or `revert` | null, or `keep`, `revert` or `inconclusive` |
| `result` | null, or an object with the numbers and their n (never `{}`) | same | same |
| `evaluated_on` | null, or the day it was judged: on or after `date` and `shipped_on`, and not after today (a day of slack). Once concluded, on or after its due date (below), and so is today | null, or the day it was judged: on or after `date` and `shipped_on`, and not after today (a day of slack) | as for an experiment |
| `notes` | optional text | same | same |

**What each status needs**, so that no entry drops out of the evaluation:

| Status | Must be set | Must still be null |
|---|---|---|
| `proposed` | (nothing more) | `shipped_on`, `verdict`, `result`, `evaluated_on` |
| `shipped` | `pr`, `shipped_on` | `verdict`, `result`, `evaluated_on` (the evaluation picks shipped entries whose verdict is null) |
| `concluded` | `pr`, `shipped_on`, `verdict` (never `revert`), `result`, `evaluated_on` | (nothing) |
| `reverted` | when an entry moves there: verdict `revert` or `inconclusive`, `pr` and a new note; with verdict `revert`, also `shipped_on` and `evaluated_on`. A new closed-unmerged record: step 4 below | without `shipped_on` (it never shipped): `result` and `evaluated_on` |

**When an entry is due.** The evaluation waits for the data, whatever `evaluate_after` says: an entry is due on the later of `evaluate_after` and, for a `change`, `shipped_on` + `window_days` + 1 day (the first day after its after-window); for an `experiment`, its start (`shipped_on`, or the registry's `started` date if later) + `max_days`. `evaluate_after` never changes, so a change that ships late is judged later, never on shorter windows. The guard refuses a `change` concluded before its due date (its `evaluated_on`, and today, are on or after it), and one that shipped and is moved to `reverted` with verdict `inconclusive` before it. Before its due date, an experiment's stopping rule may still decide it (the skill's §3), and any entry may be rolled back sooner (status `reverted`, verdict `revert`).

- `primary_metric` and `guardrails` in a new entry must be names from the §1 table, written exactly as there. The guard refuses any other name, such as a name without its version or one that only appears outside the §1 table. To measure something new, the owner adds it to §1 first. An experiment's readout (§3) computes the answered-visit, one-page-no-action and error-visit rates by variant, so those are its natural primary metric and guardrails.
- A line already on `main` that breaks a rule about a field that is fixed once written (such as a missing `min_sample`, `window_days` or `max_days`, a blank hypothesis or decision rule, an unmeasured baseline, an `evaluate_after` that is missing or out of range, a `shipped_on` before its date, a verdict its kind cannot reach, or a conclusion before its due date), because the rule is newer than the line or the owner wrote it so, only gets a warning, also when it is shipped, concluded or reverted, because those fields can never be filled in or changed. Its other problems must be fixed when the line is edited. Two lines already sharing an id only warn too. A broken line that is repaired is held to the line as it last parsed on `main`, found by the id its broken text names (else the repaired line's), as an edited line is: only the fields above change, its status only moves forward, and a `shipped_on` it gains is the day of its merge (the commit that first put the line on `main`). A broken line that never parsed on `main` meets the whole schema when it is repaired, and a `shipped_on` it gains is the day its broken text reached `main`. Either way it keeps an id of its own, and an experiment entry repaired from it is on `main` already, so it registers no new run (below).

**Lifecycle.**
1. **Proposed:** the change's pull request appends the entry with `status: "proposed"` and `pr`, `shipped_on`, `verdict` and `result` null.
2. **Shipped:** once that pull request has merged, the next run sets `status: "shipped"`, `pr` and `shipped_on` (the merge's UTC day: the guard checks it against the commit that put the line on `main`).
3. **Concluded or reverted:** when judged (a change on or after its due date), the entry gets `verdict`, `result`, `evaluated_on` and `notes`, and `status: "concluded"`, or `"reverted"` for a `revert` verdict, in the pull request that reverts the change; until then it stays `shipped` with verdict null. An entry that moves to `reverted` needs verdict `revert` or `inconclusive`, its `pr` and a note saying why (added to any note it already had); with verdict `revert` (it shipped and was rolled back) it also needs `shipped_on` and `evaluated_on`. A `change` that shipped and is judged now takes `inconclusive` only on or after its due date (its `evaluated_on`, and today, are on or after it); before that it leaves the queue only as rolled back, verdict `revert`. So an entry judged anything else cannot be marked reverted; a later revert of it is recorded by its `revert` entry. An automatic revert by the merge workflow marks the entry `reverted` itself, with verdict `revert`, `pr`, `shipped_on`, `evaluated_on` (the day of the revert) and a dated note.
4. **Closed unmerged:** a pull request that closed without merging never put its line on `main`. It is recorded as a new line, in the run's pull request or a bookkeeping one: `status: "reverted"`, `verdict: "inconclusive"` (or null), `shipped_on`, `result` and `evaluated_on` null, its `pr` (the number of the pull request that closed) and `notes` saying why it closed; the guard refuses the line without either. Its date and id stay those of the original change. A line already on `main` whose pull request closed unmerged is marked the same way, with verdict `inconclusive`. Such a record never shipped, so it never gains a `shipped_on`, `result` or `evaluated_on` later; only its notes may grow.

Once a line is written, only `status`, `verdict`, `result`, `evaluated_on`, `pr`, `shipped_on` and `notes` may change. `verdict`, `result`, `evaluated_on`, `pr` and `shipped_on` change only once, from null. The status only moves forward. The guard enforces all of this on autopilot pull requests. Entries the owner adds in a pull request of their own follow the same schema; one that has already shipped carries its `pr` and `shipped_on`.


**Experiment registry and occupancy.** Before starting experiments, the measurement framework must provide `lib/experiments.ts`. It is a data-only file: one `export const EXPERIMENTS = [literal entries]`, optionally followed by `as const` and a semicolon. Comments, single/double quotes, nested literal data and trailing commas are supported; imports, type declarations, spreads, expressions and later mutations are not. Keep types and runtime helpers in the protected experiment framework. The privileged guard parses git objects without importing or executing this file. Alternate `lib/experiments.*` implementations and directory indexes are protected, and the registry file cannot be removed; pause or remove its entries instead.

Each registry entry has a unique `key` and `status` (`running` or `paused`). A running entry keeps the `pages` and optional `area` of its registration: the latest `experiment` entry in the ledger whose `experiment` is its key, whatever that entry's status. Entries of other kinds that name the key do not count, and neither does a closed-unmerged record (reverted, never shipped). A concluded or reverted entry still fixes the scope of a key that keeps running; to run on other pages or another area, pause or remove the key, then register a new experiment in a later pull request. The pull request that registers an experiment also sets its run: `started` (required, as the framework requires it of every entry: normally today, `date -u +%F`, on or after the registration's `date` and not after today, a day of slack aside), `variants` and `weights`. While that registration is the latest for the key, they never change, whether the key runs or is paused; the key may be removed, but not added again under it. An experiment entry repaired from a broken line already on `main` is on `main` too, so it keeps the run `main` has. To run it differently, register a new experiment. A concluded experiment never runs again: a revert of the pull request that paused or removed its key keeps `lib/experiments.ts` as `main` has it (the automatic revert does this itself when that merge started no key). So the guard refuses a pull request that stops a running key (pauses or removes it) and starts one (adds a running key or resumes a paused one), and giving a running key a new run (other `pages` or `area`, or another `started`, `variants` or `weights`) counts as both, even under a new registration that keeps the start and arms: conclude in one pull request and start the next experiment in another. The guard checks every running key whenever a pull request changes the registry or the ledger; a mismatch already on `main` is only a warning. For example:

```ts
export const EXPERIMENTS = [
  { key: 'home-hero', status: 'running', pages: ['/'], area: 'hero', started: '2026-10-19' },
] as const;
```

The union of proposed/shipped ledger experiments and running registry keys may contain at most two keys, with no overlap on the same page area. A matching ledger/registry key counts once; a concluded or reverted ledger record still occupies a slot if its registry entry runs. Pausing the registry alone does not release a proposed/shipped reservation. A newly running or resumed key requires active pre-registration. Missing or ambiguous occupancy blocks a new experiment until repaired; the guard does not guess from incomplete history. Ordinary changes and bookkeeping do not require a registry when it is unchanged.
