'use strict';
// Shares the work of one check over the processors of this machine (scripts/verify-lookup.cjs, scripts/verify-runner-search.cjs).
//
//   const results = await share(__filename, data, tasks, threads);     in the check: one result per task, in the order of the tasks
//   if (!isMainThread) serve(task => ...);                             in the same file: what a thread does with one task
//
// A task that throws, a thread that stops and a result that never comes all fail the whole check: share() rejects.
const os = require('node:os');
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');

/** One thread per processor, up to `most`; the --threads N of the command line when it is given. */
function threadsFor(args, most = 8) {
  const at = args.indexOf('--threads');
  if (at < 0) return Math.max(1, Math.min(most, os.availableParallelism()));
  if (!/^[1-9][0-9]?$/.test(args[at + 1] || '')) throw new Error('--threads takes a number from 1 to 99');
  return Number(args[at + 1]);
}

async function share(file, data, tasks, threads) {
  const results = new Array(tasks.length), workers = [];
  let next = 0, done = 0;
  try {
    await Promise.all(Array.from({ length: Math.min(threads, tasks.length) }, () => new Promise((resolve, reject) => {
      const worker = new Worker(file, { workerData: data });
      workers.push(worker);
      let at = -1;
      const give = () => { if (next < tasks.length) { at = next++; worker.postMessage(tasks[at]); } else { at = -1; resolve(); } };
      worker.on('message', message => {
        if (message.error) { reject(new Error(message.error)); return; }
        if (!message.ready) { results[at] = message.result; done++; }
        give();
      });
      worker.on('error', reject);
      worker.on('exit', code => reject(new Error(`a thread stopped with code ${code} before its work was done`)));     // no effect once resolved
    })));
  } finally { await Promise.all(workers.map(worker => worker.terminate())); }
  if (done !== tasks.length) throw new Error(`${done} of ${tasks.length} tasks were done`);
  return results;
}

/** The other side of share(): answers every task with what `work` returns for it. */
function serve(work) {
  parentPort.on('message', async task => {
    try { parentPort.postMessage({ result: await work(task) }); } catch (error) { parentPort.postMessage({ error: String((error && error.stack) || error) }); }
  });
  parentPort.postMessage({ ready: true });
}

module.exports = { threadsFor, share, serve, isMainThread, workerData };
