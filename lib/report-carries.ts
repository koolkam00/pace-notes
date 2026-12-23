import type { ReportGender } from './report-shared';

/**
 * What a report's link and its image carry, in one sentence wherever they are offered (a runner record's share row and
 * the report's sheet; December 23, 2026: one of them had said that nothing from the edition reaches the image, whose
 * title names the race and its year; a module of its own, so /runners does not load the report's with the page). `record`: a recorded result, whose race and year the image names.
 */
export function shareCarries(link: string | null, record: boolean, gender: ReportGender = 'all'): string {
  const names = record ? ' The image also names the race and year. Neither carries a name.' : ' Neither it nor the image carries a name.';
  return link ? `The link carries only the times${link.includes('&course=') ? ' and the course' : ''}${gender === 'all' ? '' : `, and the ${gender}’s comparison`}.${names}`
    : `The image carries the times${record ? ' and names the race and year' : ''}. It never carries a name.`;
}
