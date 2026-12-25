/**
 * One question and its answers as buttons, in one compact row (app/styles/components/feedback.css). A press answers it:
 * the answer given stays pressed and the rest go quiet. There is no text box, so nothing a visitor types is ever sent.
 * Asked at the end of a page (PageFeedback) and after a runner search that found nobody (components/runner/SearchResults.tsx).
 */
export default function Ask<T extends string>({ id, question, answers, given, onAnswer }: {
  id: string; question: string; answers: readonly (readonly [T, string])[]; given: T | undefined; onAnswer: (value: T) => void;
}) {
  return (
    <div className="page-feedback-row">
      <p className="page-feedback-label" id={id}>{question}</p>
      <div className="page-feedback-options" role="group" aria-labelledby={id}>
        {answers.map(([value, label]) => (
          <button key={value} type="button" aria-pressed={given === value} aria-disabled={given !== undefined} onClick={() => { if (given === undefined) onAnswer(value); }}>{label}</button>
        ))}
      </div>
    </div>
  );
}
