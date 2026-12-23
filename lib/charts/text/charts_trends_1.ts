import type { ChartText } from '../types';
import { shareText } from '../share';
import { count, countWord, pct, ratio } from '@/lib/nuggets/format';

const n = (v: number | string) => Number(v);

/** The words of the Top 100 charts' trends batch 1. */
export const CHARTS_TRENDS_1_TEXT: Record<string, ChartText> = {
  'sub-3-went-mainstream': {
    title: 'More of men’s finishes now come in under 3:00',
    takeaway: (v) => ({
      guard: n(v.ratio) > 1.3 && n(v.min_ratio) > 1 && n(v.rose) === n(v.races) && n(v.n_min) >= 100,
      headline: `The share of men’s finishes under 3:00 rose in all ${countWord(n(v.races))} big races, to a median *${ratio(n(v.ratio), 1)}* its 2013–19 level in 2022–25.`,
      fallback: 'The share of men’s finishes under 3:00 in eight big races, 2022–25 against 2013–19.',
    }),
  },
  'slowdowns-run-in-streaks': {
    title: 'Sustained slowdowns run in streaks',
    takeaway: (v) => ({
      guard: n(v.three) > 3 * n(v.none) && n(v.n3) >= 100 && n(v.records) >= 100,
      headline: `In records linked by name, a 4th finish had a sustained slowdown *${pct(n(v.three))}* of the time after three with one, ${pct(n(v.none))} after none.`,
      fallback: 'The fourth linked finish of records linked by name, by how many of the three before it had a sustained slowdown.',
    }),
  },
  'place-in-the-field-sticks': {
    title: 'Quick finishers repeat, and so do slow ones',
    takeaway: (v) => ({
      guard: n(v.front) > 0.5 && n(v.back) > 0.5 && n(v.cross) < 0.05,
      headline: `In records linked by name, *${pct(n(v.front))}* of quickest-fifth finishes were followed by another in the quickest fifth.`,
      fallback: 'The fifth of the field by finish time of each finish, and of the next finish in the same record linked by name.',
    }),
  },
  'fields-halved-in-2021': {
    title: 'Finishes fell in 2021, then topped 2019',
    takeaway: (v) => ({
      guard: n(v.med) <= 0.6 && n(v.high21) < 1 && n(v.ny21) < 0.5 && n(v.ny_latest) > 1 && n(v.bigger) === n(v.races) && n(v.races) >= 5 && n(v.races) <= 11,
      headline: `New York recorded *${pct(n(v.ny21))}* of its 2019 finishes in 2021 and ${pct(n(v.ny_latest))} in ${n(v.ny_year)}; all ${countWord(n(v.races))} races shown have since topped 2019.`,
      fallback: 'Complete finishes in 2021 and in the latest edition against 2019, race by race.',
    }),
  },
  'even-pacing-rose-since-2019': {
    title: 'Even pacing became more common after 2019',
    takeaway: (v) => ({
      guard: n(v.up) >= n(v.races) - 1 && n(v.a1) > n(v.a0),
      headline: `In ${countWord(n(v.up))} of ${countWord(n(v.races))} big races, even pacing was more common in 2022–25 than in 2013–19: *${pct(n(v.a1))}* against ${pct(n(v.a0))} in Amsterdam.`,
      fallback: 'Even-paced finishes in eight big races, 2013–19 against 2022–25.',
    }),
  },
  'quicker-every-time': {
    // The title says it in plain words (December 22, 2026; it was "Rare streaks, not random", which a list of titles left a reader to decode).
    title: 'Getting quicker every time is rare',
    takeaway: (v) => ({
      guard: n(v.dec) < 0.05 && n(v.vs_random) > 2 && n(v.records) >= 100,
      headline: `${pct(n(v.dec), 1)} of records linked by name got quicker every time over their first five finishes: *${ratio(n(v.vs_random), 1)}* a random order.`,
      fallback: 'Records linked by name with five or more finishes, by the order of their first five linked finishes.',
    }),
  },
  'womens-share-rose-in-most-races': {
    title: 'Women’s share rose almost everywhere',
    // The title while the guard fails (November 14, 2026: it fails on the combined release; the reading and its
    // guard are unchanged and return when the data meet them).
    neutral: 'Women’s share, earliest and latest edition',
    takeaway: (v) => ({
      guard: n(v.up) >= 0.75 * n(v.races) && n(v.c1) > n(v.c0) + 0.05 && n(v.c1_year) - n(v.c0_year) >= 10,
      headline: `Women’s share of finishes rose in ${count(n(v.up))} of ${count(n(v.races))} races whose editions span 10+ years; in Copenhagen, from ${pct(n(v.c0))} in ${n(v.c0_year)} to *${pct(n(v.c1))}* in ${n(v.c1_year)}.`,
      fallback: 'Women’s share of finishes, in each race’s first and latest edition.',
    }),
  },
  'five-races-in-same-share': {
    title: 'Slowdowns are as common at a fifth finish',
    takeaway: (v) => ({
      guard: Math.abs(n(v.fifth) - n(v.first)) < 0.03 && n(v.high) - n(v.low) < 0.05 && n(v.n) >= 100,
      headline: `In records linked by name, ${shareText(n(v.first))} of first finishes had a sustained slowdown; at the fifth, *${shareText(n(v.fifth))}*.`,
      fallback: 'Sustained slowdown share at each of the first five finishes of records linked by name.',
    }),
  },
  'new-york-got-younger': {
    title: 'New York’s under-30 and 60+ shares both rose',
    takeaway: (v) => ({
      guard: n(v.u1) > n(v.hi_early) + 0.04 && n(v.o1) > n(v.o0) + 0.01,
      headline: `From ${n(v.y0)} to ${n(v.y1)}, the under-30s’ share of New York finishes rose from ${pct(n(v.u0))} to *${pct(n(v.u1))}*, and the over-60s’ from ${pct(n(v.o0))} to ${pct(n(v.o1))}.`,
      fallback: 'The share of New York finishes with a recorded age under 30 and at 60 or older, year by year.',
    }),
  },
};
