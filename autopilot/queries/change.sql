-- One page before and after a change: the readers who opened it in the 28 days before the change's day and in the 28 from
-- it on, those from Instagram apart from all others. Put the page for {page} (/courses/* for all below it) and the day the
-- change went live, as 2026-12-28, for {day} (each in every place).
SELECT
  if(started_at >= toDateTime('{day} 00:00:00'), 'after', 'before') AS period,
  if(source = 'Instagram', 'Instagram', 'other') AS came_from,
  count() AS readers,
  countIf(answered = 1) AS n_got_something,
  countIf(opened_second_page = 1) AS n_second_page,
  countIf(one_page_no_action = 1) AS n_left_with_nothing,
  countIf(quick_exit = 1) AS n_quick_exit,
  countIf(kept_something = 1) AS n_kept_something,
  countIf(errors > 0) AS n_met_error
FROM models.site_visits
WHERE is_reader
  AND started_at >= toDateTime('{day} 00:00:00') - INTERVAL 28 DAY AND started_at < toDateTime('{day} 00:00:00') + INTERVAL 28 DAY
  AND visit_id IN (
    SELECT $session_id FROM events
    WHERE event = '$pageview' AND toString(properties.$pathname) LIKE replaceAll('{page}', '*', '%')
      AND timestamp >= toDateTime('{day} 00:00:00') - INTERVAL 28 DAY AND timestamp < toDateTime('{day} 00:00:00') + INTERVAL 29 DAY)
GROUP BY period, came_from
ORDER BY came_from, period DESC
