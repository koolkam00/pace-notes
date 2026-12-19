/**
 * Compare your finish, read at build time (server only): the family's index and its all-races file, checked against the
 * digest the index records and against the adopted release, so a page is never built on a file of another release or
 * a file that changed after its index was written.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { COMPARE_ALL, COMPARE_DIR, type CompareAll, type CompareIndex } from './compare';

const dir = () => path.join(process.cwd(), 'public', 'data', COMPARE_DIR);

export function compareIndex(): CompareIndex {
  const index = JSON.parse(fs.readFileSync(path.join(dir(), 'index.json'), 'utf8')) as CompareIndex;
  const pin = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'analysis', 'release.json'), 'utf8')) as { tag: string };
  if (index.family !== 'compare' || index.release_tag !== pin.tag) throw new Error('The compare files are not the adopted release’s.');
  return index;
}

export function readCompare(): CompareAll {
  const data = fs.readFileSync(path.join(dir(), COMPARE_ALL));
  if (crypto.createHash('sha256').update(data).digest('hex') !== compareIndex().files[COMPARE_ALL]?.sha256) throw new Error('The compare file differs from its index.');
  return JSON.parse(data.toString('utf8')) as CompareAll;
}
