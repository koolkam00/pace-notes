#!/usr/bin/env node
'use strict';
// The checks before a push (`npm run autopilot:quick`), as many at once as this machine can carry: the rules of an
// autopilot pull request, analytics, old browsers, every data check that takes seconds, the build, and what is read in
// it. GitHub runs all of them again, with the long data checks and the browser scenarios.
//
//   node scripts/autopilot-quick.cjs [--base origin/main]
//
// A build of exactly this commit is not made twice. Of a check that passes one line is printed, of one that fails the end
// of what it said. Exits 0 when all passed, else 1.
//
// When /tmp/autopilot/before holds the build of the commit this branch starts from (the playbook, §4), it also lists every
// word that changed on the site (scripts/autopilot-words.cjs), whole in /tmp/autopilot/words.txt.
const fs = require('node:fs');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const BUILT = path.join(ROOT, '.next', 'autopilot-built.json');
const BEFORE = '/tmp/autopilot/before', WORDS = '/tmp/autopilot/words.txt';
const at = process.argv.indexOf('--base');
const base = at > 0 ? process.argv[at + 1] : 'origin/main';
if (process.argv.length !== (at > 0 ? 4 : 2) || !base) { console.error('Usage: node scripts/autopilot-quick.cjs [--base origin/main]'); process.exit(2); }

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trimEnd();
const read = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } };
const seconds = (since) => `${Math.round((Date.now() - since) / 1000)} s`;

const failed = [];
/** Runs one check whole and says how it went: { good, text }. */
function check(name, command, ...args) {
  const began = Date.now(), said = [];
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => said.push(data));
    child.on('error', (error) => said.push(Buffer.from(String(error))));
    child.on('close', (code) => {
      const text = Buffer.concat(said).toString('utf8').trimEnd();
      if (code !== 0) failed.push(name);
      console.log(code === 0 ? `ok    ${name} (${seconds(began)})` : `FAIL  ${name} (${seconds(began)}, exit ${code})\n${text.split('\n').slice(-60).map((line) => `      ${line}`).join('\n')}`);
      resolve({ good: code === 0, text });
    });
  });
}
const node = (name, ...args) => check(name, process.execPath, ...args);

async function main() {
  const began = Date.now(), head = git('rev-parse', 'HEAD'), open = git('status', '--porcelain');
  if (open) console.log(`Not committed yet, so the guard does not see it:\n${open.split('\n').slice(0, 12).join('\n')}`);
  const version = read(path.join(ROOT, 'out', 'version.json')), last = read(BUILT);
  const current = !open && last.head === head && last.builtAt === version.builtAt;

  let changed = '';
  const words = async () => {
    fs.rmSync(WORDS, { force: true });
    let start = '';
    try { start = git('merge-base', base, 'HEAD'); } catch { /* the guard says so */ }
    const was = read(path.join(BEFORE, 'version.json')).sha;
    if (!was || was !== start) { console.log(`skip  the words that changed (${was ? `${BEFORE} is the build of ${was.slice(0, 9)}, and this branch starts from ${start.slice(0, 9)}` : `no build of the version before in ${BEFORE}`})`); return; }
    changed = (await node('the words that changed, and their dates', 'scripts/autopilot-words.cjs', '--before', BEFORE)).text;
    fs.writeFileSync(WORDS, `${changed}\n`);
  };
  const build = async () => {
    if (current) console.log('ok    build (this commit is built already)');
    else {
      fs.rmSync(BUILT, { force: true });
      if (!(await check('build', 'npm', 'run', '--silent', 'build')).good) return;
      if (!open) fs.writeFileSync(BUILT, `${JSON.stringify({ head, builtAt: read(path.join(ROOT, 'out', 'version.json')).builtAt })}\n`);
    }
    await Promise.all([words(), node('old browsers, the build', 'scripts/verify-browser-compat.cjs', '--build'), check('titles, links and pages in the build', 'npm', 'run', '--silent', 'verify:seo'),
      node('data and copy, on the finished pages', 'scripts/verify-data.cjs', '--built')]);
  };
  await Promise.all([
    node('what an autopilot pull request may change', 'scripts/autopilot-guard.cjs', '--base', base, '--head', 'HEAD'),
    node('analytics', 'scripts/verify-analytics.cjs'),
    node('old browsers, the source', 'scripts/verify-browser-compat.cjs'),
    build(),
    node('data and copy, the checks that take seconds', 'scripts/verify-data.cjs', '--quick'),
  ]);
  const lines = changed.split('\n');
  if (changed) console.log(`\n${lines.slice(0, 40).join('\n')}${lines.length > 40 ? `\n… and ${lines.length - 40} more lines in ${WORDS}` : ''}`);
  console.log(failed.length ? `\nFailed: ${failed.join('; ')} (${seconds(began)})` : `\nAll passed in ${seconds(began)}. Next: look at the pages, then push; GitHub runs the long checks.`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((error) => { console.error(error); process.exit(1); });
