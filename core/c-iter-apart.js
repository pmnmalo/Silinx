// Silinx HLS (#9794): the iterations of a pipeline that may reach the same element of a memory through one index. An index
// proved to move by a constant at every iteration (i, 2 * i + n, i * 16 + 3) reaches an element once; any other, a variable the
// loop does not change (h[n]), a value read (h[d[i]]), a counter set back on a condition, may reach it again at the very next
// iteration, whose read must then come after this one's write. Isomorphic ES module: no DOM and no Node APIs.
//
//   iterationsApart({ g, updates, varying, trip }) -> (node) => the least number of iterations after which the index `node` may be
//     the same again: 1, not proved; Infinity, never
//       updates: [[register's node, its next value's]]; varying: the nodes whose value is an iteration's own (a memory's or a
//       stream's read, a variable of the body); trip: the loop's iterations, or null

const WIDE = 32;   // (from it on, no counter comes back to a value while an iteration is in flight)
const MAX_DEPTH = 200;

export function iterationsApart({ g, updates, varying = new Set(), trip = null }) {
  const next = new Map(updates), steps = new Map();
  // (the iterations until x * d is 0 again in w bits)
  const period = (x, w) => { if (w >= WIDE) return Infinity; let p = 2 ** w; for (let v = Math.abs(x); p > 1 && v % 2 === 0; v /= 2) p /= 2; return p; };
  /** The node's value as { by: what it moves by an iteration, c: its constant's value or null, apart }, else null; `self`: a
   *  register taken as an unknown of its own, its coefficient in `of`. */
  const linear = (id, self = null, depth = 0) => {
    if (varying.has(id) || depth > MAX_DEPTH) return null;
    const n = g.get(id);
    if (self !== null && n.op !== 'const' && n.w < g.get(self).w) return null;   // (the variable cut on the way: it comes back)
    const made = (by, of, c = null, apart = Infinity) => ({ by, of, c, apart: by ? Math.min(apart, period(by, n.w)) : apart });
    if (n.op === 'const') return made(0, 0, Number(n.k));
    if (id === self) return made(0, 1);
    if (n.op === 'in') return made(0, 0);
    if (n.op === 'reg') {
      if (!next.has(id)) return made(0, 0);
      if (self !== null) return null;
      const s = stepOf(id);
      return s === null ? null : made(s, 0);
    }
    if (!['ext', 'add', 'sub', 'mul', 'shl', 'neg'].includes(n.op)) return null;
    const a = linear(n.args[0], self, depth + 1), b = n.args.length > 1 ? linear(n.args[1], self, depth + 1) : null;
    if (!a || (n.args.length > 1 && !b)) return null;
    const apart = Math.min(a.apart, b?.apart ?? Infinity);
    const still = (x) => !x.by && !x.of;
    switch (n.op) {
      case 'ext': return made(a.by, a.of, a.c, apart);
      case 'neg': return made(-a.by, -a.of, a.c === null ? null : -a.c, apart);
      case 'add': return made(a.by + b.by, a.of + b.of, a.c === null || b.c === null ? null : a.c + b.c, apart);
      case 'sub': return made(a.by - b.by, a.of - b.of, a.c === null || b.c === null ? null : a.c - b.c, apart);
      default: {
        // (a product, a shift: by a constant; of two values the loop does not change, one)
        if (still(a) && still(b)) return made(0, 0);
        const k = n.op === 'shl' ? (b.c === null || b.c < 0 || b.c > 31 ? null : 2 ** b.c) : b.c ?? a.c;
        const x = n.op === 'mul' && b.c === null ? b : a;
        return k === null || !Number.isSafeInteger(x.by * k) ? null : made(x.by * k, x.of * k, null, apart);
      }
    }
  };
  /** What a variable's next value adds to it, a constant, at every iteration; else null. */
  const stepOf = (reg) => {
    if (steps.has(reg)) return steps.get(reg);
    steps.set(reg, null);
    const v = linear(next.get(reg), reg);
    // (reg + c: the constant is what is left when reg is 0)
    const c = v && v.of === 1 ? constantOf(next.get(reg), reg) : null;
    steps.set(reg, Number.isSafeInteger(c) ? c : null);
    return steps.get(reg);
  };
  const constantOf = (id, reg) => {
    if (id === reg) return 0;
    const n = g.get(id);
    if (n.op === 'const') return Number(n.k);
    const [a, b] = n.args.map((x) => constantOf(x, reg));
    if (n.op === 'ext') return a;
    if (n.op !== 'add' && n.op !== 'sub') return null;
    return a === null || b === null ? null : n.op === 'add' ? a + b : a - b;
  };
  return (id) => {
    // (the index cut to the memory's address: inside the array, so not one that comes back)
    const n = g.get(id), top = n.op === 'ext' && g.get(n.args[0]).w > n.w ? n.args[0] : id;
    if (varying.has(id)) return 1;
    const v = linear(top);
    if (!v || !v.by) return 1;
    return trip !== null && v.apart >= trip ? Infinity : v.apart;
  };
}
