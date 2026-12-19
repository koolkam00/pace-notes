'use client';
import { UnitLink as Link } from './UnitsProvider';
import { usePathname } from 'next/navigation';
import type { MenuHints, MenuPlace } from '@/lib/menu';

/**
 * The five places, in the order of a runner's jobs (the site-ten spec, section 9): plan a race, find a runner, then the
 * courses, the research and the tools. One copy of the links at every width: from 1000 px they are five words in the
 * header, the current one in ink with an ink underline; under 1000 px they are the menu sheet's rows, each a serif name
 * with a grey hint at the right (`hints`, counted from the data by lib/menu.ts in the root layout; hidden in the header).
 * No link is orange: the page's own primary button is the one orange control on a screen.
 *
 * `replace` is true while the phone menu is open: the menu holds a history entry of its own, so the phone's Back button
 * closes it (components/SiteHeader.tsx), and a followed link takes that entry's place instead of leaving it behind.
 * S1 pins the links, their order and their text.
 */
export const PLACES: readonly { place: MenuPlace; href: string; label: string }[] = [
  { place: 'plan', href: '/tools/plan', label: 'Plan a race' },
  { place: 'runners', href: '/runners', label: 'Find a runner' },
  { place: 'courses', href: '/courses', label: 'Courses' },
  { place: 'research', href: '/research', label: 'Research' },
  { place: 'tools', href: '/tools', label: 'Tools' },
];
/** The pages that belong to Research: the chapters' own pages. */
const RESEARCH = ['/research', '/stories', '/analyses', '/charts', '/packs', '/slowdown', '/finish-times', '/half'];

/** The smaller links under the five (the phone menu only; from 1000 px the footer and the pages carry them). */
export const MORE: readonly { href: string; label: string }[] = [
  { href: '/tools/compare', label: 'Compare your finish' },
  { href: '/half', label: 'Half marathon' },
  { href: '/about', label: 'About' },
  { href: '/methodology', label: 'Methods & sources' },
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

/** The six smaller links, two columns in the phone menu. */
export function SiteNavMore({ replace = false }: { replace?: boolean }) {
  const path = (usePathname() || '').replace(/(.)\/+$/, '$1');
  return <nav aria-label="More" className="nav-more">
    {MORE.map(({ href, label }) => <Link key={href} href={href} replace={replace} aria-current={here(!href.includes('#') && path === href)}>{label}</Link>)}
  </nav>;
}
