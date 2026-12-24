// The Spartan-6's memories' arcs (#10392): a shift register's output after its clock (trce's Treg, by position; its last
// stage on DMUX, MC31) and a LUT RAM's (the word written). fit-model6.mjs's designs have none of them: their Tshcko is a
// second flip-flop's output through the slice's multiplexer. Measured apart, on designs routed by ISE with trce -a -v 200,
// written in MEM_ARCS by hand from this script's table, which fit-model6.mjs puts in the models it writes.
//   node research/s6/mem-arcs6.mjs <dir> …   (each with routed.xdl and routed.twr)  -> per arc: n, its delays
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseXdl } from '../../src/xdl.js';

/** The arcs measured by speed grade (ns); one a grade has not: -3's by the grade's ratio (fit-model6.mjs). */
export const MEM_ARCS = {
  3: { TregA: 1.159, TregB: 1.159, TregC: 1.1, TregD: 1.159, Treg31: 1.159, TshckoRam: 0.944 },
  2: {},
};

/** A report's arcs at the slices with a memory: { 'Treg D SRL16': [ns], 'Tds SRL16': … }, by type, output pin (none for a setup) and memory. */
export function memArcTable(xdl, twr, table = {}) {
  const inst = new Map(xdl.insts.map(i => [i.site, new Map(i.cfg.filter(c => c.value !== '#OFF').map(c => [c.attr, c.value]))]));
  for (const [, site, pin, type, ns] of twr.matchAll(/^\s+(SLICE_X\d+Y\d+)\.(\w+)\s+(T\w+)\s+(-?[\d.]+)\s/gm)) {
    const m = inst.get(site), modes = [...'ABCD'].map(L => m?.get(`${L}6RAMMODE`)).filter(Boolean);
    if (!modes.length) continue;
    const mode = m.get(`${pin[0]}6RAMMODE`), clk = pin === 'CLK';
    const key = clk ? `${type} ${[...new Set(modes)].sort().join('+')}` : `${type} ${pin}${/MUX$/.test(pin) ? ` ${m.get(`${pin[0]}OUTMUX`)}` : ''} ${mode ?? '-'}`;
    (table[key] ??= []).push(+ns);
  }
  return table;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dirs = process.argv.slice(2);
  if (!dirs.length) { console.error('usage: node research/s6/mem-arcs6.mjs <dir> …'); process.exit(1); }
  const byGrade = {};
  for (const d of dirs) {
    const read = f => fs.readFileSync(path.join(d, f), 'utf8'), x = read('routed.xdl');
    memArcTable(parseXdl(x), read('routed.twr'), byGrade[x.match(/^design "[^"]*" \S+?-(\d)/m)?.[1] ?? '?'] ??= {});
  }
  for (const [g, t] of Object.entries(byGrade)) for (const [k, v] of Object.entries(t).sort()) console.log(`-${g} ${k}: ${v.length} ${[...new Set(v)].sort((a, b) => a - b).join('/')}`);
}
