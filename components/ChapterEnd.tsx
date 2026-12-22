import EndStrip from './EndStrip';
import NextCard, { FinishCard } from './NextCard';
import NextDoor from './NextDoor';
import PageFeedback from './PageFeedback';
import { CHAPTERS, nextOf, placeOf, prevOf, type ReadingOf } from '@/lib/chapters';
import { countWord } from '@/lib/nuggets/format';

/** The pages read one after another: between them the way on is the night card. Every other page's is a ruled row. */
const RESEARCH = ['story', 'analysis', 'explainer'];

/**
 * The closing stack of every page in the race (the redesign spec, section 2.6, cut under section 00), in one phone
 * screen and in one order: the way on, then one ruled strip (EndStrip) with the way back at the left and "Was this
 * useful?" at the right. The way on is the night next card on a research page (a story, an analysis, /slowdown), and one
 * ruled row (NextDoor) on a tool, a course page, the runner search and the race report (December 22, 2026: the night
 * card closed nearly every page and outweighed a tool's own answer). One way forward and one way back: a chapter's
 * off-chain pages are listed in the contents and the menu, not here. Nobody is dropped at a footer. The page's methods
 * are not in the stack: a page with measured figures ends its tables on "How these were measured", and the footer
 * carries "How we know" on every page.
 *
 * - `readingOf` resolves the next page's reading (lib/nuggets); without it the card shows no figure.
 * - `variant`: the card sits in nav.analysis-pagination on analyses (S2 and S3 follow `.analysis-pagination a`) and in
 *   nav.story-pagination elsewhere.
 * - `track` (default true) marks the stack as the page's `related` section; a course page renders it inside its own
 *   #other-courses section with `track={false}`, so the page keeps one. `feedback={false}` leaves PageFeedback to a
 *   page that places its own.
 */
export default function ChapterEnd({ path, readingOf, variant = 'story', track = true, feedback = true, back: backTo, card = true }: {
  path: string; readingOf?: ReadingOf; variant?: 'story' | 'analysis'; track?: boolean; feedback?: boolean;
  /** Where the way back goes, when it is not the page before in the race (a tool goes back to every tool). */
  back?: { href: string; label: string };
  /** Leave the next card out (a course page with no figures: its way on is its own door back to the courses). */
  card?: boolean;
}) {
  const place = placeOf(path);
  if (!place) return feedback ? <PageFeedback /> : null;
  const next = nextOf(path);
  // One way forward, one way back: a page whose way back is also its next card (the planner's off-chain tools) keeps the card only.
  const back = prevOf(path);
  // A research page goes back to the contents, named for what it is on every page ("All twelve chapters", counted from the
  // registry; December 22, 2026: the page before's short name, "Round numbers", said neither that it was the way back
  // nor what it led to).
  const research = 'page' in place && RESEARCH.includes(place.page.kind);
  const prev = backTo ?? (research ? { href: '/research', label: `All ${countWord(CHAPTERS.length)} chapters` } : back && !(next && back.href === next.page.href) ? { href: back.href, label: back.short } : null);
  const reading = next && readingOf ? readingOf(next.opensChapter ? next.chapter.lead : next.page.nugget) : null;
  const door = !!next && !research;
  return (
    <div className="chapter-end" {...(track ? { 'data-track-section': 'related' } : {})}>
      {card ? (
        <nav className={`chapter-next ${variant}-pagination`} aria-label={next ? 'Next page' : 'Finish'}>
          {next ? (door ? <NextDoor next={next} reading={reading} /> : <NextCard next={next} reading={reading} />) : <FinishCard />}
        </nav>
      ) : null}
      <EndStrip back={prev ? { href: prev.href, label: prev.label, ...(backTo ? {} : { sr: research ? 'Back:' : 'Previous:' }) } : null} chain feedback={feedback} />
    </div>
  );
}
