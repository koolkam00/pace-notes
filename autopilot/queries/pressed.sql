-- What readers press, page by page, in the last 28 days: links followed (from where on the page, to which page), parts of a
-- page used, and buttons that did nothing. These events start on December 25, 2026.
SELECT
  toString(properties.$pathname) AS page,
  event,
  coalesce(toString(properties.link_from), toString(properties.part), toString(properties.action), '') AS what,
  ifNull(toString(properties.link_to), '') AS leads_to,
  uniq($session_id) AS visits
FROM events
WHERE event IN ('link_followed', 'part_used', 'button_failed') AND timestamp >= today() - 28
  AND $session_id IN (SELECT visit_id FROM models.site_visits WHERE is_reader AND started_at >= today() - 29)
GROUP BY page, event, what, leads_to
ORDER BY visits DESC
LIMIT 80
