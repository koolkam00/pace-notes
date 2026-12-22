import { Fragment, cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import Arrow from './Arrow';
import ScrollCue from './ScrollCue.client';
import { UnitLink as Link } from '@/components/UnitsProvider';

/**
 * The page's one deep link to its methods, at the foot of its numbers (round 6: a "How we know" in the closing row and the
 * footer's were two paths to /methodology on one phone screen): the method sits with the figures it explains. Under a
 * page's tables it is a line of its own outside the fold (`door`), seen without opening the tables.
 */
export function HowLink({ href, door = false }: { href: string; door?: boolean }) {
  return <p className={`values-how${door ? ' is-door' : ''}`}><Link href={href} className="values-how-link">How these were measured<Arrow /></Link></p>;
}

/**
 * Values: a chart's table twin, in a disclosure (spec section 3.5). The summary reads "Table" and the row count,
 * the one name every table fold on the site carries, a chart's action row among them (FrameActions; "All numbers" until
 * December 22, 2026; a page's foot gathers several as "Tables" and their number, AllNumbers);
 * inside, a focusable scroll region labelled by the visible caption holds the table (first column sticky, tabular
 * figures, 44 px rows). When the table is wider than the column, the right edge fades (24 px) and a "Scroll" cue shows.
 * Order the columns key first, then the finding the page's sentence names, then supporting counts, so a narrow screen
 * cuts off the counts, never the finding.
 *
 * Pass `columns` and `rows` for a plain table, or `children` for a table of your own (CourseTable keeps its classes).
 * `reading` marks one row (its index) as the row the page's sentence is about.
 */
export type ValuesColumn = { key: string; label: string; text?: boolean };

type Props = {
  id: string;
  caption: ReactNode;
  columns?: ValuesColumn[];
  rows?: (string | number)[][];
  reading?: number;
  count?: number;
  open?: boolean;
  /** One table of a page's tables (AllNumbers): its caption and table without a disclosure of its own. */
  bare?: boolean;
  /** The page's /methodology anchor, linked at the foot of the open fold ("How these were measured"). */
  how?: string;
  /**
   * A short name before the row count, for a fold that sits beside another one of the same size, so the two read apart
   * while closed ("Table each 5K and mile · 36 rows"); without it the summary is "Table" and the count alone.
   */
  name?: string;
  /**
   * The fold's name in place of "Table", for one table that sits inside a panel and is named by what it holds
   * ("Table clock times of Boston finishes near 4:00 · 10 rows", the planner's; the site-ten spec, section 0.5).
   */
  label?: string;
  children?: ReactNode;
  className?: string;
};

export default function Values({ id, caption, columns, rows, reading, count, open = false, bare = false, how, name, label = 'Table', children, className }: Props) {
  const n = count ?? rows?.length;
  const captionId = `${id}-caption`;
  const body = (
    <>
      <p className="values-caption" id={captionId}>{caption}</p>
      <div className="values-scroll"><div className="table-wrap" role="region" tabIndex={0} aria-labelledby={captionId}>
        {children ?? (columns && rows ? (
          <table className="table">
            <thead><tr>{columns.map((c) => <th key={c.key} scope="col" className={c.text ? 'is-text' : undefined}>{c.label}</th>)}</tr></thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={i} className={i === reading ? 'is-reading' : undefined}>
                  {row.map((cell, k) => k === 0
                    ? <th key={k} scope="row">{cell}</th>
                    : <td key={k} className={columns[k]?.text ? 'is-text' : undefined}>{cell}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        ) : null)}
      </div></div>
      <span className="values-cue" aria-hidden="true">Scroll<Arrow /></span>
      <ScrollCue target={id} />
    </>
  );
  if (bare) return <section className={`values-table${className ? ` ${className}` : ''}`} id={id}>{body}</section>;
  return (
    <details className={`values${className ? ` ${className}` : ''}`} id={id} open={open || undefined}>
      <summary>
        {/* A real space opens the count, so the name reads "Table 9 rows" (it ran together as "All numbers9 rows";
            round 5 review). */}
        <span>{label}{typeof n === 'number' ? <span className="values-count"> {name ? `${name} · ` : ''}{n.toLocaleString('en-US')} {n === 1 ? 'row' : 'rows'}</span> : null}</span>
        <span className="values-glyph" aria-hidden="true" />
      </summary>
      <div className="values-body">{body}{how ? <HowLink href={how} /> : null}</div>
    </details>
  );
}

/** "9 rows" from a Values element, or nothing where the table is built elsewhere. */
function rowsOf(node: ReactNode): string {
  const p = isValidElement(node) ? (node.props as Props) : null;
  const n = p?.count ?? p?.rows?.length;
  return typeof n === 'number' ? `${n.toLocaleString('en-US')} ${n === 1 ? 'row' : 'rows'}` : '';
}

/**
 * "Tables" (the redesign spec, section 00, cut 7, the course pages' pattern): a page's tables in one disclosure at
 * its foot, each with its caption, instead of a Values row under every chart. Pass the tables as `<Values bare …/>`
 * (or a ByUnits pair of them); empty entries are skipped and nothing renders without a table.
 */
export function AllNumbers({ tables, id = 'all-numbers', className, how }: { tables: ReactNode[]; id?: string; className?: string; how?: string }) {
  const list = tables.filter(Boolean);
  if (!list.length) return null;
  // The methods door is one visible line under the fold (December 19, 2026: inside the closed fold nobody met it), so
  // a reader of the findings is one tap from how they were measured without opening the tables.
  return (
    <>
      <details className={`values all-numbers${className ? ` ${className}` : ''}`} id={id}>
        <summary>
          {/* A real space opens the count: the name reads "Tables 3", or, for one table, "Table 9 rows" as every
              single fold does. */}
          <span>{list.length === 1 ? 'Table' : 'Tables'}<span className="values-count"> {list.length === 1 ? rowsOf(list[0]) : list.length}</span></span>
          <span className="values-glyph" aria-hidden="true" />
        </summary>
        <div className="values-body all-numbers-body">{list.map((t, i) => <Fragment key={i}>{t}</Fragment>)}</div>
      </details>
      {how ? <HowLink href={how} door /> : null}
    </>
  );
}

/**
 * A Values element with the page's methods link at the foot of its fold (`how`); anything else is returned as it is. For
 * a table built elsewhere (an explorer's parts, a chart's frame) that becomes the page's table fold: every page with
 * one carries its methods there, and its closing row is the way back alone (release, October 20, 2026).
 */
export function withHow(node: ReactNode, how: string | null | undefined): ReactNode {
  return how && isValidElement(node) && node.type === Values ? cloneElement(node as ReactElement<Props>, { how }) : node;
}
