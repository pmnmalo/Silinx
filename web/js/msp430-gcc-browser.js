// TI's msp430-elf-gcc in the browser edition (#6648, phase 4b), the page's side: its Web Worker
// (web/js/msp430-gcc-worker.js, started from its file, or in the single-file edition from its embedded text, as
// avr-gcc's) builds an MSP430 LaunchPad's program; this is its build, as the package's (packages/silinx-msp430-gcc/src),
// for core/msp430-device-build.js.
import { scriptBlobUrl, trustedScriptUrl } from '/core/trusted-types.js';
let worker = null, next = 0;
const waiting = new Map();
function start() {
  const src = globalThis.SILINX_MSP430GCC_WORKER_SRC;
  const w = src ? new Worker(trustedScriptUrl(scriptBlobUrl(src))) : new Worker(trustedScriptUrl('/js/msp430-gcc-worker.js'), { type: 'module' });
  w.onmessage = ({ data: { id, line, result, error } }) => {
    const job = waiting.get(id);
    if (!job) return;
    if (line != null) { job.log(line); return; }
    waiting.delete(id);
    if (error) job.reject(new Error(error)); else job.resolve(result);
  };
  w.onerror = (e) => { for (const j of waiting.values()) j.reject(new Error(`msp430-gcc's worker: ${e.message || 'stopped'}`)); waiting.clear(); worker = null; };
  return w;
}

/** The page's toolchain: { build({ files, device, debug }) } run in the worker; log(line) says the download. */
export function browserMsp430Gcc({ log = () => {} } = {}) {
  const build = (o) => new Promise((resolve, reject) => {
    worker ??= start();
    const id = ++next;
    waiting.set(id, { resolve, reject, log });
    worker.postMessage({ id, ...o });
  });
  return { build };
}
