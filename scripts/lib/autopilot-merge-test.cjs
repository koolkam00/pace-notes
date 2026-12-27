/**
 * The tests of scripts/autopilot-merge.cjs (node scripts/autopilot-merge.cjs --self-test). Every command runs for real
 * against a stand-in for GitHub's API kept in memory; the guard and the undo run on real git repositories in a temporary
 * folder; and the workflow files are read for the rules that keep a pull request from merging itself. No network.
 */
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { CONFIG, GATES, LABELS, MARK, PATIENT, BOT, BOT_EMAIL, ROOT, main, createClient, undoOnMain, runGuardWithGit, summaryOf, fixes, short } = require('../autopilot-merge.cjs');
const { LEDGER, RECORDS, protectedBy } = require('../autopilot-guard.cjs');
const workflows = require('./autopilot-workflows.cjs');

const SHA = (c) => c.repeat(40);
const HEAD = SHA('a');     // the pull request's commit
const MAIN = SHA('1');     // main when it is checked
const MERGED = SHA('d');   // the squash commit the stand-in makes
const REPO = 'koolkam00/pace-notes';
const START = Date.parse('2026-12-28T13:30:00Z');
const PREVIEW = 'https://htw-live-study-abc-koolkam00s-projects.vercel.app';
const at = (minutes) => new Date(START + minutes * 60000).toISOString();
const vercel = { login: 'vercel[bot]' };
/** A review thread as GraphQL gives it: started by the automatic review unless `by` says who. */
const CODEX = { type: 'Bot', login: 'chatgpt-codex-connector', association: 'NONE' };
const OWNER = { type: 'User', login: 'koolkam00', association: 'OWNER' };
const STRANGER = { type: 'User', login: 'someone', association: 'NONE' };
const thread = (file, { isResolved = false, by = CODEX } = {}) => ({ isResolved, path: file, comments: { nodes: [{ author: by && { __typename: by.type, login: by.login }, authorAssociation: by ? by.association : 'NONE' }] } });
const SITE = '.github/workflows/site-validation.yml';
const review = (sha, status, extra = {}) => `Reviewing.\n<!-- codex-review-state:v1 ${JSON.stringify({ code_review: { commit_sha: sha, status, has_any_findings: false, ...extra }, security_review: { status: 'skipped' } })} -->`;

/** Everything GitHub knows, with one autopilot pull request (#7) that passes every gate. */
function world(edit) {
  const s = {
    now: START, mainSha: MAIN, parents: {}, nextId: 9000, faults: [], labels: Object.keys(LABELS), created: [], merges: [], behind: {}, tmp: null,
    prs: { 7: {
      number: 7, state: 'open', merged: false, draft: false, title: 'Clearer home page', body: '<!-- template -->\nLead with the question runners ask.\n\n## Details\n\nMore.', created_at: at(-30), updated_at: at(-5),
      user: { login: 'koolkam00' }, head: { ref: 'autopilot/2026-12-28-home', sha: HEAD, repo: { full_name: REPO } }, base: { ref: 'main' }, labels: [{ name: 'autopilot' }], mergeable: true, mergeable_state: 'clean',
    } },
    issues: [], threads: {}, reviews: {}, timeline: { 7: [{ event: 'ready_for_review', created_at: at(-20) }] },
    comments: { 7: [{ id: 1, user: { login: CONFIG.reviewer }, created_at: at(-19), body: review(HEAD, 'completed') }] },
    checks: [
      { id: 101, name: 'verify', app: 'github-actions', suite: 11 }, { id: 102, name: 'privacy-e2e', app: 'github-actions', suite: 11 },
      { id: 103, name: 'Vercel Preview Comments', app: 'vercel', suite: 13 }, { id: 104, name: 'autopilot-guard', app: 'github-actions', suite: 12 }, { id: 105, name: 'half', app: 'github-actions', suite: 14, conclusion: 'skipped' },
    ].map(({ app, suite, ...c }) => ({ head_sha: HEAD, status: 'completed', conclusion: 'success', started_at: at(-19), app: { slug: app }, check_suite: { id: suite }, ...c })),
    // Which workflow each suite belongs to, as GitHub's list of runs says it.
    workflows: { 11: SITE, 12: '.github/workflows/autopilot-guard.yml', 14: '.github/workflows/half.yml' },
    suites: { [HEAD]: [{ id: 1, created_at: at(-21) }] },
    statuses: { [HEAD]: [{ id: 2, context: 'Vercel', state: 'success', creator: vercel, created_at: at(-17), updated_at: at(-17) }, { id: 1, context: 'Vercel', state: 'pending', creator: vercel, created_at: at(-20), updated_at: at(-20) }] },
    deployments: [{ id: 501, sha: HEAD, environment: 'Preview', creator: vercel, created_at: at(-20) }],
    deploymentStatuses: { 501: [{ id: 2, state: 'success', environment_url: PREVIEW, creator: vercel, created_at: at(-17) }, { id: 1, state: 'in_progress', creator: vercel, created_at: at(-20) }] },
  };
  if (edit) edit(s);
  return s;
}
const labelled = (item, name) => (item.labels || []).some((l) => l.name === name);

/** GitHub's API over the state above. `calls` keeps every request. */
function github(s, calls) {
  const json = (status, data, link) => new Response(data === undefined ? '' : JSON.stringify(data), { status, headers: { 'content-type': 'application/json', ...(link ? { link } : {}) } });
  const pages = (u, items, size = 100) => {
    const page = Number(u.searchParams.get('page') || 1);
    const next = new URL(u); next.searchParams.set('page', String(page + 1));
    return json(200, items.slice((page - 1) * size, page * size), page * size < items.length ? `<${next}>; rel="next"` : '');
  };
  const answer = (u, method, body) => {
    const p = u.pathname.replace(`/repos/${REPO}`, '');
    const key = `${method} ${p}`;
    const is = (pattern) => pattern.exec(key);
    let m;
    if (key === 'POST /graphql') { const nodes = s.threads[body.variables.number] || []; return json(200, { data: { repository: { pullRequest: { reviewThreads: { totalCount: s.threadCount || nodes.length, nodes } } } } }); }
    if (key === 'GET /pulls') {
      const wanted = u.searchParams.get('state');
      if (s.onPulls) s.onPulls(Number(u.searchParams.get('page') || 1));
      return pages(u, Object.values(s.prs).filter((pr) => pr.state === wanted).map(({ mergeable, merged_by: by, ...pr }) => pr), s.pullsPerPage);
    }
    if ((m = is(/^GET \/pulls\/(\d+)$/))) return s.prs[m[1]] ? json(200, s.prs[m[1]]) : json(404, { message: 'Not Found' });
    if (key === 'GET /issues') {
      // As on GitHub, pull requests are issues too.
      const wanted = u.searchParams.get('state');
      return pages(u, [...s.issues, ...Object.values(s.prs)].filter((i) => (wanted === 'all' || i.state === wanted) && labelled(i, u.searchParams.get('labels'))));
    }
    if ((m = is(/^GET \/commits\/(\w+)\/check-runs$/))) { const runs = s.checks.filter((r) => r.head_sha === m[1]); return json(200, { total_count: runs.length, check_runs: runs }); }
    if (key === 'GET /actions/runs') return json(200, { workflow_runs: Object.entries(s.workflows).map(([suite, file]) => ({ check_suite_id: Number(suite), path: file, head_sha: u.searchParams.get('head_sha') })) });
    if ((m = is(/^GET \/commits\/(\w+)\/check-suites$/))) return json(200, { check_suites: s.suites[m[1]] || [] });
    if ((m = is(/^GET \/commits\/(\w+)\/statuses$/))) return json(200, s.statuses[m[1]] || []);
    if ((m = is(/^GET \/pulls\/(\d+)\/reviews$/))) return json(200, s.reviews[m[1]] || []);
    if ((m = is(/^GET \/issues\/(\d+)\/timeline$/))) return json(200, s.timeline[m[1]] || []);
    if ((m = is(/^GET \/compare\/main\.\.\.(\w+)$/))) return json(200, { behind_by: s.behind[m[1]] || 0, ahead_by: 1, base_commit: { sha: s.comparedMain || s.mainSha } });
    if (key === 'GET /git/ref/heads/main') return json(200, { object: { sha: s.mainSha } });
    if ((m = is(/^GET \/git\/commits\/(\w+)$/))) return s.parents[m[1]] ? json(200, { parents: [{ sha: s.parents[m[1]] }] }) : json(404, { message: 'Not Found' });
    if (key === 'GET /deployments') return json(200, s.deployments.filter((d) => d.sha === u.searchParams.get('sha')));
    if ((m = is(/^GET \/deployments\/(\d+)\/statuses$/))) return json(200, s.deploymentStatuses[m[1]] || []);
    if ((m = is(/^GET \/issues\/(\d+)\/comments$/))) return pages(u, s.comments[m[1]] || [], 2); // small pages, so that following them is tested
    if ((m = is(/^POST \/issues\/(\d+)\/comments$/))) { const c = { id: (s.nextId += 1), user: { login: BOT }, created_at: new Date(s.now).toISOString(), body: body.body }; (s.comments[m[1]] = s.comments[m[1]] || []).push(c); return json(201, c); }
    if ((m = is(/^PATCH \/issues\/comments\/(\d+)$/))) { const c = Object.values(s.comments).flat().find((x) => x.id === Number(m[1])); c.body = body.body; return json(200, c); }
    if ((m = is(/^POST \/issues\/(\d+)\/labels$/))) { s.prs[m[1]].labels.push(...body.labels.map((name) => ({ name }))); return json(200, []); }
    if (key === 'GET /labels') return json(200, s.labels.map((name) => ({ name })));
    if (key === 'POST /labels') { s.labels.push(body.name); return json(201, body); }
    if (key === 'POST /issues') {
      const issue = { number: (s.nextId += 1), state: 'open', user: { login: BOT }, title: body.title, body: body.body, labels: body.labels.map((name) => ({ name })) };
      issue.html_url = `https://github.com/${REPO}/issues/${issue.number}`;
      s.issues.push(issue); s.created.push(issue);
      return json(201, issue);
    }
    if ((m = is(/^PUT \/pulls\/(\d+)\/merge$/))) {
      const pr = s.prs[m[1]];
      if (body.sha !== pr.head.sha) return json(409, { message: 'Head branch was modified' });
      if (s.onMerge) s.onMerge();
      s.merges.push({ number: Number(m[1]), ...body });
      s.parents[MERGED] = s.mainSha;
      s.mainSha = MERGED;
      const show = () => Object.assign(pr, { state: 'closed', merged: true, merged_at: new Date(s.now).toISOString(), merge_commit_sha: MERGED, merged_by: { login: BOT } });
      if (s.late) s.late = show; else show(); // `late`: the merge is done, and the pull request does not say so yet
      return json(200, { sha: MERGED, merged: true });
    }
    return json(500, { message: `the stand-in has no ${key}` });
  };
  return async (url, init = {}) => {
    const u = new URL(url);
    const method = init.method || 'GET';
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ method, path: u.pathname, body });
    // A fault answers with an error and does nothing, or does the work and loses the answer (a timeout).
    const fault = s.faults.find((f) => f.times > 0 && f.method === method && f.path.test(u.pathname));
    if (!fault) return answer(u, method, body);
    fault.times -= 1;
    if (!fault.lost) return json(fault.status, { message: fault.message || 'Server Error' });
    answer(u, method, body);
    throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
  };
}

/** Runs one command. Time passes only when it sleeps, and s.onSleep(minutes since the start) may change the world then. */
async function run(s, argv, { token = 'token', env = {}, guard = { ok: true, detail: '3 files, 40 changed lines', base: MAIN }, version, undo } = {}) {
  const out = { calls: [], outputs: {}, logs: [], summaries: [], undone: [] };
  const log = (line) => out.logs.push(String(line));
  const sleep = async (ms) => { s.now += ms; if (s.onSleep) s.onSleep((s.now - START) / 60000); };
  const deps = {
    repo: REPO, serverUrl: 'https://github.com', env, log, sleep, runUrl: `https://github.com/${REPO}/actions/runs/1`,
    client: ({ dryRun }) => createClient({ token, fetchImpl: github(s, out.calls), apiUrl: 'https://api.github.test', dryRun, log, sleep }),
    fetchPublic: async () => (version ? version() : new Response(JSON.stringify({ sha: MERGED }))),
    now: () => s.now, runGuard: () => guard,
    undo: async (sha, number) => { out.undone.push([sha, number]); if (undo) return undo(); return { pushed: true, commit: SHA('e'), detail: `done: \`${short(SHA('e'))}\` on main` }; },
    setOutput: (key, value) => { out.outputs[key] = value; },
    summary: (text) => out.summaries.push(text),
  };
  const quiet = console.error;
  console.error = (line) => out.logs.push(String(line));
  try { out.code = await main(argv, deps); } finally { console.error = quiet; }
  out.writes = out.calls.filter((c) => c.method !== 'GET' && c.path !== '/graphql').map((c) => `${c.method} ${c.path.replace(`/repos/${REPO}`, '')}`);
  out.minutes = (s.now - START) / 60000;
  out.log = out.logs.join('\n');
  return out;
}

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', '-c', 'protocol.file.allow=always', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

async function selfTest() {
  const failures = [];
  let checks = 0;
  const ok = (label, condition, detail = '') => { checks += 1; if (!condition) failures.push(`${label}${detail ? `: ${detail}` : ''}`); };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'autopilot-merge-'));
  let folders = 0;
  /** A folder as the page test leaves it: its exit code and its report. */
  const site = (exit, report) => {
    const dir = path.join(tmp, `site-${folders += 1}`);
    fs.mkdirSync(dir);
    if (exit !== undefined) fs.writeFileSync(path.join(dir, 'exit'), `${exit}\n`);
    if (report !== undefined) fs.writeFileSync(path.join(dir, 'site.json'), typeof report === 'string' ? report : JSON.stringify(report));
    return dir;
  };
  const found = (failures_, base = CONFIG.productionUrl, over = {}) => ({ base, mode: 'full', ok: failures_.length === 0, failures: failures_, ...over });
  const bad = (where, message = 'no <h1>', extra = {}) => ({ where, message, ...extra });
  const passed = (base) => site(0, found([], base));

  /** What a dry run of evaluate says about #7: the gates that block, the gates that wait, and whether it would go on. */
  const look = async (edit, options) => {
    const r = await run(world(edit), ['evaluate', '--dry-run', '--pr', '7'], options);
    const gates = r.logs.map((l) => /^ {2}(pass|BLOCKS|waiting) +(\S+) +(.*)$/.exec(l)).filter(Boolean).map(([, state, id, detail]) => ({ state, id, detail }));
    const of = (state) => gates.filter((g) => g.state === state).map((g) => g.id).join(',');
    return { ...r, gates, blocks: gates.filter((g) => g.state === 'BLOCKS' || (g.state === 'waiting' && !PATIENT.includes(g.id))).map((g) => g.id).join(','), waits: of('waiting'), goes: r.log.includes('would go to the browser checks'), detail: (id) => (gates.find((g) => g.id === id) || {}).detail || '' };
  };
  const statusOf = (s, n = 7) => (s.comments[n] || []).filter((c) => c.user.login === BOT && c.body.includes(MARK.status));
  const said = (s, n = 7) => (s.comments[n] || []).filter((c) => c.user.login === BOT && !c.body.includes(MARK.status));

  try {
    // ---------- The gates, one at a time ----------
    const all = await look();
    ok('a good pull request passes every gate', all.gates.length === Object.keys(GATES).length && all.gates.every((g) => g.state === 'pass') && all.goes, all.log);
    ok('a dry run writes nothing and starts nothing', all.writes.length === 0 && all.outputs.ready === 'false', all.writes.join(', '));

    const pr = (edit) => (s) => edit(s.prs[7], s);
    const label = (name) => pr((p) => p.labels.push({ name }));
    const issue = (number, labels, login = 'koolkam00', body = '') => (s) => s.issues.push({ number, state: 'open', user: { login }, body, labels: labels.map((name) => ({ name })) });
    const check = (id, change) => (s) => Object.assign(s.checks.find((c) => c.id === id), change);
    const status = (change) => (s) => Object.assign(s.statuses[HEAD][0], change);
    const preview = (change) => (s) => Object.assign(s.deploymentStatuses[501][0], change);
    const other = (number, change = {}) => (s) => { s.prs[number] = { ...structuredClone(s.prs[7]), number, ...change }; };
    const reviews = (...states) => (s) => { s.reviews[7] = states.map(([login, state, { type = 'User', association = 'COLLABORATOR' } = {}], i) => ({ id: i, user: { login, type }, author_association: association, state, submitted_at: at(-10 + i) })); };
    const newCommit = (w) => { w.prs[7].head.sha = SHA('b'); w.checks.forEach((c) => { c.head_sha = SHA('b'); }); w.statuses[SHA('b')] = w.statuses[HEAD]; w.deployments[0].sha = SHA('b'); };
    const comment = (login, body) => (s) => s.comments[7].push({ id: 50, user: { login }, created_at: at(-1), body });
    const BLOCKS = [
      ['it is closed', 'open,guard', pr((p) => { p.state = 'closed'; })],
      ['it is a draft', 'draft', pr((p) => { p.draft = true; })],
      ['it targets another branch', 'base', pr((p) => { p.base.ref = 'develop'; })],
      ['its branch is in a fork', 'same-repo,guard', pr((p) => { p.head.repo.full_name = 'someone/pace-notes'; })],
      ['its repository is gone', 'same-repo,guard', pr((p) => { p.head.repo = null; })],
      ['its branch has another name', 'branch', pr((p) => { p.head.ref = 'fix/home'; })],
      ['somebody else opened it', 'author', pr((p) => { p.user.login = 'someone'; })],
      ['it is labelled do-not-merge', 'block-labels', label('do-not-merge')],
      ['it is labelled autopilot:needs-owner', 'block-labels', label('autopilot:needs-owner')],
      ['it is labelled autopilot:paused', 'block-labels,pause', label('autopilot:paused')],
      ['an issue pauses the autopilot', 'pause', issue(40, ['autopilot:paused'])],
      ['an incident is open', 'pause', issue(41, ['autopilot:paused', 'autopilot-incident'], BOT)],
      ['another one is open', 'one-open', other(8)],
      ['another one is open, known by its label alone', 'one-open', other(8, { head: { ref: 'fix/x', sha: SHA('b'), repo: { full_name: REPO } } })],
      ['an earlier autopilot merge was never checked live', 'history', other(6, { state: 'closed', merged: true, merged_at: at(-1440), merge_commit_sha: SHA('6') })],
      ['this commit failed before', 'attempt', comment(BOT, `${MARK.blocked(HEAD)}\nfailed`)],
      ['one review thread is open', 'threads', (s) => { s.threads[7] = [thread('a', { isResolved: true }), thread('app/page.tsx')]; }],
      ["the owner's own review comment is open", 'threads', (s) => { s.threads[7] = [thread('app/page.tsx', { by: OWNER })]; }],
      ['there are more threads than one page', 'threads', (s) => { s.threads[7] = [thread('a', { isResolved: true })]; s.threadCount = 101; }],
      ['a reviewer asks for changes', 'reviews', reviews(['someone', 'CHANGES_REQUESTED'])],
      ['a reviewer asks for changes, then only comments', 'reviews', reviews(['someone', 'CHANGES_REQUESTED'], ['someone', 'COMMENTED'])],
      ['one reviewer approves, another asks for changes', 'reviews', reviews(['a', 'APPROVED'], ['b', 'CHANGES_REQUESTED'])],
      ['the automatic review asks for changes', 'reviews', reviews([CONFIG.reviewer, 'CHANGES_REQUESTED', CODEX])],
      ['main has moved on', 'mergeable', (s) => { s.behind[HEAD] = 2; }],
      ['it conflicts with main', 'mergeable', pr((p) => { p.mergeable = false; })],
      ['verify failed', 'checks', check(101, { conclusion: 'failure' })],
      ['verify was skipped', 'checks', check(101, { conclusion: 'skipped' })],
      ['privacy-e2e is neutral', 'checks', check(102, { conclusion: 'neutral' })],
      ['privacy-e2e was cancelled', 'checks', check(102, { conclusion: 'cancelled' })],
      ['another check failed', 'checks', check(105, { conclusion: 'failure' })],
      ['another check timed out', 'checks', check(103, { conclusion: 'timed_out' })],
      ['a newer attempt of verify failed', 'checks', (s) => s.checks.push({ ...s.checks[0], id: 999, conclusion: 'failure', started_at: at(-3) })],
      ['a check failed, and a later one of another workflow has its name', 'checks', (s) => { s.workflows[15] = '.github/workflows/charts.yml'; s.workflows[16] = '.github/workflows/insights.yml'; for (const [suite, conclusion, minute] of [[15, 'failure', -9], [16, 'success', -3]]) s.checks.push({ ...s.checks[0], id: 200 + suite, name: 'build', check_suite: { id: suite }, conclusion, started_at: at(minute) }); }],
      ['Vercel reports a failure', 'statuses', status({ state: 'failure' })],
      ['the preview failed to build', 'preview', preview({ state: 'failure', environment_url: '' })],
      ["the preview's address is not one of ours", 'preview', preview({ environment_url: 'https://htw-live-study-abc.evil.example' })],
      ["the preview's address only starts like one of ours", 'preview', preview({ environment_url: 'https://htw-live-study-abc-koolkam00s-projects.vercel.app.evil.example' })],
      ["the preview's address is not https", 'preview', preview({ environment_url: PREVIEW.replace('https', 'http') })],
    ];
    for (const [name, gates, edit] of BLOCKS) {
      const r = await look(edit);
      ok(`blocks: ${name}`, r.blocks === gates && !r.goes, `${r.blocks || 'nothing'} blocks; ${gates.split(',').map(r.detail).join(' | ')}`);
    }
    for (const value of ['off', 'OFF', 'false', '0', 'paused', 'no', 'on please']) ok(`blocks: AUTOPILOT_MERGE is "${value}"`, (await look(null, { env: { AUTOPILOT_MERGE: value } })).blocks === 'variable');
    for (const value of ['', 'on', ' On ']) ok(`passes: AUTOPILOT_MERGE is "${value}"`, (await look(null, { env: { AUTOPILOT_MERGE: value } })).goes);
    ok('blocks: the guard found something', (await look(null, { guard: { ok: false, detail: '1 violation: scripts/x' } })).blocks === 'guard');
    let r = await look(null, { guard: { ok: null, detail: 'could not fetch' } });
    ok('blocks: the guard could not run', r.blocks === 'guard' && !r.goes, `${r.blocks}, goes ${r.goes}`);

    const PASSES = [
      ['a blocked mark by somebody else', comment('someone', MARK.blocked(HEAD))],
      ['a blocked mark for an earlier commit', comment(BOT, MARK.blocked(SHA('b')))],
      ['a request for changes that was dismissed', reviews(['someone', 'CHANGES_REQUESTED'], ['someone', 'DISMISSED'])],
      ["a stranger's request for changes", reviews(['someone', 'CHANGES_REQUESTED', STRANGER])],
      ["a stranger's review comment, open", (s) => { s.threads[7] = [thread('app/page.tsx', { by: STRANGER })]; }],
      ['the open review comment of an account that is gone', (s) => { s.threads[7] = [thread('app/page.tsx', { by: null })]; }],
      ["a stranger's pull request from a fork that calls its branch autopilot/…", other(8, { labels: [], user: { login: 'someone' }, head: { ref: 'autopilot/x', sha: SHA('b'), repo: { full_name: 'someone/pace-notes' } } })],
      ['one from a fork that somebody merged', other(6, { labels: [], state: 'closed', merged: true, merged_at: at(-1440), merge_commit_sha: SHA('6'), head: { ref: 'autopilot/x', sha: SHA('b'), repo: { full_name: 'someone/pace-notes' } } })],
      ['a request for changes, then an approval', reviews(['someone', 'CHANGES_REQUESTED'], ['someone', 'APPROVED'])],
      ['an older attempt of verify that failed', (s) => s.checks.push({ ...s.checks[0], id: 99, conclusion: 'failure', started_at: at(-40) })],
      ['a failed check on another commit', (s) => s.checks.push({ ...s.checks[0], id: 99, head_sha: SHA('b'), conclusion: 'failure' })],
      ['a failed status by somebody else', (s) => s.statuses[HEAD].unshift({ id: 9, context: 'Vercel', state: 'failure', creator: { login: 'someone' }, updated_at: at(-1) })],
      ['a second preview that is still building', (s) => { s.deployments.push({ id: 502, sha: HEAD, environment: 'Preview', creator: vercel, created_at: at(-1) }); }],
      ['a closed issue that paused it', (s) => s.issues.push({ number: 40, state: 'closed', user: { login: 'koolkam00' }, labels: [{ name: 'autopilot:paused' }] })],
      ['an autopilot merge longer than 14 days ago', other(6, { state: 'closed', merged: true, merged_at: at(-15 * 1440), merge_commit_sha: SHA('6') })],
      ['an earlier merge that was checked live', (s) => { other(6, { state: 'closed', merged: true, merged_at: at(-1440), merge_commit_sha: SHA('6') })(s); s.comments[6] = [{ id: 61, user: { login: BOT }, body: MARK.liveOk(SHA('6')) }]; }],
      ['an earlier merge whose incident is closed', (s) => { other(6, { state: 'closed', merged: true, merged_at: at(-1440), merge_commit_sha: SHA('6') })(s); s.issues.push({ number: 60, state: 'closed', user: { login: BOT }, body: MARK.incident(6), labels: [{ name: 'autopilot-incident' }] }); }],
      ["the owner's own pull requests, open and merged", (s) => { other(8, { labels: [], head: { ref: 'claude/x', sha: SHA('b'), repo: { full_name: REPO } } })(s); other(6, { labels: [], head: { ref: 'claude/y', sha: SHA('c'), repo: { full_name: REPO } }, state: 'closed', merged: true, merged_at: at(-60), merge_commit_sha: SHA('6') })(s); }],
    ];
    for (const [name, edit] of PASSES) { const r = await look(edit); ok(`passes: ${name}`, r.goes && !r.blocks && !r.waits, `${r.blocks} blocks, ${r.waits} waits`); }
    r = await look((s) => { other(6, { state: 'closed', merged: true, merged_at: at(-1440), merge_commit_sha: SHA('6') })(s); s.comments[6] = [{ id: 61, user: { login: 'someone' }, body: `${MARK.liveOk(SHA('6'))}${MARK.incident(6)}` }]; });
    ok('blocks: a record of the live site that somebody else wrote', r.blocks === 'history', r.blocks);

    // What only needs time never blocks, and the browser checks start without it.
    const WAITS = [
      ['verify is running', 'checks', check(101, { status: 'in_progress', conclusion: null })],
      ['verify has not started', 'checks', (s) => { s.checks = s.checks.filter((c) => c.id !== 101); }],
      ['verify came from another app', 'checks', check(101, { app: { slug: 'someone' } })],
      ['verify came from another workflow', 'checks', check(101, { check_suite: { id: 14 } })],
      ['nobody knows which workflow verify came from', 'checks', (s) => { delete s.workflows[11]; }],
      ['another check is queued', 'checks', check(104, { status: 'queued', conclusion: null })],
      ['Vercel has not reported', 'statuses', (s) => { s.statuses = {}; }],
      ['only somebody else reported as Vercel', 'statuses', (s) => { for (const x of s.statuses[HEAD]) x.creator = { login: 'someone' }; }],
    ];
    for (const [name, gate, edit] of WAITS) { const x = await look(edit); ok(`waits, and starts the browser checks: ${name}`, x.waits === gate && !x.blocks && x.goes, `${x.waits} waits, ${x.blocks} blocks`); }
    for (const [name, edit] of [['Vercel has not started it', (s) => { s.deployments = []; }], ['it is building', preview({ state: 'in_progress' })], ['only somebody else made one', (s) => { s.deployments[0].creator = { login: 'someone' }; }], ["only somebody else's status says it is up", (s) => { for (const x of s.deploymentStatuses[501]) x.creator = { login: 'someone' }; }], ['only production has it', (s) => { s.deployments[0].environment = 'Production'; }]]) {
      const x = await look(edit); ok(`waits for the preview: ${name}`, x.waits === 'preview' && !x.blocks && !x.goes, `${x.waits} waits, ${x.blocks} blocks`);
    }
    r = await look(pr((p) => { p.mergeable = null; }));
    ok('waits while GitHub works out whether it merges', r.waits === 'mergeable' && !r.goes, r.waits);
    r = await look(null, { guard: { ok: true, detail: 'fine', base: SHA('2') } });
    ok('waits when main moved between the guard and the comparison', r.waits === 'mergeable' && !r.goes, `${r.waits} ${r.detail('mergeable')}`);

    // The automatic review: finished, running, silent or unreadable; on this commit or an earlier one.
    const reviewed = (minutesAgo, ...bodies) => (s) => { s.timeline[7] = [{ event: 'ready_for_review', created_at: at(-minutesAgo) }]; s.suites[HEAD] = [{ id: 1, created_at: at(-minutesAgo) }]; s.comments[7] = bodies.map((body, i) => ({ id: i + 1, user: { login: CONFIG.reviewer }, created_at: at(-minutesAgo + i), body })); };
    const REVIEW = [
      ['finished a minute after it was marked ready', 'pass', reviewed(1, review(HEAD, 'completed'))],
      ['finished with findings: the threads decide', 'pass', reviewed(1, review(HEAD, 'completed', { has_any_findings: true }))],
      ['running for 19 minutes', 'waiting', reviewed(19, review(HEAD, 'running'))],
      ['running for 21 minutes', 'pass', reviewed(21, review(HEAD, 'running'))],
      ['silent for 4 minutes', 'waiting', reviewed(4)],
      ['silent for 6 minutes', 'pass', reviewed(6)],
      ['finished an earlier commit, 4 minutes after this one', 'waiting', reviewed(4, review(SHA('b'), 'completed'))],
      ['finished an earlier commit, 6 minutes after this one', 'pass', reviewed(6, review(SHA('b'), 'completed'))],
      ['an earlier commit finished, this one running', 'waiting', reviewed(9, review(SHA('b'), 'completed'), review(HEAD, 'running'))],
      ['says something unreadable for 11 minutes', 'waiting', reviewed(11, 'Working on it')],
      ['says something unreadable for 13 minutes', 'pass', reviewed(13, 'Working on it')],
      ['its state is broken JSON for 11 minutes', 'waiting', reviewed(11, '<!-- codex-review-state:v1 {"code_review":{ -->')],
      ['a state it has never had, for 11 minutes', 'waiting', reviewed(11, review(HEAD, 'thinking'))],
      ['somebody else says it finished', 'waiting', (s) => { reviewed(3)(s); comment('someone', review(HEAD, 'completed'))(s); }],
      ['marked ready long ago, but the commit is new', 'waiting', (s) => { reviewed(60)(s); s.suites[HEAD] = [{ id: 2, created_at: at(-1) }, { id: 1, created_at: at(-2) }]; }],
      ['never a draft: counted from when it was opened', 'waiting', (s) => { reviewed(60)(s); s.timeline[7] = []; s.prs[7].created_at = at(-2); s.suites = {}; }],
    ];
    for (const [name, want, edit] of REVIEW) { const x = await look(edit); ok(`the review: ${name}: ${want}`, (x.waits === 'review' ? 'waiting' : x.waits || x.blocks ? 'other' : 'pass') === want && x.goes, `${x.waits} waits, ${x.blocks} blocks: ${x.detail('review')}`); }

    // Reads that fail.
    const fault = (method, path_, times, extra = {}) => (s) => s.faults.push({ method, path: path_, times, status: 502, ...extra });
    r = await look(fault('GET', /check-runs$/, 2));
    ok('two failed reads are tried again', r.goes && !r.waits, `${r.waits} ${r.blocks}`);
    r = await look(fault('POST', /\/graphql$/, 2));
    ok('so is the question for the review threads', r.goes && !r.waits, `${r.waits} ${r.blocks}`);
    r = await look(fault('GET', /check-runs$/, 9));
    ok('checks that cannot be read wait', r.waits === 'checks' && r.detail('checks').includes('could not be read'), r.detail('checks'));
    r = await look(fault('GET', /\/reviews$/, 9));
    ok('reviews that cannot be read block', r.blocks === 'reviews' && !r.goes, `${r.blocks}, goes ${r.goes}`);
    r = await look(fault('GET', /\/comments$/, 1, { status: 429 }));
    ok('a rate limit is waited out', r.goes, r.log.slice(0, 200));
    r = await look((s) => { fault('GET', /\/pulls$/, 9)(s); });
    ok('when the list of merges cannot be read, nothing goes on', r.code === 1 && !r.goes, `exit ${r.code}`);
    r = await look(null, { token: '' });
    ok('without a token it reads, writes nothing, and goes nowhere', r.code === 0 && r.blocks === 'threads' && !r.goes && r.writes.length === 0, `${r.blocks}; ${r.writes}`);

    // ---------- evaluate ----------
    let s = world();
    r = await run(s, ['evaluate']);
    ok('evaluate: hands on the pull request, its commit, main and the preview', r.code === 0 && r.outputs.ready === 'true' && r.outputs.pr === '7' && r.outputs.sha === HEAD && r.outputs.base === MAIN && r.outputs.preview_url === PREVIEW, JSON.stringify(r.outputs));
    ok('evaluate: one status comment, and nothing else is written', r.writes.join() === 'POST /issues/7/comments' && statusOf(s).length === 1 && statusOf(s)[0].body.includes('**Every gate passes.**'), r.writes.join(', '));
    check(101, { status: 'in_progress', conclusion: null })(s);
    r = await run(s, ['evaluate']);
    ok('evaluate: another result edits the same comment', r.writes.length === 1 && r.writes[0].startsWith('PATCH ') && statusOf(s).length === 1 && statusOf(s)[0].body.includes('**On its way.**') && r.outputs.ready === 'true', r.writes.join(', '));
    s = world((w) => { draftWith(w); comment('someone', `${MARK.status}\nEvery gate passes`)(w); });
    function draftWith(w) { w.prs[7].draft = true; }
    r = await run(s, ['evaluate']);
    ok('evaluate: a blocked one goes nowhere, waits for nothing, and says what blocks it', r.outputs.ready === 'false' && r.minutes === 0 && statusOf(s).length === 1 && /one thing blocks it[\s\S]*still a draft/.test(statusOf(s)[0].body), `${r.outputs.ready} ${r.minutes} ${statusOf(s).map((c) => c.body.slice(0, 200))}`);
    r = await run(s, ['evaluate']);
    ok('evaluate: the same result is not written twice', r.writes.length === 0, r.writes.join(', '));
    r = await run(world((w) => { w.prs = {}; }), ['evaluate']);
    ok('evaluate: nothing open: nothing written', r.code === 0 && r.outputs.ready === 'false' && r.writes.length === 0, r.writes.join(', '));

    s = world((w) => { const done = w.deployments; w.deployments = []; w.onSleep = (minutes) => { if (minutes >= 3) w.deployments = done; }; });
    r = await run(s, ['evaluate']);
    ok('evaluate: waits for the preview, then hands it on', r.outputs.ready === 'true' && r.outputs.preview_url === PREVIEW && r.minutes >= 3 && r.minutes < 4, `${r.outputs.ready} after ${r.minutes} min`);
    s = world((w) => { w.deployments = []; });
    r = await run(s, ['evaluate']);
    ok('evaluate: gives up on a preview that never comes', r.outputs.ready === 'false' && r.minutes >= CONFIG.previewWaitMinutes && r.minutes < CONFIG.previewWaitMinutes + 2, `${r.outputs.ready} after ${r.minutes} min`);
    s = world((w) => { preview({ state: 'in_progress' })(w); w.onSleep = (minutes) => { if (minutes >= 1) preview({ state: 'error' })(w); }; });
    r = await run(s, ['evaluate']);
    ok('evaluate: stops when the preview fails to build', r.outputs.ready === 'false' && r.minutes < 2 && statusOf(s)[0].body.includes('Vercel reports error'), `${r.minutes} min`);
    s = world((w) => { w.prs[7].mergeable = null; w.onSleep = () => { w.prs[7].mergeable = true; }; });
    r = await run(s, ['evaluate']);
    ok("evaluate: waits for GitHub's own answer on the merge", r.outputs.ready === 'true' && r.outputs.base === MAIN && r.minutes < 1, `${r.outputs.ready} after ${r.minutes} min`);

    s = world((w) => { w.prs[7].labels = []; });
    r = await run(s, ['evaluate']);
    ok('evaluate: puts the label on one that lacks it, once', r.writes.includes('POST /issues/7/labels') && labelled(s.prs[7], 'autopilot') && !(await run(s, ['evaluate'])).writes.includes('POST /issues/7/labels'), r.writes.join(', '));
    s = world((w) => { w.prs[7].labels = []; w.prs[7].head.repo.full_name = 'someone/pace-notes'; });
    r = await run(s, ['evaluate']);
    ok("evaluate: puts no label on a fork's", !r.writes.includes('POST /issues/7/labels') && r.outputs.ready === 'false', r.writes.join(', '));
    s = world((w) => { w.labels = ['bug']; });
    r = await run(s, ['evaluate']);
    ok('evaluate: creates the labels the repository lacks', Object.keys(LABELS).every((n) => s.labels.includes(n)) && r.outputs.ready === 'true', s.labels.join(', '));
    s = world((w) => { w.labels = []; fault('POST', /\/labels$/, 99, { status: 403 })(w); });
    r = await run(s, ['evaluate']);
    ok('evaluate: goes on when labels cannot be created', r.code === 0 && r.outputs.ready === 'true', r.log.slice(0, 200));
    ok('the labels fit GitHub (100 characters, a six-digit color)', Object.values(LABELS).every((l) => l.description.length <= 100 && /^[0-9a-f]{6}$/.test(l.color)), Object.entries(LABELS).filter(([, l]) => l.description.length > 100).map(([n]) => n).join());

    s = world((w) => { w.behind[HEAD] = 1; });
    r = await run(s, ['evaluate']);
    ok('evaluate: main moved on: says so in a comment of its own', said(s).length === 1 && said(s)[0].body.includes('This branch needs main merged in (1 commit behind)') && r.outputs.ready === 'false', said(s).map((c) => c.body).join());
    await run(s, ['evaluate']);
    ok('evaluate: once for each commit', said(s).length === 1, String(said(s).length));
    s = world((w) => { w.behind[HEAD] = 1; w.prs[7].draft = true; });
    await run(s, ['evaluate']);
    ok('evaluate: not when something else blocks it too', said(s).length === 0, String(said(s).length));
    s = world(pr((p) => { p.mergeable = false; }));
    await run(s, ['evaluate']);
    ok('evaluate: a conflict is said the same way', said(s).length === 1 && said(s)[0].body.includes('This branch conflicts with main.'), said(s).map((c) => c.body).join());

    // A commit's pages are opened three times by themselves, then somebody has to act.
    s = world();
    const opened = [];
    for (let i = 0; i < 5; i += 1) opened.push((await run(s, ['evaluate'])).outputs.ready);
    ok("evaluate: one commit's pages are opened three times, not more", opened.join() === 'true,true,true,false,false' && statusOf(s)[0].body.includes(MARK.tests(HEAD, 3)) && statusOf(s)[0].body.includes('its pages were opened 3 times and it still did not merge'), `${opened}`);
    ok('evaluate: then it says so, once', said(s).length === 1 && said(s)[0].body.includes('were opened 3 times, and it is still not merged.') && said(s)[0].body.includes('start the workflow "Autopilot merge" by hand'), said(s).map((c) => c.body).join());
    ok('evaluate: by hand they are opened again', (await run(s, ['evaluate'], { env: { GITHUB_EVENT_NAME: 'workflow_dispatch' } })).outputs.ready === 'true');
    newCommit(s);
    ok('evaluate: and a new commit starts afresh', (await run(s, ['evaluate'])).outputs.ready === 'true' && statusOf(s)[0].body.includes(MARK.tests(SHA('b'), 1)), statusOf(s)[0].body.slice(0, 200));
    s = world();
    await run(s, ['evaluate', '--dry-run']);
    await run(s, ['evaluate']);
    ok('evaluate: a dry run opens nothing, so it does not count', statusOf(s)[0].body.includes(MARK.tests(HEAD, 1)), statusOf(s)[0].body.slice(0, 200));

    // What holds it back and starts no event is said in a comment of its own, once for each commit and reason.
    const QUIET = [
      ['a label', label('do-not-merge'), 'it is labelled do-not-merge.'],
      ['a pause', issue(40, ['autopilot:paused']), '#40 is labelled autopilot:paused.'],
      ['a second one', other(8), '#8 is open too'],
      ['a preview that failed to build', preview({ state: 'failure', environment_url: '' }), 'its preview did not come up (Vercel reports failure).'],
      ["Vercel's failure", status({ state: 'failure' }), 'Vercel: failure.'],
      ['two things at once', (w) => { label('do-not-merge')(w); issue(40, ['autopilot:paused'])(w); }, 'it is labelled do-not-merge; #40 is labelled autopilot:paused.'],
      ['a branch with another name', pr((p) => { p.head.ref = 'fix/home'; }), 'its branch is called fix/home, not autopilot/…'],
    ];
    for (const [name, edit, words] of QUIET) {
      s = world(edit);
      await run(s, ['evaluate']); await run(s, ['evaluate']);
      ok(`evaluate: says once that ${name} holds it back`, said(s).length === 1 && said(s)[0].body.includes('This does not merge for now:') && said(s)[0].body.includes(words), said(s).map((c) => c.body).join(' | '));
    }
    s = world((w) => { w.behind[HEAD] = 3; label('do-not-merge')(w); });
    await run(s, ['evaluate']);
    ok('evaluate: behind main and held back: only the hold is said, for merging main in would not get it merged', said(s).length === 1 && said(s)[0].body.includes('it is labelled do-not-merge.') && !said(s)[0].body.includes('it then merges by itself'), said(s).map((c) => c.body).join(' | '));
    s = world();
    await run(s, ['evaluate'], { env: { AUTOPILOT_MERGE: 'off' } });
    ok('evaluate: so does the variable', said(s).length === 1 && said(s)[0].body.includes('AUTOPILOT_MERGE stops every merge (it is "off")'), said(s).map((c) => c.body).join());
    s = world();
    await run(s, ['evaluate'], { guard: { ok: false, detail: '1 violation: scripts/x' } });
    ok("evaluate: and main's guard, when the pull request's own passed", said(s).length === 1 && said(s)[0].body.includes("main's guard finds 1 violation: scripts/x"), said(s).map((c) => c.body).join());
    for (const [name, edit, options] of [['a failed check', check(101, { conclusion: 'failure' })], ['an open review comment', (w) => { w.threads[7] = [thread('app/page.tsx')]; }], ['a hold on a draft', (w) => { w.prs[7].draft = true; label('do-not-merge')(w); }], ["the guard, when the pull request's own failed too", check(104, { conclusion: 'failure' }), { guard: { ok: false, detail: 'x' } }], ['a check that still runs', check(101, { status: 'in_progress', conclusion: null })]]) {
      s = world(edit);
      await run(s, ['evaluate'], options);
      ok(`evaluate: no comment for ${name}: the status comment is enough`, said(s).length === 0 && statusOf(s).length === 1, said(s).map((c) => c.body).join());
    }

    s = world((w) => { other(8)(w); w.pullsPerPage = 1; });
    r = await run(s, ['evaluate']);
    ok('evaluate: two open ones block each other, on every page of the list', r.outputs.ready === 'false' && statusOf(s, 7).length === 1 && statusOf(s, 8).length === 1 && statusOf(s, 7)[0].body.includes('#8 is open too'), r.log.slice(0, 300));
    s = world((w) => { for (let n = 100; n < 131; n += 1) other(n, { labels: [], head: { ref: `x/${n}`, sha: SHA('b'), repo: { full_name: REPO } } })(w); w.pullsPerPage = 1; });
    r = await run(s, ['evaluate']);
    ok('evaluate: a list too long to read whole fails rather than miss one', r.code === 1 && r.outputs.ready === undefined, `exit ${r.code}`);
    const plainOne = { labels: [], head: { ref: 'x', sha: SHA('b'), repo: { full_name: REPO } } };
    s = world((w) => { other(9, plainOne)(w); w.pullsPerPage = 1; w.onPulls = (page) => { if (page === 2) other(3, plainOne)(w); }; });
    r = await run(s, ['evaluate']);
    ok('evaluate: one that shows on two pages counts once', r.outputs.ready === 'true' && statusOf(s).length === 1, `${statusOf(s).length} comments; ${r.log.slice(0, 300)}`);

    // ---------- A merge nobody accounted for ----------
    const byHand = other(6, { state: 'closed', merged: true, merged_at: at(-1440), merge_commit_sha: SHA('6'), merged_by: { login: 'koolkam00' }, title: 'Merged by hand' });
    s = world(byHand);
    r = await run(s, ['reconcile']);
    ok('reconcile: a merge by hand gets an incident that pauses', r.code === 0 && s.created.length === 1 && labelled(s.created[0], 'autopilot:paused') && labelled(s.created[0], 'autopilot-incident') && /merged by koolkam00[\s\S]*not by the Autopilot merge workflow/.test(s.created[0].body), JSON.stringify(s.created));
    r = await run(s, ['reconcile']);
    ok('reconcile: once', s.created.length === 1 && r.writes.length === 0, r.writes.join());
    r = await run(s, ['evaluate']);
    ok('reconcile: until it is closed, nothing else merges', r.outputs.ready === 'false' && statusOf(s)[0].body.includes('labelled autopilot:paused'), r.outputs.ready);
    s = world((w) => { byHand(w); w.prs[6].merged_by = { login: BOT }; });
    r = await run(s, ['evaluate']);
    ok("evaluate: finds a run's merge that has no record, opens the incident and stops", s.created.length === 1 && s.created[0].body.includes('no record that the live site was checked') && r.outputs.ready === 'false', JSON.stringify(s.created));
    s = world((w) => { byHand(w); fault('POST', /\/issues$/, 9)(w); });
    r = await run(s, ['reconcile']);
    ok('reconcile: fails when the incident cannot be opened', r.code === 1 && s.created.length === 0, `exit ${r.code}`);
    r = await run(world(byHand), ['reconcile', '--dry-run']);
    ok('reconcile: a dry run only says so', r.code === 0 && r.writes.length === 0 && r.log.includes('#6 not accounted for'), r.log);

    // ---------- merge ----------
    const args = (preview_, production, base = MAIN) => ['merge', '--pr', '7', '--sha', HEAD, '--base', base, '--preview', preview_, '--production', production];
    const good = () => args(passed(PREVIEW), passed());
    s = world();
    r = await run(s, good());
    ok('merge: squashes the checked commit, once', r.code === 0 && s.merges.length === 1 && s.merges[0].sha === HEAD && s.merges[0].merge_method === 'squash', JSON.stringify(s.merges));
    ok('merge: the title names the pull request, the message is its first paragraph', s.merges[0].commit_title === 'Clearer home page (#7)' && s.merges[0].commit_message === 'Lead with the question runners ask.\n\nMerged by the Autopilot merge workflow after every gate passed.', JSON.stringify(s.merges[0]));
    ok('merge: hands on the merge commit, that main was the one checked, and that it repairs nothing', r.outputs.merge_sha === MERGED && r.outputs.on_checked_base === 'true' && r.outputs.repairs === '' && s.created.length === 0, JSON.stringify(r.outputs));
    ok('merge: its status comment says so', statusOf(s).length === 1 && statusOf(s)[0].body.includes(`**Merged** as \`${short(MERGED)}\``), statusOf(s).map((c) => c.body.slice(0, 200)).join());

    s = world();
    const failing = args(site(1, found([bad('/tools [mobile]')], PREVIEW)), passed());
    r = await run(s, failing);
    ok('merge: not when the preview fails', r.code === 0 && !s.merges.length && said(s).length === 1 && said(s)[0].body.includes(MARK.blocked(HEAD)) && said(s)[0].body.includes('/tools [mobile]: no &lt;h1>'), said(s).map((c) => c.body).join());
    await run(s, failing);
    ok('merge: says that once for each commit', said(s).length === 1, String(said(s).length));
    r = await run(s, ['evaluate']);
    ok('merge: that commit is not tried again', r.outputs.ready === 'false' && statusOf(s)[0].body.includes('| This commit was not tried in vain before | **blocks** | it failed before'), r.outputs.ready);
    newCommit(s);
    r = await run(s, ['evaluate']);
    ok('merge: a new commit is', r.outputs.ready === 'true' && r.outputs.sha === SHA('b'), r.log.slice(-300));

    s = world();
    await run(s, args(site(1, found([bad('/a [mobile]', `navigation failed: page.goto: net::ERR_FAILED at ${PREVIEW}/a`)], PREVIEW)), site(1, found([bad('/a [mobile]', `navigation failed: page.goto: net::ERR_FAILED at ${CONFIG.productionUrl}/a`)]))));
    ok('merge: goes ahead when the preview has only the problems of the live site', s.merges.length === 1, JSON.stringify(said(s)));
    s = world();
    await run(s, args(site(1, found([bad('/a [mobile]'), bad('/b [mobile]')], PREVIEW)), site(1, found([bad('/a [mobile]')]))));
    ok('merge: not when it has one more, and names that one', !s.merges.length && said(s)[0].body.includes('/b [mobile]') && !said(s)[0].body.includes('/a [mobile]'), said(s).map((c) => c.body).join());
    s = world();
    await run(s, args(site(1, found([bad('/a [mobile]', 'the <h1> is not visible')], PREVIEW)), site(1, found([bad('/a [mobile]', 'no <h1>')]))));
    ok('merge: another problem on a page that was broken already is a new one', !s.merges.length && said(s).length === 1, String(s.merges.length));
    s = world();
    await run(s, args(site(1, '{"base":'), passed()));
    ok('merge: not when the preview failed and its report cannot be read', !s.merges.length && said(s)[0].body.includes('the report cannot be read'), said(s).map((c) => c.body).join());
    s = world();
    await run(s, args(site(1, found([bad('/a [mobile]')], 'https://elsewhere.example')), site(1, found([bad('/a [mobile]')]))));
    ok("merge: not on another site's report", !s.merges.length, String(s.merges.length));
    for (const [name, dir] of [['did not finish', () => site(3, found([bad('browser', 'did not start', { infrastructure: true })], PREVIEW))], ['left nothing', () => site()], ['has no folder', () => path.join(tmp, 'none')]]) {
      s = world();
      r = await run(s, args(dir(), passed()));
      ok(`merge: the preview's checks ${name}: not merged, and not blocked either`, r.code === 0 && !s.merges.length && !said(s).length && statusOf(s)[0].body.includes('did not finish') && (await run(s, ['evaluate'])).outputs.ready === 'true', statusOf(s).map((c) => c.body.slice(0, 200)).join());
    }
    for (const [name, dir, merges] of [['did not finish', () => site(3, found([], undefined, { ok: false })), 0], ['left nothing', () => site(), 0], ['failed with no readable report', () => site(1, 'x'), 0], ['found problems', () => site(1, found([bad('/a [mobile]')])), 1], ['found problems and did not get to everything', () => site(1, found([bad('/a [mobile]'), bad('sitemap.xml', 'could not be read', { infrastructure: true })])), 0]]) {
      s = world();
      await run(s, args(passed(PREVIEW), dir()));
      ok(`merge: the live site's checks ${name}: ${merges ? 'merged' : 'not merged'}`, s.merges.length === merges && !said(s).length, `${s.merges.length} merges`);
    }

    s = world();
    await run(s, args(site(1, found([bad('/a [mobile]'), bad('/b [mobile]', 'HTTP 429', { infrastructure: true })], PREVIEW)), site(1, found([bad('/a [mobile]')]))));
    ok("merge: the preview has only the live site's problems, but one page was refused: not merged, and not blocked either", !s.merges.length && !said(s).length && statusOf(s)[0].body.includes('/b [mobile]: HTTP 429'), statusOf(s).map((c) => c.body.slice(0, 400)).join());
    s = world((w) => { comment(BOT, `${MARK.status}\n${MARK.tests(HEAD, 2)}`)(w); });
    const cutShort = () => args(site(3, found([bad('browser', 'did not start', { infrastructure: true })], PREVIEW)), passed());
    await run(s, cutShort());
    ok('merge: after two tries nothing is said yet', !said(s).length && statusOf(s)[0].body.includes(MARK.tests(HEAD, 2)), said(s).map((c) => c.body).join());
    s = world((w) => { comment(BOT, `${MARK.status}\n${MARK.tests(HEAD, 3)}`)(w); });
    await run(s, cutShort()); await run(s, cutShort());
    ok('merge: after the third it says why it is still not merged, once', said(s).length === 1 && /opened 3 times, and it is still not merged:\*\* The preview works: did not finish: browser: did not start\./.test(said(s)[0].body), said(s).map((c) => c.body).join());

    s = world(issue(55, ['autopilot-incident', 'autopilot:paused'], BOT));
    await run(s, args(site(1, found([bad('/a [mobile]')], PREVIEW)), site(1, found([bad('/a [mobile]')]))));
    ok('merge: one that does not mend the open incident is held back by it, not called a failed repair', !s.merges.length && said(s).length === 1 && said(s)[0].body.includes('#55 is labelled autopilot:paused') && !said(s)[0].body.includes('to repair'), said(s).map((c) => c.body).join());

    const running = check(101, { status: 'in_progress', conclusion: null });
    s = world((w) => { running(w); w.onSleep = (minutes) => { if (minutes >= 4) check(101, { status: 'completed', conclusion: 'success' })(w); }; });
    r = await run(s, good());
    ok('merge: waits for the checks that still run, then merges', s.merges.length === 1 && r.minutes >= 4 && r.minutes < 5, `${s.merges.length} merges after ${r.minutes} min`);
    s = world((w) => { running(w); w.onSleep = (minutes) => { if (minutes >= 2) check(101, { status: 'completed', conclusion: 'failure' })(w); }; });
    r = await run(s, good());
    ok('merge: stops as soon as one fails', !s.merges.length && r.minutes < 3 && statusOf(s)[0].body.includes('verify: failure'), `${r.minutes} min`);
    s = world((w) => { running(w); reviewed(0, review(HEAD, 'running'))(w); w.onSleep = (minutes) => { if (minutes >= 2) check(101, { status: 'completed', conclusion: 'failure' })(w); }; });
    r = await run(s, good());
    ok('merge: even while something else still runs', !s.merges.length && r.minutes < 3, `${r.minutes} min`);
    s = world(running);
    r = await run(s, good());
    ok('merge: gives up after a while', !s.merges.length && r.minutes >= CONFIG.checksWaitMinutes && r.minutes < CONFIG.checksWaitMinutes + 2 && !said(s).length, `${r.minutes} min`);
    s = world((w) => { running(w); reviewed(0, review(HEAD, 'running'))(w); w.statuses = {}; });
    r = await run(s, good());
    ok("merge: the longest wait stays far inside a token's hourly limit", r.calls.length < 600, `${r.calls.length} requests in ${r.minutes} min`);
    s = world((w) => { reviewed(1, review(HEAD, 'running'))(w); w.onSleep = (minutes) => { if (minutes >= 6) w.comments[7][0].body = review(HEAD, 'completed'); }; });
    r = await run(s, good());
    ok('merge: waits for the review, then merges', s.merges.length === 1 && r.minutes >= 6 && r.minutes < 7, `${s.merges.length} after ${r.minutes} min`);
    s = world((w) => { reviewed(1, review(HEAD, 'running'))(w); w.onSleep = (minutes) => { if (minutes >= 6) { w.comments[7][0].body = review(HEAD, 'completed', { has_any_findings: true }); w.threads[7] = [thread('app/page.tsx')]; } }; });
    r = await run(s, good());
    ok('merge: not when the review found something', !s.merges.length && statusOf(s)[0].body.includes('1 open: app/page.tsx'), String(s.merges.length));
    for (const [name, change, why] of [['a new commit is pushed', newCommit, 'moved on from aaaaaaa to bbbbbbb'], ['it is closed', (w) => { w.prs[7].state = 'closed'; }, 'open: closed'], ['it becomes a draft', (w) => { w.prs[7].draft = true; }, 'draft: still a draft']]) {
      s = world((w) => { running(w); w.onSleep = (minutes) => { if (minutes >= 1) change(w); }; });
      r = await run(s, good());
      ok(`merge: stops waiting when ${name}`, !s.merges.length && r.minutes < 2 && r.code === 0 && r.log.includes(why), `${s.merges.length} merges after ${r.minutes} min: ${r.log.slice(-200)}`);
    }
    s = world((w) => { w.prs[7].head.sha = SHA('b'); });
    r = await run(s, good());
    ok('merge: not another commit than the one checked', !s.merges.length && r.log.includes('moved on from aaaaaaa to bbbbbbb'), r.log.slice(-200));
    for (const [name, edit, options] of [['it is paused meanwhile', issue(40, ['autopilot:paused'])], ['a second one was opened', other(8)], ['a thread was opened', (w) => { w.threads[7] = [thread('app/page.tsx')]; }], ['it was labelled do-not-merge', label('do-not-merge')], ['the variable was switched off', null, { env: { AUTOPILOT_MERGE: 'off' } }], ['the guard now finds something', null, { guard: { ok: false, detail: 'x' } }]]) {
      s = world(edit);
      await run(s, good(), options);
      ok(`merge: not when ${name}`, !s.merges.length, String(s.merges.length));
    }
    s = world(label('do-not-merge'));
    await run(s, good());
    ok('merge: and what holds it back is said in a comment of its own', said(s).length === 1 && said(s)[0].body.includes('it is labelled do-not-merge.'), said(s).map((c) => c.body).join());

    // main moves.
    s = world((w) => { w.behind[HEAD] = 1; w.mainSha = SHA('2'); });
    r = await run(s, good());
    ok('merge: main moved on: not merged, and says what to do', !s.merges.length && said(s).length === 1 && said(s)[0].body.includes('needs main merged in'), String(s.merges.length));
    s = world((w) => { w.comparedMain = MAIN; w.mainSha = SHA('2'); });
    r = await run(s, good());
    ok('merge: main moved right after the last look: not merged', !s.merges.length && statusOf(s)[0].body.includes('`main` moved while it was being checked'), statusOf(s).map((c) => c.body.slice(0, 200)).join());
    s = world();
    r = await run(s, args(passed(PREVIEW), passed(), SHA('3')));
    ok('merge: not against another main than the one checked first', !s.merges.length, String(s.merges.length));
    s = world((w) => { w.onMerge = () => { w.mainSha = SHA('2'); }; });
    r = await run(s, good());
    ok('merge: main moved in the last second: merged, said so, and paused', r.outputs.merge_sha === MERGED && r.outputs.on_checked_base === 'false' && s.created.length === 1 && s.created[0].body.includes('main moved in the seconds between') && r.undone.length === 0, JSON.stringify([r.outputs, s.created]));
    s = world(fault('GET', /\/git\/commits\//, 9));
    r = await run(s, good());
    ok('merge: when the merge commit cannot be read, the same', r.outputs.merge_sha === MERGED && r.outputs.on_checked_base === 'false' && s.created.length === 1, JSON.stringify(r.outputs));

    // The merge request itself fails.
    s = world(fault('PUT', /\/merge$/, 1, { status: 405, message: 'Repository rule violations found' }));
    r = await run(s, good());
    ok('merge: GitHub refuses: said once, and the commit is not tried again', r.code === 1 && !s.merges.length && said(s)[0].body.includes('405 Repository rule violations found') && (await run(s, ['evaluate'])).outputs.ready === 'false', said(s).map((c) => c.body).join());
    s = world(fault('PUT', /\/merge$/, 1));
    r = await run(s, good());
    ok('merge: a passing error leaves it for the next run', r.code === 1 && !s.merges.length && !said(s).length && r.outputs.merge_sha === undefined, `exit ${r.code}`);
    for (const [status_, message] of [[405, 'Base branch was modified. Review and try the merge again.'], [409, 'Head branch was modified. Review and try the merge again.'], [429, 'Too many requests'], [403, 'You have exceeded a secondary rate limit']]) {
      s = world(fault('PUT', /\/merge$/, 1, { status: status_, message }));
      r = await run(s, good());
      ok(`merge: so does a no that is over by itself (${status_})`, r.code === 1 && !s.merges.length && !said(s).length && (await run(s, ['evaluate'])).outputs.ready === 'true', said(s).map((c) => c.body).join());
    }
    s = world((w) => { fault('PUT', /\/merge$/, 1, { lost: true })(w); w.late = true; w.onSleep = (minutes) => { if (minutes >= 0.6 && typeof w.late === 'function') { w.late(); w.late = null; } }; });
    r = await run(s, good());
    ok('merge: also when the pull request still reads open for half a minute', r.code === 0 && r.outputs.merge_sha === MERGED && r.minutes > 0.5 && r.minutes < 2, `${JSON.stringify(r.outputs)} after ${r.minutes} min`);
    s = world(fault('PUT', /\/merge$/, 1, { lost: true }));
    r = await run(s, good());
    ok('merge: a lost answer is found out by reading the pull request', r.code === 0 && s.merges.length === 1 && r.outputs.merge_sha === MERGED && r.outputs.on_checked_base === 'true', JSON.stringify(r.outputs));

    // An incident stops everything but its own fix; a pause by the owner stops that too.
    const incident = issue(55, ['autopilot:paused', 'autopilot-incident'], BOT, MARK.incident(6));
    const mends = (n) => (w) => { w.prs[7].body = `Repairs the menu.\n\nFixes #${n}.`; };
    s = world((w) => { incident(w); mends(55)(w); });
    r = await run(s, good());
    ok('merge: the fix of an incident goes in while it is open, and it is handed on', s.merges.length === 1 && r.outputs.repairs === '55', r.log.slice(-300));
    s = world((w) => { incident(w); mends(55)(w); });
    const stillThere = () => args(site(1, found([bad('/a [mobile]')], PREVIEW)), site(1, found([bad('/a [mobile]')])));
    await run(s, stillThere());
    ok('merge: but not when its preview still has a problem, known or not', !s.merges.length && said(s).length === 1 && said(s)[0].body.includes('it is to repair #55, and this is still wrong: /a [mobile]: no &lt;h1>'), said(s).map((c) => c.body).join());
    s = world((w) => { incident(w); mends(56)(w); });
    ok('merge: another change does not', (await run(s, good())).code === 0 && !s.merges.length);
    s = world((w) => { incident(w); issue(40, ['autopilot:paused'])(w); mends(55)(w); w.prs[7].body += ' Fixes #40.'; });
    ok("merge: nothing goes past the owner's own pause", (await run(s, good())).code === 0 && !s.merges.length);
    s = world((w) => { issue(55, ['autopilot:paused', 'autopilot-incident'], 'koolkam00')(w); mends(55)(w); });
    ok('merge: an incident somebody else wrote is a pause like any other', (await run(s, good())).code === 0 && !s.merges.length);
    ok('the issues a description says it fixes', fixes('Fixes #1, closes #22 and resolved #3; see #4, prefix #5').join() === '1,22,3', fixes('Fixes #1, closes #22 and resolved #3; see #4, prefix #5').join());
    ok('the summary of a description', summaryOf(null) === '' && summaryOf('# Title\n\ntext') === '' && summaryOf('One.\r\n\r\nTwo.\n\n---\nrest') === 'One.\n\nTwo.' && summaryOf('One.\n\n🤖 Generated') === 'One.' && summaryOf('x'.repeat(2000)).length === 1501);

    // ---------- wait-deploy ----------
    const deploy = (state, extra = {}) => (w) => { w.deployments.push({ id: 700, sha: MERGED, environment: 'Production', creator: vercel, created_at: at(0), ...extra }); w.deploymentStatuses[700] = state ? [{ id: 1, state, creator: vercel, created_at: at(0) }] : []; };
    const wait = ['wait-deploy', '--sha', MERGED];
    const settled = (w) => { for (const x of w.deploymentStatuses[700]) x.created_at = at(-3); };
    r = await run(world((w) => { deploy('success')(w); settled(w); }), wait);
    ok('wait-deploy: deployed and served: done at once', r.code === 0 && r.minutes === 0 && !r.writes.length, `exit ${r.code} after ${r.minutes} min`);
    r = await run(world(deploy('success')), wait);
    ok('wait-deploy: deployed this second: a minute later, when every edge has it', r.code === 0 && r.minutes === 1, `exit ${r.code} after ${r.minutes} min`);
    let served = [SHA('9'), SHA('9'), MERGED];
    s = world((w) => { w.onSleep = (minutes) => { if (minutes >= 2 && w.deployments.length === 1) deploy('in_progress')(w); if (minutes >= 3) w.deploymentStatuses[700][0].state = 'success'; }; });
    r = await run(s, wait, { version: () => new Response(JSON.stringify({ sha: served.length > 1 ? served.shift() : served[0] })) });
    ok('wait-deploy: waits for the deployment, then for the site to serve it', r.code === 0 && r.minutes >= 3 && r.minutes < 4, `exit ${r.code} after ${r.minutes} min`);
    r = await run(world(deploy('failure')), wait);
    ok('wait-deploy: a failed deployment', r.code === 1 && r.outputs.reason.includes('reported failure') && r.minutes === 0, JSON.stringify(r.outputs));
    s = world((w) => { deploy('failure')(w); w.deployments.push({ id: 701, sha: MERGED, environment: 'Production', creator: vercel, created_at: at(1) }); w.deploymentStatuses[701] = [{ id: 1, state: 'success', creator: vercel, created_at: at(1) }]; });
    ok('wait-deploy: a second one that succeeded', (await run(s, wait)).code === 0);
    s = world((w) => { deploy('success')(w); w.deployments.push({ id: 701, sha: MERGED, environment: 'Production', creator: vercel, created_at: at(1) }); w.deploymentStatuses[701] = [{ id: 1, state: 'in_progress', creator: vercel, created_at: at(1) }]; });
    r = await run(s, wait);
    ok('wait-deploy: one that succeeded, while it is deployed once more', r.code === 0 && r.minutes <= 1, `exit ${r.code} after ${r.minutes} min`);
    for (const [name, edit] of [['there is none', null], ['only a preview has it', deploy('success', { environment: 'Preview' })], ['somebody else says so', deploy('success', { creator: { login: 'someone' } })]]) {
      r = await run(world(edit), wait);
      ok(`wait-deploy: gives up after half an hour when ${name}`, r.code === 1 && r.minutes >= 30 && r.minutes < 32 && r.outputs.reason.includes('not started'), `exit ${r.code} after ${r.minutes} min: ${r.outputs.reason}`);
    }
    r = await run(world(deploy('success')), wait, { version: () => new Response(JSON.stringify({ sha: SHA('9') })) });
    ok('wait-deploy: the site never serves it', r.code === 1 && r.outputs.reason.includes(`still named ${SHA('9')}`) && r.minutes < 7, `${r.outputs.reason} after ${r.minutes} min`);
    r = await run(world((w) => { deploy('success')(w); fault('GET', /\/deployments$/, 3)(w); }), wait);
    ok('wait-deploy: reads that fail for a while are waited out', r.code === 0, `exit ${r.code}`);

    // ---------- report: what the live checks mean ----------
    const live = (l, p, base = 'true', extra = []) => ['report', '--pr', '7', '--sha', MERGED, '--deploy', 'success', '--live', l, '--production', p, '--on-checked-base', base, ...extra];
    const merged = (edit) => world((w) => { Object.assign(w.prs[7], { state: 'closed', merged: true, merged_at: at(0), merge_commit_sha: MERGED, merged_by: { login: BOT } }); if (edit) edit(w); });
    const A = bad('/a [mobile]'); const B = bad('/b [mobile]'); const moved = bad('version.json (after the pages)', 'serves commit 999', { infrastructure: true, otherCommit: true });
    const slow = bad('sitemap.xml', 'could not be read', { infrastructure: true });
    const REPORT = [
      ['everything passes', () => passed(), () => passed(), 'true', 'pass'],
      ['everything passes, the live site was broken before', () => passed(), () => site(1, found([A])), 'true', 'pass'],
      ['only what was broken before is broken', () => site(1, found([A])), () => site(1, found([A, B])), 'true', 'pass'],
      ['only what was broken before is broken, but not everything was looked at', () => site(1, found([A, slow])), () => site(1, found([A, B])), 'true', 'incident'],
      ['a page broke, and not everything was looked at', () => site(1, found([A, slow])), () => passed(), 'true', 'revert'],
      ['a page broke', () => site(1, found([A])), () => passed(), 'true', 'revert'],
      ['another page broke', () => site(1, found([A, B])), () => site(1, found([A])), 'true', 'revert'],
      ['the same page broke in another way', () => site(1, found([bad('/a [mobile]', 'HTTP 404')])), () => site(1, found([A])), 'true', 'revert'],
      ['a search check broke', () => site(1, found([bad('search: /robots.txt: 200', 'answered 404')])), () => passed(), 'true', 'revert'],
      ['a page broke, the live site was never read', () => site(1, found([A])), () => site(), 'true', 'revert'],
      ['a page broke, the reading before did not finish', () => site(1, found([A])), () => site(3, found([A, slow])), 'true', 'revert'],
      ['a page broke, the reading before cannot be read', () => site(1, found([A])), () => site(1, '[]'), 'true', 'revert'],
      ['a page broke, the reading before was of a preview', () => site(1, found([A])), () => site(1, found([A], PREVIEW)), 'true', 'revert'],
      ['a page broke, the reading before was a quick one', () => site(1, found([A])), () => site(1, found([A], undefined, { mode: 'quick' })), 'true', 'revert'],
      ['a page broke, the reading before is malformed', () => site(1, found([A])), () => site(1, found([A, { where: 3 }])), 'true', 'revert'],
      ['it failed with no readable report', () => site(1, 'x'), () => passed(), 'true', 'revert'],
      ['a page broke on a main nobody checked', () => site(1, found([A])), () => passed(), 'false', 'incident'],
      ['a page broke and nobody knows on which main', () => site(1, found([A])), () => passed(), '', 'incident'],
      ['production served another commit', () => site(3, found([A, moved])), () => passed(), 'true', 'incident'],
      ['the checks did not finish', () => site(3, found([slow])), () => passed(), 'true', 'incident'],
      ['the checks never ran', () => site(), () => passed(), 'true', 'incident'],
      ['the checks crashed', () => site(137), () => passed(), 'true', 'incident'],
    ];
    for (const [name, l, p, base, want] of REPORT) {
      s = merged();
      r = await run(s, live(l(), p(), base));
      const recorded = said(s).some((c) => c.body.includes(MARK.liveOk(MERGED)));
      const paused = s.created.length === 1 && labelled(s.created[0], 'autopilot:paused') && labelled(s.created[0], 'autopilot-incident') && s.created[0].body.includes(MARK.incident(7));
      ok(`report: ${name}: ${want}`, r.outputs.action === want && r.code === (want === 'pass' ? 0 : 1) && recorded === (want === 'pass') && (want === 'pass' ? !s.created.length : paused) && r.undone.length === (want === 'revert' ? 1 : 0), `${r.outputs.action}, exit ${r.code}, ${r.undone.length} undone, ${s.created.length} incidents, recorded ${recorded}`);
    }
    s = merged();
    r = await run(s, live(site(1, found([A, B])), site(1, found([A]))));
    ok('report: names what is new, not what was there', s.created[0].body.includes('1 problem on the live site that was not there before: /b [mobile]') && !s.created[0].body.includes('/a [mobile]'), s.created[0].body);
    ok('report: undoes that merge and says so', r.undone[0][0] === MERGED && r.undone[0][1] === 7 && s.created[0].body.includes('**Undo:** done:') && r.outputs.undo_sha === SHA('e'), JSON.stringify(r.outputs));
    const onIncident = (w) => (w.comments[w.created[0].number] || []).map((c) => c.body).join('\n');
    ok('report: an undo that Vercel never deploys is said on the incident', onIncident(s).includes('**The undo is not live:**') && onIncident(s).includes('redeploy `main` in Vercel') && s.created[0].body.includes('The change is taken back.'), onIncident(s));
    s = merged((w) => { w.deployments.push({ id: 702, sha: SHA('e'), environment: 'Production', creator: vercel, created_at: at(1) }); w.deploymentStatuses[702] = [{ id: 1, state: 'success', creator: vercel, created_at: at(1) }]; });
    r = await run(s, live(site(1, found([A])), passed()), { version: () => new Response(JSON.stringify({ sha: SHA('e') })) });
    ok('report: one that went live too', r.code === 1 && r.minutes < 5 && onIncident(s) === `**The undo is live:** ${CONFIG.productionUrl} serves \`${short(SHA('e'))}\`.`, onIncident(s));
    const doneBefore = () => ({ pushed: true, before: true, commit: SHA('e'), detail: `done: \`${short(SHA('e'))}\` on main` });
    s = merged((w) => { w.issues.push({ number: 60, state: 'closed', user: { login: BOT }, body: MARK.incident(7), labels: [{ name: 'autopilot-incident' }] }); });
    r = await run(s, live(site(1, found([A])), passed()), { undo: doneBefore });
    ok('report: run once more after its incident was closed, it opens no second one', !s.created.length && !r.writes.length && r.log.includes('undone before'), r.writes.join());
    s = merged();
    r = await run(s, live(site(1, found([A])), passed()), { undo: doneBefore });
    ok('report: run once more before any incident was opened, it opens one', s.created.length === 1 && r.outputs.undo_sha === SHA('e'), JSON.stringify(r.outputs));
    s = merged();
    r = await run(s, live(site(1, found([A])), site(1, found([A, B])), 'true', ['--repairs', '55']));
    ok('report: a repair that left something wrong is an incident, not a pass', r.code === 1 && r.outputs.action === 'incident' && !r.undone.length && s.created[0].body.includes('it was to repair #55, and this is still wrong on the live site: /a [mobile]'), JSON.stringify(s.created));
    s = merged();
    r = await run(s, live(passed(), passed(), 'true', ['--repairs', '55']));
    ok('report: a repair after which all is well passes', r.code === 0 && r.outputs.action === 'pass', JSON.stringify(r.outputs));
    s = merged();
    await run(s, live(site(1, found([A])), site(1, found([A, B]))));
    ok('report: a pass still names what was broken before', said(s)[0].body.includes('1 problem it had before is still there: /a [mobile]: no &lt;h1>.'), said(s).map((c) => c.body).join());
    s = merged();
    r = await run(s, live(site(1, found([A])), passed()), { undo: () => ({ pushed: false, detail: 'not done: it conflicts with later commits on main (app/page.tsx)' }) });
    ok('report: an undo that could not be done is said', r.code === 1 && s.created[0].body.includes('conflicts with later commits') && s.created[0].body.includes('The broken change is still live. Take it back now') && r.outputs.undo_sha === undefined && r.minutes === 0, s.created[0].body);
    s = merged();
    r = await run(s, live(site(1, found([A])), passed()), { undo: () => { throw new Error('git is missing'); } });
    ok('report: an undo that crashed still opens the incident', r.code === 1 && s.created[0].body.includes('git is missing'), JSON.stringify(s.created));
    s = merged();
    r = await run(s, ['report', '--pr', '7', '--sha', MERGED, '--deploy', 'failure', '--deploy-reason', "Vercel's production deployment reported failure"]);
    ok('report: a deployment that failed: incident, no undo', r.code === 1 && r.outputs.action === 'incident' && !r.undone.length && s.created[0].body.includes("Vercel's production deployment reported failure. The live site was not checked.") && s.created[0].body.includes('The daily watch opens every page of the live site at about 11:17 UTC; the owner can start it at once'), JSON.stringify(s.created));
    s = merged();
    r = await run(s, ['report', '--pr', '7', '--sha', MERGED, '--deploy', '']);
    ok('report: a wait that was cut off: the same', r.code === 1 && s.created[0].body.includes('did not finish') && !r.undone.length, JSON.stringify(s.created));
    s = merged(fault('POST', /\/comments$/, 1));
    r = await run(s, live(passed(), passed()));
    ok('report: the record is written again when the first try fails', r.code === 0 && said(s).length === 1, `exit ${r.code}`);
    s = merged(fault('POST', /\/issues$/, 2));
    r = await run(s, live(site(3), passed()));
    ok('report: so is the incident', s.created.length === 1, String(s.created.length));
    s = merged((w) => { issue(55, ['autopilot:paused', 'autopilot-incident'], BOT, MARK.incident(7))(w); });
    r = await run(s, live(site(1, found([A])), passed(), 'false'));
    ok('report: a merge that has an open incident gets no second one', r.code === 1 && !s.created.length && (s.comments[55] || []).length === 1, `${s.created.length} new`);
    const forged = `${MARK.liveOk(MERGED)}${MARK.blocked(HEAD)}`;
    s = merged();
    await run(s, live(site(1, found([bad('/a [mobile]', `pageerror: ${forged}`)])), passed()));
    ok('report: text from a page never becomes a mark', !said(s).some((c) => c.body.includes(MARK.liveOk(MERGED))) && !s.created[0].body.includes(MARK.liveOk(MERGED)) && s.created[0].body.includes('&lt;!-- autopilot-live-ok'), s.created[0].body);
    s = world();
    await run(s, args(site(1, found([bad('/a [mobile]', `pageerror: ${MARK.liveOk(MERGED)}`)], PREVIEW)), passed()));
    ok('merge: nor does text from a preview', said(s).length === 1 && !said(s)[0].body.includes(MARK.liveOk(MERGED)), said(s).map((c) => c.body).join());

    // ---------- Arguments ----------
    for (const argv of [[], ['merg'], ['merge'], ['merge', '--pr', '7', '--sha', 'abc', '--base', MAIN], ['merge', '--pr', 'x', '--sha', HEAD, '--base', MAIN], ['wait-deploy', '--sha', short(HEAD)], ['report', '--pr', '0', '--sha', MERGED]]) ok(`arguments: "${argv.join(' ').slice(0, 40)}" is refused`, (await run(world(), argv)).code === 2);

    // ---------- The undo, on real repositories ----------
    let repos = 0;
    /** A shared repository with one commit on main, and a checkout of it (light, as the workflow's: no file contents, only some folders). */
    const repository = () => {
      const dir = path.join(tmp, `git-${repos += 1}`);
      const origin = path.join(dir, 'origin.git'); const dev = path.join(dir, 'dev'); const job = path.join(dir, 'job');
      fs.mkdirSync(dir);
      git(dir, 'init', '--quiet', '--bare', origin);
      git(origin, 'config', 'uploadpack.allowFilter', 'true');
      git(origin, 'config', 'uploadpack.allowAnySHA1InWant', 'true');
      git(dir, 'clone', '--quiet', origin, dev);
      const write = (file, text) => { fs.mkdirSync(path.dirname(path.join(dev, file)), { recursive: true }); fs.writeFileSync(path.join(dev, file), text); };
      const commit = (message, files) => { for (const [file, text] of Object.entries(files)) { if (text === null) fs.rmSync(path.join(dev, file)); else write(file, text); } git(dev, 'add', '-A'); git(dev, 'commit', '--quiet', '-m', message); git(dev, 'push', '--quiet', 'origin', 'HEAD:main'); return git(dev, 'rev-parse', 'HEAD'); };
      const checkout = () => { git(dir, 'clone', '--quiet', '--filter=blob:none', '--no-checkout', `file://${origin}`, job); git(job, 'sparse-checkout', 'set', 'scripts', 'autopilot'); git(job, 'checkout', '--quiet', 'main'); return job; };
      const show = (file) => { try { return git(origin, 'show', `main:${file}`); } catch { return null; } };
      return { dir, origin, dev, commit, checkout, show, tip: () => git(origin, 'rev-parse', 'main') };
    };
    const entry = (id, type = 'ship') => `${JSON.stringify({ type, id, date: '2026-12-28' })}\n`;
    const lines = (n, change = {}) => Array.from({ length: n }, (_, i) => change[i] || `line ${i}`).join('\n');

    let g = repository();
    g.commit('start', { 'app/page.tsx': lines(20), 'app/old.tsx': 'old\n', [LEDGER]: entry('2026-12-01-first'), 'autopilot/backlog.md': 'one\n', 'scripts/x.cjs': '1\n' });
    let sha = g.commit('Autopilot change (#7)', { 'app/page.tsx': lines(20, { 3: 'changed' }), 'app/new.tsx': 'new\n', 'app/old.tsx': null, [LEDGER]: entry('2026-12-01-first') + entry('2026-12-28-home') + entry('2026-12-28-menu'), 'autopilot/backlog.md': 'two\n' });
    let later = g.commit('A later commit', { 'app/page.tsx': lines(20, { 3: 'changed', 15: 'later' }) });
    let u = await undoOnMain(sha, { cwd: g.checkout(), pr: 7, now: START });
    ok('undo: pushed on top of main, nothing forced', u.pushed && g.tip() === u.commit && git(g.origin, 'rev-parse', 'main^') === later, JSON.stringify(u));
    ok('undo: puts the files back, and keeps the later commit', g.show('app/page.tsx') === lines(20, { 15: 'later' }) && g.show('app/new.tsx') === null && g.show('app/old.tsx') === 'old', g.show('app/page.tsx'));
    ok("undo: keeps the autopilot's own records", g.show('autopilot/backlog.md') === 'two' && g.show(LEDGER).startsWith((entry('2026-12-01-first') + entry('2026-12-28-home') + entry('2026-12-28-menu')).trim()), g.show(LEDGER));
    const added = g.show(LEDGER).split('\n').slice(3).map((l) => JSON.parse(l));
    ok('undo: the ledger says what was undone, for each change of that merge', added.length === 2 && added.every((e) => e.type === 'revert' && e.date === '2026-12-28' && e.why.includes(`merge ${short(sha)} (#7)`)) && added.map((e) => e.id).join() === '2026-12-28-home,2026-12-28-menu', JSON.stringify(added));
    ok('undo: by the workflow, not by a person', git(g.origin, 'log', '-1', '--format=%an <%ae>', 'main') === `${BOT} <${BOT_EMAIL}>` && git(g.origin, 'log', '-1', '--format=%s', 'main').startsWith('Revert "Autopilot change (#7)"'));

    g = repository();
    g.commit('start', { 'app/page.tsx': lines(5), [LEDGER]: entry('2026-12-01-first') });
    sha = g.commit('Autopilot change (#7)', { 'app/page.tsx': lines(5, { 3: 'changed' }), [LEDGER]: entry('2026-12-01-first') + entry('2026-12-28-home') });
    later = g.commit('The next run', { [LEDGER]: entry('2026-12-01-first') + entry('2026-12-28-home') + entry('2026-12-31-next') });
    u = await undoOnMain(sha, { cwd: g.checkout(), pr: 7, now: START });
    ok('undo: a ledger that grew since is no conflict', u.pushed && g.show('app/page.tsx') === lines(5) && g.show(LEDGER).split('\n').length === 4 && JSON.parse(g.show(LEDGER).split('\n')[3]).type === 'revert', JSON.stringify(u));

    g = repository();
    g.commit('start', { 'app/page.tsx': lines(5) });
    sha = g.commit('Autopilot change (#7)', { 'app/page.tsx': lines(5, { 3: 'changed' }) });
    later = g.commit('The same line again', { 'app/page.tsx': lines(5, { 3: 'changed again' }) });
    u = await undoOnMain(sha, { cwd: g.checkout(), pr: 7 });
    ok('undo: a real conflict is left alone', !u.pushed && u.detail.startsWith('not done:') && u.detail.includes('app/page.tsx') && g.tip() === later, JSON.stringify(u));

    g = repository();
    g.commit('start', { 'app/page.tsx': lines(5) });
    sha = g.commit('Autopilot change (#7)', { 'app/page.tsx': lines(5, { 3: 'changed' }) });
    const tries = path.join(g.dir, 'tries');
    fs.writeFileSync(path.join(g.origin, 'hooks', 'pre-receive'), `#!/bin/sh\necho x >> "${tries}"\nexit 1\n`, { mode: 0o755 });
    u = await undoOnMain(sha, { cwd: g.checkout(), pr: 7 });
    ok('undo: a push that is refused three times is said, and tried no other way', !u.pushed && u.detail.includes('was rejected') && g.tip() === sha && fs.readFileSync(tries, 'utf8') === 'x\nx\nx\n', JSON.stringify(u));
    git(g.dev, 'checkout', '--quiet', '-b', 'elsewhere');
    fs.rmSync(path.join(g.origin, 'hooks', 'pre-receive'));
    fs.writeFileSync(path.join(g.dev, 'z'), 'z'); git(g.dev, 'add', '-A'); git(g.dev, 'commit', '--quiet', '-m', 'not on main'); git(g.dev, 'push', '--quiet', 'origin', 'elsewhere');
    git(path.join(g.dir, 'job'), 'fetch', '--quiet', 'origin', 'elsewhere');
    u = await undoOnMain(git(g.dev, 'rev-parse', 'HEAD'), { cwd: path.join(g.dir, 'job') });
    ok('undo: a commit that is not on main is left alone', !u.pushed && u.detail.includes('is not on main') && g.tip() === sha, JSON.stringify(u));

    // main moves in the second between the undo's fetch and its push: it starts again from there. Then the same undo once more.
    g = repository();
    g.commit('start', { 'app/page.tsx': lines(20) });
    sha = g.commit('Autopilot change (#7)', { 'app/page.tsx': lines(20, { 3: 'changed' }) });
    const racing = g.checkout();
    fs.writeFileSync(path.join(racing, '.git', 'hooks', 'pre-push'), `#!/bin/sh\n[ -f "${g.dir}/raced" ] && exit 0\ntouch "${g.dir}/raced"\nunset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE\ncd "${g.dev}" && echo later > app/later.tsx && git add -A && git -c user.name=Test -c user.email=test@example.com commit --quiet -m later && git push --quiet origin HEAD:main\n`, { mode: 0o755 });
    let waited = 0;
    u = await undoOnMain(sha, { cwd: racing, pr: 7, sleep: async (ms) => { waited += ms; } });
    ok('undo: main moved in between: it starts again from the new main, and keeps what came', u.pushed && waited > 0 && g.show('app/page.tsx') === lines(20) && g.show('app/later.tsx') === 'later' && g.tip() === u.commit, JSON.stringify(u));
    git(g.dev, 'fetch', '--quiet', 'origin'); git(g.dev, 'reset', '--quiet', '--hard', 'origin/main');
    later = g.commit('The change again, better (#9)', { 'app/page.tsx': lines(20, { 3: 'changed' }) });
    const again = await undoOnMain(sha, { cwd: racing, pr: 7 });
    ok('undo: once more by hand: the first one stands, and what came after it is left alone', again.pushed && again.before === true && again.commit === u.commit && g.tip() === later && g.show('app/page.tsx') === lines(20, { 3: 'changed' }), JSON.stringify(again));

    // ---------- main's guard on a pull request, on a real repository ----------
    g = repository();
    g.commit('start', { 'app/page.tsx': 'export default function Page() { return null; }\n', 'scripts/x.cjs': '1\n' });
    const branch = (name, files) => { git(g.dev, 'checkout', '--quiet', '-B', name, 'main'); for (const [f, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(g.dev, f)), { recursive: true }); fs.writeFileSync(path.join(g.dev, f), t); } git(g.dev, 'add', '-A'); git(g.dev, 'commit', '--quiet', '-m', name); const tip = git(g.dev, 'rev-parse', 'HEAD'); git(g.dev, 'push', '--quiet', '--force', 'origin', 'HEAD:refs/pull/7/head'); return { number: 7, head: { ref: name, sha: tip } }; };
    const job = g.checkout();
    let pull = branch('autopilot/2026-12-28-tests', { 'scripts/x.cjs': '2\n' });
    let v = runGuardWithGit(pull, { cwd: job });
    ok('guard: a protected file is found in the pull request itself', v.ok === false && v.detail.includes('scripts/x.cjs'), JSON.stringify(v));
    v = runGuardWithGit({ ...pull, head: { ...pull.head, sha: SHA('b') } }, { cwd: job });
    ok('guard: a branch that moved meanwhile is not judged', v.ok === null && v.detail.includes('moved'), JSON.stringify(v));
    pull = branch('autopilot/2026-12-28-words', { 'app/page.tsx': 'export default function Page() { return 1; }\n', 'autopilot/ledger.jsonl': `${JSON.stringify({ type: 'ship', id: '2026-12-28-words', date: '2026-12-28', what: 'w', why: 'broken', evidence: 'e', pages: ['/'], look: null })}\n` });
    v = runGuardWithGit(pull, { cwd: job });
    ok('guard: a harmless one passes, and says which main it was compared with', v.ok === true && v.base === g.tip(), JSON.stringify(v));
    v = runGuardWithGit({ ...pull, head: { ...pull.head, ref: 'fix/x' } }, { cwd: job });
    ok('guard: another branch is never let through as skipped', v.ok === false, JSON.stringify(v));
    v = runGuardWithGit({ ...pull, number: 8 }, { cwd: job });
    ok('guard: a pull request that cannot be fetched is not judged', v.ok === null, JSON.stringify(v));

    // ---------- The workflows ----------
    const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
    const code = workflows.read('autopilot-merge.yml');
    const jobs = workflows.jobsOf(code);
    ok('workflow: its jobs', Object.keys(jobs).join() === 'gate,preview,production,merge,live,report', Object.keys(jobs).join());
    ok('workflow: never started by an event that would run beside a pull request with a token that writes', !/pull_request/.test(code), (/.*pull_request.*/.exec(code) || [''])[0]);
    ok('workflow: starts when checks of main or an autopilot branch finish, every hour, and by hand', /workflow_run:\s+workflows: \[Website data validation, Autopilot guard\]\s+types: \[completed\]\s+branches: \[main, 'autopilot\/\*\*'\]\n/.test(code) && /cron: '\d+ \* \* \* \*'/.test(code) && /workflow_dispatch:/.test(code));
    ok('workflow: the workflows that start it exist under those names', /^name: Website data validation$/m.test(read('.github/workflows/site-validation.yml')) && /^name: Autopilot guard$/m.test(read('.github/workflows/autopilot-guard.yml')));
    ok('workflow: one run at a time, none is cut off, and a dry run never takes the place of a real one', /concurrency:\s+group: \$\{\{ inputs\.dry_run && 'autopilot-merge-dry-run' \|\| 'autopilot-merge' \}\}\s+cancel-in-progress: false/.test(code));
    ok('workflow: no permission but what a job asks for', /^permissions: \{\}$/m.test(code) && Object.values(jobs).every((text) => /\n {4}permissions:\n/.test(text)));
    const may = (name) => [...jobs[name].matchAll(/^ {6}([\w-]+): write$/gm)].map((m) => m[1]).sort().join();
    ok('workflow: only the jobs that merge and report can write to main', may('gate') === 'issues,pull-requests' && may('merge') === 'contents,issues,pull-requests' && may('report') === 'contents,issues,pull-requests', ['gate', 'merge', 'report'].map(may).join(' | '));
    ok('workflow: the jobs that open pages in a browser can write nothing, and leave no token on disk', ['preview', 'production', 'live'].every((name) => may(name) === '' && /persist-credentials: false/.test(jobs[name])), ['preview', 'production', 'live'].map(may).join(' | '));
    ok('workflow: the job that opens a pull request\'s pages never holds a token', !/token/i.test(jobs.preview), (/.*token.*/i.exec(jobs.preview) || [''])[0]);
    ok('workflow: a job that can write opens, installs and builds nothing', ['gate', 'merge', 'report'].every((name) => !/open-site|packages|npm |npx |playwright/.test(jobs[name])));
    ok('workflow: every checkout is main, the second try too', Object.values(jobs).every((job) => (job.match(/uses: actions\/checkout@/g) || []).length === 2 && (job.match(/^ {10}ref: main$/gm) || []).length === 2) && !/ref: \$\{\{/.test(code));
    ok('workflow: nothing here writes the cache other jobs read', !/save:/.test(code));
    ok('workflow: the browser checks run side by side, before the merge', /needs: gate\n/.test(jobs.preview) && /needs: gate\n/.test(jobs.production) && /needs: \[gate, preview, production\]/.test(jobs.merge));
    ok('workflow: a cancelled run does not merge, but a merge is always reported, and one whose answer got lost is looked for', /if: \$\{\{ !cancelled\(\) && needs\.gate\.outputs\.ready == 'true' \}\}/.test(jobs.merge) && /if: \$\{\{ always\(\) && needs\.gate\.outputs\.ready == 'true' \}\}/.test(jobs.report) && /- name: Record that [^\n]*\n {8}if: needs\.merge\.outputs\.merge_sha != ''\n/.test(jobs.report) && /- if: always\(\)\n {8}run: node scripts\/autopilot-merge\.cjs reconcile\n/.test(jobs.report), jobs.report.slice(0, 200));
    ok('workflow: the jobs that read checks may read which workflow each came from, and the one that waits for the undo may read deployments', /actions: read/.test(jobs.gate) && /actions: read/.test(jobs.merge) && /deployments: read/.test(jobs.report));
    ok('workflow: what the merge repairs reaches the report', /repairs: \$\{\{ steps\.merge\.outputs\.repairs \}\}/.test(jobs.merge) && /REPAIRS: \$\{\{ needs\.merge\.outputs\.repairs \}\}/.test(jobs.report) && /--repairs "\$REPAIRS"/.test(jobs.report));
    // Opening every page takes about six minutes, and up to 20 when the site answers with nothing but errors: every read is
    // tried again, and what failed is opened once more three minutes later (scripts/autopilot-smoke.cjs).
    const wait_ = CONFIG.deployWaitMinutes + CONFIG.versionWaitMinutes;
    ok('workflow: every job has a time limit longer than what it waits for', Object.entries({ gate: CONFIG.previewWaitMinutes, preview: 20, production: 8 + 20, merge: CONFIG.checksWaitMinutes, live: wait_ + 20, report: wait_ }).every(([name, minutes]) => Number((/\n {4}timeout-minutes: (\d+)/.exec(jobs[name]) || [])[1]) >= minutes + 10) && Object.values(jobs).every((text) => /\n {4}timeout-minutes: \d+/.test(text)));
    ok('workflow: text from outside reaches the shell only through the environment', ![...code.matchAll(/^ +run: (?:[|>][-+]?\n((?: {10,}.*\n)+)|(.*))$/gm)].some((m) => /\$\{\{(?! inputs\.dry_run)/.test(m[1] || m[2] || '')));
    ok('workflow: the switch is read where it counts', ['gate', 'merge'].every((name) => /AUTOPILOT_MERGE: \$\{\{ vars\.AUTOPILOT_MERGE \}\}/.test(jobs[name])));
    ok('workflow: a dry run is one', /evaluate \$\{\{ inputs\.dry_run && '--dry-run' \|\| '' \}\}/.test(jobs.gate));
    const feedback = workflows.read('autopilot-guard.yml');
    ok("the guard's own workflow can write nothing, and runs when one is marked ready", /permissions:\n {2}contents: read\n/.test(feedback) && !/: write/.test(feedback) && /types: \[[^\]]*ready_for_review[^\]]*\]/.test(feedback) && /persist-credentials: false/.test(feedback));
    const siteChecks = read('.github/workflows/site-validation.yml');
    ok('the checks the gate asks for exist under those names', CONFIG.requiredChecks.every((name) => new RegExp(`^ {4}name: ${name}$`, 'm').test(siteChecks)));
    // A download of the code that never ends would hold a merge for hours: in the autopilot's own workflows, and in those that
    // a change it may make starts, because a merge waits for every check of its commit.
    const starts = (name) => { const paths = workflows.pullRequestPaths(workflows.read(name)); return paths && (!paths.length || paths.some((one) => !protectedBy(one.replace(/\*+/g, 'x')))); };
    const counted = workflows.names().filter((name) => name.startsWith('autopilot-') || starts(name));
    ok('the workflows a merge depends on', counted.join() === 'autopilot-guard.yml,autopilot-merge.yml,autopilot-watch.yml,charts.yml,half.yml,runner-context.yml,site-validation.yml', counted.join());
    const faults = counted.flatMap((name) => Object.entries(workflows.jobsOf(workflows.read(name))).map(([job, text]) => [name, job, workflows.downloadFault(text)]).filter(([, , fault]) => fault));
    ok('each of their downloads of the code has a time limit and a second try', !faults.length, faults.map((one) => one.join(' ')).join('; '));
    const sample = jobs.report;
    const once = workflows.stepsOf(sample)[1];
    for (const [what, bad] of [
      ['no second try', sample.replace(`      - ${once}`, '')], ['a third one', sample.replace(`      - ${once}`, `      - ${once}      - ${once}`)],
      ['a step between the two', sample.replace(`      - ${once}`, `      - run: true\n      - ${once}`)],
      ['no limit', sample.replace('        timeout-minutes: 2\n', '')], ['a limit of 30 minutes', sample.replace('timeout-minutes: 2\n', 'timeout-minutes: 30\n')],
      ['a first try that ends the job', sample.replace('        continue-on-error: true\n', '')], ['a first try under another name', sample.replace('id: code\n', 'id: other\n')],
      ['a second one that always runs', sample.replace("if: steps.code.outcome != 'success'\n", 'if: always()\n')], ['a second one without a limit', sample.replace('        timeout-minutes: 5\n', '')],
      ['a second one that hides its failure', sample.replace('        timeout-minutes: 5\n', '        timeout-minutes: 5\n        continue-on-error: true\n')],
      ['another commit the second time', sample.replace(once, once.replace('ref: main', 'ref: other'))], ['another version the second time', sample.replace(once, once.replace('checkout@v4', 'checkout@v3'))],
    ]) ok(`a download with ${what} is noticed`, bad !== sample && workflows.downloadFault(bad) !== '', workflows.downloadFault(bad));
    ok('a part that is named and written nowhere is an error', (() => { try { workflows.expand('jobs:\n  a:\n    steps:\n      - *nothing\n'); return false; } catch (error) { return error.message.includes('*nothing is named'); } })());
    ok('a list of paths is read in both forms, and none means every pull request', JSON.stringify(["    paths: ['a/**', 'b.yml']\n", "    paths:\n      - 'a/**'\n      - b.yml\n", ''].map((paths) => workflows.pullRequestPaths(`on:\n  pull_request:\n${paths}\njobs:\n`))) === '[["a/**","b.yml"],["a/**","b.yml"],[]]');
    ok('the records an undo keeps are the ones a run may write', RECORDS.includes(LEDGER) && RECORDS.every((f) => f.startsWith('autopilot/')), RECORDS.join());
  } catch (error) {
    failures.push(`threw ${error.stack || error.message}`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  if (failures.length) {
    console.error(`autopilot-merge self-test: ${failures.length} of ${checks} checks failed`);
    for (const failure of failures) console.error(`  ${String(failure).slice(0, 900)}`);
    return 1;
  }
  console.log(`autopilot-merge self-test: ${checks} checks passed (every gate, the waits, the merge, the live verdict, the undo and main's guard on real repositories, the workflow files; no network)`);
  return 0;
}

module.exports = { selfTest };
