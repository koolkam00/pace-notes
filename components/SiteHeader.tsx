'use client';
import { type ComponentType, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { UnitLink, UnitSwitch } from './UnitsProvider';
import MenuSheet, { WIDE } from './MenuSheet';
import type { MenuHints } from '@/lib/menu';
import type { MenuLink } from '@/lib/menu-places';
import { usePrefersReducedMotion } from './art/useTicker';

/** Scroll this far (px) in one direction before the header moves, so a finger resting on the page does not flicker it. */
const SLACK = 6;

/** True when the focused element was reached from the keyboard (older Safari cannot match :focus-visible: assume so). */
function keyboardFocus(element: Element) {
  try { return element.matches(':focus-visible'); } catch { return true; }
}

/** The history-state key of the entry an open menu holds, so the phone's Back button closes the menu. */
const MENU_ENTRY = 'paceNotesMenu';
const menuEntry = () => { try { return !!window.history.state?.[MENU_ENTRY]; } catch { return false; } };

/**
 * The site header (the site-ten spec, section 9): the mark and the name, the units switch and, under 1000 px, the Menu
 * button that opens the menu sheet; from 1000 px "by Andrew Kam" beside the name and the five places as words, the
 * current one underlined in ink (MenuSheet, SiteNav). No orange control and no drawer: a page's own primary button is
 * the one orange thing on its screen.
 * Under 1000 px it slides away while the reader scrolls down and returns as soon as they scroll up; on a reading page the
 * reading bar takes its place meanwhile. It stays while the menu is open, while it holds keyboard focus, near the top and
 * under reduced motion, and moves only by transform (header.css), so nothing below it shifts.
 *
 * The open menu is one entry in the tab's history (pushed with the page's own URL and state, plus MENU_ENTRY), so the
 * phone's Back button or gesture closes the sheet instead of leaving the page; Close, Escape, the scrim and a drag step
 * back over that entry, and a link followed from the menu takes its place (Link `replace`), so Back from the next page
 * returns to this one, closed. Forward onto the entry opens the menu again (closing it then, on an address with a
 * #section, lets Chromium scroll to that section: the entry behind was given its scroll back when the menu first closed).
 *
 * `brand` (the Pace Notes link and the credit) `hints` (the menu rows' counts, lib/menu.ts) and `more` (the smaller links) come from the root
 * layout, a server component, so neither their markup nor the data behind the counts is part of a page's JavaScript.
 */
export default function SiteHeader({ brand, hints, more }: { brand: ReactNode; hints: MenuHints; more: readonly MenuLink[] }) {
  const header = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  // For the popstate listener: whether the menu is open, and the address its history entry was pushed on.
  const shown = useRef(false), at = useRef('');
  shown.current = open;
  const mode = useRef<ScrollRestoration | null>(null);
  const settle = () => {
    if (mode.current) { try { window.history.scrollRestoration = mode.current; } catch { /* Nothing to restore. */ } }
    mode.current = null;
  };
  // Close, Escape, the scrim, a drag: step back over the menu's own entry (popstate then confirms it is closed).
  const close = useCallback(() => {
    setOpen(false);
    if (menuEntry()) window.history.back();
  }, []);
  // A followed link takes the entry's place, so only the sheet closes.
  const follow = useCallback(() => { setOpen(false); window.setTimeout(() => { if (!menuEntry()) settle(); }, 400); }, []);
  const toggle = () => {
    if (open) { close(); return; }
    at.current = window.location.href;
    // Stepping back onto an address with a #section, a browser scrolls to that section again and focuses it (Chromium,
    // measured December 18, 2026) unless the entry restores its scroll by hand. So this entry does while the menu is
    // open; `settle` gives the browser its job back.
    try { mode.current = window.history.scrollRestoration; window.history.scrollRestoration = 'manual'; } catch { mode.current = null; }
    try { window.history.pushState({ ...(window.history.state ?? {}), [MENU_ENTRY]: true }, ''); } catch { /* No entry: Back leaves the page, as before. */ }
    setOpen(true);
  };
  const path = usePathname();
  const still = usePrefersReducedMotion();
  // The reading bar's code loads only on a page that has one (a root with data-reading), once the page is interactive.
  const [ReadingBar, setReadingBar] = useState<ComponentType | null>(null);

  useEffect(() => { setOpen(false); if (!menuEntry()) settle(); }, [path]);
  useEffect(() => {
    if (!ReadingBar && document.querySelector('main[data-reading], main [data-reading]')) import('./ReadingBar.client').then((m) => setReadingBar(() => m.default)).catch(() => {});
  }, [path, ReadingBar]);

  // Back closes the menu and Forward onto its entry opens it again (under 1000 px only: wider, there is no menu).
  // Such a step changes no address, so it is the menu's alone and stops here, in the capture phase, before the router
  // and the pages hear of it: the router would treat it as a visit and scroll to the address's #section again.
  useEffect(() => {
    const wide = window.matchMedia(WIDE);
    const onPop = (event: PopStateEvent) => {
      const entry = menuEntry(), same = window.location.href === at.current;
      if (same && (entry || shown.current)) event.stopImmediatePropagation();
      // Chromium reads the entry's scroll mode after this event, so handing it back here would undo it (measured
      // December 18, 2026: the page jumped to the #section); it goes back once the step is over.
      if (!entry) window.setTimeout(() => { if (!menuEntry()) settle(); }, 60);
      setOpen(entry && same && !wide.matches);
    };
    window.addEventListener('popstate', onPop, true);
    return () => window.removeEventListener('popstate', onPop, true);
  }, []);
  // An open menu closes when the page crosses 1000 px (the links are in the header there).
  useEffect(() => {
    if (!open) return;
    const wide = window.matchMedia(WIDE);
    wide.addEventListener?.('change', close);
    return () => wide.removeEventListener?.('change', close);
  }, [open, close]);

  useEffect(() => {
    const el = header.current;
    if (!el) return;
    if (still) { el.removeAttribute('data-hidden'); return; }
    const wide = window.matchMedia(WIDE);
    let last = Math.max(0, window.scrollY);
    let frame = 0;
    const update = () => {
      frame = 0;
      const y = Math.max(0, window.scrollY);
      if (Math.abs(y - last) < SLACK) return;
      const active = document.activeElement;
      const held = el.hasAttribute('data-open') || (active !== null && el.contains(active) && keyboardFocus(active));
      el.toggleAttribute('data-hidden', !wide.matches && y > last && y > el.offsetHeight && !held);
      last = y;
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    const reveal = () => el.removeAttribute('data-hidden');
    window.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener('focusin', reveal);
    return () => {
      window.removeEventListener('scroll', onScroll);
      el.removeEventListener('focusin', reveal);
      if (frame) cancelAnimationFrame(frame);
      reveal();
    };
  }, [still]);

  return (
    <header ref={header} className="site-header" data-open={open ? '' : undefined}>
      <div className="container header-inner">
        {brand}
        <div className="header-controls">
          <MenuSheet open={open} onClose={close} onFollow={follow} hints={hints} more={more} />
          <UnitSwitch />
          <button type="button" className="nav-toggle" data-sheet-open="site-sheet" aria-haspopup="dialog" aria-expanded={open} aria-controls="site-sheet" onClick={toggle}>
            <span className="nav-toggle-label">Menu</span><span className="nav-toggle-glyph" aria-hidden="true" />
          </button>
          {/* Without JavaScript the Menu button cannot open (app/layout.tsx's noscript style hides it): this plain link
              to the contents takes its place on a phone. */}
          <UnitLink className="nav-fallback" href="/research">Contents</UnitLink>
        </div>
      </div>
      {ReadingBar && !still ? <ReadingBar /> : null}
    </header>
  );
}
