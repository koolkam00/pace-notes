/**
 * Parts rounded to whole numbers that add up to their printed total (largest remainder): a table never prints 2:52, 8:03
 * and 8:06 over "in all 19:02". `total` is the rounded sum unless the caller prints another.
 */
export function wholeParts(parts: number[], total = Math.round(parts.reduce((a, b) => a + b, 0))): number[] {
  const whole = parts.map(Math.round);
  for (let left = total - whole.reduce((a, b) => a + b, 0); left; left -= Math.sign(left)) {
    const by = Math.sign(left), off = parts.map((p, i) => (p - whole[i]) * by);
    whole[off.indexOf(Math.max(...off))] += by;
  }
  return whole;
}
