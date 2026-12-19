'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';

/**
 * A link to something on this page that sits inside a closed disclosure (the edition table in "All numbers"): the
 * disclosure is opened before the router scrolls to the target, so the reader lands on the table, not on a collapsed
 * row (the site-ten review, round 1, December 19, 2026). Through the app router, as SectionLink is, so Back still
 * works after any other link. Nothing is sent anywhere.
 */
export default function OpenLink({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  const open = () => {
    const target = document.getElementById(to);
    for (let el = target?.closest('details'); el; el = el.parentElement?.closest('details')) el.open = true;
    // The router scrolls to a target that can take focus (as the page's sections do); this one is brought to the top
    // here too, once the opened disclosure has been laid out, so the reader lands on it whatever the router found.
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => target?.scrollIntoView({ block: 'start' })));
  };
  return <Link href={`#${to}`} prefetch={false} className={className} onClick={open}>{children}</Link>;
}
