import type { ReactNode } from 'react';
import IndexGlyph from './IndexGlyph';
import type { Glyph } from '@/lib/index/glyph';

/**
 * The index row (the site-ten spec, section 5): one shape for every list of tools, chapters and charts. An optional
 * lead (a chapter's marker, a chart's number), a serif title at the row's top, one line that states the row's figure in
 * ink, and at the right a 96 × 48 glyph drawn from the row's own data, level with the middle of the words. The whole row
 * is one link: the caller wraps `IndexRowBody` in its own link (a UnitLink, or a ChapterLink where the reader's goal and
 * place follow) with `indexRowClass`.
 *
 * `under` (the charts, whose title runs to two lines): the line runs under the glyph, the row's width. `wide` (the
 * chapters): a larger glyph from a desktop's width. `plain` (the stories and the analyses): no glyph column.
 * Styles: app/styles/components/index-row.css. A server component with no client import, so the chapter list (which the
 * site's menu also uses) carries no island for it; a line of data parts is drawn by components/ui/IndexLine.tsx.
 */
export const indexRowClass = ({ lead, under, wide, plain, className }: { lead?: 'mat' | 'no'; under?: boolean; wide?: boolean; plain?: boolean; className?: string } = {}) =>
  `irow${lead ? ` has-lead is-${lead}` : ''}${under ? ' is-under' : ''}${wide ? ' is-wide' : ''}${plain ? ' is-plain' : ''}${className ? ` ${className}` : ''}`;

export function IndexRowBody({ lead, title, go, heading: Heading = 'span', line, after, glyph }: {
  lead?: ReactNode; title: ReactNode;
  /** After the title, inside it: the arrow of a row that has other links beside it. */
  go?: ReactNode;
  /** The title's element: a heading where the list is a page's outline (chapters, tools), a span in a list with no outline of its own. */
  heading?: 'h2' | 'h3' | 'span';
  /** The row's one line. */
  line?: ReactNode;
  /** Plain words after the line, inside it (a half reading's distance label). */
  after?: ReactNode;
  glyph: Glyph | null;
}) {
  return (
    <>
      {lead ? <span className="irow-lead">{lead}</span> : null}
      <Heading className="irow-title">{title}{go}</Heading>
      {line || after ? (
        <span className="irow-line">
          {line}
          {after}
        </span>
      ) : null}
      {glyph ? <IndexGlyph glyph={glyph} /> : null}
    </>
  );
}
