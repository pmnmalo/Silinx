// Silinx - the least period a routed design could have, beside the one it has (#10235, #6580): two bounds from below by the
// same delay model as the period (fpga/timing.js), so that a report says how much is left and where.
//
//   periodBounds(design, device, sta)   // sta: analyzeTiming's result; -> [{ clock, period, placement, logic }] (ns)
//
//   placement: with every slice and block where it is: each connection takes its fastest route on the device, as if no other
//     net were there, to whichever pin of its LUT is the fastest; what the period is over it is the routing's.
//   logic: with the logic as it is packed, wherever it is placed: each connection takes the shortest of its kind (from that
//     output pin to that input pin of such a site) of the whole device; those of the other sites take none.
//
// Each is proved: no routing of this placement, and no placement of this packing, has a shorter period by the model, as no
// connection can be shorter than what is counted for it (Dijkstra over the device's PIPs by the nodes' delays; a net's
// branches only add). The PIPs through a slice's LUT are left out, as the router does. A clock whose loads are reached off the
// global lines, or through a LUT, is left out: its skew is the routing's, and another routing's may shorten its period.
import { SPEED_4, lutPinIndex, nodeDelays, routedDelays, timingGraph } from './timing.js';

const ROUTETHRU = 2;   // (fpga/device.js PIP_ROUTETHRU)
const LUT_PIN = /^([FG])[1-4]$/;
const SLICE = /^SLICE[LM]$/;

/** Searches by delay over a device's PIPs: from(sources, want(node) -> a key or undefined, keys, limit) -> Map key -> the delay
 *  of the fastest route from any of the sources to a node of that key (none: farther than the limit). */
function searcher(device, model) {
  // (a LUT's faster pins take less than none, -0.06 ns: a search by delay needs none below zero, so every LUT pin, a route's
  // end, counts `lift` more, taken back when it is found)
  const lift = Math.max(0, ...(model.lutPin || []).map(x => -x)), lut = lutPinIndex(device);
  const cost = nodeDelays(device, model), best = new Float64Array(device.nodeCount).fill(Infinity);
  const K = [], V = [];
  const push = (k, v) => {
    let i = K.length;
    K.push(k); V.push(v);
    while (i > 0) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; }
    K[i] = k; V[i] = v;
  };
  const pop = () => {
    const top = V[0], k = K.pop(), v = V.pop(), n = K.length;
    if (!n) return top;
    let i = 0;
    for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= k) break; K[i] = K[c]; V[i] = V[c]; i = c; }
    K[i] = k; V[i] = v;
    return top;
  };
  return (sources, want, keys, limit = Infinity) => {
    const found = new Map(), left = new Set(keys), touched = [];
    K.length = V.length = 0;
    for (const s of sources) if (best[s] !== 0) { best[s] = 0; touched.push(s); push(0, s); }
    while (K.length && left.size) {
      const d = K[0], n = pop();
      if (d > limit + lift) break;
      if (d > best[n]) continue;
      for (const k of want(n) ?? []) if (left.delete(k)) found.set(k, Math.max(0, d - (lut[n] ? lift : 0) + model.base));
      device.forEachPip(n, (to, tile, pip, flags) => {
        if (flags & ROUTETHRU) return;
        const x = d + cost[to] + (lut[to] ? lift : 0);
        if (x < best[to]) { if (best[to] === Infinity) touched.push(to); best[to] = x; push(x, to); }
      });
    }
    for (const n of touched) best[n] = Infinity;
    return found;
  };
}

/** The pins a connection may take instead of its own: a LUT's four inputs are one another's. */
const pinsLike = pin => { const m = LUT_PIN.exec(pin); return m ? [1, 2, 3, 4].map(i => m[1] + i) : [pin]; };
/** The sites an instance may take: the slices all together, a block RAM or a multiplier its own type; null: the others. */
const siteKind = inst => (SLICE.test(inst?.type) ? 'SLICE' : /^(RAMB|MULT)/.test(inst?.type || '') ? inst.type : null);

/** The connections' delays with the placement as it is, each on its fastest route (never over its own, `routed`). */
function placedDelays(design, device, conns, routed, search, base) {
  const insts = new Map(design.insts.map(i => [i.name, i]));
  const node = (inst, pin) => { const i = insts.get(inst); return i?.placed ? device.sitePinNode(i.site, pin) : -1; };
  const out = Float64Array.from(routed), bySource = new Map();
  conns.forEach((c, i) => {
    const s = routed[i] > 0 ? node(c.fromPin.inst, c.fromPin.pin) : -1;
    if (s >= 0) { if (!bySource.has(s)) bySource.set(s, []); bySource.get(s).push(i); }
  });
  for (const [s, own] of bySource) {
    const at = new Map();   // node -> the connections it may end
    for (const i of own) for (const p of pinsLike(conns[i].toPin.pin)) { const n = node(conns[i].toPin.inst, p); if (n >= 0) { if (!at.has(n)) at.set(n, []); at.get(n).push(i); } }
    const found = search([s], n => at.get(n), own, Math.max(...own.map(i => routed[i])) - base);
    for (const [i, d] of found) out[i] = Math.min(out[i], d);
  }
  return out;
}

/** The connections' delays with the packing as it is, each the shortest of its kind on the device (never over `placed`). */
function packedDelays(design, device, conns, placed, search) {
  const insts = new Map(design.insts.map(i => [i.name, i]));
  const out = new Float64Array(placed.length), byOutput = new Map();
  conns.forEach((c, i) => {
    const a = siteKind(insts.get(c.fromPin.inst)), b = siteKind(insts.get(c.toPin.inst));
    if (!(placed[i] > 0) || !a || !b) return;
    const from = `${a} ${c.fromPin.pin}`, to = `${b} ${LUT_PIN.test(c.toPin.pin) ? 'LUT' : c.toPin.pin}`;
    if (!byOutput.has(from)) byOutput.set(from, new Map());
    const m = byOutput.get(from);
    if (!m.has(to)) m.set(to, []);
    m.get(to).push(i);
  });
  const sitesOf = kind => (kind === 'SLICE' ? [...device.sites('SLICEL'), ...device.sites('SLICEM')] : device.sites(kind)).map(s => s.name);
  const nodesOf = (kind, pins) => sitesOf(kind).flatMap(s => pins.map(p => device.sitePinNode(s, p))).filter(n => n >= 0);
  const ends = new Map();   // node -> the input kinds it is one of
  for (const to of new Set([...byOutput.values()].flatMap(m => [...m.keys()]))) {
    const [kind, pin] = to.split(' ');
    for (const n of nodesOf(kind, pin === 'LUT' ? [...pinsLike('F1'), ...pinsLike('G1')] : [pin])) { if (!ends.has(n)) ends.set(n, []); ends.get(n).push(to); }
  }
  for (const [from, m] of byOutput) {
    const [kind, pin] = from.split(' '), found = search(nodesOf(kind, [pin]), n => ends.get(n), m.keys());
    for (const [to, own] of m) for (const i of own) out[i] = Math.min(placed[i], found.get(to) ?? 0);
  }
  return out;
}

/** The two bounds of each clock's period (the header's), in the order of sta.clocks. */
export function periodBounds(design, device, sta, model = SPEED_4) {
  const skewed = new Set([...(sta.detours || []), ...(sta.derived || [])].map(d => d.clock));
  const clocks = sta.clocks.filter(c => !skewed.has(c.clock));
  if (!clocks.length) return [];
  const tg = timingGraph(design, model), search = searcher(device, model);
  const placed = placedDelays(design, device, tg.conns, routedDelays(design, device, tg, model), search, model.base);
  const periods = d => new Map(tg.analyze(d).clocks.map(c => [c.clock, c.period]));
  const placement = periods(placed), logic = periods(packedDelays(design, device, tg.conns, placed, search));
  return clocks.map(c => ({ clock: c.clock, period: c.period, placement: placement.get(c.clock), logic: logic.get(c.clock) }));
}

/** The bounds as the timing report says them. */
export function boundsText(bounds, clockName = c => c) {
  if (!bounds.length) return [];
  const ns = x => `${x.toFixed(3)} ns`;
  return ['The least period, by the same delays (what is over it is what is left to gain, not a fault: the implementation aims at the constraint):',
    ...bounds.flatMap(b => [`clock ${clockName(b.clock)}: ${ns(b.period)}`,
      `  with this placement, each connection on its fastest route: never under ${ns(b.placement)}`,
      `  with this logic as packed, each connection the shortest of its kind on the device: never under ${ns(b.logic)}`])];
}
