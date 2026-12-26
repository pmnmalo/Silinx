// Silinx toolchain - the Spartan-6's static timing (#731, #732): fpga/timing.js's timing graph and analysis (the
// clocks' periods, the pads' paths, the paths between clocks) on the Spartan-6's arcs (fpga/s6/timing-arcs.js) and
// delays, the model fitted to ISE's trce and reportgen on routed designs (fpga/s6/timing-model.js; the -2 grade's
// timing-model-2.js, #7066; research/s6): a connection's delay by its routed path's nodes (their classes and wire
// types, the block RAM, DSP48A1 and clock columns it passes over, its load pin's kind, its fanout), the clock's arrival at each flip-flop from its global buffer's routed tree, the pads' Tiopi and Tioop.
//
//   analyzeTimingS6(design, device, opts) -> analyzeTiming's result (fpga/timing.js): { period, clocks, cross, crit,
//     slack, conns, pads }
import { netTree, treePath, timingGraph } from '../timing.js';
import { derivedSkew, isConstNet } from '../timing-clocks.js';
import { sliceArcs6, hardArcs6, siteClass } from './timing-arcs.js';
import { S6_SPEED_3 } from './timing-model.js';
import { S6_SPEED_2 } from './timing-model-2.js';
import { columnsCrossed } from './wire-columns.js';

// a connection not routed (or not found): base + perTile x the Manhattan distance in tiles (ns; a -3 part's order of
// magnitude, DS162: the estimate of Silinx's placer, fpga/s6/place-timing.js, removed with it, #4776)
const S6_ESTIMATE = { base: 0.45, perTile: 0.06 };

// the models by speed grade: -3's fitted on the Nexys3's and the Atlys's designs (#732), -2's the Mimas V2's (#7066)
const S6_SPEEDS = { 3: S6_SPEED_3, 2: S6_SPEED_2 };

/** A part's timing model by its speed grade ('xc6slx9csg324-2', 'xc6slx9-2csg324'); -3's for a part with none or another. */
export function speedModelS6(part) {
  return S6_SPEEDS[String(part ?? '').match(/-(\d)(?=[a-z]|$)/i)?.[1]] ?? S6_SPEED_3;
}

/** The classes of a Spartan-6 node, by the name of its first wire. */
export const CLASSES6 = ['site', 'logicout', 'single', 'double', 'quad', 'logicin', 'fan', 'clock', 'other'];

/** A wire name's class (an index of CLASSES6). */
export function wireClass6(name) {
  if (/LOGICOUT/.test(name)) return 1;
  if (/^[NSEW][NSEWLR]1[BEM]\d/.test(name)) return 2;
  if (/^[NSEW][NSEWLR]2[BEM]\d/.test(name)) return 3;
  if (/^[NSEW][NSEWLR]4[BEM]\d/.test(name)) return 4;
  if (/LOGICIN/.test(name)) return 5;
  if (/GFAN|FAN_B/.test(name)) return 6;
  if (/GCLK|CLK\d|HCLK/.test(name)) return 7;
  return /^(M|L|X)_|_SITE$|^[A-D]MUX$|BYP|DSP48|RAMB/.test(name) ? 0 : 8;
}

/** The kinds of a connection's load pin: a LUT input by its index (A1 the slowest), a bypass, CE, SR, the carry, an I/O's, another. */
export const PIN_KINDS = ['1', '2', '3', '4', '5', '6', 'X', 'CE', 'SR', 'CIN', 'IO', 'other'];

/** A load pin's kind (an index of PIN_KINDS), by its wire's name. */
export function pinKind(name) {
  const m = name.match(/^(?:[LMX]|XX)_[A-D]([1-6])$/);
  if (m) return +m[1] - 1;
  if (/^(?:[LMX]|XX)_[A-D]X$/.test(name)) return 6;
  if (/CE$/.test(name)) return 7;
  if (/SR$/.test(name)) return 8;
  if (/_CIN$/.test(name)) return 9;
  return /IOB_|OLOGIC|ILOGIC/.test(name) ? 10 : 11;
}

/** A node's first wire: [tile name, wire name]. */
export function nodeWire(device, n) {
  const w = device.nodeWires[device.nodeStart[n]], k = device.wireTile[w];
  return [device.tileNames[k], device.names[device.templates[device.tileTemplate[k]].wires[w - device.tileWireBase[k]]]];
}

/** A wire's type: its name without its index (EE4B#, LOGICIN_B#, …) and its tile kind's prefix. */
export const wireType = name => name.replace(/\d+/g, '#').replace(/^(CLEX[LM]|INT_INTERFACE|IOI)_/, '');

/** A node's wire type: its wire's, and the left and right edges' own for the output of a pair's first ILOGIC2, used when both its pads are inputs (#10781). */
export function nodeType(device, n) {
  const [tile, name] = nodeWire(device, n), edge = name === 'FABRICOUT_ILOGIC_SITE' && /^[LR]IOI/.exec(tile)?.[0];
  return edge ? `${edge}_${name}` : wireType(name);
}

/** A path's nodes (the driver's first) counted by class, their wires' types, its load pin's kind and the hard columns it passes over: { counts, wires, pin, columns }. */
export function pathCounts(device, nodes) {
  const counts = new Array(CLASSES6.length).fill(0), wires = [], classes = [null];
  for (const n of nodes.slice(1)) { const w = nodeWire(device, n)[1], c = wireClass6(w); counts[c]++; wires.push(nodeType(device, n)); classes.push(CLASSES6[c]); }
  return { counts, wires, pin: pinKind(nodeWire(device, nodes.at(-1))[1]), columns: columnsCrossed(device, nodes, classes) };
}

/** A connection's features: base, each class's count, the fanout beyond one, its load pin's kind (one of PIN_KINDS). */
export const features = c => [1, ...c.counts, Math.max(0, c.fanout - 1), ...PIN_KINDS.map((_, k) => +(c.pin === k))];

/** The clock pins of the Spartan-6's sites: a slice's CLK, a block RAM's CLKAWRCLK / CLKBRDCLK (RAMB8) or CLKA / CLKB. */
export const S6_CLOCK_PIN = /^(CLK|CLKAWRCLK|CLKBRDCLK|CLKA|CLKB)$/;

/** A connection's delay by the wire model (model.wires): its base, classes, fanout, load pin's kind, wire types and hard columns (#10540; ns, not below 0). */
export function wireDelay(w, c) {
  let d = w.base + w.fanout * Math.max(0, c.fanout - 1) + (w.pins[PIN_KINDS[c.pin]] ?? 0);
  c.counts.forEach((n, j) => { d += n * (w.classes[CLASSES6[j]] ?? 0); });
  for (const t of c.wires) d += w.types[t] ?? w.other;
  for (const [k, by] of c.columns ?? []) d += w.columns?.[k]?.[by] ?? 0;
  return Math.max(0, d);
}

const SLEWS = ['SLOW', 'FAST', 'QUIETIO'], DRIVES = [2, 4, 6, 8, 12, 16, 24];

/**
 * A pad's delays by its I/O standard, drive and slew (its IOB's ISTANDARD, OSTANDARD, DRIVEATTRBOX and SLEW, #10777): { Tiopi,
 * Tioop }, ns. A standard with no figure: LVCMOS25's; a drive above those measured: the highest one's (a stronger one is faster).
 */
export function padDelaysS6(inst, model = S6_SPEED_3) {
  const { std = {}, ...pad } = model.pad, of = attr => inst?.cfg?.find(c => c.attr === attr && c.value !== '#OFF')?.value;
  const row = std[of('OSTANDARD')]?.Tioop[Math.max(0, SLEWS.indexOf(of('SLEW')))], k = DRIVES.indexOf(+(of('DRIVEATTRBOX') ?? 12));
  return { Tiopi: std[of('ISTANDARD')]?.Tiopi ?? pad.Tiopi, Tioop: row ? row[k] ?? row.at(-1) : pad.Tioop };
}

/** What padDelaysS6 takes LVCMOS25's delay for, never measured (#10898): { in, out }, the pad's I/O standard or null. */
export function padUnmeasuredS6(inst, model = S6_SPEED_3) {
  const of = attr => { const v = inst?.cfg?.find(c => c.attr === attr)?.value; return v && v !== '#OFF' && !model.pad.std?.[v] ? v : null; };
  return { in: of('ISTANDARD'), out: of('OSTANDARD') };
}

/**
 * The arcs function of a design for timingGraph (instArcs's shape: { comb, setup, clkToOut, input, output, clock }):
 * a slice's by its settings and site class, a block RAM's and a DSP48A1's on their pins in use, an IOB's input (I,
 * Tiopi), output and output enable (O and T, Tioop: trce's Tiotp is the same, #10755). lutRams false: without the LUT RAMs' (nextpnr's netlist, nextpnr.js). limits: with
 * the least periods inside a DSP48A1 (#10488), for a period: no pin has them.
 */
export function arcsS6(design, model = S6_SPEED_3, { lutRams = true, limits = false } = {}) {
  const ins = new Map(), outs = new Map(), consts = new Map(), add = (m, i, p) => (m.get(i) ?? m.set(i, []).get(i)).push(p);
  for (const n of design.nets) { for (const p of n.inpins) add(ins, p.inst, p.pin); for (const p of n.outpins) add(outs, p.inst, p.pin); }
  for (const n of design.nets) if (isConstNet(n)) for (const p of n.inpins) (consts.get(p.inst) ?? consts.set(p.inst, new Map()).get(p.inst)).set(p.pin, /^[vp]/i.test(n.type) ? 1 : 0);
  return inst => {
    const out = { comb: [], setup: [], clkToOut: [], input: [], output: [], clock: false };
    if (inst.type === 'IOB') {
      if ((outs.get(inst.name) ?? []).includes('I')) out.input.push(['I', padDelaysS6(inst, model).Tiopi]);
      for (const pin of ['O', 'T']) if ((ins.get(inst.name) ?? []).includes(pin)) out.output.push([pin, padDelaysS6(inst, model).Tioop]);
      return out;
    }
    const a = /^SLICE/.test(inst.type) ? sliceArcs6(inst, { ...model.arcs, ...(model.arcs.classes?.[siteClass(inst)] ?? {}) }, lutRams ? ins.get(inst.name) : [])
      : hardArcs6(inst, ins.get(inst.name) ?? [], outs.get(inst.name) ?? [], model.arcs, consts.get(inst.name));
    // (a limit: a path from the register to itself, on a pin of its name, whatever the routing)
    if (limits) for (const [name, d] of a.limits ?? []) { a.clkToOut.push([name, d]); a.setup.push([name, 0, 0, undefined, undefined, true]); }
    return { ...out, ...a, clock: a.setup.length + a.clkToOut.length > 0 };
  };
}

const placedPin = (device, inst, pin) => (inst?.placed !== false && inst?.site ? device.sitePinNode(inst.site, pin) : -1);

/**
 * Each connection's delay (timingGraph's conns, ns): the wire model on its routed path; a connection not routed (or
 * not found) by an estimate (S6_ESTIMATE: base + per tile of Manhattan distance).
 */
export function connDelaysS6(design, device, tg, model = S6_SPEED_3) {
  const delay = connDelayS6(design, device, model);
  return Float64Array.from(tg.conns, c => delay(c.net, c.fromPin, c.toPin));
}

/** connDelaysS6's delay of one connection: (net, from pin, to pin) -> ns. */
function connDelayS6(design, device, model) {
  const inst = new Map(design.insts.map(i => [i.name, i])), nets = new Map(design.nets.map(n => [n.name, n])), trees = new Map();
  let siteTile = null;
  const tileXY = s => { siteTile ??= new Map(device.sites().map(x => [x.name, device.tile(x.tileName)])); const k = siteTile.get(s); return k === undefined ? null : [device.tileCol[k], device.tileRow[k]]; };
  return (net, fromPin, toPin) => {
    const n = nets.get(net), a = inst.get(fromPin.inst), b = inst.get(toPin.inst);
    let t = trees.get(net);
    if (t === undefined) { const s = placedPin(device, a, fromPin.pin); t = s >= 0 && n.pips?.length ? netTree(n.pips, [s], device) : null; trees.set(net, t); }
    const sink = placedPin(device, b, toPin.pin), nodes = t && sink >= 0 ? treePath(t, sink) : null;
    if (nodes && nodes.length >= 2) return wireDelay(model.wires, { ...pathCounts(device, nodes), fanout: n.inpins.length });
    const p = a?.site && tileXY(a.site), q = b?.site && tileXY(b.site);
    return S6_ESTIMATE.base + (p && q ? S6_ESTIMATE.perTile * (Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1])) : 0);
  };
}

// an input pad's Tiopi at its earliest in the slow corner over its latest: trce's of LVCMOS25 and LVCMOS33 at both grades, 0.863 to 0.87, and
// the difference between the two standards, 0.442 of 0.520 ns (#10777)
const TIOPI_EARLY = 0.85;

/** What a clock's own pad adds to its arrival, by its I/O standard (#10777): its Tiopi less LVCMOS25's, that of model.clock.late and early; 0 for a buffer no pad drives. */
function clockPadExtra(design, inst, buffer, model) {
  const src = design.nets.find(n => n.inpins.some(p => p.inst === buffer.name && /^I[01]?$/.test(p.pin)))?.outpins[0], pad = src && inst.get(src.inst);
  return pad?.type === 'IOB' ? padDelaysS6(pad, model).Tiopi - model.pad.Tiopi : 0;
}

/** The derived clocks (another clock through a LUT, #9892) in a design's arrivals (clockArrivalsS6's), as timing.js's addDerivedClocks. */
function addDerivedClocksS6(clk, design, device, tg, model) {
  const wire = connDelayS6(design, device, model), arcs = arcsS6(design, model), inst = new Map(design.insts.map(i => [i.name, i]));
  const [la, lb] = model.clock.late, [ea, eb] = model.clock.early;
  const d = derivedSkew(design, tg.derived, S6_CLOCK_PIN, {
    wire: (n, load) => wire(n.name, n.outpins[0], load),
    lut: (name, from, to) => arcs(inst.get(name)).comb.find(a => a[0] === from && a[1] === to)?.[2] ?? 0,
    // (a pad's clock less its input buffer: the wire between the two is counted in it)
    buffer: la - model.pad.Tiopi,
    line: (n, load) => (S6_CLOCK_PIN.test(load.pin) && clk.net.has(load.inst) ? clk.net.get(load.inst) : wire(n.name, n.outpins[0], load)),
  });
  // (a clock on a global buffer: its loads' arrivals from the pad, by the same line of the model, its pad's own in them)
  const global = new Map(design.nets.filter(n => /^BUF[GH]$/.test(inst.get(n.outpins[0]?.inst)?.type)).map(n => [n.name, clockPadExtra(design, inst, inst.get(n.outpins[0].inst), model)]));
  for (const c of d.clocks) for (const p of design.nets.find(n => n.name === c.net).inpins) {
    const v = S6_CLOCK_PIN.test(p.pin) && d.inst.get(p.inst);
    if (v === false || v === undefined) continue;
    clk.net.set(p.inst, v);
    const extra = global.get(c.clock);
    if (extra !== undefined) { clk.late.set(p.inst, la + lb * v + extra); clk.late.early.set(p.inst, ea + eb * v + TIOPI_EARLY * extra); }
  }
  return d.clocks;
}

/**
 * The global clocks' arrivals (a net driven by a BUFG, or a BUFH's region of it): { net: Map inst -> ns from its global buffer (the
 * skew of the period's paths), late: Map inst -> ns from the clock's pad (OFFSET OUT), with late.early (OFFSET IN) }.
 * The net's: model.clock.net (a + b × the nodes of its routed path); from the pad: model.clock.late / early
 * (a + b × the net's), fitted on trce's OFFSET paths, and the clock's pad's own (clockPadExtra).
 */
export function clockArrivalsS6(design, device, model = S6_SPEED_3) {
  const inst = new Map(design.insts.map(i => [i.name, i])), net = new Map(), late = new Map(), early = new Map();
  const [na, nb] = model.clock.net, [la, lb] = model.clock.late, [ea, eb] = model.clock.early;
  for (const n of design.nets) {
    const src = n.outpins[0], d = src && inst.get(src.inst);
    if (!d || !/^BUF[GH]$/.test(d.type)) continue;
    const s = placedPin(device, d, src.pin), tree = s >= 0 && n.pips?.length ? netTree(n.pips, [s], device) : null, extra = clockPadExtra(design, inst, d, model);
    for (const p of n.inpins) {
      if (!S6_CLOCK_PIN.test(p.pin)) continue;
      const k = placedPin(device, inst.get(p.inst), p.pin), nodes = tree && k >= 0 ? treePath(tree, k) : null, v = na + nb * (nodes ? nodes.length - 1 : 0);
      net.set(p.inst, v); late.set(p.inst, la + lb * v + extra); early.set(p.inst, ea + eb * v + TIOPI_EARLY * extra);
    }
  }
  late.early = early;
  return { net, late };
}

/** What the timing of a design is worked out from: its graph, its connections' delays and its clocks' arrivals (the derived ones' in them). */
export function timedS6(design, device, model) {
  const tg = timingGraph(design, model, { arcs: arcsS6(design, model, { limits: true }), clockPin: S6_CLOCK_PIN });
  const delay = connDelaysS6(design, device, tg, model), clk = clockArrivalsS6(design, device, model);
  return { tg, delay, clk, derived: addDerivedClocksS6(clk, design, device, tg, model) };
}

/**
 * The static timing of a placed and routed Spartan-6 design (parseXdl's): fpga/timing.js's analysis on the
 * Spartan-6's arcs and delays, with the clocks' skew in the periods and their arrivals from the pads in the pads'
 * paths, by the model of the design's speed grade (speedModelS6, opts.model else). Its result is analyzeTiming's (the
 * open flow's reports read it as they read the Spartan-3E's).
 */
export function analyzeTimingS6(design, device, opts = {}) {
  const { tg, delay: connDelay, clk, derived } = timedS6(design, device, opts.model || speedModelS6(design.part));
  const r = tg.analyze(connDelay, clk.net);
  r.conns = tg.conns.map((c, i) => ({ net: c.net, from: `${c.fromPin.inst}.${c.fromPin.pin}`, to: `${c.toPin.inst}.${c.toPin.pin}`, delay: connDelay[i], slack: r.slack[i], crit: r.crit[i] }));
  r.derived = derived;
  r.pads = tg.pads(connDelay, clk.late);
  return r;
}
