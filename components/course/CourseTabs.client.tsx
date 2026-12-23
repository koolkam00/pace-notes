'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

/**
 * The pinned tabs of a course page and of How we know (CourseToc): one link per section, the section the reader is in marked `aria-current`. The
 * server marks the first; the browser follows the scroll (the last section whose top has passed the upper third of the
 * screen; none once the last one's foot has) and, on a phone, keeps the current tab in view in its own sideways-scrolling row (the row alone moves, never
 * the page). While the row has more to its right it carries `data-more`, which fades its trailing edge (course.css).
 * No value leaves the page.
 */
export default function CourseTabs({ sections }: { sections: [string, string][] }) {
  const [current, setCurrent] = useState(sections[0]?.[0]);
  const [more, setMore] = useState(false);
  const row = useRef<HTMLUListElement>(null);
  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      const line = window.innerHeight / 3;
      let at = sections[0]?.[0];
      for (const [id] of sections) {
        const top = document.getElementById(id)?.getBoundingClientRect().top;
        if (top !== undefined && top <= line) at = id;
      }
      // Past the last section (the tables, the doors, the foot) no tab is current.
      if ((document.getElementById(sections[sections.length - 1]?.[0])?.getBoundingClientRect().bottom ?? line) < line) at = '';
      // A last section shorter than the screen never reaches the line: at the page's foot it is the one in view.
      else if (window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) at = sections[sections.length - 1]?.[0];
      setCurrent(at);
    };
    const onScroll = () => { if (!frame) frame = window.requestAnimationFrame(read); };
    read();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); if (frame) window.cancelAnimationFrame(frame); };
  }, [sections]);
  // Whether the row has more to show at its right, and the current tab kept inside it.
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const measure = () => setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
    measure();
    el.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    return () => { el.removeEventListener('scroll', measure); window.removeEventListener('resize', measure); };
  }, []);
  useEffect(() => {
    const el = row.current, tab = el?.querySelector<HTMLElement>('[aria-current]');
    if (!el || !tab || el.scrollWidth <= el.clientWidth) return;
    const a = tab.getBoundingClientRect(), b = el.getBoundingClientRect();
    const pad = 48;
    if (a.left < b.left + 16) el.scrollTo({ left: el.scrollLeft + a.left - b.left - 16 });
    else if (a.right > b.right - pad) el.scrollTo({ left: el.scrollLeft + a.right - b.right + pad });
  }, [current]);
  // Where a jump lands (course.css): a jump up the page brings a phone's header back over the section, a jump
  // down sends it away. With less motion asked for, the header never leaves (SiteHeader).
  const land = (id: string) => {
    const still = document.documentElement.hasAttribute('data-motion-off') || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const up = (document.getElementById(id)?.getBoundingClientRect().top ?? 0) < 0;
    row.current?.closest<HTMLElement>('.course-page')?.style.setProperty('--tabs-land', still || up || window.matchMedia('(min-width: 1000px)').matches ? 'var(--header-h)' : '0px');
  };
  return (
    <ul ref={row} data-more={more ? '' : undefined}>
      {sections.map(([id, label]) => (
        <li key={id}><Link href={`#${id}`} prefetch={false} onClick={() => land(id)} className="course-toc-tab" aria-current={id === current ? 'location' : undefined}>{label}</Link></li>
      ))}
    </ul>
  );
}
