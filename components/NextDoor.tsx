import Arrow from './ui/Arrow';
import ChapterLink from './ChapterLink';
import IndexLineText, { IndexFigure } from './ui/IndexLine';
import { joinRanges } from './ui/keepTogether';
import { DistanceTag } from './tools/DistanceTag';
import type { ChapterReading, Next } from '@/lib/chapters';
import { toolRows } from '@/lib/index/rows';

/**
 * The way on from a tool, a course page, the runner search and the race report (December 22, 2026): one ruled row in the
 * index row's shape, the next page's name in the reading face, one line and an arrow. A research page's line is its
 * reading, the figure in ink; a tool's is what the tool does, the line it has on /tools (lib/index/rows.ts), so the pace
 * band, the predictor and the course chooser no longer close on one share of the planner's. The night card
 * (NextCard) is kept for the way from one research page to the next, where there is a sequence to follow.
 */
export default function NextDoor({ next, reading }: { next: Next; reading?: ChapterReading | null }) {
  const { page, chapter, opensChapter } = next;
  const tool = page.kind === 'tool' ? toolRows().find((row) => row.href === page.href) : undefined;
  const key = reading ? (reading.key ?? (opensChapter ? chapter.key : undefined)) : undefined;
  // The search is a door to a visitor's own race: its line says what it does. Its chapter's share (a sustained slowdown
  // among all finishes) stood under the split check's own share of another group and invited a false comparison.
  const line = tool ? <IndexLineText line={tool.line} /> : page.href === '/runners' ? 'Search recorded finishes by name, then read the race back.' : null;
  // A half reading (records linked by name) repeated as a link to its own page, as on the night card (verify-half).
  const isHalf = !line && !!reading && (opensChapter ? chapter.lead : page.nugget).startsWith('half.');
  return (
    <ChapterLink href={page.href} className="next-door" {...(isHalf ? { 'data-half-link': 'linked' } : {})}>
      <span className="next-door-title"><span className="sr-only">Next: </span>{page.title}</span>
      {line ? <span className="next-door-line">{line}</span>
        : reading ? <span className="next-door-line"><IndexFigure reading={reading} />{key ? <> {joinRanges(key)}</> : null}{isHalf ? <DistanceTag link={false} className="next-door-distance" /> : null}</span> : null}
      <Arrow />
    </ChapterLink>
  );
}
