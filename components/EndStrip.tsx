import type { ReactNode } from 'react';
import Arrow from './ui/Arrow';
import ChapterLink from './ChapterLink';
import PageFeedback from './PageFeedback';
import { UnitLink as Link } from './UnitsProvider';

/**
 * The last strip of every page that asks "Was this useful?" (December 22, 2026: one component, where the row had stood
 * at the left on some pages, at the right on the planner, and over 60 to 130 px of paper): a rule across the page's
 * column, the way back at the left and the question at the right; on a phone the question goes under it. "How we know"
 * is the footer's, on every page (it stood here on some pages and not on others until December 22, 2026). The gap to the footer is the footer's own
 * (footer.css), so no page adds padding under it. Styles: app/styles/components/next-card.css.
 */
export default function EndStrip({ back, chain = false, feedback = true }: {
  back?: { href: string; label: ReactNode; /** What a screen reader hears first. */ sr?: string } | null;
  /** The way back is a page of the race, so the reader's goal follows it (ChapterLink). */
  chain?: boolean;
  feedback?: boolean;
}) {
  if (!back && !feedback) return null;
  const Back = chain ? ChapterLink : Link;
  return (
    <div className="end-strip">
      {back ? (
        <p className="chapter-end-links">
          <Back href={back.href} className="chapter-prev"><Arrow dir="left" /><span>{back.sr ? <span className="sr-only">{back.sr} </span> : null}{back.label}</span></Back>
        </p>
      ) : null}
      {feedback ? <PageFeedback /> : null}
    </div>
  );
}
