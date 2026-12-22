import { shareImages } from '@/lib/share-card';
import ShareRow from './ShareRow.client';

/**
 * The end of a page that can leave the site (the site-ten spec, section 6): the picture a link to the page shows in a
 * message, the share row, and one line saying what the picture is. The picture is the page's share card
 * (lib/share-card.ts; scripts/build-chart-cards.cjs draws it); a page whose card is withdrawn with its reading, or
 * that has no card (a course page that lists its editions, a tool with typed values), shows the row alone, with Share
 * and Copy link. "Save image" hands over the tall card, which the page does not show, so the note says so (December 19,
 * 2026: a review found the saved picture differed from the one shown, unannounced). With `card={false}` the panel is one
 * row, the kicker and the verbs, and the picture appears only when the reader saves it: a course page, whose card repeats
 * the hero above it (December 22, 2026, review round 2).
 */
export default function SharePanel({ path, title, label = 'Share', card = true }: {
  /** The page's canonical path: its card is looked up by it. */
  path: string;
  /** The page's title, handed to the system share sheet. */
  title: string;
  /** The kicker over the panel ("Share this chart"). */
  label?: string;
  /** Show the picture and the line about it over the row. */
  card?: boolean;
}) {
  const images = shareImages(path);
  const shown = card && !!images;
  return (
    <section className={`share${shown ? '' : ' is-plain'}`} aria-label={label} data-share={images ? 'card' : 'link'}>
      <p className="t-kicker share-kicker">{label}</p>
      {shown ? <img className="share-card" src={images.preview} width={1200} height={630} alt={images.alt} loading="lazy" decoding="async" /> : null}
      <ShareRow title={title} image={images?.save ?? null} imageName={images?.name} />
      {shown ? <p className="share-note">The picture is what a link to this page shows in a message.{images.portrait ? ' Save image saves a taller one, for a story or a post.' : ''}</p> : null}
    </section>
  );
}
