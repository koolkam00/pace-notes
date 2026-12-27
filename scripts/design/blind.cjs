#!/usr/bin/env node
'use strict';
// Pairs of captures for a reader who must not know which one is new (the autopilot's review, constitution §4.2).
//
//   node scripts/design/blind.cjs --before=<shoot output> --after=<shoot output> --out=<dir>
//
// For every page that both folders hold, copies the captures that differ to <out>/<page>/<profile>-<first|full|sheet1>-A.png
// and -B.png (one of the two alone when that version is a sheet longer). Which letter is the new version is drawn for each
// page, so a page's A is the same version on the phone, in the dark and on the desktop. The answer goes to <out>-key.json,
// beside the folder and never in it: hand the reader the folder only. Pages that did not change, or that only one folder
// holds, are named and left out. Two captures of one page can differ by a few pixels of noise, so up to 20 count as none.
const fs = require('node:fs');
const path = require('node:path');
const { randomInt } = require('node:crypto');
const { PNG } = require('playwright-core/lib/utilsBundle');

const option = (name) => (process.argv.find((a) => a.startsWith(`--${name}=`)) || '').slice(name.length + 3);
const [before, after, out] = ['before', 'after', 'out'].map(option).map((dir) => dir && path.resolve(dir));
if (!before || !after || !out) { console.error('Usage: node scripts/design/blind.cjs --before=<dir> --after=<dir> --out=<dir>'); process.exit(2); }

const NAME = /^(.+)-(first|full|sheet\d+)\.png$/;
/** page → its captures, as "phone/first" → file */
function captures(dir) {
  const pages = new Map();
  for (const profile of fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
    for (const file of fs.readdirSync(path.join(dir, profile))) {
      const [, page, part] = NAME.exec(file) || [];
      if (page) pages.set(page, (pages.get(page) || new Map()).set(`${profile}-${part}`, path.join(dir, profile, file)));
    }
  }
  return pages;
}
const NOISE = 20;
/** Whether two captures show the same: the same file, or as large and with no more than NOISE pixels that differ. */
function same(a, b) {
  if (!a || !b) return false;
  const files = [a, b].map((file) => fs.readFileSync(file));
  if (files[0].equals(files[1])) return true;
  const [one, two] = files.map((file) => PNG.sync.read(file));
  if (one.width !== two.width || one.height !== two.height) return false;
  let differ = 0;
  for (let i = 0; i < one.data.length && differ <= NOISE; i += 4) if (one.data.readUInt32LE(i) !== two.data.readUInt32LE(i)) differ += 1;
  return differ <= NOISE;
}

const old = captures(before), now = captures(after);
const both = [...now.keys()].filter((page) => old.has(page)).sort();
const key = {}, unchanged = [];
let pictures = 0;
fs.rmSync(out, { recursive: true, force: true });
for (const page of both) {
  const names = [...new Set([...now.get(page).keys(), ...old.get(page).keys()])].filter((name) => !same(now.get(page).get(name), old.get(page).get(name)));
  if (!names.length) { unchanged.push(page); continue; }
  key[page] = randomInt(2) ? 'A' : 'B';
  fs.mkdirSync(path.join(out, page), { recursive: true });
  for (const [version, letter] of [[now, key[page]], [old, key[page] === 'A' ? 'B' : 'A']]) {
    for (const name of names) if (version.get(page).has(name)) { fs.copyFileSync(version.get(page).get(name), path.join(out, page, `${name}-${letter}.png`)); pictures += 1; }
  }
}
fs.writeFileSync(`${out}-key.json`, `${JSON.stringify(key, null, 1)}\n`);
console.log(`${Object.keys(key).length} pages in two versions, ${pictures} pictures: ${out}\nWhich letter is new: ${out}-key.json`);
if (unchanged.length) console.log(`The same in both: ${unchanged.join(', ')}`);
const alone = [...now.keys(), ...old.keys()].filter((page) => !both.includes(page));
if (alone.length) console.log(`Only in one folder: ${alone.join(', ')}`);
