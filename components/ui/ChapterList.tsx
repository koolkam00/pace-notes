import type { BigNumberSize } from './BigNumber';
import { joinRanges } from '@/components/ui/keepTogether';
import MarkerBadge from './MarkerBadge';
import { IndexRowBody, indexRowClass } from './IndexRow';
import type { Glyph } from '@/lib/index/glyph';
import Arrow from './Arrow';
import ChapterLink from '@/components/ChapterLink';
import { DistanceTag } from '@/components/tools/DistanceTag';
import { CHAPTERS, chapterHref, livePages, partLabel, type Chapter, type ChapterPage, type ChapterReading, type PageKind, type ReadingOf } from '@/lib/chapters';

/**
 * How a row draws its reading's figure: pages pass components/ui/ReadingFigure (the units pair). It is a prop, not an
 * import, so the menu's compact list (app/layout.tsx, every page) carries no units island in its first-load JavaScript
 * (November 11, 2026: importing it here added about 130 B to every page).
 */
export type FigureOf = (props: { reading: ChapterReading; size: BigNumberSize }) => JSX.Element;
/** Readings come with the component that draws their figure; the compact list takes neither. */
type Readings = { readingOf?: undefined; Figure?: undefined } | { readingOf: ReadingOf; Figure: FigureOf };

/**
 * The chapters as a course line (the redesign spec, section 3.5): each chapter's marker on a dashed line, its title and
 * the pages it holds, in three parts. The reader's chapter is marked "You are here" (aria-current) from the page's own
 * path.
 *
 * Variants:
 * - compact: the menu and the chapters drawer. Marker, title and pages; no readings (a menu is for finding a page). The
 *   whole row links to the chapter's first page.
 * - full: the home guide. Adds the chapter's reading with its key, when `readingOf` resolves it, and the trailing
 *   arrow every other list of links on the site carries, so each row reads as a way in.
 * - expanded: the contents (/research). Each chapter is an index row (components/ui/IndexRow.tsx: marker, name, its
 *   reading as one line, a glyph of the reading's data), and its pages are the links under it, by title alone: one
 *   reading per chapter, so no figure shows twice. Keys are plain text (round 4: a term link in a row's key was a second
 *   tap target). Entries carry their ids (chapter-01 …) for /research#chapter-06. Three columns on a desktop.
 *
 * Every row has one template: the marker, the name (and on the home guide the pages it holds), the reading. No
 * "Chapter 01" kicker: the marker on the course line already says where in the race a chapter is.
 *
 * `PageList` is the contents filtered to one kind of page (/stories, /analyses): a plain list of pages in race order,
 * each with its chapter and reading.
 *
 * A server component: the rows are markup, and only the links (ChapterLink, for the goal and the units) hydrate.
 */
type Variant = 'compact' | 'full' | 'expanded';

const pagesOf = (chapter: Chapter) => [...chapter.pages.map((p) => p.href), ...(chapter.hub ? [chapter.hub.href] : []), ...(chapter.children ?? []), ...(chapter.also ?? []).map((a) => a.href)];

/** A key as plain text: the rows are links (or sit in a whole-row link), so a key never holds a second tap target; the
 *  page a row opens links the term in its own first screen. */
function KeyText({ text }: { text: string }) {
  return <>{joinRanges(text)}</>;
}

function Reading({ readingOf, Figure, id, fallbackKey, size, href }: { readingOf?: ReadingOf; Figure?: FigureOf; id: Chapter['lead']; fallbackKey?: string; size: 's' | 'm';
  /** The page the reading is from, when the reading itself links there (a half reading on the contents, below). */
  href?: string }) {
  const reading = readingOf?.(id);
  if (!reading || !Figure) return null;
  const key = reading.key ?? fallbackKey;
  const body = (
    <>
      <Figure reading={reading} size={size} />
      {key ? <span className="chapter-key"><KeyText text={key} /></span> : null}
      {/* A half reading compares a half with a later marathon: it says so where it is repeated (owner decision, November
          5, 2026), as plain words, since the row is already a link. */}
      {id.startsWith('half.') ? <DistanceTag link={false} className="chapter-distance" /> : null}
    </>
  );
  // A half reading (records linked by name) is shown only as a link to the page that carries its scope chip, as every
  // other place repeats it (spec section 9, `data-half-link`, checked by verify-half).
  if (href) return <ChapterLink href={href} className="chapter-reading chapter-reading-link" data-half-link="linked">{body}</ChapterLink>;
  return <span className="chapter-reading">{body}</span>;
}

/** A page's reading on one quiet line (/stories, /analyses): the figure, then its key ("47% of the field had not …"). */
function PageReading({ readingOf, Figure, page }: { readingOf?: ReadingOf; Figure?: FigureOf; page: ChapterPage }) {
  const reading = readingOf?.(page.nugget);
  if (!reading?.key || !Figure) return null;
  return (
    <span className={`page-reading${page.nugget.startsWith('half.') ? ' has-distance' : ''}`}>
      <Figure reading={reading} size="s" />
      <span className="page-reading-key"><KeyText text={reading.key} /></span>
      {page.nugget.startsWith('half.') ? <DistanceTag link={false} className="page-reading-distance" /> : null}
    </span>
  );
}

/**
 * A chapter's index row on the contents (the site-ten spec, section 5): its marker, its name, its lead reading as one
 * line (the figure in ink, then its key) and its glyph. The row links to the page the reading is from, so a half
 * reading (records linked by name) is a link to the page that carries its scope chip, with the distance label as plain
 * words inside it (`data-half-link`, checked by verify-half).
 */
function ExpandedRow({ chapter, readingOf, Figure, glyph }: { chapter: Chapter; readingOf?: ReadingOf; Figure?: FigureOf; glyph: Glyph | null }) {
  const reading = readingOf?.(chapter.lead);
  const half = chapter.lead.startsWith('half.');
  const key = reading ? reading.key ?? chapter.key : undefined;
  const href = livePages(chapter).find((p) => p.nugget === chapter.lead)?.href ?? chapterHref(chapter);
  return (
    <ChapterLink href={href} match={pagesOf(chapter)} className={indexRowClass({ lead: 'mat' })} {...(reading && half ? { 'data-half-link': 'linked' } : {})}>
      <IndexRowBody lead={<MarkerBadge marker={chapter.marker} />} title={chapter.title} heading="h2" glyph={reading ? glyph : null}
        line={reading && Figure ? <><Figure reading={reading} size="s" />{key ? <> <KeyText text={key} /></> : null}</> : chapter.subtitle}
        after={reading && half ? <DistanceTag link={false} className="chapter-distance" /> : null} />
    </ChapterLink>
  );
}

export default function ChapterList({ variant = 'full', readingOf, Figure, label = 'Chapters', className, extra = {}, glyphs }: Readings & {
  variant?: Variant; label?: string; className?: string;
  /** Expanded only: each chapter's glyph by chapter id (lib/index/rows.ts chapterGlyphs), drawn from its lead's data. */
  glyphs?: Record<string, Glyph | null>;
  /** Expanded only: plain links a chapter also holds (pages still in the sitemap that no chapter lists), by chapter id. */
  extra?: Record<string, { href: string; label: string }[]>;
}) {
  const parts = ([1, 2, 3] as const).map((part) => ({ part, chapters: CHAPTERS.filter((c) => c.part === part) }));
  const compact = variant === 'compact';
  return (
    <nav className={`chapter-list is-${variant}${className ? ` ${className}` : ''}`} aria-label={label}>
      {parts.map(({ part, chapters }) => (
        <div className="chapter-part" key={part}>
          <p className="chapter-part-label t-kicker">{partLabel(part)}</p>
          <ol className={variant === 'expanded' ? 'irows is-grid chapter-entries' : 'chapter-rows'}>
            {chapters.map((chapter) => variant === 'expanded' ? (
              <li className="chapter-entry" key={chapter.id} id={chapter.id}>
                <ExpandedRow chapter={chapter} readingOf={readingOf} Figure={Figure} glyph={glyphs?.[chapter.id] ?? null} />
                <ol className="chapter-pages">
                  {/* The chapter's hub (Every course) closes its list: a page of the chapter, outside its chain. */}
                  {[...livePages(chapter), ...(chapter.hub ? [chapter.hub] : [])].map((page) => (
                    <li key={page.href}>
                      <ChapterLink href={page.href} match={[page.href]} className="chapter-page-link">
                        <span className="chapter-page-title">{page.title}</span>
                        <Arrow className="chapter-page-go" />
                      </ChapterLink>
                    </li>
                  ))}
                  {(extra[chapter.id] ?? []).map((link) => (
                    <li key={link.href}>
                      <ChapterLink href={link.href} match={[link.href]} className="chapter-page-link">
                        <span className="chapter-page-title">{link.label}</span>
                        <Arrow className="chapter-page-go" />
                      </ChapterLink>
                    </li>
                  ))}
                </ol>
              </li>
            ) : (
              <li className="chapter-row" key={chapter.id}>
                <ChapterLink href={chapterHref(chapter)} match={pagesOf(chapter)} className="chapter-link"
                  {...(!compact && readingOf && chapter.lead.startsWith('half.') ? { 'data-half-link': 'linked' } : {})}>
                  <span className="chapter-mark"><MarkerBadge marker={chapter.marker} /></span>
                  <span className="chapter-text">
                    <span className="chapter-name">{chapter.title}</span>
                    <span className="chapter-sub">{chapter.subtitle}</span>
                  </span>
                  {compact ? null : <Reading readingOf={readingOf} Figure={Figure} id={chapter.lead} fallbackKey={chapter.key} size="s" />}
                  {compact ? null : <Arrow className="chapter-go" />}
                </ChapterLink>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </nav>
  );
}

/**
 * The contents filtered to one kind of page (and, with `prefix`, one section of the site), in race order (/stories,
 * /analyses): the pages grouped under their chapter's line (its marker and name, said once), each row the page's
 * title as its link, then its reading. The link covers the whole row from behind (its ::after), so the row is one tap
 * target; its key is plain text, never a second link.
 */
export function PageList({ kind, prefix, readingOf, Figure, label }: Readings & { kind: PageKind | PageKind[]; prefix?: string; label: string }) {
  const kinds = Array.isArray(kind) ? kind : [kind];
  const groups = CHAPTERS.map((chapter) => ({ chapter, pages: livePages(chapter).filter((p) => kinds.includes(p.kind) && (!prefix || p.href.startsWith(prefix))) })).filter((g) => g.pages.length);
  return (
    <nav className="page-list" aria-label={label}>
      <ol className="page-list-groups">
        {groups.map(({ chapter, pages }) => (
          <li key={chapter.id} className="page-list-group">
            <p className="page-list-chapter"><MarkerBadge marker={chapter.marker} /><span>{chapter.title}</span></p>
            <ol className="page-list-rows">
              {pages.map((page) => (
                <li key={page.href} className="page-list-row" {...(readingOf && page.nugget.startsWith('half.') ? { 'data-half-link': 'linked' } : {})}>
                  <ChapterLink href={page.href} className="page-list-link"><span className="page-list-title">{page.title}</span></ChapterLink>
                  <PageReading readingOf={readingOf} Figure={Figure} page={page} />
                  <Arrow className="page-list-go" />
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ol>
    </nav>
  );
}
