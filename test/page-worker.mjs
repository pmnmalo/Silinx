// A browser's Worker on a thread of Node's, for the tests of core/pattern-worker.js (#9764, #9856): its script a Blob's, its
// messages' `data`; `counts`: how many were started and ended.
import { Worker as Thread } from 'node:worker_threads';
import { resolveObjectURL } from 'node:buffer';

export const counts = { started: 0, ended: 0 };
export class PageWorker {
  constructor(url) {
    counts.started++;
    this.thread = resolveObjectURL(url).text().then(src => {
      const t = new Thread(`const { parentPort } = require('node:worker_threads'); const postMessage = m => parentPort.postMessage(m); let onmessage; parentPort.on('message', data => onmessage({ data })); ${src}`, { eval: true });
      t.on('message', data => this.onmessage({ data }));
      t.on('error', e => this.onerror(e));
      return t;
    });
  }
  postMessage(m) { this.thread.then(t => t.postMessage(m)); }
  terminate() { counts.ended++; this.thread.then(t => t.terminate()); }
}
