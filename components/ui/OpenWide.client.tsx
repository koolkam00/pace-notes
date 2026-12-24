'use client';

import { useEffect } from 'react';

/**
 * Opens one folded <details> (by id) where the screen has room for its columns (900 px and wider), once, when the
 * page loads: a phone keeps the fold, a desktop reads the list without a tap, so its heading is no longer a stop for the
 * keyboard (the style sheet drops its mark). Renders nothing.
 */
export default function OpenWide({ id, min = 900 }: { id: string; min?: number }) {
  useEffect(() => {
    const el = document.getElementById(id);
    if (el instanceof HTMLDetailsElement && window.matchMedia(`(min-width: ${min}px)`).matches) { el.open = true; (el.firstElementChild as HTMLElement).tabIndex = -1; }
  }, [id, min]);
  return null;
}
