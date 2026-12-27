-- Reader visits that opened each page: the weights in autopilot/pages.json (last_90_days), and how recent they are.
SELECT
  toString(properties.$pathname) AS page,
  uniq($session_id) AS last_90_days,
  uniqIf($session_id, timestamp >= today() - 28) AS last_28_days
FROM events
WHERE event = '$pageview' AND timestamp >= today() - 90 AND timestamp < today()
  AND $session_id IN (SELECT visit_id FROM models.site_visits WHERE is_reader AND started_at >= today() - 91)
GROUP BY page
ORDER BY last_90_days DESC
LIMIT 250
