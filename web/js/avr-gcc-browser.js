// Arduino's avr-gcc in the browser edition (#5934), the page's side: its Web Worker (web/js/avr-gcc-worker.js, started from
// its file, or in the single-file edition from its embedded text, as the open flow's) builds a sketch; this is its
// buildSketch, as the package's (packages/silinx-avr-gcc/src), for core/avr-sketch-build.js.
import { scriptBlobUrl, trustedScriptUrl } from '/core/trusted-types.js';
let worker = null, next = 0;
const waiting = new Map();
function start() {
  const src = globalThis.SILINX_AVRGCC_WORKER_SRC;
  const w = src ? new Worker(trustedScriptUrl(scriptBlobUrl(src))) : new Worker(trustedScriptUrl('/js/avr-gcc-worker.js'), { type: 'module' });
  w.onmessage = ({ data: { id, line, result, error } }) => {
    const job = waiting.get(id);
    if (!job) return;
    if (line != null) { job.log(line); return; }
    waiting.delete(id);
    if (error) job.reject(new Error(error)); else job.resolve(result);
  };
  w.onerror = (e) => { for (const j of waiting.values()) j.reject(new Error(`avr-gcc's worker: ${e.message || 'stopped'}`)); waiting.clear(); worker = null; };
  return w;
}

/** The page's toolchain: { buildSketch({ files, main, board }), buildTry({ files, main, board, harness }) (Try it's program,
 *  #6592: core/try-c-build.js) } run in the worker; log(line) says the download. */
export function browserAvrGcc({ log = () => {} } = {}) {
  const ask = (o) => new Promise((resolve, reject) => {
    worker ??= start();
    const id = ++next;
    waiting.set(id, { resolve, reject, log });
    worker.postMessage({ id, ...o });
  });
  return { buildSketch: ask, buildTry: ask };
}
