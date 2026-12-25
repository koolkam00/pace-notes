"""The reviewed repair of a release's person links (analysis/link_repairs.py): the rule on small files, one runner per
clause, the age texts it reads, what every reader gets, and the frozen file in the repository."""
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import duckdb

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import link_repairs  # noqa: E402
from adapt_combined import IDENTITY  # noqa: E402

NAMES = ['source_db', 'record_id', 'distance', 'city', 'year', 'sex', 'name_raw', 'age', 'age_group', 'name_norm', 'age_key', 'person_id', 'confidence', 'method',
         'unlinked_reason']
TYPES = dict.fromkeys(NAMES, 'VARCHAR') | {'record_id': 'BIGINT', 'year': 'BIGINT', 'age': 'DOUBLE'}


def result(rid, runner, city, year=2020, *, norm='same', key='ag:40-44', person=None, tier='high', method='merged', reason=None, name=None, distance='marathon', text='40-44', sex='F'):
    """One row: the recorded name of `runner`, its reading in plain letters (None: not read), its age text and that text's reading."""
    return dict(source_db='full' if distance == 'marathon' else 'half', record_id=rid, distance=distance, city=city, year=year, sex=sex, name_raw=name or runner, age=None,
                age_group=text, name_norm=runner.lower() if norm == 'same' else norm, age_key=key, person_id=person, confidence=tier if person else None,
                method=method if person else None, unlinked_reason=None if person else reason or 'no_name')


LOST = dict(norm=None, person=None)
EARLIER = [
    # one: a lost name; the later file joins her two other results, under the id she had
    result(1, 'One', 'Rome', person='A1'), result(2, 'One', 'Oslo', person='A1'), result(3, 'One', 'Bonn', person='A1', distance='half'),
    # two: a lost name; the later file joins her other result, under a new id
    result(4, 'Two', 'Rome', person='A2', tier='medium', method='m'), result(5, 'Two', 'Oslo', person='A2'),
    # three: a lost age; the later file reads the age of her other result in its own way and joins it to nobody
    result(6, 'Three', 'Rome', person='A3', text='m36-45'), result(7, 'Three', 'Oslo', person='A3', text='m36-45'),
    # four: both names lost, one of them read in part, and nobody else has her id
    result(9, 'Four', 'Rome', person='A4'), result(10, 'Four', 'Oslo', person='A4'),
    # five: both ages lost; the later file only calls one of them a possible match of another id
    result(11, 'Five', 'Rome', person='A5'), result(12, 'Five', 'Oslo', person='A5'),
    # six: the recorded name itself changed, so the reading was not lost
    result(13, 'Six', 'Rome', person='A6'),
    # seven: a lost age whose link did not change
    result(14, 'Seven', 'Rome', person='A7'), result(15, 'Seven', 'Oslo', person='A7'),
    # eight: a lost name; the later file joins her other result although it misread that one too
    result(16, 'Eight', 'Rome', person='A8'), result(17, 'Eight', 'Oslo', person='A8'),
    # nine: the later file read her other result right and joins it to nobody
    result(18, 'Nine', 'Rome', person='A9'), result(19, 'Nine', 'Oslo', person='A9'),
    # ten: a lost name that had no link before either
    result(20, 'Ten', 'Rome', person=None, reason='noage_ambiguous'),
    # eleven: a lost name that was only a possible match before
    result(21, 'Eleven', 'Rome', person='A11', tier='medium_variant'), result(22, 'Eleven', 'Oslo', person='A11'),
    # twelve: her name lost, and the later file gives her id to somebody else, as a possible match
    result(23, 'Twelve', 'Rome', person='A12'), result(24, 'Other', 'Oslo', person='A24'),
    # thirteen to fifteen, seventeen and eighteen: an age text that states no age: a year of birth, two of them, an upper limit,
    # a para-athletics class, a time
    result(25, 'Thirteen', 'Rome', person='A13', text='YOB 94', key='ag:60+'),
    result(26, 'Fourteen', 'Rome', person='A14', text='M/W 50 1961-1965', key='ag:60+'),
    result(27, 'Fifteen', 'Rome', person='A15', text='U23', key='ag:20-39'),
    # sixteen: a lost name, and the later file joins the result all the same, under another id
    result(28, 'Sixteen', 'Rome', person='A16'), result(29, 'Sixteen', 'Oslo', person='A16'),
    result(30, 'Seventeen', 'Rome', person='A17', text='MT53', key='ag:50-54'), result(31, 'Eighteen', 'Rome', person='A18', text='pacer 4.30', key='ag:20-39'),
]
LATER = [
    result(1, 'One', 'Rome', **LOST), result(2, 'One', 'Oslo', person='A1'), result(3, 'One', 'Bonn', person='A1', distance='half'),
    result(4, 'Two', 'Rome', **LOST), result(5, 'Two', 'Oslo', person='B2'),
    result(6, 'Three', 'Rome', key='', person=None, text='m36-45'), result(7, 'Three', 'Oslo', key='ag:20-39', person=None, text='m36-45'),
    result(9, 'Four', 'Rome', **LOST), result(10, 'Four', 'Oslo', norm='fo', person=None),
    result(11, 'Five', 'Rome', key='', person=None), result(12, 'Five', 'Oslo', key=None, person='B5', tier='medium_variant'),
    result(13, 'Six', 'Rome', norm=None, person=None, name='Sixt'),
    result(14, 'Seven', 'Rome', key='', person='A7', tier='medium'), result(15, 'Seven', 'Oslo', person='A7'),
    result(16, 'Eight', 'Rome', **LOST), result(17, 'Eight', 'Oslo', norm='e', person='A8'), result(116, 'Eight', 'Rome', person='A8'),
    result(18, 'Nine', 'Rome', **LOST), result(19, 'Nine', 'Oslo', person='A9', tier='low'),
    result(20, 'Ten', 'Rome', norm=None, person=None),
    result(21, 'Eleven', 'Rome', **LOST), result(22, 'Eleven', 'Oslo', person='A11'),
    result(23, 'Twelve', 'Rome', **LOST), result(24, 'Other', 'Oslo', person='A12', tier='low'),
    result(25, 'Thirteen', 'Rome', person=None, text='YOB 94', key=None),
    result(26, 'Fourteen', 'Rome', person=None, text='M/W 50 1961-1965', key=None),
    result(27, 'Fifteen', 'Rome', person=None, text='U23', key=None),
    result(28, 'Sixteen', 'Rome', norm=None, person='B16'), result(29, 'Sixteen', 'Oslo', person='A16'),
    result(30, 'Seventeen', 'Rome', person=None, text='MT53', key=None), result(31, 'Eighteen', 'Rome', person=None, text='pacer 4.30', key=None),
    result(121, 'New', 'Rome', norm=None, person=None),
]


def write(db, path, rows):
    db.execute(f"CREATE OR REPLACE TEMP TABLE t ({', '.join(f'{name} {TYPES[name]}' for name in NAMES)})")
    db.executemany(f"INSERT INTO t VALUES ({', '.join('?' * len(NAMES))})", [[row[name] for name in NAMES] for row in rows])
    db.execute(f"COPY (SELECT * FROM t ORDER BY source_db, record_id) TO {link_repairs.quote(path)} (FORMAT parquet)")


class TheRule(unittest.TestCase):
    maxDiff = None

    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.folder.cleanup)
        root = Path(cls.folder.name)
        cls.db = duckdb.connect()
        cls.earlier, cls.later = root / 'earlier.parquet', root / 'later.parquet'
        write(cls.db, cls.earlier, EARLIER)
        write(cls.db, cls.later, LATER)
        cls.counts = link_repairs.build(cls.db, cls.earlier, cls.later)
        cls.repairs = {row[0]: row[1:] for row in cls.db.execute('SELECT record_id, name_norm, age_key, person_id, confidence, method FROM repairs').fetchall()}
        frozen = root / 'repair.parquet'
        cls.db.execute(f'COPY repairs TO {link_repairs.quote(frozen)} (FORMAT parquet)')
        cls.entry = {'reviewed': '2026-01-01', 'file': str(frozen), 'sha256': link_repairs.digest(frozen), 'expected': cls.counts,
                     'earlier': {'release': 'before', 'sha256': link_repairs.digest(cls.earlier)}, 'later': {'release': 'after', 'sha256': link_repairs.digest(cls.later)}}

    def read(self, columns='*'):
        with mock.patch.dict(link_repairs.REPAIRS, {'after': self.entry}, clear=True):
            return self.db.execute(f'SELECT {columns} FROM {link_repairs.relation(self.later)} ORDER BY source_db, record_id').fetchall()

    def test_each_clause(self):
        only_read = lambda name: (name, None, None, None, None)  # noqa: E731  the reading comes back, the link does not
        self.assertEqual(self.repairs, {
            1: only_read('one'), 4: only_read('two'),                 # the later file joins her other results, under the same id or a new one
            6: (None, 'ag:40-44', None, None, None),                  # it read her other result, which keeps that reading, and joins it to nobody
            9: ('four', None, 'A4', 'high', 'merged'), 10: ('four', None, 'A4', 'high', 'merged'),               # nothing of hers was read right
            11: (None, 'ag:40-44', 'A5', 'high', 'merged'), 12: (None, 'ag:40-44', 'A5', 'high', 'merged'),      # never an id of possible matches
            14: (None, 'ag:40-44', None, None, None),                 # still joined, so its link stays as it is
            16: only_read('eight'), 17: only_read('eight'),           # one of her two is joined
            18: only_read('nine'),                                    # the later file answered for her on a right reading
            20: only_read('ten'), 21: only_read('eleven'),            # no link before, or only a possible match
            23: only_read('twelve'),                                  # her id is somebody else's now
            28: only_read('sixteen'),                                 # the later file joins it: its link is never changed
        })
        self.assertEqual(self.counts, {'results': 15, 'names_read': 11, 'names_partly_read': 2, 'ages_read': 4, 'ages_left_out': 5, 'lost': 10, 'links': 4, 'runners': 2,
                                       'left_runner_joined': 3, 'left_read_right_and_not_joined': 2, 'left_id_of_another': 1})
        self.assertEqual(self.counts['lost'], self.counts['links'] + sum(n for name, n in self.counts.items() if name.startswith('left_')))

    def test_an_age_text_states_an_age_or_not(self):
        ages = ('18-39', '42K Varonil 40-44', 'Female 18-39', '42K Femenil 60.64', '1969 (40-44)', '1947 (M75+)', 'm40+', 'E Veterano M 40', 'SM40/SM45', 'men 18 - 24      1:0', 'm 20 to 24', 'm>=46', 'O45')
        none = ('YOB 94', 'M/W 50 1961-1965', 'M / W 45 1969-1973', 'M/W 45: 1968-1972', 'MH/WH 1993-2004 (Hauptklasse)', 'U23', 'JU20', 'MJU20', 'm<30', 'm <30', 'm<=29', 'MSub.23',
                'male under 29', 'male/nam dưới 29', 'm--20', 'Main Class', 'm', '437', 'F0034', 'MT53', 'T37', 'pacer marathon 4.30', 'Marathon 7:30')
        stated = self.db.execute('SELECT list(regexp_matches(t, ?) AND NOT regexp_matches(t, ?)) FROM (SELECT unnest(?::VARCHAR[]) AS t)',
                                 [link_repairs.STATES_A_NUMBER, link_repairs.NOT_AN_AGE, list(ages + none)]).fetchone()[0]
        self.assertEqual(dict(zip(ages + none, stated)), dict.fromkeys(ages, True) | dict.fromkeys(none, False))

    def test_what_a_reader_gets(self):
        columns = ('name_norm', 'age_key', 'person_id', 'confidence', 'method', 'unlinked_reason')
        rows = {row[0]: row[1:] for row in self.read(f"record_id, {', '.join(columns)}")}
        later = {row['record_id']: tuple(row[k] for k in columns) for row in LATER}
        self.assertEqual(set(rows), set(later), 'every row of the file, once')
        self.assertEqual(rows[9], ('four', 'ag:40-44', 'A4', 'high', 'merged', None), 'a repaired link has no reason to be unlinked')
        self.assertEqual(rows[1], ('one', 'ag:40-44', None, None, None, 'no_name'), 'a repaired reading alone changes no link')
        for rid in sorted(set(later) - set(self.repairs)):
            self.assertEqual(rows[rid], later[rid], rid)
        for row in LATER:
            if row['confidence'] in link_repairs.JOINED:
                self.assertEqual(rows[row['record_id']][2:5], (row['person_id'], row['confidence'], row['method']), 'a link the file gives is never changed')
        described = [row[0] for row in self.db.execute(f'DESCRIBE SELECT * FROM read_parquet({link_repairs.quote(self.later)})').fetchall()]
        with mock.patch.dict(link_repairs.REPAIRS, {'after': self.entry}, clear=True):
            repaired = link_repairs.relation(self.later)
        self.assertEqual([row[0] for row in self.db.execute(f'DESCRIBE SELECT * FROM {repaired}').fetchall()], described)
        joined = ', '.join(map(link_repairs.quote, link_repairs.JOINED))
        self.assertEqual(self.db.execute(f"""SELECT person_id FROM {repaired} WHERE confidence IN ({joined})
          GROUP BY person_id, distance, city, year HAVING count(*) > 1""").fetchall(), [], 'nobody gets two results in one edition')

    def test_a_repair_belongs_to_one_file(self):
        with mock.patch.dict(link_repairs.REPAIRS, {'after': self.entry}, clear=True):
            self.assertEqual(link_repairs.relation(self.earlier), f'read_parquet({link_repairs.quote(self.earlier)})')
            self.assertIsNone(link_repairs.described(link_repairs.digest(self.earlier)))
            self.assertEqual(link_repairs.described(link_repairs.digest(self.later))['sha256'], self.entry['sha256'])
        for change, words in (({'sha256': '0' * 64}, 'is not the reviewed repair'), ({'file': 'gone.parquet'}, 'is missing')):
            with mock.patch.dict(link_repairs.REPAIRS, {'after': self.entry | change}, clear=True), self.assertRaisesRegex(link_repairs.RepairError, words):
                link_repairs.relation(self.later)


class TheFrozenFile(unittest.TestCase):
    """The repair of the adopted release: the pinned file, its reviewed counts, and only what the rule can write."""

    def test_the_pins(self):
        pin = json.loads((HERE / 'release.json').read_text())
        for tag, entry in link_repairs.REPAIRS.items():
            self.assertEqual(tag, entry['later']['release'])
            self.assertEqual(link_repairs.digest(link_repairs.frozen(entry)), entry['sha256'])
            if tag == pin['tag']:
                self.assertEqual(entry['later']['sha256'], pin['assets'][link_repairs.LINK_ASSET], 'the repair is of the pinned link file')

    def test_what_it_holds(self):
        for tag, entry in link_repairs.REPAIRS.items():
            source = f'read_parquet({link_repairs.quote(link_repairs.frozen(entry))})'
            db = duckdb.connect()
            self.assertEqual([row[:2] for row in db.execute(f'DESCRIBE SELECT * FROM {source}').fetchall()], link_repairs.COLUMNS)
            rows, keys, names, ages, links, whole, idle = db.execute(f"""SELECT count(*), count(DISTINCT (source_db, record_id)), count(name_norm), count(age_key), count(person_id),
              count(*) FILTER (WHERE (person_id IS NULL) = (confidence IS NULL) AND (person_id IS NULL) = (method IS NULL)),
              count(*) FILTER (WHERE name_norm IS NULL AND age_key IS NULL AND person_id IS NULL) FROM {source}""").fetchone()
            expected = entry['expected']
            self.assertEqual((rows, names, ages, links), tuple(expected[k] for k in ('results', 'names_read', 'ages_read', 'links')))
            self.assertEqual((keys, whole, idle), (rows, rows, 0), 'one row a result; a link comes with its tier and method; no row without a value')
            tiers = {tier for (tier,) in db.execute(f'SELECT DISTINCT confidence FROM {source} WHERE confidence IS NOT NULL').fetchall()}
            rule = IDENTITY[tag]
            self.assertEqual(set(link_repairs.JOINED), set(rule['keyed_confidences']), 'the repair joins what the identity rule keys')
            self.assertLessEqual(tiers, set(link_repairs.JOINED), 'and gives back no possible match')
            self.assertEqual(expected['lost'], expected['links'] + sum(n for name, n in expected.items() if name.startswith('left_')))
            self.assertEqual(db.execute(f"SELECT count(*) FROM {source} WHERE person_id IS NOT NULL AND NOT starts_with(person_id, '{rule['prefix']}')").fetchone()[0], 0)


if __name__ == '__main__':
    unittest.main()
