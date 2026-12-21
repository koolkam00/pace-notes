import Arrow from '@/components/ui/Arrow';
import { UnitLink as Link } from '@/components/UnitsProvider';

/**
 * The one closing line of every info page (/about, /methodology, /privacy, /request-analysis): the way to the research,
 * in the menu's own word, so a reader who lands on one from a share or the footer is never left at the footer. Until
 * December 19, 2026 it read "Start at the gun · Chapter 01" and went to the first chapter: words a first-time visitor
 * had not met yet (a review finding).
 */
export default function InfoNext({ className }: { className?: string }) {
  return <p className={`info-next${className ? ` ${className}` : ''}`}>
    <Link href="/research" className="info-next-link">Read the research<Arrow /></Link>
  </p>;
}
