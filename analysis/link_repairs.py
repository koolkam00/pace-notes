"""The reviewed repair of a release's person links: results whose recorded name or age the link build stopped reading.

    python3 -I analysis/link_repairs.py --earlier <linked parquet> --later <linked parquet>            rebuild; fail unless it equals the frozen file
    python3 -I analysis/link_repairs.py --earlier <linked parquet> --later <linked parquet> --write    freeze (a reviewed refresh only)

The person links (`person-ids-v5.1-race_results_linked.parquet`) say for every result whether it belongs to a runner. The
producer derives them from two readings of each result: `name_norm`, its recorded name in plain letters, and `age_key`,
its birth year or age band. The file of December 23, 2026 left many of those readings empty although the recorded name and
age had not changed since November: names in Thai, Chinese, Cyrillic, Kana and Greek letters have no `name_norm` any more,
and age texts that only marathon lists use ("18-39", "42K Varonil 40-44") have no `age_key`. The build's published code
shows why: its age reader is a stand-in, a table of the texts seen in half-marathon rows, and nothing in it turns a
name into Latin letters. Without the readings the results lost their links, though nothing about them had changed.

Until the producer re-issues the file, the pipeline reads it with the November readings of exactly those results, and with
November's link where the misread result lost its runner and the new file has no answer of its own for that runner: it joins
none of the runner's results and read none of them right. RULE says which, in words. The repair never changes or takes back a
link that joins a result to a runner, keeps the new file's own reading of an age where it has one, and takes back no age
reading that its own text does not support (November took "YOB 94" for an age of 94). The outcome is frozen in a small Parquet
file beside this module, pinned by sha256 in REPAIRS; every column it leaves empty keeps the release's own value. The two
inputs are public release assets, so anyone can rebuild it with the command above.

Every reader of the link file reads it through `relation`. A repair belongs to one link file, known by its sha256: any
other file, a re-issued one among them, comes back unchanged. The producer's own counts are recounted on the release's
file, never on the repaired one (analysis/adapt_combined.py).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

FOLDER = Path(__file__).resolve().parent
LINK_ASSET = 'person-ids-v5.1-race_results_linked.parquet'
COLUMNS = [('source_db', 'VARCHAR'), ('record_id', 'BIGINT'), ('name_norm', 'VARCHAR'), ('age_key', 'VARCHAR'),
           ('person_id', 'VARCHAR'), ('confidence', 'VARCHAR'), ('method', 'VARCHAR')]
JOINED = ('high_elite', 'high', 'medium')          # the confidences that key a runner (adapt_combined.IDENTITY)
# An age text states an age when it has a two-digit number of its own, and neither a year or a span of years of birth, nor only
# an upper limit, a para-athletics class or a time.
STATES_A_NUMBER = r'(^|[^0-9])[0-9]{2}([^0-9]|$)'
NOT_AN_AGE = r'^YOB|[0-9]{4} ?- ?[0-9]{4}|(U|<=?|--|[Ss][Uu][Bb]\.?|[Uu]nder|dưới) ?[0-9]{2}([^0-9]|$)|^[MW]?T[0-9]{2}$|(^|[^0-9])[0-9][.:][0-9]{2}$'
RULE = {
    'misread': ('a result (source_db, record_id) that both link files hold with the same recorded name (`name_raw`), age (`age`) and age text (`age_group`), '
                'and that lost a reading: its `name_norm`, which the earlier file states and the later one leaves empty or states otherwise, for its reader drops '
                'the letters it does not know; or its `age_key`, which the earlier file states and the later one leaves empty. An `age_key` counts only when the '
                'age text states an age: a two-digit number of its own, and no year or span of years of birth ("YOB 94", "M/W 50 1961-1965"), no mere upper limit '
                '("U23", "m<30"), no para-athletics class ("MT53") and no time ("4.30")'),
    'reading': 'a misread result takes the earlier file’s reading: its `name_norm`, its `age_key`, whichever was lost',
    'joined': 'a file joins a result to a person id when its `confidence` is `high_elite`, `high` or `medium`; every other link is a possible match, and the repair gives none of those back',
    'lost': 'the results whose link is repaired are misread results that the earlier file joins and the later one does not',
    'runner': 'the runner of a lost result: the results the earlier file joins under its person id and the later file still holds',
    'id': ('a lost result takes the earlier file’s id back only where the later file has no answer of its own for the runner: it joins none of the runner’s '
           'results, every one of them is misread, and it gives the id to no result that the earlier file did not give it to'),
    'left': 'every other lost result stays as the later file has it',
    'link': 'a result that takes its id back takes the earlier file’s `confidence` and `method` with it, and has no `unlinked_reason`',
    'else': ('every other value is the later file’s: a result it joins keeps its id and confidence, a result it read right keeps its answer, and so does every '
             'result only the later file holds; the screens of the identity file (build_identity.py) then read the repaired links as they read any other'),
}
# `expected`: what the frozen file holds, read from the build and recounted by `--earlier --later` and by the tests.
REPAIRS = {
    'pace-notes-marathon-half-20261223-1812': {
        'reviewed': '2026-12-25',
        'file': 'link-repairs-20261223-1812.parquet',
        'sha256': 'f1b2a240e3e28a6bca9695d686dbebc4cce644d8d46c4b287669894ec90f744a',
        'earlier': {'release': 'pace-notes-marathon-half-20261113-1113', 'sha256': '60d528ee5f47360a6222674ea684af0e3631fd9ed1a696d825c88babe9f3a593'},
        'later': {'release': 'pace-notes-marathon-half-20261223-1812', 'sha256': 'b3513f5bd90fec09dd4e0af685059d4abc4bfa4f434f1cb904dc492065c2da95'},
        'expected': {'results': 446673, 'names_read': 25728, 'names_partly_read': 247, 'ages_read': 422333, 'ages_left_out': 150259, 'lost': 25303, 'links': 24274,
                     'runners': 12498, 'left_runner_joined': 215, 'left_read_right_and_not_joined': 810, 'left_id_of_another': 4},
    },
}


class RepairError(RuntimeError):
    pass


def digest(path) -> str:
    value = hashlib.sha256()
    with Path(path).open('rb') as handle:
        while block := handle.read(1 << 22):
            value.update(block)
    return value.hexdigest()


def quote(value) -> str:
    return "'" + str(value).replace("'", "''") + "'"


def repair_of(link_sha256):
    """The entry of REPAIRS for the link file with this sha256, or None."""
    found = [entry for entry in REPAIRS.values() if entry['later']['sha256'] == link_sha256]
    return found[0] if found else None


def frozen(entry) -> Path:
    """The path of the frozen repair. Another file than the pinned one stops the reader."""
    path = FOLDER / entry['file']
    if not path.is_file():
        raise RepairError(f"{path} is missing: the reviewed repair of the person links of {entry['later']['release']}")
    if digest(path) != entry['sha256']:
        raise RepairError(f"{path} is not the reviewed repair of the person links of {entry['later']['release']} (another sha256)")
    return path


def described(link_sha256):
    """What a manifest says of the repair it was built with, or None for a link file without one."""
    entry = repair_of(link_sha256)
    if entry is None:
        return None
    frozen(entry)
    return {'file': f"analysis/{entry['file']}", 'sha256': entry['sha256'], 'reviewed': entry['reviewed'], 'readings_of': entry['earlier'],
            'counts': dict(entry['expected'])}


def relation(links, link_sha256=None) -> str:
    """SQL: the rows of the link file `links` as the pipeline reads them: every column of the file, in its order, with the
    repair's value where the file has a repair and it states one. `link_sha256` spares the hashing when the caller has
    just verified the file."""
    entry = repair_of(link_sha256 or digest(links))
    source = f'read_parquet({quote(links)})'
    if entry is None:
        return source
    return f"""(SELECT l.* REPLACE (coalesce(f.name_norm, l.name_norm) AS name_norm, coalesce(f.age_key, l.age_key) AS age_key,
      coalesce(f.person_id, l.person_id) AS person_id, coalesce(f.confidence, l.confidence) AS confidence, coalesce(f.method, l.method) AS method,
      CASE WHEN f.person_id IS NULL THEN l.unlinked_reason END AS unlinked_reason)
    FROM {source} l LEFT JOIN read_parquet({quote(frozen(entry))}) f ON f.source_db = l.source_db AND f.record_id = l.record_id)"""


def build(db, earlier, later) -> dict:
    """The rule over two link files: makes the temporary table `repairs` (COLUMNS) and returns its counts."""
    old, new = (f'read_parquet({quote(path)})' for path in (earlier, later))
    joined = lambda side: f"coalesce({side}.confidence IN ({', '.join(map(quote, JOINED))}), false)"  # noqa: E731
    lost_name = "(nullif(e.name_norm, '') IS NOT NULL AND l.name_norm IS DISTINCT FROM e.name_norm)"
    lost_age = "(nullif(e.age_key, '') IS NOT NULL AND nullif(l.age_key, '') IS NULL)"
    stated = f'(regexp_matches(e.age_group, {quote(STATES_A_NUMBER)}) AND NOT regexp_matches(e.age_group, {quote(NOT_AN_AGE)}))'
    same = 'l.source_db = e.source_db AND l.record_id = e.record_id'
    db.execute(f"""CREATE OR REPLACE TEMP TABLE misread AS
      SELECT e.source_db, e.record_id, CASE WHEN {lost_name} THEN e.name_norm END AS name_norm, CASE WHEN {lost_age} THEN e.age_key END AS age_key,
        coalesce({stated}, false) AS stated, nullif(l.name_norm, '') IS NOT NULL AS partly
      FROM {old} e JOIN {new} l ON {same}
      WHERE l.name_raw IS NOT DISTINCT FROM e.name_raw AND l.age IS NOT DISTINCT FROM e.age AND l.age_group IS NOT DISTINCT FROM e.age_group
        AND ({lost_name} OR {lost_age})""")
    ages_left_out = db.execute('SELECT count(*) FROM misread WHERE age_key IS NOT NULL AND NOT stated').fetchone()[0]
    db.execute('UPDATE misread SET age_key = NULL WHERE NOT stated')
    db.execute('DELETE FROM misread WHERE name_norm IS NULL AND age_key IS NULL')
    db.execute(f"""CREATE OR REPLACE TEMP TABLE lost AS
      SELECT e.source_db, e.record_id, e.person_id, e.confidence, e.method
      FROM misread m JOIN {old} e ON e.source_db = m.source_db AND e.record_id = m.record_id JOIN {new} l ON {same}
      WHERE {joined('e')} AND NOT {joined('l')}""")
    # Their runners: every result the earlier file joins under the id and the later file holds, and whether the later file
    # answers for one of them; and the ids that file gives to a result the earlier file did not give them to.
    db.execute(f"""CREATE OR REPLACE TEMP TABLE runners AS
      SELECT e.person_id, bool_or({joined('l')}) AS joined, bool_or(m.record_id IS NULL) AS read_right
      FROM (SELECT source_db, record_id, person_id FROM {old} e SEMI JOIN lost USING (person_id) WHERE {joined('e')}) e
      JOIN {new} l ON {same} LEFT JOIN misread m ON m.source_db = e.source_db AND m.record_id = e.record_id
      GROUP BY e.person_id""")
    db.execute(f"""CREATE OR REPLACE TEMP TABLE others AS
      SELECT DISTINCT l.person_id FROM {new} l SEMI JOIN lost USING (person_id) LEFT JOIN {old} e ON {same} WHERE e.person_id IS DISTINCT FROM l.person_id""")
    db.execute("""CREATE OR REPLACE TEMP TABLE given AS
      SELECT t.*, CASE WHEN r.joined THEN 'runner_joined' WHEN r.read_right THEN 'read_right_and_not_joined' WHEN o.person_id IS NOT NULL THEN 'id_of_another' END AS why_left
      FROM lost t JOIN runners r USING (person_id) LEFT JOIN others o USING (person_id)""")
    db.execute("""CREATE OR REPLACE TEMP TABLE repairs AS
      SELECT m.source_db, m.record_id, m.name_norm, m.age_key, g.person_id, g.confidence, g.method
      FROM misread m LEFT JOIN (SELECT * FROM given WHERE why_left IS NULL) g ON g.source_db = m.source_db AND g.record_id = m.record_id""")
    one = lambda query: db.execute(query).fetchone()[0]  # noqa: E731
    left = lambda why: one(f"SELECT count(*) FROM given WHERE why_left = '{why}'")  # noqa: E731
    return {
        'results': one('SELECT count(*) FROM repairs'), 'names_read': one('SELECT count(name_norm) FROM repairs'),
        'names_partly_read': one('SELECT count(name_norm) FROM misread WHERE partly'), 'ages_read': one('SELECT count(age_key) FROM repairs'),
        'ages_left_out': ages_left_out, 'lost': one('SELECT count(*) FROM lost'), 'links': one('SELECT count(person_id) FROM repairs'),
        'runners': one('SELECT count(DISTINCT person_id) FROM repairs'), 'left_runner_joined': left('runner_joined'),
        'left_read_right_and_not_joined': left('read_right_and_not_joined'), 'left_id_of_another': left('id_of_another'),
    }


def check_inputs(tag, earlier, later):
    entry = REPAIRS[tag]
    for name, path in (('earlier', earlier), ('later', later)):
        if digest(path) != entry[name]['sha256']:
            raise RepairError(f"{path} is not {LINK_ASSET} of {entry[name]['release']}")


def main(argv=None):
    import duckdb
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--tag', default='pace-notes-marathon-half-20261223-1812', choices=sorted(REPAIRS))
    parser.add_argument('--earlier', type=Path, required=True, help='the link file whose readings and links the misread results take')
    parser.add_argument('--later', type=Path, required=True, help='the link file of the release that is repaired')
    parser.add_argument('--write', action='store_true')
    parser.add_argument('--temp', type=Path, help='a folder for DuckDB’s temporary files')
    args = parser.parse_args(argv)
    entry = REPAIRS[args.tag]
    check_inputs(args.tag, args.earlier, args.later)
    db = duckdb.connect()
    db.execute("SET memory_limit='8GB'")
    db.execute('SET threads=4')
    if args.temp:
        db.execute(f'SET temp_directory={quote(args.temp)}')
    counts = build(db, args.earlier, args.later)
    path = FOLDER / entry['file']
    if args.write:
        db.execute('SET threads=1')          # one writer, one order: the same bytes from the same DuckDB
        db.execute(f"""COPY (SELECT {', '.join(name for name, _ in COLUMNS)} FROM repairs ORDER BY source_db, record_id) TO {quote(path)}
          (FORMAT parquet, COMPRESSION zstd, COMPRESSION_LEVEL 19, ROW_GROUP_SIZE 1000000)""")
        print(json.dumps({'written': path.name, 'bytes': path.stat().st_size, 'sha256': digest(path), 'expected': counts}, indent=1))
        return
    kept = frozen(entry)
    names = ', '.join(name for name, _ in COLUMNS)
    differ = db.execute(f"""SELECT (SELECT count(*) FROM (SELECT {names} FROM repairs EXCEPT ALL SELECT {names} FROM read_parquet({quote(kept)}))),
      (SELECT count(*) FROM (SELECT {names} FROM read_parquet({quote(kept)}) EXCEPT ALL SELECT {names} FROM repairs))""").fetchone()
    if differ != (0, 0) or counts != entry['expected']:
        sys.exit(f'link_repairs: the rebuild differs from the frozen file ({differ[0]} rows only in the rebuild, {differ[1]} only in the file) or its counts: {counts}')
    print(json.dumps({'rebuild_equals_frozen': True, 'sha256': entry['sha256'], **counts}, indent=1))


if __name__ == '__main__':
    main()
