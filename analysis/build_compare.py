"""Compare your finish (/tools/compare): how many recorded marathon finishes fall in each minute, by group.

The finishes are the story cohort: the counted records of the adopted release's marathon cohort
(analysis/marathon-cohort, read and checked by insights_data.read_finishes) after the duplicate-edition
screen, the same finishes the finish-time story counts. Every file names the cohort manifest it was built
on by the SHA-256 of that manifest's exact bytes.

A group is a race (or every race), a recorded sex (or everyone) and a recorded age band (or all ages).
A group is published only when it holds at least MIN_GROUP finishes; a smaller group has a count and no
bins, so the page can say it cannot be chosen. Nothing is estimated: a finish without a recorded sex or
a usable recorded age stays in "everyone" and "all ages" and joins no narrower group.

Bins are whole minutes of the recorded finish time, as in the finish-time story: bin m holds m:00 to
m:59 (floor of seconds / 60), from FIRST_MINUTE to LAST_MINUTE. Finishes after the last bin are counted
in `after`. The first bin is 1:30, the fastest finish the timing contract admits and the fastest time
the page's field takes, so none comes before it (the build fails if one does).

Age bands are decades of the recorded whole age from 18 to 89 (insights_data.exact_age_value). Some
editions record a five-year age-group floor (30, 35, ...) in the age field; a decade holds both of its
floors, so those finishes fall in the right band without reading the floor as an exact age.

The course line: for each whole minute, among the races with at least MIN_EDITIONS counted editions and
MIN_GROUP finishes, the race where that time is ahead of the largest share of the race's finishes and
the race where it is ahead of the smallest (ties: the first in race-id order). Shares are observed
shares of finishes, never a forecast.

Usage: python3 -I analysis/build_compare.py [--output public/data/compare]
"""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

FIRST_MINUTE = 90
LAST_MINUTE = 479
MIN_GROUP = 100
MIN_EDITIONS = 3
SEXES = ('all', 'women', 'men')
# (key, first age, last age): decades of the recorded age.
AGES = (('all', None, None), ('18-29', 18, 29), ('30-39', 30, 39), ('40-49', 40, 49), ('50-59', 50, 59), ('60-69', 60, 69), ('70-89', 70, 89))
SCHEMA_VERSION = 1


def encode(payload):
    return (json.dumps(payload, ensure_ascii=False, separators=(',', ':')) + '\n').encode('utf-8')


def digest(data):
    return hashlib.sha256(data).hexdigest()


def distribution(finish_s):
    """{'n', 'after', 'bins'} for finish times in seconds: whole-minute counts from FIRST_MINUTE to LAST_MINUTE."""
    minute = np.floor(np.asarray(finish_s, dtype=np.float64) / 60).astype(np.int64)
    if len(minute) and int(minute.min()) < FIRST_MINUTE:
        raise ValueError('A finish before the first bin cannot be placed by the page')
    inside = minute[minute <= LAST_MINUTE]
    bins = np.bincount(inside - FIRST_MINUTE, minlength=LAST_MINUTE - FIRST_MINUTE + 1)
    return {'n': int(len(minute)), 'after': int(len(minute) - len(inside)), 'bins': [int(v) for v in bins]}


def sex_mask(gender, sex):
    """insights_data codes recorded gender 1 for men, 2 for women, 0 for other or not recorded."""
    return np.ones(len(gender), dtype=bool) if sex == 'all' else gender == (2 if sex == 'women' else 1)


def age_mask(exact_age, lo, hi):
    return np.ones(len(exact_age), dtype=bool) if lo is None else (exact_age >= lo) & (exact_age <= hi)


def groups_of(finish_s, gender, exact_age):
    """(counts, groups): counts[sex][age] for every group; groups['sex.age'] is the distribution of each group of MIN_GROUP or more."""
    counts, groups = [], {}
    for sex in SEXES:
        row, by_sex = [], sex_mask(gender, sex)
        for key, lo, hi in AGES:
            mask = by_sex & age_mask(exact_age, lo, hi)
            n = int(mask.sum())
            row.append(n)
            if n >= MIN_GROUP:
                groups[f'{sex}.{key}'] = distribution(finish_s[mask])
        counts.append(row)
    return counts, groups


def slower_from(dist, minute):
    """Finishes at `minute`:00 or slower: everything outside the bins before that minute."""
    return dist['n'] - sum(dist['bins'][:max(0, min(minute, LAST_MINUTE + 1) - FIRST_MINUTE)])


def course_extremes(races):
    """`races`: [(id, distribution of every finish of the race)], in id order, each already of MIN_EDITIONS editions.

    One row per whole minute from FIRST_MINUTE to LAST_MINUTE + 1: [index of the race where the minute is ahead of the
    largest share, its count of finishes at that minute or slower, index of the race with the smallest share, its count].
    Shares are compared as exact fractions (cross-multiplied integers).
    """
    rows = []
    for minute in range(FIRST_MINUTE, LAST_MINUTE + 2):
        slower = [slower_from(dist, minute) for _, dist in races]
        hi = lo = 0
        for i, (_, dist) in enumerate(races):
            if slower[i] * races[hi][1]['n'] > slower[hi] * dist['n']:
                hi = i
            if slower[i] * races[lo][1]['n'] < slower[lo] * dist['n']:
                lo = i
        rows.append([hi, slower[hi], lo, slower[lo]])
    return rows


def build(finishes, manifest, manifest_sha, audit, registry, registry_sha):
    """(index, files): the index document and {relative path: bytes} of the files it lists."""
    finish, gender, exact_age = finishes.finish, finishes.gender, finishes.exact_age
    counts, groups = groups_of(finish, gender, exact_age)
    by_race = {}
    for index in np.unique(finishes.edition):
        by_race.setdefault(finishes.editions[int(index)]['race_id'], []).append(int(index))
    races, files, eligible = [], {}, []
    for race_id in sorted(by_race):
        editions = by_race[race_id]
        # The race's display name and label are the reviewed registry's (a race can have run under several names).
        race, city = registry[race_id]['name'], registry[race_id]['label']
        if {finishes.editions[e]['city'] for e in editions} != {city}:
            raise ValueError(f'{race_id}: the cohort and the registry label it differently')
        mask = np.isin(finishes.edition, editions)
        race_counts, race_groups = groups_of(finish[mask], gender[mask], exact_age[mask])
        entry = {'id': race_id, 'race': race, 'city': city, 'editions': len(editions), 'counts': race_counts}
        if race_groups:
            path = f'races/{race_id}.json'
            data = encode({'id': race_id, 'groups': race_groups})
            files[path] = data
            entry['sha256'] = digest(data)
        races.append(entry)
        if len(editions) >= MIN_EDITIONS and 'all.all' in race_groups:
            eligible.append((race_id, race_groups['all.all']))
    all_data = encode({
        'first_minute': FIRST_MINUTE, 'last_minute': LAST_MINUTE, 'min_group': MIN_GROUP, 'sexes': list(SEXES), 'ages': [a[0] for a in AGES],
        'counts': counts, 'groups': groups, 'races': races,
        'courses': {'min_editions': MIN_EDITIONS, 'races': [race_id for race_id, _ in eligible], 'rows': course_extremes(eligible)},
    })
    files['all.json'] = all_data
    index = {
        'family': 'compare', 'schema_version': SCHEMA_VERSION, 'release_tag': manifest['release_tag'], 'input_as_of': manifest['input_as_of'],
        'cohort_manifest_sha256': manifest_sha, 'cohort_manifest_as_of': manifest['as_of'],
        'eligible_records': manifest['eligible_records'], 'analysis_n': int(finishes.n), 'duplicate_edition_screen': audit,
        'first_minute': FIRST_MINUTE, 'last_minute': LAST_MINUTE, 'min_group': MIN_GROUP, 'min_editions': MIN_EDITIONS,
        'sexes': list(SEXES), 'ages': [{'key': key, 'from': lo, 'to': hi} for key, lo, hi in AGES],
        'races': len(races), 'groups': len(groups) + sum(1 for r in races for row in r['counts'] for n in row if n >= MIN_GROUP),
        'race_registry_sha256': registry_sha, 'script_sha256': digest(Path(__file__).read_bytes()),
        'files': {path: {'sha256': digest(data), 'bytes': len(data)} for path, data in sorted(files.items())},
    }
    return index, files


def main():
    import sys
    root = Path(__file__).resolve().parent
    sys.path.insert(0, str(root))   # `python3 -I` leaves the script's folder off the path
    import insights_data as D
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    parser.add_argument('--output', type=Path, default=root.parent / 'public' / 'data' / 'compare')
    parser.add_argument('--cohort', type=Path, default=root / 'marathon-cohort')
    args = parser.parse_args()
    pin = json.loads((root / 'release.json').read_text())
    finishes, manifest, manifest_sha = D.read_finishes(args.cohort, pin, root)
    kept, audit = D.screen_duplicates(finishes)
    registry_data = (root / 'race-registry.json').read_bytes()
    registry = {race['race_id']: race for race in json.loads(registry_data)['races']}
    index, files = build(kept, manifest, manifest_sha, audit, registry, digest(registry_data))
    (args.output / 'races').mkdir(parents=True, exist_ok=True)
    for stale in args.output.glob('races/*.json'):
        if f'races/{stale.name}' not in files:
            stale.unlink()
    for path, data in files.items():
        (args.output / path).write_bytes(data)
    (args.output / 'index.json').write_bytes(encode(index))
    print(json.dumps({'analysis_n': index['analysis_n'], 'races': index['races'], 'groups': index['groups'],
                      'bytes': sum(len(d) for d in files.values()), 'output': str(args.output)}), flush=True)


if __name__ == '__main__':
    main()
