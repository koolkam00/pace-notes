import Arrow from '@/components/ui/Arrow';
import EndStrip from '@/components/EndStrip';
import { UnitLink as Link } from '@/components/UnitsProvider';
import { CHAPTERS, chapterLine } from '@/lib/chapters';
import { settledReadingOf } from '@/lib/nuggets';
import { countWord } from '@/lib/nuggets/format';
import { STORIES, storyHref, storyPublished } from '@/lib/stories';
import HalfNext from './HalfNext';

/** The story /half hands on to: the half and the marathon after it, chapter 11's opener. */
const NEXT_SLUG = 'half-to-full';

/**
 * /half's closing stack, in a phone screen as a chapter end is: the way on to the race list, then the order every page
 * ends in: one night card to the half-to-full story (its reading, once the half data has it published), the way back to
 * the contents, "Was this useful?". Its methods are the foot of the page's tables. The half's tools are under the
 * opening chart (HalfTools).
 */
export default function HalfEnd() {
  const story = STORIES.find((s) => s.slug === NEXT_SLUG);
  const href = story ? storyHref(story) : null;
  const page = href ? CHAPTERS.flatMap((c) => c.pages).find((p) => p.href === href) : undefined;
  const chapter = href ? CHAPTERS.find((c) => c.pages.some((p) => p.href === href)) : undefined;
  const reading = story && page && storyPublished(story) ? settledReadingOf(page.nugget) : null;
  return (
    <div className="chapter-end half-end" data-track-section="related">
      {/* The way on to the race list: a door as the methods line over it is, its name and what it holds (December 23,
          2026: the sentence before the link said the link's words twice). */}
      <p className="values-how is-door half-races-door"><Link href="/half/races" className="values-how-link"><span>Half marathon races<small>Every race, year by year</small></span><Arrow /></Link></p>
      {story && href && page && storyPublished(story) ? (
        <nav className="chapter-next half-pagination" aria-label="Next page">
          {/* The kicker names the chapter the story opens and the title is the story's name in the chain, so the card
              never names one page twice (review, October 30, 2026: the story's title over its chain name read as the
              same words twice since the H1 fell back to the title). */}
          <HalfNext href={href} kicker={chapter ? chapterLine(chapter) : 'Next'} title={page.short}
            reading={reading ? { ...reading, key: reading.key ?? chapter?.key } : null} />
        </nav>
      ) : null}
      <EndStrip back={{ href: '/research', label: `All ${countWord(CHAPTERS.length)} chapters` }} />
    </div>
  );
}
