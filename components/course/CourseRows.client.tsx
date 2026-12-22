'use client';

import { createContext, type ReactNode } from 'react';

/**
 * The rows of the /courses list (server markup), given to the page once and read twice: by the sorted list
 * (components/course/CourseSort.client.tsx) and by the search above it (components/races/RaceFinder.client.tsx), so a
 * race with a full course page looks the same in both (December 22, 2026: a search turned "Berlin" into a plain line).
 */
export type CourseRow = { id: string; node: ReactNode };
export const CourseRows = createContext<CourseRow[]>([]);

export default function CourseRowsProvider({ rows, children }: { rows: CourseRow[]; children: ReactNode }) {
  return <CourseRows.Provider value={rows}>{children}</CourseRows.Provider>;
}
