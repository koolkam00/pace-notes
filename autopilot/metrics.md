# Pace Notes autopilot: what the numbers mean

The words the autopilot uses for its numbers, and where they come from. Only the owner edits this file. The definitions it replaced (`@v1` to `@v3`, December 2026 and before) are in [docs/history](../docs/history/autopilot-metrics-2026-12-26.md).

**Where the numbers come from.** PostHog project 614669, through the PostHog tool: `call execute-sql {"query": "…"}`. The queries of a run are files in [`queries/`](queries/): leave out the lines that start with `--` and send the rest as one line.

| Query | What it answers |
| --- | --- |
| [`scorecard.sql`](queries/scorecard.sql) | How the site does for its readers: 28 days against the 28 before |
| [`landings.sql`](queries/landings.sql) | Where readers arrive, and what they get there |
| [`errors.sql`](queries/errors.sql) | Errors readers could meet: day, page, kind, browser |
| [`searches.sql`](queries/searches.sql) | How runner searches end, and what those who found nobody looked for |
| [`pressed.sql`](queries/pressed.sql) | Links followed, parts of a page used, buttons that did nothing |
| [`change.sql`](queries/change.sql) | One page, 28 days before and after a change |
| [`pages.sql`](queries/pages.sql) | Reader visits to every page: the weights in `pages.json`, measured again once a month |

They read `models.site_visits`, a view in PostHog with one row for each visit ([its query](../docs/evidence/2026-12-25/posthog/site_visits.sql) names every column and holds the rules below).

**Do they still count the same way?** The scorecard's row `known` is a window that is over, November 28 to December 25, 2026: 410 reader visits, 175 got something, 189 left with nothing. A few visits off is PostHog's own list of robots, which it keeps up to date. Further off, someone changed the view or what the site sends: say so in the log, and believe no comparison across that day.

## Words

- **Visit:** one browser tab's page views. The anonymous ID lives in the tab, so nobody is counted twice or followed; never write "people" or "users".
- **Reader visit** (`is_reader`): a visit that does not look automated. About seven in ten visits do: no screen size, a screen of 800 by 600, an almost square computer screen, a window that fills the whole screen, or a page view PostHog marks as a bot's. Every number here is about reader visits.
- **Got something** (`answered`, the number that matters most): the reader opened a runner, used a tool, saw a race plan after choosing the planner, filtered an analysis, read a story to the end (90% of its length), kept or shared something, went to the open data, or said a page was useful. An example plan or report shown on arrival does not count.
- **Left with nothing** (`one_page_no_action`): one page, and none of the above.
- **Quick exit** (`quick_exit`): left with nothing in under ten seconds. Known only for visits whose time was measured (`time_known`), so give it as a share of those.
- **Kept something** (`kept_something`): shared, saved, copied or printed.
- **Met an error** (`errors`): something failed while the page was in use. An error that came as the page was being left is not counted, because nobody sees it.

## How to read them

1. **Give n with every share**, and call it a share of reader visits. Whole UTC days only.
2. **The site is small:** 410 reader visits in the four weeks to December 25, 2026, 87% of them on phones, 47% from Instagram and 63% arriving on the home page. Under about 100 visits a share moves by ten points on its own. `npm run autopilot:stats -- prepost --before 64/253 --after 40/240` says whether a difference is more than chance.
3. **Instagram moves everything.** One post can double a week, so compare weeks of the same source before believing a change.
4. **What started when.** The present design went live on December 24, 2026 at 20:37 UTC, and the December 23 results on December 25 at 22:54 UTC. Links followed, parts used, buttons that did nothing, shares and reading time (`link_followed`, `part_used`, `button_failed`, `page_shared`, `page_read`) are counted since December 25 at 10:51 UTC. No comparison may start before the thing it compares.
5. **A look at one change** (constitution §4.2) uses `change.sql`: the 28 days before its day against the 28 from it on, for readers from Instagram and for all others apart, with `prepost` for each. The verdict is `keep` or `undo` only when one of the two has 100 visits on both sides, its difference is more than chance, and the other does not point the other way. Else it is `unclear`, as for every change before January 22, 2027, whose 28 days before still hold the old design. What is plainly broken needs no verdict: repair it.
6. **A speed or layout figure** comes from the page test (LCP under 2.5 s, layout shift under 0.1, on a slow phone), not from these visits.
