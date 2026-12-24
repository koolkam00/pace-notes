import type { ChartText } from '../types';
import { count, pct, ratio } from '@/lib/nuggets/format';

const n = (v: number | string) => Number(v);

/** The words of the charts_more Top 100 charts. */
export const CHARTS_MORE_TEXT: Record<string, ChartText> = {
  'women-median-matches-older-men': {
    title: 'Far older men match women’s median',
    takeaway: (v) => ({
      guard: n(v.eds) >= 10 && n(v.eds_m50_ahead) === n(v.eds) && n(v.min_lead50) > 0 && n(v.eds_m55_ahead) > 0 && n(v.eds_m55_ahead) < n(v.eds) && n(v.m55) < n(v.w30) && n(v.m60) > n(v.w30),
      headline: `The men's median at 50–54 was ahead of the women's at 30–34 in *all ${count(n(v.eds))} editions* compared; at 55–59, in ${count(n(v.eds_m55_ahead))}.`,
      fallback: "Edition by edition, the men's 50–54 and 55–59 medians against the women's 30–34 median.",
    }),
  },
  'boston-packed-front-long-back': {
    title: 'Boston: packed front, long back',
    takeaway: (v) => ({
      guard: n(v.boston_min) > n(v.next_max) && n(v.ratio) > 1.25 * n(v.typ) && n(v.ratio) > 1.25 * n(v.typ_ed) && n(v.other_eds) >= 20 && n(v.men_ratio) > 1.5 && n(v.women_ratio) > 1.5,
      headline: `In Boston, the 90th percentile finish trails the median *${ratio(n(v.ratio), 1)} as far* as the 10th leads it; elsewhere, ${ratio(n(v.typ_ed), 1)}.`,
      fallback: "How far each race's 10th and 90th percentile finishes sit from its median.",
    }),
  },
  'mornings-vary-by-year': {
    title: 'Mornings vary more by year than race',
    // November 4, 2026 (master-20261103b): one race's spread (7.0 °C) fell under the gap between typical mornings
    // (7.1 °C), so "each of" no longer holds; the count form has its own guard (most races wider, and more of the
    // variance within races than between them), and "each of" returns only under its original guard.
    takeaway: (v) => (n(v.wider) === n(v.races) ? {
      guard: n(v.races) >= 8 && n(v.narrowest) > n(v.gap) && n(v.within) > 0.5,
      headline: `In *each of ${count(n(v.races))} races*, start temperatures across editions spread wider than the gap between the races' typical mornings.`,
      fallback: "Each race's spread of start temperatures across its editions.",
    } : {
      guard: n(v.races) >= 8 && n(v.wider) >= 0.8 * n(v.races) && n(v.within) > 0.5,
      headline: `In *${count(n(v.wider))} of ${count(n(v.races))} races*, start temperatures across editions spread wider than the gap between the races' typical mornings.`,
      fallback: "Each race's spread of start temperatures across its editions.",
    }),
  },
  'each-race-keeps-its-profile': {
    title: 'Half of editions pace most like their own race',
    // The title while the guard fails (November 14, 2026: it fails on the combined release; the reading and its
    // guard are unchanged and return when the data meet them).
    // December 24, 2026: it was "How alike a race’s years are paced", over two shares that say nothing race by race.
    neutral: 'How often a race’s years are paced alike',
    takeaway: (v) => ({
      guard: n(v.share) >= 0.5 && n(v.share) < 0.55 && n(v.share) > 3 * n(v.chance) && n(v.men) > 3 * n(v.men_chance) && n(v.women) > 3 * n(v.women_chance) && n(v.gap3) > 3 * n(v.chance),
      headline: `*${pct(n(v.share))}* of editions paced most like another edition of the same race; a random pick would give ${pct(n(v.chance))}.`,
      fallback: "How often an edition paces most like another of its own race, against a random pick.",
    }),
  },
  'late-climber-came-in-first': {
    pageNotes: () => [], // the axis title says it on the page
    title: 'Level at 40K, the chaser finishes ahead',
    takeaway: (v) => ({
      guard: n(v.share) > 0.6 && n(v.eds_above_half) === n(v.eds) && n(v.eds) >= 100 && n(v.g30_60) > 0.5 && n(v.g10) > n(v.g30_60),
      headline: `In the typical edition, when two finishes were level at 40K, the one behind at 30K finished ahead *${pct(n(v.share))}* of the time.`,
      fallback: 'Among pairs of finishes level at 40K, how often the one behind at 30K finished ahead.',
    }),
  },
  'steady-climbers-twice-fallers': {
    title: 'More move up steadily than drop back',
    takeaway: (v) => ({
      guard: n(v.ratio) >= 1.8 && n(v.ratio) < 2.5 && n(v.up) >= 1.8 * n(v.down) && n(v.up) < 2.5 * n(v.down) && n(v.gain_med_min) > 0.5 && n(v.eds_up_gt_down) === n(v.eds) && n(v.men_eds_up_gt_down) >= 0.95 * n(v.men_eds) && n(v.women_up) > n(v.women_down),
      headline: `In the typical edition, *${pct(n(v.up))}* of finishes gained places at every mat after 20K; ${pct(n(v.down))} lost places at every mat.`,
      fallback: 'How many finishes moved the same way in the finishing order at every mat after 20K.',
    }),
  },
  'in-step-and-close-in-age': {
    // The title says it in plain words (December 22, 2026; it was "Step for step, and close in age", which a list of titles left a reader to decode).
    title: 'Runners in step all race are closer in age',
    takeaway: (v) => ({
      guard: n(v.ratio) > 2 && n(v.eds_obs_gt_exp) === n(v.eds_100) && n(v.n_pairs) >= 100 && n(v.hump) > 1 && n(v.trough) < 1 && n(v.back) >= 25,
      headline: `Pairs in step at every mat were within two years in recorded age *${ratio(n(v.ratio), 1)}* as often as pairs level only at the finish.`,
      fallback: 'How far apart in recorded age pairs of finishes in step at every mat were, against pairs level only at the finish.',
    }),
  },
  'in-step-once-in-step-again': {
    // The title says it in plain words (December 22, 2026; it was "In step once, often in step again", which a list of titles left a reader to decode).
    // December 23, 2026: "Some pairs", since 30% is not "often".
    title: 'Some pairs in step once are in step again',
    takeaway: (v) => ({
      guard: n(v.n_later) >= 100 && n(v.again) >= 0.2 && n(v.again4) >= 0.2 && n(v.ctrl_later) >= 100 && n(v.again) > 20 * n(v.ctrl_again) && n(v.ctrl_again) < n(v.under),
      headline: `Two records linked by name ran in step once, within 5 seconds at every mat. In *${pct(n(v.again))}* of the later editions both finished, they did again.`,
      fallback: 'How often two records linked by name that ran in step at every mat were in step again in a later edition.',
    }),
  },
};
