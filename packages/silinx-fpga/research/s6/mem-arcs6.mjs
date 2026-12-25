// The Spartan-6's memories' arcs (#10392): a shift register's output after its clock (trce's Treg, by position; its last
// stage on DMUX, MC31) and a LUT RAM's (the word written). fit-model6.mjs's designs have none of them: their Tshcko is a
// second flip-flop's output through the slice's multiplexer. Measured apart, on designs routed by ISE with trce -a -v 200,
// written in MEM_ARCS by hand from this script's table, which fit-model6.mjs puts in the models it writes.
//   node research/s6/mem-arcs6.mjs <dir> …   (each with routed.xdl and routed.twr)  -> per arc: n, its delays
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseXdl } from '../../src/xdl.js';

/**
 * The arcs by speed grade (ns), the slowest of each kind's in nine designs' reports (24 December 2026). A LUT RAM's write
 * address (#10450): TasRam by its pin, D1 to D6, all the RAMs of a slice alike; TasRamBX and TasRamCX a high bit on those
 * bypasses (AX, not measured, and DX, data, as CX). The pins 1 to 3 are held after the clock's edge: less than 0.
 */
export const MEM_ARCS = {
  3: {
    TregA: 1.06, TregB: 1.079, TregC: 1.1, TregD: 1.159, Treg31: 0.927, TshckoRam: 0.902, TshckoRamF7: 1.059,
    TshckoRamF8: 1.084, TiloRamF7: 0.361, TiloRamF8: 0.393, TdsSrl: 0.065, TdsRam: 0.044, TdsRamX: 0.208,
    TdsRamDX: 0.308, TdsRamBtoA: 0.486, TdsRamDtoA: 0.585,
    TasRam: [-0.215, -0.226, -0.046, 0.034, 0.047, 0.279], TasRamBX: 0.114, TasRamCX: 0.181,
  },
  2: {
    TregA: 1.459, TregB: 1.549, TregC: 1.496, TregD: 1.553, Treg31: 1.093, TshckoRam: 1.106,
    TshckoRamF7: 1.237, TshckoRamF8: 1.296, TiloRamF7: 0.456, TiloRamF8: 0.481, TdsSrl: 0.087, TdsRam: 0.091,
    TdsRamX: 0.281, TdsRamDX: 0.396, TdsRamBtoA: 0.601, TdsRamDtoA: 0.725,
    TasRam: [-0.215, -0.21, 0.01, 0.085, 0.079, 0.313], TasRamBX: 0.153, TasRamCX: 0.246,
  },
};

/**
 * A report's arcs at the slices with a memory: { key: [ns] }, a setup's key its type and the pin its path comes in by (the
 * net before it), an output's its type, the pin it leaves by (with its multiplexer's setting) and, one from an input, that
 * pin; each with the memory of the pin's position.
 */
export function memArcTable(xdl, twr, table = {}) {
  const inst = new Map(xdl.insts.map(i => [i.site, new Map(i.cfg.filter(c => c.value !== '#OFF').map(c => [c.attr, c.value]))]));
  let load = '';   // the pin the path's last net comes in by
  for (const [, site, pin, net, type, ns] of twr.matchAll(/^\s+(SLICE_X\d+Y\d+)\.(\w+)\s+(?:(net) \(fanout=\d+\)|(T\w+))\s+(-?[\d.]+)\s/gm)) {
    if (net) { load = pin; continue; }
    const m = inst.get(site), mode = p => m?.get(`${p[0]}6RAMMODE`);
    if (![...'ABCD'].some(mode)) continue;
    const key = pin === 'CLK' ? `${type} ${load} ${(load !== 'CE' && mode(load)) || '-'}`
      : `${type} ${pin}${/MUX$/.test(pin) ? ` ${m.get(`${pin[0]}OUTMUX`)}` : ''} ${mode(pin) ?? '-'}`;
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
