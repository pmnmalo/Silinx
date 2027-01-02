// The static Verilog functions that keep something from one call to the next (IEEE 1364-2005, 10.4; #12099): a variable of their own, or their result,
// that some path leaves as it was:
//   function f; input g, x; begin if (g) f = x; end endfunction
// A function is written to Yosys as one, whose variables start anew at each call. A call of one that keeps something is here a task's, before the
// statement that its value is in, where the simulator evaluates it (the right side of && and ||, a side of ?: under its condition), its
// result in a variable of the block; synth-static.js then makes what the task keeps the block's. Where that cannot be (synth-static-left.js) the call
// stays a function's, which keeps nothing, with a warning.
import * as V from './values.js';
import { collectRW, walk } from './bound-walk.js';
import { evalE, newBudget } from './interp.js';
import { countsByValue, isCall, leftIn } from './synth-static-left.js';

const APART = new Set(['sig', 't', 'fn', 'val', 'loc', 'triggers']);
const callsIn = body => { const out = []; walk(body, x => { if (isCall(x)) out.push(x); return true; }); return out; };
/** Every subprogram that the body calls, or that those call. */
function reachedBy(body) {
  const reached = new Set(), wait = callsIn(body).map(c => c.fn);
  for (let fn; (fn = wait.pop());) if (!reached.has(fn)) { reached.add(fn); wait.push(...callsIn(fn.body).map(c => c.fn)); }
  return reached;
}

/** Whether the call c gives a known value whatever the calls before it left: of constants alone, nothing read outside it. */
function isKnown(c) {
  if (c.outTargets || !c.args.every(a => a?.k === 'c' && a.val.v !== undefined)) return false;
  const { reads, writes } = collectRW(c.fn.body);
  if (reads.size || writes.size) return false;
  try { const v = evalE(c, { frame: [], sim: null, depth: 0, budget: newBudget() }); return v?.v !== undefined && !v.x; } catch { return false; }
}

/** said of each call left in the body, and in what its other calls reach, of a function of first, or of one that calls it. */
function tellLeft(body, left, first, said) {
  const seen = new Set(), wait = [body];
  for (let at; (at = wait.pop());) {
    let s = null;
    walk(at, x => {
      if (x.loc) s = x;   // (the statement that the call is in)
      if (!isCall(x)) return true;
      if (!left.has(x)) { if (!seen.has(x.fn)) { seen.add(x.fn); wait.push(x.fn.body); } return true; }
      const fn = first.has(x.fn) ? x.fn : [...reachedBy(x.fn.body)].find(f => first.has(f));
      const { how, at: of } = left.get(x);
      if (fn) said(fn, fn === x.fn ? how : 'paths', of ?? s);
      return true;
    });
  }
}

/** The process p with the calls of such functions as tasks'; p itself with none. keeps(fn): the slots it keeps;
 *  said(fn, how, statement): a call of fn left as it is, how as leftIn has it. */
export function functionsAsTasks(p, keeps, said) {
  const reached = reachedBy(p.body);
  // (one only called with constants, for a value known: left to be worked out)
  const asked = new Set([p.body, ...[...reached].map(fn => fn.body)].flatMap(callsIn).filter(c => !isKnown(c)).map(c => c.fn));
  const first = new Set([...reached].filter(fn => fn.retT && fn.static && !fn.level && asked.has(fn) && keeps(fn).length));
  if (!first.size) return p;
  const once = f => { const known = new Map(); return fn => known.get(fn) ?? known.set(fn, f(fn)).get(fn); };
  const recursive = once(fn => reachedBy(fn.body).has(fn)), counts = once(fn => countsByValue(fn.body));
  const counted = once(fn => counts(fn) || [...reachedBy(fn.body)].some(counts));
  const left = new Map();
  for (const body of [p.body, ...[...reached].map(fn => fn.body)]) for (const [c, as] of leftIn(body, recursive, counted)) left.set(c, as);
  const reaches = once(fn => first.has(fn) || callsIn(fn.body).some(c => !left.has(c) && reaches(c.fn)));   // (one whose call is not left)
  const has = n => { let yes = false; walk(n, x => { if (isCall(x) && !left.has(x) && reaches(x.fn)) yes = true; return !yes; }); return yes; };
  tellLeft(p.body, left, first, said);
  if (!has(p.body)) return p;
  const made = new Map();

  // the statements of one body: own, its new variables' types and starts, from the slot `from`
  const writer = (from, own, out = null) => {
    const blk = (stmts, loc) => (stmts.length === 1 ? stmts[0] : { k: 'blk', stmts, loc });
    const set = (target, value, loc) => ({ k: 'asg', target, value, nb: false, delay: null, loc });
    const value = (n, pre) => {
      if (!n || typeof n !== 'object' || !has(n)) return n;
      if (Array.isArray(n)) return n.map(x => value(x, pre));
      if (n.k === 'call' && !left.has(n) && reaches(n.fn)) {
        const args = n.args.map(a => value(a, pre)), t = n.fn.retT, fn = taskOf(n.fn);
        const to = { k: 'loc', i: from + own.length, t, name: n.fn.name };
        own.push(n.fn.frameInit()[n.fn.retSlot] ?? V.allX(t.w));
        pre.push({ k: 'task', fn, args: [...args, null], outTargets: [...args.map(() => null), to], loc: n.loc });
        return to;
      }
      // (its value where it is not called: none, no latch of it)
      const under = (c, then, el) => {
        if (!then.length && !el.length) return;
        const given = [];
        for (const s of [...then, ...el]) walk(s, x => { if (x.k === 'task') for (const L of x.outTargets ?? []) if (L?.k === 'loc' && L.i >= from) given.push(L); return true; });
        pre.push(...given.map(L => set(L, { k: 'c', val: V.allX(L.t.w, !!L.t.s), t: L.t }, n.loc)));
        pre.push({ k: 'if', c, then: { k: 'blk', stmts: then }, else: el.length ? { k: 'blk', stmts: el } : null, loc: n.loc });
      };
      if (n.k === 'bin' && (n.o === '&&' || n.o === '||')) {
        const a = value(n.a, pre), late = [], b = value(n.b, late);
        under(a, n.o === '&&' ? late : [], n.o === '||' ? late : []);
        return { ...n, a, b };
      }
      if (n.k === 'cond') {
        const c = value(n.c, pre), yes = [], no = [], a = value(n.a, yes), b = value(n.b, no);
        under(c, yes, no);
        return { ...n, c, a, b };
      }
      const copy = { ...n };
      for (const key in n) if (!APART.has(key)) copy[key] = value(n[key], pre);
      return copy;
    };
    const stmt = s => {
      if (!s || (!has(s) && !(out && s.k !== 'asg'))) return s;
      const pre = [], done = x => (pre.length ? blk([...pre, x], s.loc) : x);
      switch (s.k) {
        case 'blk': { const stmts = s.stmts.map(stmt); return stmts.every((x, k) => x === s.stmts[k]) ? s : { ...s, stmts }; }
        case 'asg': { const v = value(s.value, pre); return done({ ...s, value: v, target: value(s.target, pre) }); }
        case 'if': { const c = value(s.c, pre); return done({ ...s, c, then: stmt(s.then), else: stmt(s.else) }); }
        case 'case': {
          const sel = value(s.sel, pre);
          return done({ ...s, sel, items: s.items.map(it => ({ ...it, body: stmt(it.body) })), def: stmt(s.def) });
        }
        case 'for': {
          const init = s.init && { ...s.init, value: value(s.init.value, pre) };
          return done({ ...s, init, body: stmt(s.body) });
        }
        case 'task': {
          const args = s.args.map(a => value(a, pre));
          return done({ ...s, args, fn: !left.has(s) && reaches(s.fn) ? taskOf(s.fn) : s.fn });
        }
        case 'ret': {
          if (!s.value || !out) return s;
          const v = value(s.value, pre);
          return blk([...pre, set(out, v, s.loc), { ...s, value: null }], s.loc);
        }
        case 'assert': return done({ ...s, c: value(s.c, pre) });
        default: return s;
      }
    };
    return stmt;
  };

  function taskOf(fn) {
    if (made.has(fn)) return made.get(fn);
    const start = fn.frameInit?.() ?? [], own = [];
    const q = fn.retT ? { i: start.length, t: fn.retT, dir: 'out', name: fn.name } : null, out = q && { k: 'loc', i: q.i, t: q.t, name: q.name };
    if (q) own.push(start[fn.retSlot] ?? V.allX(q.t.w));
    const stmt = writer(start.length, own, out), body = stmt(fn.body);
    // (one that returns early: what it does not keep starts at no value, for Yosys to see no latch of it on that path)
    const kept = new Set(first.has(fn) ? keeps(fn) : []), gives = new Map();
    let early = false;
    walk(fn.body, x => { if (x.k === 'ret') early = true; if (x.k === 'asg' && x.target.k === 'loc' && x.target.up == null) gives.set(x.target.i, x.target); return true; });
    const starts = L => start[L.i]?.v !== undefined && start[L.i].x !== (1n << BigInt(start[L.i].w)) - 1n;
    const free = L => !kept.has(L.i) && L.t.w > 0 && L.t.kind !== 'array' && !fn.params.some(x => x.i === L.i) && !starts(L);
    const none = !q || !early ? [] : [...gives.values()].filter(free)
      .map(L => ({ k: 'asg', target: L, value: { k: 'c', val: V.allX(L.t.w, !!L.t.s), t: L.t }, nb: false, delay: null, loc: fn.loc }));
    const last = q && fn.retSlot != null ? [{ k: 'asg', target: out, value: { k: 'loc', i: fn.retSlot, t: fn.retT, name: fn.name }, nb: false, delay: null, loc: fn.loc }] : [];
    const task = { ...fn, task: true, was: fn.retT ? 'function' : fn.was, params: q ? [...fn.params, q] : fn.params, retSlot: null, retT: null,
      body: { k: 'blk', stmts: [...none, body, ...last], loc: fn.loc }, frameInit: () => [...(fn.frameInit?.() ?? []), ...own] };
    made.set(fn, task);
    return task;
  }

  const start = p.frameInit?.() ?? [], own = [], body = writer(start.length, own)(p.body);
  return { ...p, body, frameInit: () => [...(p.frameInit?.() ?? []), ...own] };
}
