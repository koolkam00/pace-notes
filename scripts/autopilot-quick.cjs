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
const fs = require('node:fs');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const BUILT = path.join(ROOT, '.next', 'autopilot-built.json');
const at = process.argv.indexOf('--base');
const base = at > 0 ? process.argv[at + 1] : 'origin/main';
if (process.argv.length !== (at > 0 ? 4 : 2) || !base) { console.error('Usage: node scripts/autopilot-quick.cjs [--base origin/main]'); process.exit(2); }

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trimEnd();
const read = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } };
const seconds = (since) => `${Math.round((Date.now() - since) / 1000)} s`;

const failed = [];
/** Runs one check whole and says how it went; true when it passed. */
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
      resolve(code === 0);
    });
  });
}
const node = (name, ...args) => check(name, process.execPath, ...args);

async function main() {
  const began = Date.now(), head = git('rev-parse', 'HEAD'), open = git('status', '--porcelain');
  if (open) console.log(`Not committed yet, so the guard does not see it:\n${open.split('\n').slice(0, 12).join('\n')}`);
  const version = read(path.join(ROOT, 'out', 'version.json')), last = read(BUILT);
  const current = !open && last.head === head && last.builtAt === version.builtAt;

  const build = async () => {
    if (current) console.log('ok    build (this commit is built already)');
    else {
      fs.rmSync(BUILT, { force: true });
      if (!await check('build', 'npm', 'run', '--silent', 'build')) return;
      if (!open) fs.writeFileSync(BUILT, `${JSON.stringify({ head, builtAt: read(path.join(ROOT, 'out', 'version.json')).builtAt })}\n`);
    }
    await Promise.all([node('old browsers, the build', 'scripts/verify-browser-compat.cjs', '--build'), check('titles, links and pages in the build', 'npm', 'run', '--silent', 'verify:seo')]);
  };
  await Promise.all([
    node('what an autopilot pull request may change', 'scripts/autopilot-guard.cjs', '--base', base, '--head', 'HEAD'),
    node('analytics', 'scripts/verify-analytics.cjs'),
    node('old browsers, the source', 'scripts/verify-browser-compat.cjs'),
    build(),
    node('data and copy, the checks that take seconds', 'scripts/verify-data.cjs', '--quick'),
  ]);
  console.log(failed.length ? `\nFailed: ${failed.join('; ')} (${seconds(began)})` : `\nAll passed in ${seconds(began)}. Next: look at the pages, then push; GitHub runs the long checks.`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((error) => { console.error(error); process.exit(1); });
