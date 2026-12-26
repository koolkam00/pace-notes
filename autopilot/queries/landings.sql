-- Where readers arrive, and what they get there: the last 28 whole days.
SELECT
  landing_area,
  count() AS readers,
  countIf(source = 'Instagram') AS n_instagram,
  countIf(answered = 1) AS n_got_something,
  countIf(opened_second_page = 1) AS n_second_page,
  countIf(one_page_no_action = 1) AS n_left_with_nothing,
  countIf(quick_exit = 1) AS n_quick_exit,
  countIf(errors > 0) AS n_met_error
FROM models.site_visits
WHERE is_reader AND started_at >= today() - 28 AND started_at < today()
GROUP BY landing_area
ORDER BY readers DESC
