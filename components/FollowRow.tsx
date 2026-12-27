import { HANDLE, PROFILE_URL } from '@/lib/follow';

/**
 * The one way from the site to @run_with_kam on Instagram (owner decision, December 26, 2026, in its words): a ruled row
 * in the door rows' shape, with a Follow pill where a door has its arrow, since it leads off the site. The whole row is
 * the link. It opens the footer on every page, and stands once more after the last finding of the two half marathon pages
 * (/half and /stories/half-to-full, `ruled`). The pill is ink: a page's own primary button is the one orange control of a
 * screen.
 *
 * The link is the account's web page, so it works without JavaScript; inside Instagram's own browser a tap opens the app
 * instead (FollowTap.client.tsx), and the line under the row, empty until then, says what to do if it did not.
 */
export default function FollowRow({ ruled = false }: { ruled?: boolean }) {
  return (
    <div className={`follow${ruled ? ' is-ruled' : ''}`}>
      <a href={PROFILE_URL} className="follow-row">
        <span className="follow-row-title">New marathon math every week</span>
        <span className="follow-row-line">{`@${HANDLE} on Instagram`}</span>
        <span className="follow-row-go">Follow</span>
      </a>
      <p className="follow-note" role="status" />
    </div>
  );
}
