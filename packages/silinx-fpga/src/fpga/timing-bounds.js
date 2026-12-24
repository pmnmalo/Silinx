// Silinx - the least period a routed design could have, beside the one it has (#10235, #6580): two bounds from below by the
// same delay model as the period (fpga/timing.js), so that a report says how much is left and where.
//
//   periodBounds(design, device, sta)   // sta: analyzeTiming's result; -> [{ clock, period, placement, logic }] (ns)
//   boundsBy(design, device, clocks, f)   // the same by another family's delays (the Spartan-6's: fpga/s6/timing-bounds.js, #10258)
//
//   placement: with every slice and block where it is: each connection takes its fastest route on the device, as if no other
//     net were there, to whichever pin of its LUT is the fastest; what the period is over it is the routing's.
//   logic: with the logic as it is packed, wherever it is placed: each connection takes the shortest of its kind (from that
//     output pin to that input pin of such a site) of the whole device; those of the other sites take none.
//
// Each is proved: no routing of this placement, and no placement of this packing, has a shorter period by the model, as no
// connection can be shorter than what is counted for it (searches by delay over all of the device's PIPs; a net's
// branches only add). Every flow makes them, so they look at no more than they need (about 1 s on the XC6SLX45): leastPeriods, backSearcher. The PIPs through a slice's LUT are left out, as the router does. A clock whose loads are reached off the
// global lines, or through a LUT, is left out: its skew is the routing's, and another routing's may shorten its period.
import { SPEED_4, lutPinIndex, nodeDelays, routedDelays, timingGraph } from './timing.js';

const ROUTETHRU = 2;   // (fpga/device.js PIP_ROUTETHRU)
const LUT_PIN = /^([FG])[1-4]$/;

/** A queue of nodes by delay: push(delay, node), pop() -> the node of the least, least() -> its delay, clear(), length. */
function queue() {
  const K = [], V = [];
  return {
    get length() { return K.length; },
    least: () => K[0],
    clear() { K.length = V.length = 0; },
    push(k, v) {
      let i = K.length;
      K.push(k); V.push(v);
      while (i > 0) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; }
      K[i] = k; V[i] = v;
    },
    pop() {
      const top = V[0], k = K.pop(), v = V.pop(), n = K.length;
      if (!n) return top;
      let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= k) break; K[i] = K[c]; V[i] = V[c]; i = c; }
      K[i] = k; V[i] = v;
      return top;
    },
  };
}

/** Searches by delay over a device's PIPs: from(sources, at: Map node -> the keys it ends, keys, limit) -> Map key -> the delay
 *  of the fastest route from any of the sources to a node of that key (none: farther than the limit). The family's: boundsBy's. */
function searcher(device, { cost, end }) {
  const best = new Float64Array(device.nodeCount).fill(Infinity), q = queue();
  return (sources, at, keys, limit = Infinity) => {
    // each key's last step: the least a route to it adds from the node before its end (a last pin's own may be below zero, and
    // does not count for a route that goes on)
    const last = new Map([...new Set(keys)].map(k => [k, Infinity])), found = new Map(), touched = [];
    for (const [n, own] of at) { const x = cost[n] + end(n); for (const k of own) if (x < last.get(k)) last.set(k, x); }
    // (how far a node may be and still better a key: beyond it the search ends)
    const reach = () => { let most = -Infinity; for (const [k, x] of last) most = Math.max(most, Math.min(found.get(k) ?? Infinity, limit) - x); return most; };
    let far = reach(), better = false;
    q.clear();
    for (const s of sources) if (best[s] !== 0) { best[s] = 0; touched.push(s); q.push(0, s); }
    while (q.length) {
      const d = q.least(), n = q.pop();
      if (d > best[n]) continue;
      if (better) { far = reach(); better = false; }
      if (d > far) break;
      device.forEachPip(n, (to, tile, pip, flags) => {
        if (flags & ROUTETHRU) return;
        const x = d + cost[to];
        if (x >= best[to]) return;
        if (best[to] === Infinity) touched.push(to);
        best[to] = x; q.push(x, to);
        const own = at.get(to);
        if (own) { const y = x + end(to); for (const k of own) if (last.has(k) && !(found.get(k) <= y)) { found.set(k, y); better = true; } }
      });
    }
    for (const n of touched) best[n] = Infinity;
    return found;
  };
}

/** Each template's PIPs by the wire they end at, those through a site left out: { start, from } (flat, by wire). */
function pipsInto(device) {
  return device.templates.map(tp => {
    const start = new Int32Array(tp.outStart.length), n = tp.to.length;
    for (let i = 0; i < n; i++) if (!(tp.flags[i] & ROUTETHRU)) start[tp.to[i] + 1]++;
    for (let l = 1; l < start.length; l++) start[l] += start[l - 1];
    const from = new Int32Array(start.at(-1)), next = start.slice();
    for (let i = 0; i < n; i++) if (!(tp.flags[i] & ROUTETHRU)) from[next[tp.to[i]]++] = tp.from[i];
    return { start, from };
  });
}

/** Searches back: to(ends: nodes, keys) -> Map key -> the delay of the fastest route from any output of that key to any of the
 *  ends, of `keys` at least. at: Map output node -> its keys. The nodes wait in steps of delay, each step until none of it is
 *  left (a node bettered in its own step is done again), quicker than one queue in order; ends when no step left can better a key. */
function backSearcher(device, { cost, end }, at) {
  const STEP = 0.02, N = device.nodeCount, best = new Float64Array(N), done = new Float64Array(N), into = pipsInto(device), output = new Uint8Array(N);
  // (a route's first step from an output takes this at least: an output is met from a node that far before it)
  let first = Infinity;
  for (const n of at.keys()) { output[n] = 1; device.forEachPip(n, (to, tile, pip, flags) => { if (!(flags & ROUTETHRU) && cost[to] < first) first = cost[to]; }); }
  return (ends, keys) => {
    const found = new Map(), wanted = [...new Set(keys)], steps = [];
    const least = ends.reduce((m, n) => Math.min(m, end(n)), Infinity), put = (n, x) => (steps[Math.floor((x - least) / STEP)] ??= []).push(n);
    best.fill(Infinity); done.fill(Infinity);
    for (const n of ends) { const x = end(n); if (x < best[n]) { best[n] = x; put(n, x); } }
    for (let s = 0; s < steps.length; s++) {
      if (wanted.every(k => found.get(k) <= least + s * STEP + first)) break;
      const step = steps[s] ?? [];
      for (let i = 0; i < step.length; i++) {
        const n = step[i];
        if (best[n] >= done[n]) continue;
        done[n] = best[n];
        const x = best[n] + cost[n];
        for (let j = device.nodeStart[n]; j < device.nodeStart[n + 1]; j++) {
          const w = device.nodeWires[j], k = device.wireTile[w], base = device.tileWireBase[k], { start, from } = into[device.tileTemplate[k]];
          for (let e = start[w - base]; e < start[w - base + 1]; e++) {
            const p = device.nodeOf[base + from[e]];
            if (x >= best[p]) continue;
            best[p] = x;
            if (output[p]) for (const key of at.get(p)) if (!(found.get(key) <= x)) found.set(key, x);
            const q = Math.floor((x - least) / STEP);
            if (q === s) step.push(p); else (steps[q] ??= []).push(p);
          }
        }
      }
      steps[s] = null;
    }
    return found;
  };
}

/** The connections with the placement as it is, each on its fastest route (never over its own as routed): i -> [connection, ns] of
 *  every connection from the same output as the connection i. */
function placedDelays(design, device, search, f) {
  const { conns } = f.graph, { routed } = f, insts = new Map(design.insts.map(i => [i.name, i]));
  const node = ({ inst, pin }) => { const i = insts.get(inst); return i?.placed ? device.sitePinNode(i.site, pin) : -1; };
  const bySource = new Map(), source = conns.map(c => node(c.fromPin));
  conns.forEach((c, i) => { if (source[i] >= 0 && routed[i] > 0) { if (!bySource.has(source[i])) bySource.set(source[i], []); bySource.get(source[i]).push(i); } });
  return i => {
    const own = bySource.get(source[i]);
    if (!own?.includes(i)) return [[i, routed[i]]];
    const at = new Map();   // node -> the connections it may end
    for (const k of own) for (const pin of f.pinsLike(conns[k].toPin.pin)) { const n = node({ inst: conns[k].toPin.inst, pin }); if (n >= 0) { if (!at.has(n)) at.set(n, []); at.get(n).push(k); } }
    const found = search([source[i]], at, own, own.reduce((m, k) => Math.max(m, routed[k]), -Infinity) - f.base);
    return own.map(k => [k, found.has(k) ? Math.min(routed[k], Math.max(0, found.get(k) + f.base + f.extra(conns[k]))) : routed[k]]);
  };
}

/** The connections with the packing as it is, each the shortest of its kind on the device (never over its own as routed; none
 *  between sites not looked at): i -> [connection, ns] of the connections to the same kind of input as i's, searched back from it. */
function packedDelays(design, device, f) {
  const { conns } = f.graph, { routed } = f, insts = new Map(design.insts.map(i => [i.name, i])), byInput = new Map();
  const kinds = conns.map((c, i) => {
    const a = f.siteKind(insts.get(c.fromPin.inst)), b = f.siteKind(insts.get(c.toPin.inst));
    if (!(routed[i] > 0) || !a || !b) return null;
    const to = `${b} ${f.pinsLike(c.toPin.pin).length > 1 ? 'LUT' : c.toPin.pin}`;
    if (!byInput.has(to)) byInput.set(to, []);
    byInput.get(to).push(i);
    return { from: `${a} ${c.fromPin.pin}`, to };
  });
  const sites = new Map(), sitesOf = kind => sites.get(kind) ?? sites.set(kind, (kind === 'SLICE' ? f.slices.flatMap(t => device.sites(t)) : device.sites(kind)).map(s => s.name)).get(kind);
  const nodesOf = (kind, pins) => sitesOf(kind).flatMap(s => pins.map(p => device.sitePinNode(s, p))).filter(n => n >= 0);
  let search = null;
  return i => {
    if (!kinds[i]) return [[i, 0]];
    if (!search) {
      const outputs = new Map();   // node -> the kinds of output it is one of
      for (const from of new Set(kinds.filter(Boolean).map(k => k.from))) for (const n of nodesOf(from.split(' ')[0], [from.split(' ')[1]])) { if (!outputs.has(n)) outputs.set(n, []); outputs.get(n).push(from); }
      search = backSearcher(device, f, outputs);
    }
    const own = byInput.get(kinds[i].to), [kind, pin] = kinds[i].to.split(' ');
    const found = search(nodesOf(kind, pin === 'LUT' ? f.lutPins : [pin]), own.map(k => kinds[k].from));
    return own.map(k => [k, found.has(kinds[k].from) ? Math.min(routed[k], Math.max(0, found.get(kinds[k].from) + f.base + f.extra(conns[k]))) : 0]);
  };
}

/**
 * Some clocks' periods in a timing graph with each connection's least delay (least(i): some connections', the connection i's
 * among them): { delay, period: Map clock -> ns }. Every connection takes its delay in `most` at first, and those of each clock's slowest path their
 * least, until the slowest path has all its own: no other path is slower then, as the connections not looked at only have less.
 */
function leastPeriods(graph, most, clocks, least) {
  const delay = Float64Array.from(most), known = new Uint8Array(delay.length);
  const byEnd = new Map(graph.conns.map((c, i) => [`${c.toPin.inst}\u0000${c.toPin.pin}`, i]));
  for (;;) {
    const now = graph.analyze(delay).clocks.filter(c => clocks.has(c.clock));
    const left = now.flatMap(c => c.path).filter(p => p.kind === 'net').map(p => byEnd.get(`${p.inst}\u0000${p.pin}`)).filter(i => !known[i]);
    if (!left.length) return { delay, period: new Map(now.map(c => [c.clock, c.period])) };
    for (const i of left) if (!known[i]) for (const [k, d] of least(i)) { delay[k] = d; known[k] = 1; }
  }
}

/**
 * The two bounds of some clocks' periods by a family's delays, f: { cost: a node's delay (Array, none below zero), end(node):
 * what a route's last pin adds, base: a connection's own, extra(conn): more of a connection's own
 * whatever its route (none below zero), pinsLike(pin): the pins a connection may take instead of its own (a LUT's inputs),
 * lutPins: every LUT input of a slice, slices: the slices' site types, siteKind(inst): the sites an instance may take ('SLICE': the
 * slices all together; its own type; null: none looked at), graph: the timing graph as placed, packed: the one with each
 * arc as short as any of its sites makes it, routed: the connections' delays as routed }.
 */
export function boundsBy(design, device, clocks, f) {
  if (!clocks.length) return [];
  const search = searcher(device, f), names = new Set(clocks.map(c => c.clock));
  const placement = leastPeriods(f.graph, f.routed, names, placedDelays(design, device, search, f));
  // (from the placement's: no connection is longer placed anywhere)
  const logic = leastPeriods(f.packed, placement.delay, names, packedDelays(design, device, f));
  return clocks.map(c => ({ clock: c.clock, period: c.period, placement: placement.period.get(c.clock), logic: logic.period.get(c.clock) }));
}

/** The clocks of an analysis with no skew of their own. */
export const evenClocks = sta => { const s = new Set([...(sta.detours || []), ...(sta.derived || [])].map(d => d.clock)); return sta.clocks.filter(c => !s.has(c.clock)); };

/** The two bounds of each clock's period (the header's) on the Spartan-3E, in the order of sta.clocks. */
export function periodBounds(design, device, sta, model = SPEED_4) {
  const clocks = evenClocks(sta);
  if (!clocks.length) return [];
  const graph = timingGraph(design, model), lut = lutPinIndex(device), pins = model.lutPin || [0, 0, 0, 0];
  const end = n => (lut[n] ? pins[lut[n] - 1] : 0);
  return boundsBy(design, device, clocks, {
    // (the nodes' delays have the LUT pins' own in them)
    cost: nodeDelays(device, model).map((d, n) => (lut[n] ? Math.max(0, d - end(n)) : d)), end,
    base: model.base, extra: () => 0,
    pinsLike: pin => { const m = LUT_PIN.exec(pin); return m ? [1, 2, 3, 4].map(i => m[1] + i) : [pin]; },
    lutPins: ['F', 'G'].flatMap(l => [1, 2, 3, 4].map(i => l + i)), slices: ['SLICEL', 'SLICEM'],
    siteKind: inst => (/^SLICE[LM]$/.test(inst?.type) ? 'SLICE' : /^(RAMB|MULT)/.test(inst?.type || '') ? inst.type : null),
    graph, packed: graph, routed: routedDelays(design, device, graph, model),
  });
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
