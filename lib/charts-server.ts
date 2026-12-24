import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import release from '@/analysis/release.json';
import catalog from '@/lib/charts/catalog.json';
import { chartWords, highLinksReading, type ChartWords } from '@/lib/charts/registry';
import { shortRace, shortLabel, theRace } from '@/lib/race-names';
import type { CatalogItem, ChartFile, ChartsManifest } from '@/lib/charts/types';

const ROOT = () => path.join(process.cwd(), 'public/data/charts');
const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

let verified: { key: string; manifest: ChartsManifest } | undefined;

/**
 * The charts manifest, verified once per process: release pin, the marathon cohort it was built from (the SHA-256 of
 * analysis/marathon-cohort/manifest.json, read from the checkout at build time; the field keeps the name it had when it
 * held the runner lookup's manifest), catalog and every file digest.
 */
export function getChartsManifest(): ChartsManifest {
  const stat = fs.statSync(path.join(ROOT(), 'manifest.json'));
  const key = `${stat.size}:${stat.mtimeMs}`;
  if (verified?.key === key) return verified.manifest;
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT(), 'manifest.json')).toString()) as ChartsManifest;
  const cohortBytes = fs.readFileSync(path.join(process.cwd(), 'analysis/marathon-cohort/manifest.json'));
  if (manifest.schema_version !== 1 || manifest.release_tag !== release.tag) throw new Error('Chart data must use the adopted release.');
  if (manifest.runner_manifest_sha256 !== sha256(cohortBytes)) throw new Error('Chart data must be rebuilt for the current marathon cohort.');
  if (manifest.catalog_sha256 !== sha256(fs.readFileSync(path.join(process.cwd(), 'lib/charts/catalog.json')))) throw new Error('Chart data must be rebuilt for the current catalog.');
  for (const [name, meta] of Object.entries(manifest.files)) {
    const file = fs.readFileSync(path.join(ROOT(), name));
    if (file.length !== meta.bytes || sha256(file) !== meta.sha256) throw new Error(`Chart data file changed after its manifest was written: ${name}`);
  }
  verified = { key, manifest };
  return manifest;
}

export const CATALOG = catalog as CatalogItem[];

/**
 * A chart's spec with its races named as the site names them (lib/race-names.ts): the file keeps the data's keys and its
 * digest, and every label drawn, listed or read aloud from the spec is the race's name. Whole labels only ("Washington",
 * "Washington 2008"), so no sentence is rewritten.
 */
function racesNamed<T>(spec: T): T {
  if (typeof spec === 'string') return shortLabel(spec) as T;
  if (Array.isArray(spec)) return spec.map(racesNamed) as T;
  return spec && typeof spec === 'object' ? Object.fromEntries(Object.entries(spec).map(([k, v]) => [k, racesNamed(v)])) as T : spec;
}

/** The marathon keys inside a chart's method note, named: "Washington 2018" is an edition, "Washington" alone the race. */
const methodNamed = (text: string) => text.replace(/\bWashington\b(?: (?=\d))?/g, (key) => (key.endsWith(' ') ? `${shortRace('Washington')} ` : theRace(key)));

/** One verified chart file. */
export function readChart(slug: string): ChartFile {
  const manifest = getChartsManifest();
  const name = `${slug}.json`;
  if (!manifest.files[name]) throw new Error(`Unknown chart data file: ${name}`);
  const value = JSON.parse(fs.readFileSync(path.join(ROOT(), name)).toString()) as ChartFile;
  if (value.release_tag !== manifest.release_tag || value.slug !== slug) throw new Error(`Chart data mismatch: ${name}`);
  return { ...value, plot: racesNamed(value.plot), ...(value.method ? { method: methodNamed(value.method) } : {}) };
}

/**
 * The charts that follow linked records, each with its published words and its takeaway on high-confidence links
 * alone, for the one sensitivity table on /methodology (lead rulings R6 and D38): `high` is null when too few high
 * links were left to count the chart.
 */
export function linkedReadings(): { item: CatalogItem; words: ChartWords; high: { guard: boolean; plain: string } | null }[] {
  return CATALOG.map((item) => ({ item, file: readChart(item.slug) })).filter(({ file }) => file.high_links)
    .map(({ item, file }) => ({ item, words: chartWords(item, file), high: highLinksReading(item, file) }));
}

export const chartByNumber = (n: number) => CATALOG.find((c) => c.number === n);
export const chartHref = (n: number) => `/charts/${n}`;
