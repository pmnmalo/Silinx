// Silinx HLS (#9882): the 18 x 18 multiplier blocks the synthesis makes of a machine (core/c-fsmd.js's, scheduled) or of a
// combinational function, counted before it: each multiplication's operands at the widths their values need, through the
// registers (a short widened to an int, held in a pipeline's register, is 16 bits), and only the partial products whose
// bits something reads (an int's product is its low 32). core/c-bind.js's units are at the operations' own widths, more.
//
//   mulBlocks(m) -> the blocks     m: the machine, or a combinational function's { graph, outputs }
import { nodeDelay } from './c-timing.js';
import { seqRoots } from './c-hdl-seq.js';
import { operandOf } from './c-mul-split.js';

const LIMB = 17;
const LOW = new Set(['add', 'sub', 'and', 'or', 'xor', 'not', 'neg', 'shl', 'mux']);
const keyOf = (n) => (n.op === 'reg' ? n.port.key.slice(4) : null);
// (what a node reads of its operand k, itself read in `need` bits: core/c-graph.js narrow's)
const reads = (g, n, k, a, need) => {
  if (n.op === 'slice') return Math.min(a.w, n.hi + 1);
  if (n.op === 'ext') return Math.min(need, a.w);
  if ((n.op === 'shl' && k === 1) || (n.op === 'mux' && k === 0)) return a.w;
  return LOW.has(n.op) ? Math.min(need, a.w) : a.w;
};

// (the nodes a machine reads for more than its registers' next values: core/c-hdl-seq.js seqRoots's)
const outsideOf = (m) => seqRoots({ ...m, states: m.states.map((st) => ({ ...st, updates: new Map() })) });

export function mulBlocks(m) {
  const { graph: g, states = [], regs = [], outputs } = m;
  // (read outside: whole; a value written to a register: as much of it as the register's readers read)
  const whole = states.length ? [...outsideOf(m)] : [...outputs.values()];
  const written = new Map();
  for (const st of states) for (const [name, v] of st.updates) (written.get(name) || written.set(name, []).get(name)).push(v);
  const order = g.needed([...new Set([...whole, ...[...written.values()].flat()])]);
  if (!order.some((n) => n.op === 'mul')) return 0;
  // the bits read of each node: from what is read outside, back through the registers until none grows
  const need = new Map(), isWhole = new Set(whole);
  const regNeed = new Map([...(states.length ? outputs.values() : [])].filter((o) => o.reg).map((o) => [o.reg, regs.find((r) => r.name === o.reg)?.w ?? 0]));
  for (let again = true; again;) {
    again = false;
    need.clear();
    for (const id of isWhole) need.set(id, g.get(id).w);
    for (const [name, vs] of written) for (const v of vs) need.set(v, Math.max(need.get(v) ?? 0, Math.min(g.get(v).w, regNeed.get(name) ?? 0)));
    for (const n of [...order].reverse()) {
      const w = need.get(n.id) ?? 0, name = keyOf(n);
      if (name !== null && w > (regNeed.get(name) ?? 0)) { regNeed.set(name, w); again = true; }
      if (w) n.args.forEach((id, k) => need.set(id, Math.max(need.get(id) ?? 0, reads(g, n, k, g.get(id), w))));
    }
  }
  // the signed width of each node's value: a register's, that of the widest value written to it, until none grows
  const known = new Map(regs.filter((r) => !r.latch && written.has(r.name)).map((r) => [r.name, 1])), bits = new Map();
  for (let again = true; again;) {
    again = false;
    for (const n of order) {
      const own = operandOf(g, n.id, true)[1], at = (k) => bits.get(n.args[k]), a = n.op === 'ext' ? g.get(n.args[0]) : null;
      const name = keyOf(n);
      bits.set(n.id, Math.min(own, a && a.w < n.w && !(a.s && !n.s) ? at(0) : name !== null && n.s && known.has(name) ? known.get(name) : own));
    }
    for (const r of regs) {
      if (!known.has(r.name)) continue;
      // (its reset's value, and a value not of the register's own type: its whole width)
      const w = Math.max(BigInt(r.reset ?? 0) === 0n ? 1 : r.w, ...written.get(r.name).map((v) => (g.get(v).s === r.s && g.get(v).w <= r.w ? bits.get(v) : r.w)));
      if (w > known.get(r.name)) { known.set(r.name, w); again = true; }
    }
  }
  const limbs = (e) => Math.max(1, Math.ceil((e - 1) / LIMB));
  let blocks = 0;
  for (const n of order) {
    if (n.op !== 'mul' || !nodeDelay(g, n)) continue;   // (by a power of 2: a shift)
    const [a, b] = n.args.map((x) => Math.min(bits.get(x), operandOf(g, x, n.s)[1])), w = Math.min(need.get(n.id) ?? 0, a + b);
    // (one of few bits: a block all the same, but of a bit, or of a product under 9)
    if (Math.min(a, b) < 2 || w < 9) continue;
    for (let i = 0; i < limbs(a); i++) for (let j = 0; j < limbs(b); j++) if (LIMB * (i + j) < w) blocks++;
  }
  return blocks;
}
