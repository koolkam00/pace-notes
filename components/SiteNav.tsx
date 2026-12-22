'use client';
import { UnitLink as Link } from './UnitsProvider';
import { usePathname } from 'next/navigation';
import type { MenuHints } from '@/lib/menu';
import { PLACES, type MenuPlace } from '@/lib/menu-places';

/**
 * The five places, in the order of a runner's jobs (the site-ten spec, section 9): plan a race, find a runner, then the
 * courses, the research and the tools. One copy of the links at every width: from 1000 px they are five words in the
 * header, the current one in ink with an ink underline; under 1000 px they are the menu sheet's rows, each a serif name
 * with a grey hint at the right (`hints`, counted from the data by lib/menu.ts in the root layout; hidden in the header).
 * No link is orange: the page's own primary button is the one orange control on a screen.
 *
 * `replace` is true while the phone menu is open: the menu holds a history entry of its own, so the phone's Back button
 * closes it (components/SiteHeader.tsx), and a followed link takes that entry's place instead of leaving it behind.
 * S1 pins the links, their order and their text. The list itself is lib/menu-places.ts (the 404 reads it too).
 */
/** The pages that belong to Research: the chapters' own pages. */
const RESEARCH = ['/research', '/stories', '/analyses', '/charts', '/packs', '/slowdown', '/finish-times', '/half'];

/** The smaller links under the five: in the phone menu, and in the footer (from 1000 px, where there is no menu, all of them). */
export const MORE: readonly { href: string; label: string }[] = [
  { href: '/tools/compare', label: 'Compare your finish' },
  { href: '/half', label: 'Half marathon' },
  { href: '/about', label: 'About' },
  { href: '/methodology', label: 'How we know' },
  { href: '/methodology#downloads', label: 'Open data' },
  { href: '/privacy', label: 'Privacy' },
];

const within = (path: string, route: string) => path === route || path.startsWith(route + '/');
const here = (on: boolean) => (on ? 'page' as const : undefined);

export default function SiteNav({ id, hints, replace = false }: { id?: string; hints: MenuHints; replace?: boolean }) {
  const path = (usePathname() || '').replace(/(.)\/+$/, '$1');
  const current = (place: MenuPlace, href: string) => {
    if (place === 'research') return RESEARCH.some((route) => within(path, route));
    if (place === 'tools') return within(path, '/tools') && !within(path, '/tools/plan');
    // A race report is a runner's race on one page: it sits under Find a runner (review round 1, December 19, 2026).
    if (place === 'runners') return within(path, href) || within(path, '/report');
    return within(path, href);
  };
  return <nav id={id} aria-label="Main" className="main-nav">
    {PLACES.map(({ place, href, label }) => (
      <Link key={place} href={href} replace={replace} aria-current={here(current(place, href))}>
        <span className="nav-name">{label}</span><span className="nav-hint">{hints[place]}</span>
      </Link>
    ))}
  </nav>;
}

/** The footer's own last link, after the menu's six. */
const FOOT = [...MORE, { href: '/request-analysis', label: 'Request an analysis' }];

/** The six smaller links, two columns in the phone menu; with `foot`, the footer's row (components/SiteFooter.tsx). */
export function SiteNavMore({ replace = false, foot }: { replace?: boolean; foot?: boolean }) {
  const path = (usePathname() || '').replace(/(.)\/+$/, '$1');
  return <nav aria-label={foot ? 'About Pace Notes' : 'More'} className={foot ? 'site-footer-links' : 'nav-more'}>
    {(foot ? FOOT : MORE).map(({ href, label }) => <Link key={href} href={href} replace={replace} aria-current={here(!href.includes('#') && path === href)}>{label}</Link>)}
  </nav>;
}
