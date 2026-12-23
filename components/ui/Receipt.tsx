import type { ReactNode } from 'react';
import BigNumber from './BigNumber';
import { withEm } from './withEm';

/**
 * The race receipt, an analysis's answer that adds up: the result as the opener's figure with what it counts under it,
 * and beside it (under it on a phone) at most four lines, each a label, a key and a value, a bar where a line is a part
 * of the whole (`part`), and an optional total. On paper, laid out as a story's opener (December 23, 2026: it was a night
 * card with the result last, a second design beside the stories'). No paragraph inside, and the page does not repeat
 * these values in prose. Direction is carried by the words; the figure is ink, as every opener's.
 *
 * `goal` sits under it: the goal line ("For your goal 4:00: …") with its Change button. It lives inside the page's
 * masked .analysis-layout. When a guard fails, pass `result.fallback` (a neutral "Finished 5:00 behind").
 */
export type ReceiptLine = { label: string; key?: string; value: string; sr?: string;
  /** The line's share of the widest one (0 to 1), drawn as a bar under it; `signal`: the part the sentence is about. */
  part?: number; signal?: boolean };

type Props = {
  kicker?: string;
  lines: ReceiptLine[];
  result: { label: string; value: string; sr: string; fallback?: string };
  extra?: { label: string; key?: string; value: string; sr?: string };
  footer?: string;
  goal?: ReactNode;
  className?: string;
};

/** The result takes the large figure up to ten glyphs ("5:00 behind") and steps down beyond, so it never leaves the card.
 *  From seven glyphs it is also marked long: where the result sits in a column beside the lines (an analysis answer from
 *  900 px), a long one takes a smaller size there. */
const glyphs = (value: string) => Array.from(value.replace(/\s+/g, '')).length;

export default function Receipt({ kicker, lines, result, extra, footer, goal, className }: Props) {
  const shown = lines.slice(0, 4);
  return (
    <div className={`receipt-wrap${className ? ` ${className}` : ''}`}>
      <div className="receipt">
        <div className={`receipt-result${glyphs(result.value) >= 7 ? ' is-long' : ''}`}>
          {result.fallback
            ? <span className="receipt-result-fallback t-sentence">{result.fallback}</span>
            : <BigNumber value={result.value} sr={result.sr} size={glyphs(result.value) > 10 ? 'm' : 'l'} />}
          <p className="receipt-result-label reading-unit-line">{result.label}</p>
        </div>
        <div className="receipt-side">
          {kicker ? <p className="receipt-kicker frame-axis-title">{kicker}</p> : null}
          <dl className="receipt-lines">
            {shown.map((line) => (
              <div className="receipt-line" key={line.label}>
                <dt>{line.label}{line.key ? <span className="receipt-key">{line.key}</span> : null}</dt>
                <dd>{line.sr ? <><span aria-hidden="true">{line.value}</span><span className="sr-only">{line.sr}</span></> : line.value}</dd>
                {line.part !== undefined ? <dd className="receipt-part" aria-hidden="true"><i className={line.signal ? 'is-signal' : undefined} style={{ width: `${Math.max(0, Math.min(1, line.part)) * 100}%` }} /></dd> : null}
              </div>
            ))}
            {extra ? (
              <div className="receipt-line is-total">
                <dt>{extra.label}{extra.key ? <span className="receipt-key">{extra.key}</span> : null}</dt>
                <dd>{extra.sr ? <><span aria-hidden="true">{extra.value}</span><span className="sr-only">{extra.sr}</span></> : extra.value}</dd>
              </div>
            ) : null}
          </dl>
          {footer ? <p className="receipt-foot">{footer}</p> : null}
        </div>
      </div>
      {goal ? <p className="receipt-goal">{typeof goal === 'string' ? withEm(goal) : goal}</p> : null}
    </div>
  );
}
