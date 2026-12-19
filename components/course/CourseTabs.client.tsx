'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

/**
 * The course page's tabs (CourseToc): one link per section, the section the reader is in marked `aria-current`. The
 * server marks the first; the browser follows the scroll (the last section whose top has passed the upper third of the
 * screen). No value leaves the page.
 */
export default function CourseTabs({ sections }: { sections: [string, string][] }) {
  const [current, setCurrent] = useState(sections[0]?.[0]);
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
      setCurrent(at);
    };
    const onScroll = () => { if (!frame) frame = window.requestAnimationFrame(read); };
    read();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); if (frame) window.cancelAnimationFrame(frame); };
  }, [sections]);
  return (
    <ul>
      {sections.map(([id, label]) => (
        <li key={id}><Link href={`#${id}`} prefetch={false} className="course-toc-tab" aria-current={id === current ? 'location' : undefined}>{label}</Link></li>
      ))}
    </ul>
  );
}
