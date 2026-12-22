import EndStrip from './EndStrip';
import NextCard, { FinishCard } from './NextCard';
import NextDoor from './NextDoor';
import PageFeedback from './PageFeedback';
import { howWeKnowOf, nextOf, placeOf, prevOf, type ReadingOf } from '@/lib/chapters';

/** The pages read one after another: between them the way on is the night card. Every other page's is a ruled row. */
const RESEARCH = ['story', 'analysis', 'explainer'];

/**
 * The closing stack of every page in the race (the redesign spec, section 2.6, cut under section 00), in one phone
 * screen: the way on, then one ruled strip (EndStrip) with "← previous" and "How we know" at the left and "Was this
 * useful?" at the right. The way on is the night next card on a research page (a story, an analysis, /slowdown), and one
 * ruled row (NextDoor) on a tool, a course page, the runner search and the race report (December 22, 2026: the night
 * card closed nearly every page and outweighed a tool's own answer). One way forward and one way back: a chapter's off-chain pages are listed in the contents and the
 * menu, not here. Nobody is dropped at a footer. One way to the page's methods per screen (round 6): where the row
 * carries "How we know", the footer's own link to /methodology stays too (the same four links on every page); a story keeps its methods at
 * the foot of its "All numbers" (`how={false}` here), so its row is the way back alone.
 *
 * - `readingOf` resolves the next page's reading (lib/nuggets); without it the card shows no figure.
 * - `variant`: the card sits in nav.analysis-pagination on analyses (S2 and S3 follow `.analysis-pagination a`) and in
 *   nav.story-pagination elsewhere.
 * - `track` (default true) marks the stack as the page's `related` section; a course page renders it inside its own
 *   #other-courses section with `track={false}`, so the page keeps one. `feedback={false}` leaves PageFeedback to a
 *   page that places its own. `how={false}` leaves the methods link to the page's "All numbers" (AllNumbers `how`).
 */
export default function ChapterEnd({ path, readingOf, variant = 'story', track = true, feedback = true, how: withHow = true, card = true }: {
  path: string; readingOf?: ReadingOf; variant?: 'story' | 'analysis'; track?: boolean; feedback?: boolean; how?: boolean;
  /** Leave the next card out (a course page with no figures: its way on is its own door back to the courses). */
  card?: boolean;
}) {
  const place = placeOf(path);
  if (!place) return feedback ? <PageFeedback /> : null;
  const next = nextOf(path), how = withHow ? howWeKnowOf(path) : null;
  // One way forward, one way back: a page whose way back is also its next card (the planner's off-chain tools) keeps the card only.
  const back = prevOf(path);
  const prev = back && next && back.href === next.page.href ? null : back;
  const reading = next && readingOf ? readingOf(next.opensChapter ? next.chapter.lead : next.page.nugget) : null;
  const door = !!next && !('page' in place && RESEARCH.includes(place.page.kind));
  return (
    <div className={`chapter-end${card && door ? ' has-door' : ''}`} {...(track ? { 'data-track-section': 'related' } : {})}>
      {card ? (
        <nav className={`chapter-next ${variant}-pagination`} aria-label={next ? 'Next page' : 'Finish'}>
          {next ? (door ? <NextDoor next={next} reading={reading} /> : <NextCard next={next} reading={reading} />) : <FinishCard />}
        </nav>
      ) : null}
      <EndStrip back={prev ? { href: prev.href, label: prev.short, sr: 'Previous:' } : null} chain how={how} feedback={feedback} />
    </div>
  );
}
