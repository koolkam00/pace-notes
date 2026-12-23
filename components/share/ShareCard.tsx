import type { ReactNode } from 'react';
import { joinRanges } from '@/components/ui/keepTogether';
import type { ShareCardModel } from '@/lib/share-card';
import { SHARE_HOST } from '@/lib/share-card';

/** A sentence with its one *…* span in italics (the card's figure already carries the orange). */
function sentence(text: string): ReactNode {
  return joinRanges(text).split(/(\*[^*]+\*)/).filter(Boolean).map((part, i) => (part.startsWith('*') && part.endsWith('*') && part.length > 2
    ? <em key={i}>{part.slice(1, -1)}</em> : <span key={i}>{part}</span>));
}

/** A figure with its "%" or "×" at half size, in the figure's weight and colour, as the pages set it (BigNumber). */
const signed = (big: string) => (/^[^%×]*\d[%×]$/.test(big) ? <>{big.slice(0, -1)}<span className="sc-f-sign">{big.slice(-1)}</span></> : big);

/**
 * A share card (the site-ten spec, section 6), on the night ground in both themes: the kicker (a course card: the race's name), the figure in the night
 * signal (a second one in ink), the serif sentence that completes it, the page's drawing, and a foot with the mark, the name and the page's
 * address. Only scripts/build-chart-cards.cjs renders it, at the image's own pixels (1200 × 630 wide, 1080 × 1350
 * tall, scripts/share/card.css); pages show the PNG. The drawing is laid out by the script once the words are set, so
 * it takes the room they leave.
 */
export default function ShareCard({ card, shape, art }: { card: ShareCardModel; shape: 'wide' | 'tall'; art?: ReactNode }) {
  const f = card.figure;
  return (
    <div className={`sc night is-${shape}${card.art ? '' : ' is-bare'}${card.name ? ' is-named' : ''}`} data-card={card.id}>
      <div className="sc-txt">
        {card.name ? <p className="sc-n">{card.name}</p> : <p className="sc-k">{card.kicker}</p>}
        <p className={`sc-f${f.words ? ' is-words' : ''}${card.second ? ' is-first' : ''}`}><span className="sc-f-big">{signed(f.big)}</span>{f.small ? <span className="sc-f-small">{f.small}</span> : null}</p>
        {card.second ? <p className="sc-f is-second"><span className="sc-f-big">{signed(card.second.big)}</span>{card.second.small ? <span className="sc-f-small">{card.second.small}</span> : null}</p> : null}
        <p className="sc-s">{sentence(card.sentence)}</p>
        {card.chips.length ? <p className="sc-chips">{card.chips.map((c) => <span key={c} className="sc-chip">{c}</span>)}</p> : null}
      </div>
      {card.art ? <div className={`sc-art is-${card.art.kind}`}>{art}</div> : null}
      <div className="sc-foot">
        <span className="sc-mark" aria-hidden="true"><i /><i /><i /></span>
        <b>Pace Notes</b>
        <span className="sc-url">{SHARE_HOST}{card.page}</span>
      </div>
    </div>
  );
}
