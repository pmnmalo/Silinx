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

export function readsOf(n) {
  const reads = new Set();
  walk(n, x => {
    if ((x.k === 'sig' || x.k === 'edge' || x.k === 'event') && x.sig) reads.add(x.sig);
    if (x.k === 'call' && x.fn && !x.fn._visiting) {   // (guard: recursive functions)
      x.fn._visiting = true;
      try { for (const s of x.fn.reads || collectRW(x.fn.body || { k: 'null' }).reads) reads.add(s); } finally { x.fn._visiting = false; }
    }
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
      if (x.fn && x.fn.body && !x.fn._visiting) {
        x.fn._visiting = true;
        for (const s of collectRW(x.fn.body).writes) writes.add(s);
        x.fn._visiting = false;
      }
      return false;
    }
    if (x.k === 'sys' && (x.name === '$readmemh' || x.name === '$readmemb') && x.args[1]) { visitL(x.args[1]); return false; }
    if ((x.k === 'sig' || x.k === 'edge' || x.k === 'event') && x.sig) reads.add(x.sig);
    if (x.k === 'call' && x.fn && x.fn.body && !x.fn._visiting) {
      x.fn._visiting = true;
      const rw = collectRW(x.fn.body);
      x.fn._visiting = false;
      for (const s of rw.reads) reads.add(s);
    }
  });
  return { reads, writes };
}

export function triggersOfReads(n) {
  if (!n) return [];
  return [...collectRW(n).reads].map(sig => ({ sig, edge: 'any', pos: null }));
}
