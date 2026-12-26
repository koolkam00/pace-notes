#!/usr/bin/env node
'use strict';
// Every check of the published data (`npm run verify:data`), side by side on the processors of this machine.
//
//   node scripts/verify-data.cjs                       every check
//   node scripts/verify-data.cjs --group charts        one group; CI runs the groups as separate jobs (site-validation.yml)
//   node scripts/verify-data.cjs --only charts,half    the checks whose name contains one of the words
//   node scripts/verify-data.cjs --list                what would run, without running it
//
// Until December 26, 2026 the same commands ran one after the other, which had grown to 28 minutes in CI. They read files
// and write none, so their order never mattered; each still runs whole, in a process of its own, and one failure no longer
// hides the next. A check that fails, stops, or runs longer than 20 minutes fails the run.
//
// Before anything runs, the list is held to the repository: every scripts/verify-*.cjs is here or runs in the place
// ELSEWHERE names, and CI's workflow runs every group. A new verifier that nobody runs therefore fails this command.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const LIMIT_MINUTES = 20;

// [group, command, seconds, gigabytes]: the seconds only order the work, longest first. "all" processors: the check
// shares its own work over them (scripts/lib/threads.cjs), so nothing runs beside it.
const CHECKS = [
  ['search', 'verify-lookup.cjs', 155, 4, 'all'],
  ['search', 'verify-runner-search.cjs', 60, 4, 'all'],

  ['charts', '--max-old-space-size=4096 verify-charts.cjs', 217, 5],
  ['charts', 'build-chart-cards.cjs --check', 10, 1],
  ['charts', 'build-chart-cards.cjs --check --set stories', 5, 1],
  ['charts', 'build-chart-cards.cjs --check --set courses', 5, 1],
  ['charts', 'build-chart-cards.cjs --check --set half', 5, 1],
  ['charts', 'build-chart-cards.cjs --check --set pages', 5, 1],
  ['charts', 'verify-share.cjs --self-test', 5, 1],
  ['charts', 'verify-share.cjs', 5, 1],
  ['charts', 'verify-css.cjs', 5, 1],
  ['charts', 'verify-menu.cjs', 5, 1],
  ['charts', 'verify-chapters.cjs', 5, 1],
  ['charts', 'verify-nuggets.cjs', 5, 1],
  ['charts', 'verify-home.cjs', 5, 1],
  ['charts', 'verify-index.cjs', 5, 1],
  ['charts', 'verify-study.cjs', 5, 1],
  ['charts', 'verify-research.cjs', 5, 1],
  ['charts', 'verify-units.cjs', 5, 1],
  ['charts', 'verify-tools.cjs', 10, 2],
  ['charts', 'verify-goal-pages.cjs', 5, 1],
  ['charts', 'verify-time-input.cjs --self-test', 5, 1],
  ['charts', 'verify-time-input.cjs', 5, 1],
  ['charts', 'verify-weather.cjs', 5, 1],

  ['families', 'verify-insights.cjs', 134, 3],
  ['families', 'verify-all-finisher-context.cjs', 60, 2],
  ['families', 'verify-fast-start-all.cjs', 31, 2],
  ['families', 'verify-fast-start.cjs', 28, 2],
  ['families', 'verify-cohort.cjs', 14, 2],
  ['families', 'verify-runner-context.cjs', 12, 2],
  ['families', 'verify-compare.cjs', 10, 1],
  ['families', 'verify-ten-analyses.cjs', 9, 1],
  ['families', 'verify-races.cjs --self-test', 9, 1],
  ['families', 'verify-duplicate-editions.cjs', 8, 2],
  ['families', 'verify-half.cjs', 8, 2],
  ['families', 'verify-linked.cjs --self-test', 8, 1],
  ['families', 'verify-linked.cjs', 8, 1],
  ['families', 'verify-races.cjs', 8, 1],
  ['families', 'verify-report.cjs', 8, 2],
  ['families', 'verify-personalized.cjs', 5, 1],
  ['families', 'verify-runner-context-client.cjs', 5, 1],
  ['families', 'verify-runner-context-ui.cjs', 5, 1],
  ['families', 'verify-fast-start-client.cjs', 5, 1],
  ['families', 'verify-all-finisher-context-client.cjs', 5, 1],
  ['families', 'verify-finish-times.cjs', 5, 1],
  ['families', 'verify-courses.cjs', 5, 1],
  ['families', 'verify-tiers.cjs', 5, 1],
  ['families', 'verify-race-names.cjs --self-test', 5, 1],
  ['families', 'verify-race-names.cjs', 5, 1],
].map(([group, command, seconds, gigabytes, processors]) => ({ group, name: command.replace(/^--max-old-space-size=\d+ /, '').replace('.cjs', ''), seconds, gigabytes, processors,
  args: command.split(' ').map(word => (word.endsWith('.cjs') ? path.join('scripts', word) : word)) }));

/** The verifiers that are not checks of the committed data, and the file that runs each. */
const ELSEWHERE = {
  'verify-data.cjs': 'package.json',
  'verify-analytics.cjs': '.github/workflows/site-validation.yml',
  'verify-browser-compat.cjs': '.github/workflows/site-validation.yml',
  'verify-seo.cjs': '.github/workflows/site-validation.yml',
  'verify-replay-e2e.cjs': '.github/workflows/site-validation.yml',
  'verify-seo-live.cjs': '.github/workflows/autopilot-merge.yml',
  'verify-half-source.cjs': '.github/workflows/half.yml',
};
const COMMAND_OF = { 'verify-analytics.cjs': 'verify:analytics', 'verify-browser-compat.cjs': 'verify:compat', 'verify-seo.cjs': 'verify:seo', 'verify-replay-e2e.cjs': 'verify:replay-e2e' };

/** What is wrong with the list itself; empty when every verifier runs somewhere and CI runs every group. */
function gaps() {
  const read = file => { try { return fs.readFileSync(path.join(ROOT, file), 'utf8'); } catch { return ''; } };
  const found = [];
  const listed = new Set(CHECKS.flatMap(check => check.args).filter(word => word.endsWith('.cjs')).map(file => path.basename(file)));
  for (const file of fs.readdirSync(__dirname).filter(name => /^verify-.*\.cjs$/.test(name)).sort()) {
    const place = ELSEWHERE[file];
    if (listed.has(file)) { if (place) found.push(`scripts/${file} is in the list and in ELSEWHERE`); continue; }
    if (!place) found.push(`scripts/${file} runs nowhere: add it to CHECKS in scripts/verify-data.cjs, or to ELSEWHERE with the file that runs it`);
    else if (!read(place).includes(COMMAND_OF[file] || file)) found.push(`${place} does not run scripts/${file}`);
  }
  for (const file of [...listed]) if (!fs.existsSync(path.join(__dirname, file))) found.push(`scripts/${file} is in the list and does not exist`);
  const names = CHECKS.map(check => check.name);
  for (const name of new Set(names.filter((one, at) => names.indexOf(one) !== at))) found.push(`${name} is in the list twice`);
  const matrix = /^\s*group: \[([^\]]*)\]/m.exec(read('.github/workflows/site-validation.yml'));
  const inCi = matrix ? matrix[1].split(',').map(word => word.trim()).sort() : [], groups = [...new Set(CHECKS.map(check => check.group))].sort();
  if (inCi.join() !== groups.join()) found.push(`the groups of .github/workflows/site-validation.yml are ${inCi.join(', ') || 'missing'}; the list has ${groups.join(', ')}`);
  return found;
}

async function run(checks) {
  const processors = Math.max(1, os.availableParallelism()), memory = os.totalmem() / 2 ** 30 * 0.8;
  const inActions = process.env.GITHUB_ACTIONS === 'true';
  const need = check => (check.processors === 'all' ? processors : 1);
  const waiting = [...checks].sort((a, b) => need(b) - need(a) || b.seconds - a.seconds), running = new Map(), failed = [];
  const started = Date.now(), since = time => Math.round((Date.now() - time) / 1000);
  let finish;
  const finished = new Promise(resolve => { finish = resolve; });
  const stop = () => { for (const child of running.values()) child.process.kill('SIGKILL'); };
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { stop(); process.exit(1); });
  const fill = () => {
    for (const check of [...waiting]) {
      const used = [...running.keys()];
      const free = processors - used.reduce((sum, one) => sum + need(one), 0), room = memory - used.reduce((sum, one) => sum + one.gigabytes, 0);
      if (used.length && (need(check) > free || check.gigabytes > room)) continue;
      waiting.splice(waiting.indexOf(check), 1);
      start(check);
    }
    if (!running.size) finish();
  };
  const start = check => {
    const began = Date.now(), output = [];
    const child = spawn(process.execPath, check.args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    let late = false;
    const timer = setTimeout(() => { late = true; child.kill('SIGKILL'); }, LIMIT_MINUTES * 60_000);
    running.set(check, { process: child });
    child.stdout.on('data', data => output.push(data));
    child.stderr.on('data', data => output.push(data));
    child.on('error', error => output.push(Buffer.from(String(error))));
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      running.delete(check);
      const text = Buffer.concat(output).toString('utf8').trimEnd(), good = code === 0;
      const why = good ? '' : late ? `, stopped after ${LIMIT_MINUTES} minutes` : signal ? `, stopped by ${signal}` : `, exit ${code}`;
      const line = `${good ? 'ok  ' : 'FAIL'} ${check.name} (${since(began)} s${why})`;
      if (!good) failed.push({ check, line, text });
      if (inActions) console.log(`::group::${line}\n${text}\n::endgroup::`);
      else console.log(good ? line : `${line}\n${text.split('\n').map(one => `     ${one}`).join('\n')}`);
      fill();
    });
  };
  fill();
  await finished;
  for (const { line, text } of failed) console.error(`\n${line}\n${text.split('\n').slice(-60).join('\n')}`);
  console.log(`\n${checks.length - failed.length} of ${checks.length} data checks passed in ${since(started)} s${failed.length ? `; failed: ${failed.map(({ check }) => check.name).join(', ')}` : ''}.`);
  return failed.length === 0 && waiting.length === 0;
}

async function main() {
  const args = process.argv.slice(2), options = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--list') options.list = true;
    else if (['--group', '--only'].includes(args[i]) && args[i + 1]) options[args[i].slice(2)] = args[++i];
    else { console.error('Usage: node scripts/verify-data.cjs [--group search|charts|families] [--only word,...] [--list]'); process.exit(2); }
  }
  const wrong = gaps();
  if (wrong.length) { console.error('The list of data checks has a gap:'); for (const line of wrong) console.error(`  ${line}`); process.exit(1); }
  const words = options.only ? options.only.split(',').filter(Boolean) : null;
  const checks = CHECKS.filter(check => (!options.group || check.group === options.group) && (!words || words.some(word => check.name.includes(word))));
  if (!checks.length) { console.error('No data check matches.'); process.exit(2); }
  if (options.list) { for (const check of checks) console.log(`${check.group.padEnd(9)}${check.name}`); console.log(`${checks.length} data checks`); return; }
  if (!await run(checks)) process.exit(1);
}

main().catch(error => { console.error(error); process.exit(1); });
