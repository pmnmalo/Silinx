// The Lattice Nexus's block RAMs' simulation models (#9212: packages/silinx-hdl/src/nexus-bram.js) against a memory written here
// (their words, initial values, byte enables, resets), from Verilog and from VHDL (test/lattice-prims-lib.mjs).
import { test } from 'node:test';
import { rng, bit } from './lattice-prims-lib.mjs';
import { pins, ck, hex } from './nexus-prims-lib.mjs';

// an EBR's memory: 2048 bytes of 9 bits; a word of w bits at the port's address (its low bits: the write's byte enables)
class Ebr {
  constructor(seed) { const r = rng(seed); this.m = Array.from({ length: 2048 }, () => r(512)); }
  inits() {
    return Array.from({ length: 64 }, (_, j) => [`INITVAL_${j.toString(16).toUpperCase().padStart(2, '0')}`,
      { str: hex(Array.from({ length: 32 }, (_, i) => BigInt(this.m[32 * j + i]) << BigInt(10 * i)).reduce((a, b) => a | b), 80) }]);
  }
  static shift(w) { return { 1: 0, 2: 1, 4: 2, 9: 3, 18: 4, 36: 5 }[w]; }
  read(ad, w) {
    const k = ad >> Ebr.shift(w);
    if (w < 9) return (this.m[Math.floor((k * w) / 8)] >> ((k * w) % 8)) & (2 ** w - 1);
    let v = 0n;
    for (let i = w / 9 - 1; i >= 0; i--) v = (v << 9n) | BigInt(this.m[(k * w) / 9 + i]);
    return v;
  }
  write(ad, w, d) {
    const k = ad >> Ebr.shift(w);
    if (w < 9) { const a = Math.floor((k * w) / 8), s = (k * w) % 8, mask = (2 ** w - 1) << s; this.m[a] = (this.m[a] & ~mask) | (Number(BigInt(d)) << s & mask); return; }
    for (let i = 0; i < w / 9; i++) if (w === 9 || bit(ad, i)) this.m[(k * w) / 9 + i] = Number((BigInt(d) >> BigInt(9 * i)) & 511n);
  }
}
const bin = (v, w) => BigInt(v).toString(2).padStart(w, '0');
const big = (r, w) => Array.from({ length: Math.ceil(w / 9) }, () => BigInt(r(512))).reduce((a, b) => (a << 9n) | b) & ((1n << BigInt(w)) - 1n);
// (addresses in a few words, that they meet: the first and the last bytes)
const address = (r) => (r(2) ? r(96) : 16383 - r(96));

test('DP16K: two ports of each width, initial values, reads kept over a write, the byte enables, the resets, CE and CS, both ports at once', () => {
  const cases = [];
  for (const [wa, wb, mode, seed] of [[18, 9, 'SYNC', 1], [9, 4, 'ASYNC', 2], [2, 1, 'SYNC', 3], [1, 18, 'ASYNC', 4], [4, 2, 'SYNC', 5]]) {
    const ram = new Ebr(seed), params = [['DATA_WIDTH_A', { str: `X${wa}` }], ['DATA_WIDTH_B', { str: `X${wb}` }], ['RESETMODE_A', { str: mode }], ['RESETMODE_B', { str: mode }],
      ['CSDECODE_A', { str: '111' }], ['CSDECODE_B', { str: '101' }], ...ram.inits()];
    const r = rng(seed + 10), q = { A: 0n, B: 0n }, w = { A: wa, B: wb }, cs = { A: 7, B: 5 };
    const steps = [{ in: { CSA: 7, CSB: 5 }, out: { DOA: bin(0, 18), DOB: bin(0, 18) } }];
    for (let n = 0; n < 90; n++) {
      const i = {};
      for (const x of ['A', 'B']) Object.assign(i, { [`AD${x}`]: address(r), [`DI${x}`]: big(r, 18), [`WE${x}`]: r(2), [`CE${x}`]: r(5) ? 1 : 0, [`RST${x}`]: r(8) ? 0 : 1, [`CS${x}`]: r(8) ? cs[x] : 2 });
      // (both ports writing the same byte: not defined; a write only from one then)
      if (i.WEA && i.WEB) i.WEB = 0;
      const clock = r(3);   // (0: both edges at once, 1: A's, 2: B's)
      if (mode === 'ASYNC') for (const x of ['A', 'B']) if (i[`RST${x}`]) q[x] = 0n;
      steps.push({ in: { ...i, CLKA: 0, CLKB: 0 }, out: { DOA: bin(q.A, 18), DOB: bin(q.B, 18) } });
      const on = ['A', 'B'].filter((x) => (clock === 0 || clock === (x === 'A' ? 1 : 2)) && i[`CE${x}`] && i[`CS${x}`] === cs[x]);
      for (const x of on) if (i[`RST${x}`]) q[x] = 0n; else if (!i[`WE${x}`]) q[x] = BigInt(ram.read(i[`AD${x}`], w[x]));
      for (const x of on) if (i[`WE${x}`]) ram.write(i[`AD${x}`], w[x], i[`DI${x}`] & ((1n << BigInt(w[x])) - 1n));
      steps.push({ in: { ...(clock !== 2 ? { CLKA: 1 } : {}), ...(clock !== 1 ? { CLKB: 1 } : {}) }, out: { DOA: bin(q.A, 18), DOB: bin(q.B, 18) } });
    }
    // an unknown address: X read
    steps.push({ in: { CLKA: 0, WEA: 0, CEA: 1, CSA: 7, RSTA: 0, ADA: 'x' }, out: {} }, { in: { CLKA: 1 }, out: { DOA: 'x'.repeat(wa).padStart(18, '0') } });
    cases.push({ name: `DP16K_${wa}_${wb}_${mode}`, cell: 'DP16K', params, steps,
      pins: pins([...['A', 'B'].flatMap((x) => [`AD${x}:14`, `DI${x}:18`, `CS${x}:3`, `CLK${x}`, `CE${x}`, `WE${x}`, `RST${x}`])], ['DOA:18', 'DOB:18']) });
  }
  for (const c of cases) ck([c], c.name);
});

test('PDP16K and PDPSC16K: a write and a read port of each width, the old word read on the same edge, the byte enables, the resets', () => {
  const cases = [];
  for (const [cell, ww, wr, mode, seed] of [['PDP16K', 36, 9, 'SYNC', 6], ['PDPSC16K', 36, 36, 'ASYNC', 7], ['PDPSC16K', 18, 4, 'SYNC', 8], ['PDP16K', 1, 36, 'ASYNC', 9], ['PDP16K', 9, 2, 'SYNC', 10], ['PDPSC16K', 4, 1, 'SYNC', 11]]) {
    const ram = new Ebr(seed), r = rng(seed + 20), single = cell === 'PDPSC16K';
    const params = [['DATA_WIDTH_W', { str: `X${ww}` }], ['DATA_WIDTH_R', { str: `X${wr}` }], ['RESETMODE', { str: mode }], ['CSDECODE_W', { str: '111' }], ['CSDECODE_R', { str: '111' }], ...ram.inits()];
    let q = 0n;
    const steps = [{ in: { CSW: 7, CSR: 7 }, out: { DO: bin(0, 36), ONEBITERR: '0', TWOBITERR: '0' } }];
    for (let n = 0; n < 90; n++) {
      const ad = address(r), i = { ADW: ad, ADR: r(2) ? ad : address(r), DI: big(r, 36), CEW: r(4) ? 1 : 0, CER: r(5) ? 1 : 0, RST: r(8) ? 0 : 1, CSW: r(9) ? 7 : 3, CSR: r(9) ? 7 : 6 };
      if (mode === 'ASYNC' && i.RST) q = 0n;
      const low = single ? { CLK: 0 } : { CLKW: 0, CLKR: 0 }, clock = single ? 0 : r(3);
      steps.push({ in: { ...i, ...low }, out: { DO: bin(q, 36) } });
      if (clock !== 1 && i.CER && i.CSR === 7) q = i.RST ? 0n : BigInt(ram.read(i.ADR, wr));
      if (clock !== 2 && i.CEW && i.CSW === 7) ram.write(i.ADW, ww, i.DI & ((1n << BigInt(ww)) - 1n));
      if (mode === 'ASYNC' && i.RST) q = 0n;
      steps.push({ in: single ? { CLK: 1 } : { ...(clock !== 2 ? { CLKW: 1 } : {}), ...(clock !== 1 ? { CLKR: 1 } : {}) }, out: { DO: bin(q, 36) } });
    }
    cases.push({ name: `${cell}_${ww}_${wr}_${mode}`, cell, params, steps,
      pins: pins(['ADW:14', 'ADR:14', 'DI:36', 'CSW:3', 'CSR:3', 'CEW', 'CER', 'RST', ...(single ? ['CLK'] : ['CLKW', 'CLKR'])], ['DO:36', 'ONEBITERR', 'TWOBITERR']) });
  }
  for (const c of cases) ck([c], c.name);
});

test('DPSC512K: two ports on one clock, its initial words, the byte enables low, the resets, the first and the last word', () => {
  const r = rng(12), mem = new Map(), at = (a) => mem.get(a) ?? 0;
  const words = (j) => hex(Array.from({ length: 128 }, (_, i) => { const v = r(65536) * 65536 + r(65536); mem.set(128 * j + i, v); return BigInt(v) << BigInt(40 * i); }).reduce((a, b) => a | b), 1280);
  const params = [['ECC_BYTE_SEL', { str: 'BYTE_EN' }], ['INITVAL_00', { str: words(0) }], ['INITVAL_7F', { str: words(127) }]];
  for (const mode of ['SYNC', 'ASYNC']) {
    const m0 = new Map(mem), q = { A: 0, B: 0 }, steps = [{ in: { CSA: 1, CSB: 1 }, out: { DOA: bin(0, 32), DOB: bin(0, 32) } }];
    const addr = () => (r(2) ? r(8) : 16383 - r(8));
    for (let n = 0; n < 80; n++) {
      const i = {};
      for (const x of ['A', 'B']) Object.assign(i, { [`AD${x}`]: addr(), [`DI${x}`]: r(65536) * 65536 + r(65536), [`BEN${x}_N`]: r(16), [`WE${x}`]: r(2), [`CE${x}`]: r(5) ? 1 : 0, [`CS${x}`]: r(8) ? 1 : 0, [`RST${x}`]: r(8) ? 0 : 1 });
      if (i.WEA && i.WEB) i.WEB = 0;
      if (mode === 'ASYNC') for (const x of ['A', 'B']) if (i[`RST${x}`]) q[x] = 0;
      steps.push({ in: { ...i, CLK: 0 }, out: { DOA: bin(q.A, 32), DOB: bin(q.B, 32) } });
      const on = ['A', 'B'].filter((x) => i[`CE${x}`] && i[`CS${x}`]);
      for (const x of on) if (i[`RST${x}`]) q[x] = 0; else if (!i[`WE${x}`]) q[x] = at(i[`AD${x}`]);
      for (const x of on) if (i[`WE${x}`]) {
        let v = BigInt(at(i[`AD${x}`]));
        for (let b = 0; b < 4; b++) if (!bit(i[`BEN${x}_N`], b)) { const mask = 255n << BigInt(8 * b); v = (v & ~mask) | (BigInt(i[`DI${x}`]) & mask); }
        mem.set(i[`AD${x}`], Number(v));
      }
      steps.push({ in: { CLK: 1 }, out: { DOA: bin(q.A, 32), DOB: bin(q.B, 32) } });
    }
    ck([{ name: `DPSC512K_${mode}`, cell: 'DPSC512K', params: [['RESETMODE', { str: mode }], ...params], steps,
      pins: pins(['CLK', ...['A', 'B'].flatMap((x) => [`AD${x}:14`, `DI${x}:32`, `BEN${x}_N:4`, `WE${x}`, `CE${x}`, `CS${x}`, `RST${x}`])], ['DOA:32', 'DOB:32']) }], mode);
    mem.clear(); for (const [k, v] of m0) mem.set(k, v);
  }
});
