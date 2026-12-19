import type { ReactNode } from 'react';
import { UnitLink as Link } from '@/components/UnitsProvider';
import Arrow from './Arrow';

/**
 * The doors at the foot of an index page (the site-ten spec, section 5: "a door"): the other lists a reader may want
 * next, each one ruled row with its arrow, 56 px tall, the whole row the link. One row of doors on a desktop. The six
 * index pages (/tools, /research, /charts, /courses, /stories, /analyses) close on it, so the family has one foot.
 * Styles: app/styles/components/index-row.css.
 */
export type Door = { href: string; label: ReactNode };

export default function Doors({ label = 'More lists', doors }: { label?: string; doors: Door[] }) {
  return (
    <nav className="doors" aria-label={label}>
      <ul>
        {doors.map((door) => (
          <li key={door.href}>
            <Link href={door.href} className="door"><span>{door.label}</span><Arrow className="door-go" /></Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
