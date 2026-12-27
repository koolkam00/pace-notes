#!/usr/bin/env node
/**
 * Merges an autopilot pull request once every gate passes, and undoes the merge when it broke the live site
 * (docs/AUTOPILOT.md). .github/workflows/autopilot-merge.yml runs main's copy of this file and never runs a pull
 * request's code. Node built-ins only: fetch for the GitHub API, git for the guard and the undo.
 *
 *   node scripts/autopilot-merge.cjs evaluate [--dry-run] [--pr <n>]
 *       Checks every gate of every open autopilot pull request and keeps one status comment on each. When nothing blocks
 *       one and its preview is up, it outputs ready=true with pr, sha, base (the main commit it was checked against)
 *       and preview_url: the browser checks can start while the site's checks and the review still run.
 *   node scripts/autopilot-merge.cjs merge --pr <n> --sha <head> --base <main> --preview <dir> --production <dir>
 *       Reads the browser checks, waits for whatever still runs, checks every gate again and squash-merges, pinned to that
 *       head and only while main is still that commit. Outputs merge_sha, on_checked_base and the incidents it repairs.
 *   node scripts/autopilot-merge.cjs wait-deploy --sha <merge>
 *       Waits until Vercel has deployed the merge and the live site names it. Reads only.
 *   node scripts/autopilot-merge.cjs report --pr <n> --sha <merge> --deploy <outcome> --live <dir> --production <dir>
 *         --on-checked-base <true|false> [--deploy-reason <text>] [--repairs <issue,issue>]
 *       Records that the live site is fine, or opens an incident, undoes the merge when it broke something, and says
 *       whether the undo went live.
 *   node scripts/autopilot-merge.cjs reconcile [--dry-run]
 *       Opens an incident for every autopilot merge of the last 14 days that has neither.
 *   node scripts/autopilot-merge.cjs --self-test      (scripts/lib/autopilot-merge-test.cjs)
 *
 * A <dir> holds what scripts/autopilot-smoke.cjs left: site.json (its --json report) and exit (its exit code).
 *
 * Environment: GITHUB_TOKEN (without it reads are unauthenticated, review threads cannot be read and every write is
 * refused: enough for `evaluate --dry-run` by hand), GITHUB_REPOSITORY, AUTOPILOT_MERGE (the repository variable; merges
 * happen only while it is unset or "on"), GITHUB_EVENT_NAME, GITHUB_OUTPUT and GITHUB_STEP_SUMMARY.
 *
 * Rewritten on December 26, 2026 with the autopilot. What it protects is unchanged; it no longer waits fifteen minutes
 * for a review that takes five, and it no longer needs the trigger GitHub stopped running that month.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { LEDGER, RECORDS } = require('./autopilot-guard.cjs');

const CONFIG = {
  base: 'main', branchPrefix: 'autopilot/', label: 'autopilot',
  pauseLabel: 'autopilot:paused', incidentLabel: 'autopilot-incident',
  blockLabels: ['autopilot:paused', 'autopilot:needs-owner', 'do-not-merge'],
  allowedAuthors: ['koolkam00'],
  requiredChecks: ['verify', 'privacy-e2e'],  // jobs of the workflow below on the head commit: they must succeed
  checksWorkflow: '.github/workflows/site-validation.yml',
  requiredStatuses: ['Vercel'],               // commit statuses on the head commit, posted by Vercel
  productionUrl: 'https://splithappens.run',
  // The automatic review: an app that states its progress in a comment. Its findings arrive as review threads, which
  // block on their own; the times below only decide how long a merge waits for it to finish.
  reviewer: 'chatgpt-codex-connector[bot]',
  reviewStartMinutes: 5,        // no word from it about this commit by then: there is no review to wait for
  reviewUnclearMinutes: 12,     // it said something this file cannot read
  reviewFinishMinutes: 20,      // it is still running
  previewWaitMinutes: 12,       // Vercel builds a preview in about three minutes
  checksWaitMinutes: 40,        // the site's checks take about six minutes
  deployWaitMinutes: 30,
  versionWaitMinutes: 5,
  settleSeconds: 60,            // from Vercel's word that a deployment is up until its pages are opened
  pageTests: 3,                 // how often one commit's pages are opened by itself (each time costs the site 12,000 requests)
  undoTries: 3,
  reconcileDays: 14,
};
const ROOT = path.join(__dirname, '..');
const GUARD = path.join(__dirname, 'autopilot-guard.cjs');
const BOT = 'github-actions[bot]';
const BOT_EMAIL = '41898282+github-actions[bot]@users.noreply.github.com';
const VERCEL = 'vercel[bot]';
const ACTIONS_APP = 'github-actions';
/** Vercel's own address for one preview deployment of this project. */
const PREVIEW_HOST = /^htw-live-study-[a-z0-9-]+-koolkam00s-projects\.vercel\.app$/;
const POLL_MS = 20000;
const WAIT_POLL_MS = 30000; // and every minute after ten minutes: a workflow's token may ask GitHub about 1,000 times an hour

/** What this workflow leaves on GitHub, hidden in the comments and issues it writes. */
const MARK = {
  status: '<!-- autopilot-merge-status -->',
  blocked: (sha) => `<!-- autopilot-blocked:${sha} -->`,          // this commit failed its browser checks, or GitHub refused it
  behind: (sha) => `<!-- autopilot-behind:${sha} -->`,            // this commit needs main merged in
  held: (sha, gates) => `<!-- autopilot-held:${sha}:${gates} -->`, // something nobody else tells its session about holds it back
  tests: (sha, n) => `<!-- autopilot-tests:${sha}:${n} -->`,      // how often this commit's pages were opened, in the status comment
  liveOk: (sha) => `<!-- autopilot-live-ok:${sha} -->`,           // the live site was fine after this merge
  incident: (number) => `<!-- autopilot-incident:${number} -->`,  // an incident about this pull request's merge
};

/**
 * The labels the autopilot works with. Every evaluate run creates whichever the repository lacks. GitHub allows a
 * description of at most 100 characters.
 */
const LABELS = {
  [CONFIG.label]: { color: '1d76db', description: 'An autopilot pull request: only the Autopilot merge workflow merges it' },
  [CONFIG.pauseLabel]: { color: 'b60205', description: 'Stops autopilot merges and runs while any open issue carries it' },
  'autopilot:needs-owner': { color: 'fbca04', description: 'Waits for the owner: a pull request that carries it never merges by itself' },
  'autopilot:request': { color: '0e8a16', description: "The owner's wish: the autopilot takes it before its own queue" },
  'do-not-merge': { color: 'b60205', description: 'The Autopilot merge workflow never merges a pull request that carries it' },
  [CONFIG.incidentLabel]: { color: 'd93f0b', description: 'Something broke: opened by the autopilot workflows, first on the next run\'s list' },
  'autopilot-watch': { color: 'f9d0c4', description: 'The daily watch found something: it rewrites and closes this issue itself' },
  'autopilot-log': { color: '5319e7', description: 'The one open issue where every autopilot run reports' },
};

const GATES = {
  open: 'The pull request is open',
  draft: 'It is marked ready for review',
  base: `It targets ${CONFIG.base}`,
  'same-repo': 'Its branch is in this repository, not a fork',
  branch: `Its branch starts with ${CONFIG.branchPrefix}`,
  author: `It was opened by ${CONFIG.allowedAuthors.join(' or ')}`,
  'block-labels': `It has none of the labels ${CONFIG.blockLabels.join(', ')}`,
  pause: 'Nothing is paused',
  'one-open': 'It is the only open autopilot pull request',
  variable: 'The repository variable AUTOPILOT_MERGE is unset or "on"',
  history: `Every autopilot merge of the last ${CONFIG.reconcileDays} days was checked live`,
  attempt: 'This commit was not tried in vain before',
  guard: "The guard (main's copy) finds nothing it may not change",
  threads: 'Every review thread is resolved',
  reviews: 'No reviewer asks for changes',
  mergeable: 'It merges cleanly and holds the latest main',
  checks: `${CONFIG.requiredChecks.join(' and ')} succeeded, and every other check passed`,
  statuses: `${CONFIG.requiredStatuses.join(', ')} reports success`,
  review: 'The automatic review has finished',
  preview: 'Its preview is up',
};
/** The gates that can pass by waiting. Any other gate that does not pass stops the run. */
const PATIENT = ['mergeable', 'checks', 'statuses', 'review', 'preview'];
/**
 * The gates whose "no" reaches nobody by itself, and how each reads in a sentence. A failed check or a review comment wakes the
 * session that opened the pull request; a label, a pause or a second pull request does not, so these get a comment of their own.
 */
const HELD = {
  base: (detail) => `it targets ${detail}, not ${CONFIG.base}`,
  branch: (detail) => `its branch is called ${detail}, not ${CONFIG.branchPrefix}…`,
  author: (detail) => `it was opened by ${detail}`,
  'block-labels': (detail) => `it is ${detail}`,
  pause: (detail) => detail,
  'one-open': (detail) => detail,
  variable: (detail) => `the repository variable AUTOPILOT_MERGE stops every merge (${detail})`,
  history: (detail) => detail,
  guard: (detail) => `main's guard finds ${detail}`,
  statuses: (detail) => detail,
  preview: (detail) => `its preview did not come up (${detail})`,
};

// ---------- Small helpers ----------

class UsageError extends Error {}
class NeedsToken extends Error {}
const short = (sha) => String(sha || '').slice(0, 7);
const isSha = (sha) => /^[0-9a-f]{40}$/.test(sha || '');
// Text from a page, an answer or a title goes into comments written by this workflow: never as a hidden marker of its own.
const plain = (text) => String(text ?? '').replace(/\s+/g, ' ').replace(/</g, '&lt;');
const cell = (text) => String(text ?? '').replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');
const utc = (date) => `${new Date(date).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const list = (items) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}` : items.join(''));
const numbers = (items) => list(items.map((i) => `#${i.number}`));
const time = (value) => (value && Date.parse(value)) || 0;
const newest = (a, b) => time(b.created_at) - time(a.created_at) || b.id - a.id;
const from = (item, login) => Boolean(item && item.user && item.user.login === login);
const firstLine = (error) => String(error.stderr || error.message).trim().split('\n').filter(Boolean).pop() || 'unknown error';

function option(argv, name) { const at = argv.indexOf(name); return at >= 0 ? argv[at + 1] : undefined; }
function required(argv, name) { const value = option(argv, name); if (!value) throw new UsageError(`${name} is required`); return value; }
function prArg(argv) { const n = Number(required(argv, '--pr')); if (!Number.isInteger(n) || n < 1) throw new UsageError('--pr must be a pull request number'); return n; }
function shaArg(argv, name = '--sha') { const sha = required(argv, name); if (!isSha(sha)) throw new UsageError(`${name} must be a full 40-character commit SHA`); return sha; }

/** Runs fn up to three times when GitHub answers 5xx or 429, or the request itself fails (a timeout, a dropped connection). */
async function retrying(deps, what, fn) {
  for (let attempt = 1; ; attempt += 1) {
    try { return await fn(); } catch (error) {
      const passing = !(error instanceof NeedsToken) && (error.status === undefined || error.status >= 500 || error.status === 429);
      if (!passing || attempt >= 3) throw error;
      deps.log(`${what}: ${error.message}; trying again`);
      await deps.sleep(attempt * 5000);
    }
  }
}

/** What the pull request says about itself before its first heading: the squash commit's message. */
function summaryOf(body) {
  const text = String(body || '').replace(/<!--[\s\S]*?-->/g, '').replace(/\r\n/g, '\n').split(/^#{1,6} |^---$|^🤖/m)[0].trim();
  return text.length > 1500 ? `${text.slice(0, 1500)}…` : text;
}
/** The issues a pull request says it fixes ("Fixes #12"). */
const fixes = (body) => [...String(body || '').matchAll(/\b(?:fix(?:e[sd])?|close[sd]?|resolve[sd]?)\s+#(\d+)/gi)].map((m) => Number(m[1]));

// ---------- GitHub ----------

function createClient({ token, fetchImpl, apiUrl, dryRun, log, sleep }) {
  async function send(method, url, body) {
    const response = await fetchImpl(url, {
      method,
      headers: {
        accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'pace-notes-autopilot-merge',
        ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30000),
    });
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    return { status: response.status, ok: response.ok, data, link: response.headers.get('link') || '' };
  }
  const absolute = (route) => (route.startsWith('http') ? route : `${apiUrl}${route}`);
  const failure = (method, route, res) => {
    const message = res.data && res.data.message ? String(res.data.message) : String(res.data).slice(0, 200);
    return Object.assign(new Error(`${method} ${route} answered ${res.status}: ${message}`), { status: res.status, apiMessage: message });
  };
  const read = (route, url) => retrying({ log, sleep }, `GET ${route}`, async () => {
    const res = await send('GET', url);
    if (!res.ok) throw failure('GET', route, res);
    return res;
  });
  return {
    authenticated: Boolean(token),
    async get(route) { return (await read(route, absolute(route))).data; },
    /**
     * Every item of a paginated list, at most `pages` pages. `key` names the array in object responses. `complete` throws
     * instead of returning a list cut short by the page limit.
     */
    async list(route, { key, pages = 10, complete = false } = {}) {
      const items = [];
      let url = absolute(route);
      for (let page = 0; url && page < pages; page += 1) {
        const res = await read(route, url);
        items.push(...(key ? res.data[key] || [] : res.data));
        const next = /<([^>]+)>;\s*rel="next"/.exec(res.link);
        url = next ? next[1] : null;
      }
      if (complete && url) throw new Error(`GET ${route} has more than ${pages} pages, so the list would be incomplete`);
      return items;
    },
    /** A query (this file sends no mutation), so it can be sent again like any other read. */
    async graphql(query, variables) {
      if (!token) throw new NeedsToken('GitHub GraphQL needs GITHUB_TOKEN');
      return retrying({ log, sleep }, 'GraphQL', async () => {
        const res = await send('POST', absolute('/graphql'), { query, variables });
        if (!res.ok) throw failure('POST', '/graphql', res);
        if (!res.data || res.data.errors) throw new Error(`GraphQL: ${res.data ? res.data.errors.map((e) => e.message).join('; ') : 'an empty answer'}`);
        return res.data.data;
      });
    },
    /** A write. A dry run only logs it; without a token it is refused. */
    async write(method, route, body, what) {
      if (dryRun) { log(`dry run: would ${what}`); return null; }
      if (!token) throw new NeedsToken(`${what} needs GITHUB_TOKEN`);
      const res = await send(method, absolute(route), body);
      if (!res.ok) throw failure(method, route, res);
      return res.data;
    },
  };
}

const pullOf = (gh, repo, number) => gh.get(`/repos/${repo}/pulls/${number}`);
const commentsOf = (gh, repo, number) => gh.list(`/repos/${repo}/issues/${number}/comments?per_page=100`);
/**
 * An autopilot pull request: a branch of this repository that starts with autopilot/, or one with the label. A fork's never is,
 * whatever it calls its branch: anyone can open one, and it must hold nothing up.
 */
const isAutopilot = (p, repo) => Boolean(p.head && p.head.repo && p.head.repo.full_name === repo) && (String(p.head.ref || '').startsWith(CONFIG.branchPrefix) || (p.labels || []).some((l) => l.name === CONFIG.label));

/** Every open one. A list longer than the page limit throws rather than miss one, and one listed twice while the pages shift counts once. */
async function openPulls(gh, repo) {
  const all = await gh.list(`/repos/${repo}/pulls?state=open&per_page=100`, { pages: 30, complete: true });
  return [...new Map(all.map((p) => [p.number, p])).values()].filter((p) => isAutopilot(p, repo)).sort((a, b) => a.number - b.number);
}

/**
 * Whose review comments and requests for changes hold a pull request up: the owner's, a collaborator's and those of an app the
 * owner installed. Anyone may comment on a public repository; a stranger's words are there to read, and hold nothing up.
 */
const counts = (type, association) => type === 'Bot' || ['OWNER', 'MEMBER', 'COLLABORATOR'].includes(association);

/** Every open issue or pull request with the pause label; `incident` says this workflow opened it after a merge. */
async function pausedItems(gh, repo) {
  const items = await gh.list(`/repos/${repo}/issues?state=open&labels=${encodeURIComponent(CONFIG.pauseLabel)}&per_page=100`, { pages: 3 });
  return items.map((i) => ({ number: i.number, incident: from(i, BOT) && i.labels.some((l) => l.name === CONFIG.incidentLabel) }));
}

/** Vercel's deployments of a commit in one environment (Preview or Production), newest first, each with Vercel's latest status. */
async function vercelDeployments(gh, repo, sha, environment) {
  const deployments = (await gh.list(`/repos/${repo}/deployments?sha=${sha}&per_page=100`, { pages: 2 }))
    .filter((d) => d.creator && d.creator.login === VERCEL && new RegExp(`^${environment}\\b`, 'i').test(d.environment || '')).sort(newest);
  const out = [];
  for (const deployment of deployments.slice(0, 5)) {
    const statuses = await gh.list(`/repos/${repo}/deployments/${deployment.id}/statuses?per_page=30`, { pages: 1 });
    out.push(statuses.filter((s) => s.creator && s.creator.login === VERCEL).sort(newest)[0] || { state: 'pending' });
  }
  return out;
}

// ---------- Gates ----------

/**
 * Every check run on the head commit: per workflow and name only the latest attempt counts. A name alone would not do: six
 * workflows have a job called "build", and one of them would hide the others. The required ones must be there, from the
 * site's own workflow, and must have succeeded: skipped or neutral means they never passed. Every other check must have
 * ended in success, neutral or skipped. Anything still running waits. (This workflow's own jobs belong to main's commit.)
 */
async function checksGate({ gh, repo, sha }) {
  const runs = await gh.list(`/repos/${repo}/commits/${sha}/check-runs?filter=all&per_page=100`, { key: 'check_runs' });
  const workflows = new Map((await gh.list(`/repos/${repo}/actions/runs?head_sha=${sha}&per_page=100`, { key: 'workflow_runs' })).map((w) => [w.check_suite_id, String(w.path).split('@')[0]]));
  const latest = new Map();
  for (const run of runs.sort((a, b) => time(b.started_at) - time(a.started_at) || b.id - a.id)) {
    const app = run.app ? run.app.slug : 'unknown';
    const suite = run.check_suite ? run.check_suite.id : 0;
    const key = `${app === ACTIONS_APP ? workflows.get(suite) || `suite ${suite}` : app}/${run.name}`;
    if (!latest.has(key)) latest.set(key, run);
  }
  const parts = [];
  let ok = true;
  const judge = (name, run, clean, note = '') => {
    if (!run) { parts.push(`${name}: not reported yet`); if (ok) ok = null; return; }
    if (run.status !== 'completed') { parts.push(`${name}: ${String(run.status).replace('_', ' ')}`); if (ok) ok = null; return; }
    if (!clean.includes(run.conclusion)) { parts.push(`${name}: ${run.conclusion}${note}`); ok = false; }
  };
  const needed = CONFIG.requiredChecks.map((name) => `${CONFIG.checksWorkflow}/${name}`);
  for (const key of needed) judge(path.basename(key), latest.get(key), ['success'], ' (it must succeed)');
  for (const [key, run] of [...latest].filter(([k]) => !needed.includes(k))) judge(key.startsWith(CONFIG.checksWorkflow) ? run.name : key.replace('.github/workflows/', ''), run, ['success', 'neutral', 'skipped']);
  return { ok, detail: parts.length ? parts.join('; ') : `${plural(latest.size, 'check')} passed` };
}

/** The required commit statuses, as Vercel's app posted them: one with the same name from anyone else is ignored. */
async function statusesGate({ gh, repo, sha }) {
  const statuses = await gh.list(`/repos/${repo}/commits/${sha}/statuses?per_page=100`, { pages: 3 });
  let ok = true;
  const parts = CONFIG.requiredStatuses.map((context) => {
    const status = statuses.filter((s) => s.context === context && s.creator && s.creator.login === VERCEL).sort((a, b) => time(b.updated_at || b.created_at) - time(a.updated_at || a.created_at) || b.id - a.id)[0];
    if (!status || status.state === 'pending') { if (ok) ok = null; return `${context}: ${status ? 'pending' : 'not reported yet'}`; }
    if (status.state !== 'success') ok = false;
    return `${context}: ${status.state}`;
  });
  return { ok, detail: parts.join('; ') };
}

const REVIEW_THREADS = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) { pullRequest(number: $number) { reviewThreads(first: 100) { totalCount nodes { isResolved path comments(first: 1) { nodes { author { __typename login } authorAssociation } } } } } }
}`;
/** The review threads that are open and count, and how many there are in all. */
async function openThreads(gh, repo, number) {
  const [owner, name] = repo.split('/');
  const { totalCount, nodes } = (await gh.graphql(REVIEW_THREADS, { owner, name, number })).repository.pullRequest.reviewThreads;
  const open = nodes.filter((t) => { const [first] = t.comments.nodes; return !t.isResolved && first && counts(first.author && first.author.__typename, first.authorAssociation); });
  return { total: totalCount, read: nodes.length, open };
}
async function threadsGate({ gh, repo, pr }) {
  const { total, read, open } = await openThreads(gh, repo, pr.number);
  if (total > read) return { ok: false, detail: `${total} review threads, too many to check` };
  if (!open.length) return { ok: true, detail: read ? `${plural(read, 'thread')}, none open` : 'none' };
  return { ok: false, detail: `${open.length} open: ${[...new Set(open.map((t) => t.path).filter(Boolean))].slice(0, 3).join(', ') || 'see the conversation'}` };
}

/** Each reviewer's latest decision; a later review that only comments does not clear a request for changes. */
async function reviewsGate({ gh, repo, pr }) {
  const latest = new Map();
  for (const review of (await gh.list(`/repos/${repo}/pulls/${pr.number}/reviews?per_page=100`)).sort((a, b) => time(a.submitted_at) - time(b.submitted_at) || a.id - b.id)) {
    if (counts(review.user && review.user.type, review.author_association) && ['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'].includes(review.state)) latest.set(review.user.login, review.state);
  }
  const asking = [...latest].filter(([, state]) => state === 'CHANGES_REQUESTED').map(([login]) => login);
  return { ok: asking.length === 0, detail: asking.length ? `changes requested by ${list(asking)}` : 'none' };
}

/**
 * Whether the automatic review is done with this commit. The app keeps one comment whose hidden state names the commit
 * and says "running" or "completed". It starts within seconds of a pull request being marked ready and takes five to
 * eight minutes (measured on #111 and #113, December 25 and 26, 2026); a push alone starts none. When it says nothing about this commit, the
 * merge goes on after five minutes, so a review that is switched off or broken never holds one up for long.
 */
async function reviewGate({ gh, deps, repo, pr, sha }) {
  const events = await gh.list(`/repos/${repo}/issues/${pr.number}/timeline?per_page=100`);
  const suites = await gh.list(`/repos/${repo}/commits/${sha}/check-suites?per_page=100`, { key: 'check_suites', pages: 1 });
  const ready = events.filter((e) => e.event === 'ready_for_review').map((e) => time(e.created_at)).sort((a, b) => a - b).pop() || time(pr.created_at);
  const arrived = suites.map((s) => time(s.created_at)).filter(Boolean).sort((a, b) => a - b)[0] || 0; // GitHub's own clock, not the commit's date
  const since = Math.max(ready, arrived);
  const minutes = (deps.now() - since) / 60000;
  const waited = (limit, why) => (minutes >= limit ? { ok: true, detail: `${why}; not waited for after ${limit} minutes` } : { ok: null, detail: `${why}; waits until ${utc(since + limit * 60000)} at most` });
  const said = (await commentsOf(gh, repo, pr.number)).filter((c) => from(c, CONFIG.reviewer)).sort(newest);
  let states = [];
  try { states = said.flatMap((c) => [...String(c.body).matchAll(/<!--\s*codex-review-state:v1\s+(\{[\s\S]*?\})\s*-->/g)].map((m) => JSON.parse(m[1]).code_review || {})); } catch { states = [{ commit_sha: sha, status: 'unreadable' }]; }
  const state = states.find((s) => s.commit_sha === sha);
  if (state && state.status === 'completed') return { ok: true, detail: state.has_any_findings ? 'finished, with findings (see the review threads)' : 'finished, nothing found' };
  if (state && state.status === 'running') return waited(CONFIG.reviewFinishMinutes, 'still running');
  if (state || (said.length && !states.length)) return waited(CONFIG.reviewUnclearMinutes, 'its state cannot be read');
  return waited(CONFIG.reviewStartMinutes, 'no automatic review of this commit yet');
}

/** Also returns `base`, the main commit it was compared with: the merge happens only while main is still that commit. */
async function mergeableGate({ gh, repo, pr, sha }) {
  const compare = await gh.get(`/repos/${repo}/compare/${encodeURIComponent(CONFIG.base)}...${sha}`);
  if (compare.behind_by > 0) return { ok: false, detail: `needs main merged in (${plural(compare.behind_by, 'commit')} behind)` };
  const base = compare.base_commit ? compare.base_commit.sha : null;
  if (!isSha(base)) return { ok: null, detail: "the comparison with main did not name main's commit" };
  if (pr.mergeable === null || pr.mergeable === undefined) return { ok: null, detail: 'GitHub is still working it out' };
  if (pr.mergeable !== true) return { ok: false, detail: 'conflicts with main' };
  return { ok: true, detail: `up to date with main at ${short(base)}`, base };
}

const isPreviewAddress = (url) => { try { const u = new URL(url); return u.protocol === 'https:' && PREVIEW_HOST.test(u.hostname); } catch { return false; } };
async function previewGate({ gh, repo, sha }) {
  const found = await vercelDeployments(gh, repo, sha, 'Preview');
  const up = found.find((s) => s.state === 'success' && isPreviewAddress(s.environment_url || ''));
  if (up) return { ok: true, detail: up.environment_url, url: up.environment_url.replace(/\/$/, '') };
  if (!found.length) return { ok: null, detail: 'Vercel has not started it yet' };
  const [{ state, environment_url: address }] = found;
  if (state === 'success') return { ok: false, detail: `its address ${address || '(none)'} is not one of this project's previews` };
  return { ok: ['failure', 'error'].includes(state) ? false : null, detail: `Vercel reports ${state.replace('_', ' ')}` };
}

/** Runs main's copy of the guard on the pull request's head with git (fetch, diff); nothing from the pull request runs. */
function runGuardWithGit(pr, { cwd = ROOT } = {}) {
  const ref = `refs/remotes/autopilot-pr/${pr.number}`;
  const main = `refs/remotes/origin/${CONFIG.base}`;
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  try { git('fetch', '--no-tags', '--quiet', 'origin', `+refs/heads/${CONFIG.base}:${main}`, `+refs/pull/${pr.number}/head:${ref}`); } catch (error) { return { ok: null, detail: `could not fetch the pull request: ${firstLine(error)}` }; }
  const fetched = git('rev-parse', ref);
  if (fetched !== pr.head.sha) return { ok: null, detail: `the branch moved while checking (now ${short(fetched)})` };
  const run = spawnSync(process.execPath, [GUARD, '--base', main, '--head', ref, '--branch', pr.head.ref, '--pr', String(pr.number), '--json'], { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  let result;
  try { result = JSON.parse(run.stdout); } catch { return { ok: false, detail: `the guard did not run (exit ${run.status}): ${String(run.stderr || '').trim().split('\n')[0]}` }; }
  if (result.error) return { ok: false, detail: `guard error: ${result.error}` };
  if (result.skipped) return { ok: false, detail: 'the guard checks only autopilot/ branches' };
  if (run.status === 0 && result.ok) return { ok: true, detail: `${plural(result.files, 'file')}, ${plural(result.changedLines, 'changed line')}`, base: git('rev-parse', main) };
  const listed = result.violations.slice(0, 3).map((v) => `${v.file ? `${v.file}${v.line ? `:${v.line}` : ''}: ` : ''}${v.message}`).join('; ');
  return { ok: false, detail: `${plural(result.violations.length, 'violation')}: ${listed}${result.violations.length > 3 ? '; …' : ''}` };
}

/** The gates that ask GitHub or git. Each can be read again on its own while a run waits for it. */
const READ = {
  guard: ({ deps, pr }) => deps.runGuard(pr),
  threads: threadsGate, reviews: reviewsGate, mergeable: mergeableGate, checks: checksGate, statuses: statusesGate, review: reviewGate, preview: previewGate,
};
async function readGate(id, context) {
  try { return { id, ...(await READ[id](context)) }; } catch (error) {
    return { id, ok: null, detail: error instanceof NeedsToken ? 'cannot be read without GITHUB_TOKEN' : `could not be read: ${error.message}` };
  }
}

/** Every gate of one pull request. ok: true passes, false blocks, null still waits (or could not be read). */
async function readGates(gh, deps, pr, { pause, open, unchecked, comments }) {
  const { repo } = deps;
  const sha = pr.head.sha;
  const gates = [];
  const add = (id, ok, detail) => gates.push({ id, ok, detail });
  const labels = (pr.labels || []).map((l) => l.name);
  const home = pr.head.repo ? pr.head.repo.full_name : null;
  add('open', pr.state === 'open', pr.merged ? 'already merged' : pr.state);
  add('draft', !pr.draft, pr.draft ? 'still a draft' : 'ready');
  add('base', pr.base.ref === CONFIG.base, pr.base.ref);
  add('same-repo', home === repo, home === repo ? repo : `it is in ${home || 'a deleted repository'}`);
  add('branch', pr.head.ref.startsWith(CONFIG.branchPrefix), pr.head.ref);
  add('author', CONFIG.allowedAuthors.includes(pr.user && pr.user.login), pr.user ? pr.user.login : 'unknown');
  const blocking = CONFIG.blockLabels.filter((label) => labels.includes(label));
  add('block-labels', !blocking.length, blocking.length ? `labelled ${list(blocking)}` : 'none');
  // An incident this workflow opened stops every merge but the one that fixes it ("Fixes #12" in its description), so a
  // broken site can always be repaired. A pause by the owner, on any other issue, stops that one too.
  const mends = fixes(pr.body);
  const held = pause.filter((i) => !(i.incident && mends.includes(i.number)));
  add('pause', !held.length, held.length ? `${numbers(held)} ${held.length === 1 ? 'is' : 'are'} labelled ${CONFIG.pauseLabel}` : pause.length ? `it fixes ${numbers(pause)}` : 'nothing is');
  const others = open.filter((p) => p.number !== pr.number);
  add('one-open', !others.length, others.length ? `${numbers(others)} ${others.length === 1 ? 'is' : 'are'} open too; none merges until all but one are closed` : 'yes');
  // Anything but no value or "on" (off, false, 0, paused, …) stops merges.
  const variable = String(deps.env.AUTOPILOT_MERGE || '').trim();
  add('variable', !variable || variable.toLowerCase() === 'on', variable ? `it is "${variable}"` : 'not set');
  if (unchecked.error) add('history', null, `could not be read: ${unchecked.error}`);
  else add('history', !unchecked.items.length, unchecked.items.length ? `${numbers(unchecked.items)} merged with no record of the live site and no incident` : 'yes');
  const failed = comments.find((c) => from(c, BOT) && String(c.body).includes(MARK.blocked(sha)));
  add('attempt', !failed, failed ? 'it failed before (see the comment below); push a fix' : 'none');
  const context = { gh, deps, repo, pr, sha };
  for (const id of Object.keys(READ)) {
    if (id === 'guard' && (home !== repo || pr.state !== 'open')) add('guard', false, 'not run: closed, or not a branch of this repository');
    else gates.push(await readGate(id, context));
  }
  // The guard fetched main itself: it and the comparison must have seen the same commit, the one the merge is pinned to.
  const guard = gates.find((g) => g.id === 'guard');
  const mergeable = gates.find((g) => g.id === 'mergeable');
  if (mergeable.ok === true && guard.base && guard.base !== mergeable.base) Object.assign(mergeable, { ok: null, detail: 'main moved while the gates were read', base: null });
  return gates;
}

/**
 * One look at everything, from fresh reads: merges nobody accounted for, the pause, the open autopilot pull requests and
 * every gate of each (or of --pr alone).
 */
async function look(gh, deps, { only = null, account = true } = {}) {
  let unchecked;
  try { unchecked = { items: account ? (await reconcileMerges(gh, deps)).left : await uncheckedMerges(gh, deps) }; } catch (error) { unchecked = { items: [], error: error.message }; }
  const pause = await pausedItems(gh, deps.repo);
  const open = await openPulls(gh, deps.repo);
  const results = [];
  for (const { number } of only ? [{ number: only }] : open) {
    const pr = await pullOf(gh, deps.repo, number);
    const comments = await commentsOf(gh, deps.repo, number);
    const gates = await readGates(gh, deps, pr, { pause, open, unchecked, comments });
    const gate = (id) => gates.find((g) => g.id === id);
    results.push({
      number, pr, comments, gates, title: pr.title, sha: pr.head.sha, base: gate('mergeable').base || null, preview: gate('preview').url || null,
      blocked: gates.some((g) => g.ok === false || (g.ok === null && !PATIENT.includes(g.id))),
      waiting: gates.filter((g) => g.ok === null && PATIENT.includes(g.id)).map((g) => g.id),
    });
  }
  return { pause, open, unchecked, results };
}

/**
 * Reads the waiting gates again every half minute until none of them waits, one of them blocks, the time is up, or the
 * pull request changed. It decides nothing: the caller looks at everything again, from fresh reads.
 */
async function waitFor(gh, deps, result, ids, minutes) {
  const started = deps.now();
  const deadline = started + minutes * 60000;
  let waiting = result.waiting.filter((id) => ids.includes(id));
  while (waiting.length && deps.now() < deadline) {
    deps.log(`#${result.number}: waiting for ${list(waiting)}`);
    await deps.sleep(deps.now() - started > 600000 ? 2 * WAIT_POLL_MS : WAIT_POLL_MS);
    const pr = await pullOf(gh, deps.repo, result.number);
    if (pr.state !== 'open' || pr.draft || pr.head.sha !== result.sha) return;
    const context = { gh, deps, repo: deps.repo, pr, sha: result.sha };
    const left = [];
    for (const id of waiting) {
      const gate = await readGate(id, context);
      if (gate.ok === false) return;
      if (gate.ok === null) left.push(id);
    }
    waiting = left;
  }
}

// ---------- What it writes ----------

const verdict = (ok) => (ok === true ? 'pass' : ok === false ? '**blocks**' : 'waiting');
const table = (gates) => ['| | | |', '| --- | --- | --- |', ...gates.map((g) => `| ${cell(GATES[g.id] || g.label)} | ${verdict(g.ok)} | ${cell(g.detail)} |`)];
const logGates = (deps, result) => {
  deps.log(`\n#${result.number} ${result.title} (${short(result.sha)}): ${result.blocked ? 'blocked' : result.waiting.length ? `waiting for ${list(result.waiting)}` : 'every gate passes'}`);
  for (const g of result.gates) deps.log(`  ${g.ok === true ? 'pass   ' : g.ok === false ? 'BLOCKS ' : 'waiting'} ${g.id.padEnd(12)} ${g.detail}`);
};

const statusOf = (result) => result.comments.find((c) => from(c, BOT) && String(c.body).includes(MARK.status));
/** How often this commit's pages were opened for a merge. Its status comment remembers it. */
const testsOf = (result) => { const said = statusOf(result); const found = said && new RegExp(`<!-- autopilot-tests:${result.sha}:(\\d+) -->`).exec(said.body); return found ? Number(found[1]) : 0; };

function statusBody(deps, result, { note = null, rows = [], tests = testsOf(result) } = {}) {
  const gates = [...result.gates, ...rows];
  const notPassing = gates.filter((g) => g.ok !== true);
  const blocks = notPassing.filter((g) => g.ok === false || !PATIENT.includes(g.id));
  const headline = note || (blocks.length ? `**Not merging:** ${blocks.length === 1 ? 'one thing blocks it' : `${blocks.length} things block it`}.`
    : notPassing.length ? '**On its way.** It merges by itself once the rest passes.' : '**Every gate passes.** It merges next.');
  return [
    MARK.status, ...(tests ? [MARK.tests(result.sha, tests)] : []), '### Autopilot merge', '', headline, '',
    ...(notPassing.length ? [...table(notPassing), ''] : []),
    `<details><summary>All ${gates.length} gates at \`${short(result.sha)}\`</summary>`, '', ...table(gates), '', '</details>', '',
    `How this works, and how to stop it: [docs/AUTOPILOT.md](${deps.serverUrl}/${deps.repo}/blob/main/docs/AUTOPILOT.md).`,
  ].join('\n');
}

/** Keeps one status comment per pull request, edited in place and only when it changes. Never fails the run. */
async function writeStatus(gh, deps, result, options) {
  const body = statusBody(deps, result, options);
  const existing = statusOf(result);
  if (existing && existing.body.replace(/\r\n/g, '\n').trim() === body.trim()) return;
  try {
    if (existing) { await gh.write('PATCH', `/repos/${deps.repo}/issues/comments/${existing.id}`, { body }, `update the status comment on #${result.number}`); existing.body = body; }
    else { const made = await gh.write('POST', `/repos/${deps.repo}/issues/${result.number}/comments`, { body }, `write the status comment on #${result.number}`); if (made) result.comments.push(made); }
  } catch (error) { deps.log(`#${result.number}: could not write the status comment: ${error.message}`); }
}

/**
 * A new comment, once per marker. An edited comment reaches nobody; a new one notifies the owner and wakes the session
 * that opened the pull request, so this is for what somebody has to act on.
 */
async function tell(gh, deps, result, marker, text) {
  if (result.comments.some((c) => from(c, BOT) && String(c.body).includes(marker))) return;
  const made = await retrying(deps, `comment on #${result.number}`, () => gh.write('POST', `/repos/${deps.repo}/issues/${result.number}/comments`, { body: `${marker}\n${text}` }, `comment on #${result.number}`));
  if (made) result.comments.push(made);
}

/** Says, once for each commit and reason, what blocks it when no other event would. A draft is not about to merge: nothing to say. */
async function tellBlocked(gh, deps, result) {
  const blocks = result.gates.filter((g) => g.ok === false);
  const checks = result.gates.find((g) => g.id === 'checks');
  if (!blocks.length || blocks.some((g) => ['open', 'draft', 'same-repo'].includes(g.id))) return;
  // The guard is said here only when the pull request's own copy of it passed: a failed check is an event already.
  const held = blocks.filter((g) => HELD[g.id] && (g.id !== 'guard' || checks.ok !== false));
  try {
    if (blocks.length === 1 && blocks[0].id === 'mergeable') await tell(gh, deps, result, MARK.behind(result.sha), `This branch ${blocks[0].detail}. Merge \`main\` into it and push; it then merges by itself.`);
    if (held.length) await tell(gh, deps, result, MARK.held(result.sha, held.map((g) => g.id).join('+')), `**This does not merge for now:** ${plain(held.map((g) => HELD[g.id](g.detail)).join('; '))}.`);
  } catch (error) { deps.log(`#${result.number}: ${error.message}`); }
}

/** This commit's pages were opened as often as they are by themselves, and it is still not merged: say so, once. */
async function tellTries(gh, deps, result, why) {
  try {
    await tell(gh, deps, result, MARK.held(result.sha, 'tests'), `**The pages of \`${short(result.sha)}\` were opened ${CONFIG.pageTests} times, and it is still not merged${why ? `:** ${plain(why)}.` : '.**'} That is not tried again by itself. The next commit starts afresh; without one, the owner can start the workflow "Autopilot merge" by hand.`);
  } catch (error) { deps.log(`#${result.number}: ${error.message}`); }
}

/** Creates whichever label the repository lacks. Never fails a run: the next one tries again. */
async function ensureLabels(gh, deps, names = Object.keys(LABELS)) {
  let have;
  try { have = new Set((await gh.list(`/repos/${deps.repo}/labels?per_page=100`)).map((l) => l.name)); } catch (error) { deps.log(`labels: ${error.message}`); return; }
  for (const name of names.filter((n) => !have.has(n))) {
    try { if (await gh.write('POST', `/repos/${deps.repo}/labels`, { name, ...LABELS[name] }, `create the ${name} label`)) deps.log(`labels: created ${name}`); } catch (error) { deps.log(`labels: ${name}: ${error.message}`); }
  }
}

/** Puts the label on a pull request that lacks it, so every list of them is complete. Never fails the run. */
async function addLabel(gh, deps, result) {
  const { pr } = result;
  if (pr.state !== 'open' || !pr.head.ref.startsWith(CONFIG.branchPrefix) || !pr.head.repo || pr.head.repo.full_name !== deps.repo) return;
  if ((pr.labels || []).some((l) => l.name === CONFIG.label)) return;
  try { await gh.write('POST', `/repos/${deps.repo}/issues/${pr.number}/labels`, { labels: [CONFIG.label] }, `label #${pr.number}`); } catch (error) { deps.log(`#${pr.number}: could not add the ${CONFIG.label} label: ${error.message}`); }
}

// ---------- evaluate ----------

async function cmdEvaluate(argv, deps) {
  const dryRun = argv.includes('--dry-run');
  const only = option(argv, '--pr') ? prArg(argv) : null;
  const gh = deps.client({ dryRun });
  // One commit's pages are opened three times by themselves. Whoever starts the workflow by hand wants them opened again.
  const byHand = deps.env.GITHUB_EVENT_NAME === 'workflow_dispatch';
  const lookAgain = async () => {
    const found = await look(gh, deps, { only });
    for (const result of found.results.filter((r) => !byHand && !r.blocked && testsOf(r) >= CONFIG.pageTests)) {
      Object.assign(result.gates.find((g) => g.id === 'attempt'), { ok: false, detail: `its pages were opened ${CONFIG.pageTests} times and it still did not merge` });
      Object.assign(result, { blocked: true, spent: true });
    }
    return found;
  };
  if (gh.authenticated) await ensureLabels(gh, deps);
  let seen = await lookAgain();
  // The browser checks need the preview and the main commit to compare with. When only those are missing, wait here.
  const [first] = seen.results;
  if (!dryRun && seen.results.length === 1 && !first.blocked && !(first.preview && first.base)) {
    await writeStatus(gh, deps, first);
    await waitFor(gh, deps, first, ['preview', 'mergeable'], CONFIG.previewWaitMinutes);
    seen = await lookAgain();
  }
  const { pause, open, unchecked, results } = seen;
  const chosen = results.find((r) => !r.blocked && r.preview && r.base) || null;
  deps.setOutput('ready', chosen && !dryRun ? 'true' : 'false');
  deps.setOutput('pr', chosen ? String(chosen.number) : '');
  deps.setOutput('sha', chosen ? chosen.sha : '');
  deps.setOutput('base', chosen ? chosen.base : '');
  deps.setOutput('preview_url', chosen ? chosen.preview : '');

  deps.log(`autopilot-merge evaluate${dryRun ? ' (dry run)' : ''}: ${open.length ? `open: ${numbers(open)}` : 'no autopilot pull request is open'}; ${pause.length ? `paused by ${numbers(pause)}` : 'not paused'}; ${unchecked.error ? `merge history not read (${unchecked.error})` : unchecked.items.length ? `${numbers(unchecked.items)} not accounted for` : 'every recent merge accounted for'}; AUTOPILOT_MERGE ${deps.env.AUTOPILOT_MERGE ? `"${deps.env.AUTOPILOT_MERGE}"` : 'not set'}; ${gh.authenticated ? 'authenticated' : 'unauthenticated (read-only)'}`);
  const summary = [`## Autopilot merge${dryRun ? ' (dry run)' : ''}`, '', open.length ? '' : `No autopilot pull request is open.${pause.length ? ` Paused by ${numbers(pause)}.` : ''}`];
  for (const result of results) {
    logGates(deps, result);
    await addLabel(gh, deps, result);
    await writeStatus(gh, deps, result, { tests: testsOf(result) + (result === chosen ? 1 : 0) });
    if (result.spent) await tellTries(gh, deps, result); else await tellBlocked(gh, deps, result);
    summary.push(`### #${result.number} ${cell(result.title)}`, '', ...table(result.gates), '');
  }
  if (chosen) deps.log(`\n#${chosen.number}: ${dryRun ? 'would go' : 'goes'} to the browser checks, against main at ${short(chosen.base)}`);
  deps.summary(summary.join('\n'));
  return 0;
}

// ---------- The browser checks ----------

/** What scripts/autopilot-smoke.cjs left in a folder: its exit code ('' when it never got that far) and its report. */
function readCheck(dir) {
  const read = (name) => { try { return fs.readFileSync(path.join(dir, name), 'utf8'); } catch { return ''; } };
  let report = null;
  if (dir) { try { report = JSON.parse(read('site.json')); } catch { /* no report */ } }
  return { exit: dir ? read('exit').trim() : '', report };
}
const say = (failures, most = 4) => failures.slice(0, most).map((f) => plain(`${f.where}: ${f.message}`)).concat(failures.length > most ? [`and ${failures.length - most} more`] : []).join('; ');
const failuresIn = (report) => (report && Array.isArray(report.failures) ? report.failures.filter((f) => f && typeof f.where === 'string' && f.where && typeof f.message === 'string' && f.message) : []);

/**
 * What a full report on `base` found wrong, or null when it cannot serve as evidence: another address, a quick run, a
 * malformed list, or only things the run could not check. Two reports are compared by the whole of a failure (page, screen, browser and exact message, the
 * site's own address left out), so another failure on a page that was already broken is still a new one.
 */
function wrongIn(report, base) {
  if (!report || report.base !== base || report.mode !== 'full' || report.ok !== false || !Array.isArray(report.failures)) return null;
  const all = failuresIn(report);
  if (all.length !== report.failures.length) return null;
  const seen = all.filter((f) => !f.infrastructure).map((f) => ({ ...f, id: JSON.stringify([f.where, f.message.split(base).join('')]) }));
  return seen.length ? seen : null;
}
/** What a report says it could not check: a sitemap that did not answer (so most pages were never opened), a page that was refused. */
const notChecked = (report) => failuresIn(report).filter((f) => f.infrastructure);
/** The failures of one check that the live site did not have before the merge. Without a good report on that, all of them. */
function newIn(found, production) {
  const before = new Set((production.exit === '1' && wrongIn(production.report, CONFIG.productionUrl) || []).map((f) => f.id));
  return found.filter((f) => !before.has(f.id));
}

/**
 * The browser checks before a merge. The preview must pass, but for what is wrong on the live site already: this change
 * did not break that, and may well not be able to fix it. One that repairs an incident must pass whole. The live site only
 * has to have been read, all of it: what was not looked at before the merge would count as new after it.
 */
function browserRows(preview, production, previewUrl, repairs = []) {
  const passed = 'every page and search check passed';
  const unfinished = (check) => `did not finish${['1', '3'].includes(check.exit) && notChecked(check.report).length ? `: ${say(notChecked(check.report), 2)}` : ''}`;
  const judgePreview = () => {
    if (preview.exit === '0') return [true, passed];
    if (preview.exit !== '1') return [null, unfinished(preview)];
    const found = wrongIn(preview.report, previewUrl);
    if (!found) return [false, 'a page or check failed, and the report cannot be read'];
    const fresh = newIn(found, production);
    if (fresh.length) return [false, say(fresh)];
    if (notChecked(preview.report).length) return [null, unfinished(preview)];
    if (repairs.length) return [false, `it is to repair ${numbers(repairs)}, and this is still wrong: ${say(found)}`];
    return [true, `nothing but ${plural(found.length, 'problem')} the live site already has`];
  };
  const judgeProduction = () => {
    if (production.exit === '0') return [true, passed];
    const found = production.exit === '1' && !notChecked(production.report).length ? wrongIn(production.report, CONFIG.productionUrl) : null;
    return found ? [true, `${plural(found.length, 'problem')} the live site already has`] : [null, unfinished(production)];
  };
  const row = (id, label, [ok, detail]) => ({ id, label, ok, detail });
  return [row('preview-checks', 'The preview works', judgePreview()), row('live-before', 'The live site was read before the merge', judgeProduction())];
}

// ---------- merge ----------

/**
 * After a merge request that errored: is the pull request merged at this head anyway? When GitHub said no, one look is enough.
 * When its answer was lost, the merge may still be under way, so this reads for a good minute before it believes "open".
 */
async function mergedAnyway(gh, deps, number, sha, error) {
  const refused = error.status >= 400 && error.status < 500;
  for (let attempt = 1; ; attempt += 1) {
    try {
      const pr = await pullOf(gh, deps.repo, number);
      if (pr.merged && pr.head.sha === sha && isSha(pr.merge_commit_sha)) return pr.merge_commit_sha;
    } catch (problem) { deps.log(`#${number}: could not read the pull request again: ${problem.message}`); }
    if (refused || attempt >= 6) return null;
    await deps.sleep(attempt * 5000);
  }
}
/** A no that is over by itself: main or the branch moved in that second, or GitHub had enough of us for a moment. */
const passing = (error) => [409, 429].includes(error.status) || /was modified|rate limit|try the merge again|already in progress/i.test(error.apiMessage || '');

async function cmdMerge(argv, deps) {
  const number = prArg(argv);
  const sha = shaArg(argv);
  const base = shaArg(argv, '--base');
  const gh = deps.client({ dryRun: false });
  const run = deps.runUrl ? ` ([run](${deps.runUrl}))` : '';
  const stop = async (result, why, options) => {
    deps.log(`#${number}: not merged: ${why}`);
    deps.summary(`### Not merged: #${number}\n\n${cell(why)}\n`);
    await writeStatus(gh, deps, result, options);
    if (!result.blocked && result.sha === sha && testsOf(result) >= CONFIG.pageTests) await tellTries(gh, deps, result, why);
    return 0;
  };

  const seen = await look(gh, deps, { only: number, account: false });
  let [result] = seen.results;
  const moved = () => (result.sha !== sha ? `the pull request moved on from ${short(sha)} to ${short(result.sha)}` : null);
  if (moved()) return stop(result, moved());
  const repairs = seen.pause.filter((i) => i.incident && fixes(result.pr.body).includes(i.number));
  const rows = browserRows(readCheck(option(argv, '--preview')), readCheck(option(argv, '--production')), result.preview, repairs);
  if (rows[0].ok === false) {
    // This commit is blocked until a new one is pushed.
    await tell(gh, deps, result, MARK.blocked(sha), `**The preview of \`${short(sha)}\` failed its browser checks, so it does not merge:** ${rows[0].detail}${run}. Push a fix.`);
    result.gates = result.gates.map((g) => (g.id === 'attempt' ? { ...g, ok: false, detail: 'its preview failed the browser checks' } : g));
    result.blocked = true;
    return stop(result, `the preview failed: ${rows[0].detail}`, { rows });
  }
  const unread = rows.filter((r) => r.ok !== true);
  if (unread.length) return stop(result, unread.map((r) => `${r.label}: ${r.detail}`).join('; '), { rows, note: '**Not merged yet:** the browser checks did not finish. The next run tries again.' });

  // The browser checks ran beside the site's own checks and the review. Wait for whatever is still going.
  if (!result.blocked && result.waiting.length) {
    await writeStatus(gh, deps, result, { rows, note: '**The browser checks pass.** It merges by itself once the rest does.' });
    await waitFor(gh, deps, result, PATIENT, CONFIG.checksWaitMinutes);
    [result] = (await look(gh, deps, { only: number, account: false })).results;
  }
  logGates(deps, result);
  if (moved()) return stop(result, moved());
  if (result.blocked || result.waiting.length) {
    await tellBlocked(gh, deps, result);
    return stop(result, result.gates.filter((g) => g.ok !== true).map((g) => `${g.id}: ${g.detail}`).join('; '), { rows });
  }
  // GitHub's merge API pins only the head, never main. Read both once more: if either is not what was checked, the squash
  // would land on a combination nobody checked.
  const latest = await pullOf(gh, deps.repo, number);
  const ref = await gh.get(`/repos/${deps.repo}/git/ref/heads/${encodeURIComponent(CONFIG.base)}`);
  const main = ref && ref.object ? ref.object.sha : null;
  if (!isSha(main)) throw new Error(`could not read ${CONFIG.base}'s commit`);
  if (main !== base) return stop(result, `main moved from ${short(base)} to ${short(main)} after it was checked`, { rows, note: '**Not merged in this run:** `main` moved while it was being checked. The next run checks it against the new `main`.' });
  if (latest.state !== 'open' || latest.draft || latest.head.sha !== sha) return stop(result, 'the pull request changed after it was checked', { rows });

  const message = [summaryOf(result.pr.body), 'Merged by the Autopilot merge workflow after every gate passed.'].filter(Boolean).join('\n\n');
  let mergeSha;
  try {
    const merged = await gh.write('PUT', `/repos/${deps.repo}/pulls/${number}/merge`, { merge_method: 'squash', sha, commit_title: `${result.title} (#${number})`, commit_message: message }, `squash-merge #${number} at ${short(sha)}`);
    if (!merged || !merged.merged || !isSha(merged.sha)) throw new Error(`the merge API did not confirm a merge: ${JSON.stringify(merged).slice(0, 200)}`);
    mergeSha = merged.sha;
  } catch (error) {
    mergeSha = await mergedAnyway(gh, deps, number, sha, error);
    if (!mergeSha) {
      // GitHub said no for good (a ruleset, squash merging switched off): this commit is not tried again on every run.
      if (error.status >= 400 && error.status < 500 && !passing(error)) await tell(gh, deps, result, MARK.blocked(sha), `**GitHub refused to merge \`${short(sha)}\`:** ${cell(`${error.status} ${error.apiMessage}`.slice(0, 300))}${run}. Push a commit to try again.`);
      deps.summary(`### Not merged: #${number}\n\nThe merge request failed: ${cell(error.message)}\n`);
      throw error;
    }
    deps.log(`#${number}: the merge request failed (${error.message}), but it is merged as ${mergeSha}; carrying on`);
  }
  // main can still move in the seconds before the merge, and GitHub squashes onto it anyway. The squash commit's parent
  // must be the main that was checked. If it is not, nobody checked this combination: a pausing incident opens, and the
  // report never undoes that merge by itself.
  let parent = null;
  try { const commit = await gh.get(`/repos/${deps.repo}/git/commits/${mergeSha}`); parent = commit.parents[0].sha; } catch (error) { deps.log(`#${number}: could not read the merge commit's parent: ${error.message}`); }
  deps.setOutput('merge_sha', mergeSha);
  deps.setOutput('on_checked_base', parent === base ? 'true' : 'false');
  deps.setOutput('repairs', repairs.map((i) => i.number).join(','));
  if (parent !== base) {
    try {
      await openIncident(gh, deps, { number, title: result.title, sha: mergeSha, what: `it was merged onto ${parent ? `\`${short(parent)}\`` : 'a main commit that could not be read'}, but it was checked against \`${short(base)}\`: main moved in the seconds between. Nobody checked that combination, so look at the live site.`, undo: 'not tried' });
    } catch (error) { deps.log(`#${number}: could not open the incident: ${error.message}`); }
  }
  await writeStatus(gh, deps, result, { rows, note: `**Merged** as \`${short(mergeSha)}\`${run}. The live site is checked next, and this is undone if it broke something.` });
  deps.log(`#${number}: merged as ${mergeSha}`);
  deps.summary(`### Merged #${number} as \`${short(mergeSha)}\`\n\n${table([...result.gates, ...rows]).join('\n')}\n`);
  return 0;
}

// ---------- wait-deploy ----------

/** Waits until Vercel has deployed a commit and the live site names it: null, or why that did not happen. */
async function waitServed(gh, deps, sha) {
  const give = (reason) => { deps.log(`wait-deploy: ${reason}`); return reason; };
  const deadline = deps.now() + CONFIG.deployWaitMinutes * 60000;
  let last = '';
  let ready = 0;
  for (;;) {
    let state;
    // One failed read is not a deploy problem: say so and keep looking until the deadline.
    try {
      const found = await vercelDeployments(gh, deps.repo, sha, 'Production');
      const up = found.find((s) => s.state === 'success');
      state = up ? 'success' : found.length ? found[0].state : 'not started';
      ready = up ? time(up.created_at) : 0;
    } catch (error) { state = `unknown (${error.message})`; }
    if (state !== last) { deps.log(`wait-deploy: Vercel's production deployment of ${short(sha)}: ${state}`); last = state; }
    if (state === 'success') break;
    if (['failure', 'error'].includes(state)) return give(`Vercel's production deployment of ${short(sha)} reported ${state}`);
    if (deps.now() >= deadline) return give(`Vercel had no successful production deployment of ${short(sha)} after ${CONFIG.deployWaitMinutes} minutes (last state: ${state})`);
    await deps.sleep(POLL_MS);
  }
  const versionDeadline = deps.now() + CONFIG.versionWaitMinutes * 60000;
  for (let n = 1; ; n += 1) {
    let served;
    try { const response = await deps.fetchPublic(`${CONFIG.productionUrl}/version.json?cb=${deps.now()}-${n}`); served = response.ok ? (await response.json()).sha : `HTTP ${response.status}`; } catch (error) { served = `nothing readable (${error.message})`; }
    if (served === sha) {
      deps.log(`wait-deploy: ${CONFIG.productionUrl} serves ${sha}`);
      // The site is served from many places, and for some seconds one of them may still answer with the deployment before.
      const early = ready + CONFIG.settleSeconds * 1000 - deps.now();
      if (early > 0) await deps.sleep(early);
      return null;
    }
    if (deps.now() >= versionDeadline) return give(`Vercel reported the deployment of ${short(sha)} ready, but ${CONFIG.productionUrl}/version.json still named ${served} after ${CONFIG.versionWaitMinutes} minutes`);
    await deps.sleep(10000);
  }
}

async function cmdWaitDeploy(argv, deps) {
  const reason = await waitServed(deps.client({ dryRun: true }), deps, shaArg(argv));
  if (reason) deps.setOutput('reason', reason);
  return reason ? 1 : 0;
}

// ---------- report ----------

/**
 * What the live checks say about a merge.
 *   pass      nothing new is wrong. `known` lists problems the live site already had before the merge: they are named on
 *             the pull request and stay the next run's work, but they do not count against this change.
 *   revert    something is wrong that was not before.
 *   incident  nobody can tell: the checks did not finish, or not all of them, production served another commit, or the
 *             merge landed on a main that was not checked. Never undone automatically. Also a repair that left something
 *             broken: GitHub closed its incident with the merge, and nothing else would say so.
 * A page that failed for a network reason was opened again minutes later before it counted (scripts/autopilot-smoke.cjs). When
 * version.json named another commit before or after everything, that is exit 3; when it only could not be read, a page that
 * failed still counts.
 */
function judgeLive({ live, production, onCheckedBase, repairs = [] }) {
  if (live.exit === '0') return { action: 'pass', known: [], reason: 'every page and search check passed' };
  if (live.exit !== '1') {
    const problems = failuresIn(live.report);
    return { action: 'incident', reason: problems.some((f) => f.otherCommit) ? 'production was serving another commit while the live site was checked, so nothing can be said about this one' : `the live checks did not finish${live.exit ? ` (exit ${live.exit})` : ''}${problems.length ? `: ${say(problems, 3)}` : ''}` };
  }
  const found = wrongIn(live.report, CONFIG.productionUrl);
  const fresh = found ? newIn(found, production) : null;
  if (fresh && !fresh.length) {
    const missed = notChecked(live.report);
    if (missed.length) return { action: 'incident', reason: `the live checks did not get to everything: ${say(missed, 3)}` };
    if (repairs.length) return { action: 'incident', reason: `it was to repair ${list(repairs.map((n) => `#${n}`))}, and this is still wrong on the live site: ${say(found, 5)}` };
    return { action: 'pass', known: found, reason: 'nothing is wrong that was not before' };
  }
  const reason = fresh ? `${plural(fresh.length, 'problem')} on the live site that ${fresh.length === 1 ? 'was' : 'were'} not there before: ${say(fresh, 10)}` : 'the live checks failed and left no readable report';
  if (onCheckedBase !== 'true') return { action: 'incident', reason: `${reason}. It was not undone: it landed on a main nobody checked, so the change alone may not be the cause` };
  return { action: 'revert', reason };
}

/** The ids of the ledger's ship lines in one text. */
const shipsIn = (text) => String(text || '').split('\n').map((line) => { try { const entry = JSON.parse(line); return entry && entry.type === 'ship' ? entry.id : null; } catch { return null; } }).filter(Boolean);

/**
 * Undoes a merge on an up-to-date main and pushes it as github-actions[bot]. Never forces anything: when main moved in
 * between, or git got no answer, it starts again from the new main, three times in all. The autopilot's own records stay
 * as main has them: nothing it wrote down is lost, and the ledger gains one `revert` line per ship line the merge added.
 */
async function undoOnMain(sha, { cwd = ROOT, pr = null, now = Date.now(), sleep = async () => {}, log = () => {} } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    const { again, ...result } = undoOnce(sha, { cwd, pr, now });
    if (!again || attempt >= CONFIG.undoTries) return result;
    log(`undo: ${result.detail}; trying again`);
    await sleep(attempt * 10000);
  }
}
/** One try. `again`: another try from a fresh main may go through. */
function undoOnce(sha, { cwd, pr, now }) {
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const show = (spec) => { try { return execFileSync('git', ['show', spec], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch { return null; } };
  const bot = ['-c', `user.name=${BOT}`, '-c', `user.email=${BOT_EMAIL}`, '-c', 'commit.gpgsign=false'];
  const abort = () => { try { git('revert', '--abort'); } catch { /* nothing to abort */ } };
  const main = `refs/remotes/origin/${CONFIG.base}`;
  const no = (why, again = false) => ({ pushed: false, detail: `not done: ${why}`, again });
  try { git('fetch', '--no-tags', '--quiet', 'origin', `+refs/heads/${CONFIG.base}:${main}`); } catch (error) { return no(`could not fetch ${CONFIG.base} (${firstLine(error)})`, true); }
  try { git('merge-base', '--is-ancestor', sha, main); } catch { return no(`${short(sha)} is not on ${CONFIG.base}`); }
  // A push whose answer was lost, or this job run once more by hand: undoing it twice would take back what came after it.
  const [before] = git('log', '--format=%H', '--fixed-strings', `--grep=This reverts commit ${sha}`, `${sha}..${main}`).split('\n').filter(Boolean);
  if (before) return { pushed: true, commit: before, before: true, detail: `done: \`${short(before)}\` on ${CONFIG.base}` };
  git('checkout', '--quiet', '--force', '--detach', main);
  try { git(...bot, 'revert', '--no-commit', sha); } catch (error) {
    // A conflict in the autopilot's own records alone is fine: main's copies are put back below.
    let conflicts = [];
    try { conflicts = git('diff', '--name-only', '--diff-filter=U').split('\n').filter(Boolean); } catch { /* told below */ }
    const real = conflicts.filter((file) => !RECORDS.includes(file));
    if (!conflicts.length || real.length) { abort(); return no(`it conflicts with later commits on ${CONFIG.base} (${real.join(', ') || firstLine(error)})`); }
  }
  let undone = [];
  try {
    const kept = RECORDS.filter((file) => show(`${main}:${file}`) !== null);
    if (kept.length) git('checkout', main, '--', ...kept);
    const before = shipsIn(show(`${sha}^:${LEDGER}`));
    undone = shipsIn(show(`${sha}:${LEDGER}`)).filter((id) => !before.includes(id));
    if (undone.length) {
      const file = path.join(cwd, LEDGER);
      const text = fs.readFileSync(file, 'utf8');
      const date = new Date(now).toISOString().slice(0, 10);
      const why = `Undone by the merge workflow: the live checks failed after merge ${short(sha)}${pr ? ` (#${pr})` : ''}.`;
      fs.writeFileSync(file, `${text}${text && !text.endsWith('\n') ? '\n' : ''}${undone.map((id) => `${JSON.stringify({ type: 'revert', id, date, why })}\n`).join('')}`);
      git('add', '--', LEDGER);
    }
    git(...bot, 'commit', '--quiet', '--no-edit');
  } catch (error) { abort(); return no(`could not commit it (${firstLine(error)})`); }
  const commit = git('rev-parse', 'HEAD');
  try { git('push', '--quiet', 'origin', `HEAD:refs/heads/${CONFIG.base}`); } catch (error) { return no(`the push to ${CONFIG.base} was rejected (${firstLine(error)})`, true); }
  return { pushed: true, commit, detail: `done: \`${short(commit)}\` on ${CONFIG.base}${undone.length ? `; the ledger says so for ${list(undone)}` : ''}` };
}

/** The incidents this workflow opened about one pull request's merge. */
const incidentsOf = async (gh, deps, number, state) => (await gh.list(`/repos/${deps.repo}/issues?state=${state}&labels=${encodeURIComponent(CONFIG.incidentLabel)}&per_page=100`, { pages: 3 })).filter((i) => from(i, BOT) && String(i.body || '').includes(MARK.incident(number)));

/** What an incident asks for, by what became of the undo (the playbook's §1 says the same). */
const nextStep = (undo) => (/^done/.test(undo) ? 'The change is taken back. Find the cause, and close this issue when the daily watch has found nothing wrong with the live site since.'
  : /^not done/.test(undo) ? 'The broken change is still live. Take it back now, in a pull request of its own.'
    : 'The daily watch opens every page of the live site at about 11:17 UTC; the owner can start it at once (Actions, "Autopilot watch", "Run workflow"). Read what it found: repair or take back what is broken, or close this issue when nothing is.');

/**
 * Opens the issue that pauses every further merge (but its own fix), and says so on the pull request. When this merge
 * has an open incident already, what is new goes there as a comment.
 */
async function openIncident(gh, deps, { number, title, sha, what, undo }) {
  await ensureLabels(gh, deps, [CONFIG.incidentLabel, CONFIG.pauseLabel]);
  let open = null;
  try { [open] = await incidentsOf(gh, deps, number, 'open'); } catch (error) { deps.log(`incidents: ${error.message}`); }
  if (open) {
    await retrying(deps, 'incident', () => gh.write('POST', `/repos/${deps.repo}/issues/${open.number}/comments`, { body: `${what}\n\n- **Undo:** ${undo}${deps.runUrl ? `\n- **Run:** ${deps.runUrl}` : ''}` }, `add to the incident for #${number}`));
    deps.setOutput('issue_url', open.html_url);
    deps.log(`incident for #${number}: added to ${open.html_url}; undo ${undo}`);
    return open;
  }
  const body = [
    MARK.incident(number),
    `After #${number} (${plain(title)}) was merged as \`${short(sha)}\`: ${what}`, '',
    `- **Undo:** ${undo}`,
    ...(deps.runUrl ? [`- **Run:** ${deps.runUrl}`] : []), '',
    `Autopilot merges are paused while this issue is open; only a pull request that says "Fixes #" with this issue's number may still merge. The next step is the autopilot's: ${nextStep(undo)}`,
  ].join('\n');
  const issue = await retrying(deps, 'incident', () => gh.write('POST', `/repos/${deps.repo}/issues`, { title: `Autopilot incident: ${title}`, body, labels: [CONFIG.incidentLabel, CONFIG.pauseLabel] }, `open the incident for #${number}`));
  if (issue) {
    deps.setOutput('issue_url', issue.html_url);
    try { await gh.write('POST', `/repos/${deps.repo}/issues/${number}/comments`, { body: `After this merge: ${what} Undo: ${undo}. Details in #${issue.number}; autopilot merges are paused until it is closed.` }, `comment on #${number}`); } catch (error) { deps.log(`#${number}: could not comment: ${error.message}`); }
  }
  deps.log(`incident for #${number}: ${issue ? issue.html_url : 'not opened'}; undo ${undo}`);
  deps.summary(`### Incident after merging #${number}\n\n- ${cell(what)}\n- Undo: ${cell(undo)}\n- ${issue ? issue.html_url : 'The issue was not opened'}\n`);
  return issue;
}

/** Exit 0 when the merge is fine, 1 when an incident was opened. */
async function cmdReport(argv, deps) {
  const number = prArg(argv);
  const sha = shaArg(argv);
  const gh = deps.client({ dryRun: false });
  let title = `pull request #${number}`;
  try { title = (await pullOf(gh, deps.repo, number)).title; } catch (error) { deps.log(`#${number}: ${error.message}`); }
  if (option(argv, '--deploy') !== 'success') {
    const why = option(argv, '--deploy-reason') || 'the wait for the production deployment did not finish';
    deps.setOutput('action', 'incident');
    await openIncident(gh, deps, { number, title, sha, what: `${why}. The live site was not checked.`, undo: 'not tried' });
    return 1;
  }
  const repairs = String(option(argv, '--repairs') || '').split(',').filter(Boolean);
  const decision = judgeLive({ live: readCheck(option(argv, '--live')), production: readCheck(option(argv, '--production')), onCheckedBase: option(argv, '--on-checked-base'), repairs });
  deps.setOutput('action', decision.action);
  deps.log(`report: ${decision.action}: ${decision.reason}`);
  if (decision.action === 'pass') {
    const known = decision.known.length ? ` ${plural(decision.known.length, 'problem')} it had before ${decision.known.length === 1 ? 'is' : 'are'} still there: ${say(decision.known, 5)}.` : '';
    const body = `${MARK.liveOk(sha)}\n**Live, and checked.** ${CONFIG.productionUrl} serves \`${short(sha)}\`: ${decision.reason}.${known}${deps.runUrl ? ` [Run](${deps.runUrl}).` : ''}`;
    await retrying(deps, 'record', () => gh.write('POST', `/repos/${deps.repo}/issues/${number}/comments`, { body }, `record the live checks on #${number}`));
    deps.summary(`### #${number} is live and checked\n\n${cell(decision.reason)}${known}\n`);
    return 0;
  }
  let undo = { detail: 'not tried' };
  if (decision.action === 'revert') {
    try { undo = await deps.undo(sha, number); } catch (error) { undo = { pushed: false, detail: `not done: ${firstLine(error)}` }; }
  }
  // This job was run once more, long after its incident was dealt with: nothing is new.
  if (undo.before && (await incidentsOf(gh, deps, number, 'all')).some((i) => i.state === 'closed')) { deps.log(`#${number}: undone before (${undo.detail}), and its incident is closed`); return 1; }
  const issue = await openIncident(gh, deps, { number, title, sha, what: `${decision.reason}.`, undo: undo.detail });
  if (!undo.pushed) return 1;
  // On main is not yet live. Only the live site ends the damage, so the incident says when it did, or that it did not.
  deps.setOutput('undo_sha', undo.commit);
  const reason = await waitServed(gh, deps, undo.commit);
  const news = reason ? `**The undo is not live:** ${reason}. The broken change may still be what readers get: redeploy \`main\` in Vercel.` : `**The undo is live:** ${CONFIG.productionUrl} serves \`${short(undo.commit)}\`.`;
  deps.summary(`- ${cell(news)}\n`);
  if (issue) await retrying(deps, 'incident', () => gh.write('POST', `/repos/${deps.repo}/issues/${issue.number}/comments`, { body: news }, `say on #${issue.number} whether the undo is live`));
  return 1;
}

// ---------- reconcile ----------

/**
 * Autopilot pull requests merged in the last 14 days with neither the "live and checked" record nor an incident: merged by hand
 * (a session acts as the owner's account), or by a run that was cancelled, timed out or lost its connection.
 */
async function uncheckedMerges(gh, deps) {
  const since = deps.now() - CONFIG.reconcileDays * 86400000;
  const closed = await gh.list(`/repos/${deps.repo}/pulls?state=closed&sort=updated&direction=desc&per_page=100`, { pages: 2 });
  const merged = closed.filter((p) => p.merged_at && time(p.merged_at) >= since && p.base && p.base.ref === CONFIG.base && isAutopilot(p, deps.repo)).sort((a, b) => a.number - b.number);
  if (!merged.length) return [];
  const incidents = (await gh.list(`/repos/${deps.repo}/issues?state=all&labels=${encodeURIComponent(CONFIG.incidentLabel)}&per_page=100`, { pages: 3 })).filter((i) => from(i, BOT));
  const out = [];
  for (const p of merged) {
    if (incidents.some((i) => String(i.body || '').includes(MARK.incident(p.number)))) continue;
    if ((await commentsOf(gh, deps.repo, p.number)).some((c) => from(c, BOT) && String(c.body || '').includes(MARK.liveOk(p.merge_commit_sha)))) continue;
    out.push(p);
  }
  return out;
}

/** Opens an incident for each of them. `left` holds the ones still without one (a dry run, or a write that failed). */
async function reconcileMerges(gh, deps) {
  const found = await uncheckedMerges(gh, deps);
  const left = [];
  for (const p of found) {
    let by = 'somebody';
    try { by = ((await pullOf(gh, deps.repo, p.number)).merged_by || {}).login || by; } catch { /* the incident still opens */ }
    const what = by === BOT
      ? `there is no record that the live site was checked (merged on ${utc(p.merged_at)}; the run was probably cancelled or timed out). Look at the live site, and at main's history for an automatic undo.`
      : `it was merged by ${by} on ${utc(p.merged_at)}, not by the Autopilot merge workflow, so no gate, browser check or automatic undo ran for it. Look at the live site.`;
    try { if (!(await openIncident(gh, deps, { number: p.number, title: p.title, sha: p.merge_commit_sha, what, undo: 'not tried: found afterwards' }))) left.push(p); } catch (error) { deps.log(`reconcile: #${p.number}: ${error.message}`); left.push(p); }
  }
  return { found, left };
}

async function cmdReconcile(argv, deps) {
  const dryRun = argv.includes('--dry-run');
  const { found, left } = await reconcileMerges(deps.client({ dryRun }), deps);
  deps.log(`reconcile: ${found.length ? `${numbers(found)} not accounted for${left.length ? `, ${numbers(left)} still without an incident` : ''}` : `every autopilot merge of the last ${CONFIG.reconcileDays} days is accounted for`}`);
  return left.length && !dryRun ? 1 : 0;
}

// ---------- Wiring ----------

function realDeps(env = process.env) {
  const repo = env.GITHUB_REPOSITORY || 'koolkam00/pace-notes';
  const serverUrl = env.GITHUB_SERVER_URL || 'https://github.com';
  const log = (line) => console.log(line);
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  return {
    repo, serverUrl, env, log, sleep,
    runUrl: env.GITHUB_RUN_ID ? `${serverUrl}/${repo}/actions/runs/${env.GITHUB_RUN_ID}` : null,
    client: ({ dryRun }) => createClient({ token: env.GITHUB_TOKEN || '', fetchImpl: globalThis.fetch, apiUrl: (env.GITHUB_API_URL || 'https://api.github.com').replace(/\/$/, ''), dryRun, log, sleep }),
    fetchPublic: (url) => globalThis.fetch(url, { cache: 'no-store', headers: { 'user-agent': 'pace-notes-autopilot-merge' }, signal: AbortSignal.timeout(20000) }),
    now: () => Date.now(),
    runGuard: (pr) => runGuardWithGit(pr),
    undo: (sha, number) => undoOnMain(sha, { pr: number, sleep, log }),
    setOutput: (key, value) => { if (env.GITHUB_OUTPUT) fs.appendFileSync(env.GITHUB_OUTPUT, `${key}=${String(value ?? '').replace(/[\r\n]/g, ' ')}\n`); },
    summary: (text) => { if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, `${text}\n`); },
  };
}

const COMMANDS = { evaluate: cmdEvaluate, merge: cmdMerge, 'wait-deploy': cmdWaitDeploy, report: cmdReport, reconcile: cmdReconcile };
const USAGE = 'Usage: node scripts/autopilot-merge.cjs evaluate [--dry-run] [--pr <n>] | merge --pr <n> --sha <head> --base <main> --preview <dir> --production <dir> | wait-deploy --sha <merge> | report --pr <n> --sha <merge> --deploy <outcome> --live <dir> --production <dir> --on-checked-base <true|false> [--deploy-reason <text>] [--repairs <issue,issue>] | reconcile [--dry-run] | --self-test';

async function main(argv, deps = realDeps()) {
  if (argv.includes('--self-test')) return require('./lib/autopilot-merge-test.cjs').selfTest();
  const command = COMMANDS[argv[0]];
  if (!command) { console.error(`autopilot-merge: ${argv[0] ? `unknown command "${argv[0]}"` : 'no command'}\n${USAGE}`); return 2; }
  try { return await command(argv.slice(1), deps); } catch (error) {
    if (error instanceof UsageError) { console.error(`autopilot-merge: ${error.message}\n${USAGE}`); return 2; }
    console.error(`autopilot-merge ${argv[0]}: ${error.message}`);
    return 1;
  }
}

module.exports = {
  CONFIG, GATES, LABELS, MARK, PATIENT, BOT, BOT_EMAIL, VERCEL, ROOT, main, createClient, judgeLive, undoOnMain, runGuardWithGit, summaryOf, fixes, short,
  // For scripts/autopilot-status.cjs, which reads the same things.
  realDeps, openPulls, isAutopilot, openThreads, commentsOf, ensureLabels, readCheck, failuresIn, plain, plural, list, time, from,
};

if (require.main === module) main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (error) => { console.error(`autopilot-merge: ${error.stack || error.message}`); process.exitCode = 1; });
