/**
 * The five places of the site (the site-ten spec, section 9), in the order of a runner's jobs. One list: the header and
 * the phone menu (components/SiteNav.tsx, a client component) and the 404's rows (app/not-found.tsx, a server
 * component) read it, so a place has one name wherever it is offered. scripts/verify-menu.cjs pins the list.
 */
export type MenuPlace = 'plan' | 'runners' | 'courses' | 'research' | 'tools';

export const PLACES: readonly { place: MenuPlace; href: string; label: string }[] = [
  { place: 'plan', href: '/tools/plan', label: 'Plan a race' },
  { place: 'runners', href: '/runners', label: 'Find a runner' },
  { place: 'courses', href: '/courses', label: 'Courses' },
  { place: 'research', href: '/research', label: 'Research' },
  { place: 'tools', href: '/tools', label: 'Tools' },
];

export type MenuLink = { href: string; label: string };

/** The smaller links under the five: in the phone menu, and in the footer (from 1000 px, where there is no menu, all of them). */
export const MORE: readonly MenuLink[] = [
  { href: '/tools/compare', label: 'Compare your finish' },
  { href: '/half', label: 'Half marathon' },
  { href: '/about', label: 'About' },
  { href: '/methodology', label: 'How we know' },
  { href: '/methodology#downloads', label: 'Open data' },
  { href: '/privacy', label: 'Privacy' },
];

/** The footer's row: the same six, then its own. */
export const FOOT: readonly MenuLink[] = [...MORE, { href: '/request-analysis', label: 'Request an analysis' }];
