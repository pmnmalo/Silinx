// Silinx - SystemVerilog's clocking blocks (#8836 part 2, #8664 phase 6; IEEE 1800-2017 14), loaded with the classes
// (sv-class.js). A clocking block names a module's signals at a clocking event:
//
//   default clocking cb @(posedge clk);     its event; default: ##n's
//     default input #1step output #2;       its skews: an input's sampled just before the event (#1step, the only one
//     input ready;                          taken), an output's driven #s after it (#0: at the event, as <= does)
//     output valid, data;
//   endclocking
//
// `cb.ready` reads the value the input had just before the clocking event's last change (sampled when the simulator
// changes the event's signal, before any process wakes: its hook, sig.clocking), `cb.data <= v` drives the output at the
// next clocking event (at the event itself when it runs at one) plus its skew, `@(cb)` waits on the event and `##n` on
// n of the default clocking block's. Its state is the run's (sim.clockings: { at, sampled, pending }).
import { ElabError, constOf } from './elaborate.js';
import { bindExpr, bindTo } from './elab-expr.js';
import { bindTrigger } from './elab-stmt.js';
import { SimError, evalE, exec } from './interp.js';
import * as V from './values.js';
import { vifClocking } from './sv-vif.js';

const DEFAULT = '$default clocking';

/** A clocking block's item `it` of module scope E (the parser's { kind: 'clocking', … }): its scope entry, its hook. */
export function declareClocking(E, it) {
  if (it.ref) {
    const ent = E.sc.lookup(it.ref);
    if (ent?.kind !== 'clocking') throw new ElabError(`default clocking ${it.ref}: '${it.ref}' is not a clocking block`, it.loc);
    return E.sc.def(DEFAULT, ent);
  }
  const triggers = it.events.flatMap(ev => bindTrigger(E, ev.expr, ev.edge, it.loc));
  if (!triggers.length || triggers.some(t => !t.sig)) throw new ElabError(`clocking block ${it.name ?? ''}: its event is a signal's (@(posedge clk))`.replace('  ', ' '), it.loc);
  const delay = (sk, dir, loc = it.loc) => {
    if (!sk || sk.step) {
      if (dir === 'output' && sk?.step) throw new ElabError('#1step is an input skew: an output is driven #0 or later', loc);
      return 0;
    }
    if (dir === 'input') throw new ElabError("an input skew other than #1step is not supported yet: an input is sampled just before the clocking event", loc);
    const v = constOf(E, bindExpr(E, sk.amount, null, loc), loc);
    return Math.round((v.real ?? V.toNum(v)) * E.timeUnit);
  };
  const outSkew = delay(it.defaults.output, 'output');
  delay(it.defaults.input, 'input');
  const vars = [], names = new Set();
  for (const s of it.signals) {
    if (names.has(s.name)) throw new ElabError(`clocking block ${it.name}: '${s.name}' is declared twice`, s.loc);
    names.add(s.name);
    const n = bindExpr(E, s.expr ?? { op: 'ref', name: s.name }, null, s.loc);
    if (n.k !== 'sig') throw new ElabError(`clocking block ${it.name}: '${s.name}'${s.expr ? ' = …' : ''} is not a signal of the module${s.expr ? ': name one (input x = a)' : ''}`, s.loc);
    if (s.dir !== 'output') delay(s.skew, 'input', s.loc);   // (#1step only)
    const out = s.dir === 'output' ? delay(s.skew, 'output', s.loc) : s.dir === 'inout' ? delay(s.oskew, 'output', s.loc) : 0;
    vars.push({ name: s.name, dir: s.dir, sig: n.sig, t: n.t, skew: (s.dir === 'output' ? s.skew : s.oskew) ? out : outSkew });
  }
  const cb = { name: it.name ?? 'clocking', triggers, vars, loc: it.loc };
  for (const tr of triggers) (tr.sig.clocking ??= []).push((old, nv, sim) => { if (edged(tr, old, nv)) tick(cb, sim); });
  const ent = { kind: 'clocking', cb };
  if (it.name) E.sc.def(it.name, ent);
  if (it.isDefault) E.sc.def(DEFAULT, ent);
}

// did the event's signal change make its edge?
function edged(tr, old, nv) {
  if (tr.edge === 'any' || Array.isArray(nv)) return true;
  const bit = (v, p) => (v && !Array.isArray(v) ? ((v.x >> BigInt(p)) & 1n ? 2 : Number((v.v >> BigInt(p)) & 1n)) : 2);
  const o = bit(old, tr.pos ?? 0), n = bit(nv, tr.pos ?? 0);
  if (o === n) return false;
  return tr.edge === 'pos' ? o === 0 || (o === 2 && n === 1) : o === 1 || (o === 2 && n === 0);
}
const stateOf = (cb, sim) => {
  const all = (sim.clockings ??= new Map());
  return all.get(cb) ?? all.set(cb, { at: -1, sampled: null, pending: [] }).get(cb);
};
// the clocking event: its inputs sampled (their values before it: no process has run since the event's signal changed),
// the drives waiting for it made
function tick(cb, sim) {
  const st = stateOf(cb, sim);
  st.at = sim.now;
  st.sampled = cb.vars.map(v => (v.dir === 'output' ? null : v.sig.val));
  const pending = st.pending;
  st.pending = [];
  for (const [v, val] of pending) drive(sim, v, val);
}
function drive(sim, v, val) {
  const wr = { sig: v.sig, elem: null, lo: 0, w: v.t.w, whole: true };
  if (v.skew > 0) sim.after(wr, val, v.skew, true, null);
  else sim.nba(wr, val);
}

/** cb (a name of the scope's clocking block): its node, for @(cb) and cb.x. */
export const clockingRef = (entry) => ({ k: 'svc', op: 'cbref', cb: entry.cb, cbName: entry.cb.name, t: { kind: 'clocking', w: 0 } });
// a clocking block's node's block: its own, or the one its virtual interface has when it runs (vif.cb.x, part 3)
const cbOf = (n, ctx, what) => n.cb ?? vifClocking(evalE(n.dyn.obj, ctx), n.dyn.name, what);
const indexOf = (n, cb) => n.i ?? cb.vars.findIndex(x => x.name === n.v.name);

/** cb.name of clocking block node h: its variable. */
export function clockingVar(h, name, loc) {
  const vars = h.cb?.vars ?? h.t.vars, v = vars.find(x => x.name === name);
  if (!v) throw new ElabError(`'${name}' is not a signal of clocking block ${h.cbName}`, loc);
  if (!h.cb) return { k: 'svc', op: 'cbvar', dyn: h, cbName: h.cbName, v, t: v.t, name: `${h.cbName}.${name}` };   // (vif.cb.x)
  return { k: 'svc', op: 'cbvar', cb: h.cb, cbName: h.cbName, v, i: h.cb.vars.indexOf(v), t: v.t, name: `${h.cb.name}.${name}` };
}

/** @(cb)'s triggers: its event's. */
export function clockingTriggers(n, edge, loc) {
  if (edge !== 'any') throw new ElabError(`@(${edge === 'pos' ? 'posedge' : 'negedge'} ${n.cbName}): a clocking block is waited on as @(${n.cbName})`, loc);
  return n.cb ? n.cb.triggers : [{ dyn: n, edge, pos: null }];   // (@(vif.cb): when it waits)
}

/** An assignment asg (bound) to a clocking block's variable: its drive, cb.x <= v. */
export function clockingDrive(asg, root, loc) {
  const v = root.v, cb = { name: root.cbName };
  if (v.dir === 'input') throw new ElabError(`'${v.name}' is an input of clocking block ${cb.name}: it is read, not driven`, loc);
  if (!asg.nb) throw new ElabError(`clocking block ${cb.name}'s output '${v.name}' is driven with <= (a synchronous drive), not =`, loc);
  if (asg.target !== root) throw new ElabError(`clocking block ${cb.name}'s output '${v.name}' is driven whole, not a part of it`, loc);
  if (asg.delay) throw new ElabError(`clocking block ${cb.name}'s output '${v.name}': its drive's delay is its skew, or ##n before it`, loc);
  return { k: 'svtask', m: 'cbdrive', node: root, value: asg.value, loc };
}

/** ##n [stmt]: the default clocking block's n cycles. */
export function cyclesNode(E, s, loc, bindStmt) {
  const ent = E.sc.lookup(DEFAULT);
  if (!ent) throw new ElabError('##n waits on the default clocking block: declare one (default clocking cb @(posedge clk); … endclocking)', loc);
  return { k: 'svtask', m: 'cycles', cb: ent.cb, n: bindTo(E, s.n, null, loc), stmt: s.stmt ? bindStmt(E, s.stmt, loc) : null, loc };
}

/** A clocking block's node's value: an input's sample. */
export function evalClocking(n, ctx) {
  if (n.op !== 'cbvar') throw new SimError(`clocking block ${n.cbName} is waited on (@(${n.cbName})), not read`);
  if (n.v.dir === 'output') throw new SimError(`clocking block ${n.cbName}'s output '${n.v.name}' is driven, not read`);
  const cb = cbOf(n, ctx, 'read'), i = indexOf(n, cb);
  const st = ctx.sim && stateOf(cb, ctx.sim);
  return st?.sampled ? st.sampled[i] : cb.vars[i].sig.val;
}

/** cb.x <= v and ##n (execBuiltin's). */
export function* execClocking(s, ctx) {
  if (s.m === 'cbdrive') {
    const cb = cbOf(s.node, ctx, 'driven'), v = cb.vars[indexOf(s.node, cb)], st = stateOf(cb, ctx.sim);
    const val = evalE(s.value, ctx);
    if (st.at === ctx.sim.now) drive(ctx.sim, v, val);   // (at the clocking event: now)
    else st.pending.push([v, val]);
    return;
  }
  const st = stateOf(s.cb, ctx.sim);
  const n = V.toNum(evalE(s.n, ctx));
  if (!(n >= 0)) throw new SimError(`##${n}: a number of cycles, 0 or more`);
  // (##0 at a clocking event: none)
  for (let k = n === 0 && st.at !== ctx.sim.now ? 1 : n; k > 0; k--) yield { triggers: s.cb.triggers };
  if (s.stmt) yield* exec(s.stmt, ctx);
}
