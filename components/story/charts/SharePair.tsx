import type { CSSProperties } from 'react';
import BigNumber from '@/components/ui/BigNumber';

/**
 * Two shares as the opener itself: each large figure with its name and its bar, on a track that stands for all of them
 * (100%), so a value is said once and seen once (December 31, 2026: the who-holds-pace opener printed 21% and 45% as
 * figures and again at the ends of two bars under them). HTML, exact proportions.
 */
export type SharePairRow = { id: string; label: string; share: number; value: string; sr: string; tone: 'ink' | 'signal' };

export default function SharePair({ rows }: { rows: [SharePairRow, SharePairRow] }) {
  return (
    <div className="share-pair">
      {rows.map((r) => (
        <div key={r.id} className="share-pair-row">
          <p className="share-pair-figure"><BigNumber value={r.value} unit="%" size="l" sr={r.sr} /><span className="share-pair-name" aria-hidden="true">{r.label}</span></p>
          <span className="share-pair-track" aria-hidden="true"><i className={`is-${r.tone}`} style={{ '--f': r.share.toFixed(4) } as CSSProperties} /></span>
        </div>
      ))}
    </div>
  );
}
