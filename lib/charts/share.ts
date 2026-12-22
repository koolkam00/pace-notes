import { pct } from '@/lib/nuggets/format';

/**
 * A share as a sentence says it (December 22, 2026): whole percentages from 10% up, one decimal under it, so "70%" and
 * "7.7%" but never "69.9%" beside "36%". Used by the charts' takeaways and by the lines of /charts, so a row and its
 * page say one number. The labels on a drawing's marks keep the decimal their chart file asks for.
 */
export const shareText = (v: number) => pct(v, v < 0.0995 ? 1 : 0);
