'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import { ColumnHeads, SPLIT_YEARS, columnRows } from './CourseColumns';
import Chips from '@/components/ui/Chips.client';

/**
 * The rows of the /courses list (server markup), given to the page once and read twice: by the sorted list
 * below and by the search above it (components/races/RaceFinder.client.tsx), so a
 * race with a page looks the same in both (December 22, 2026: a search turned "Berlin" into a plain line; December 23:
 * the results pages' rows are here too, so a search shows the median finish the list prints).
 */
export type CourseRow = { id: string; node: ReactNode };
export const CourseRows = createContext<CourseRow[]>([]);

export function CourseRowsProvider({ rows, children }: { rows: CourseRow[]; children: ReactNode }) {
  return <CourseRows.Provider value={rows}>{children}</CourseRows.Provider>;
}

/** The rows with these ids, in this order, as list items. */
export function RowsOf({ ids }: { ids: string[] }) {
  const rows = useContext(CourseRows);
  return <>{ids.map((id) => <li key={id}>{rows.find((r) => r.id === id)?.node}</li>)}</>;
}

/**
 * The /courses list's sort (the redesign spec, section 7.10): chips for the orders the server worked out under a
 * "Sort by" label, a line that says what the row's figure is where the label at the head of its column does not (none
 * under A–Z, whose figure is the median finish: December 22, 2026), a label at the head of each column (December 22, 2026:
 * one label over the last column of three left two unlabelled), and the rows (server markup) placed in that order,
 * reading down each column. The list carries the order's name, so each row shows the figure the order is by. The `foot`
 * rows (courses with fewer than three editions) are left out of the range the share's order gives, so under that order
 * (`footSort`) they follow under their own hairline and title; under every other order they stand in their sorted
 * place. Data sorts only: nothing here ranks a course.
 */
export type SortKey = 'slowdown' | 'climb' | 'finishes' | 'temp' | 'az';

export default function CourseSort({ options, orders, keys, heads, initial = 'az', foot = [], footTitle, footSort = 'slowdown' }: {
  options: { value: SortKey; label: string }[];
  orders: Record<SortKey, string[]>;
  /** Each order's line, over the list: what the figure at the row's end is, where its column label does not say it all. */
  keys: Partial<Record<SortKey, ReactNode>>;
  /** Each order's column label, over the figures. */
  heads: Record<SortKey, string>;
  initial?: SortKey;
  foot?: string[];
  footTitle?: string;
  /** The order under which the foot rows follow apart. */
  footSort?: SortKey;
}) {
  const [sort, setSort] = useState<SortKey>(initial);
  const byId = new Map(useContext(CourseRows).map((r) => [r.id, r.node]));
  const list = (ids: string[], className: string) => (
    <ol className={className} data-sort={sort} style={columnRows(ids.length)}>
      {ids.map((id) => <li key={id} className={foot.includes(id) ? 'is-few' : undefined}>{byId.get(id)}</li>)}
    </ol>
  );
  const apart = sort === footSort ? orders[sort].filter((id) => foot.includes(id)) : [];
  return (
    <div className="course-sort">
      <div className="course-sort-bar">
        <span className="course-sort-label" aria-hidden="true">Sort by</span>
        <Chips label="Sort the courses by" options={options} value={sort} onChange={(v) => setSort(v)} />
      </div>
      {keys[sort] ? <p className="course-index-key">{keys[sort]}</p> : null}
      <ColumnHeads label={heads[sort]} start={sort === 'temp' ? null : SPLIT_YEARS} />
      {list(orders[sort].filter((id) => !apart.includes(id)), 'course-index')}
      {apart.length ? <><p className="course-index-foot">{footTitle}</p>{list(apart, 'course-index is-foot')}</> : null}
    </div>
  );
}
