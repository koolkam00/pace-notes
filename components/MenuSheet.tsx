'use client';
import { useEffect, useRef, type MouseEvent, type PointerEvent } from 'react';
import SiteNav, { SiteNavMore } from './SiteNav';
import { UnitChoice } from './UnitsProvider';
import { useDialog } from './ui/dialog';
import type { MenuHints } from '@/lib/menu';
import type { MenuLink } from '@/lib/menu-places';

/** From this width the five links sit in the header and there is no menu. */
export const WIDE = '(min-width: 1000px)';
/** A drag that ends this far down the sheet (a share of its height) closes it. */
const DRAG_CLOSE = 0.3;

/**
 * Makes everything outside `el` inert (every sibling of it and of each of its ancestors, up to the body), so neither a
 * pointer, the Tab key nor a screen reader's cursor reaches the page behind an open dialog. Returns the undo.
 */
function inertOutside(el: HTMLElement) {
  const done: Element[] = [];
  for (let node: HTMLElement | null = el; node && node !== document.body; node = node.parentElement) {
    for (const sibling of Array.from(node.parentElement?.children ?? [])) {
      if (sibling === node || sibling.hasAttribute('inert') || /^(SCRIPT|STYLE|LINK|NEXT-ROUTE-ANNOUNCER)$/.test(sibling.tagName)) continue;
      sibling.setAttribute('inert', '');
      done.push(sibling);
    }
  }
  return () => done.forEach((sibling) => sibling.removeAttribute('inert'));
}

/**
 * The site menu (the site-ten spec, section 9). Under 1000 px a bottom sheet over a scrim: the grab bar, "Menu" and
 * Close, the five places as rows with a hint each (nav#site-menu), the units in words, six smaller links in two columns
 * and the one line that says whose site this is. From 600 px the same rows hang from the header at the right gutter, under
 * the Menu button, with Close in the button's place and nothing to drag (menu.css).
 *
 * From 1000 px the same markup serves the header (menu.css): the sheet and its panel flatten (display: contents), so
 * nav#site-menu is the header's row of five words and everything else here is not drawn. One copy of every link.
 *
 * Open, it is a modal dialog named "Menu": focus moves to Close, is trapped, and returns to the Menu button; Escape, the
 * scrim, Close and a drag down past 30% close it; the page's scroll is locked (useDialog) and everything outside the
 * sheet is inert. Closed, the sheet itself is inert under 1000 px (and hidden once it has slid away).
 *
 * `onClose` closes it and steps back over the menu's history entry (components/SiteHeader.tsx); `onFollow` closes it
 * when a followed link will take that entry's place.
 */
export default function MenuSheet({ open, onClose, onFollow, hints, more }: { open: boolean; onClose: () => void; onFollow: () => void; hints: MenuHints; more: readonly MenuLink[] }) {
  const sheet = useRef<HTMLDivElement>(null), panel = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null), handOff = useRef(false);
  const drag = useRef<{ id: number; from: number; by: number } | null>(null);
  // Lifts the page's inertness early, when a link is followed (see `followed`).
  const release = useRef<(() => void) | null>(null);
  // True when the press now being handled was on a link that goes nowhere, which `aim` stopped.
  const stopped = useRef(false);

  // Before useDialog, so on closing the page is live again before the focus goes back to the Menu button.
  useEffect(() => {
    const wide = window.matchMedia(WIDE);
    let undo: (() => void) | null = null;
    const apply = () => {
      undo?.(); undo = null;
      sheet.current?.toggleAttribute('inert', !wide.matches && !open);
      if (open && !wide.matches && sheet.current) undo = inertOutside(sheet.current);
      release.current = () => { undo?.(); undo = null; };
    };
    apply();
    // Each time it opens, the menu starts at its top, with no hand-off pending.
    if (open && body.current) body.current.scrollTop = 0;
    if (open) handOff.current = false;
    wide.addEventListener?.('change', apply);
    return () => { wide.removeEventListener?.('change', apply); undo?.(); };
  }, [open]);
  useDialog(open, onClose, panel, true, handOff);

  // A press on a link. A link to another page: the path changes and the header closes the menu. A link to a section of
  // the page already open (Open data on /methodology) changes no path, so the menu closes here and the link takes the
  // menu's history entry; the focus stays with that section (Next focuses it) instead of going back to the Menu button.
  // A link to the page already open goes nowhere: it only closes the menu.
  // Two phases, since React flushes state between them: `aim` runs before the link's own handler (to stop a link that
  // goes nowhere), `followed` after it (closing the sheet earlier would turn the link's replace back into a push).
  const samePage = (event: MouseEvent<HTMLDivElement>) => {
    if (!open || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
    if (!link || link.origin !== window.location.origin) return null;
    handOff.current = !!link.hash;
    const path = (p: string) => p.replace(/\/+$/, '') || '/';
    return path(link.pathname) === path(window.location.pathname) ? link : null;
  };
  const aim = (event: MouseEvent<HTMLDivElement>) => {
    handOff.current = false;
    const link = samePage(event);
    stopped.current = !!link && !link.hash;
    if (stopped.current) { event.preventDefault(); onClose(); }
  };
  // A followed link makes the page live again at once: the next page's section takes the focus as it arrives (Next
  // focuses a link's #id), before the header has seen the new path and closed the menu, and an inert page cannot take it.
  const followed = (event: MouseEvent<HTMLDivElement>) => {
    const link = samePage(event);
    if (open && !stopped.current && event.target instanceof Element && event.target.closest('a[href]')) release.current?.();
    if (link?.hash) onFollow();
  };

  // The grab bar and the sheet's head drag the sheet down with the finger; let go past 30% of its height and it closes.
  const move = (y: number) => { if (panel.current) panel.current.style.transform = y > 0 ? `translateY(${y}px)` : ''; };
  const onDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!open || (event.pointerType === 'mouse' && event.button !== 0) || (event.target instanceof Element && event.target.closest('button, a'))) return;
    drag.current = { id: event.pointerId, from: event.clientY, by: 0 };
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* The pointer is already gone. */ }
    if (panel.current) panel.current.style.transition = 'none';
  };
  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== event.pointerId) return;
    d.by = Math.max(0, event.clientY - d.from);
    move(d.by);
  };
  const onUp = (event: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== event.pointerId) return;
    drag.current = null;
    const el = panel.current;
    if (!el) return;
    const far = event.type === 'pointerup' && d.by > el.offsetHeight * DRAG_CLOSE;
    el.style.transition = '';
    // Closing: the sheet carries on down from where the finger left it, and the inline offset goes once it is hidden.
    if (far) { el.style.transform = 'translateY(104%)'; onClose(); window.setTimeout(() => { el.style.transform = ''; }, 320); }
    else move(0);
  };

  return (
    <div ref={sheet} id="site-sheet" className={`menu-sheet${open ? ' is-open' : ''}`} {...(open ? { role: 'dialog', 'aria-modal': true, 'aria-labelledby': 'site-sheet-title' } : {})}>
      <div className="sheet-scrim" id="site-sheet-scrim" onClick={onClose} aria-hidden="true" />
      <div ref={panel} className="menu-panel" tabIndex={-1}>
        <div className="menu-handle" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          <span className="menu-grip" aria-hidden="true" />
          <div className="menu-head"><p className="menu-title t-kicker" id="site-sheet-title">Menu</p><button type="button" className="menu-close" onClick={onClose}>Close</button></div>
        </div>
        <div ref={body} className="menu-body" onClickCapture={aim} onClick={followed}>
          <SiteNav id="site-menu" hints={hints} replace={open} />
          <UnitChoice />
          <SiteNavMore links={more} replace={open} />
          <p className="menu-by">Pace Notes, by Andrew Kam. Free, nothing to sign up for.</p>
        </div>
      </div>
    </div>
  );
}
