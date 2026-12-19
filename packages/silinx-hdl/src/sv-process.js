// Silinx - SystemVerilog's process class (IEEE 1800-2017 9.7, #8665: Accellera's UVM). A process is a thread of the
// simulator (simulator.js's rt: an initial or always procedure, a fork's branch): process::self() gives the running
// one's object, kept on its thread; status() says its state (process::FINISHED, RUNNING, WAITING, SUSPENDED, KILLED);
// kill() ends it and its forks' threads, as disable fork does (the simulator's { kill } request); await() waits for it
// to end; srandom(seed), get_randstate() and set_randstate(s) keep its random state (its own: $urandom's stream stays
// the simulation's). suspend() and resume() are not supported yet. Loaded with the classes (sv-class.js); built in, as
// mailbox and semaphore are (sv-mailbox.js).
import { ElabError, STR } from './elaborate.js';
import { bindExpr } from './elab-expr.js';
import { SimError, evalE } from './interp.js';
import * as V from './values.js';

const INT = { kind: 'integer', w: 32, s: true };
export const PROCESS = { kind: 'class', cls: { name: 'process', builtin: 'process', props: [], statics: new Map(), methods: new Map(), subs: [] }, w: 0 };
// its states (process::state: FINISHED, RUNNING, WAITING, SUSPENDED, KILLED, 9.7)
const STATES = ['FINISHED', 'RUNNING', 'WAITING', 'SUSPENDED', 'KILLED'];

// each method: its arguments (min, max), whether it is a statement (void, or a task: may wait), its value's type
const METHODS = { __proto__: null,
  status: { args: [0, 0], t: INT }, kill: { args: [0, 0], stmt: true }, await: { args: [0, 0], stmt: true, task: true },
  srandom: { args: [1, 1], stmt: true }, get_randstate: { args: [0, 0], t: STR }, set_randstate: { args: [1, 1], stmt: true },
};

/** process::X: a state's constant (process::KILLED), or null. */
export function processConst(name) {
  const k = STATES.indexOf(name.slice('process::'.length));
  return name.startsWith('process::') && k >= 0 ? { kind: 'const', val: V.fromInt(k, 32, true), t: INT } : null;
}

/** process::self() (the running thread's process). */
export function processSelf(args, loc) {
  if (args.length) throw new ElabError('process::self() takes no arguments', loc);
  return { k: 'svc', op: 'pself', t: PROCESS };
}

/** h.m(args) of a process's handle node h: an expression's node (stmt false) or a statement's. */
export function processCall(E, h, m, args, loc, stmt) {
  if (m === 'suspend' || m === 'resume') throw new ElabError(`a process's ${m}() is not supported yet`, loc);
  const spec = METHODS[m];
  if (!spec) throw new ElabError(`process has no method '${m}'`, loc);
  if (args.length < spec.args[0] || args.length > spec.args[1]) throw new ElabError(`process's ${m} takes ${spec.args[1] ? 'one argument' : 'no arguments'}`, loc);
  if (spec.task && !stmt) throw new ElabError(`process's ${m} is a task (it waits): call it as a statement`, loc);
  if (spec.stmt && !stmt) throw new ElabError(`process's ${m} returns nothing: call it as a statement`, loc);
  const node = { obj: h, m, proc: true, loc, ...(args.length ? { arg: bindExpr(E, args[0], m === 'set_randstate' ? STR : INT, loc) } : {}) };
  return stmt ? { k: 'svtask', ...node } : { k: 'svc', op: 'pcall', ...node, t: spec.t };
}

// the process of thread rt: made once, kept on it
const procOf = (rt, ctx) => (rt.proc ??= {
  cls: PROCESS.cls, id: (ctx.sim.objects = (ctx.sim.objects ?? 0) + 1), rt, seed: 0,   // (numbered as sv-class.js's objects)
  sig: { name: 'process', waiters: new Set(), val: V.ZERO, prev: null, evStamp: -1, lastT: undefined, t: { kind: 'logic', w: 1, s: false } },
});
const objectOf = (n, ctx) => {
  const o = evalE(n.obj, ctx);
  if (!o.cls) throw new SimError(`null handle: its ${n.m} called`);
  return o;
};

/** An expression's node: process::self(), status(), get_randstate(). */
export function evalProcess(n, ctx) {
  if (n.op === 'pself') {
    if (!ctx.sim?.curRt) throw new SimError('process::self() is called out of a process');
    return procOf(ctx.sim.curRt, ctx);
  }
  const o = objectOf(n, ctx), rt = o.rt;
  if (n.m === 'get_randstate') return { str: String(o.seed >>> 0) };
  const k = rt.killed ? 4 : rt.done ? 0 : rt === ctx.sim.curRt ? 1 : 2;
  return V.fromInt(k, 32, true);
}

/** A statement's: kill(), await(), srandom(seed), set_randstate(s). */
export function* execProcess(s, ctx) {
  const o = objectOf(s, ctx);
  switch (s.m) {
    case 'srandom': o.seed = V.toNum(evalE(s.arg, ctx)) >>> 0; return;
    case 'set_randstate': {
      const t = evalE(s.arg, ctx).str ?? '';
      if (!/^\d+$/.test(t)) throw new SimError(`set_randstate is given '${t}', not a state get_randstate gave`);
      o.seed = Number(t) >>> 0;
      return;
    }
    case 'kill': {
      if (o.rt.done) return;
      // (from a function, another thread's: ended at once, kill() being a function, UVM's sequencer's in its functions,
      // #9094; its own, or a thread it runs in: the simulator's, a function cannot)
      let up = ctx.sim?.curRt;
      while (up && up !== o.rt) up = up.parent;
      if (ctx.inFn && !up) { ctx.sim.killProcess(o.rt); return; }
      yield { kill: o.rt };
      return;
    }
    default:   // await
      if (o.rt === ctx.sim.curRt) throw new SimError('a process awaits itself: it would wait forever');
      while (!o.rt.done) yield { triggers: [{ sig: o.sig, edge: 'any' }] };
  }
}
