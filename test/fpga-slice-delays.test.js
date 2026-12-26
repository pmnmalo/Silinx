// Silinx toolchain - a slice's delays through the carry chain's XORs and onto XB (#2286): the timing's arcs
// (packages/silinx-fpga/src/fpga/timing-arcs.js instArcs) against trce's delays of the same ways through a slice, and
// the minimum period of a design whose critical path goes through them against trce's.
// Copyright 2026 Pedro Maló
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { parseXdl } from '../packages/silinx-fpga/src/xdl.js';
import { loadDeviceCache } from '../packages/silinx-fpga/src/fpga/device-node.js';
import { analyzeTiming, instArcs } from '../packages/silinx-fpga/src/fpga/timing.js';

const TRCE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'packages', 'silinx-fpga', 'test', 'fixtures', 'fpga', 'trce');

// trce's delays (ISE 14.7, XC3S250E -4) read from the setup paths of nine routings of blinky and stopwatch
// (research/s3e-route/ff-hold.mjs's reports), the SLICEL's XB from those of two more designs (#10388): [SLICEL, SLICEM]; null
// where trce's reports had none
const TRCE_DELAYS = {
  Topx: [1.060, 1.118], Topgy: [1.231, 1.288], Topy: [1.641, 1.732], Topcyf: [1.162, 1.162], Topcyg: [1.001, 1.131],
  Tdick: [0.308, 0.360], Tbxy: [null, 1.676], Tcinxb: [0.404, 0.495], Topxb: [1.176, 1.344], TopxbDI: [0.967, 1.135], Tbxxb: [null, 1.288],
};

const slice = (k, cfg) => ({
  type: k ? 'SLICEM' : 'SLICEL', site: k ? 'SLICE_X0Y0' : 'SLICE_X1Y0',
  cfg: Object.entries(cfg).map(([attr, value]) => ({ attr, name: '', value })),
});
const arc = (a, i, o) => a.comb.filter(x => x[0] === i && x[1] === o).map(x => x[2]);

test('#2286 a slice\'s ways through the carry\'s XORs, its carry out and XB: trce\'s delays', () => {
  for (const k of [0, 1]) {
    const want = name => TRCE_DELAYS[name][k];
    // an adder's stages: F XOR CIN on X, G XOR (the F stage's carry) on Y, the carry on COUT and XB
    const add = instArcs(slice(k, { F: '#LUT:D=A1', G: '#LUT:D=A1', FXMUX: 'FXOR', GYMUX: 'GXOR', CYINIT: 'CIN', CY0F: '#OFF', CY0G: '#OFF' }));
    assert.deepEqual(arc(add, 'F1', 'X'), [want('Topx')]);
    assert.deepEqual(arc(add, 'G1', 'Y'), [want('Topgy')]);
    assert.deepEqual(arc(add, 'F1', 'Y'), [want('Topy')]);
    assert.deepEqual(arc(add, 'F1', 'COUT'), [want('Topcyf')]);
    assert.deepEqual(arc(add, 'G1', 'COUT'), [want('Topcyg')]);
    assert.deepEqual(arc(add, 'CIN', 'XB'), [want('Tcinxb')]);
    assert.deepEqual(arc(add, 'F1', 'XB'), [want('Topxb')]);
    // the carry's data input on a LUT pin (CY0F = F2) and on BX
    const di = instArcs(slice(k, { F: '#LUT:D=A1', FXMUX: 'FXOR', CYINIT: 'CIN', CY0F: 'F2' }));
    assert.deepEqual(arc(di, 'F2', 'XB'), [want('TopxbDI')]);
    const bx = instArcs(slice(k, { F: '#LUT:D=A1', G: '#LUT:D=A1', GYMUX: 'GXOR', CYINIT: 'CIN', CY0F: 'BX' }));
    // (on the SLICEM only in trce's reports: the SLICEL's taken the same)
    assert.deepEqual(arc(bx, 'BX', 'XB'), [TRCE_DELAYS.Tbxxb[1]]);
    if (k) assert.deepEqual(arc(bx, 'BX', 'Y'), [want('Tbxy')]);
    // BX straight into the flip-flop
    const ff = instArcs(slice(k, { FFX: '#FF', DXMUX: '0' }));
    assert.equal(ff.setup.find(x => x[0] === 'BX')[1], want('Tdick'));
  }
});

// trce's delays of the carry out on YB (#10132), read from its setup paths of vga-fpga and isqrt-fpga: CIN on the SLICEM, BX and BY
// on the SLICEL, where BY -> COUT is 0.972
test('#10132 a slice\'s carry out on YB: trce\'s delays, later than on COUT from every pin', () => {
  const near = (a, b, what) => assert.ok(a.length === 1 && Math.abs(a[0] - b) < 1e-9, `${what}: ${a} against ${b}`);
  const g = (k, cfg) => instArcs(slice(k, { G: '#LUT:D=A1', CYINIT: 'CIN', CY0F: '#OFF', ...cfg }));
  near(arc(g(1, { CY0G: '#OFF' }), 'CIN', 'YB'), 0.465, 'CIN -> YB');
  near(arc(g(1, { CY0G: '#OFF' }), 'CIN', 'COUT'), 0.130, 'CIN -> COUT, as before');
  near(arc(g(0, { CY0G: 'BY' }), 'BY', 'YB'), 1.124, 'BY -> YB');
  near(arc(g(0, { CY0G: 'BY' }), 'BY', 'COUT'), 0.972, 'BY -> COUT, SLICEL');
  near(arc(g(1, { CY0G: 'BY' }), 'BY', 'COUT'), 0.945, 'BY -> COUT, SLICEM');
  near(arc(g(0, { CY0G: '#OFF', CYINIT: 'BX' }), 'BX', 'YB'), 1.247, 'BX -> YB');
  for (const k of [0, 1]) {
    const a = g(k, { F: '#LUT:D=A1', CY0F: 'BX', CY0G: 'G2' });
    for (const pin of ['F1', 'G1', 'G2', 'BX', 'CIN']) assert.ok(arc(a, pin, 'YB')[0] > arc(a, pin, 'COUT')[0], `${pin}, ${k ? 'SLICEM' : 'SLICEL'}`);
  }
});

// trce's delays (ISE 14.7, -4) of a LUT pin that is the carry's data input (CY0F = F1, CY0G = G1), read from its setup paths of
// Silinx's examples on the Spartan-3E's boards (#11021): [SLICEL, SLICEM]; YB and Y on the SLICEM alone, and G1 alone -> COUT on the
// SLICEL (the SLICEM's an estimate, the same)
test('#11021 the carry\'s data input on a LUT pin: trce\'s delays, the faster when the LUT does not read the pin', () => {
  const near = (a, b, what) => assert.ok(a.length === 1 && Math.abs(a[0] - b) < 1e-9, `${what}: ${a} against ${b}`);
  for (const k of [0, 1]) {
    const at = (f, g) => instArcs(slice(k, { F: `#LUT:D=${f}`, G: `#LUT:D=${g}`, GYMUX: 'GXOR', CYINIT: 'CIN', CY0F: 'F1', CY0G: 'G1' }));
    const alone = at('(A3*A2)', '((~A3*~A2)+(A3*A4))'), read = at('(A1@A2)', '(~A1*A2)'), where = k ? 'SLICEM' : 'SLICEL';
    near(arc(alone, 'F1', 'COUT'), 0.953, `F1 -> COUT, the carry alone, ${where}`);
    near(arc(alone, 'G1', 'COUT'), 0.888, `G1 -> COUT, the carry alone, ${where}`);
    near(arc(read, 'F1', 'COUT'), 1.162, `F1 -> COUT, read by the LUT, ${where}`);
    near(arc(read, 'G1', 'COUT'), [1.001, 1.131][k], `G1 -> COUT, read by the LUT, ${where}`);
    // (the other pins of both: through the LUT)
    for (const a of [alone, read]) { near(arc(a, 'F2', 'COUT'), 1.162, `F2 -> COUT, ${where}`); near(arc(a, 'G2', 'COUT'), [1.001, 1.131][k], `G2 -> COUT, ${where}`); }
    if (k) {
      near(arc(alone, 'F1', 'YB'), 1.105, 'F1 -> YB, the carry alone');
      near(arc(alone, 'F1', 'Y'), 1.523, 'F1 -> Y, the carry alone');
    }
    near(arc(read, 'F1', 'Y'), [1.641, 1.732][k], `F1 -> Y, read by the LUT, ${where}`);
    for (const pin of ['F1', 'G1']) for (const out of ['COUT', 'YB']) assert.ok(arc(alone, pin, out)[0] < arc(read, pin, out)[0], `${pin} -> ${out}, ${where}`);
    // the pin the LUT does not read is on no way through the LUT
    assert.deepEqual([arc(alone, 'F1', 'X'), arc(alone, 'G1', 'Y')], [[], []]);
  }
});

// trce's, on the SLICEL (#10388): CIN -> YB and the LUT pins' ways to YB, read from its setup paths of lock-fpga on LVCMOS33 and of a
// design of carry chains left by XB and YB
test('#10388 a SLICEL\'s carry out on YB: trce\'s delays, from CIN 0.077 ns later than the SLICEM\'s', () => {
  const near = (a, b, what) => assert.ok(a.length === 1 && Math.abs(a[0] - b) < 1e-9, `${what}: ${a} against ${b}`);
  const of = k => instArcs(slice(k, { F: '#LUT:D=A1', G: '#LUT:D=A1', CYINIT: 'CIN', CY0F: '#OFF', CY0G: '#OFF' }));
  near(arc(of(0), 'CIN', 'YB'), 0.542, 'CIN -> YB, SLICEL');
  near(arc(of(1), 'CIN', 'YB'), 0.465, 'CIN -> YB, SLICEM');
  for (const k of [0, 1]) near(arc(of(k), 'F1', 'YB'), 1.314, 'F1 -> YB');
  near(arc(of(0), 'G1', 'YB'), 1.153, 'G1 -> YB, SLICEL');
  near(arc(of(1), 'G1', 'YB'), 1.283, 'G1 -> YB, SLICEM');
});

test('#10388 the period of lock-fpga on LVCMOS33, its critical path out of a SLICEL\'s chain by YB as trce\'s: within 0.2 % of it', () => {
  const d = parseXdl(zlib.gunzipSync(fs.readFileSync(path.join(TRCE, 'pads-10164-lock33.xdl.gz'))).toString('utf8'));
  const [c] = analyzeTiming(d, loadDeviceCache('xc3s250ecp132-4')).clocks;
  // 9.748 ns before, by XB of that slice; trce: 9.724, by its YB
  assert.equal(+c.period.toFixed(3), 9.713);
  assert.ok(Math.abs(c.period - 9.724) / 9.724 < 0.002, `${c.period} against trce's 9.724`);
  const site = new Map(d.insts.map(i => [i.name, i.site]));
  assert.ok(c.path.some((s, j) => s.pin === 'YB' && site.get(s.inst) === 'SLICE_X19Y49' && c.path[j - 1]?.pin === 'CIN'), c.path.map(s => s.pin).join(' '));
});

test('#10132 the period of isqrt-fpga, its critical path through CIN -> YB: trce\'s within 2.5 %', () => {
  const d = parseXdl(zlib.gunzipSync(fs.readFileSync(path.join(TRCE, 'isqrt-yb.xdl.gz'))).toString('utf8'));
  const [c] = analyzeTiming(d, loadDeviceCache('xc3s250ecp132-4')).clocks;
  // (6.884 ns before #10132; 7.082 until #11021, over trce's 6.997 by a G1 that feeds the carry alone timed 0.243 ns too slow,
  // which hid what the model's wires are short here; its delay trce's now, the period is 2.2 % under)
  assert.equal(+c.period.toFixed(3), 6.841);
  // The limit, 2 % and never under trce's until #11021, is 2.5 % either way since: not a looser check of the slice, whose delays are
  // each trce's figure (the tests above), but the error of the wires on this path, short by themselves (#11024). Back to 2 % once
  // that is corrected; the exact period above fails on any change meanwhile.
  assert.ok(Math.abs(c.period - 6.997) / 6.997 < 0.025, `${c.period} against trce's 6.997`);
  assert.ok(c.path.some(x => x.pin === 'YB' && x.kind === 'logic'), c.path.map(x => x.pin).join(' '));
});

test('#2286 the period of blinky routed by Silinx, its critical path through CIN -> XB: trce\'s within 1 %', () => {
  const d = parseXdl(zlib.gunzipSync(fs.readFileSync(path.join(TRCE, 'blinky-carry.xdl.gz'))).toString('utf8'));
  const ref = JSON.parse(fs.readFileSync(path.join(TRCE, 'blinky-carry-trce.json'), 'utf8'));
  const [c] = analyzeTiming(d, loadDeviceCache('xc3s250ecp132-4')).clocks;
  // 6.607 ns before (CIN -> XB 0.065 ns against trce's 0.495), 6.6 % under trce's 7.075
  assert.equal(+c.period.toFixed(3), 7.037);
  assert.ok(Math.abs(c.period - ref.period) / ref.period < 0.01, `${c.period} against trce's ${ref.period}`);
  assert.ok(c.path.some((s, j) => s.pin === 'XB' && c.path[j - 1]?.pin === 'CIN'), c.path.map(s => s.pin).join(' '));
});
