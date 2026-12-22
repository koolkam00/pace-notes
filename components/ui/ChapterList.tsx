import type { BigNumberSize } from './BigNumber';
import { joinRanges } from '@/components/ui/keepTogether';
import MarkerBadge from './MarkerBadge';
import { IndexRowBody, indexRowClass } from './IndexRow';
import type { Glyph } from '@/lib/index/glyph';
import type { IndexLine } from '@/lib/index/rows';
import Arrow from './Arrow';
import ChapterLink from '@/components/ChapterLink';
import { DistanceTag } from '@/components/tools/DistanceTag';
import { CHAPTERS, chapterHref, livePages, PARTS, partLabel, type Chapter, type ChapterPage, type ChapterReading, type PageKind, type ReadingOf } from '@/lib/chapters';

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
 *   reading as one line, a glyph of the reading's data), and its other pages stand under it after a quiet "Also", a line
 *   each, with no rule and no arrow (December 22, 2026: arrows are for the doors at the foot alone). One reading per chapter, so no figure shows twice, and
 *   the page the row itself opens is not listed again under it. Its three parts are the page's headings. Keys are plain
 *   text (round 4: a term link in a row's key was a second tap target). Entries carry their ids (chapter-01 …) for
 *   /research#chapter-06. Two columns on a desktop, so the parts of six, four and two chapters all fill.
 *
 * Every row has one template: the marker, the name (and on the home guide the pages it holds), the reading. No
 * "Chapter 01" kicker: the marker on the course line already says where in the race a chapter is.
 *
 * `PageList` is the contents filtered to one kind of page (/stories, /analyses): the pages in race order, each an index
 * row with its chapter's marker and its reading, under the same three parts.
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

/**
 * A chapter's index row on the contents (the site-ten spec, section 5): its marker, its name, its lead reading as one
 * line (the figure in ink, then its key) and its glyph. The row links to the page the reading is from, so a half
 * reading (records linked by name) is a link to the page that carries its scope chip, with the distance label as plain
 * words inside it (`data-half-link`, checked by verify-half).
 */
/** The page a chapter's row opens: the one its lead reading is from. */
const rowHref = (chapter: Chapter) => livePages(chapter).find((p) => p.nugget === chapter.lead)?.href ?? chapterHref(chapter);

function ExpandedRow({ chapter, readingOf, Figure, glyph, line }: { chapter: Chapter; readingOf?: ReadingOf; Figure?: FigureOf; glyph: Glyph | null;
  /** The reading as a line of its own (lib/index/rows.ts chapterLine), where its figure is two numbers. */
  line?: IndexLine | null }) {
  const reading = readingOf?.(chapter.lead);
  const half = chapter.lead.startsWith('half.');
  const key = reading ? reading.key ?? chapter.key : undefined;
  return (
    <ChapterLink href={rowHref(chapter)} match={pagesOf(chapter)} className={indexRowClass({ lead: 'mat', wide: true })} {...(reading && half ? { 'data-half-link': 'linked' } : {})}>
      <IndexRowBody lead={<MarkerBadge marker={chapter.marker} />} title={chapter.title} heading="h3" glyph={reading ? glyph : null}
        line={reading && line ? line.map((part, i) => (typeof part === 'string' ? <KeyText key={i} text={part} /> : <b key={i} className="irow-figure">{part.b}</b>))
          : reading && Figure ? <><Figure reading={reading} size="s" />{key ? <> <KeyText text={key} /></> : null}</> : chapter.subtitle}
        after={reading && half ? <DistanceTag link={false} className="chapter-distance" /> : null} />
    </ChapterLink>
  );
}

/** The third part's heading on the contents: PARTS names it "Your race", which is also its first chapter's title. */
const PART_THREE = 'For your race';

/** A part's heading in a list of rows (the contents, /stories, /analyses). */
const partHeading = (part: 1 | 2 | 3) => (part === 3 ? PART_THREE : PARTS[part]);

/** A chapter's other pages: "Also", then each link on a line of its own (December 22, 2026: they were one wrapping line
 *  with commas, and a comma stood alone where it broke). */
function AlsoIn({ links }: { links: { href: string; label: string }[] }) {
  if (!links.length) return null;
  return (
    <div className="chapter-also">
      <span className="chapter-also-label">Also</span>
      <ul>
        {links.map((link) => <li key={link.href}><ChapterLink href={link.href} match={[link.href]} className="chapter-page-link">{link.label}</ChapterLink></li>)}
      </ul>
    </div>
  );
}

export default function ChapterList({ variant = 'full', readingOf, Figure, label = 'Chapters', className, extra = {}, glyphs, lines }: Readings & {
  variant?: Variant; label?: string; className?: string;
  /** Expanded only: each chapter's glyph by chapter id (lib/index/rows.ts chapterGlyphs), drawn from its lead's data. */
  glyphs?: Record<string, Glyph | null>;
  /** Expanded only: a chapter's reading as a line of its own, by chapter id (lib/index/rows.ts chapterLines). */
  lines?: Record<string, IndexLine | null>;
  /** Expanded only: plain links a chapter also holds (pages still in the sitemap that no chapter lists), by chapter id. */
  extra?: Record<string, { href: string; label: string }[]>;
}) {
  const parts = ([1, 2, 3] as const).map((part) => ({ part, chapters: CHAPTERS.filter((c) => c.part === part) }));
  const compact = variant === 'compact';
  return (
    <nav className={`chapter-list is-${variant}${className ? ` ${className}` : ''}`} aria-label={label}>
      {parts.map(({ part, chapters }) => (
        <div className="chapter-part" key={part}>
          {variant === 'expanded' ? <h2 className="index-group-title">{partHeading(part)}</h2> : <p className="chapter-part-label t-kicker">{partLabel(part)}</p>}
          <ol className={variant === 'expanded' ? 'irows is-grid is-two chapter-entries' : 'chapter-rows'}>
            {chapters.map((chapter) => variant === 'expanded' ? (
              <li className="chapter-entry" key={chapter.id} id={chapter.id}>
                <ExpandedRow chapter={chapter} readingOf={readingOf} Figure={Figure} glyph={glyphs?.[chapter.id] ?? null} line={lines?.[chapter.id]} />
                <AlsoIn links={[
                  // The chapter's hub (Every course) closes its line: a page of the chapter, outside its chain.
                  ...[...livePages(chapter), ...(chapter.hub ? [chapter.hub] : [])].filter((page) => page.href !== rowHref(chapter)).map((page) => ({ href: page.href, label: page.title })),
                  ...(extra[chapter.id] ?? []),
                ]} />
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
 * /analyses): each page an index row (components/ui/IndexRow.tsx, as on /research and /tools, since December 19, 2026),
 * its chapter's marker as the lead, its title, and its reading as one line with the figure in ink, under the contents'
 * three part headings and in its two columns (December 22, 2026: fifteen rows of words in three columns read as a wall).
 * `glyphOf` draws each reading (the stories); without it (the analyses) the rows are words alone, never some drawn and
 * some not. The whole row is the link; its key is plain text, never a second link. They read across, in race order.
 */
export function PageList({ kind, prefix, readingOf, Figure, lineOf, glyphOf, label }: Readings & { kind: PageKind | PageKind[]; prefix?: string; label: string;
  /** A reading as a line of its own (lib/index/rows.ts nuggetLine), where its figure and key need decoding. */
  lineOf?: (id: ChapterPage['nugget']) => IndexLine | null;
  /** A reading's glyph (lib/index/rows.ts storyGlyph). */
  glyphOf?: (id: ChapterPage['nugget']) => Glyph | null }) {
  const kinds = Array.isArray(kind) ? kind : [kind];
  const rows = CHAPTERS.flatMap((chapter) => livePages(chapter).filter((p) => kinds.includes(p.kind) && (!prefix || p.href.startsWith(prefix))).map((page) => ({ chapter, page })));
  const parts = ([1, 2, 3] as const).map((part) => ({ part, rows: rows.filter((r) => r.chapter.part === part) })).filter((p) => p.rows.length);
  return (
    <nav className="page-list" aria-label={label}>
      {parts.map(({ part, rows: held }) => (
        <div className="index-group" key={part}>
          <h2 className="index-group-title">{partHeading(part)}</h2>
          <ol className="irows is-grid is-two">
            {held.map(({ chapter, page }) => {
              const reading = readingOf?.(page.nugget);
              const shown = reading?.key && Figure ? reading : null;
              const half = !!shown && page.nugget.startsWith('half.');
              const own = shown ? lineOf?.(page.nugget) : null;
              return (
                <li key={page.href} className="page-list-row">
                  <ChapterLink href={page.href} className={indexRowClass(glyphOf ? { lead: 'mat', wide: true } : { lead: 'mat', plain: true })} {...(half ? { 'data-half-link': 'linked' } : {})}>
                    <IndexRowBody lead={<MarkerBadge marker={chapter.marker} />} title={page.title} heading="h3" glyph={shown ? glyphOf?.(page.nugget) ?? null : null}
                      line={shown && own ? own.map((part, i) => (typeof part === 'string' ? <KeyText key={i} text={part} /> : <b key={i} className="irow-figure">{part.b}</b>))
                        : shown && Figure ? <><Figure reading={shown} size="s" /> <KeyText text={shown.key!} /></> : null}
                      after={half ? <DistanceTag link={false} className="chapter-distance" /> : null} />
                  </ChapterLink>
                </li>
              );
            })}
          </ol>
        </div>
      ))}
    </nav>
  );
}
