import MotionToggle from './MotionToggle';
import { UnitLink as Link } from './UnitsProvider';

/**
 * The footer (the redesign spec, sections 2.8 and 00): the brand line, one row of links to the pages outside the race
 * (the five main links are in the header on every page) and the Animations switch, in under half a phone screen. Four
 * links, two columns on a phone as in the menu, one row from 600 px: the open data is on How we know (#downloads) and in the menu.
 * The same four links on every page (December 19, 2026: the first no longer steps aside for a page's own "How we know").
 * S1 follows footer a[href="/privacy"] and S6 footer a[href="/about"].
 */
export default function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container site-footer-inner">
        <p className="site-footer-brand"><Link href="/" className="site-footer-home">Pace Notes</Link><span>by Andrew Kam</span></p>
        <nav className="site-footer-links" aria-label="About Pace Notes">
          <Link href="/methodology">How we know</Link>
          <Link href="/about">About</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/request-analysis">Request an analysis</Link>
        </nav>
        <MotionToggle />
      </div>
    </footer>
  );
}
