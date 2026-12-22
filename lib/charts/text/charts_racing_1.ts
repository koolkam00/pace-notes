import type { ChartText } from '../types';
import { shareText } from '../share';
import { count, pct, time } from '@/lib/nuggets/format';

const n = (v: number | string) => Number(v);
/** A gap in whole and half minutes, for prose: 270 → "4½ minutes" (the margins come in 30-second bins). */
const halfMinutes = (s: number) => { const h = Math.round(s / 30); return `${Math.floor(h / 2)}${h % 2 ? '½' : ''} minutes`; };

/** The words of the racing charts in this module (titles and takeaways). */
export const CHARTS_RACING_1_TEXT: Record<string, ChartText> = {
  'when-the-front-1-percent-finish': {
    title: 'The quickest 1% finish; most are not yet at 30K',
    takeaway: (v) => ({
      guard: n(v.past30) < 0.5 && n(v.past25) > 0.5 && n(v.eds) >= 20 && n(v.n_min) >= 100,
      headline: `Only *${pct(n(v.past30))}* of finishes had reached 30K in the time the quickest 1% took to finish.`,
      fallback: 'The share of finishes that reached each mat within the running time of the quickest 1%.',
    }),
  },
  'women-move-up-after-20k': {
    title: "After 20K, women's finishes gained on men's",
    takeaway: (v) => ({
      guard: n(v.sfin) - n(v.s20) > 0.01 && Math.abs(n(v.s20) - n(v.s5)) < 0.01 && n(v.eds_up) >= 0.9 * n(v.eds) && n(v.n_min) >= 100,
      headline: `Take any woman and man in a field: the woman was ahead in ${pct(n(v.s20))} of pairs at 20K and *${pct(n(v.sfin))}* at the finish.`,
      fallback: "The share of woman–man pairs of finishes with the woman ahead, at each mat.",
    }),
  },
  'pairs-in-step-split-up': {
    title: 'Most quick pairs in step at 20K split by 25K',
    takeaway: (v) => {
      const parts = [0, 1, 2, 3, 4].map((j) => n(v[`part${j}`]));
      return {
        guard: n(v.apart25) > 0.5 && n(v.apart25) === n(v.top_part) && Math.max(...parts) === parts[0] && n(v.fast) < 0.01 && n(v.n_fast) >= 100,
        headline: `Of pairs in step (within 5 seconds) through 20K on 2:45–3:15 splits, *${shareText(n(v.apart25))}* were apart by 25K and ${pct(n(v.fast), 1)} stayed in step to the finish.`,
        fallback: 'Pairs of finishes in step through 20K on quick splits, and where they parted.',
      };
    },
  },
  'leads-overturned': {
    title: 'A lead of 5–10 minutes at 20K can still flip',
    takeaway: (v) => ({
      guard: n(v.p20) > 0.05 && n(v.p20) < 0.5 && n(v.p20_1) > 2 * n(v.p20) && n(v.pairs_min) >= 100,
      headline: `*${pct(n(v.p20))}* of pairs 5–\u206010 minutes apart at 20K finished in the reverse order; under 1 minute apart, ${pct(n(v.p20_1))}.`,
      fallback: 'Pairs of finishes in the same edition, by their gap at 20K and whether the order held.',
    }),
  },
  'time-in-hand-for-4': {
    title: 'On 4:00 pace at 20K, most finished over 4:00',
    takeaway: (v) => ({
      guard: n(v.on) < 0.3 && n(v.half20) >= 60 && n(v.half20) % 30 === 0 && n(v.n_on) >= 100,
      headline: `Of finishes on 4:00 splits at 20K, only *${pct(n(v.on))}* finished under 4:00; of those ${halfMinutes(n(v.half20))} ahead, half did.`,
      fallback: 'Finishes under 4:00, by their margin on 4:00 splits at each mat.',
    }),
  },
  'slowing-that-still-gained': {
    title: 'At the back, slowing more still gained places',
    takeaway: (v) => ({
      guard: n(v.back) > n(v.front) && n(v.cross) > 0.05 && n(v.cross) < 0.2 && n(v.back) > n(v.typical) && n(v.front) < n(v.typical),
      headline: `From the back tenth at 20K, a second 20K up to *${shareText(n(v.back))}* slower still gained places at the median; from the front tenth, ${pct(n(v.front), 1)}.`,
      fallback: 'The slowing after 20K at which the median finish stopped gaining places by 40K, by place at 20K.',
    }),
  },
  'matched-at-every-mat': {
    title: 'Slower runners more often run in step',
    takeaway: (v) => ({
      guard: n(v.slow) > 3 * n(v.fast) && n(v.slow) === n(v.top),
      headline: `*${shareText(n(v.slow))}* of 5:30–6:00 finishes were in step with another, within 5 seconds at every mat; under 3:00, ${shareText(n(v.fast))}.`,
      fallback: 'Finishes in step with another finish at every mat, by finish band.',
    }),
  },
};
