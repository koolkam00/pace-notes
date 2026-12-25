'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { copyLink } from '@/lib/share';
import { useEarlyEntry } from './useEarlyEntry';

const recipient = 'andrew.kam00@gmail.com';
const SITE = 'https://splithappens.run';
// Two ways in: a question for the data, and a word about a page, from a reader who has just said it was no use or that a
// race is missing (`?about=/tools/plan`, the page they were on; components/PageFeedback.tsx, components/runner/SearchResults.tsx).
const WORDS = {
  idea: {
    title: 'What should we look at next?', dek: 'Have a marathon question the data might answer? Send it to Andrew. Each idea needs enough reliable data to answer well, so not every one becomes a page.',
    ask: 'What would you like to understand?', hint: 'For example: do runners slow down differently on warmer race days?',
    more: 'For example: the runners, races or comparison you have in mind.', missing: 'Add the question you would like us to explore.', subject: 'Pace Notes — analysis request',
  },
  page: {
    title: 'Tell Andrew more', dek: 'What was missing, wrong or hard to follow? A sentence is enough.',
    ask: 'What should Andrew know?', hint: 'For example: the race and year you looked for, or the number that looked wrong.',
    more: 'For example: the time you chose, or the phone or computer you used.', missing: 'Add what Andrew should know.', subject: 'Pace Notes — about a page',
  },
};
/** The page named in the address: a path of this site and nothing else, since it is written into the draft. */
const pageNamed = (about: string | null) => /^\/[a-z0-9/-]{0,80}$/.exec(about ?? '')?.[0] ?? null;
// Read before the first paint of a page opened from another; the server, which paints nothing, has no such effect.
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;
/**
 * Reads that name on arrival and again whenever the address changes: the footer's own link here leaves this page up, and
 * must not leave the other page's name in the draft. On its own because the server does not know the address.
 */
function PageNamed({ tell }: { tell: (page: string | null) => void }) {
  const about = useSearchParams().get('about');
  useBeforePaint(() => { tell(pageNamed(about)); }, [about, tell]);
  return null;
}

export default function AnalysisRequest() {
  const [page, setPage] = useState<string | null>(null);
  const words = WORDS[page === null ? 'idea' : 'page'], subject = words.subject;
  const [question, setQuestion] = useState('');
  const [details, setDetails] = useState('');
  const questionBox = useRef<HTMLTextAreaElement>(null), detailsBox = useRef<HTMLTextAreaElement>(null);
  useEarlyEntry(questionBox, question, setQuestion);
  useEarlyEntry(detailsBox, details, setDetails);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const message = `${page === null ? 'Analysis idea\n' : `About ${SITE}${page}\n\n`}${question.trim()}${details.trim() ? `\n\nMore context\n${details.trim()}` : ''}\n\nSent from Pace Notes\n${SITE}/request-analysis`;
  const mailto = `mailto:${recipient}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
  const gmail = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(recipient)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;

  function prepareEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!question.trim()) {
      setError(words.missing);
      document.getElementById('analysis-question')?.focus();
      return;
    }
    setError('');
    setStatus('Finish sending in your email app. If it did not open, use Gmail or copy your message below.');
    window.location.href = mailto;
  }

  async function copyRequest() {
    const copied = await copyLink(`To: ${recipient}\nSubject: ${subject}\n\n${message}`);
    setStatus(copied ? 'Copied. Paste it into an email to Andrew and send it when you are ready.' : `Copy what you wrote above and email it to ${recipient}.`);
  }

  return <>
    <Suspense fallback={null}><PageNamed tell={setPage} /></Suspense>
    <header className="info-hero">
      <h1 className="t-title">{words.title}</h1>
      <p className="info-dek">{words.dek}</p>
    </header>
    <div className="info-body analysis-request">
    <form className="request-form" action={`mailto:${recipient}`} method="post" encType="text/plain" onSubmit={prepareEmail}>
      <div className="request-field">
        <label className="field-label" htmlFor="analysis-question">{words.ask}</label>
        <textarea id="analysis-question" ref={questionBox} name="Question" rows={3} required maxLength={160} value={question} aria-describedby="question-hint" aria-invalid={error ? true : undefined} onChange={event => { setQuestion(event.target.value); setError(''); setStatus(''); }} />
        <p className="request-hint" id="question-hint">{words.hint}</p>
      </div>
      <div className="request-field">
        <label className="field-label" htmlFor="analysis-details">A little more context <span>(optional)</span></label>
        <textarea id="analysis-details" ref={detailsBox} name="Context" rows={4} maxLength={1000} value={details} aria-describedby="details-hint" onChange={event => { setDetails(event.target.value); setStatus(''); }} />
        <p className="request-hint" id="details-hint">{words.more}</p>
      </div>
      {error && <p className="request-error" role="alert">{error}</p>}
      <button className="btn btn-primary" type="submit"><span>Open email draft</span></button>
      <p className="request-note">It opens your email app with what you wrote. Review it and press Send to email Andrew. Nothing is sent from this page.</p>
    </form>
    {status && <p className="request-status" role="status">{status}</p>}
    <div className="request-other">
      <span>Prefer another way?</span>
      {question.trim() && <><a href={gmail} target="_blank" rel="noopener noreferrer">Open the draft in Gmail</a><button type="button" onClick={() => void copyRequest()}>Copy the message</button></>}
      <a href={`mailto:${recipient}?subject=${encodeURIComponent(subject)}`}>{recipient}</a>
    </div>
    </div>
  </>;
}
