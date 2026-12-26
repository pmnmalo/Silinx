// Silinx HLS (#9794): the iterations of a pipeline that may reach the same element of a memory through one index. An index
// proved to move by a constant at every iteration (i, 2 * i + n, i * 16 + 3) reaches an element once; any other, a variable the
// loop does not change (h[n]), a value read (h[d[i]]), may reach it again at the very next iteration, whose read must then
// come after this one's write. A counter set back by its own value alone (if (c == 639) c = 0; else c++;) comes back after its
// cycle's iterations, counted. Isomorphic ES module: no DOM and no Node APIs.
//
//   iterationsApart({ g, updates, varying, trip }) -> (node) => the least number of iterations after which the index `node` may be
//     the same again: 1, not proved; Infinity, never
//     its between(a, b): the least number of iterations after which the index b may be what the index a is now, the two one
//     variable and two constants (i, i + 1 of a loop unrolled by two: never), else 1 (#2247)
//       updates: [[register's node, its next value's]]; varying: the nodes whose value is an iteration's own (a memory's or a
//       stream's read, a variable of the body); trip: the loop's iterations, or null
import { Graph } from './c-graph.js';
import { indexParts } from './c-ports.js';

const WIDE = 32;   // (from it on, no counter comes back to a value while an iteration is in flight)
const MAX_DEPTH = 200;
const MAX_CHOICES = 6;
const MAX_CYCLE = 1024;   // (the iterations counted of a counter that comes back: more than a pipeline holds)

export function iterationsApart({ g, updates, varying = new Set(), trip = null }) {
  const next = new Map(updates), steps = new Map();
  // (the iterations until x * d is 0 again in w bits)
  const period = (x, w) => { if (w >= WIDE) return Infinity; let p = 2 ** w; for (let v = Math.abs(x); p > 1 && v % 2 === 0; v /= 2) p /= 2; return p; };
  // (the conditions known while a variable's next value is read, a choice then the value it gives)
  let known = new Map();
  const asked = (id) => { let c = id, yes = true; while (g.get(c).op === 'not') { c = g.get(c).args[0]; yes = !yes; } return { c, yes }; };
  const chosen = (id) => {
    for (;;) {
      const n = g.get(id), { c, yes } = n.op === 'mux' ? asked(n.args[0]) : {};
      if (n.op !== 'mux' || !known.has(c)) return id;
      id = n.args[known.get(c) === yes ? 1 : 2];
    }
  };
  /** The node's value as { by: what it moves by an iteration, c: its constant's value or null, apart, cyc: the counter that
   *  comes back it is of (it alone moves then) }, else null; `self`: a
   *  register taken as an unknown of its own, its coefficient in `of`. */
  const linear = (id0, self = null, depth = 0) => {
    const id = chosen(id0);
    if (varying.has(id) || depth > MAX_DEPTH) return null;
    const n = g.get(id);
    if (self !== null && n.op !== 'const' && n.w < g.get(self).w) return null;   // (the variable cut on the way: it comes back)
    // (a counter that comes back, cut to a width in which it would sooner: not proved)
    const made = (by, of, c = null, apart = Infinity, cyc = null) => {
      const p = by ? period(by, n.w) : Infinity;
      return { by, of, c, cyc: by ? cyc : null, apart: !by ? Infinity : cyc === null ? Math.min(apart, p) : p < apart ? 1 : apart };
    };
    if (n.op === 'const') return made(0, 0, Number(n.k));
    if (id === self) return made(0, 1);
    if (n.op === 'in') return made(0, 0);
    if (n.op === 'reg') {
      if (!next.has(id)) return made(0, 0);
      if (self !== null) return null;
      const s = stepOf(id);
      return s === null ? null : made(s.by, 0, null, s.apart, s.apart === Infinity ? null : id);
    }
    if (!['ext', 'add', 'sub', 'mul', 'shl', 'neg'].includes(n.op)) return null;
    const a = linear(n.args[0], self, depth + 1), b = n.args.length > 1 ? linear(n.args[1], self, depth + 1) : null;
    if (!a || (n.args.length > 1 && !b)) return null;
    // (a counter that comes back and another that moves: their sum may be the same sooner)
    if (b && a.by && b.by && a.cyc !== b.cyc) return null;
    const apart = Math.min(a.apart, b?.apart ?? Infinity), cyc = a.cyc ?? b?.cyc ?? null;
    const still = (x) => !x.by && !x.of;
    switch (n.op) {
      case 'ext': return made(a.by, a.of, a.c, apart, cyc);
      case 'neg': return made(-a.by, -a.of, a.c === null ? null : -a.c, apart, cyc);
      case 'add': return made(a.by + b.by, a.of + b.of, a.c === null || b.c === null ? null : a.c + b.c, apart, cyc);
      case 'sub': return made(a.by - b.by, a.of - b.of, a.c === null || b.c === null ? null : a.c - b.c, apart, cyc);
      default: {
        // (a product, a shift: by a constant; of two values the loop does not change, one)
        if (still(a) && still(b)) return made(0, 0);
        const k = n.op === 'shl' ? (b.c === null || b.c < 0 || b.c > 31 ? null : 2 ** b.c) : b.c ?? a.c;
        const x = n.op === 'mul' && b.c === null ? b : a;
        return k === null || !Number.isSafeInteger(x.by * k) ? null : made(x.by * k, x.of * k, null, apart, cyc);
      }
    }
  };
  /** What a variable's next value adds to it at every iteration, a constant, and the iterations after which it comes back:
   *  { by, apart }; else null. */
  const stepOf = (reg) => {
    if (steps.has(reg)) return steps.get(reg);
    steps.set(reg, null);
    // (reg + c: the constant is what is left when reg is 0)
    const plus = (id) => { const c = linear(id, reg)?.of === 1 ? constantOf(id, reg) : null; return Number.isSafeInteger(c) && c ? c : null; };
    let by = plus(next.get(reg)), apart = Infinity;
    if (by === null) {
      // (set back to a constant or moved by one, whichever way its conditions go)
      const ways = choices(next.get(reg)), from = [...new Set(ways.filter((x) => g.isConst(x.id)).map((x) => x.id))], on = [];
      for (const x of ways) if (!g.isConst(x.id)) { known = x.known; on.push(plus(x.id)); }
      known = new Map();
      if (from.length === 1 && on.length && on.every((x) => x === on[0])) by = on[0];
      apart = by === null ? 1 : cycle(next.get(reg), reg, g.k(from[0]));
      if (apart < 2) by = null;
    }
    steps.set(reg, by === null ? null : { by, apart });
    return steps.get(reg);
  };
  /** The values a choice of choices may give, each with the conditions that give it. */
  const choices = (id, given = new Map(), depth = 0) => {
    const n = g.get(id);
    if (n.op === 'ext' && g.get(n.args[0]).op === 'mux' && n.w >= g.get(n.args[0]).w) return choices(n.args[0], given, depth);
    if (n.op !== 'mux' || depth > MAX_CHOICES) return [{ id, known: given }];
    const { c, yes } = asked(n.args[0]), way = (truth) => choices(n.args[truth === yes ? 1 : 2], new Map(given).set(c, truth), depth + 1);
    return given.has(c) ? way(given.get(c)) : [...way(true), ...way(false)];
  };
  /** The iterations a variable set back to `from` takes to be it again, its next value read from it alone; 1, not so. Each of its
   *  values is one of these, or never comes again: the other way it only moves by a constant. */
  const cycle = (id, reg, from) => {
    const { w, s } = g.get(reg), h = new Graph();
    let x = h.const(from, { w, s });
    const first = x;
    for (let n = 1; n <= MAX_CYCLE; n++) {
      const seen = new Map([[reg, x]]);
      const value = (y) => {
        if (seen.has(y)) return seen.get(y);
        const m = g.get(y);
        let v = null;
        if (m.op === 'const') v = h.const(m.k, m);
        else if (m.args.length) { const args = m.args.map(value); v = args.includes(null) ? null : h.fold(m.op, args, m, m) ?? null; }
        seen.set(y, v);
        return v;
      };
      x = value(id);
      if (x === null || !h.isConst(x)) return 1;
      if (x === first) return n;
    }
    return MAX_CYCLE;
  };
  const constantOf = (id0, reg) => {
    const id = chosen(id0);
    if (id === reg) return 0;
    const n = g.get(id);
    if (n.op === 'const') return Number(n.k);
    const [a, b] = n.args.map((x) => constantOf(x, reg));
    if (n.op === 'ext') return a;
    if (n.op !== 'add' && n.op !== 'sub') return null;
    return a === null || b === null ? null : n.op === 'add' ? a + b : a - b;
  };
  const apart = (id) => {
    // (the index cut to the memory's address: inside the array, so not one that comes back)
    const n = g.get(id), top = n.op === 'ext' && g.get(n.args[0]).w > n.w ? n.args[0] : id;
    if (varying.has(id)) return 1;
    const v = linear(top);
    if (!v || !v.by) return 1;
    return trip !== null && v.apart >= trip ? Infinity : v.apart;
  };
  apart.between = (a, b) => {
    const x = indexParts(g, a), y = indexParts(g, b), w = Math.min(x.w, y.w);
    if (x.base !== y.base || w > 64) return 1;
    const size = 1n << BigInt(w), v = x.base === null ? { by: 0, cyc: null } : linear(x.base), d = x.k - y.k;
    if (!v || v.cyc !== null) return 1;
    // (the variable moves by `by` an iteration: the first that makes up for the constants' difference)
    const most = Math.min(trip ?? Infinity, MAX_CYCLE);
    for (let n = 1; n < most; n++) if ((BigInt(v.by) * BigInt(n) - d) % size === 0n) return n;
    return trip !== null && trip <= MAX_CYCLE ? Infinity : v.by || d % size === 0n ? most : Infinity;
  };
  return apart;
}
