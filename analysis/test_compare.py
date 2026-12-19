"""Compare your finish: the builder's pure parts on small hand-made groups (analysis/build_compare.py)."""
import unittest

import numpy as np

import build_compare as B


class CompareBuilder(unittest.TestCase):
    def test_distribution_bins_whole_minutes(self):
        d = B.distribution([5400, 5459, 5460, 7199, 7200, 28799, 28800, 40000])
        self.assertEqual((d['n'], d['after']), (8, 2))
        self.assertEqual(len(d['bins']), B.LAST_MINUTE - B.FIRST_MINUTE + 1)
        self.assertEqual((d['bins'][0], d['bins'][1], d['bins'][29], d['bins'][30], d['bins'][-1]), (2, 1, 1, 1, 1))
        self.assertEqual(sum(d['bins']) + d['after'], d['n'])

    def test_a_finish_before_the_first_bin_stops_the_build(self):
        with self.assertRaises(ValueError):
            B.distribution([5399])

    def test_groups_keep_the_floor_and_never_guess(self):
        n = 250
        finish = np.full(n, 14400.0)
        gender = np.array([2] * 120 + [1] * 99 + [0] * 31, dtype=np.uint8)           # 120 women, 99 men, 31 not recorded
        age = np.array([35.0] * 100 + [39.0] * 20 + [np.nan] * 130)                  # 120 aged 30 to 39, all women
        counts, groups = B.groups_of(finish, gender, age)
        self.assertEqual(counts[0][0], 250)
        self.assertEqual((counts[1][0], counts[2][0]), (120, 99))
        self.assertEqual(counts[0][2], 120)
        self.assertEqual(sorted(groups), ['all.30-39', 'all.all', 'women.30-39', 'women.all'])   # 99 men: counted, not published
        self.assertEqual(sum(counts[0][1:]), 120)                                    # no age: all ages only

    def test_age_bands_are_decades_from_18_to_89(self):
        ages = np.array([17.0, 18.0, 29.0, 30.0, 69.0, 70.0, 89.0, 90.0, np.nan])
        got = [int(B.age_mask(ages, lo, hi).sum()) for _, lo, hi in B.AGES]
        self.assertEqual(got, [9, 2, 1, 0, 0, 1, 2])

    def test_slower_from_counts_that_minute_and_later(self):
        d = B.distribution([14399, 14400, 14459, 14460, 30000])
        self.assertEqual([B.slower_from(d, m) for m in (90, 239, 240, 241, 480)], [5, 5, 4, 2, 1])

    def test_course_extremes_compare_exact_shares_and_break_ties_in_order(self):
        a = B.distribution([14400] * 3 + [18000] * 1)     # at 4:01: 1 of 4 at that time or slower
        b = B.distribution([14400] * 1 + [18000] * 3)     # 3 of 4
        c = B.distribution([14400] * 2 + [18000] * 6)     # 6 of 8, equal to b
        rows = B.course_extremes([('a', a), ('b', b), ('c', c)])
        self.assertEqual(len(rows), B.LAST_MINUTE + 2 - B.FIRST_MINUTE)
        self.assertEqual(rows[241 - B.FIRST_MINUTE], [1, 3, 0, 1])
        self.assertEqual(rows[0], [0, 4, 0, 4])           # every finish is at 1:30 or slower: all equal, the first race


if __name__ == '__main__':
    unittest.main()
