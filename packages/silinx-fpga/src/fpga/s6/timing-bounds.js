// Silinx - the least period a routed Spartan-6 design could have (#10258): fpga/timing-bounds.js's two bounds by the
// Spartan-6's delays (fpga/s6/timing.js), the model of the design's speed grade.
//
//   periodBoundsS6(design, device, sta)   // sta: analyzeTimingS6's result; -> [{ clock, period, placement, logic }] (ns)
//
// What differs from the Spartan-3E's:
//   - a route's last pin adds its own (a LUT's input by its index), and a connection its net's fanout, the same on any route;
//   - a slice's own delays change with the kind of site it is on: with the logic placed anywhere, each arc is the shortest of
//     the kinds;
//   - a clock's arrival is counted by the nodes from its global buffer, as many to every clock pin of the device
//     (test/timing-bounds-s6.test.js counts them): no skew, wherever the logic is. A clock whose loads do not arrive together has no bound.
import { boundsBy, evenClocks } from '../timing-bounds.js';
import { timingGraph } from '../timing.js';
import { CLASSES6, PIN_KINDS, S6_CLOCK_PIN, arcsS6, clockArrivalsS6, connDelaysS6, nodeWire, pinKind, speedModelS6, wireClass6, wireType } from './timing.js';

const LUT_PIN = /^([A-D])[1-6]$/, SIX = [1, 2, 3, 4, 5, 6];

/** Every node's delay by the wire model, its last pin's not in it (Float64Array). */
function nodeCosts(device, w) {
  const byName = new Map(), out = new Float64Array(device.nodeCount);
  for (let n = 0; n < out.length; n++) {
    const name = nodeWire(device, n)[1];
    let d = byName.get(name);
    if (d === undefined) { d = (w.classes[CLASSES6[wireClass6(name)]] ?? 0) + (w.types[wireType(name)] ?? w.other); byName.set(name, d); }
    out[n] = d;
  }
  return out;
}

/** arcsS6 with each of a slice's arcs the shortest of the kinds of site there are. */
function shortestArcs(design, model) {
  const { classes, ...plain } = model.arcs, kinds = [{}, ...Object.values(classes ?? {})].map(c => arcsS6(design, { ...model, arcs: { ...plain, ...c } }, { limits: true }));
  return inst => {
    const [first, ...others] = kinds.map(f => f(inst)), out = { ...first };
    // (where each has its delay: a setup's flip-flop comes after it, #10584)
    for (const [k, at] of [['comb', 2], ['setup', 1], ['clkToOut', 1]]) out[k] = first[k].map((a, i) => a.map((x, j) => (j === at ? Math.min(x, ...others.map(o => o[k][i][at])) : x)));
    return out;
  };
}

/** The clocks whose loads arrive together, by the model. */
function together(design, device, clocks, model) {
  const { net: at } = clockArrivalsS6(design, device, model), nets = new Map(design.nets.map(n => [n.name, n]));
  return clocks.filter(c => new Set((nets.get(c.clock)?.inpins ?? []).filter(p => S6_CLOCK_PIN.test(p.pin)).map(p => at.get(p.inst))).size === 1);
}

export function periodBoundsS6(design, device, sta, model = speedModelS6(design.part)) {
  const clocks = together(design, device, evenClocks(sta), model);
  if (!clocks.length) return [];
  const w = model.wires, fanout = new Map(design.nets.map(n => [n.name, w.fanout * Math.max(0, n.inpins.length - 1)]));
  const graph = timingGraph(design, model, { arcs: arcsS6(design, model, { limits: true }), clockPin: S6_CLOCK_PIN });
  return boundsBy(design, device, clocks, {
    cost: nodeCosts(device, w), end: n => w.pins[PIN_KINDS[pinKind(nodeWire(device, n)[1])]] ?? 0,
    base: w.base, extra: c => fanout.get(c.net),
    pinsLike: pin => { const m = LUT_PIN.exec(pin); return m ? SIX.map(i => m[1] + i) : [pin]; },
    lutPins: ['A', 'B', 'C', 'D'].flatMap(l => SIX.map(i => l + i)), slices: ['SLICEL', 'SLICEM', 'SLICEX'],
    siteKind: inst => (/^SLICE[LMX]$/.test(inst?.type) ? 'SLICE' : /^(RAMB|DSP48)/.test(inst?.type || '') ? inst.type : null),
    graph, packed: timingGraph(design, model, { arcs: shortestArcs(design, model), clockPin: S6_CLOCK_PIN }), routed: connDelaysS6(design, device, graph, model),
  });
}
