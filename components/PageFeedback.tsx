'use client';

import { usePathname } from 'next/navigation';
import { useId, useState } from 'react';
import Ask from '@/components/Ask';
import { UnitLink as Link } from '@/components/UnitsProvider';
import { trackAnalytics } from '@/lib/analytics';
import type { AnalyticsEvents } from '@/lib/analytics-policy';

type Answer = AnalyticsEvents['page_feedback']['answer'];
type Reason = AnalyticsEvents['page_feedback_reason']['reason'];
export type Question = AnalyticsEvents['page_feedback']['question'];
const ANSWERS: readonly [Answer, string][] = [['yes', 'Yes'], ['no', 'No']];
/**
 * A page to read or use asks whether it was useful. The home page and the lists (Doors), which people pass through, ask
 * whether they had what the visitor came for (December 25, 2026). Each has its own follow-up to a No, and four fixed answers.
 */
const QUESTIONS: Record<Question, { ask: string; why: string; reasons: readonly [Reason, string][] }> = {
  useful: { ask: 'Was this useful?', why: 'What was the problem?',
    reasons: [['hard_to_follow', 'Hard to follow'], ['not_what_i_needed', 'Not what I needed'], ['numbers_look_wrong', 'The numbers look wrong'], ['something_broke', 'Something didn’t work']] },
  found: { ask: 'Did you find what you came for?', why: 'What were you looking for?',
    reasons: [['race_missing', 'A race'], ['runner_missing', 'A runner'], ['tool_missing', 'A tool'], ['something_else', 'Something else']] },
};

/**
 * The question at the end of a page: Yes or No and, after No, four fixed reasons, then a way to say more by email, which
 * names this page in the draft (components/AnalysisRequest.tsx). There is no text box, so nothing a visitor types is ever sent. At most one answer per page view, held only in the page's memory
 * and kept by page: a page restored from the back/forward cache is a new page view of a page already answered, so a
 * visitor who comes Back sees their answer and is not asked again.
 */
export default function PageFeedback({ className = '', question = 'useful' }: { className?: string; question?: Question }) {
  const pathname = usePathname();
  const id = useId();
  const [given, setGiven] = useState<{ page: string; answer: Answer; reason?: Reason } | null>(null);
  // A new page (a client-side navigation can keep this component mounted) starts unanswered.
  const current = given?.page === pathname ? given : null;
  const { ask, why, reasons } = QUESTIONS[question];
  const answer = (value: Answer) => {
    setGiven({ page: pathname, answer: value });
    trackAnalytics('page_feedback', { answer: value, question });
  };
  const explain = (reason: Reason) => {
    setGiven({ page: pathname, answer: 'no', reason });
    trackAnalytics('page_feedback_reason', { reason });
  };
  return (
    <aside className={`page-feedback no-print ${className}`.trim()} aria-label="Feedback on this page">
      <Ask id={id + 'q'} question={ask} answers={ANSWERS} given={current?.answer} onAnswer={answer} />
      {current?.answer === 'no' ? <Ask id={id + 'r'} question={why} answers={reasons} given={current.reason} onAnswer={explain} /> : null}
      <p className="page-feedback-thanks" role="status">
        {current?.answer === 'yes' || current?.reason ? 'Thank you. That helps us improve the site.' : ''}
        {current?.reason ? <>{' '}<Link href={`/request-analysis?about=${pathname}`}>Tell Andrew more</Link></> : null}
      </p>
    </aside>
  );
}
