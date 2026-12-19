import type { ExtraPage } from './types';
import { compareIndex } from '../tools/compare-server';

/** When /tools/compare was created. Its lastmod is never earlier than this. */
const WRITTEN = '2026-12-19';

/**
 * The sitemap entry for Compare your finish. The page shows the compare files (public/data/compare), so its lastmod is
 * the later of their input's as-of day and the day the page was written. lastmod is a function, read at build time.
 */
export const COMPARE_PAGES: ExtraPage[] = [{ path: '/tools/compare', lastmod: () => [compareIndex().input_as_of.slice(0, 10), WRITTEN].sort().pop()! }];
