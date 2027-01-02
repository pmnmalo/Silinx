// The own variables of a static Verilog task that keep their value from one call to the next (IEEE 1364-2005, 10.2.3; #11907):
//   task p; reg q; begin if (a) q = d; y = q; end endtask
// Each call is written with variables of its own (synth-stmts.js), given nothing of the call before: q had no latch, nor a register that two
// calls share. One whose value of before a call may read is here a variable of the process instead, the same in all its calls;
// the others, given on every path before they are read, are left as they are.
import { walk } from './bound-walk.js';
import { functionsAsTasks } from './synth-static-calls.js';
import { readBefore } from './synth-latch.js';

const KEPT = new Set(['sig', 't', 'fn', 'val', 'loc', 'triggers']);   // (not gone into, as bound-walk.js)
/** The tree n with f(node) in the place of each node that f gives one for; n itself where nothing changes. */
function mapped(n, f) {
  if (!n || typeof n !== 'object') return n;
  if (Array.isArray(n)) { let out = n; n.forEach((x, k) => { const y = mapped(x, f); if (y !== x) { if (out === n) out = n.slice(); out[k] = y; } }); return out; }
  const to = f(n);
  let out = to ?? n;
  for (const key in n) {
    if (KEPT.has(key) || !n[key] || typeof n[key] !== 'object') continue;
    const y = mapped(n[key], f);
    if (y !== n[key]) { if (out === n) out = { ...n }; out[key] = y; }
  }
  return out;
}

const slots = new WeakMap();   // fn -> the slots of its own variables that a call may read before it assigns them
function keptBy(fn) {
  if (!slots.has(fn)) {
    const own = new Map(), params = new Set(fn.params.map(p => p.i));
    walk(fn.body, x => { if (x.k === 'loc' && x.up == null && !params.has(x.i)) own.set(x.i, x); return true; });
    if (fn.retT && fn.retSlot != null) own.set(fn.retSlot, { k: 'loc', i: fn.retSlot, t: fn.retT, name: fn.name });
    slots.set(fn, own.size ? readBefore(fn, [...own.values()]) : []);
  }
  return slots.get(fn);
}
const tasksIn = body => { const out = []; walk(body, x => { if (x.k === 'task' && x.fn?.body) out.push(x.fn); return true; }); return out; };

/** The processes of a design with such variables as their own, the others as they are. shared(task, variable): one that several processes
 *  call, each of which has its own in the circuit; left: a function's call that keeps nothing (said of synth-static-calls.js). */
export function ownStatics(procs, shared, left) {
  const users = new Map();   // (a task's variable: the first process that has it)
  return procs.map((was) => {
    if (was.mode === 'initial' || was.mode === 'loop' || !was.body) return was;
    const p = functionsAsTasks(was, keptBy, left);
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
        if (!by.has(x.i)) by.set(x.i, p); else if (by.get(x.i) !== null) { by.set(x.i, null); shared(fn, x); }
      }
      return of.get(x.i);
    };
    // (level 1: a call inside the process, whose variables are of level 0, as a VHDL procedure of a process, #182)
    const own = (fn) => {
      if (made.has(fn)) return made.get(fn);
      const copy = { ...fn, level: 1 };
      made.set(fn, copy);
      const kept = new Set(fn.static && !fn.level ? keptBy(fn) : []);
      copy.body = calls(fn.body, x => (x.k === 'loc' && x.up == null && kept.has(x.i) ? { ...x, i: slotOf(fn, x), up: 0 } : null));
      return copy;
    };
    const calls = (body, f = () => null) => mapped(body, x => (x.k === 'task' && x.fn?.body && !x.fn.level ? { ...x, fn: own(x.fn) } : f(x)));
    const body = calls(p.body);
    return { ...p, body, frameInit: () => [...(p.frameInit?.() ?? []), ...inits.map(([fn, i]) => fn.frameInit()[i])] };
  });
}
