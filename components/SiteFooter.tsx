import FollowRow from './FollowRow';
import FollowTap from './FollowTap.client';
import MotionToggle from './MotionToggle';
import { SiteNavMore } from './SiteNav';
import { UnitLink as Link } from './UnitsProvider';
import { FOOT } from '@/lib/menu-places';

/**
 * The footer (the redesign spec, sections 2.8 and 00): the brand line, one row of links to the pages outside the race
 * (the five main links are in the header on every page) and the Animations switch, in under half a phone screen. The
 * links are the menu's own six, in its order and words, then "Request an analysis" (lib/menu-places.ts FOOT):
 * from 1000 px, where there is no menu, all seven; under it the four the menu does not lead with, two columns on a phone
 * (menu.css hides Compare your finish, Half marathon and Open data, a tap away under Menu). The current page is
 * underlined in ink, as in the menu (December 22, 2026: the wide footer had named four links, and nothing on a wide
 * screen named the half, the comparison or the data). scripts/verify-menu.cjs pins the list.
 * Over the brand line, the way to @run_with_kam on Instagram (FollowRow, December 26, 2026): the first line under every
 * page, where a visitor who came from a reel has just finished reading.
 * S1 follows footer a[href="/privacy"] and S6 footer a[href="/about"].
 */
export default function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container"><FollowRow /></div>
      <div className="container site-footer-inner">
        <p className="site-footer-brand"><Link href="/" className="site-footer-home">Pace Notes</Link><span>by Andrew Kam</span></p>
        <SiteNavMore links={FOOT} label="About Pace Notes" className="site-footer-links" />
        <MotionToggle />
      </div>
      <FollowTap />
    </footer>
  );
}
