// Silinx HLS: an array read or written in order made a stream, shared by an `axis` port (#1894, core/c-axis.js) and an array
// between two DATAFLOW processes (#2455, core/c-array-fifo.js): its accesses in a function's body, and one made a read() or a
// write(v). A module of its own, which imports none: core/c-pragma.js reaches it. Isomorphic ES module.

/** The accesses of the arrays' elements in fn's body: name -> [{ read, node, stmt, loops, cond }]; `bad` the arrays with
 *  one a stream cannot make (the array named alone, a compound assignment, an assignment inside an expression). */
export function accesses(fn, names) {
  const found = new Map([...names].map((n) => [n, []]));
  const bad = new Set();
  const walk = (x, loops, cond, stmt) => {
    if (Array.isArray(x)) { for (const y of x) walk(y, loops, cond, null); return; }
    if (!x || typeof x !== 'object' || x.kind === 'pragma') return;
    if (x.kind === 'id' && names.has(x.name)) { bad.add(x.name); return; }
    if (x.kind === 'index' && x.e.kind === 'id' && names.has(x.e.name)) {
      found.get(x.e.name).push({ read: true, node: x, loops, cond });
      walk(x.i, loops, cond, null);
      return;
    }
    if (x.kind === 'assign' && x.l.kind === 'index' && x.l.e.kind === 'id' && names.has(x.l.e.name)) {
      const n = x.l.e.name;
      if (x.op !== '=' || !stmt) bad.add(n);
      else found.get(n).push({ read: false, node: x.l, stmt, loops, cond });
      walk(x.l.i, loops, cond, null);
      walk(x.r, loops, cond, null);
      return;
    }
    const inner = ['for', 'while', 'do'].includes(x.kind) ? [...loops, x] : loops;
    const under = cond || ['if', 'switch', 'cond', 'ternary'].includes(x.kind);
    for (const [k, v] of Object.entries(x)) if (k !== 'loc' && k !== 'type' && v && typeof v === 'object') walk(v, inner, under, x.kind === 'expr' && k === 'e' ? x : null);
  };
  walk(fn.body.items, [], false, null);
  return { found, bad };
}

/** An array or a pointer argument, its one access a (accesses' own), made a stream: a read() or a write(v). */
export function asStream(pa, a) {
  const { loc } = a.node;
  const call = (method, args) => ({ kind: 'call', callee: { kind: 'member', e: { kind: 'id', name: pa.name, loc }, name: method, loc }, args, loc });
  if (a.read) { for (const k of Object.keys(a.node)) delete a.node[k]; Object.assign(a.node, call('read', [])); }
  else a.stmt.e = call('write', [a.stmt.e.r]);
  pa.type = { kind: 'stream', of: pa.type.of ?? pa.type.to, name: 'hls::stream', depth: null };
}
