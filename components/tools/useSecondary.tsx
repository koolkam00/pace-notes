'use client';

import { useEffect, useState, type ReactNode } from 'react';

/**
 * A tool's secondary fields (December 22, 2026: every tool opens on its main field, then the result, and what refines it
 * comes after). On a phone they are a form of their own under the result card (`under`); from 900 px they belong to the
 * input column (`inside`), so the whole column stays in view beside a long result. The server draws the phone's order,
 * which the grid already sets at the left on a wide screen (tools.css .tool-inputs.is-more), so moving them on the first
 * paint of a wide screen shifts nothing and the focus order is always the order on screen.
 */
export default function useSecondary(fields: ReactNode, label: string, className?: string): { inside: ReactNode; under: ReactNode } {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(min-width: 900px)');
    const read = () => setWide(query.matches);
    read();
    query.addEventListener('change', read);
    return () => query.removeEventListener('change', read);
  }, []);
  return wide ? { inside: fields, under: null }
    : { inside: null, under: <form className={`tool-inputs is-more${className ? ` ${className}` : ''}`} onSubmit={(e) => e.preventDefault()} aria-label={label}>{fields}</form> };
}
