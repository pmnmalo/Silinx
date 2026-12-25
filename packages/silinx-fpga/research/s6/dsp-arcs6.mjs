// The Spartan-6's DSP48A1's delays (#10488), by its registers and its operation: measured apart from fit-model6.mjs's
// designs, whose DSP48A1s are a few of one kind, on 69 designs routed by Silinx, through trce -a -v 2000 and with a PERIOD
// constraint (the component switching limits): each register alone and together, fifteen operations, two speed grades.
// Written by hand from this script's table; fit-model6.mjs puts them in the models it writes (arcs.dsp), which
// fpga/s6/dsp-arcs.js reads.
//   node research/s6/dsp-arcs6.mjs <dir> …   (each with routed.xdl and routed-all.twr; routed-limits.twr if there)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseXdl } from '../../src/xdl.js';
import { dspModes } from '../../src/fpga/s6/dsp-arcs.js';

/**
 * The delays by speed grade (ns). A number, or { operation: ns }, the operation's letters: m the multiplier, b both
 * inputs of the post-adder, p the pre-adder ('': none); OPMODE's by bit.
 *   own: an input's setup to its first register; ce, rst: the registers' CE and synchronous reset
 *   mreg, sum, preg: an input's setup to the MREG (Bsum: B's, a CARRYOUTREG or a PREG after it), to the CARRYOUTREG (or
 *     the PREG with it), to the PREG alone (OPMODE's: sum's); comb, combM: from it to P, to M; dThenB1: D's, a B1REG after the pre-adder
 *   out, outM: from a register's clock to P, to M
 *   limit: between two registers inside, by the first one (A1REG: B1REG's too, A0REG: B0REG's): to the MREG, to the
 *     CARRYOUTREG (inSum), to the PREG alone, the MREG's to either, and the sum's to itself
 * Not measured, so added up, on the long side: out's bp (p's with what b adds), preP, the pre-adder's bits of OPMODE from
 * its register to P (outM's OPMODEREG with what the B0REG's P has over its M), and OPMODEREG's to the CARRYOUTREG (what
 * DREG's has over its own to the PREG).
 */
export const DSP_ARCS = {
  3: {
    own: { A0REG: 0.073, A1REG: 0.149, B0REG: 0.149, B1REG: { '': 0.277, p: 2.232 }, CREG: 0.105, DREG: 0.083, OPMODEREG: [0.13, 0.13, 0.13, 0.13, 0.085, 0.174, -0.053, 0.125] },
    ce: 0.03, rst: { A: 0.144, B: 0.153, C: 0.074, D: 0.118, M: 0.125, P: 0.112, OPMODE: 0.053, CARRYIN: 0.155 },
    mreg: { A: 3.053, B: { '': 3.108, p: 3.954 }, D: 4.226, OPMODE4: 2.362, OPMODE6: 4.179, Bsum: 3.954 },
    sum: { A: { '': 2.347, m: 4.316 }, B: { '': 2.796, p: 3.415, m: 4.3, mp: 5.863 }, C: 2.3, D: { '': 2.59, p: 4.21, m: 2.357, mb: 2.357, mp: 5.894 }, OPMODE: [2.144, 2.144, 2.144, 2.144, 4.378, 2.095, 6.247, 1.803] },
    preg: {
      A: { '': 1.1, b: 2.347, m: 3.074, mb: 4.316 }, B: { '': 1.15, b: 2.556, p: 2.837, bp: 3.415, m: 3.37, mb: 4.134, mp: 5.177, mbp: 5.863 },
      C: { '': 0.73, b: 2.2 }, D: { '': 0.89, b: 2.07, p: 2.79, bp: 4.169, mp: 5.148, mbp: 5.894 },
    },
    comb: {
      A: { '': 1.742, b: 2.847, m: 3.346, mb: 4.56 },
      B: { '': 2.019, b: 3.123, p: 3.215, bp: 3.544, m: 3.748, mb: 4.394, mp: 6.001, mbp: 6.268 },
      C: { '': 1.583, b: 2.687 },
      D: { '': 1.824, b: 2.929, p: 3.251, bp: 3.518, mp: 6.036, mbp: 6.304 },
      OPMODE: [3.091, 3.091, 3.091, 3.091, 4.832, 2.947, 6.424, 2.571],
    },
    dThenB1: { own: 1.9, preg: { '': 0.89, b: 2.07, p: 2.07 }, comb: { '': 1.824, b: 2.929, p: 6.304 } },
    combM: { A: 2.835, B: { '': 3.364, p: 4.222 }, D: 4.257, OPMODE4: 3.163, OPMODE6: 4.378 },
    out: {
      PREG: 1.2, MREG: { '': 2.268, b: 3.373 }, CREG: { '': 2.009, b: 3.113 }, OPMODEREG: { '': 2.357, b: 3.461 },
      B1REG: { '': 2.179, b: 3.284, m: 3.909, mb: 5.013 },
      B0REG: { '': 2.493, b: 3.597, p: 3.689, bp: 4.793, m: 4.222, mb: 5.326, mp: 5.638, mbp: 6.742 },
      DREG: { '': 2.285, b: 3.39, p: 3.712, bp: 4.817, mp: 5.66, mbp: 6.765 }, preP: { '': 6.432, b: 7.536 },
    },
    outM: { MREG: 1.227, B1REG: 3.344, B0REG: { '': 3.804, p: 4.695 }, DREG: 4.718, OPMODEREG: 5.489 },
    limit: {
      inMreg: { A1REG: 2.568, A0REG: 2.865, DREG: 3.938, OPMODEREG: 4.135 },
      inSum: { A1REG: { '': 2.568, m: 4.184 }, A0REG: { '': 2.522, m: 4.167 }, DREG: { '': 2.551, p: 3.227, mp: 5.935 }, OPMODEREG: 6.078 },
      inPreg: {
        A1REG: { '': 1.2, b: 2.527, m: 3.038, mb: 4.143 }, A0REG: { '': 1.25, b: 2.481, m: 2.993, mb: 4.112 },
        DREG: { '': 1.415, b: 2.519, p: 2.841, bp: 3.172, mp: 4.792, mbp: 5.894 }, OPMODEREG: 6.037,
      },
      mregSum: 2.543, sum: { '': 1.423, b: 2.527 },
    },
  },
  2: {
    own: { A0REG: 0.084, A1REG: 0.161, B0REG: 0.172, B1REG: { '': 0.277, p: 2.465 }, CREG: 0.121, DREG: 0.097, OPMODEREG: [0.152, 0.152, 0.152, 0.152, 0.099, 0.203, -0.053, 0.147] },
    ce: 0.03, rst: { A: 0.167, B: 0.177, C: 0.086, D: 0.136, M: 0.145, P: 0.13, OPMODE: 0.062, CARRYIN: 0.179 },
    mreg: { A: 3.505, B: { '': 3.506, p: 4.577 }, D: 4.8, OPMODE4: 2.695, OPMODE6: 4.8, Bsum: 4.577 },
    sum: { A: { '': 2.6, m: 5.054 }, B: { '': 2.8, p: 4, m: 5.013, mp: 6.867 }, C: 2.35, D: { '': 2.6, p: 4.4, m: 2.7, mp: 6.903 }, OPMODE: [2.347, 2.347, 2.347, 2.347, 5.116, 2.453, 7.316, 2.053] },
    preg: {
      A: { '': 1.11, b: 2.6, m: 3.59, mb: 5.054 }, B: { '': 1.2, b: 2.7, p: 2.9, bp: 4, m: 3.874, mb: 4.677, mp: 6.063, mbp: 6.867 },
      C: { '': 0.74, b: 2.25 }, D: { '': 0.9, b: 2.424, p: 2.8, bp: 4.3, mp: 5.7, mbp: 6.903 },
    },
    comb: {
      A: { '': 1.782, b: 3.327, m: 3.926, mb: 5.22 },
      B: { '': 2.132, b: 3.651, p: 3.759, bp: 4.145, m: 4.384, mb: 5.145, mp: 6.532, mbp: 7.335 },
      C: { '': 1.682, b: 3.141 },
      D: { '': 1.856, b: 3.423, p: 3.749, bp: 4.114, mp: 6.632, mbp: 7.376 },
      OPMODE: [3.591, 3.591, 3.591, 3.591, 5.653, 3.445, 7.517, 3.005],
    },
    dThenB1: { own: 1.95, preg: { '': 0.9, b: 2.424, p: 2.424 }, comb: { '': 1.856, b: 3.423, p: 7.376 } },
    combM: { A: 3.265, B: { '': 3.894, p: 4.938 }, D: 4.979, OPMODE4: 3.698, OPMODE6: 5.121 },
    out: {
      PREG: 1.332, MREG: { '': 2.591, b: 3.944 }, CREG: { '': 2.132, b: 3.639 }, OPMODEREG: { '': 2.532, b: 4.047 },
      B1REG: { '': 2.232, b: 3.763, m: 4.572, mb: 5.865 },
      B0REG: { '': 2.516, b: 4.064, p: 4.225, bp: 5.773, m: 4.938, mb: 6.232, mp: 6.596, mbp: 7.889 },
      DREG: { '': 2.601, b: 3.963, p: 4.341, bp: 5.703, mp: 6.623, mbp: 7.916 }, preP: { '': 7.135, b: 8.65 },
    },
    outM: { MREG: 1.277, B1REG: 3.91, B0REG: { '': 4.371, p: 5.493 }, DREG: 5.519, OPMODEREG: 6.032 },
    limit: {
      inMreg: { A1REG: 3.003, A0REG: 3.318, DREG: 4.613, OPMODEREG: 4.843 },
      inSum: { A1REG: { '': 2.8, m: 4.9 }, A0REG: { '': 2.9, m: 4.846 }, DREG: { '': 2.998, p: 3.689, mp: 6.951 }, OPMODEREG: 7.119 },
      inPreg: {
        A1REG: { '': 1.25, b: 2.75, m: 3.558, mb: 4.852 }, A0REG: { '': 1.3, b: 2.8, m: 3.505, mb: 4.798 },
        DREG: { '': 1.6, b: 2.95, p: 3.327, bp: 3.641, mp: 5.613, mbp: 6.903 }, OPMODEREG: 7.071,
      },
      mregSum: 2.978, sum: { '': 1.45, b: 2.959 },
    },
  },
};

/** A report's delays of its DSP48A1s: { 'type operation registers': Set of ns }, OPMODE's by bit, the limits by theirs. */
export function dspArcTable(xdl, twr, limits = '', table = {}) {
  const of = new Map(), site = new Map(), constants = new Map();
  for (const n of xdl.nets) if (/^(vcc|gnd)$/.test(n.type ?? '')) for (const p of n.inpins) (constants.get(p.inst) ?? constants.set(p.inst, new Map()).get(p.inst)).set(p.pin, +(n.type === 'vcc'));
  for (const i of xdl.insts) {
    if (i.type !== 'DSP48A1') continue;
    const regs = i.cfg.filter(c => /REG$/.test(c.attr) && c.value === '1').map(c => c.attr.replace(/REG$/, '')).join('+') || 'none';
    of.set(i.site, `${[...dspModes(constants.get(i.name) ?? new Map())].map(m => m || '-').join('/')} ${regs}`);
    site.set(i.name, i.site);
  }
  const put = (type, s, ns) => { if (of.has(s)) (table[`${type} ${of.get(s)}`] ??= new Set()).add(+ns); };
  let load = '';   // the pin the path's last net comes in by
  for (const [, s, pin, net, type, ns] of twr.matchAll(/^\s+(\w+_X\d+Y\d+)\.(\w+)\s+(?:(net) \(fanout=\d+\)|(T\w+))\s+(-?[\d.]+)\s/gm)) {
    if (net) load = pin;
    else if (/^Tdsp/.test(type)) put(/_OPMODE_/.test(type) ? `${type}<${/\d+$/.exec(load)?.[0]}>` : type, s, ns);
  }
  for (const [, ns, type, name] of limits.matchAll(/Min period limit: ([\d.]+)ns \([\d.]+MHz\) \((Tdsp\w+)\)\s+Physical resource: (\S+)\/CLK/g)) put(type, site.get(name), ns);
  return table;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dirs = process.argv.slice(2), byGrade = {};
  if (!dirs.length) { console.error('usage: node research/s6/dsp-arcs6.mjs <dir> …'); process.exit(1); }
  for (const d of dirs) {
    const read = f => fs.readFileSync(path.join(d, f), 'utf8'), x = read('routed.xdl');
    dspArcTable(parseXdl(x), read('routed-all.twr'), fs.existsSync(path.join(d, 'routed-limits.twr')) ? read('routed-limits.twr') : '', byGrade[x.match(/^design "[^"]*" \S+?-(\d)/m)?.[1] ?? '?'] ??= {});
  }
  for (const [g, t] of Object.entries(byGrade)) for (const [k, v] of Object.entries(t).sort()) console.log(`-${g} ${k}: ${[...v].sort((a, b) => a - b).join('/')}`);
}
