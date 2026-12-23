/**
 * A headline's figure stays whole at every width (December 23, 2026: "4 / minutes" and "4 min / 19 s" broke across lines
 * on a phone): a number keeps the unit after it, "has" the multiple it introduces and "under" its time.
 */
export const bindUnits = (text: string) => text
  .replace(/(\d) (?=(?:h|min|minutes?|s|seconds|hours?|points?|pts?|years|days)\b)/g, '$1\u00a0')
  .replace(/(\bmin) (?=\d+\u00a0s\b)/g, '$1\u00a0')
  .replace(/\bhas (?=\*?\d)/g, 'has\u00a0')
  .replace(/\bcame in (?=under )/g, 'came\u00a0in ')
  .replace(/\bunder (?=\d:\d\d)/g, 'under\u00a0');

/** The class of an accent short enough to stand on one line at the largest headline size on a 360 px screen. */
export const emClass = (accent: string) => (accent.length <= 20 ? 'nowrap' : undefined);
