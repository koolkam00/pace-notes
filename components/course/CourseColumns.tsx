import type { CSSProperties } from 'react';

// The columns of a /courses list, for the server's list and the sorted one alike (components/course/CourseSort.client.tsx).

/** How many rows a list of `n` has in two and in three columns: it reads down them, and rows on one line share a height. */
export const columnRows = (n: number) => ({ '--rows-2': Math.ceil(n / 2), '--rows-3': Math.ceil(n / 3) }) as CSSProperties;

/** What the years of a course with pacing count (December 23, 2026): one with fewer of them than the page has results for
 *  (London, Dubai) stood under "Years of results" and contradicted its own page. */
export const SPLIT_YEARS = 'Years with full splits';

/**
 * The head of each column the screen has (one, two or three; `n` fewer for a short list), read out once: at the left what
 * the row's small line counts ("10 years" alone read as the race's age: December 23, 2026), at the right the figure's name.
 */
export function ColumnHeads({ label, start = 'Years of results', n = 3 }: { label: string; start?: string | null; n?: number }) {
  return <p className="course-index-head">{Array.from({ length: n }, (_, i) => <span key={i} aria-hidden={i ? true : undefined}><i>{start}</i> <b>{label}</b></span>)}</p>;
}
