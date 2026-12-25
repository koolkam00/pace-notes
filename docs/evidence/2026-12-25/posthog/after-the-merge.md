# PostHog, December 25, 2026: what changed after #111 merged

The site's side of the new analytics went live with [#111](../../../PROJECT_HANDOFF.md#recent-changes) at 10:51 UTC. The project was then brought into line with it, 10:54 to 11:01 UTC. This continues [the record of that night](README.md), whose own text is not edited. Everything named here was created that night, so nothing older changed, nothing was deleted and nothing paid was turned on.

**Added.** Annotation 721618 at 10:51 UTC: "Site update live (#111): links followed, reading time, shares, unanswered searches and parts used are counted from here on. Readers outside the US and UK start in kilometers."

**Descriptions.** Those that said "once the pull request is live" now give the date from which a number counts, December 25, 2026:

- Charts 15958841 (answers, page by page), 15958908 (units switched), 15960673 (what people could not find), 15960675 and 15960676 (links followed), 15960677 (what readers keep), 15960678 (buttons that did nothing), 15960679 (reading time) and 15961740 (parts used).
- Dashboard 2557284 ("what to fix next") and the introductions on 2557067, 2557071 and 2557284 (text tiles 18213550, 18213555 and 18216124). The scorecard's says that the `@v3` rules are in force since the merge, and that an entry registered under `@v1` or `@v2` is still judged by that version's own queries in `autopilot/metrics.md`.
- Five paragraphs of the notebook `4gYy9YRa`.

**Queries.** Three charts were changed, since what they had been written for now arrives:

| Chart | Before | Now |
| --- | --- | --- |
| 15961740, parts of a page used | visits of the last 90 days beside uses that could only exist from this day on, so every share read as almost none | both from 10:51 UTC on December 25, 2026; pages with fewer than three visits are left out |
| 15958950, every kind of signal the site sends, per day | the new `page_read` fell among "Things readers did" | a kind of its own, "Time on pages" |
| 15960679, reading time | `page_read` alone, which is sent as a page leaves the screen, so a page left by a link on the site was missing | one row for each page view: `page_read` where there is one, else what the next page reports about the one before it (`$prev_pageview_duration` and its fellows) |

The third query was tried on five made-up rows with a known answer before it was saved. The first events of real visits were still to come when this was written.

**The first visit** (read 21:09 UTC). No visit came for almost ten hours after the deploy; the first, at 20:35 UTC, sent `link_followed` and `page_read` with the fields [their contract](../../../ANALYTICS.md) names, and the shared view gives it one row as a reader. The other new events wait for a visit that does what they count.

**After #112** (22:54 UTC). Annotation 723292: "Site update live (#112): the race results of December 23, 2026. The runner search finds about 400,000 more results, the race list shows 669 marathons (804 before), Irving has a page and Québec's two pages are one. Expect fewer searches that find nobody from here on." Nothing else was changed for it.
