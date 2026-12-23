'use client';

import { createContext, useContext, type ReactNode } from 'react';

/**
 * The rows of the /courses list (server markup), given to the page once and read twice: by the sorted list
 * (components/course/CourseSort.client.tsx) and by the search above it (components/races/RaceFinder.client.tsx), so a
 * race with a page looks the same in both (December 22, 2026: a search turned "Berlin" into a plain line; December 23:
 * the results pages' rows are here too, so a search shows the median finish the list prints).
 */
export type CourseRow = { id: string; node: ReactNode };
export const CourseRows = createContext<CourseRow[]>([]);

export default function CourseRowsProvider({ rows, children }: { rows: CourseRow[]; children: ReactNode }) {
  return <CourseRows.Provider value={rows}>{children}</CourseRows.Provider>;
}

/** The rows with these ids, in this order, as list items. */
export function RowsOf({ ids }: { ids: string[] }) {
  const rows = useContext(CourseRows);
  return <>{ids.map((id) => <li key={id}>{rows.find((r) => r.id === id)?.node}</li>)}</>;
}
