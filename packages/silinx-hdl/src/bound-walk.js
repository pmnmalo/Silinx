// Silinx - a walk through a bound tree (core/elaborate.js's statements and expressions): every node, before the nodes
// in it (not into a signal, a type, a function, a value, a location or triggers), in the same order as a recursive walk
// but with a stack of its own, as an if … elsif chain of thousands of branches nests as deep (#2577); f(node) === false
// skips the nodes in it. skip: the keys not followed, if others (a Set).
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

export function readsOf(n) {
  const reads = new Set();
  walk(n, x => {
    if ((x.k === 'sig' || x.k === 'edge' || x.k === 'event') && x.sig) reads.add(x.sig);
    if (x.k === 'call' && x.fn) for (const s of x.fn.reads || fnRW(x.fn).reads) reads.add(s);
  });
  return reads;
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

export function collectRW(body) {
  const reads = new Set(), writes = new Set();
  const visitL = L => {
    if (L.k === 'cat') { L.parts.forEach(visitL); return; }
    let x = L;
    while (x.base) {
      for (const key of ['index', 'left', 'right', 'start']) if (x[key]) for (const s of readsOf(x[key])) reads.add(s);
      x = x.base;
    }
    if (x.k === 'sig') writes.add(x.sig);
  };
  walk(body, x => {
    if (x.k === 'asg') {
      visitL(x.target);
      for (const s of readsOf(x.value)) reads.add(s);
      if (x.delay) for (const s of readsOf(x.delay)) reads.add(s);
      return false;
    }
    if (x.k === 'task') {
      x.args.forEach(a => { if (a) for (const s of readsOf(a)) reads.add(s); });
      x.sigReads?.forEach(a => { for (const s of readsOf(a)) reads.add(s); });
      x.outTargets.forEach(L => { if (L) visitL(L); });
      // signals the procedure assigns itself (signal parameters, outer signals)
      if (x.fn) for (const s of fnRW(x.fn).writes) writes.add(s);
      return false;
    }
    if (x.k === 'sys' && (x.name === '$readmemh' || x.name === '$readmemb') && x.args[1]) { visitL(x.args[1]); return false; }
    if ((x.k === 'sig' || x.k === 'edge' || x.k === 'event') && x.sig) reads.add(x.sig);
    if (x.k === 'call' && x.fn) for (const s of fnRW(x.fn).reads) reads.add(s);
  });
  return { reads, writes };
}

/** The signals read by the procedures that a statement calls, and by those that they or its functions call (#10963). */
function readsInCalls(n) {
  const reads = new Set(), seen = new Set(), bodies = [n];
  while (bodies.length) walk(bodies.pop(), x => {
    if ((x.k !== 'task' && x.k !== 'call') || !x.fn?.body || seen.has(x.fn)) return;
    seen.add(x.fn);
    bodies.push(x.fn.body);
    for (const s of collectRW(x.fn.body).reads) reads.add(s);
  });
  return reads;
}

// calls: what the procedures it calls read in their own bodies too, as VHDL's process (all) does (IEEE 1076-2008, 11.3; not Verilog's @*)
export function triggersOfReads(n, { calls = false } = {}) {
  if (!n) return [];
  return [...new Set([...collectRW(n).reads, ...(calls ? readsInCalls(n) : [])])].map(sig => ({ sig, edge: 'any', pos: null }));
}
