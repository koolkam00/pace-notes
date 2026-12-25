import type { ReactNode } from 'react';
import Arrow from './ui/Arrow';
import PageFeedback, { type Question } from './PageFeedback';
import { UnitLink as Link } from './UnitsProvider';

/**
 * The last strip of every page that asks "Was this useful?" (December 22, 2026: one component, where the row had stood
 * at the left on some pages, at the right on the planner, and over 60 to 130 px of paper): a rule across the page's
 * column, the way back at the left (always the page's parent, December 22, 2026) and the question at the right; on a phone the question goes under it. "How we know"
 * is the footer's, on every page (it stood here on some pages and not on others until December 22, 2026). The gap to the footer is the footer's own
 * (footer.css), so no page adds padding under it. Styles: app/styles/components/next-card.css.
 * The home page and the lists end on it too since December 25, 2026, with `question="found"` ("Did you find what you came for?").
 */
export default function EndStrip({ back, feedback = true, question }: {
  back?: { href: string; label: ReactNode } | null;
  feedback?: boolean;
  question?: Question;
}) {
  if (!back && !feedback) return null;
  return (
    <div className="end-strip">
      {back ? (
        <p className="chapter-end-links">
          <Link href={back.href} className="chapter-prev"><Arrow dir="left" /><span>{back.label}</span></Link>
        </p>
      ) : null}
      {feedback ? <PageFeedback question={question} /> : null}
    </div>
  );
}
