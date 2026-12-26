// Silinx simulator - the plain connections run directly (#9262). A netlist is thousands of small processes that connect
// its cells' pins to the nets, each one assignment of a signal, a constant bit or a constant slice of one to another; run by
// the interpreter (interp.js) they were half of a gate-level simulation's time. directOf(p) gives such a process's
// assignment worked out once: its target's write, and how its value is read. The simulator (simulator.js resume) runs it in
// place of one turn of the process's generator, which stays where it waits: the same write at the same moment, the process
// woken in the same order, counted and covered the same. The generator still runs the first time and whenever a debugger
// has a breakpoint or a step going on (sim-debug.js), so the two ways can alternate in a run.
//
// A run without it, all by the interpreter: new Simulator(design, { direct: false }), or, to find whether a problem is
// its own, SILINX_SIM_INTERPRET=1 in the environment (the local server's, the tests') or globalThis.SILINX_SIM_INTERPRET
// = true in the browser's console, before the simulation starts.
import { evalE } from './interp.js';
import { noZ, resolveTarget, strongOf } from './interp-assign.js';
import * as V from './values.js';

/** Whether the environment asks for a run by the interpreter alone. */
export function interpretAll() {
  const v = globalThis.SILINX_SIM_INTERPRET ?? globalThis.process?.env?.SILINX_SIM_INTERPRET;
  return v !== undefined && v !== false && v !== '' && v !== '0';
}

const logicSig = (n) => n?.k === 'sig' && n.t?.kind === 'logic' && n.sig.t?.kind === 'logic';
// a signal, or a constant bit (its index known) or slice of one
const plain = (n) => logicSig(n) || (logicSig(n?.base) && (n.k === 'slice' || (n.k === 'bit' && n.index?.k === 'c' && !n.index.val.x)));

// how the value n is read, as evalE reads it: a bit that is a strong 0 or 1 without making a value
function reader(n) {
  if (n.k !== 'bit') return () => evalE(n, null);
  const { sig, t } = n.base, i = V.toNum(n.index.val), pos = t.desc ? i - t.right : t.right - i, P = BigInt(Math.max(pos, 0));
  return () => {
    const v = sig.val;
    if (pos < 0 || pos >= v.w || v.h || (v.x && (v.x >> P) & 1n)) return evalE(n, null);
    return (v.v >> P) & 1n ? V.ONE : V.ZERO;
  };
}

/** The process p's assignment to run directly: { s (its statement), wr (the write), value() }, or null when p is anything
 *  but a process that waits on its signals and copies a signal, a constant bit or a constant slice to another, at once. */
export function directOf(p) {
  const s = p.body;
  if (p.mode !== 'comb' || !p.triggers?.length || s?.k !== 'asg') return null;
  if (s.nb || s.vh || s.inertial || s.intra || s.delay || s.rng || !plain(s.target) || !plain(s.value)) return null;
  const writes = [];
  try { resolveTarget(s.target, null, writes); } catch { return null; }   // (an index out of range: said by the interpreter)
  const [wr] = writes;
  if (writes.length !== 1 || !wr.sig || wr.invalid) return null;
  const value = reader(s.value);
  return { s, wr, value: s.gate ? () => strongOf(noZ(value())) : s.strong ? () => strongOf(value()) : value };   // (a buf's: no z, #11117)
}
