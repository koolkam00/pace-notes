"""Build the Top 100 charts (/charts) from the marathon cohort.

The catalog (lib/charts/catalog.json) lists every chart: its number, slug, theme and the charts_*.py module that
builds it. Each chart writes public/data/charts/<slug>.json; manifest.json binds them to the adopted release, the exact
cohort manifest (analysis/marathon-cohort/manifest.json, read through insights_data.read_finishes; until November 14,
2026 the runner lookup's manifest), the edition policy and the scripts that cohort states, the weather evidence, the
course geometry, the courses' climbs, the catalog and every script hash. scripts/verify-charts.cjs recounts every chart independently from the cohort.

The fields `runner_manifest_sha256` and `runner_manifest_as_of` keep their names: they hold the SHA-256 of the cohort
manifest's exact bytes and its timestamp.

Usage:
  python analysis/build_charts.py [--output public/data/charts] [--only slug,...]
"""
import argparse
from datetime import datetime, timezone
import hashlib
import importlib
import json
import math
from pathlib import Path
import time

import numpy as np

from build_insights import encode, load_cohort, sha256_bytes, sha256_file, write
from charts_common import LINKED_CHARTS, MIN_CELL, ChartCohort, load_geometry, load_weather
from charts_courses_1 import COURSE_CLIMB, load_course_climb
from insights_data import AGE_LABELS, GENDER_LABELS, screen_duplicates

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / 'lib/charts/catalog.json'
FORMS = {'bars', 'dumbbell', 'range', 'columns', 'histogram', 'lines', 'slope', 'scatter', 'heatmap', 'stacked', 'waffle',
         'big', 'flow', 'strip', 'multiples', 'pyramid', 'ridgeline'}
THEMES = {'finish-times': 'Finish times', 'pacing': 'Pacing', 'racing': 'Racing', 'courses': 'Courses and weather',
          'people': 'Who runs', 'trends': 'Over the years'}
# Keys the verifiers hold to the 100-finish threshold wherever they appear (scripts/verify-insights.cjs scan()).
SIZE_KEYS = {'n', 'women_n', 'men_n', 'young_n', 'older_n', 'n_comparison', 'matched_weight'}
IDENTITY_KEYS = {'id', 'name', 'names', 'runner', 'bib', 'profile_id', 'person', 'participant'}


def catalog():
    items = json.loads(CATALOG.read_text())
    numbers = [c['number'] for c in items]
    if numbers != list(range(1, len(items) + 1)):
        raise ValueError('The catalog must number its charts 1…n in order')
    if len({c['slug'] for c in items}) != len(items):
        raise ValueError('Chart slugs must be unique')
    for c in items:
        if c['theme'] not in THEMES:
            raise ValueError(f"{c['slug']}: unknown theme {c['theme']}")
    return items


def check(value, where):
    """Finite numbers, the size threshold on every size key, no identity keys, all the way down."""
    if isinstance(value, dict):
        for k, v in value.items():
            if k in IDENTITY_KEYS:
                raise ValueError(f'{where}: identity key {k}')
            if k in SIZE_KEYS and not (isinstance(v, int) and v >= MIN_CELL):
                raise ValueError(f'{where}.{k}: a group size must be an integer of at least {MIN_CELL}')
            check(v, f'{where}.{k}')
    elif isinstance(value, list):
        for i, v in enumerate(value):
            check(v, f'{where}[{i}]')
    elif isinstance(value, (np.generic, np.ndarray)):
        # np.float64 is a float subclass, so this test comes first.
        raise ValueError(f'{where}: a NumPy value reached the output; convert it with float() or int()')
    elif isinstance(value, float):
        if not math.isfinite(value):
            raise ValueError(f'{where}: non-finite number')


def build_one(item, cohort):
    module = importlib.import_module(item['module'])
    builder = module.CHARTS.get(item['slug'])
    if builder is None:
        raise ValueError(f"{item['module']} has no builder for {item['slug']}")
    result = builder(cohort)
    for key in ('values', 'plot', 'cohort_n', 'weighting', 'method'):
        if key not in result:
            raise ValueError(f"{item['slug']}: the builder returned no {key}")
    if result['plot'].get('form') not in FORMS:
        raise ValueError(f"{item['slug']}: unknown chart form {result['plot'].get('form')}")
    if result['weighting'] not in ('pooled', 'editions-equal', 'pairs'):
        raise ValueError(f"{item['slug']}: weighting must be pooled, editions-equal or pairs")
    if not (isinstance(result['cohort_n'], int) and result['cohort_n'] >= MIN_CELL):
        raise ValueError(f"{item['slug']}: cohort_n must be an integer of at least {MIN_CELL}")
    if item['slug'] in LINKED_CHARTS and getattr(cohort, 'profile_high', None) is not None:
        result['high_links'] = high_links_variant(builder, cohort)
    check(result, item['slug'])
    return result


def high_links_variant(builder, cohort):
    """A linked chart's values on high-confidence links alone (lead rulings R6 and D38): the same builder on the cohort
    whose linked records are keyed by high links only. `values` holds every number the takeaway prints and every input
    of its guard, so the same takeaway and guard can be read on it; the chart itself is drawn from all links. When the
    builder refuses on high links alone (a group falls under one of its floors), no value is stored and the refusal is:
    the floor is not lowered for the sensitivity either."""
    try:
        high = builder(cohort.high_links())
    except ValueError as error:
        return dict(values=None, refused=str(error))
    return dict(values=high['values'], cohort_n=high['cohort_n'])


def run(output, only=None, cache=None, partial=False):
    started = time.time()
    pin, full, manifest, manifest_sha = load_cohort(cache)
    story, screen = screen_duplicates(full)
    weather = load_weather()
    geometry = load_geometry()
    climb = load_course_climb()
    if (climb['release_tag'], climb['runner_manifest_sha256']) != (manifest['release_tag'], manifest_sha):
        raise ValueError('The course climbs (insights/tools/course-goal.json) are of another release or cohort: rebuild the insights first')
    cohort = ChartCohort(story, manifest, manifest_sha, weather=weather, geometry=geometry)
    if cohort.profile_high is None:
        raise ValueError('The cohort states no link class, so the linked charts cannot store their reading on high links alone (lead ruling D38)')
    items = catalog()
    here = Path(__file__).parent
    scripts = {name: sha256_file(here / name) for name in sorted(
        p.name for p in here.glob('charts_*.py')) + ['build_charts.py', 'build_insights.py', 'insights_data.py', 'insights_kick.py', 'insights_stats.py', 'build_fast_start.py']}
    common = dict(
        schema_version=1, release_tag=manifest['release_tag'], input_as_of=manifest['input_as_of'],
        runner_manifest_sha256=manifest_sha, runner_manifest_as_of=manifest['as_of'],
        eligible_records=int(full.n), analysis_n=int(story.n), duplicate_edition_screen=screen,
    )
    output = Path(output)
    previous = json.loads((output / 'manifest.json').read_text())['files'] if (output / 'manifest.json').exists() else {}
    files = {}
    for item in items:
        filename = f"{item['slug']}.json"
        if only and item['slug'] not in only:
            meta = previous.get(filename)
            if meta and (output / filename).exists() and sha256_file(output / filename) == meta['sha256']:
                files[filename] = meta
            continue
        t = time.time()
        try:
            result = build_one(item, cohort)
        except ValueError as error:
            # A builder refuses when its data fall under one of its floors (a group under 100 finishes, too few editions
            # or races). The floor is never lowered to keep the chart (AGENTS rule 13): the build stops and names it, and
            # the chart is then left out by a reviewed change (docs/TOP_100_CHARTS.md, "When a builder refuses").
            raise ValueError(f"Chart {item['number']} ({item['slug']}) cannot be built on this cohort: {error}") from error
        data = encode(dict(family='chart', number=item['number'], slug=item['slug'], theme=item['theme'], **common, **result))
        write(output / filename, data)
        files[filename] = dict(bytes=len(data), sha256=sha256_bytes(data))
        print(json.dumps(dict(chart=item['number'], slug=item['slug'], bytes=len(data), seconds=round(time.time() - t, 1))), flush=True)
    missing = [f"{c['slug']}.json" for c in items if f"{c['slug']}.json" not in files]
    if missing and not partial:
        raise ValueError(f'Charts not built: {", ".join(missing)}')
    manifest_out = dict(
        **common, as_of=datetime.now(timezone.utc).isoformat(timespec='seconds').replace('+00:00', 'Z'),
        catalog_sha256=sha256_file(CATALOG),
        weather=dict(release_tag=weather['input']['release_tag'], evidence_sha256=sha256_file(ROOT / 'public/data/weather/evidence.json')),
        # The supplied-route geometry chart 17 reads (the insights family's file), bound like the weather evidence
        # (November 19, 2026: it was read unbound until then). None only when no geometry file is there (the tests).
        geometry=None if geometry is None else dict(
            release_tag=geometry['release_tag'], context_manifest_sha256=geometry['context_manifest_sha256'],
            geometry_sha256=sha256_file(ROOT / 'public/data/insights/course-geometry.json')),
        # The courses' climbs chart 85 reads: the figure every course page prints (December 23, 2026).
        course_climb=dict(release_tag=climb['release_tag'], runner_manifest_sha256=climb['runner_manifest_sha256'],
                          climb_sha256=sha256_file(COURSE_CLIMB)),
        # What the cohort states about itself: the scripts that wrote it and the edition policy it was built under (the
        # policy's digests and counts; the listed editions are one published file, public/data/edition-policy.json).
        scripts=scripts, source_scripts=manifest['scripts'], source_quality=manifest['source_quality'],
        cohort=dict(eligible=int(full.n), after_duplicate_screen=int(story.n), editions=int(len(np.unique(story.edition))),
                    cities=len({story.editions[e]['city'] for e in np.unique(story.edition)}),
                    shape=int(cohort.shape_keep.sum()), shape_editions_left_out=len(cohort.shape_audit),
                    exact_age=int(cohort.exact_age_ok.sum()), exact_age_editions=len(cohort.granular_age_editions)),
        genders=list(GENDER_LABELS), ages=list(AGE_LABELS), themes=THEMES, files=dict(sorted(files.items())),
    )
    write(output / 'manifest.json', encode(manifest_out))
    print(json.dumps(dict(charts=len(files), seconds=round(time.time() - started, 1))))


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--output', default=str(ROOT / 'public/data/charts'))
    p.add_argument('--only', default='')
    p.add_argument('--cache', default=None, help=argparse.SUPPRESS)
    # Development only: build some charts into a folder of their own without failing on the rest of the catalog.
    p.add_argument('--partial', action='store_true', help=argparse.SUPPRESS)
    a = p.parse_args()
    run(a.output, {x for x in a.only.split(',') if x} or None, a.cache, a.partial)


if __name__ == '__main__':
    main()
