// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The two runs of a function of a Zynq's PS program that core/zynq-pl-compare.js compares (#9246, step 4): the program run
// alone by the simulated PS, each call of the function taken, then each of them on the function's hardware in the compiled
// engine. The page's security policy lets that engine make its code in a Web Worker only: the page asks the bench's
// (web/js/bench-worker.js, core/bench-host.js `calls`; askCalls), Node runs it here. What goes in and out can be posted.
//
//   runCalls({ source, file, ps, ns, ms, fn: { name, regs, fclkHz }, net }) -> { calls: [{ args, ret, signed, steps }], began,
//     error (why the program stopped, or null), answers: [{ ret, cycles } or { unfinished: its cycles, late }], cut (its later
//     calls left out: the hardware's `ms` over) }
// Isomorphic ES module, no DOM.
import { CompiledNode, compiledNodeModel } from './bench-sim-compiled.js';
import { Stop } from './c-interp.js';
import { runPs } from './zynq-ps-sim.js';

/** The program's time run, its calls taken, a call's cycles waited for and the time the hardware's calls take to simulate, at
 *  most (the last in time, not in cycles: a cycle of a large function takes a hundred times a small one's; the program's own
 *  run ends by the C interpreter's steps). */
export const LIMITS = Object.freeze({ ns: 20e6, calls: 1000, cycles: 1_000_000, ms: 5000 });

// the function's hardware called with `args`: { ret (null: void), cycles }, or { unfinished: its cycles, late: `over()` }
function hardware(fn, net, over) {
  const period = Math.round(1e12 / fn.fclkHz), node = new CompiledNode({ ...compiledNodeModel(net.json, { top: net.top, clock: 'clk', pins: ['st', 'fin'] }), period });
  const ins = fn.regs.filter((r) => !r.ret), ret = fn.regs.find((r) => r.ret);
  const to = (cycle) => node.advanceTo(cycle * period);
  let at = 8;   // (its reset over)
  to(at);
  return (args) => {
    ins.forEach((r, k) => { const v = BigInt.asUintN(r.w, args[k]); for (let i = 0; i < r.w; i++) node.setPin(r.w === 1 ? `r${r.off}` : `r${r.off}[${i}]`, Number((v >> BigInt(i)) & 1n)); });
    node.setPin('start', 1);
    let seen = to(++at);
    node.setPin('start', 0);
    const from = at;
    let late = false;
    for (let wait = 16; at - from < LIMITS.cycles && !late; wait = Math.min(2 * wait, 4096)) {
      seen = [...seen, ...to(at += wait)];
      const done = seen.find((c) => c.pin === 'fin');
      if (!done) { late = over(); continue; }
      let v = null;
      if (ret) { v = 0n; for (let i = 0; i < ret.w; i++) if (node.value(ret.w === 1 ? 'ret' : `ret[${i}]`)) v |= 1n << BigInt(i); }
      // (from the edge that takes ap_start, the one after it rises, to ap_done's rise, the one before `fin` keeps it)
      return { ret: v, cycles: Math.max(0, Math.round((done.t - seen.find((c) => c.pin === 'st').t) / period) - 2) };
    }
    return { unfinished: at - from, late };
  };
}

/** The program's calls of its function, and the hardware's answers to them, up to one it does not finish or to `ms` of them. */
export function runCalls({ source, file, ps, ns, ms = LIMITS.ms, fn, net }) {
  const calls = [], answers = [];
  let began = 0;
  const run = runPs(source, { ps, file, untilNs: ns,
    onCall: { name: fn.name, began: () => { began++; }, done: (c) => { calls.push(c); if (calls.length >= LIMITS.calls) throw new Stop('its calls taken'); } } });
  const t0 = performance.now(), over = () => performance.now() - t0 >= ms, call = calls.length ? hardware(fn, net, over) : null;
  for (const c of calls) {
    if (answers.length && over()) break;
    answers.push(call(c.args));
    if ('unfinished' in answers.at(-1)) break;
  }
  // (the time over in a later call: the ones before it compared)
  if (answers.length > 1 && answers.at(-1).late) answers.pop();
  const cut = answers.length < calls.length && !('unfinished' in answers.at(-1));
  return { calls: cut ? calls.slice(0, answers.length) : calls, began, answers, cut, error: run.error ? `${run.error.line ? `line ${run.error.line}: ` : ''}${run.error.message}` : null };
}

/** runCalls(request) in `worker`, a bench's, which is ended with its answer. */
export function askCalls(worker, request) {
  return new Promise((resolve, reject) => {
    const end = (f, x) => { worker.terminate(); f(x); };
    worker.onerror = (e) => end(reject, new Error(e.message || 'the worker stopped'));
    worker.onmessage = ({ data: m }) => { if (m.type === 'called') end(resolve, m.result); else if (m.type === 'error') end(reject, new Error(m.message)); };
    worker.postMessage({ type: 'calls', id: 1, request });
  });
}
