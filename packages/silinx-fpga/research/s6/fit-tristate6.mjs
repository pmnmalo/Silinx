// The Spartan-6's wires to a pad's T (#10755), the output enable's, fitted to ISE's trce: implemented designs whose pads have an
// enable and an OFFSET OUT each (<dir>/top.xdl and top.twr; of one speed grade). The model's other wires stay as they are: only the
// connections that pass over no block RAM, DSP48A1 or clock column are read, and what is left (ISE's delay less the model's)
// goes to the wire types of that way alone: the pad's of its tile's two (TQ_OLOGIC_SITE, TQ_OLOGIC_SITE_S), its edge's pin wire
// (LIOB_T#_PINW…), the bottom's inner and outer tiles'. Every second pad is fitted, the others are the check.
// Prints the figures and what is left, and whether each pad's own delay from T (Tiotp) is that from O (Tioop); writes nothing.
//   node research/s6/fit-tristate6.mjs <dir> …
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseXdl } from '../../src/xdl.js';
import { netTree, treePath } from '../../src/fpga/timing.js';
import { pathCounts, speedModelS6, wireDelay } from '../../src/fpga/s6/timing.js';
import { loadDeviceCache } from '../../src/fpga/device-node.js';

const T_WIRE = /^TQ_OLOGIC_SITE(_S)?$|^[BLRT]IOB_T#_PINW$|^BIOI_\w+_T#$/;
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const round = v => Math.round(v * 1e4) / 1e4;

/** The wire types' figures from samples [{ wires, counts, columns, fanout, pin, delay }] and the wire model: { type: ns }. */
export function fitTristate6(samples, wires) {
  const own = samples.filter(c => !c.columns.length), types = [...new Set(own.flatMap(c => c.wires.filter(w => T_WIRE.test(w))))].sort();
  const out = Object.fromEntries(types.map(t => [t, wires.types[t] ?? wires.other]));
  // (each type's mean error in turn, until they stand: several share a connection)
  for (let i = 0; i < 4000; i++) {
    const now = { ...wires, types: { ...wires.types, ...out } };
    let most = 0;
    for (const t of types) {
      const d = 0.3 * mean(own.filter(c => c.wires.includes(t)).map(c => c.delay - wireDelay(now, c)));
      now.types[t] = out[t] = Math.max(0, out[t] + d);
      most = Math.max(most, Math.abs(d));
    }
    if (most < 1e-6) break;
  }
  return Object.fromEntries(types.map(t => [t, round(out[t])]));
}

/** A design's folder: its connections to a T with trce's delays, by the pad's site, and each pad's own delays { site: { Tioop, Tiotp } }. */
export function tristateSamples6(dir) {
  const xdl = parseXdl(fs.readFileSync(path.join(dir, 'top.xdl'), 'utf8')), twr = fs.readFileSync(path.join(dir, 'top.twr'), 'utf8');
  const speed = twr.match(/^Device,package,speed:.*,-(\d)/m)[1], part = `${xdl.part.replace(/^(xc6slx\d+)-?([a-z]+\d+).*$/, '$1$2')}-${speed}`;
  const device = loadDeviceCache(part.replace(/\d$/, '3')), inst = new Map(xdl.insts.map(i => [i.name, i])), at = {}, pads = {};
  const pin = p => device.sitePinNode(inst.get(p.inst).site, p.pin);
  for (const net of xdl.nets) for (const p of net.inpins) if (p.pin === 'T') at[inst.get(p.inst).site] = [net, p];
  for (const m of twr.matchAll(/^ +(\w+)\.PAD +(Tioop|Tiotp) +([\d.]+)/gm)) (pads[m[1]] ??= {})[m[2]] = +m[3];
  const samples = [...twr.matchAll(/^ +(\w+)\.T +net \(fanout=(\d+)\) +([\d.]+)/gm)].map(([, site, fanout, ns]) => {
    const [net, p] = at[site], from = pin(net.outpins[0]);
    return { site, fanout: +fanout, delay: +ns, ...pathCounts(device, treePath(netTree(net.pips, [from], device), pin(p))) };
  });
  return { part, samples: samples.sort((a, b) => (a.site < b.site ? -1 : 1)), pads };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const read = process.argv.slice(2).map(tristateSamples6), { wires } = speedModelS6(read[0].part);
  const [fit, check] = [0, 1].map(k => read.flatMap(r => r.samples.filter((_, i) => i % 2 === k)));
  const types = fitTristate6(fit, wires), fitted = { ...wires, types: { ...wires.types, ...types } };
  console.log(JSON.stringify(types));
  for (const [name, g] of [['fitted', fit], ['kept out', check]]) {
    const err = w => { const e = g.map(c => wireDelay(w, c) - c.delay); return `mean ${mean(e).toFixed(3)}, ${Math.min(...e).toFixed(3)} to ${Math.max(...e).toFixed(3)}, ${e.filter(x => x < -0.1).length} over 0.1 ns under`; };
    console.log(`${name}: ${g.length}, before ${err(wires)}; after ${err(fitted)}`);
  }
  const own = read.flatMap(r => Object.values(r.pads)).filter(p => p.Tiotp !== undefined && p.Tioop !== undefined);
  console.log(`${own.length} pads with both delays: Tiotp is Tioop on ${own.filter(p => p.Tiotp === p.Tioop).length}`);
}
