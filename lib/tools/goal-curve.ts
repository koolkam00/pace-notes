/**
 * The smooth curve around one round finish time, minute by minute: the fit behind the published ratio of the minute
 * before it (finish-times.json `marks`; analysis/insights_round.py `local_fit`), so a goal page's headline, picture and
 * numbers read one curve, and the count it expects is the round numbers story's.
 *
 * The file publishes that fit at one minute only, the minute before the mark. Its other curve (`expected_curve`) is one
 * fit over every finish time, which the story draws from 2:20 to 6:20; near a mark the two part by up to 4% (at 3:29:
 * 23,599 against 22,775). Until December 24, 2026 the goal pages printed the first fit's ratio over the second fit's
 * curve and table, so 3:30 said 1.36× beside numbers that make 1.41×.
 *
 * The fit is repeated here from the published minute histogram: a Poisson log-cubic over the 25 minutes either side,
 * leaving out the five minutes before the mark, the ten after it, and the two minutes before (and the minute of) every
 * other 10- and 15-minute mark. It is used only where it gives the published expected count back to its one decimal;
 * scripts/verify-goal-pages.cjs repeats it with the independent Node fit in scripts/half/derive.cjs. Server only.
 */
import type { FinishTimes } from '@/lib/insights';

const W = 25, BEFORE = 5, AFTER = 10, TERMS = 4;

/** Solves a small linear system by elimination with pivoting. */
function solve(a: number[][], b: number[]): number[] {
  const m = a.map((row, i) => [...row, b[i]]), k = b.length;
  for (let c = 0; c < k; c += 1) {
    let p = c;
    for (let i = c + 1; i < k; i += 1) if (Math.abs(m[i][c]) > Math.abs(m[p][c])) p = i;
    [m[c], m[p]] = [m[p], m[c]];
    for (let i = 0; i < k; i += 1) if (i !== c) { const f = m[i][c] / m[c][c]; m[i] = m[i].map((v, j) => v - f * m[c][j]); }
  }
  return m.map((row, i) => row[k] / row[i]);
}

/** The curve's expected finishes in each minute from 25 before the mark to 24 after it, or null without the data or where it does not give the published count back. */
export function goalCurve(ft: Pick<FinishTimes, 'histogram' | 'marks'>, mark: number): Map<number, number> | null {
  const published = ft.marks.find((m) => m.minutes === mark)?.expected_minute_before;
  const counts = new Map(ft.histogram.map((h) => [h.minute, h.all]));
  const minutes = Array.from({ length: 2 * W }, (_, i) => mark - W + i);
  if (published === undefined || minutes.some((m) => !counts.has(m))) return null;
  // Minutes on one scale (mean 0, deviation 1), as the published fit has them.
  const mid = mark - 0.5, spread = Math.sqrt(minutes.reduce((s, m) => s + (m - mid) ** 2, 0) / minutes.length);
  const row = (m: number) => Array.from({ length: TERMS }, (_, p) => ((m - mid) / spread) ** p);
  const round = (m: number) => m % 10 === 0 || m % 15 === 0;
  const fitted = minutes.filter((m) => (m < mark - BEFORE || m >= mark + AFTER) && ![m, m + 1, m + 2].some((k) => k !== mark && round(k)))
    .map((m) => ({ x: row(m), n: counts.get(m)! }));
  const at = (x: number[], beta: number[]) => Math.exp(x.reduce((s, v, i) => s + v * beta[i], 0));
  let beta = [Math.log(fitted.reduce((s, f) => s + f.n, 0) / fitted.length), 0, 0, 0];
  for (let step = 0, moved = 1; step < 200 && moved >= 1e-10; step += 1) {
    const a = Array.from({ length: TERMS }, () => new Array<number>(TERMS).fill(0)), b = new Array<number>(TERMS).fill(0);
    for (const { x, n } of fitted) {
      const mu = at(x, beta), z = Math.log(mu) + (n - mu) / mu;
      for (let i = 0; i < TERMS; i += 1) { b[i] += x[i] * mu * z; for (let j = 0; j < TERMS; j += 1) a[i][j] += x[i] * mu * x[j]; }
    }
    const next = solve(a, b);
    moved = Math.max(...next.map((v, i) => Math.abs(v - beta[i])));
    beta = next;
  }
  const curve = new Map(minutes.map((m) => [m, at(row(m), beta)]));
  return Math.abs(curve.get(mark - 1)! - published) <= 0.051 ? curve : null;
}
