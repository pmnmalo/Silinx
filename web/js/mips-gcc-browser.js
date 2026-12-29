// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The PIC32s' GCC in the browser edition (#11103), the page's side: its Web Worker (web/js/mips-gcc-worker.js, started from
// its file, or in the single-file edition from its embedded text, as avr-gcc's) builds a PIC32's program; this is its
// build, as the package's (packages/silinx-mips-gcc/src), for core/pic32-device-build.js.
import { scriptBlobUrl, trustedScriptUrl } from '/core/trusted-types.js';
let worker = null, next = 0;
const waiting = new Map();
function start() {
  const src = globalThis.SILINX_MIPSGCC_WORKER_SRC;
  const w = src ? new Worker(trustedScriptUrl(scriptBlobUrl(src))) : new Worker(trustedScriptUrl('/js/mips-gcc-worker.js'), { type: 'module' });
  w.onmessage = ({ data: { id, line, result, error } }) => {
    const job = waiting.get(id);
    if (!job) return;
    if (line != null) { job.log(line); return; }
    waiting.delete(id);
    if (error) job.reject(new Error(error)); else job.resolve(result);
  };
  w.onerror = (e) => { for (const j of waiting.values()) j.reject(new Error(`mips-gcc's worker: ${e.message || 'stopped'}`)); waiting.clear(); worker = null; };
  return w;
}

/** The page's toolchain: { build({ files, device, debug }) } run in the worker; log(line) says the download. */
export function browserMipsGcc({ log = () => {} } = {}) {
  const build = (o) => new Promise((resolve, reject) => {
    worker ??= start();
    const id = ++next;
    waiting.set(id, { resolve, reject, log });
    worker.postMessage({ id, ...o });
  });
  return { build };
}
