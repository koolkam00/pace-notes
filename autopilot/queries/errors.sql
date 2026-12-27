-- Errors readers could meet in the last 28 days, newest first; those that came as a page was being left are not counted.
SELECT
  toDate(timestamp) AS day,
  toString(properties.$pathname) AS page,
  toString(properties.category) AS category,
  ifNull(toString(properties.phase), '') AS phase,
  ifNull(toString(properties.source), '') AS script,
  toString(properties.$browser) AS browser,
  toString(properties.$os) AS system,
  count() AS errors,
  uniq($session_id) AS visits
FROM events
WHERE event = 'site_error' AND timestamp >= today() - 28
  AND ifNull(toString(properties.phase), '') != 'exit'
  AND $session_id IN (SELECT visit_id FROM models.site_visits WHERE is_reader AND errors > 0 AND started_at >= today() - 29)
GROUP BY day, page, category, phase, script, browser, system
ORDER BY day DESC, visits DESC
LIMIT 60
