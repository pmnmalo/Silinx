// The own variables of a static Verilog task that keep their value from one call to the next (IEEE 1364-2005, 10.2.3; #11907):
//   task p; reg q; begin if (a) q = d; y = q; end endtask
// Each call is written with variables of its own (synth-stmts.js), given nothing of the call before: q had no latch, nor a register that two
// calls share. One whose value of before a call may read is here a variable of the process instead, the same in all its calls;
// the others, given on every path before they are read, are left as they are. An output argument is one of them (#12149): its value is copied to
// the call's own after it.
import { walk } from './bound-walk.js';
import { opposed } from './interp.js';
import { functionsAsTasks } from './synth-static-calls.js';
import { readBefore } from './synth-latch.js';
import { elementOf } from './synth-values.js';

const KEPT = new Set(['sig', 't', 'fn', 'val', 'loc', 'triggers']);   // (not gone into, as bound-walk.js)
/** The tree n with f(node) in the place of each node that f gives one for (one with `whole`: as it is, not gone into); n itself where nothing changes. */
function mapped(n, f) {
  if (!n || typeof n !== 'object') return n;
  if (Array.isArray(n)) { let out = n; n.forEach((x, k) => { const y = mapped(x, f); if (y !== x) { if (out === n) out = n.slice(); out[k] = y; } }); return out; }
  const to = f(n);
  if (to?.whole) return to.whole;
  let out = to ?? n;
  for (const key in n) {
    if (KEPT.has(key) || !n[key] || typeof n[key] !== 'object') continue;
    const y = mapped(n[key], f);
    if (y !== n[key]) { if (out === n) out = { ...n }; out[key] = y; }
  }
  return out;
}

const isMem = t => t?.kind === 'array' && !t.fields;
const along = new WeakMap();   // fn -> its arguments that keep nothing, copied with the others
const slots = new WeakMap();   // fn -> the slots of its own variables that a call may read before it assigns them
function keptBy(fn) {
  if (!slots.has(fn)) {
    const own = new Map(), params = new Set(fn.params.filter(p => fn.retT || p.dir !== 'out').map(p => p.i));
    walk(fn.body, x => { if (x.k === 'loc' && x.up == null && !params.has(x.i)) own.set(x.i, x); return true; });
    if (fn.retT && fn.retSlot != null) own.set(fn.retSlot, { k: 'loc', i: fn.retSlot, t: fn.retT, name: fn.name });
    const kept = own.size ? readBefore(fn, [...own.values()]) : [];
    // (one output kept: the others too, all copied after the call in their order, which is what one variable given to two of them keeps)
    if (fn.params.some(p => kept.includes(p.i))) {
      along.set(fn, new Set(fn.params.filter(p => p.dir !== 'in' && !kept.includes(p.i)).map(p => p.i)));
      kept.push(...along.get(fn));
    }
    slots.set(fn, kept);
  }
  return slots.get(fn);
}
const tasksIn = body => { const out = []; walk(body, x => { if (x.k === 'task' && x.fn?.body) out.push(x.fn); return true; }); return out; };

/** The processes of a design with such variables as their own, the others as they are. shared(task, variable): one that several processes
 *  call, each of which has its own in the circuit; fail: a function's call where it cannot be (synth-static-calls.js). */
export function ownStatics(procs, shared, fail) {
  const users = new Map();   // (a task's variable: the first process that has it)
  return procs.map((was) => {
    if (was.mode === 'initial' || was.mode === 'loop' || !was.body) return was;
    const p = functionsAsTasks(was, keptBy, fail);
    const reached = new Set(), wait = tasksIn(p.body);
    for (let fn; (fn = wait.pop());) if (!reached.has(fn)) { reached.add(fn); wait.push(...tasksIn(fn.body)); }
    if (![...reached].some(fn => fn.static && !fn.level && keptBy(fn).length)) return p;
    const start = p.frameInit?.() ?? [], inits = [], at = new Map(), made = new Map();
    const slotOf = (fn, x) => {   // (by the declaration: a task bound for each constant argument is one)
      const of = at.get(fn.static) ?? at.set(fn.static, new Map()).get(fn.static);
      if (!of.has(x.i)) {
        of.set(x.i, start.length + inits.length);
        inits.push([fn, x.i]);
        const by = users.get(fn.static) ?? users.set(fn.static, new Map()).get(fn.static);
        if (!by.has(x.i)) by.set(x.i, p); else if (by.get(x.i) !== null && !along.get(fn)?.has(x.i)) { by.set(x.i, null); shared(fn, x); }
      }
      return of.get(x.i);
    };
    // (level 1: a call inside the process, whose variables are of level 0, as a VHDL procedure of a process, #182)
    const own = (fn) => {
      if (made.has(fn)) return made.get(fn);
      const copy = { ...fn, level: 1 };
      made.set(fn, copy);
      const kept = new Set(fn.static && !fn.level ? keptBy(fn) : []);
      copy.body = calls(fn.body, x => (x.k === 'loc' && x.up == null && kept.has(x.i) ? { ...x, i: slotOf(fn, x), up: 0 } : null), { up: 0 });
      return copy;
    };
    const calls = (body, f = () => null, up = {}) => mapped(body, x => {
      if (x.k !== 'task' || !x.fn?.body || x.fn.level) return f(x);
      const fn = own(x.fn), kept = new Set(x.fn.static ? keptBy(x.fn) : []), given = x.fn.params.map((q, k) => kept.has(q.i) && x.outTargets?.[k]);
      if (!given.some(Boolean)) return { ...x, fn };
      const as = (n, t) => (isMem(t) && opposed(n.t, t) ? { k: 'turn', a: n, t } : n);   // (an array of the opposite direction, #10271)
      const asg = (target, value, nb) => ({ k: 'asg', target, value: as(value, target.t), nb, delay: null, loc: x.loc }), into = [], from = [];
      given.forEach((to, k) => {
        if (!to) return;
        const q = x.fn.params[k], mine = { k: 'loc', i: slotOf(x.fn, q), t: q.t, name: q.name, ...up }, its = calls(to, f, up);
        // (a row of an array of arrays: element by element)
        const pairs = isMem(q.t) && its.k !== 'sig' && its.k !== 'loc' ? Array.from({ length: q.t.len }, (_, n) => [elementOf(as(its, q.t), n), elementOf(mine, n)]) : [[its, mine]];
        if (q.dir === 'inout') into.push(...pairs.map(([a, b]) => asg(b, a, false)));
        from.push(...pairs.map(([a, b]) => asg(a, b, q.sigNb || false)));
      });
      const without = list => list.map((a, k) => (given[k] ? null : calls(a, f, up)));
      return { whole: { k: 'blk', stmts: [...into, { ...x, fn, args: without(x.args), outTargets: without(x.outTargets) }, ...from], loc: x.loc } };
    });
    const body = calls(p.body);
    return { ...p, body, frameInit: () => [...(p.frameInit?.() ?? []), ...inits.map(([fn, i]) => fn.frameInit()[i])] };
  });
}
