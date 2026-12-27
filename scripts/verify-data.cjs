#!/usr/bin/env node
'use strict';
// Every check of the published data (`npm run verify:data`), side by side on the processors of this machine.
//
//   node scripts/verify-data.cjs                       every check
//   node scripts/verify-data.cjs --group charts        one group; CI runs the groups as separate jobs (site-validation.yml)
//   node scripts/verify-data.cjs --only charts,half    the checks whose name contains one of the words
//   node scripts/verify-data.cjs --quick               those that take seconds and can run beside a build
//   node scripts/verify-data.cjs --built               after a build: those that also read the finished pages in out/
//   node scripts/verify-data.cjs --list                what would run, without running it
//   node scripts/verify-data.cjs --self-test           what counts as passed, and as a gap (npm run verify:autopilot)
//
// Until December 26, 2026 the same commands ran one after the other, which had grown to 28 minutes in CI. They read files
// and write none, so their order never mattered; each still runs whole, in a process of its own, and one failure no longer
// hides the next. A check that fails, stops, says nothing, or runs longer than 20 minutes fails the run.
//
// Before anything runs, the list is held to the repository: every scripts/verify-*.cjs is here or runs in the place
// ELSEWHERE names, with its own self-test where it has one; every set of share pictures is checked; and CI's workflow runs
// every group and every share, and its two last jobs wait for all of them. What nobody runs therefore fails this command.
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
  ['charts', 'verify-css.cjs --self-test', 5, 1],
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
  ['families', 'verify-duplicate-editions.cjs --self-test', 5, 1],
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
  ['families', 'verify-tiers.cjs --self-test', 5, 1],
  ['families', 'verify-tiers.cjs', 5, 1],
  ['families', 'verify-race-names.cjs --self-test', 5, 1],
  ['families', 'verify-race-names.cjs', 5, 1],
].map(([group, command, seconds, gigabytes, processors]) => ({ group, name: command.replace(/^--max-old-space-size=\d+ /, '').replace('.cjs', ''), seconds, gigabytes, processors,
  args: command.split(' ').map(word => (word.endsWith('.cjs') ? path.join('scripts', word) : word)) }));

/**
 * The checks that also read the finished pages (out/), with the option that insists on them where there is one. CI's data
 * jobs have no build, so until December 26, 2026 nobody but a person at a keyboard ran that part. Beside a build they would
 * read half a site: `--quick` leaves them out, and `--built` runs them when the build is done.
 */
const BUILT = {
  'verify-menu.cjs': '--html', 'verify-chapters.cjs': '--html', 'verify-half.cjs': '--html',
  'verify-tools.cjs': '', 'verify-compare.cjs': '', 'verify-finish-times.cjs': '', 'verify-linked.cjs': '',
};

/** The verifiers that are not checks of the committed data, and the file that runs each. */
const ELSEWHERE = {
  'verify-data.cjs': 'package.json',
  'verify-analytics.cjs': '.github/workflows/site-validation.yml',
  'verify-browser-compat.cjs': '.github/workflows/site-validation.yml',
  'verify-seo.cjs': '.github/workflows/site-validation.yml',
  'verify-replay-e2e.cjs': '.github/workflows/site-validation.yml',
  'verify-seo-live.cjs': 'scripts/autopilot-smoke.cjs',
  'verify-half-source.cjs': '.github/workflows/half.yml',
};
/** Verifiers whose self-test is not in the list, and why. */
const SELF_TEST_BY_HAND = { 'verify-lookup.cjs': 'it breaks a whole build one way at a time: run it after a change to the verifier' };
const COMMAND_OF = { 'verify-analytics.cjs': 'verify:analytics', 'verify-browser-compat.cjs': 'verify:compat', 'verify-seo.cjs': 'verify:seo', 'verify-replay-e2e.cjs': 'verify:replay-e2e' };

const fileOf = check => path.basename(check.args.find(word => word.endsWith('.cjs')) || '');

/** What is wrong with the list and with CI's use of it; empty when nothing is left out. `files` stands in for files on disk. */
function gaps(files = {}, checks = CHECKS, built = BUILT) {
  const read = file => { if (file in files) return files[file]; try { return fs.readFileSync(path.join(ROOT, file), 'utf8'); } catch { return ''; } };
  const found = [];
  const listed = new Set(checks.flatMap(check => check.args).filter(word => word.endsWith('.cjs')).map(file => path.basename(file)));
  for (const file of fs.readdirSync(__dirname).filter(name => /^verify-.*\.cjs$/.test(name)).sort()) {
    const place = ELSEWHERE[file];
    if (listed.has(file)) { if (place) found.push(`scripts/${file} is in the list and in ELSEWHERE`); continue; }
    if (!place) found.push(`scripts/${file} runs nowhere: add it to CHECKS in scripts/verify-data.cjs, or to ELSEWHERE with the file that runs it`);
    else if (!read(place).includes(COMMAND_OF[file] || file)) found.push(`${place} does not run scripts/${file}`);
  }
  for (const file of listed) {
    // `npm run verify:seo` runs the others that read out/, each with its option.
    if (/['"/]out['"/]/.test(read(`scripts/${file}`)) && !(file in built) && !new RegExp(`scripts/${file} --(?:html|build)\\b`).test(read('package.json'))) found.push(`scripts/${file} reads the finished pages, and nobody runs it after a build: add it to BUILT in scripts/verify-data.cjs`);
  }
  const names = checks.map(check => check.name);
  for (const name of new Set(names.filter((one, at) => names.indexOf(one) !== at))) found.push(`${name} is in the list twice`);
  for (const file of listed) {
    if (!fs.existsSync(path.join(__dirname, file))) { found.push(`scripts/${file} is in the list and does not exist`); continue; }
    const itself = file.replace('.cjs', '');
    if (/^verify-/.test(file) && !names.includes(itself)) found.push(`${itself} is in the list only with an option`);
    if (/['"]--self-test['"]/.test(read(`scripts/${file}`)) && !names.includes(`${itself} --self-test`) && !SELF_TEST_BY_HAND[file]) found.push(`scripts/${file} has a self-test that nobody runs`);
  }
  const sets = /\bSHARE_SETS = \{([^}]*)\}/.exec(read('scripts/build-chart-cards.cjs'));
  if (!sets) found.push('scripts/build-chart-cards.cjs names no sets of share pictures');
  else for (const set of new Set([...sets[1].matchAll(/'(\w+)'/g)].map(match => match[1]))) if (!names.includes(`build-chart-cards --check${set === 'charts' ? '' : ` --set ${set}`}`)) found.push(`the share pictures of the set "${set}" are not checked`);

  const place = '.github/workflows/site-validation.yml', workflow = read(place);
  const row = name => { const match = new RegExp(`^\\s*${name}: \\[([^\\]]*)\\]`, 'm').exec(workflow); return match ? match[1].split(',').map(word => word.trim()) : []; };
  const inCi = row('group').sort(), groups = [...new Set(checks.map(check => check.group))].sort(), shares = row('share');
  if (inCi.join() !== groups.join()) found.push(`the groups of ${place} are ${inCi.join(', ') || 'missing'}; the list has ${groups.join(', ')}`);
  if (!shares.length || shares.some((share, at) => share !== String(at + 1)) || !workflow.includes('--shard=${{ matrix.share }}/${{ strategy.job-total }}')) found.push(`${place} does not run every share of the browser checks`);
  if (!/\n {8}run: npm run build\n[\s\S]*?\n {8}run: node scripts\/verify-data\.cjs --built\n[\s\S]*?\n {2}verify:\n/.test(workflow)) found.push(`${place} does not run the checks of the finished pages after the build`);
  // A merge waits for these two jobs and no other, so each has to wait for everything behind it, and to look at how it ended.
  for (const [name, needs] of [['verify', ['data', 'build']], ['privacy-e2e', ['browser']]]) {
    const job = (new RegExp(`^  ${name}:\\n([\\s\\S]*?)(?=^  [\\w-]+:\\n|(?![\\s\\S]))`, 'm').exec(workflow) || ['', ''])[1];
    const missing = needs.filter(one => !new RegExp(`needs: \\[[^\\]]*\\b${one}\\b`).test(job) || !job.includes(`${one.toUpperCase()}: \${{ needs.${one}.result }}`) || !job.includes(`[ "$${one.toUpperCase()}" = success ]`));
    if (missing.length || !job.includes('if: always()')) found.push(`the job ${name} of ${place} can pass without ${missing.join(' and ') || needs.join(' and ')}`);
  }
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
      // Every check says what it checked. One that ends well without a word did not get that far.
      const text = Buffer.concat(output).toString('utf8').trimEnd(), good = code === 0 && text !== '';
      const why = good ? '' : late ? `, stopped after ${LIMIT_MINUTES} minutes` : signal ? `, stopped by ${signal}` : code === 0 ? ', ended without a word' : `, exit ${code}`;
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

/** The runner on checks made up here, and the list with one thing left out at a time. */
async function selfTest() {
  let tests = 0;
  const wrong = [], ok = (what, truth) => { tests += 1; if (!truth) wrong.push(what); };
  const check = code => ({ group: 'self-test', name: 'self-test', seconds: 1, gigabytes: 0, args: ['-e', code] });
  const fine = () => check("console.log('fine')");
  const { log, error } = console;
  try {
    console.log = () => {}; console.error = () => {};
    ok('checks that speak and end well pass', await run([fine(), fine(), fine()]) === true);
    for (const [what, code] of [['fails', "console.log('fine'); process.exitCode = 1"], ['throws', "throw new Error('x')"], ['ends without a word', ''], ['waits for something that never comes', "new Promise(() => {}).then(() => console.log('fine'))"], ['is killed', "console.log('fine'); process.kill(process.pid, 'SIGKILL')"]]) ok(`a check that ${what} fails the run`, await run([fine(), check(code), fine()]) === false);
  } finally { console.log = log; console.error = error; }
  ok('the list as it is has no gap', gaps().length === 0);
  for (const left of CHECKS) ok(`${left.name} left out of the list is a gap`, gaps({}, CHECKS.filter(one => one !== left)).length > 0);
  ok('a check named twice is a gap', gaps({}, [...CHECKS, CHECKS[0]]).length > 0);
  for (const left of Object.keys(BUILT)) ok(`${left} not run after a build is a gap`, gaps({}, CHECKS, Object.fromEntries(Object.entries(BUILT).filter(([file]) => file !== left))).length > 0);
  const place = '.github/workflows/site-validation.yml', workflow = fs.readFileSync(path.join(ROOT, place), 'utf8');
  for (const [what, from, to] of [['a group', 'group: [search, charts, families]', 'group: [search, families]'], ['a share', 'share: [1, 2, 3, 4]', 'share: [1, 2, 4]'], ['a fifth of the browser checks', '/${{ strategy.job-total }} --keep', '/5 --keep'], ['data', 'needs: [data, build]', 'needs: [build]'], ['build', 'needs: [data, build]', 'needs: [data]'], ['the result of the build', '&& [ "$BUILD" = success ]', ''], ['the browser checks', 'needs: [browser]', 'needs: []'], ['the result of the browser checks', '[ "$BROWSER" = success ]', 'true'], ['a job that is always asked', 'needs: [data, build]\n    if: always()', 'needs: [data, build]'], ['the checks of the finished pages', '        run: node scripts/verify-data.cjs --built\n', '']]) {
    ok(`the workflow without ${what} is a gap`, workflow.includes(from) && gaps({ [place]: workflow.replace(from, () => to) }).length > 0);
  }
  if (wrong.length) { console.error(`verify-data self-test: ${wrong.length} of ${tests} checks FAILED\n- ${wrong.join('\n- ')}`); return 1; }
  console.log(`verify-data self-test: ${tests} checks passed (what counts as passed, and as a gap in the list or in CI)`);
  return 0;
}

async function main() {
  if (process.argv.includes('--self-test')) { process.exitCode = await selfTest(); return; }
  const args = process.argv.slice(2), options = {};
  for (let i = 0; i < args.length; i++) {
    if (['--list', '--quick', '--built'].includes(args[i])) options[args[i].slice(2)] = true;
    else if (['--group', '--only'].includes(args[i]) && args[i + 1]) options[args[i].slice(2)] = args[++i];
    else { console.error('Usage: node scripts/verify-data.cjs [--group search|charts|families] [--only word,...] [--quick | --built] [--list]'); process.exit(2); }
  }
  if (options.built && !options.list && !fs.existsSync(path.join(ROOT, 'out', 'index.html'))) { console.error('--built reads the finished pages in out/: run npm run build first.'); process.exit(2); }
  const wrong = gaps();
  if (wrong.length) { console.error('The list of data checks has a gap:'); for (const line of wrong) console.error(`  ${line}`); process.exit(1); }
  const words = options.only ? options.only.split(',').filter(Boolean) : null;
  const checks = CHECKS.filter(check => (!options.group || check.group === options.group) && (!words || words.some(word => check.name.includes(word))) && (!options.quick || (check.seconds < 60 && !(fileOf(check) in BUILT))) && (!options.built || fileOf(check) in BUILT))
    .map(check => (options.built && BUILT[fileOf(check)] ? { ...check, name: `${check.name} ${BUILT[fileOf(check)]}`, args: [...check.args, BUILT[fileOf(check)]] } : check));
  if (!checks.length) { console.error('No data check matches.'); process.exit(2); }
  if (options.list) { for (const check of checks) console.log(`${check.group.padEnd(9)}${check.name}`); console.log(`${checks.length} data checks`); return; }
  if (!await run(checks)) process.exit(1);
}

main().catch(error => { console.error(error); process.exit(1); });
