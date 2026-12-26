-- The runner search in the last 28 days: how searches ended, and which kind of race those who found nobody looked for.
SELECT
  event,
  coalesce(toString(properties.outcome), toString(properties.looking_for), '') AS answer,
  count() AS times,
  uniq($session_id) AS visits
FROM events
WHERE event IN ('runner_search_completed', 'runner_search_missed', 'runner_profile_opened') AND timestamp >= today() - 28
  AND $session_id IN (SELECT visit_id FROM models.site_visits WHERE is_reader AND started_at >= today() - 29)
GROUP BY event, answer
ORDER BY event, times DESC
