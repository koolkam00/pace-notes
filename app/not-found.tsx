import { UnitLink as Link } from '@/components/UnitsProvider';
import { menuHints } from '@/lib/menu';
import { PLACES } from '@/lib/menu-places';

export const metadata = { title: 'Page Not Found | Pace Notes', description: 'This page is not on the route. Go to one of the five places: plan a race, find a runner, courses, research or tools.', robots: { index: false, follow: true } };

/**
 * The 404 (the site-ten spec, section 9; rebuilt December 19, 2026): what happened, in one line, then the five places
 * of the menu as ruled rows, each with the menu's own name and hint (lib/menu-places.ts, lib/menu.ts: one list and one
 * count wherever a place is offered). No button: the rows are the ways on, and no orange control is on this screen. The
 * header is the one every page has, units switch included (lib/unit-preference.ts).
 */
export default function NotFound() {
  const hints = menuHints();
  return (
    <section className="info-stop has-places" aria-labelledby="not-found-title">
      <div className="stop-head">
        <p className="t-kicker">404</p>
        <h1 id="not-found-title" className="t-title">This page isn’t on the route.</h1>
        <p className="info-dek">The link may be old, or the page may have moved.</p>
      </div>
      <nav className="stop-places" aria-label="Places to go">
        {PLACES.map(({ place, href, label }) => (
          <Link key={place} href={href} className="stop-place"><span className="stop-place-name">{label}</span><span className="stop-place-hint">{hints[place]}</span></Link>
        ))}
      </nav>
    </section>
  );
}
