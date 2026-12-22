import type { ReactNode } from 'react';
import Arrow from './ui/Arrow';
import ChapterLink from './ChapterLink';
import PageFeedback from './PageFeedback';
import { UnitLink as Link } from './UnitsProvider';

/**
 * The last strip of every page that asks "Was this useful?" (December 22, 2026: one component, where the row had stood
 * at the left on some pages, at the right on the planner, and over 60 to 130 px of paper): a rule across the page's
 * column, its doors at the left (the way back, then "How we know" where the page has no All numbers to end on it) and
 * the question at the right; on a phone the question goes under the doors. The gap to the footer is the footer's own
 * (footer.css), so no page adds padding under it. Styles: app/styles/components/next-card.css.
 */
export default function EndStrip({ back, chain = false, how, feedback = true }: {
  back?: { href: string; label: ReactNode; /** What a screen reader hears first. */ sr?: string } | null;
  /** The way back is a page of the race, so the reader's goal follows it (ChapterLink). */
  chain?: boolean;
  how?: string | null; feedback?: boolean;
}) {
  if (!back && !how && !feedback) return null;
  const Back = chain ? ChapterLink : Link;
  return (
    <div className="end-strip">
      {back || how ? (
        <p className="chapter-end-links">
          {back ? <Back href={back.href} className="chapter-prev"><Arrow dir="left" /><span>{back.sr ? <span className="sr-only">{back.sr} </span> : null}{back.label}</span></Back> : null}
          {/* An internal page, so the plain arrow (↗ is for links that leave the site). */}
          {how ? <Link href={how} className="chapter-how">How we know<Arrow /></Link> : null}
        </p>
      ) : null}
      {feedback ? <PageFeedback /> : null}
    </div>
  );
}
