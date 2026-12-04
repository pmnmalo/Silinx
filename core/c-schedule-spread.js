// Silinx HLS (#6997): a state's multiplications spread over its cycles when the device's multiplier blocks do not limit
// them. core/c-schedule.js's stagesOf puts each operation in its earliest cycle, so more multiplications can fall in one
// cycle than the state's latency needs; the blocks are bound across states (core/c-bind.js), so the device's count
// follows the busiest cycle. Here, while a cycle holds the most of them, one of its multiplications is given another
// cycle as its earliest and the state scheduled again as stagesOf schedules it (each operation in its earliest cycle,
// no earlier than it was, chained while its path fits the budget), what follows it moved on as its path needs; the move
// kept when the state's cycles stay as they were, the busiest cycle is no busier and the counts are more even (their
// squares' sum smaller), of those the most even, then the one that holds the fewest bits in registers
// (core/c-schedule-late.js's stateModel). The most multiplications a cycle are the plan's `mults`, which
// core/c-schedule-late.js's placeLate then keeps. Isomorphic ES module: no DOM and no Node APIs.
//
//   spreadMuls(g, roots, plan, { budget, family }) -> plan, its stage moved (a new Map) and its `mults`, or plan as it
//     was when it has no multiplication
import { stateModel } from './c-schedule-late.js';

const EPS = 1e-9;

/** A state's plan ({ n, stage }) with its multiplications spread over its cycles: { ...plan, stage, mults }. */
export function spreadMuls(g, roots, plan, { budget, family }) {
  if (!plan) return plan;
  const { ops, isOp, stage, last, mul, bits, mulsIn, delay } = stateModel(g, roots, plan, { budget, family });
  const muls = ops.filter((n) => mul.has(n.id));
  if (!muls.length) return plan;
  const count = () => Array.from({ length: last + 1 }, (_, c) => mulsIn(c));
  const sq = (per) => per.reduce((t, k) => t + k * k, 0);
  const held = () => ops.reduce((t, n) => t + bits(n.id), 0);
  const least = Math.ceil(muls.length / (last + 1));
  // (the state scheduled again, each operation no earlier than `floor` says: null when it takes more cycles)
  const reflow = (floor) => {
    const out = new Map(), at = new Map();
    for (const n of ops) {
      let s = floor(n.id), t = 0;
      for (const a of n.args) {
        if (!isOp.has(a)) continue;
        const sa = out.get(a), ta = at.get(a);
        if (sa > s) { s = sa; t = ta; } else if (sa === s && ta > t) t = ta;
      }
      const d = delay(n.id);
      if (d > 0 && t > 0 && t + d > budget + EPS) { s++; t = 0; }
      if (s > last) return null;
      out.set(n.id, s);
      at.set(n.id, t + d);
    }
    return out;
  };
  // (each move lowers the sum of the counts' squares, the busiest cycle no busier)
  for (let k = 0; k < muls.length * (last + 1); k++) {
    const per = count(), most = Math.max(...per);
    if (most <= least) break;
    const was = new Map(stage);
    let best = null;
    for (const n of muls) {
      const a = was.get(n.id);
      if (per[a] !== most) continue;
      for (let b = 0; b <= last; b++) {
        if (b === a || per[b] > most - 2) continue;
        const next = reflow((id) => (id === n.id ? b : was.get(id)));
        if (!next) continue;
        for (const [x, c] of next) stage.set(x, c);
        const after = count(), gain = sq(per) - sq(after), c = held();
        if (Math.max(...after) <= most && gain > 0 && (!best || gain > best.gain || (gain === best.gain && c < best.c))) best = { next, gain, c };
        for (const [x, c0] of was) stage.set(x, c0);
      }
    }
    if (!best) break;
    for (const [x, c] of best.next) stage.set(x, c);
  }
  return { ...plan, stage, mults: Math.max(...count()) };
}
