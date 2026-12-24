// Silinx HLS (#10238, core/c-area.js): the bits of a graph's operations that take hardware. On random graphs, computed
// by the graph's own folding of constants with random inputs: a bit said to be known has that value, the copies of a
// sign are copies, and an input's bit said not to be read changes nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Graph } from '../core/c-graph.js';
import { liveBits, ones, span } from '../core/c-area.js';

const mask = (w) => (1n << BigInt(w)) - 1n;
/** A generator of its own, the same numbers every run. */
const random = (seed) => { let x = seed >>> 0 || 1; return (n) => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % n; }; };
const bitsOf = (r, w) => { let v = 0n; for (let i = 0; i < w; i += 16) v = (v << 16n) | BigInt(r(65536)); return v & mask(w); };
const wrap = (v, w, s) => { const x = v & mask(w); return s && x >> BigInt(w - 1) ? x - (1n << BigInt(w)) : x; };

/** A random recipe: inputs, then operations on what is before them, as core/c-dataflow.js makes them (operands of a width). */
function recipe(r) {
  const T = [8, 16, 32].flatMap((w) => [{ w, s: false }, { w, s: true }]), steps = [];
  for (let i = 0; i < 3; i++) steps.push({ op: 'in', t: T[r(T.length)] });
  for (let i = 0; i < 24; i++) {
    const pick = () => r(steps.length), a = pick(), t = steps[a].t, kind = r(12);
    if (t.w === 1 || kind === 0) steps.push({ op: 'ext', a: [a], t: T[r(T.length)] });
    else if (kind === 1) steps.push({ op: ['and', 'or'][r(2)], a: [a], k: 1n << BigInt(r(t.w)), t });
    else if (kind === 2) steps.push({ op: ['shl', 'shr'][r(2)], a: [a], k: BigInt(r(t.w)), t });
    else if (kind === 3) steps.push({ op: ['eq', 'ne', 'lt', 'gt'][r(4)], a: [a], k: r(2) ? 0n : BigInt(r(100)), t: { w: 1, s: false } });
    else if (kind === 4) steps.push({ op: ['not', 'neg'][r(2)], a: [a], t });
    else if (kind === 5) { const lo = r(t.w), hi = lo + r(t.w - lo); steps.push({ op: 'slice', a: [a], lo, hi, t: { w: hi - lo + 1, s: false } }); }
    else {
      const same = steps.map((x, j) => (x.t.w === t.w && x.t.s === t.s ? j : -1)).filter((j) => j >= 0), b = same[r(same.length)], one = steps.map((x, j) => (x.t.w === 1 ? j : -1)).filter((j) => j >= 0);
      if (kind < 9 && one.length) steps.push({ op: 'mux', a: [one[r(one.length)], a, b], t });
      else steps.push({ op: ['add', 'sub', 'mul', 'and', 'or', 'xor'][r(6)], a: [a, b], t });
    }
  }
  return steps;
}
/** The graph of a recipe, its inputs' values given (every node then a constant), or not. */
function graphOf(steps, inputs = null) {
  const g = new Graph(), ids = [];
  steps.forEach((x, i) => {
    if (x.op === 'in') { ids.push(inputs ? g.const(wrap(inputs[i], x.t.w, x.t.s), x.t) : g.add('in', [], x.t, { port: { name: `i${i}`, key: `i${i}` } })); return; }
    const a = x.a.map((j) => ids[j]), t = steps[x.a[0]].t;
    if (x.k !== undefined) a.push(g.const(x.k, t));
    ids.push(g.add(x.op, a, x.t, x.op === 'slice' ? { hi: x.hi, lo: x.lo } : {}));
  });
  return { g, ids };
}
const valueOf = ({ g, ids }, i) => { const n = g.nodes[ids[i]]; assert.equal(n.op, 'const'); return n.k & mask(n.w); };

test('#10238 on random graphs, a bit said to be known, or a copy, is so, and a bit of an input said not to be read changes nothing', () => {
  let known = 0, unread = 0;
  for (let seed = 1; seed <= 1500; seed++) {
    const r = random(seed * 7919), steps = recipe(r), { g, ids } = graphOf(steps), root = ids.at(-1), nodes = g.needed([root]), at = liveBits(g, nodes, [root], seed % 2 === 0);
    for (let turn = 0; turn < 6; turn++) {
      const inputs = steps.map((x) => (x.op === 'in' ? (turn ? bitsOf(r, x.t.w) >> BigInt(turn > 3 ? r(x.t.w) : 0) : 0n) : null)), made = graphOf(steps, inputs);
      ids.forEach((id, i) => {
        const b = at.get(id), w = g.nodes[id].w;
        if (!b || g.nodes[id].op === 'const') return;
        const v = valueOf(made, i);
        assert.equal(v & b.known, b.value & b.known, `seed ${seed}: node ${id} (${g.nodes[id].op}) is ${v.toString(2)}, known ${b.known.toString(2)} as ${b.value.toString(2)}`);
        const top = (v >> BigInt(b.width - 1)) & 1n;
        assert.equal(v >> BigInt(b.width - 1), top ? mask(w - b.width + 1) : 0n, `seed ${seed}: node ${id} (${g.nodes[id].op}) is ${v.toString(2)}, its bits copies from ${b.width}`);
        known += ones(b.known);
      });
      const other = steps.map((x, i) => { if (x.op !== 'in') return null; const b = at.get(ids[i]), free = b ? mask(x.t.w) & ~b.live : mask(x.t.w); unread += ones(free); return inputs[i] ^ (bitsOf(r, x.t.w) & free); });
      assert.equal(valueOf(graphOf(steps, other), steps.length - 1), valueOf(made, steps.length - 1), `seed ${seed}: a bit not read changes the result`);
    }
  }
  assert.ok(known > 10000 && unread > 10000, `${known} ${unread}`);
});

test('#10238 ones and span: a mask\'s bits, and how many it spans', () => {
  assert.deepEqual([0n, 1n, 6n, 0xffn, 1n << 70n].map((x) => [ones(x), span(x)]), [[0, 0], [1, 1], [2, 3], [8, 8], [1, 71]]);
});
