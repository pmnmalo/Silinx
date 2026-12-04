// Silinx HLS (#6998): a state's operations scheduled cycle by cycle when the device's multiplier blocks are few (`mults`),
// as a list scheduler with a priority. core/c-schedule.js's stagesOf took the operations in the graph's order, so a
// cycle's blocks went to the multiplications met first, not to those whose path to the end of the state is longest; the
// state then took more cycles than it needed. Here, in each cycle, every operation whose operands are known is placed in
// it while its path fits the period less its uncertainty (`budget`, an operation longer than it alone with nothing
// before it), as stagesOf chains them; when more multiplications are ready than the cycle has blocks left, those with the
// longest path from them to the end of the state (in ns, as the critical path's) take them, the others a later cycle.
// With `held` (#2273), a multiplication's operands are held in registers written the cycle before it: it is ready only
// in a cycle after theirs, at its start, and with `spare` two after when they come late in theirs (as stagesOf placed it,
// their registers' multiplexers then within the clock).
// Isomorphic ES module: no DOM and no Node APIs.
//
//   listStages(g, roots, { budget, family, mults, held, spare }) -> { n: cycles, stage: Map node -> cycle }
import { bindable } from './c-bind.js';
import { nodeDelay } from './c-timing.js';

/** A state's operations by the cycle they run in, the multiplier blocks of a cycle given by priority. */
export function listStages(g, roots, { budget, family, mults, held = false, spare = true }) {
  const nodes = g.needed(roots), stage = new Map(), at = new Map();
  const d = new Map(nodes.map((n) => [n.id, nodeDelay(g, n, family)]));
  const mul = new Set(nodes.filter((n) => bindable(g, n)).map((n) => n.id));
  // (each node's path to the end of the state: its delay and its longest reader's)
  const readers = new Map(nodes.map((n) => [n.id, []]));
  for (const n of nodes) for (const a of new Set(n.args)) readers.get(a)?.push(n);
  const prio = new Map();
  for (let k = nodes.length - 1; k >= 0; k--) {
    const n = nodes[k];
    let p = 0;
    for (const r of readers.get(n.id)) p = Math.max(p, prio.get(r.id));
    prio.set(n.id, d.get(n.id) + p);
  }
  const order = new Map(nodes.map((n, k) => [n.id, k]));
  // (the pool: the nodes whose operands are all placed, a node joining it when its last one is)
  const unknown = new Map(nodes.map((n) => [n.id, new Set(n.args).size]));
  let pool = nodes.filter((n) => !unknown.get(n.id)), n = 1, left = nodes.length;
  for (let c = 0; left; c++) {
    let taken = 0;
    // (the cycle filled until nothing more fits: an operation placed may make its readers ready in the same cycle)
    for (let more = true; more;) {
      more = false;
      const ready = [];
      for (const node of pool) {
        let s = 0, t = 0;
        for (const a of node.args) {
          const sa = stage.get(a), ta = at.get(a);
          if (sa > s || (sa === s && ta > t)) { s = sa; t = ta; }
        }
        const dn = d.get(node.id), m = mul.has(node.id);
        // (held: its operands written to the unit's registers the cycle before it, their path and the registers'
        // multiplexers then in that cycle; with spare, operands that come late in theirs (the multiplication over the
        // period after them) written the cycle after, as stagesOf did, #2273)
        if (m && held) { if (c < s + 1 + (spare && dn > 0 && t > 0 && t + dn > budget ? 1 : 0)) continue; t = 0; }
        if (s < c) t = 0;
        if (dn > 0 && t > 0 && t + dn > budget) continue;
        ready.push({ node, t, m });
      }
      const plain = ready.filter((r) => !r.m);
      const muls = ready.filter((r) => r.m).sort((x, y) => prio.get(y.node.id) - prio.get(x.node.id) || order.get(x.node.id) - order.get(y.node.id));
      const placed = [...plain, ...muls.slice(0, Math.max(0, mults - taken))];
      if (!placed.length) break;
      taken += placed.length - plain.length;
      more = true;
      const done = new Set();
      for (const r of placed) {
        stage.set(r.node.id, c);
        at.set(r.node.id, r.t + d.get(r.node.id));
        n = Math.max(n, c + 1);
        done.add(r.node);
        left--;
      }
      pool = pool.filter((x) => !done.has(x));
      for (const r of placed) {
        for (const x of readers.get(r.node.id)) {
          const k = unknown.get(x.id) - 1;
          unknown.set(x.id, k);
          if (!k) pool.push(x);
        }
      }
    }
  }
  return { n, stage };
}
