'use client';

import { useEffect, type RefObject } from 'react';

/**
 * What a reader typed or chose while the page's scripts were still loading. React takes a field over with its own value
 * in hand (`shown`) and writes that back at its next update, so on a slow connection a typed name or goal vanished
 * (found December 25, 2026). The field is read once, in the step in which React takes the page over, and what differs is
 * handed to `take` as if it had just been typed. Never a moment later: by then React has written its own value back, the
 * next key has joined it, and part of what was typed is gone (3:47:15, typed through that moment, read 4:47:15).
 *
 * Where the page also reads its address as it opens, call this after it, so the reader's own entry wins over a link's.
 */
export function useEarlyEntry(field: RefObject<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>, shown: string, take: (entry: string) => void) {
  useEffect(() => {
    const entry = field.current?.value ?? shown;
    if (entry !== shown) take(entry);
    // Once, on mount: a field reached inside the site mounts with React's value and has no early entry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
