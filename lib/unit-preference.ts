import { DEFAULT_UNITS, type UnitSystem } from './units';

// The header's miles/km switch works on every page (the site-ten spec, section 9: the header is the same everywhere),
// the 404 and any page added later included, so a page may show text that changes with the units without being listed.
// The exceptions are the moved addresses' stubs below (lib/seo-routes.ts movedTo; components/MovedPage.tsx): a stub
// forwards as it is read and shows no such text, so its switch is an inert, hidden placeholder that keeps the switch's
// room. In the server render (the static export's build) useUnits, UnitText and MarathonDistance
// (components/UnitsProvider.tsx) throw on a stub, so unit-dependent text there stops the build.
// Until December 19, 2026 the rule ran the other way (a list of pages with the working switch, UNIT_PAGES and
// UNIT_SECTIONS, and the placeholder everywhere else), which left the 404 and /half/races with a header of another
// shape: the placeholder is narrower than the switch, so the header's links sat elsewhere on those pages.
const UNIT_INERT_PAGES = ['/htw', '/your-race', '/research/personalized'];
const UNIT_INERT_SECTIONS = ['/packs'];

/** Whether the header's units switch works on this page (a path without the base path, as usePathname gives it). */
export function unitSwitchShown(path: string): boolean {
  return !(UNIT_INERT_PAGES.includes(path) || UNIT_INERT_SECTIONS.some((section) => path === section || path.startsWith(section + '/')));
}

export function unitsFromSearch(search: string): UnitSystem | null {
  const value = new URLSearchParams(search).get('units');
  return value === 'mi' || value === 'km' ? value : null;
}

// Colons and commas are valid in a query and keep tool links readable (goal=3:30, s=0:25:10,0:50:31).
const readable = (query: URLSearchParams) => query.toString().replace(/%3A/gi, ':').replace(/%2C/gi, ',');

/** Splits a site-relative href into path, query and fragment, or returns null for external, relative and fragment-only links. */
function splitHref(href: string): { path: string; query: URLSearchParams; hash: string } | null {
  if (!href.startsWith('/') || href.startsWith('//')) return null;
  const hashIndex = href.indexOf('#');
  const hash = hashIndex < 0 ? '' : href.slice(hashIndex);
  const pathAndQuery = hashIndex < 0 ? href : href.slice(0, hashIndex);
  const queryIndex = pathAndQuery.indexOf('?');
  const path = queryIndex < 0 ? pathAndQuery : pathAndQuery.slice(0, queryIndex);
  return { path, query: new URLSearchParams(queryIndex < 0 ? '' : pathAndQuery.slice(queryIndex + 1)), hash };
}

/** Always writes `units` into a site link. Shared "Copy link" buttons use it so a recipient opens the same units. */
export function withUnits(href: string, units: UnitSystem): string {
  const parts = splitHref(href);
  if (!parts) return href;
  parts.query.set('units', units);
  return parts.path + '?' + readable(parts.query) + parts.hash;
}

/**
 * The href for an internal link or address. Miles are the default, so a miles link carries no `units` parameter
 * (one clean URL per page); kilometres are written as `units=km` so the choice travels even without stored preferences.
 * A miles visitor whose link has no parameter falls back to the stored preference, which the units switch keeps current.
 */
export function unitHref(href: string, units: UnitSystem): string {
  if (units !== DEFAULT_UNITS) return withUnits(href, units);
  const parts = splitHref(href);
  if (!parts || !parts.query.has('units')) return href;
  parts.query.delete('units');
  const search = readable(parts.query);
  return parts.path + (search ? '?' + search : '') + parts.hash;
}

/** Comparison filters at these values select everything, so links leave them out: every course, every age group, every recorded gender. */
export const FILTER_DEFAULTS: Readonly<Record<string, string>> = { race: 'All courses', age: 'all', gender: 'all' };

/** A query string ('?…', or '' when nothing is left) without the comparison filters that equal their defaults. */
export function dropDefaults(params: URLSearchParams | string | Record<string, string>): string {
  const query = new URLSearchParams(params);
  for (const [key, value] of Object.entries(FILTER_DEFAULTS)) if (query.getAll(key).every(item => item === value)) query.delete(key);
  const search = readable(query);
  return search ? '?' + search : '';
}
