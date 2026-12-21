import type { ReactNode } from 'react';
import IndexGlyph from './IndexGlyph';
import type { Glyph } from '@/lib/index/glyph';

/**
 * The index row (the site-ten spec, section 5): one shape for every list of tools, chapters and charts. An optional
 * lead (a chapter's marker, a chart's number), a serif title, one line that states the row's figure in ink, and at the
 * right a 96 × 48 glyph drawn from the row's own data. The whole row is one link: the caller wraps `IndexRowBody` in its
 * own link (a UnitLink, or a ChapterLink where the reader's goal and place follow) with `indexRowClass`.
 *
 * `long` (the chapters, whose line is a reading of up to a hundred characters): the line runs under the glyph, so it
 * sets in three lines at most on a phone. `bare` (the charts, whose title is the finding): the title alone beside the
 * glyph. `plain` (the stories and the analyses): no glyph column.
 * Styles: app/styles/components/index-row.css. A server component with no client import, so the chapter list (which the
 * site's menu also uses) carries no island for it; a line of data parts is drawn by components/ui/IndexLine.tsx.
 */
export const indexRowClass = ({ lead, long, bare, plain, className }: { lead?: 'mat' | 'no'; long?: boolean; bare?: boolean; plain?: boolean; className?: string } = {}) =>
  `irow${lead ? ` has-lead is-${lead}` : ''}${long ? ' is-long' : ''}${bare ? ' is-title' : ''}${plain ? ' is-plain' : ''}${className ? ` ${className}` : ''}`;

export function IndexRowBody({ lead, title, heading: Heading = 'span', line, after, glyph }: {
  lead?: ReactNode; title: ReactNode;
  /** The title's element: a heading where the list is a page's outline (chapters, tools), a span in a long numbered list. */
  heading?: 'h2' | 'h3' | 'span';
  /** The row's one line; none on a row whose title is its finding (the charts). */
  line?: ReactNode;
  /** Plain words after the line, inside it (a half reading's distance label). */
  after?: ReactNode;
  glyph: Glyph | null;
}) {
  return (
    <>
      {lead ? <span className="irow-lead">{lead}</span> : null}
      <Heading className="irow-title">{title}</Heading>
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
