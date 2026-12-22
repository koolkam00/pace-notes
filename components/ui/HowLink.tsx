import Arrow from './Arrow';
import { UnitLink as Link } from '@/components/UnitsProvider';

/**
 * The page's one deep link to its methods, at the foot of its numbers (round 6: a "How we know" in the closing row and the
 * footer's were two paths to /methodology on one phone screen): the method sits with the figures it explains. Under a
 * page's tables it is a line of its own outside the fold (`door`), seen without opening the tables.
 */
export default function HowLink({ href, door = false }: { href: string; door?: boolean }) {
  return <p className={`values-how${door ? ' is-door' : ''}`}><Link href={href} className="values-how-link">How these were measured<Arrow /></Link></p>;
}
