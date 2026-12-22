import type { CSSProperties } from 'react';

// The columns of a /courses list, for the server's list and the sorted one alike (components/course/CourseSort.client.tsx).

/** How many rows a list of `n` has in two and in three columns: it reads down them, and rows on one line share a height. */
export const columnRows = (n: number) => ({ '--rows-2': Math.ceil(n / 2), '--rows-3': Math.ceil(n / 3) }) as CSSProperties;

/** The figure's name at the head of each column the screen has (one, two or three); read out once. */
export function ColumnHeads({ label }: { label: string }) {
  return <p className="course-index-head"><span>{label}</span><span aria-hidden="true">{label}</span><span aria-hidden="true">{label}</span></p>;
}
