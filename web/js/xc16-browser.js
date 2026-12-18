// Silinx's XC16 in the browser edition (#7813), the page's side: its Web Worker (web/js/xc16-worker.js, started from its
// file, or in the single-file edition from its embedded text, as avr-gcc's) runs the steps that build a PIC24 node's C
// (core/xc16-open-build.js openXc16Steps); this is the run core/xc16-open-build.js's buildPic24Node takes.
import { openXc16Steps } from '/core/xc16-open-build.js';
import { scriptBlobUrl, trustedScriptUrl } from '/core/trusted-types.js';

let worker = null, next = 0;
const waiting = new Map();
function start() {
  const src = globalThis.SILINX_XC16_WORKER_SRC;
  const w = src ? new Worker(trustedScriptUrl(scriptBlobUrl(src))) : new Worker(trustedScriptUrl('/js/xc16-worker.js'), { type: 'module' });
  w.onmessage = ({ data: { id, line, result, error } }) => {
    const job = waiting.get(id);
    if (!job) return;
    if (line != null) { job.log(line); return; }
    waiting.delete(id);
    if (error) job.reject(new Error(error)); else job.resolve(result);
  };
  w.onerror = (e) => { for (const j of waiting.values()) j.reject(new Error(`xc16's worker: ${e.message || 'stopped'}`)); waiting.clear(); worker = null; };
  return w;
}

/** The page's run of a build ({ files, id, mcpu, units } → { code, log, out }), in the worker; log(line) says the download. */
export function browserXc16({ log = () => {} } = {}) {
  return ({ files, id, mcpu, units, harness }) => new Promise((resolve, reject) => {
    worker ??= start();
    const n = ++next;
    waiting.set(n, { resolve, reject, log });
    worker.postMessage({ id: n, steps: openXc16Steps({ id, mcpu, units, harness }), work: files });
  });
}
