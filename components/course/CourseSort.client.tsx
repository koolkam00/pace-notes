'use client';

import { useState, type CSSProperties, type ReactNode } from 'react';
import Chips from '@/components/ui/Chips.client';

/**
 * The /courses list's sort (the redesign spec, section 7.10): chips for the orders the server worked out under a
 * "Sort by" label, a line that says what the row's figure is, a label at the head of each column (December 22, 2026:
 * one label over the last column of three left two unlabelled), and the rows (server markup) placed in that order,
 * reading down each column. The list carries the order's name, so each row shows the figure the order is by. The `foot`
 * rows (courses with fewer than three editions) are left out of the range the share's order gives, so under that order
 * (`footSort`) they follow under their own hairline and title; under every other order they stand in their sorted
 * place, their share drawn quieter. Data sorts only: nothing here ranks a course.
 */
export type SortKey = 'slowdown' | 'climb' | 'finishes' | 'temp' | 'az';

/** How many rows a list of `n` has in two and in three columns: it reads down them, and rows on one line share a height. */
export const columnRows = (n: number) => ({ '--rows-2': Math.ceil(n / 2), '--rows-3': Math.ceil(n / 3) }) as CSSProperties;

/** The figure's name at the head of each column the screen has (one, two or three); read out once. */
export function ColumnHeads({ label }: { label: string }) {
  return <p className="course-index-head"><span>{label}</span><span aria-hidden="true">{label}</span><span aria-hidden="true">{label}</span></p>;
}

export default function CourseSort({ options, orders, rows, keys, heads, initial = 'az', foot = [], footTitle, footSort = 'slowdown' }: {
  options: { value: SortKey; label: string }[];
  orders: Record<SortKey, string[]>;
  rows: { id: string; node: ReactNode }[];
  /** Each order's line, over the list: what the figure at the row's end is. */
  keys: Record<SortKey, ReactNode>;
  /** Each order's column label, over the figures. */
  heads: Record<SortKey, string>;
  initial?: SortKey;
  foot?: string[];
  footTitle?: string;
  /** The order under which the foot rows follow apart. */
  footSort?: SortKey;
}) {
  const [sort, setSort] = useState<SortKey>(initial);
  const byId = new Map(rows.map((r) => [r.id, r.node]));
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
      <p className="course-index-key" aria-live="polite">{keys[sort]}</p>
      <ColumnHeads label={heads[sort]} />
      {list(orders[sort].filter((id) => !apart.includes(id)), 'course-index')}
      {apart.length ? <><p className="course-index-foot">{footTitle}</p>{list(apart, 'course-index is-foot')}</> : null}
    </div>
  );
}
