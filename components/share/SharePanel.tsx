import { shareImages } from '@/lib/share-card';
import ShareRow from './ShareRow.client';

/**
 * Where a page is shared from (the site-ten spec, section 6): the share row alone. A course page
 * has it directly under its opening panel (at the page's foot until December 23, 2026). Until December 22, 2026 the page's share card stood over the row as a
 * picture, with a kicker and a note: a second, smaller copy of the reading the page had just shown. The card is still
 * the picture a link to the page carries (its og:image) and what "Save image" hands over (lib/share-card.ts;
 * scripts/build-chart-cards.cjs draws it). A page whose card is withdrawn with its reading, or that has no card, offers
 * Share and Copy link.
 */
export default function SharePanel({ path, title, label = 'Share' }: {
  /** The page's canonical path: its card is looked up by it. */
  path: string;
  /** The page's title, handed to the system share sheet. */
  title: string;
  /** The row's name for a screen reader ("Share this chart"). */
  label?: string;
}) {
  const images = shareImages(path);
  return (
    <section className="share" aria-label={label} data-share={images ? 'card' : 'link'}>
      <ShareRow title={title} image={images?.save ?? null} imageName={images?.name} />
    </section>
  );
}
