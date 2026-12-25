// The Spartan-6's wires to and from the pads fitted to ISE's reportgen (#10781), edge by edge: routed designs with
// connections to and from the pads of the four edges (<dir>/routed.xdl and routed.dly each). The model's other wires
// stay as they are: only the connections that pass over no block RAM, DSP48A1 or clock column are read, and what is
// left (ISE's delay less the model's) goes to the wire types of the edge:
//   - an output's, to its edge's pad wire (LIOB_O#_PINW…); an edge whose two have no figure (the top's), half each;
//   - an input's, to its edge's input buffer wire (LIOB_IBUF#…; the bottom's inner and outer ones apart);
//   - then an input through its pair's first ILOGIC2 (the wires without _S; used when both pads of the pair are inputs, an
//     input alone goes through the second, whichever pad it is on): the left's and the right's to that ILOGIC2's output
//     wire, which has a type for each of the two edges (timing.js, nodeType), the top's and bottom's to its three wires.
// Prints the figures and what is left with them, over a hard column too; writes nothing.
//   node research/s6/fit-pads6.mjs <dir> …      (designs of one speed grade)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseXdl } from '../../src/xdl.js';
import { loadDeviceCache } from '../../src/fpga/device-node.js';
import { nodeWire, speedModelS6, wireDelay } from '../../src/fpga/s6/timing.js';
import { dlySamples } from './timing-fit6.mjs';

const FIRST = ['D_ILOGIC_IDATAIN_IODELAY', 'D_ILOGIC_SITE', 'FABRICOUT_ILOGIC_SITE'];
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const round = v => Math.round(v * 1e4) / 1e4;

/** A connection's pad wires: { dir: 'to' | 'from', edge, types: [the types its error goes to], first: through its pair's first ILOGIC2 } or null (none of a pad). */
export function padWires6(c, first, last) {
  const to = /^([TBLR])IO/.exec(last)?.[1], from = /^([TBLR])IO/.exec(first)?.[1];
  if (to) return { dir: 'to', edge: to, types: c.wires.filter(w => (to === 'T' ? /^TIOB_O#(_PINW)?$/ : /^[BLR]IOB_O#_PINW$/).test(w)), first: false };
  const one = c.wires.includes(FIRST[1]), own = c.wires.filter(w => /^[LR]IOI_FABRICOUT_ILOGIC_SITE$/.test(w));
  if (from) return { dir: 'from', edge: from, types: !one ? c.wires.filter(w => /_IBUF#$/.test(w)) : own.length ? own : FIRST, first: one };
  return null;
}

/**
 * The pads' wire types with the figures of ISE's delays: samples [{ wires, counts, columns, fanout, pin, delay, pad }]
 * (pad: padWires6's) and the wire model -> { type: ns }, for those off by min or more (ns).
 */
export function fitPads6(samples, wires, { min = 0.02 } = {}) {
  const own = samples.filter(c => c.pad?.types.length && !c.columns.length && !c.wires.some(w => /^TTERM/.test(w)));
  const out = {}, left = c => c.delay - wireDelay({ ...wires, types: { ...wires.types, ...out } }, c);
  for (const first of [false, true]) {
    const groups = new Map();
    for (const c of own) if (c.pad.first === first) { const k = c.pad.types.join(' '); (groups.get(k) ?? groups.set(k, []).get(k)).push(c); }
    for (const g of groups.values()) {
      const d = mean(g.map(left)), types = g[0].pad.types;
      if (Math.abs(d) >= min) for (const t of types) out[t] = Math.max(0, round((wires.types[t] ?? wires.other) + d / types.length));
    }
  }
  return out;
}

/** The samples of a design's folder, each with its pad's wires. */
export function padSamples6(dir) {
  const xdl = parseXdl(fs.readFileSync(path.join(dir, 'routed.xdl'), 'utf8')), device = loadDeviceCache(xdl.part);
  return { part: xdl.part, samples: dlySamples(xdl, fs.readFileSync(path.join(dir, 'routed.dly'), 'utf8'), device).map(c => ({ ...c, pad: padWires6(c, nodeWire(device, c.nodes[0])[0], nodeWire(device, c.nodes.at(-1))[0]) })) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const read = process.argv.slice(2).map(padSamples6), samples = read.flatMap(r => r.samples).filter(c => c.pad), { wires } = speedModelS6(read[0].part);
  const types = fitPads6(samples, wires), fitted = { ...wires, types: { ...wires.types, ...types } };
  console.log(JSON.stringify(types));
  for (const dir of ['to', 'from']) for (const edge of 'TBLR') for (const over of [false, true]) {
    const g = samples.filter(c => c.pad.dir === dir && c.pad.edge === edge && (c.columns.length > 0) === over);
    if (!g.length) continue;
    const err = w => { const e = g.map(c => wireDelay(w, c) - c.delay); return `${mean(e).toFixed(3)} (rms ${Math.sqrt(mean(e.map(x => x * x))).toFixed(3)}, worst ${Math.min(...e).toFixed(3)} ${Math.max(...e).toFixed(3)})`; };
    console.log(`${dir} ${edge}${over ? ' over a hard column' : ''}: ${g.length}, before ${err(wires)}, after ${err(fitted)}`);
  }
}
