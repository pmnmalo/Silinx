// Silinx HLS (#6996): a state's operations, scheduled as soon as possible by core/c-schedule.js (its stagesOf, which sets
// the state's cycles), moved as late as their readers allow when fewer values are then held in registers. A value read in
// a later cycle than its own, or a root computed before the state's last cycle, waits in a register of its width (the
// cost core/c-ilp-chain.js's chainCost counts); an operation with slack placed next to its reader holds its operands
// instead, none when they are the state's inputs or the C's registers. Each operation is tried from the last one back,
// in the latest cycle that keeps the cycle's path within the budget (as stagesOf chains them: an operation longer than
// the period alone with nothing before it), its readers after it (a cycle after when they hold their operands, #2273) and
// the cycle's multiplications within `mults`, and moved when the bits held are no more; again until none moves. The
// state's cycles are kept. Isomorphic ES module: no DOM and no Node APIs.
//
//   placeLate(g, roots, plan, { budget, family, mults, held }) -> plan, its stage moved (a new Map), or plan as it was
import { bindable } from './c-bind.js';
import { nodeDelay } from './c-timing.js';

const EPS = 1e-9;

/** A state's plan ({ n, stage }) with its operations moved later where that holds fewer bits in registers. */
export function placeLate(g, roots, plan, { budget, family, mults = null, held = false }) {
  if (!plan) return plan;
  const nodes = g.needed(roots), stage = new Map(plan.stage), last = plan.n - 1;
  const ops = nodes.filter((n) => n.args.length && stage.has(n.id)), isOp = new Set(ops.map((n) => n.id));
  const d = new Map(nodes.map((n) => [n.id, nodeDelay(g, n, family)]));
  const mul = new Set(ops.filter((n) => bindable(g, n)).map((n) => n.id));
  const gap = (id) => (held && mul.has(id) ? 1 : 0);
  const readers = new Map(ops.map((n) => [n.id, []]));
  for (const n of ops) for (const a of new Set(n.args)) if (isOp.has(a)) readers.get(a).push(n.id);
  const rootSet = new Set(roots.filter((r) => isOp.has(r)));
  const byId = new Map(ops.map((n) => [n.id, n]));
  // (the bits a value holds: its width when a reader, or the end for a root, is in a later cycle)
  const bits = (id) => {
    const end = Math.max(rootSet.has(id) ? last : -1, ...readers.get(id).map((r) => stage.get(r)));
    return end > stage.get(id) ? byId.get(id).w : 0;
  };
  // (each cycle's operations, by their index in ops, and its multiplications: a cycle's own, never every operation's
  // scan, which made a state of 30,000 operations, sin's or pow's, take a minute, #7157)
  const cyc = new Map(), mc = new Map();
  const put = (k, c, s) => {
    if (!cyc.has(c)) cyc.set(c, new Set());
    if (s > 0) cyc.get(c).add(k); else cyc.get(c).delete(k);
    if (mul.has(ops[k].id)) mc.set(c, (mc.get(c) ?? 0) + s);
  };
  ops.forEach((n, k) => put(k, stage.get(n.id), 1));
  const move = (k, from, to) => { put(k, from, -1); put(k, to, 1); stage.set(ops[k].id, to); };
  // (a cycle's path within the budget, its operations chained as stagesOf chains them)
  const fits = (c) => {
    const at = new Map();
    for (const k of [...(cyc.get(c) ?? [])].sort((x, y) => x - y)) {
      const n = ops[k];
      const t = Math.max(0, ...n.args.filter((a) => isOp.has(a) && stage.get(a) === c).map((a) => at.get(a)));
      const dn = d.get(n.id);
      if (dn > 0 && t > 0 && t + dn > budget + EPS) return false;
      at.set(n.id, t + dn);
    }
    return true;
  };
  const mulsIn = (c) => mc.get(c) ?? 0;
  for (let pass = 0, moved = true; moved && pass < 8; pass++) {
    moved = false;
    for (let k = ops.length - 1; k >= 0; k--) {
      const v = ops[k].id, a = stage.get(v);
      const hi = Math.min(rootSet.has(v) ? last : Infinity, ...readers.get(v).map((r) => stage.get(r) - gap(r)));
      if (!(hi > a) || hi === Infinity) continue;
      const args = [...new Set(ops[k].args)].filter((x) => isOp.has(x));
      const cost = () => bits(v) + args.reduce((s, x) => s + bits(x), 0);
      const before = cost();
      let best = null;
      for (let b = hi; b > a; b--) {
        if (mults != null && mul.has(v) && mulsIn(b) >= mults) continue;
        move(k, a, b);
        const c = cost();
        if (c <= before && (!best || c < best.c) && fits(b)) best = { b, c };
        move(k, b, a);
      }
      if (best) { move(k, a, best.b); moved = true; }
    }
  }
  return { ...plan, stage };
}
