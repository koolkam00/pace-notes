-- How the site does for its readers: the last 28 whole days against the 28 before. Every n_ is a number of reader visits.
-- The row "known" is November 28 to December 25, 2026, whose answer never changes: 410 readers, 175 got something, 189
-- left with nothing. Another answer means that the way visits are counted has changed (autopilot/metrics.md).
SELECT
  arrayJoin(arrayConcat(
    if(started_at >= today() - 28, ['last 28 days'], if(started_at >= today() - 56, ['28 days before'], [])),
    if(started_at >= toDateTime('2026-11-28 00:00:00') AND started_at < toDateTime('2026-12-26 00:00:00'), ['known'], []))) AS period,
  count() AS readers,
  countIf(answered = 1) AS n_got_something,
  countIf(opened_second_page = 1) AS n_second_page,
  countIf(one_page_no_action = 1) AS n_left_with_nothing,
  countIf(quick_exit = 1) AS n_quick_exit,
  countIf(time_known = 1) AS n_time_known,
  countIf(saw_plan = 1) AS n_saw_plan,
  countIf(opened_runner_search = 1) AS n_opened_search,
  countIf(searches > 0) AS n_searched,
  countIf(searches_found > 0) AS n_found_someone,
  countIf(kept_something = 1) AS n_kept_something,
  countIf(errors > 0) AS n_met_error,
  countIf(notEmpty(ifNull(first_button_that_did_nothing, ''))) AS n_dead_button,
  countIf(said_yes = 1) AS n_yes,
  countIf(said_no = 1) AS n_no,
  countIf(device = 'Phone') AS n_phone,
  countIf(source = 'Instagram') AS n_instagram,
  countIf(source = 'Search engine') AS n_search_engine
FROM models.site_visits
WHERE is_reader AND started_at >= least(today() - 56, toDate('2026-11-28')) AND started_at < today()
GROUP BY period
ORDER BY period DESC
