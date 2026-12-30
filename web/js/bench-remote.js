// A System's run in a Web Worker (#4701, core/bench-host.js): started from its file on the local server
// (web/js/bench-worker.js, a module worker), from its embedded text in the browser edition (a Blob, a classic worker:
// a file:// page cannot start a module one, #512), as the removed Board Emulator's engine was (#8051). The page drives it
// by messages, each answered: { nodes, wires, terminals, boards, run(until, { vga, budget }) -> { report, finished, boards, ms (its engine's time, #8502) } (vga: an FPGA board's VGA frame too), resume(o),
// pause() (#6609), send(node,
// bytes), set(node, pin, value) (a board's switch or button, the System Emulator's, #5212), waves() -> { design, now },
// close() }, or { error }.
import { mergeReport } from '../../core/bench-report-delta.js';
import { micropythonJspiBase } from '../../core/micropython-jspi.js';
import { assetBase } from '../../core/worker-assets.js';
import { askBenchTest } from '../../core/grade-bench-ask.js';
import { scriptBlobUrl, trustedScriptUrl } from '../../core/trusted-types.js';

let workerUrl = null;

function spawn() {
  const src = globalThis.SILINX_SYSTEM_WORKER_SRC;
  if (src) workerUrl ??= scriptBlobUrl(src);
  return src ? new Worker(trustedScriptUrl(workerUrl)) : new Worker(trustedScriptUrl('/js/bench-worker.js'), { type: 'module' });
}

// an ESP32's back end forced by the page's address, ?esp32=worker or ?esp32=jspi (#5658: a diagnosis, the tests' comparison
// of the two), else none: the one the run's worker has
const esp32Forced = () => { const b = new URLSearchParams(globalThis.location?.search ?? '').get('esp32'); return b === 'worker' || b === 'jspi' ? b : null; };

// (where an ESP32's JSPI build is, the page's address of it: the worker's, a Blob's in the browser edition, resolves no
// path, #7784; its Worker's MicroPython and a Pico's firmware the same way, #8559, #8560, #8581)
const bases = () => ({ jspi: micropythonJspiBase(), wasm: assetBase('/vendor/micropython-wasm/', 'micropythonWasm'), rp2040: assetBase('/vendor/rp2040/', 'rp2040') });

/** The run of `system` from its inputs (core/bench-run.js systemInputs'), started in its worker. */
export function startSystemRun(system, inputs, { emulate = false, stimulus = null, triggers = [], joinReal = null, signal = null } = {}) {
  let w;
  try { w = spawn(); } catch (e) { return Promise.resolve({ error: `no Web Worker to run it in: ${e.message}` }); }
  let n = 0, report = null, boards = null, untold = [];   // (boards: its real ones, #9248; untold: what its worker told them before they were open, #9773)
  // (the run over, its view closed (`signal`), its close() or its worker failed: its real boards' ports closed)
  const over = new AbortController();
  if (signal?.aborted) over.abort(); else signal?.addEventListener('abort', () => over.abort(), { once: true });
  const waiting = new Map();
  return new Promise((resolve) => {
    let ready = null;
    const ask = (m) => new Promise((ok, fail) => { const id = ++n; waiting.set(id, { ok, fail }); w.postMessage({ ...m, id }); });
    w.onerror = (e) => { const message = e.message || 'the worker stopped'; for (const x of waiting.values()) x.fail(new Error(message)); waiting.clear(); over.abort(); resolve({ error: message }); };
    w.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'real') { boards?.write(m.node, m.bytes); return; }
      if (m.type === 'tell') { if (boards) boards.tell(m.node, m.tell); else untold.push(m); return; }
      if (m.type === 'failed') { w.terminate(); resolve({ error: m.error }); return; }
      if (m.type === 'ready') {
        ready = { nodes: m.nodes, wires: m.wires, terminals: m.terminals, boards: m.boards, engines: m.engines ?? {}, signals: m.signals ?? null, fidelity: m.fidelity ?? {},
          // (each state's report what is new since the last, merged into the run's, #6247)
          run: (until, { vga = false, budget = null } = {}) => ask({ type: 'run', until, vga, budget }).then((m) => { report = mergeReport(report, m.report); if (m.looks) ready.onLooks?.(m.looks, report.now); return { ...m, report }; }), waves: () => ask({ type: 'waves' }),
          send: (node, bytes) => w.postMessage({ type: 'send', node, bytes }), baud: (node, baud) => w.postMessage({ type: 'baud', node, baud }), set: (node, pin, value) => w.postMessage({ type: 'set', node, pin, value }),
          // (an FPGA board's levels in time, its power switch -> { restarted }, #8051 phase 3c)
          sequence: (node, steps) => w.postMessage({ type: 'sequence', node, steps }), power: (node, on) => ask({ type: 'power', node, on }),
          // (an FPGA's design looked into, #8051 phase 3d: its Watch's signals, its scope's channels, each state's `looks`;
          // an XADC input -> { error })
          watch: (node, sigs) => w.postMessage({ type: 'watch', node, sigs }), scope: (node, sigs) => w.postMessage({ type: 'scope', node, sigs }),
          xadc: (node, inst, what, value) => ask({ type: 'xadc', node, inst, what, value }),
          // (a processor stopped at a breakpoint on again, or one instruction of it, #6565)
          // (a step, Run to Cursor, #6609: { mode, line } -> { error }; Pause: a processor stopped -> { node })
          resume: (o = {}) => ask({ type: 'resume', ...(typeof o === 'boolean' ? { step: o } : o) }), pause: () => ask({ type: 'pause' }),
          breakAt: (node, addr, on) => ask({ type: 'breakAt', node, addr, on }),   // (by address, this run's, #4690: { error })
          triggers: list => ask({ type: 'triggers', list }),   // (its triggers from now on, #5497)
          hold: () => w.postMessage({ type: 'hold' }),
          close: () => { over.abort(); w.terminate(); } };
        // (its real boards' ports opened last, the bench ready for what they send, #9248: web/js/bench-real-ports.js joinPorts)
        if (joinReal) {
          joinReal({ signal: over.signal, onBytes: (node, bytes) => w.postMessage({ type: 'heard', node, bytes }), onEnd: (node, why) => w.postMessage({ type: 'gone', node, why }),
            onUnread: (node, bytes) => w.postMessage({ type: 'unread', node, bytes }) })
            .then(b => { boards = b; for (const m of untold.splice(0)) b.tell(m.node, m.tell); ready.said = b.said; ready.warned = b.warned; resolve(ready); }, err => { w.terminate(); resolve({ error: err.message }); });
          return;
        }
        resolve(ready);
        return;
      }
      const x = waiting.get(m.id);
      if (!x) return;
      waiting.delete(m.id);
      if (m.type === 'error') x.fail(new Error(m.message)); else x.ok(m);
    };
    w.postMessage({ type: 'init', system, inputs, emulate, stimulus, triggers, esp32: esp32Forced(), ...bases() });
  });
}

/** A run test of an exercise's bench (core/grade-bench-run.js runBenchTest's `request`, #7894) in a worker of its own: its result.
 *  The page itself runs no compiled engine (#4741). */
export const benchTestInWorker = async request => askBenchTest(spawn(), request, { bases: bases() });

/** A Zynq program's function's calls, in the PS and in the PL (core/zynq-pl-calls.js, #9246), in a worker of its own. */
export const callsInWorker = async request => (await import('/core/zynq-pl-calls.js')).askCalls(spawn(), request);
