import EndStrip from '@/components/EndStrip';
import { UnitLink as Link } from '@/components/UnitsProvider';
import { door, type DoorKey } from '@/lib/index/doors';
import Arrow from './Arrow';

/**
 * The doors at the foot of an index page (the site-ten spec, section 5: "a door"): the other lists a reader may want
 * next, each one ruled row with its name, a short line that says what is behind it (December 22, 2026) and its arrow,
 * the whole row the link. One row of doors on a desktop. The six index pages (/tools, /research, /charts, /courses,
 * /stories, /analyses) close on it, so the family has one foot; the names and lines are in lib/index/doors.ts, once.
 * Under them, the one question a list can ask: "Did you find what you came for?" (December 25, 2026: a visitor who left
 * from a list left no word of what it lacked). Styles: app/styles/components/index-row.css.
 */
export default function Doors({ label = 'More lists', doors }: { label?: string; doors: DoorKey[] }) {
  return (
    <>
      <nav className="doors" aria-label={label}>
        <ul>
          {doors.map((key) => {
            const { href, label: name, line } = door(key);
            return (
              <li key={href}>
                <Link href={href} className="door"><span className="door-text"><b>{name}</b> <span>{line}</span></span><Arrow className="door-go" /></Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <EndStrip question="found" />
    </>
  );
}
