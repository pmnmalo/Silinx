// A guided lab's regular expression tried in a thread of Node's (#9874), as the page tries it in a Worker
// (core/pattern-worker.js firstInWorker): one that backtracks without end is stopped with its thread, and the MCP server
// answers its other calls meanwhile.
import { Worker } from 'node:worker_threads';

const SCRIPT = `const { parentPort, workerData: { re, texts } } = require('node:worker_threads');
parentPort.postMessage(texts.findIndex(t => re.test(t)));`;

/** The index of the first of `texts` that `re` matches (-1: none), tried for at most `ms`; null when its time was over (it
 *  is stopped). */
export function firstInThread(re, texts, ms) {
  return new Promise((resolve, reject) => {
    const thread = new Worker(SCRIPT, { eval: true, workerData: { re, texts } });
    const end = (f, v) => { clearTimeout(timer); thread.terminate(); f(v); };
    const timer = setTimeout(end, ms, resolve, null);
    thread.on('message', i => end(resolve, i));
    thread.on('error', e => end(reject, e));
  });
}
