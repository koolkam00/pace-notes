import type { ChartText } from '../types';
import { count, pct, ratio } from '@/lib/nuggets/format';

const n = (v: number | string) => Number(v);
const mins = (s: number | string) => `${Math.round(Math.abs(n(s)) / 60)} minutes`;

/** The words of the Top 100 charts, trends (second batch). */
export const CHARTS_TRENDS_2_TEXT: Record<string, ChartText> = {
  'most-records-appear-once': {
    // November 5, 2026 (person_id, owner: "Everywhere"): the producer's person links join more of each runner's races,
    // so records with three or more finishes went from 5.4% of records holding 16.9% of finishes (1 in 18 records) to
    // 10.8% holding 30.1% (1 in 9.2). "A sixth" no longer holds; the title and the pinned range follow the data.
    title: 'Names seen 3+ times hold 3 in 10 finishes',
    // The title while the guard fails (November 14, 2026: it fails on the combined release; the reading and its
    // guard are unchanged and return when the data meet them).
    neutral: 'Finishes per record linked by name',
    takeaway: (v) => ({
      guard: n(v.one_in) >= 8.5 && n(v.one_in) < 10 && n(v.held3) > 0.29 && n(v.held3) < 0.31 && n(v.records3) >= 100,
      headline: `${pct(n(v.rec3), 1)} of records linked by name have three or more finishes but hold *${pct(n(v.held3), 1)}* of all finishes.`,
      fallback: 'Records linked by name, by how many finishes they hold.',
    }),
    // In the fallback the big figure is a neutral count, the records linked by name, and the two bars go: the share
    // of finishes was the rejected reading, and "Share of records" stood unexplained beside it (review round m9,
    // November 20, 2026).
    neutralPlot: (plot, v) => (plot.form === 'big'
      ? { ...plot, value: n(v.records), fmt: 'count', caption: 'records linked by name', compare: undefined, compareFmt: undefined }
      : plot),
  },
  'every-new-york-in-the-data': {
    // November 4, 2026 (master-20261103b): New York 2008 is released, so the editions with cross-race identity are 17
    // (New York 2026 has none and is left out by the builder); the title and the pinned count follow the data.
    // November 5, 2026 (person_id, owner: "Everywhere", "Use them, labelled"): New York 2026 is keyed, so there are 18
    // editions; 81 records finished all 18, under the 100-record floor, so the builder narrows the top to 17 ("at least
    // 17 of the 18": 214). The guard pins 18 editions and a top of 17; "every edition" returns only with 100 records.
    // The title says it in plain words (December 22, 2026; it was "Seventeen New Yorks under one name", which a list of titles left a reader to decode).
    title: 'Some names run New York nearly every year',
    // The title while the guard fails (November 14, 2026: it fails on the combined release; the reading and its
    // guard are unchanged and return when the data meet them).
    neutral: 'New York editions under one name',
    takeaway: (v) => ({
      // November 19, 2026 (pace-notes-marathon-half-20261113-1113): New York 2014 is not counted under the release's
      // edition policy, so there are 17 editions and the builder's top is 16 (records that finished all 17: under the
      // 100-record floor). The pins move to 17 and 16 (lead's ruling on the eleven fallbacks: typed counts); the title,
      // "Seventeen New Yorks", is true of the 17.
      guard: n(v.n_eds) === 17 && n(v.top) === 16 && n(v.all16) >= 100 && n(v.ten) > n(v.all16),
      headline: `*${count(n(v.all16))}* records linked by name finished ${count(n(v.top))}+ of ${count(n(v.n_eds))} New York editions, and ${count(n(v.ten))} at least 10.`,
      fallback: 'Records linked by name by how many New York editions they finished.',
    }),
  },
  'women-at-the-front-grew': {
    title: "Under 3:30 in Berlin, women's share tripled",
    takeaway: (v) => ({
      guard: n(v.last) >= 2.9 * n(v.first) && n(v.rose) >= 7,
      headline: `Women's finishes were ${pct(n(v.first), 1)} of Berlin's finishes under 3:30 in ${v.y0} and *${pct(n(v.last), 1)}* in ${v.y1}.`,
      fallback: "Women's share of finishes under 3:30, year by year.",
    }),
  },
  'new-york-2021-returners': {
    title: 'In New York 2021, more had a New York past',
    takeaway: (v) => ({
      guard: n(v.r21) > n(v.usual) + 0.05,
      headline: `*${pct(n(v.r21))}* of New York 2021 finishes belonged to records linked by name with a New York finish in the prior five years; the typical edition, ${pct(n(v.usual))}.`,
      fallback: 'New York finishes linked to a recent New York finish, year by year.',
    }),
  },
  'quicker-finishes-more-repeatable': {
    title: 'The quicker the finish, the more repeatable',
    takeaway: (v) => ({
      guard: n(v.fast) > 1.5 * n(v.slow) && n(v.n_fast) >= 100 && n(v.n_slow) >= 100,
      headline: `After a finish under 3:00, *${pct(n(v.fast))}* of next finishes by the same record linked by name came within 2% of it; after 5:00–6:00, ${pct(n(v.slow))}.`,
      fallback: 'How close the next linked finish came to the earlier one, by finish band.',
    }),
  },
  'same-race-different-year': {
    title: 'Sustained slowdowns swing from year to year',
    takeaway: (v) => ({
      guard: n(v.n20) >= n(v.races) / 2 && n(v.hi) - n(v.lo) >= n(v.swing),
      headline: `${v.race}'s sustained slowdown share ran *from ${pct(n(v.lo))} to ${pct(n(v.hi))}* across editions, highest in ${v.hi_year} and lowest in ${v.lo_year}.`,
      fallback: 'Sustained slowdown share per edition, race by race.',
    }),
  },
  'just-over-3-then-next': {
    title: 'Next time, no jump between 2:59 and 3:00',
    takeaway: (v) => ({
      guard: n(v.step) < 1.5 * n(v.mean_step) && n(v.step) <= n(v.max_step),
      headline: `For records linked by name, the next finish was under 3:00 after ${pct(n(v.under))} of 2:59 finishes and ${pct(n(v.over))} of 3:00 ones: *no jump at the mark*.`,
      fallback: 'The next linked finish under 3:00, by the minute of the earlier finish.',
    }),
  },
  'quicker-second-20k-again': {
    title: 'Quicker second 20Ks came round again more often',
    takeaway: (v) => ({
      guard: n(v.after) > 2 * n(v.other) && n(v.ratio) >= 2,
      headline: `After a quicker 20–40K than 0–20K, records linked by name did it again *${ratio(n(v.ratio), 1)}* as often.`,
      fallback: 'The next linked finish, after a quicker or a slower second 20K.',
    }),
  },
  'same-records-years-later': {
    title: 'Years on, names first seen older lost more',
    takeaway: (v) => ({
      guard: n(v.gap) > 900 && n(v.gap_early) > 900 && n(v.gap_late) > 900 && n(v.n_young) >= 100 && n(v.n50) >= 100 && n(v.rising) === 1 && n(v.fifties) >= 90 && n(v.young) <= -90,
      headline: `Eight years on, records linked by name first seen at 50–59 were *${mins(v.fifties)}* behind their first finish; at 18–29, ${mins(v.young)} ahead.`,
      fallback: 'Change from a linked record’s first finish, by years since and age at the first.',
    }),
  },
};
