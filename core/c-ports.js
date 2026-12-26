// Silinx HLS (#2247): a two-port memory's accesses in a pipeline shared between its ports. The C's order gives every access the
// first port (core/c-mem.js), but one known to go with the one before it; the copies of an unrolled loop, each at the counter
// stepped once more, all had the first. Isomorphic ES module: no DOM and no Node APIs.
//
//   sharedPorts(ops, twoPorts) -> each access's port, the accesses of a two-port memory one port then the other, or null when
//     none of its ports would be accessed less (ops: the accesses in the C's order, { mem }, `a` or `a#1`; twoPorts(name))
//   indexParts(g, index) -> the index as a variable and a constant
//   neverSame(g) -> (a, b) => whether two indexes of an iteration are proved never the same: one variable and two constants

const nameOf = (key) => key.replace(/#1$/, '');

export function sharedPorts(ops, twoPorts) {
  const count = new Map(), turn = new Map();
  for (const { mem } of ops) count.set(mem, (count.get(mem) || 0) + 1);
  const crowded = (m) => { const a = count.get(m) || 0, b = count.get(`${m}#1`) || 0; return Math.max(a, b) > Math.ceil((a + b) / 2); };
  let any = false;
  const ports = ops.map(({ mem, stream }) => {
    const m = nameOf(mem);
    if (stream || !twoPorts(m) || !crowded(m)) return mem;
    any = true;
    const k = turn.get(m) || 0;
    turn.set(m, k + 1);
    return k % 2 ? `${m}#1` : m;
  });
  return any ? ports : null;
}

/** An index as { base: its node, or null, k: a constant, w }, right modulo 2 ** w: w the narrowest it was on the way, whatever is
 *  cut or extended. */
export function indexParts(g, id) {
  let k = 0n, w = Infinity;
  for (;;) {
    const n = g.get(id), at = (j) => g.get(n.args[j]);
    w = Math.min(w, n.w);
    if (n.op === 'const') return { base: null, k: k + BigInt(n.k), w };
    if (n.op === 'ext') id = n.args[0];
    else if ((n.op === 'add' || n.op === 'sub') && at(1).op === 'const') { k += (n.op === 'add' ? 1n : -1n) * BigInt(at(1).k); id = n.args[0]; }
    else if (n.op === 'add' && at(0).op === 'const') { k += BigInt(at(0).k); id = n.args[1]; }
    else return { base: id, k, w };
  }
}

export function neverSame(g) {
  return (a, b) => {
    const x = indexParts(g, a), y = indexParts(g, b), w = Math.min(x.w, y.w);
    return x.base === y.base && (x.k - y.k) % (1n << BigInt(w)) !== 0n;
  };
}
