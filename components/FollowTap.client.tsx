'use client';

import { useEffect } from 'react';
import { HANDLE, appAddress } from '@/lib/follow';

/** How long a tap waits for the app to cover or close the page before the row says that nothing opened. */
const WAIT_MS = 1500;

/**
 * A tap on a follow row inside Instagram's own browser, for every such row on the site (mounted once, in the footer).
 * The link takes the app's address for that tap alone, so the browser follows it as the visitor's own tap: Instagram's
 * browser drops an address a script opens by itself. If the page is still on screen after WAIT_MS, nothing opened: the
 * row says how to get there by hand (the page opened over the account the visitor came from), and the next tap takes
 * the web page. Every other browser follows the link as it stands.
 */
export default function FollowTap() {
  useEffect(() => {
    const app = appAddress(navigator.userAgent);
    if (!app) return;
    let nothingOpened = false;
    const tapped = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a.follow-row') : null;
      if (!link || nothingOpened) return;
      const web = link.href;
      link.href = app;
      window.setTimeout(() => { link.href = web; }, 0);
      let left = false;
      const leave = () => { left = true; };
      document.addEventListener('visibilitychange', leave, { once: true });
      window.setTimeout(() => {
        document.removeEventListener('visibilitychange', leave);
        if (left) return;
        nothingOpened = true;
        const note = link.parentElement?.querySelector('.follow-note');
        if (note) note.textContent = `Nothing opened? Close this page, then tap Follow on @${HANDLE}.`;
      }, WAIT_MS);
    };
    document.addEventListener('click', tapped);
    return () => document.removeEventListener('click', tapped);
  }, []);
  return null;
}
