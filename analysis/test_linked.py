"""Tests for the linked-records builders (docs/LINKED_RECORDS.md) on small synthetic fixtures: the pair model (known
readings, order terms and drift recovered; the floors; the largest connected set; readings the pairs do not determine),
the one-marathon-per-year rule, recorded bests, the age rule (exact birth years only, age-group floors never), the
verdicts, every floor, and the scan of what may be published.
Run: python3 -I -m unittest discover -s analysis -p 'test_linked*.py'
"""
from __future__ import annotations

import math
import unittest

import numpy as np
import pandas as pd

import linked_again as la
import linked_common as lc
import linked_histories as lh
import linked_model as lm
import linked_races as lr
import linked_return as lret
import linked_reviews as lrev


def results_frame(rows):
    """rows: (person, edition, year, fin[, sex, high, exact_yob, eligible, slow, n_any]) -> the builders' results frame."""
    cols = ['person', 'edition', 'year', 'fin', 'sex', 'high', 'exact_yob', 'eligible', 'slow', 'n_any']
    defaults = [None, None, None, None, 1, True, -1, False, False, 0]
    data = [list(r) + defaults[len(r):] for r in rows]
    f = pd.DataFrame(data, columns=cols).sort_values(['person', 'year', 'edition']).reset_index(drop=True)
    f['first_any'] = f.groupby('person').year.transform('min')
    return f.astype({'person': np.int32, 'edition': np.int32, 'year': np.int16, 'fin': float, 'sex': np.int8, 'high': bool,
                     'exact_yob': np.int16, 'eligible': bool, 'slow': bool, 'n_any': np.int32})


def keyed(t, series=None):
    """A unit table with the race keys the builders group by: the label, or the label and a series (plan decision D29)."""
    t = t.copy()
    t['series'] = pd.Series([None] * len(t) if series is None else list(series), index=t.index, dtype=object)
    t['rkey'] = [label if name is None else f'{label}\x1f{name}' for label, name in zip(t.label, t.series)]
    return t


class Synthetic:
    """Runners with two results each, generated from the model itself: a later result carries its race's order term
    and the drift, an earlier one the opposite order term."""

    def __init__(self, seed=7, races=4, years=(2015, 2016, 2017, 2018), per_link=130, noise=0.0, same_year=40):
        rng = np.random.default_rng(seed)
        self.units = [(r, y) for r in range(races) for y in years]
        self.unit_code = {u: i for i, u in enumerate(self.units)}
        self.group_of_unit = np.array([u[0] for u in self.units])
        self.beta = rng.normal(0, 0.03, len(self.units))
        self.kappa = rng.normal(0, 0.01, races)
        self.gamma = np.array([0.004, 0.011])
        person, unit, year, lf = [], [], [], []
        pid = 0
        for a in self.units:
            for b in self.units:
                gap = b[1] - a[1]
                if a == b or gap < 0 or gap > 2 or (gap == 0 and a[0] >= b[0]):
                    continue
                n = same_year if gap == 0 else per_link // (2 if a[0] == b[0] else 4)
                for _ in range(n):
                    ability = rng.normal(9.6, 0.15)
                    ta = ability + self.beta[self.unit_code[a]] + rng.normal(0, noise)
                    tb = ability + self.beta[self.unit_code[b]] + rng.normal(0, noise)
                    if gap > 0:
                        ta -= self.kappa[a[0]]
                        tb += self.kappa[b[0]] + self.gamma[gap - 1]
                    person += [pid, pid]
                    unit += [self.unit_code[a], self.unit_code[b]]
                    year += [a[1], b[1]]
                    lf += [ta, tb]
                    pid += 1
        order = np.lexsort((unit, year, person))
        self.person, self.unit, self.year, self.lf = (np.array(x)[order] for x in (person, unit, year, lf))

    def fit(self, **kw):
        return lm.fit(self.person, self.unit, self.group_of_unit, self.year, self.lf, **kw)

    def truth(self, f):
        """The true readings of the fitted editions under the model's two rules for them (mean zero, no trend over the
        years, both pair-weighted), and the trend those rules move into the drift."""
        return normalised(self.beta[f.units], f.years, f.unit_weight)


def normalised(beta, years, w):
    b = beta - (beta * w).sum() / w.sum()
    yc = years - (years * w).sum() / w.sum()
    trend = (b * yc * w).sum() / (yc * yc * w).sum()
    return b - trend * yc, trend


class PairModel(unittest.TestCase):
    def test_pairs_are_within_two_calendar_years_of_one_runner(self):
        person = np.array([0, 0, 0, 0, 1, 1, 2])
        year = np.array([2010, 2011, 2011, 2014, 2012, 2014, 2013])
        i, j = lm.build_pairs(person, year)
        self.assertEqual(sorted(zip(i.tolist(), j.tolist())), [(0, 1), (0, 2), (1, 2), (4, 5)])   # 2010-2014 and 2011-2014 are three or more apart
        with self.assertRaises(lc.LinkedError):
            lm.build_pairs(np.array([1, 0]), np.array([2010, 2010]))

    def test_known_readings_order_terms_and_drift_are_recovered(self):
        s = Synthetic()
        f = s.fit()
        self.assertEqual(len(f.units), len(s.units))
        truth, trend = s.truth(f)
        np.testing.assert_allclose(f.beta, truth, atol=1e-9)
        shift = f.kappa[0] - s.kappa[0]
        np.testing.assert_allclose(f.kappa, s.kappa + shift, atol=1e-9)        # the order terms, up to their shared constant
        # ... which the drift takes with twice its opposite, beside the trend the readings may not carry
        np.testing.assert_allclose(f.gamma, s.gamma + trend * np.array([1.0, 2.0]) - 2 * shift, atol=1e-9)
        # the reading when a race came first and when it came second differ by twice the order term
        first, second = f.beta[0] - f.kappa[0], f.beta[0] + f.kappa[0]
        self.assertAlmostEqual(second - first, 2 * (s.kappa[0] + shift), places=9)

    def test_a_trend_over_the_years_is_not_in_the_readings(self):
        # Every edition 0.4% slower per calendar year: the pairs cannot tell that from runners slowing 0.4% a year,
        # so the readings stay as they were and the drift takes it.
        s = Synthetic()
        f = s.fit()
        years = np.array([u[1] for u in s.units])
        tilted = s.lf + 0.004 * (years[s.unit] - 2015)
        g = lm.fit(s.person, s.unit, s.group_of_unit, s.year, tilted)
        np.testing.assert_allclose(g.beta, f.beta, atol=1e-9)
        np.testing.assert_allclose(g.kappa, f.kappa, atol=1e-9)
        np.testing.assert_allclose(g.gamma, f.gamma + 0.004 * np.array([1.0, 2.0]), atol=1e-9)
        w = f.unit_weight
        self.assertAlmostEqual(float((f.beta * w).sum()), 0.0, places=9)
        self.assertAlmostEqual(float((f.beta * w * (f.years - (f.years * w).sum() / w.sum())).sum()), 0.0, places=9)

    def test_noise_leaves_the_readings_near_the_truth_and_the_bootstrap_brackets_them(self):
        s = Synthetic(noise=0.05, per_link=400)
        f = s.fit(boot=60)
        truth, _ = s.truth(f)
        self.assertLess(np.abs(f.beta - truth).max(), 0.02)
        spread = f.boot_beta.std(axis=0, ddof=1)
        self.assertTrue(0.4 < np.abs(f.beta - truth).mean() / spread.mean() < 1.6)   # the draws spread as far as the errors do
        self.assertLess(np.abs(f.boot_beta.mean(axis=0) - f.beta).max(), 0.5 * spread.max())
        again = s.fit(boot=60)
        np.testing.assert_array_equal(f.boot_beta, again.boot_beta)            # a fixed seed: the same draws on every run

    def test_the_fit_equals_a_dense_weighted_least_squares(self):
        s = Synthetic(seed=3, races=3, years=(2015, 2016, 2017), per_link=110, noise=0.03, same_year=110)
        f = s.fit()
        i, j = lm.build_pairs(s.person, s.year)
        k = np.bincount(s.person[np.unique(np.r_[i, j])])
        w = 2.0 / k[s.person[i]]
        S, G = len(s.units), 3
        X = np.zeros((len(i), S + G + 2))
        gap = s.year[j] - s.year[i]
        X[np.arange(len(i)), s.unit[j]] += 1
        X[np.arange(len(i)), s.unit[i]] -= 1
        pos = gap > 0
        np.add.at(X, (np.flatnonzero(pos), S + s.group_of_unit[s.unit[i[pos]]]), 1)
        np.add.at(X, (np.flatnonzero(pos), S + s.group_of_unit[s.unit[j[pos]]]), 1)
        X[np.flatnonzero(pos), S + G + gap[pos] - 1] = 1
        d = s.lf[j] - s.lf[i]
        sol = np.linalg.lstsq(X * np.sqrt(w)[:, None], d * np.sqrt(w), rcond=None)[0]
        np.testing.assert_allclose(f.beta, normalised(sol[:S], f.years, f.unit_weight)[0], atol=1e-8)   # readings, under the same two rules
        np.testing.assert_allclose(f.kappa - f.kappa[0], sol[S:S + G] - sol[S], atol=1e-8)   # order terms, as differences
        self.assertEqual(f.pairs, len(i))
        self.assertEqual(f.same_year_pairs, int((~pos).sum()))

    def test_an_edition_needs_one_hundred_connecting_runners(self):
        s = Synthetic(races=3, years=(2015, 2016, 2017))
        thin = len(s.units)   # a new edition of race 0 in 2018, tied to one fitted edition by 99 runners
        base = s.unit_code[(1, 2017)]
        def with_extra(n):
            pid = s.person.max() + 1 + np.arange(n)
            person = np.r_[s.person, pid, pid]
            unit = np.r_[s.unit, np.full(n, base), np.full(n, thin)]
            year = np.r_[s.year, np.full(n, 2017), np.full(n, 2018)]
            lf = np.r_[s.lf, np.full(n, 9.5), np.full(n, 9.6)]
            order = np.lexsort((unit, year, person))
            return lm.fit(person[order], unit[order], np.r_[s.group_of_unit, 0], year[order], lf[order])
        self.assertNotIn(thin, with_extra(99).units.tolist())
        self.assertEqual(with_extra(99).dropped['under_connected_floor'], 1)
        self.assertIn(thin, with_extra(100).units.tolist())

    def test_only_the_largest_connected_set_of_editions_is_fitted(self):
        s = Synthetic(races=3, years=(2015, 2016, 2017))
        n, e1, e2, e3 = 150, len(s.units), len(s.units) + 1, len(s.units) + 2   # an island: three editions of a fourth race
        pid = s.person.max() + 1 + np.arange(3 * n)
        person = np.r_[s.person, pid, pid]
        unit = np.r_[s.unit, np.repeat([e1, e1, e2], n), np.repeat([e2, e3, e3], n)]
        year = np.r_[s.year, np.repeat([2015, 2015, 2016], n), np.repeat([2016, 2017, 2017], n)]
        lf = np.r_[s.lf, np.full(3 * n, 9.5), np.full(3 * n, 9.55)]
        order = np.lexsort((unit, year, person))
        f = lm.fit(person[order], unit[order], np.r_[s.group_of_unit, 3, 3, 3], year[order], lf[order])
        self.assertEqual(f.dropped['outside_largest_component'], 3)
        self.assertFalse({e1, e2, e3} & set(f.units.tolist()))

    def test_a_race_seen_only_as_the_later_race_is_not_fitted(self):
        # A race whose one edition is in the last year: every pair has it second, so its reading cannot be told from its order term.
        s = Synthetic(races=3, years=(2015, 2016, 2017))
        n, new = 200, len(s.units)
        pid = s.person.max() + 1 + np.arange(2 * n)
        earlier = np.r_[np.full(n, s.unit_code[(0, 2017)]), np.full(n, s.unit_code[(1, 2016)])]
        person = np.r_[s.person, pid, pid]
        unit = np.r_[s.unit, earlier, np.full(2 * n, new)]
        year = np.r_[s.year, np.r_[np.full(n, 2017), np.full(n, 2016)], np.full(2 * n, 2018)]
        lf = np.r_[s.lf, np.full(2 * n, 9.5), np.full(2 * n, 9.58)]
        order = np.lexsort((unit, year, person))
        f = lm.fit(person[order], unit[order], np.r_[s.group_of_unit, 3], year[order], lf[order])
        self.assertEqual(f.dropped['undetermined'], 1)
        self.assertNotIn(new, f.units.tolist())
        np.testing.assert_allclose(f.beta, s.truth(f)[0], atol=1e-9)   # the editions that stay keep their true readings

    def test_two_results_in_one_edition_are_refused(self):
        with self.assertRaises(lc.LinkedError):
            lm.fit(np.array([0, 0]), np.array([0, 0]), np.array([0]), np.array([2015, 2015]), np.array([9.5, 9.6]))


class Readings(unittest.TestCase):
    def test_against_the_other_years(self):
        np.testing.assert_allclose(lr.against_others(np.array([1.0, 2.0, 6.0])), [1 - 4, 2 - 3.5, 6 - 1.5])
        np.testing.assert_allclose(lr.against_others(np.array([[0.0, 1.0], [2.0, 5.0]])), [[-1, 1], [-3, 3]])

    def test_a_year_is_fast_or_slow_only_when_its_interval_clears_one_percent(self):
        self.assertEqual(lr.year_verdict(1.2, 3.0, 1.0), 'slow')
        self.assertEqual(lr.year_verdict(1.2, 3.0, None), 'slow')
        self.assertIsNone(lr.year_verdict(1.0, 3.0, 1.0))        # touching the margin is not clearing it
        self.assertIsNone(lr.year_verdict(1.2, 3.0, -0.1))       # the high-links reading points the other way
        self.assertEqual(lr.year_verdict(-3.0, -1.01, -2.0), 'fast')
        self.assertEqual(lr.year_verdict(-0.9, 0.9, None), 'usual')
        self.assertIsNone(lr.year_verdict(-0.9, 1.0, None))
        self.assertIsNone(lr.year_verdict(-1.5, 2.5, None))

    def race(self, **over):
        r = {'reading_pct': -2.0, 'lo_pct': -3.0, 'hi_pct': -1.0, 'boot_lo_pct': -2.4, 'boot_hi_pct': -1.6, 'earlier_pct': -1.5, 'later_pct': -2.5,
             'variants': {'verified': {'editions': 5, 'reading_pct': -1.9}, 'high': {'editions': 5, 'reading_pct': -2.2}, 'wider': None}}
        r.update(over)
        return r

    def test_a_race_reads_faster_or_slower_only_under_every_guard(self):
        self.assertEqual(lr.race_verdict(self.race()), 'faster')
        self.assertIsNone(lr.race_verdict(self.race(hi_pct=0.1)))                 # the interval across editions holds zero
        self.assertIsNone(lr.race_verdict(self.race(boot_hi_pct=0.1)))            # the runner bootstrap holds zero
        self.assertIsNone(lr.race_verdict(self.race(earlier_pct=0.4)))            # first and second disagree in sign
        self.assertIsNone(lr.race_verdict(self.race(variants={'verified': {'editions': 4, 'reading_pct': 0.3}, 'high': None, 'wider': None})))
        self.assertEqual(lr.race_verdict(self.race(variants={'verified': None, 'high': None, 'wider': {'editions': 9, 'reading_pct': 4.0}})), 'faster')
        slower = self.race(reading_pct=2.0, lo_pct=1.0, hi_pct=3.0, boot_lo_pct=1.6, boot_hi_pct=2.4, earlier_pct=1.5, later_pct=2.5,
                           variants={'verified': None, 'high': None, 'wider': None})
        self.assertEqual(lr.race_verdict(slower), 'slower')

    def test_about_the_same_needs_everything_inside_the_band(self):
        same = self.race(reading_pct=0.2, lo_pct=-0.9, hi_pct=1.3, boot_lo_pct=-0.1, boot_hi_pct=0.5, earlier_pct=-0.4, later_pct=0.8)
        self.assertEqual(lr.race_verdict(same), 'about_the_same')
        self.assertIsNone(lr.race_verdict({**same, 'hi_pct': 2.0}))               # a wide interval says nothing, not "the same"
        self.assertIsNone(lr.race_verdict({**same, 'later_pct': 2.3}))

    def test_the_interval_of_a_race_uses_students_t(self):
        # the table: the density integrated to the tabulated point gives 97.5%
        for df in (1, 2, 3, 4, 10, 30, 60):
            x = np.linspace(-400, lc.T975[df - 1], 2_000_001)
            density = math.gamma((df + 1) / 2) / (math.sqrt(df * math.pi) * math.gamma(df / 2)) * (1 + x * x / df) ** (-(df + 1) / 2)
            area = float(((density[1:] + density[:-1]) / 2 * np.diff(x)).sum())
            self.assertAlmostEqual(area + (0.5 - math.atan(400 / math.sqrt(df)) / math.pi if df == 1 else 0.0), 0.975, places=3)
        self.assertEqual(lc.t_multiplier(3), 4.3027)
        self.assertEqual(lc.t_multiplier(61), 2.0003)
        self.assertEqual(lc.t_multiplier(62), 2.0)
        self.assertTrue(all(a > b >= 2.0 for a, b in zip(lc.T975, lc.T975[1:])))   # never narrower than two standard errors
        with self.assertRaises(lc.LinkedError):
            lc.t_multiplier(1)

    def test_an_edition_far_from_its_race_is_held_and_enters_nothing(self):
        t = keyed(pd.DataFrame({'label': ['A'] * 5 + ['B'] * 2, 'basis': ['chip_or_net'] * 7, 'year': [2015, 2016, 2017, 2018, 2019, 2015, 2016],
                                'beta': [0.0, 0.01, -0.01, 0.005, 0.08, 0.0, 0.5], 'code': np.arange(7), 'pos': np.arange(7)}))
        held = lr.held_outliers(t)
        self.assertEqual(held.tolist(), [False, False, False, False, True, False, False])   # B has two editions: no median to hold against
        self.assertAlmostEqual(lr.from_median(t)[4], 100 * math.expm1(0.08 - 0.005), places=9)
        self.assertTrue(np.isnan(lr.from_median(t)[5]))
        groups = lr.comparison_groups(t, frozenset(t.code[held].tolist()))
        self.assertEqual({k: v.tolist() for k, v in groups.items()}, {('A', 'chip_or_net'): [0, 1, 2, 3]})

    def test_editions_are_compared_only_on_the_same_timing_basis(self):
        t = keyed(pd.DataFrame({'label': ['A'] * 7, 'basis': ['chip_or_net'] * 3 + ['gun'] * 3 + [None], 'year': list(range(2010, 2017)),
                                'beta': np.zeros(7), 'code': np.arange(7), 'pos': np.arange(7)}))
        groups = lr.comparison_groups(t)
        self.assertEqual({k: v.tolist() for k, v in groups.items()}, {('A', 'chip_or_net'): [0, 1, 2], ('A', 'gun'): [3, 4, 5]})
        self.assertEqual(lr.comparison_groups(t, min_editions=4), {})

    def test_runners_that_tie_a_race_to_other_races_are_counted_each_way(self):
        # editions 0 and 1 are race A (2015, 2016), 2 is race B (2016), 3 is race C (2017)
        t = pd.DataFrame({'race': [0, 0, 1, 2], 'pos': np.arange(4)})
        fit = lm.Fit(units=np.arange(4), groups=np.arange(3), years=np.array([2015, 2016, 2016, 2017]), beta=np.zeros(4), kappa=np.zeros(3),
                     gamma=np.zeros(2), unit_weight=np.ones(4), runners=np.ones(4), pairs=6, people=5, same_year_pairs=1, dropped={},
                     pair_person=np.array([0, 1, 1, 2, 3, 4]), pair_ua=np.array([0, 0, 1, 1, 2, 0]), pair_ub=np.array([1, 3, 3, 2, 3, 2]),
                     pair_gap=np.array([1, 2, 1, 0, 1, 1]))
        # runner 0: A then A (the same race: not counted); runner 1: A then C, twice (one runner); runner 2: A and B in one year (no order);
        # runner 3: B then C (not A); runner 4: A then B
        self.assertEqual(lr.people_by_way(fit, t, np.array([0, 1])), (2, 0))
        self.assertEqual(lr.people_by_way(fit, t, np.array([2])), (1, 1))
        self.assertEqual(lr.people_by_way(fit, t, np.array([3])), (0, 2))

    def test_the_relation_inside_races_removes_each_race_mean(self):
        frame = keyed(pd.DataFrame({'label': ['A'] * 3 + ['B'] * 3 + ['C'] * 2, 'basis': ['chip_or_net'] * 8,
                                    'x': [1.0, 2.0, 3.0, 11.0, 12.0, 13.0, 50.0, 90.0], 'y': [10.0, 20.0, 30.0, 0.0, 10.0, 20.0, 5.0, 500.0]}))
        rel = lr.within_relation(frame, 'x', 'y', 3)
        self.assertEqual((rel['editions'], rel['groups'], rel['r'], rel['slope']), (6, 2, 1.0, 10.0))
        self.assertIsNone(lr.within_relation(frame, 'x', 'y', 4))

    def test_a_label_with_a_series_note_is_two_races(self):
        # One label, two races (plan decision D29): four spring years near 0 and four autumn years near +8%.
        frame = pd.DataFrame({'label': ['W'] * 8 + ['X'] * 3, 'basis': ['chip_or_net'] * 11, 'year': list(range(2015, 2023)) + [2017, 2019, 2021],
                              'beta': [0.0, 0.01, -0.01, 0.005, 0.08, 0.09, 0.075, 0.085, 0.0, 0.0, 0.0], 'code': np.arange(11), 'pos': np.arange(11)})
        whole = keyed(frame)
        # read as one race, the autumn years would sit far from the label's median and the comparison would mix the two
        self.assertEqual(list(lr.comparison_groups(whole)), [('W', 'chip_or_net'), ('X', 'chip_or_net')])
        self.assertGreater(np.abs(lr.from_median(whole)[:8]).max(), 4.0)
        split = keyed(frame, ['Spring'] * 4 + ['Autumn'] * 4 + [None] * 3)
        groups = lr.comparison_groups(split)
        self.assertEqual({k: v.tolist() for k, v in groups.items()},
                         {('W\x1fAutumn', 'chip_or_net'): [4, 5, 6, 7], ('W\x1fSpring', 'chip_or_net'): [0, 1, 2, 3], ('X', 'chip_or_net'): [8, 9, 10]})
        self.assertLess(np.abs(lr.from_median(split)[:8]).max(), 1.6)                 # each year against the median of its own series
        self.assertFalse(lr.held_outliers(split).any())
        np.testing.assert_allclose(lr.against_others(split.beta.to_numpy()[groups[('W\x1fSpring', 'chip_or_net')]]).sum(), 0, atol=1e-12)
        # the model's race codes: one per race key, so each series takes its own order term
        split['code'] = np.arange(len(split))
        self.assertEqual(lr.race_codes(split).tolist(), [1] * 4 + [0] * 4 + [2] * 3)
        self.assertEqual(lr.race_codes(whole).tolist(), [0] * 8 + [1] * 3)
        with self.assertRaises(lc.LinkedError):
            lr.race_codes(frame)                                                    # a table without race keys is refused, never read by label
        # the split of readings into race and year levels gives each series its own level (X ties the two series' years together)
        two = lr.TwoWay(split, np.ones(len(split)))
        self.assertEqual(two.groups, [('W\x1fAutumn', 'chip_or_net'), ('W\x1fSpring', 'chip_or_net'), ('X', 'chip_or_net')])
        rel = lr.within_relation(split.assign(x=np.arange(11.0), y=np.arange(11.0) * 2), 'x', 'y', 3)
        self.assertEqual((rel['editions'], rel['groups']), (11, 3))


class RaceLevels(unittest.TestCase):
    RHO = {'A': -0.02, 'B': 0.01, 'C': 0.03}
    TAU = {2014: 0.004, 2015: -0.006, 2016: 0.010, 2017: 0.0, 2018: -0.012, 2019: 0.007}

    def table(self, years_of=None):
        rows = []
        for label, rho in self.RHO.items():
            for year, tau in self.TAU.items():
                if years_of is None or year in years_of[label]:
                    rows.append({'label': label, 'basis': 'chip_or_net', 'year': year, 'beta': rho + tau})
        t = pd.DataFrame(rows)
        t['code'] = np.arange(len(t))
        t['pos'] = np.arange(len(t))
        return keyed(t)

    def test_race_and_year_levels_are_recovered(self):
        t = self.table()
        two = lr.TwoWay(t, np.ones(len(t)))
        rho, tau, resid = two.split(t.beta.to_numpy())
        self.assertEqual(two.groups, [(x, 'chip_or_net') for x in 'ABC'])
        mean_tau = np.mean(list(self.TAU.values()))
        np.testing.assert_allclose(rho, [v + mean_tau for v in self.RHO.values()], atol=1e-12)   # the year levels have mean zero
        np.testing.assert_allclose(tau, [v - mean_tau for v in self.TAU.values()], atol=1e-12)
        np.testing.assert_allclose(resid, 0, atol=1e-12)
        draws = np.vstack([t.beta.to_numpy(), t.beta.to_numpy() + 0.5])
        np.testing.assert_allclose(two.split(draws)[0][1] - two.split(draws)[0][0], 0.5, atol=1e-12)   # many draws at once

    def test_a_race_is_read_against_the_other_races_of_the_same_years(self):
        # A is seen in the early years only and C in the late ones: their plain means carry the years they were seen in.
        t = self.table({'A': {2014, 2015, 2016, 2017}, 'B': set(self.TAU), 'C': {2016, 2017, 2018, 2019}})
        two = lr.TwoWay(t, np.ones(len(t)))
        rho, _, _ = two.split(t.beta.to_numpy())
        np.testing.assert_allclose(rho - rho[1], [-0.03, 0.0, 0.02], atol=1e-12)
        plain = t.groupby('label').beta.mean()
        self.assertGreater(abs((plain['A'] - plain['B']) + 0.03), 1e-3)
        # ... and a trend over the years that every edition shares moves no race against another
        tilted = t.beta.to_numpy() + 0.004 * (t.year.to_numpy() - 2014)
        rho2, _, _ = two.split(tilted)
        np.testing.assert_allclose(rho2 - rho2[1], rho - rho[1], atol=1e-12)

    def test_the_standard_error_allows_for_thin_years(self):
        rng = np.random.default_rng(4)
        # Dense years: twelve races in every year. The leverage-corrected form is close to the plain spread over root n.
        rows = [{'label': f'R{r:02d}', 'basis': 'chip_or_net', 'year': y, 'beta': rng.normal(0, 0.02)} for r in range(12) for y in range(2010, 2020)]
        t = keyed(pd.DataFrame(rows))
        t['code'] = t['pos'] = np.arange(len(t))
        two = lr.TwoWay(t, np.ones(len(t)))
        _, _, resid = two.split(t.beta.to_numpy())
        for gi in range(12):
            plain = resid[two.g == gi].std(ddof=1) / math.sqrt(10)
            self.assertGreaterEqual(two.level_se(resid, gi), plain)
            self.assertLess(two.level_se(resid, gi), 1.25 * plain)
        # Thin years: a race whose three years it shares with one other race only. Its year levels take half of its own
        # deviations, so the plain spread understates what is known about its level.
        thin = [{'label': 'Thin', 'basis': 'chip_or_net', 'year': y, 'beta': b} for y, b in zip((2001, 2002, 2003), (0.03, -0.02, 0.01))]
        mate = [{'label': 'R00', 'basis': 'chip_or_net', 'year': y, 'beta': 0.0} for y in (2001, 2002, 2003)]
        t2 = keyed(pd.concat([t, pd.DataFrame(thin + mate)], ignore_index=True))
        t2['code'] = t2['pos'] = np.arange(len(t2))
        two2 = lr.TwoWay(t2, np.ones(len(t2)))
        _, _, resid2 = two2.split(t2.beta.to_numpy())
        gi = two2.groups.index(('Thin', 'chip_or_net'))
        plain = resid2[two2.g == gi].std(ddof=1) / math.sqrt(3)
        self.assertGreater(two2.level_se(resid2, gi), 1.3 * plain)
        self.assertAlmostEqual(float(two2.leverage.sum()), len(two2.groups) + len(two2.years) - 1, places=8)   # the levels the split fits

    def test_only_the_largest_tied_set_of_races_and_years_is_split(self):
        t = self.table()
        island = pd.DataFrame({'label': ['Z'] * 3, 'basis': ['chip_or_net'] * 3, 'year': [1990, 1991, 1992], 'beta': [0.5, 0.5, 0.5],
                               'code': [100, 101, 102], 'pos': [18, 19, 20]})
        t = keyed(pd.concat([t, island], ignore_index=True))
        two = lr.TwoWay(t, np.ones(len(t)))
        self.assertEqual(two.groups, [(x, 'chip_or_net') for x in 'ABC'])
        self.assertEqual(len(two.pos), 18)
        held = lr.TwoWay(t, np.ones(len(t)), exclude_codes=frozenset({0}))
        self.assertEqual(len(held.pos), 17)

    def test_a_variant_fit_is_put_on_the_main_fits_rules(self):
        t = self.table()
        variant = t.iloc[2:].copy()
        variant['beta'] = variant.beta + 0.02 + 0.003 * (variant.year - 2010)     # another zero and another trend
        variant['pos'] = np.arange(len(variant))
        np.testing.assert_allclose(lr.align(variant, t, np.linspace(1, 2, len(t))), t.beta.to_numpy()[2:], atol=1e-12)


def history_of(rows):
    return lh.history(results_frame(rows))


class Histories(unittest.TestCase):
    def test_one_marathon_per_year_rule(self):
        h = history_of([(0, 0, 2015, 14000), (0, 1, 2016, 13900), (0, 2, 2016, 13800), (0, 3, 2018, 13700),
                        (1, 0, 2015, 15000), (1, 3, 2018, 14900)])
        self.assertEqual(h.one_per_year.tolist(), [False] * 4 + [True] * 2)
        self.assertEqual(h.attempt.tolist(), [1, 2, 3, 4, 1, 2])
        self.assertEqual(lh.best_counts(h), {2: (1, 1)})                        # the runner with two marathons in 2016 enters nothing
        self.assertEqual(len(lh.step_pairs(h, max_gap=None)), 1)
        self.assertEqual(len(lh.step_pairs(h)), 0)                              # 2015 to 2018 is more than two years apart

    def test_a_recorded_best_is_faster_than_every_earlier_one(self):
        h = history_of([(0, 0, 2010, 15000), (0, 1, 2011, 14000), (0, 2, 2012, 14000), (0, 3, 2013, 14500), (0, 4, 2015, 13999)])
        self.assertEqual(np.nan_to_num(h.best_prior.to_numpy(), nan=-1).tolist(), [-1, 15000, 14000, 14000, 14000])
        self.assertEqual(np.nan_to_num(h.best_year.to_numpy(), nan=-1).tolist(), [-1, 2010, 2011, 2012, 2012])   # the latest year that holds the best
        self.assertEqual(lh.best_counts(h), {2: (1, 1), 3: (1, 0), 4: (1, 0), 5: (1, 1)})                       # a tie is not a new best

    def test_a_share_is_called_only_under_its_guard(self):
        self.assertEqual(lh.share_verdict(540, 1000, 0.5, [0.53, 0.55, None]), 'more_often')
        self.assertIsNone(lh.share_verdict(540, 1000, 0.5, [0.49, 0.55, None]))      # a variant on the other side
        self.assertIsNone(lh.share_verdict(505, 1000, 0.5, []))                      # inside one point, but the interval is wider
        self.assertEqual(lh.share_verdict(50_500, 100_000, 0.5, []), 'as_often')
        self.assertEqual(lh.share_verdict(1_790, 10_000, 0.2, [0.17, 0.18, 0.19]), 'less_often')
        self.assertIsNone(lh.share_verdict(60, 110, 0.5, []))                        # 4.5 points off on 110 results: under 1.96 standard errors
        self.assertIsNone(lh.share_verdict(60, 99, 0.5, []))                         # under the floor

    def test_birth_years_come_only_from_exact_ages(self):
        person = np.array([0, 0, 0, 1, 1, 2, 2, 3, 4, 4, 4])
        exact = np.array([1980, 1981, 1981, 1975, 1977, -1, -1, 1990, 1970, 1971, -1])
        self.assertEqual(lh.birth_years(person, exact, 5).tolist(), [1981, -1, -1, 1990, 1970])   # more frequent; span over one year; none; one; tie to the earlier

    def test_age_pairs_use_exact_birth_years_and_never_an_age_group_floor(self):
        rows = []
        for p in range(3):   # runner 0: exact birth year; runner 1: only age-group floors (no exact year); runner 2: exact, two marathons in one year
            for k, year in enumerate((2010, 2011, 2012, 2014, 2018)):
                rows.append((p, k, year, 14000 * (1.01 ** (year - 2010)), 1, True, 1970 if p != 1 else -1))
        rows.append((2, 9, 2011, 15000, 1, True, 1970))
        h = lh.history(results_frame(rows))
        pairs, cross = lh.age_table(h, np.zeros(10, dtype=np.int64))
        self.assertEqual(len(pairs), 3)                                         # runner 0 only: 2010-11, 2011-12, 2012-14 (2014-18 is four years apart)
        self.assertEqual(pairs.from_attempt.tolist(), [1, 2, 3])
        np.testing.assert_allclose(pairs.rate, math.log(1.01))
        self.assertEqual(pairs.mid_age.tolist(), [40.5, 41.5, 43.0])
        self.assertEqual(pairs.seen_again.tolist(), [True, True, True])
        self.assertEqual(len(cross), 11)                                        # every result of the two runners with an exact birth year

    def test_age_bands(self):
        self.assertEqual(lh._band_index(np.array([18.0, 24.5, 25.0, 29.9, 69.5, 70.0, 85.0])).tolist(), [0, 0, 1, 1, 9, 10, 10])


def bests_fixture(n_runners=260, attempts=4, seed=5, thin_from=None):
    rng = np.random.default_rng(seed)
    rows = []
    for p in range(n_runners):
        k = attempts if thin_from is None or p < thin_from else 2
        base = rng.uniform(11000, 20000)
        for a in range(k):
            rows.append((p, a, 2010 + a, base * math.exp(rng.normal(0, 0.05)), 1 + p % 2, p % 3 != 0, 1975 if p % 4 else -1, False, False, k))
    return results_frame(rows)


class Bests(unittest.TestCase):
    def setUp(self):
        self.r = bests_fixture()
        self.editions = pd.DataFrame({'code': np.arange(4), 'tier': ['stamped', 'stamped', 'partial', 'stamped_weaker_source'], 'race': [0, 1, 2, 3]})
        ones = np.ones(len(self.r), dtype=bool)
        self.masks = {'F': ones, 'verified': self.r.edition.to_numpy() != 2, 'high': self.r.high.to_numpy(), 'complete': ones}

    def test_the_table_recounts_and_stops_where_an_attempt_is_thin(self):
        b = lh.build_bests(self.r, self.editions, self.masks)
        self.assertEqual([row['recorded_attempt'] for row in b['by_recorded_attempt']], [2, 3, 4])
        h = lh.history(self.r)
        for row in b['by_recorded_attempt']:
            a = row['recorded_attempt']
            sel = h[h.attempt == a]
            self.assertEqual(row['results'], len(sel))
            self.assertEqual(row['recorded_bests'], int((sel.fin < sel.best_prior).sum()))
            self.assertEqual(row['shuffled_share'], round(1 / a, 10))
        self.assertEqual(b['cohort']['tiers'], {'stamped': 260, 'stamped_weaker_source': 260, 'partial': 260})
        thin = bests_fixture(thin_from=99)        # only 99 runners have a third and a fourth recorded marathon
        ones = np.ones(len(thin), dtype=bool)
        b = lh.build_bests(thin, self.editions, {'F': ones, 'verified': ones, 'high': ones, 'complete': ones})
        self.assertEqual([row['recorded_attempt'] for row in b['by_recorded_attempt']], [2])
        self.assertEqual([row['from_recorded_attempt'] for row in b['steps']['by_step']], [1])

    def test_a_variant_under_the_floor_is_left_out(self):
        masks = dict(self.masks, high=self.r.person.to_numpy() < 99)
        b = lh.build_bests(self.r, self.editions, masks)
        self.assertTrue(all(row['variants']['high'] is None for row in b['by_recorded_attempt']))
        self.assertTrue(all(row['variants']['verified'] is not None for row in b['by_recorded_attempt'][:1]))

    def test_every_table_carries_its_variants(self):
        b = lh.build_bests(self.r, self.editions, self.masks)
        h = {name: lh.history(self.r[mask]) for name, mask in self.masks.items()}
        for row in b['by_years_since_previous_recorded_best']:
            self.assertEqual(sorted(row['variants']), ['complete', 'high', 'verified'])
            for name, v in row['variants'].items():
                self.assertTrue(v is None or v['results'] >= 100)
                x = h[name][h[name].one_per_year & (h[name].attempt >= 3)]
                since = np.minimum((x.year - x.best_year).to_numpy(), len(b['by_years_since_previous_recorded_best']))
                if v is not None:
                    self.assertEqual(v['results'], int((since == row['years']).sum()))
        self.assertEqual(b['new_recorded_best_size']['variants']['complete']['recorded_bests'], b['new_recorded_best_size']['recorded_bests'])
        self.assertEqual(b['steps']['first_recorded_to_second_any_years_apart']['variants']['complete']['pairs'], b['steps']['first_recorded_to_second_any_years_apart']['pairs'])
        for band in b['steps']['first_recorded_to_second_by_mean_finish']:
            self.assertEqual(band['variants']['complete']['pairs'], band['pairs'])
            self.assertTrue(band['variants']['high'] is None or band['variants']['high']['pairs'] >= 100)

    def test_the_first_step_is_banded_by_the_mean_of_the_two_finishes_only(self):
        b = lh.build_bests(self.r, self.editions, self.masks)
        bands = b['steps']['first_recorded_to_second_by_mean_finish']
        self.assertTrue(all(row['pairs'] >= 100 for row in bands))
        self.assertTrue(all(set(row) >= {'mean_finish_from_s', 'mean_finish_to_s', 'faster', 'pairs'} for row in bands))
        self.assertLessEqual(sum(row['pairs'] for row in bands), b['steps']['by_step'][0]['pairs'])

    def test_fewer_than_one_hundred_second_marathons_is_refused(self):
        r = bests_fixture(n_runners=99)
        ones = np.ones(len(r), dtype=bool)
        with self.assertRaises(lc.LinkedError):
            lh.build_bests(r, self.editions, {'F': ones, 'verified': ones, 'high': ones, 'complete': ones})


class Age(unittest.TestCase):
    def fixture(self, n=450, with_floor_runners=200):
        rng = np.random.default_rng(11)
        rows = []
        for p in range(n + with_floor_runners):
            yob = int(rng.integers(1950, 1980))
            exact = yob if p < n else -1     # the last runners carry age-group floors only: they have no exact birth year
            base = rng.uniform(11000, 19000)
            for a in range(6):
                year = 2008 + 2 * a
                rows.append((p, a % 4, year, base * math.exp(0.008 * 2 * a + rng.normal(0, 0.01)), 1 + p % 2, p % 5 != 0, exact))
        return results_frame(rows)

    def test_bands_floors_and_variants(self):
        r = self.fixture()
        editions = pd.DataFrame({'code': np.arange(4), 'tier': ['stamped', 'stamped', 'partial', 'stamped'], 'race': [0, 0, 1, 1]})
        ones = np.ones(len(r), dtype=bool)
        age = lh.build_age(r, editions, {'F': ones, 'verified': r.edition.to_numpy() != 2, 'high': r.high.to_numpy()})
        self.assertEqual(age['cohort']['people_with_an_exact_birth_year'], 450)
        self.assertEqual(age['cohort']['pairs'], 450 * 5)
        self.assertEqual(age['cohort']['pairs_from_the_third_recorded_marathon'], 450 * 3)
        self.assertTrue(all(b['pairs'] >= 100 for b in age['bands']))
        ages = [(b['age_from'], b['age_to']) for b in age['bands']]
        self.assertEqual(ages, sorted(ages))
        for b in age['bands']:
            self.assertAlmostEqual(b['median_pct_per_year'], 100 * math.expm1(0.008), delta=0.25)
            for part in (b['same_race'], b['verified'], b['high'], b['by_sex']['F'], b['by_sex']['M']):
                self.assertTrue(part is None or part['pairs'] >= 100)
            for part in b['cross_section'].values():
                self.assertTrue(part is None or part['results'] >= 100)
        self.assertEqual(age['years_apart'], [1, 3])

    def test_runners_with_age_group_floors_only_never_enter(self):
        r = self.fixture(n=0, with_floor_runners=300)
        editions = pd.DataFrame({'code': np.arange(4), 'tier': ['stamped'] * 4, 'race': [0, 0, 1, 1]})
        ones = np.ones(len(r), dtype=bool)
        with self.assertRaises(lc.LinkedError):
            lh.build_age(r, editions, {'F': ones, 'verified': ones, 'high': ones})


class Return(unittest.TestCase):
    def test_next_year(self):
        person = np.array([0, 0, 0, 1, 1, 2])
        year = np.array([2010, 2010, 2013, 2011, 2012, 2015])
        self.assertEqual(lret.next_year(person, year).tolist(), [2013, 2013, 0, 2012, 0, 0])

    def test_the_matched_comparison_weights_cells_by_their_finishes_with_a_slowdown(self):
        rows, pid = [], 0
        def cell(edition, fin, n_slow, back_slow, n_not, back_not):
            nonlocal pid
            for slow, n, back in ((True, n_slow, back_slow), (False, n_not, back_not)):
                for i in range(n):
                    rows.append((pid, edition, 2012, fin, 1, True, -1, True, slow, 1))
                    if i < back:
                        rows.append((pid, 9, 2014, fin))
                    pid += 1
        cell(0, 14400, 40, 10, 60, 30)      # 25% against 50%
        cell(1, 15000, 60, 30, 20, 5)       # 50% against 25%
        cell(2, 15000, 19, 19, 50, 0)       # under 20 on one side: no cell
        cell(3, 16000, 30, 3, 30, 6)
        r = results_frame(rows)
        c, raw = lret.cells(r)
        self.assertEqual(len(c), 3)
        with_, without = lret.matched(c)
        self.assertAlmostEqual(with_, 43 / 130)
        self.assertAlmostEqual(without, (40 * 0.5 + 60 * 0.25 + 30 * 0.2) / 130)
        self.assertEqual(raw['with_slowdown'], {'finishes': 149, 'seen_again': 62})
        editions = pd.DataFrame({'code': np.arange(10), 'tier': ['stamped'] * 10})
        ones = np.ones(len(r), dtype=bool)
        out = lret.build(r, editions, {'F': ones, 'verified': r.edition.to_numpy() != 3, 'high': ones}, reps=50)
        self.assertIsNone(out['verified'])                                        # two editions left: under the floor of three
        self.assertEqual(out['high']['with_slowdown'], out['with_slowdown'])
        self.assertEqual((out['cells'], out['editions'], out['with_slowdown']['finishes']), (3, 3, 130))
        self.assertLessEqual(out['difference_lo_points'], out['difference_points'])
        self.assertLessEqual(out['difference_points'], out['difference_hi_points'])
        two = results_frame([row for row in rows if row[1] in (0, 1, 9)])
        self.assertIsNone(lret.build(two, editions, {k: np.ones(len(two), dtype=bool) for k in ('F', 'verified', 'high')}, reps=10))   # two editions


class RecordedAgain(unittest.TestCase):
    """Who is recorded again (docs/LINKED_RECORDS.md): each group against the other finishes of its own editions."""

    def test_the_bands_are_the_frozen_ones(self):
        self.assertEqual((la.YEARS, la.WITHIN_YEARS, la.BAND_SECONDS), (lret.YEARS, lret.WITHIN_YEARS, lret.BAND_SECONDS))   # the matched comparison's own
        self.assertEqual(lret.BAND_SECONDS, lc.FINISH_BAND_SECONDS)
        self.assertEqual((len(la.FINISH_BANDS), la.FINISH_BANDS[0], la.FINISH_BANDS[1], la.FINISH_BANDS[-2], la.FINISH_BANDS[-1]),
                         (26, (None, 9000), (9000, 9600), (22800, 23400), (23400, None)))
        self.assertEqual(la.band_of(np.array([7200.0, 8999.9, 9000.0, 9599.9, 23399.0, 23400.0, 43200.0]), la.FINISH_BANDS).tolist(), [0, 0, 1, 1, 24, 25, 25])
        self.assertEqual(la.band_of(np.array([12599.0, 12600.0, 17999.0, 18000.0]), la.FINISH_GROUPS).tolist(), [0, 1, 3, 4])
        self.assertEqual(la.age_band_of(np.array([-1, 17, 18, 24, 25, 69, 70, 85, 86])).tolist(), [-1, -1, 0, 0, 1, 9, 10, 10, -1])

    def test_a_group_is_read_against_the_other_finishes_of_its_own_editions(self):
        # edition 0: group 0 has 50 finishes (30 recorded again), group 1 has 150 (45); edition 1: 100 (20) and 80 (40);
        # edition 2: 10 (5) and 190 (95); and 7 finishes in no group, which take no part.
        spec = {0: [(50, 30), (150, 45)], 1: [(100, 20), (80, 40)], 2: [(10, 5), (190, 95)]}
        edition, group, back = [], [], []
        for e, pairs in spec.items():
            for g, (n, x) in enumerate(pairs):
                edition += [e] * n
                group += [g] * n
                back += [True] * x + [False] * (n - x)
        edition += [0] * 7
        group += [-1] * 7
        back += [True] * 7
        parts = la.inside_editions(np.array(edition), np.array(group), np.array(back), 2)
        # group 0: edition 1 does not count (its other finishes number 80); expected = (50 x 45/150 + 10 x 95/190) / 60
        self.assertEqual((parts[0]['editions'].tolist(), parts[0]['n'].tolist(), parts[0]['x'].tolist()), ([0, 2], [50.0, 10.0], [30.0, 5.0]))
        share, expected, diff = la.difference(parts[0])
        self.assertAlmostEqual(share, 35 / 60)
        self.assertAlmostEqual(expected, (50 * 0.3 + 10 * 0.5) / 60)
        self.assertAlmostEqual(diff, 100 * (35 / 60 - 20 / 60))
        # group 1: only edition 1 holds 100 other finishes
        self.assertEqual(parts[1]['editions'].tolist(), [1])
        self.assertAlmostEqual(la.difference(parts[1])[2], 100 * (0.5 - 0.2))
        self.assertFalse(la.published(parts[1]))                                        # one edition, 80 finishes: under both floors
        # the interval resamples the group's own editions; the same seed gives the same draws; equal editions give no spread
        lo, hi = la.interval(parts[0], 200, [1, 2, 3])
        self.assertEqual((lo, hi), la.interval(parts[0], 200, [1, 2, 3]))
        self.assertLessEqual(lo, hi)
        flat = {'n': np.array([100.0, 100.0, 100.0]), 'x': np.array([40.0, 40.0, 40.0]), 'q': np.array([0.3, 0.3, 0.3])}
        self.assertEqual([round(v, 9) for v in la.interval(flat, 50, 1)], [10.0, 10.0])

    def test_a_row_is_said_only_under_every_guard(self):
        variant = {'finishes': 500, 'editions': 9, 'difference_points': 1.2}
        row = {'difference_points': 2.0, 'lo_points': 0.4, 'hi_points': 3.1, **{name: dict(variant) for name in la.VARIANTS}}
        self.assertEqual(la.row_verdict(row), 'more_often')
        self.assertIsNone(la.row_verdict({**row, 'difference_points': 0.9}))                 # under one point
        self.assertIsNone(la.row_verdict({**row, 'lo_points': -0.1}))                        # the interval holds zero
        for name in la.VARIANTS:
            self.assertIsNone(la.row_verdict({**row, name: None}), name)                    # a variant under its floors
            self.assertIsNone(la.row_verdict({**row, name: {**variant, 'difference_points': -0.2}}), name)   # ... or on the other side
        less = {'difference_points': -1.0, 'lo_points': -2.2, 'hi_points': -0.1, **{name: {**variant, 'difference_points': -0.3} for name in la.VARIANTS}}
        self.assertEqual(la.row_verdict(less), 'less_often')
        self.assertIsNone(la.row_verdict({**less, 'hi_points': 0.0}))
        self.assertEqual(la.VARIANTS, ('verified', 'high', 'same_race', 'men', 'women'))

    def test_the_finishes_and_what_counts_as_recorded_again(self):
        # editions 0 and 1 are one race (2015, 2016), 2 another (2018), 3 another (2017), 4 an edition of 2009
        race = np.array([0, 0, 1, 2, 3])
        rows = [(0, 0, 2015, 14000.0, 1, True, 1975, True), (0, 1, 2016, 14100.0, 1, True, -1, True),     # again at the same race the next year
                (1, 0, 2015, 15000.0, 2, True, 1990, True), (1, 2, 2018, 15100.0, 2, True, 1990, True),   # three years on: outside the window
                (2, 0, 2015, 16000.0, 1, True, 1920, True), (2, 3, 2017, 16100.0, 1, True, 1920, True),   # two years on, at another race; aged 95
                (3, 4, 2009, 13000.0, 1, True, 1970, True), (3, 0, 2015, 13100.0, 0, True, 1970, True),   # before the window; no recorded sex
                (4, 0, 2015, 17000.0, 2, True, 1985, False)]                                               # not a timing-eligible finish
        f = la.finishes(results_frame(rows), race)
        got = sorted(zip(f.fin.tolist(), f.edition.tolist(), f.age.tolist(), f.back.tolist(), f.back_same.tolist()))
        self.assertEqual(got, [(14000.0, 0, 40, True, True), (14100.0, 1, -1, False, False),       # the age of a finish is its own record's: never borrowed
                               (15000.0, 0, 25, False, False), (15100.0, 2, 28, False, False),
                               (16000.0, 0, -1, True, False), (16100.0, 3, -1, False, False)])
        self.assertEqual(len(la.finishes(results_frame(rows).iloc[:0], race)), 0)


class Reviews(unittest.TestCase):
    """The reviews of analysis/linked_reviews.py: a held edition released only under every condition, and the producer's
    notes searched for a virtual run or another course."""
    WARSAW = 'DB 853 finishes vs official 853 (+0.00%), within 0.5%; COVID edition: four separate waves (max 250 each) on a 5 km city loop, 2020-09-26/27'

    def test_the_search_reads_sentences_and_digits_as_marks(self):
        self.assertEqual(lrev.sentences(self.WARSAW), ['DB 853 finishes vs official 853 (+0.00%), within 0.5%',
                                                       'COVID edition: four separate waves (max 250 each) on a 5 km city loop, 2020-09-26/27'])
        self.assertEqual(lrev.normal('max 250   each on a 5 km loop'), 'max # each on a # km loop')
        notes = {('Warsaw', 2020): {'completeness_reason': self.WARSAW},
                 ('Houston', 2019): {'completeness_reason': 'api total=6681; not loaded: 40 outside main place chain (wheelchair/handcycle/assisted/unplaced), 0 virtual'},
                 ('Madrid', 2019): {'course_notes': "Profile is the current course; Madrid's course changed over 2013-2026."},
                 ('Berlin', 2021): {'weather_notes': 'COVID-shifted autumn edition (26 Sep 2021); a new course record', 'hold_note': None},   # a moved date is not another course
                 ('Paris', 2019): {'release_note': 'the race was replaced by a self-timed run', 'unknown_field': 'a virtual loop'}}
        found = {(x['label'], x['year'], x['field'], x['kind'], x['says']) for x in lrev.found_in(notes)}
        self.assertEqual(found, {
            ('Warsaw', 2020, 'completeness_reason', 'another_course', 'COVID edition: four separate waves (max # each) on a # km city loop, #-#-#/#'),
            ('Houston', 2019, 'completeness_reason', 'virtual_run', 'not loaded: # outside main place chain (wheelchair/handcycle/assisted/unplaced), # virtual'),
            ('Madrid', 2019, 'course_notes', 'another_course', "Madrid's course changed over #-#"),
            ('Paris', 2019, 'release_note', 'virtual_run', 'the race was replaced by a self-timed run')})
        self.assertEqual([k for k, _ in lrev.NOTE_PATTERNS], ['virtual_run', 'another_course'])

    def test_every_sentence_found_needs_a_ruling(self):
        notes = {('Warsaw', 2020): {'completeness_reason': self.WARSAW}, ('Houston', 2019): {'completeness_reason': 'not loaded: 40 outside the chain, 0 virtual'},
                 ('Houston', 2023): {'completeness_reason': 'not loaded: 3 outside the chain, 0 virtual'}, ('Oslo', 2018): {'course_notes': 'nothing of the kind'}}
        warsaw = {'label': 'Warsaw', 'years': (2020,), 'field': 'completeness_reason', 'kind': 'another_course', 'ruling': 'excluded',
                  'says': 'COVID edition: four separate waves (max # each) on a # km city loop, #-#-#/#',
                  'quoted': 'COVID edition: four separate waves (max 250 each) on a 5 km city loop, 2020-09-26/27', 'reviewer': 'lead', 'reviewed_on': '2026-11-14'}
        houston = {'label': 'Houston', 'years': None, 'field': 'completeness_reason', 'kind': 'virtual_run', 'ruling': 'kept', 'says': 'not loaded: # outside the chain, # virtual',
                   'reviewer': 'lead', 'reviewed_on': '2026-11-14'}
        excluded, found = lrev.rulings(notes, (warsaw, houston))
        self.assertEqual(excluded, {('Warsaw', 2020)})
        self.assertEqual(sorted((x['label'], x['year'], x['ruling']) for x in found), [('Houston', 2019, 'kept'), ('Houston', 2023, 'kept'), ('Warsaw', 2020, 'excluded')])
        for broken in ((warsaw,),                                                         # a sentence that is on no list stops the build
                       (warsaw, houston, {**houston, 'label': 'Oslo'}),                   # ... and so does a listed sentence the notes no longer hold
                       ({**warsaw, 'years': (2020, 2021)}, houston),                      # ... or hold for fewer editions than the list names
                       ({**warsaw, 'quoted': 'four waves on a loop'}, houston),           # the quotation must be the note's own sentence
                       ({**warsaw, 'ruling': 'ignored'}, houston)):
            with self.assertRaises(lc.LinkedError, msg=repr(broken)[:80]):
                lrev.rulings(notes, broken)
        # the frozen entries: one exclusion by the lead, and every entry written as the list requires
        self.assertEqual([(e['label'], e['years'], e['ruling']) for e in lrev.REVIEWED_NOTES if e['ruling'] == 'excluded'], [('Warsaw', (2020,), 'excluded')])
        self.assertEqual([(e['label'], e['year']) for e in lrev.REVIEWED_RELEASES], [('New York', 2022)])
        for e in lrev.REVIEWED_NOTES:
            self.assertEqual(e['says'], lrev.normal(e['says']))
            self.assertTrue(any(pattern.search(e['says']) for kind, pattern in lrev.NOTE_PATTERNS if kind == e['kind']), e['says'])

    def held_edition(self, **change):
        """A race of five fitted chip years; 2014 is the held one."""
        years = [2011, 2012, 2013, 2014, 2015]
        t = keyed(pd.DataFrame({'label': ['R'] * 5, 'basis': ['chip_or_net'] * 5, 'timing': ['chip'] * 5, 'tier': ['stamped'] * 5, 'year': years, 'code': np.arange(5), 'pos': np.arange(5)}))
        editions = t[['label', 'year', 'code', 'rkey']].copy()
        editions['counted'] = True
        editions['in_f'] = True
        editions['official_ratio'] = [1.0, 1.0, 1.0, 0.9973, 1.0]
        editions['temp_start'] = [8.0, 11.0, 9.5, 19.9, 12.2]
        share = pd.DataFrame({'code': np.arange(5), 'eligible': [1000] * 5, 'slow': [300, 330, 310, 452, 427]})
        for key, value in change.items():
            if key in ('tier', 'timing'):
                t.loc[t.year == value[0], key] = value[1]
            elif key == 'slow':
                share.loc[share.code == value[0], 'slow'] = value[1]
            else:
                editions.loc[editions.year == value[0], key] = value[1]
        return t, editions.set_index('code', drop=False), share

    def review(self, distance=6.5, **change):
        t, editions, share = self.held_edition(**change)
        return lrev.review_of(t.iloc[3], t, editions, share, distance)

    def test_a_release_needs_every_condition_measured_on_the_build(self):
        good = self.review()
        self.assertTrue(all(good[k] for k in lrev.CONDITIONS) and good['meets_every_condition'])
        self.assertEqual((good['official_difference_pct'], good['field_share_pct'], good['counted_years'], good['counted_years_as_high'],
                          good['start_temperature_c'], good['weather_years'], good['weather_years_as_warm']), (-0.27, 45.2, 5, 0, 19.9, 5, 0))
        for failing, change in (('stamped', {'tier': (2014, 'stamped_weaker_source')}),            # a weaker-source stamp has no release path
                                ('timing_as_its_group', {'timing': (2012, 'chip_fallback')}),      # another year of its group is timed otherwise
                                ('official_within_half_pct', {'official_ratio': (2014, 0.99)}),    # 1% off the official count
                                ('official_within_half_pct', {'official_ratio': (2014, float('nan'))}),
                                ('field_share_highest', {'slow': (4, 452)}),                       # a tie is not the highest
                                ('field_share_highest', {'counted': (2014, False)}),               # not a counted edition: no measurement, no release
                                ('start_warmest', {'temp_start': (2012, 21.0)}),
                                ('start_warmest', {'temp_start': (2014, float('nan'))})):          # no weather row: no measurement, no release
            review = self.review(**change)
            self.assertFalse(review[failing], (failing, change))
            self.assertFalse(review['meets_every_condition'])
        self.assertFalse(self.review(distance=-6.5)['slow_side'])                                  # held on the fast side: no release path
        self.assertFalse(self.review(distance=5.9)['slow_side'])
        self.assertEqual(lrev.CONDITIONS, ('stamped', 'timing_as_its_group', 'official_within_half_pct', 'slow_side', 'field_share_highest', 'start_warmest'))

    def test_a_reviewed_release_applies_only_while_it_holds(self):
        t, editions, share = self.held_edition()
        held = np.array([False, False, False, True, False])
        entry = ({'label': 'R', 'year': 2014, 'reviewer': 'lead', 'reviewed_on': '2026-11-14'},)
        good = {3: lrev.review_of(t.iloc[3], t, editions, share, 6.5)}
        self.assertEqual(list(lrev.releases(t, held, good, editions, entry)), [3])
        self.assertEqual(lrev.releases(t, np.zeros(5, dtype=bool), {}, editions, entry), {})        # the screen does not hold it: the entry is not needed
        bad = {3: self.review(temp_start=(2012, 21.0))}
        with self.assertRaises(lc.LinkedError):                                                    # held, reviewed, and a condition fails: the build stops
            lrev.releases(t, held, bad, editions, entry)
        with self.assertRaises(lc.LinkedError):                                                    # an entry that names an edition the universe does not hold
            lrev.releases(t, held, good, editions, ({**entry[0], 'year': 1999},))
        self.assertEqual(lrev.releases(t, held, good, editions, ()), {})                           # no entry, no release: the edition stays held


class Published(unittest.TestCase):
    LABELS = frozenset({'Berlin', 'Runners World Marathon'})

    def ok(self, value):
        lc.check_published(value, 'file', self.LABELS)

    def bad(self, value):
        with self.assertRaises(lc.LinkedError):
            lc.check_published(value, 'file', self.LABELS)

    def test_no_identifier_name_or_person_id(self):
        self.ok({'races': {'Berlin': {'2019': {'tier': 'stamped', 'finishes': 5000, 'verdict': None}}}})
        for key in ('runner', 'runner_id', 'person_id', 'name', 'bib', 'record_id', 'id', 'match_key', 'url'):
            self.bad({key: 1})
        self.bad({'rule': 'linked by p51_6a939b600f1cf575'})
        self.bad({'label': 'Springfield'})                                  # not a registry label
        self.ok({'label': 'Runners World Marathon'})
        self.bad({'note': 'a free string'})
        self.bad({'tier': 'held_for_review'})
        self.bad({'list': ['Berlin']})

    def test_a_series_is_a_name_of_the_registry(self):
        names = frozenset({'Spring Marathon', 'Autumn Marathon'})
        row = {'tier': 'stamped', 'finishes': 5000, 'verdict': None}
        lc.check_published({'races': {'Berlin': {'2019': {**row, 'series': 'Spring Marathon'}}}}, 'file', self.LABELS, series=names)
        lc.check_published({'series': {'Berlin': {'Autumn Marathon': row, 'Spring Marathon': row}}}, 'file', self.LABELS, series=names)
        for broken in ({'races': {'Berlin': {'2019': {**row, 'series': 'Winter Marathon'}}}},       # not a series of the registry
                       {'series': {'Berlin': {'Winter Marathon': row}}},
                       {'series': {'Springfield': {'Spring Marathon': row}}},                       # not a registry label
                       {'series': {'Berlin': {'Spring Marathon': {**row, 'name': 'x'}}}}):          # the bans hold inside a series
            with self.assertRaises(lc.LinkedError):
                lc.check_published(broken, 'file', self.LABELS, series=names)
        self.bad({'races': {'Berlin': {'2019': {**row, 'series': 'Spring Marathon'}}}})              # no series without a note

    def test_no_rank_no_order_no_converted_time(self):
        for key in ('rank', 'race_rank', 'order', 'sorted_order', 'position', 'fastest', 'equivalent_time', 'adjusted_s', 'converted'):
            self.bad({key: 1})
        self.ok({'earlier_pct': 1.0, 'later_pct': 2.0, 'shuffled_share': 0.5})

    def test_best_and_first_say_recorded(self):
        self.bad({'best_share': 0.5})
        self.bad({'first_to_second': {}})
        self.ok({'recorded_bests': 5, 'first_recorded_to_second': {}})
        self.bad({'rule': 'the share of results that were a best so far'})
        self.ok({'rule': 'the share of results that were a recorded best so far'})

    def test_words_no_file_string_may_hold(self):
        for text in ('this is the fastest race', 'a 3:45 is equivalent to a 3:39', 'what your chance of a best is', 'the heat cost five percent',
                     'runners hit the wall', 'slower because of the heat', 'a recorded PB', 'a debut marathon', 'you will slow one percent a year',
                     'a slowdown puts runners off', 'ranked by reading', 'from the pace-notes-marathon-half-20261113-1113 release',
                     'from the pace-notes-marathon-half-20261223-1812 release', 'a goal time'):
            self.assertTrue(lc.word_problems(text) or lc.RELEASE_LABEL.search(text), text)
            self.bad({'rule': text})
        self.ok({'rule': 'records linked by name; a first recorded marathon is the first in these records'})

    def test_numbers_are_finite_and_plain(self):
        self.bad({'x': float('nan')})
        self.bad({'x': np.int64(1)})
        self.ok({'x': 1.5, 'y': [1, 2.5, None, True]})
        self.assertEqual(lc.pct(-0.0004), 0.0)
        self.assertEqual(str(lc.pct(-0.0004)), '0.0')
        self.assertEqual(lc.encode({'b': 1, 'a': [1.5, None]}), b'{"a":[1.5,null],"b":1}\n')


class TimingClasses(unittest.TestCase):
    def test_every_code_has_a_basis_and_a_mixed_edition_has_none(self):
        self.assertEqual(set(lc.TIMING_CLASS.values()), set(lc.TIMING_CODES))
        self.assertEqual(set(lc.TIMING_BASIS), set(lc.TIMING_CODES))
        self.assertIsNone(lc.TIMING_BASIS['mixed'])
        self.assertEqual({lc.TIMING_BASIS[c] for c in ('chip', 'chip_fallback')}, {lc.RACE_BASIS})
        self.assertEqual(lc.TIMING_CLASS[None], 'not_stated')


if __name__ == '__main__':
    unittest.main()
