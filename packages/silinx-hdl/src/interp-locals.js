// Silinx - a block's or a subprogram's local variable waited on (@r, wait (r), Verilog's, #8895): each frame keeps a watch of a
// variable some process waits on (frame.watch[i], a signal's waiters), and a write of the variable wakes them. Also an
// assignment inside an expression, SystemVerilog's n++ (#8809).
import * as V from './values.js';
import { SimError, applyWrite, doAssign, evalE, exec, locFrame } from './interp.js';
import { svClasses } from './verilog/sv-interfaces-lazy.js';

// A write w (resolveTarget's, its loc and frame fr) of value v to a block's or a subprogram's local variable: the
// processes waiting on it (@r, wait (r), #8895: its frame's watch of the variable, a frame's watch[i]) woken by a change.
export function locWrite(w, v, sim) {
  const old = w.fr[w.loc], nv = w.fr[w.loc] = applyWrite(old, w, v, true);
  const watch = w.fr.watch?.[w.loc];
  if (!watch?.waiters.size || !sim) return;
  if (typeof old?.v === 'bigint' && typeof nv?.v === 'bigint' && V.same(old, nv)) return;
  sim.wake(watch, old, nv);
}
/** A write w of v to a variable (locWrite's), or, for its v <= x (nbl: Verilog's), in the NBA region, as a signal's
 *  (UVM's uvm_wait_for_nba_region, #8665). */
export function locAssign(w, v, sim, nbl) {
  if (nbl && sim) sim.nba({ locw: x => locWrite(w, x, sim) }, v);
  else locWrite(w, v, sim);
}
/** An associative array passed by value (#9059): its copy, its default too (sv-queue.js's DFLT). */
const DFLT = Symbol.for('silinx.assoc-default');
export function mapCopy(m) {
  const r = new Map(m);
  if (m[DFLT] !== undefined) r[DFLT] = m[DFLT];
  return r;
}
/** A fork's run (#9062): its variables' frame, made as it starts, their initializers run in the process; the context
 *  its threads run in. */
export function* forkFrame(s, ctx) {
  const all = s.init(), fr = [];
  for (const i of s.slots) fr[i] = all[i];
  const c = { ...ctx, fk: { ...ctx.fk, [s.fk]: fr } };
  for (const st of s.inits) yield* exec(st, c);
  return c;
}

// Triggers known when the wait starts: a local variable's (its frame's watch, #8895), a virtual interface's signal (#8836).
export function dynTriggers(triggers, ctx) {
  const trs = triggers.flatMap(tr => (tr.dyn?.k === 'loc' ? [{ sig: locWatch(tr.dyn, ctx), edge: tr.edge, pos: tr.pos }]
    // (a class's property, #8665: its object's watch of it, as a frame's; none for a null handle's)
    : tr.dyn?.op === 'propw' ? svClasses(SimError).propWatch(tr.dyn.a, ctx).map(sig => ({ sig, edge: tr.edge, pos: tr.pos })) : [tr]));
  return trs.some(tr => tr.dyn) ? svClasses(SimError).resolveTriggers(trs, ctx) : trs;
}
/** The watch of local variable n (a 'loc' node) in ctx's frame: what a wait on it waits on, a signal's waiters. */
function locWatch(n, ctx) {
  const fr = locFrame(n, ctx), watch = (fr.watch ??= []);
  return (watch[n.i] ??= { name: n.name, waiters: new Set() });
}

/** An n++ or a ++n inside an expression (#8809, elab-expr.js's bindIncdec): its assignment done now, at once; its value
 *  the operand's before it (n++, n--) or after it (++n, --n). */
export function evalIncdec(n, ctx) {
  const old = evalE(n.read, ctx);
  if (n.asg?.k === 'asg') doAssign(n.asg, ctx);
  return n.pre ? evalE(n.read, ctx) : old;
}
