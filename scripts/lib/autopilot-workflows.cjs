'use strict';
/**
 * The workflow files as GitHub acts on them, for the self-tests that hold them to their rules: without comments, and with
 * every part that is written once (`&name`) put wherever it is named again (`*name`). So a rule sees each job whole.
 */
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '../../.github/workflows');
const depth = (line) => line.length - line.trimStart().length;

function expand(text) {
  const lines = text.replace(/^\s*#.*\n/gm, '').replace(/\s+#\s.*$/gm, '').split('\n');
  const parts = new Map();
  lines.forEach((line, at) => {
    const [, name] = / &([\w-]+)$/.exec(line) || [];
    if (!name) return;
    let end = at + 1;
    while (end < lines.length && (!lines[end].trim() || depth(lines[end]) > depth(line))) end++;
    parts.set(name, { depth: depth(line), lines: lines.slice(at + 1, end) });
  });
  const write = (list, move) => list.flatMap((line) => {
    const [, name] = / \*([\w-]+)$/.exec(line) || [];
    if (name && !parts.has(name)) throw new Error(`*${name} is named, and written nowhere`);
    const own = line.trim() ? ' '.repeat(depth(line) + move) + line.trim().replace(/ [&*][\w-]+$/, '') : '';
    return name ? [own, ...write(parts.get(name).lines, move + depth(line) - parts.get(name).depth)] : [own];
  });
  // A step that is a part has its dash on a line of its own.
  return write(lines, 0).join('\n').replace(/^( *-)\n +/gm, '$1 ');
}

const names = () => fs.readdirSync(DIR).filter((name) => name.endsWith('.yml')).sort();
const read = (name) => expand(fs.readFileSync(path.join(DIR, name), 'utf8'));
/** The jobs of an expanded workflow by name, and the steps of a job. */
const jobsOf = (text) => Object.fromEntries(text.slice(text.indexOf('\njobs:')).split(/\n(?= {2}\w[\w-]*:\n)/).slice(1).map((job) => [/^ {2}([\w-]+):/.exec(job)[1], job]));
const stepsOf = (job) => job.split(/^ {6}- /m).slice(1);

/** The paths whose change in a pull request starts a workflow; null when none does, and [] when every pull request does. */
function pullRequestPaths(text) {
  const [, more] = /\n {2}pull_request:.*\n((?: {4}.*\n)*)/.exec(text) || [];
  if (more === undefined) return null;
  const [, row, list] = /^ {4}paths:(?: \[(.*)\])?\n((?: {6}.*\n)*)/m.exec(more) || [];
  return (row ? row.split(',') : (list || '').split('\n')).map((path) => path.trim().replace(/^- /, '').replace(/^'|'$/g, '')).filter(Boolean);
}

/**
 * What is wrong with the way a job downloads the code, or ''. GitHub's download sometimes does not end (docs/OPERATIONS.md,
 * The download of the code), so it needs a time limit, and a second try with the same options.
 */
function downloadFault(job) {
  const steps = stepsOf(job), downloads = steps.filter((step) => /^ *uses: actions\/checkout@/m.test(`        ${step}`));
  if (!downloads.length) return '';
  const [first, second, ...more] = downloads;
  const line = (step, text) => `        ${step}`.split('\n').includes(`        ${text}`);
  const minutes = (step) => Number((/^ {8}timeout-minutes: (\d+)$/m.exec(`        ${step}`) || [])[1]);
  const options = (step) => (/^ {8}with:\n((?: {10}.*\n?)*)/m.exec(`        ${step}`) || ['', ''])[1].trimEnd();
  const version = (step) => /actions\/checkout@(\S+)/.exec(step)[1];
  if (!second || more.length) return `${downloads.length} downloads, not a first and a second try`;
  if (steps.indexOf(second) !== steps.indexOf(first) + 1) return 'something runs between the two tries';
  if (!(minutes(first) <= 3) || !line(first, 'id: code') || !line(first, 'continue-on-error: true')) return 'the first try has no time limit, or ends the job';
  if (!(minutes(second) <= 10) || !line(second, "if: steps.code.outcome != 'success'") || /continue-on-error/.test(second)) return 'the second try has no time limit, does not run after a first that failed, or hides that it failed too';
  return options(first) === options(second) && version(first) === version(second) ? '' : 'the two tries differ';
}

module.exports = { expand, names, read, jobsOf, stepsOf, pullRequestPaths, downloadFault };
