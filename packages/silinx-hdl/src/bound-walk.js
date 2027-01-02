// Silinx - a walk through a bound tree (core/elaborate.js's statements and expressions): every node, before the nodes
// in it (not into a signal, a type, a function, a value, a location or triggers), in the same order as a recursive walk
// but with a stack of its own, as an if … elsif chain of thousands of branches nests as deep (#2577); f(node) === false
// skips the nodes in it. skip: the keys not followed, if others (a Set).
import * as V from './values.js';

export function walk(n, f, skip = null) {
  const stack = [n];
  while (stack.length) {
    const x = stack.pop();
    if (!x || typeof x !== 'object') continue;
    if (Array.isArray(x)) { for (let i = x.length - 1; i >= 0; i--) stack.push(x[i]); continue; }
    if (f(x) === false) continue;
    const at = stack.length;
    for (const key in x) {
      if (skip ? skip.has(key) : key === 'sig' || key === 't' || key === 'fn' || key === 'val' || key === 'loc' || key === 'triggers') continue;
      const v = x[key];
      if (v && typeof v === 'object') stack.push(v);
    }
    for (let i = at, j = stack.length - 1; i < j; i++, j--) [stack[i], stack[j]] = [stack[j], stack[i]];
  }
}

// ---------------------------------------------------------------- read/write analysis (from core/elaborate.js, #8665)

// a function's or a task's reads and writes, kept once known: UVM's calls reach the same functions by many paths (#8665).
// Mutually recursive ones (as Tarjan's components: a call of one being walked is cut, low its depth) reach the same
// functions, so share their first's result; the others' until it is known (pend), their partial ones reused meanwhile.
let depth = 0, low = Infinity;
const NO_RW = { reads: new Set(), writes: new Set() }, pend = [];
function fnRW(fn) {
  if (fn._rw) return fn._rw;
  if (fn._visiting || fn._part) return (low = Math.min(low, fn._visiting ? fn._depth : fn._low), fn._part ?? NO_RW);
  if (!fn.body) return NO_RW;
  const outer = low, mark = pend.length;
  fn._visiting = true; fn._depth = depth++; low = Infinity;
  try { fn._part = collectRW(fn.body); } finally { fn._visiting = false; depth--; }
  if (low < fn._depth) { fn._low = low; pend.push(fn); low = Math.min(outer, low); return fn._part; }
  for (const f of [fn, ...pend.splice(mark)]) { f._rw = fn._part; f._part = null; }
  low = outer;
  return fn._rw;
}

export function readsOf(n, but = null) {   // (but: a signal that a function gives a value first is not one it reads, #11183)
  const reads = new Set();
  walk(n, x => {
    if ((x.k === 'sig' || x.k === 'edge' || x.k === 'event') && x.sig) reads.add(x.sig);
    if (x.k === 'call' && x.fn) for (const s of x.fn.reads || fnRW(x.fn).reads) if (s !== but || !givenFirst(x.fn, but)) reads.add(s);
  });
  return reads;
}

/** The signal that n is a fixed part of (an array's element, a record's field, a bit or a slice, at constant bounds), or null. */
export function partOf(n) {
  const known = x => x?.k === 'c' && !x.val.x;
  let x = n;
  for (; x && x.k !== 'sig'; x = x.base) {
    if (x.k === 'elem' ? !known(x.index) || x.base.t.kind !== 'array' || x.base.t.dyn : x.k === 'bit' ? !known(x.index) : x.k === 'pslice' ? !known(x.start) : x.k === 'dslice' ? !known(x.left) || !known(x.right) || x.dyn : x.k !== 'slice' && x.k !== 'aslice') return null;
  }
  return x?.sig ?? null;
}
// x'event / rising_edge(x) operand: a signal, one bit of a vector signal (constant index), or a part of one, a record's field or an
// array's element, its value read before and after the signal's event (split, #11310)
const posOf = (t, i) => (t.desc ? i - t.right : t.right - i);
export function edgeOperand(node) {
  if (node && node.k === 'sig') return { sig: node.sig };
  if (node && node.k === 'bit' && node.base.k === 'sig' && node.index.k === 'c') return { sig: node.base.sig, bit: posOf(node.base.t, V.toNum(node.index.val)) };
  // an element of a non-static index (a loop's parameter: falling_edge(an(d)), #6784): its bit found when evaluated
  if (node && node.k === 'bit' && node.base.k === 'sig') return { sig: node.base.sig, index: node.index, ixt: node.base.t };
  let root = node;
  while (root?.base) root = root.base;
  if (root?.k !== 'sig' || node === root) return null;
  root.sig.split = true;
  return { sig: root.sig, part: node };
}

// the signal of S'last_value, S'last_event and S'stable(T), or the part of one, whose own events the simulator keeps (watch, #11310)
export function watched(node) {
  const sig = partOf(node);
  if (node.k === 'sig') return { sig };
  const watch = { part: node, prev: null, lastT: undefined, evStamp: -1 };
  sig.split = true;
  (sig.watches ??= []).push(watch);
  return { sig, watch };
}

/** The triggers of the expression or the statement n, each for the parts of its signal that n reads, and that what it calls reads, not for
 *  the others' changes (#11318): of, the part; split, of a signal: its value before a write is read, a new array at each. */
export function partTriggers(triggers, n) {
  const parts = new Map();   // (a signal -> its parts, or null: read whole, or at an index that changes)
  const seen = new Set(), todo = [n];
  const visit = x => {
    if (x.k === 'asg' || x.k === 'task') {   // (what it writes is not read, but the indices of its target are)
      todo.push(x.value, x.delay, x.args, x.sigReads);
      for (const L of x.k === 'asg' ? [x.target] : x.outTargets ?? []) for (const p of L?.k === 'cat' ? L.parts : [L]) for (let b = p; b; b = b.base) todo.push(b.index, b.left, b.right, b.start);
    }
    // (a procedure's reads part by part; a function's whole, its signals known already)
    if (x.k === 'task') { if (x.fn?.body && !seen.has(x.fn)) { seen.add(x.fn); todo.push(x.fn.body); } } else if (x.fn) for (const s of fnRW(x.fn).reads) parts.set(s, null);
    if (x.k === 'asg' || x.k === 'task') return false;
    if (!x.sig && !x.base) return true;
    const sig = x.sig ?? partOf(x);
    if (!sig) return true;
    if (x.sig) parts.set(sig, null); else if (parts.get(sig) !== null) parts.set(sig, [...(parts.get(sig) ?? []), x]);
    return !!x.sig;
  };
  while (todo.length) walk(todo.pop(), visit);
  return triggers.flatMap(t => {
    if (t.edge !== 'any' || t.pos != null || !parts.get(t.sig)) return [t];
    t.sig.split = true;
    return parts.get(t.sig).map(of => ({ ...t, of }));
  });
}

export function writesOfL(L) {
  const w = new Set();
  const root = L => {
    if (L.k === 'cat') { L.parts.forEach(root); return; }
    while (L.base) L = L.base;
    if (L.k === 'sig') w.add(L.sig);
  };
  root(L);
  return w;
}

// loopOf: a signal whose reads in the loops `for (it = …)`, and in the functions that give it a value first, are left out
export function collectRW(body, loopOf = null) {
  const reads = new Set(), writes = new Set();
  const visitL = L => {
    if (L.k === 'cat') { L.parts.forEach(visitL); return; }
    let x = L;
    while (x.base) {
      for (const key of ['index', 'left', 'right', 'start', 'inRange']) if (x[key]) for (const s of readsOf(x[key], loopOf)) reads.add(s);
      x = x.base;
    }
    if (x.k === 'sig') writes.add(x.sig);
  };
  walk(body, x => {
    if (loopOf && x.k === 'for' && startOf(x, loopOf)) {
      for (const s of readsOf(startOf(x, loopOf).value, loopOf)) reads.add(s);
      return false;
    }
    if (x.k === 'asg') {
      visitL(x.target);
      for (const s of readsOf(x.value, loopOf)) reads.add(s);
      if (x.delay) for (const s of readsOf(x.delay, loopOf)) reads.add(s);
      return false;
    }
    if (x.k === 'task') {
      x.args.forEach(a => { if (a) for (const s of readsOf(a, loopOf)) reads.add(s); });
      x.sigReads?.forEach(a => { for (const s of readsOf(a, loopOf)) reads.add(s); });
      x.outTargets.forEach(L => { if (L) visitL(L); });
      // signals the procedure assigns itself (signal parameters, outer signals)
      if (x.fn) for (const s of fnRW(x.fn).writes) writes.add(s);
      return false;
    }
    if (x.k === 'sys' && (x.name === '$readmemh' || x.name === '$readmemb') && x.args[1]) { visitL(x.args[1]); return false; }
    if ((x.k === 'sig' || x.k === 'edge' || x.k === 'event') && x.sig) reads.add(x.sig);
    if (x.k === 'call' && x.fn) for (const s of fnRW(x.fn).reads) if (s !== loopOf || !givenFirst(x.fn, loopOf)) reads.add(s);
  });
  return { reads, writes };
}

// The assignment that starts the loop x's variable, the signal sig (for (sig = …; …)), or undefined
const startsOf = x => (x.init?.k === 'blk' ? x.init.stmts : [x.init]).filter(a => a?.k === 'asg' && a.target.k === 'sig');
const startOf = (x, sig) => startsOf(x).find(a => a.target.sig === sig);

/** What Verilog's @* of the statement n waits for: the signals it reads, but a loop's own variable, which each run gives its values
 *  (#11170, as Icarus Verilog and Verilator do: two blocks whose loops share an integer would wake each other for ever),
 *  in a function that it calls too (#11183). */
export function triggersOfStar(n) {
  const vars = new Set();
  if (n) walk(n, x => { if (x.k === 'for') for (const a of startsOf(x)) vars.add(a.target.sig); if (x.k === 'call' && x.fn?.body) for (const v of writtenBy(x.fn)) vars.add(v); });
  return triggersOfReads(n).filter(t => !vars.has(t.sig) || collectRW(n, t.sig).reads.has(t.sig));
}

/** What SystemVerilog's always_comb and always_latch of the statement n wait for (#11908; IEEE 1800-2017, 9.2.2.2.1): what @* does, and the
 *  signals that the functions it calls read, by those that they call too, not what a task it calls reads. Of these, one that the block, or
 *  they, give a value whole with = is left out: two blocks whose functions share an integer would wake each other for ever (#11170). */
export function triggersOfComb(n) {
  const star = triggersOfStar(n), known = new Set(collectRW(n).reads), more = new Set(), own = new Set(), seen = new Set(), bodies = [n];
  const writes = L => { if (L?.k === 'cat') L.parts.forEach(writes); else if (L?.k === 'sig') own.add(L.sig); };
  while (bodies.length) walk(bodies.pop(), x => {
    if (x.k === 'asg' && !x.nb) writes(x.target);
    if (x.k === 'task') x.outTargets.forEach(writes);
    if ((x.k !== 'task' && x.k !== 'call') || !x.fn?.body || x.fn.task || seen.has(x.fn)) return;
    seen.add(x.fn);
    bodies.push(x.fn.body);
    for (const s of collectRW(x.fn.body).reads) if (!known.has(s)) more.add(s);
  });
  return [...star, ...[...more].filter(s => !own.has(s)).map(sig => ({ sig, edge: 'any', pos: null }))];
}

/** What only the subprograms that a Verilog block with no trigger calls read, and the block and they do not write (#11908): such a block
 *  waits for nothing. [{ name: the subprogram that the block calls, reads: the signals }] */
export function unseenReads(n) {
  const written = new Set(collectRW(n).writes), calls = new Map();
  walk(n, x => { if ((x.k === 'task' || x.k === 'call') && x.fn?.body) { calls.set(x.fn, x.fn.name); for (const s of writtenBy(x.fn)) written.add(s); } });
  return [...calls].map(([fn, name]) => ({ name, reads: [...new Set([...collectRW(fn.body).reads, ...readsInCalls(fn.body)])].filter(s => !written.has(s)) })).filter(c => c.reads.length);
}

/** The signals read by the procedures that a statement calls, and by those that they or its functions call (#10963). */
function readsInCalls(n) {
  return new Set(calledBodies(n).flatMap(b => [...collectRW(b).reads]));
}

/** The bodies of the procedures, tasks and functions that the statement n calls, and of those that they call: each once (#11913). */
export function calledBodies(n) {
  const seen = new Set(), bodies = [n];
  for (const b of bodies) walk(b, x => {   // (the list grows while it is walked)
    if ((x.k !== 'task' && x.k !== 'call') || !x.fn?.body || seen.has(x.fn)) return;
    seen.add(x.fn);
    bodies.push(x.fn.body);
  });
  return bodies.slice(1);
}

// calls: what the procedures it calls read in their own bodies too, as VHDL's process (all) does (IEEE 1076-2008, 11.3; not Verilog's @*)
export function triggersOfReads(n, { calls = false } = {}) {
  if (!n) return [];
  return [...new Set([...collectRW(n).reads, ...(calls ? readsInCalls(n) : [])])].map(sig => ({ sig, edge: 'any', pos: null }));
}

// What the function or the task fn writes, by those that it calls too, a function in an expression among them (#11324)
const written = new WeakMap();
function writtenBy(fn) {
  if (written.has(fn)) return written.get(fn);
  const out = new Set(), seen = new Set([fn]);
  for (const f of seen) {   // (the set grows while it is walked)
    if (!f.body) continue;
    for (const s of collectRW(f.body).writes) out.add(s);
    walk(f.body, x => { if (x.fn) seen.add(x.fn); });
  }
  if (fn.body) written.set(fn, out);
  return out;
}

// Whether each run of the process p gives the variable sig a value, all of it and at once, before anything else of it: what it holds
// from another process, or from an earlier run, is never seen. false: not so, or not known (a wait). A task or a function that it calls
// uses the variable unless it too gives it its value first (#11324; own: a function -> whether it does, false while it is looked at)
function givenFirst(p, sig, own = new Map()) {
  const gives = fn => {
    if (!own.has(fn)) { own.set(fn, false); own.set(fn, givenFirst(fn, sig, own)); }
    return own.get(fn);
  };
  const uses = n => { let u = false; if (n) walk(n, x => { if (x.sig === sig || (x.fn && (fnRW(x.fn).reads.has(sig) || writtenBy(x.fn).has(sig)) && !gives(x.fn))) u = true; return !u; }); return u; };
  let ok = true, jumps = false;
  walk(p.body, x => {
    if (['event', 'delay', 'wait', 'fork'].includes(x.k) || (x.k === 'asg' && !x.nb && (x.delay || x.intra)) || (x.fn && uses({ k: 'call', fn: x.fn }))) ok = false;
    if (['exit', 'next', 'ret', 'disable'].includes(x.k)) jumps = true;
    return ok;
  });
  const see = n => { if (uses(n)) ok = false; };
  // (a function has a variable of its own in the hardware, not its caller's: after a call of one that writes sig, sig has no value yet)
  const calls = (n, seen = new Set()) => { let c = false; if (n) walk(n, x => { if (x.fn && !seen.has(x.fn) && writtenBy(x.fn).has(sig) && (x.k === 'call' || calls(x.fn.body, seen.add(x.fn)))) c = true; return !c; }); return c; };
  const apart = calls(p.body);
  const lost = s => apart && calls(s);
  const names = (n, seen = new Set()) => { let u = false; if (n) walk(n, x => { if (x.sig === sig || (x.k === 'task' && x.fn && !seen.has(x.fn) && names(x.fn.body, seen.add(x.fn)))) u = true; return !u; }); return u; };
  // (whether sig has its value after s, given that it has none yet before it)
  const run = s => {
    if (!s || !ok) return false;
    switch (s.k) {
      case 'blk': {
        let given = false;
        for (const x of s.stmts) {
          if (given && !lost(x)) continue;
          given = run(x);
          if (given && !apart) return true;
          if (!given && jumps) { see(s); return false; }
        }
        return given;
      }
      case 'asg':
        see(s.value);
        if (s.target.k === 'sig' && s.target.sig === sig && !s.nb) return true;
        see(s.target);
        return false;
      case 'if': {   // (a chain of thousands of branches, #2577)
        let every = true;
        for (; s?.k === 'if'; s = s.else) { see(s.c); if (!run(s.then)) every = false; }
        return run(s) && every;
      }
      case 'case': {
        see(s.sel);
        for (const it of s.items) see(it.choices);
        const each = s.items.map(it => run(it.body));
        return run(s.def) && each.every(Boolean);
      }
      case 'for': if (lost(s)) { if (names(s)) ok = false; return false; } if (run(s.init)) return true; see(s.cond); run(s.body); see(s.step); return false;   // (some turns, or none)
      default: see(s); return false;
    }
  };
  run(p.body);
  return ok;
}

/** Verilog's variables that several processes share by name alone (#11183: one `integer i` for the loops of a module's blocks): each of
 *  them that uses one gives it its value first, so each has one of its own in the hardware, as XST builds it. sig -> the processes that
 *  write it, by a task or a function too. procs: the design's; ports: the signals of its ports. */
export function ownVariables(procs, ports) {
  const by = new Map(), out = new Map();
  const listed = new Set();   // (one that a block waits for: in simulation the blocks wake each other, #11170)
  const calls = new Map();   // (a process -> what it writes, by the functions that it calls too, #11324)
  for (const p of procs) {
    for (const t of p.triggers || []) listed.add(t.sig);
    if (p.kind === 'process' && p.inst?.lang !== 'vhdl') {
      const w = new Set(p.writes || []);
      walk(p.body, x => { if (x.fn) for (const s of writtenBy(x.fn)) w.add(s); });
      calls.set(p, w);
    }
    if (p.kind === 'process' && p.inst?.lang !== 'vhdl' && p.mode !== 'initial' && p.mode !== 'loop') for (const s of calls.get(p)) by.set(s, [...(by.get(s) || []), p]);
  }
  for (const [sig, ps] of by) {
    if (ps.length < 2 || sig.wired || listed.has(sig) || ports.has(sig) || !['logic', 'int'].includes(sig.t?.kind)) continue;
    if (procs.every(p => !(p.reads?.has(sig) || (calls.get(p) ?? p.writes)?.has(sig)) || (p.kind === 'process' && givenFirst(p, sig)))) out.set(sig, ps);
  }
  return out;
}
