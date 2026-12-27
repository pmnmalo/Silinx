// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only (NOTICE)
// The open synthesis's estimate of a path through a carry chain (#5698, packages/silinx-fpga/src/synth-open-path.js CARRY):
// its costs against trce's arcs of the Spartan-3E -4's slice (fpga/timing.js SPEED_4, the independent reference), a
// chain's entry, its stages, its exit into logic, its XORCY and its carry in from logic on small netlists; and lock, whose
// comparisons' four carry chains the old estimate rated 10.07 ns (routed 11.68) and so kept over the comparisons as logic
// (10.72 by it, routed 9.77).
import test from 'node:test';
import assert from 'node:assert/strict';
import { CARRY, NET, criticalDelay, pathEnds } from '../packages/silinx-fpga/src/synth-open-path.js';
import { synthesizeVerilog } from '../packages/silinx-fpga/src/synth-open.js';
import { SPEED_4 } from '../packages/silinx-fpga/src/fpga/timing.js';
import { yosysNode } from '../packages/silinx-fpga/src/node.js';
import { flowFrontEnd } from '../core/synth-front.js';
import { example } from './examples-lib.mjs';

const cell = (type, ins, outs) => ({
  type, connections: { ...ins, ...outs },
  port_directions: Object.fromEntries([...Object.keys(ins).map(p => [p, 'input']), ...Object.keys(outs).map(p => [p, 'output'])]),
});
const netlistOf = cells => ({ modules: { t: { attributes: { top: 1 }, cells: Object.fromEntries(Object.entries(cells).map(([n, c]) => [n, { ...c, connections: Object.fromEntries(Object.entries(c.connections).map(([p, b]) => [p, [b]])) }])) } } });
const close = (a, b, what, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
const LUT = 0.70, CKO = 0.59, SETUP = 0.13;
// a connection (#6682): out of a flip-flop, out of logic of fo loads
const QN = NET.ff, LN = fo => NET.base + NET.perLog2 * Math.log2(fo);
const ff = (d, q) => cell('FDRE', { C: 2, D: d, CE: '1', R: '0' }, { Q: q });

test('#5698 CARRY: a chain\'s entry, stages, exit, XORCY and carry in as trce\'s arcs of the slice (SLICEL, within 0.06 ns)', () => {
  const s = Object.fromEntries(Object.entries(SPEED_4.slice).map(([k, v]) => [k, v[0]]));
  // a LUT into its MUXCY, then the slice's COUT: through the G stage's MUXCY too (F), or that one alone (G)
  close(LUT + CARRY.s + CARRY.ci, s.Topcyf, 'F1-4 -> COUT', 0.06);
  assert.ok(LUT + CARRY.s >= s.Topcyg - 0.06 && LUT + CARRY.s <= SPEED_4.slice.Topcyg[1] + 0.06, 'G1-4 -> COUT');
  // a slice's two stages of the chain, CIN -> COUT
  close(2 * CARRY.ci, s.Tbyp, 'CIN -> COUT', 0.01);
  // the chain left for logic: between CIN -> XB, one stage on, and CIN -> YB, two (the SLICEL's, #10388)
  const out = 1.5 * CARRY.ci + CARRY.exit;
  assert.ok(out >= s.Tcinxb && out <= s.Tcinyb, `CIN -> XB, YB: ${out}`);
  // a LUT into its XORCY: between the F stage's (Topx) and the G stage's (Togy)
  assert.ok(LUT + CARRY.li >= s.Topx && LUT + CARRY.li <= s.Togy, 'F1-4 -> X, G1-4 -> Y through the XOR');
  close(CARRY.xorCi, s.Tcinx, 'CIN -> X', 0.01);
  // the chain's carry in from logic (BX, two stages to COUT; the XOR's)
  close(CARRY.bx + CARRY.ci, s.Tbxcy, 'BX -> COUT', 0.06);
  close(CARRY.bx, s.Tbxxor, 'BX -> X through the XOR', 0.01);
});

test('#5698 the estimate of paths through a carry chain: entered from a LUT, along its stages, left into logic or a flip-flop', () => {
  // FF -> LUT -> MUXCY (S) -> MUXCY (CI) -> LUT -> FF: the chain left into another slice's LUT
  const cy = {
    f1: ff(3, 10), l1: cell('LUT2', { I0: 10, I1: 10 }, { O: 11 }),
    m1: cell('MUXCY', { S: 11, DI: '0', CI: '1' }, { O: 12 }), m2: cell('MUXCY', { S: '0', DI: '0', CI: 12 }, { O: 13 }),
    l2: cell('LUT1', { I0: 13 }, { O: 14 }), f2: ff(14, 15),
  };
  const exitLut = CKO + QN + LUT + CARRY.s + CARRY.ci + CARRY.exit + LN(1) + LUT + SETUP;
  close(criticalDelay(netlistOf(cy), 't'), exitLut, 'left into a LUT');
  // (the old model: S 0.25, CI 0.12 and no exit, for one chain entered and left once)
  close(exitLut - (CKO + QN + LUT + 0.25 + 0.12 + LN(1) + LUT + SETUP), 0.15 - 0.06 + 0.44, 'the old model 0.53 ns shorter');
  // the chain's last MUXCY into a flip-flop: left the same way (the flip-flop is another slice's)
  const toFF = { ...cy, f2: ff(13, 15) };
  delete toFF.l2;
  close(criticalDelay(netlistOf(toFF), 't'), CKO + QN + LUT + CARRY.s + CARRY.ci + CARRY.exit + LN(1) + SETUP, 'left into a flip-flop');
  // a counter's sum bit: the chain into its XORCY, the XORCY into its flip-flop (inside the slice): no exit
  const sum = { ...cy, x: cell('XORCY', { LI: '0', CI: 12 }, { O: 16 }), f2: ff(16, 15) };
  delete sum.l2; delete sum.m2;
  close(criticalDelay(netlistOf(sum), 't'), CKO + QN + LUT + CARRY.s + CARRY.xorCi + SETUP, 'the chain into its XORCY');
  // a LUT into its XORCY (the chain's first sum bit)
  const li = { f1: ff(3, 10), l1: cell('LUT2', { I0: 10, I1: 10 }, { O: 11 }), x: cell('XORCY', { LI: 11, CI: '0' }, { O: 16 }), f2: ff(16, 15) };
  close(criticalDelay(netlistOf(li), 't'), CKO + QN + LUT + CARRY.li + SETUP, 'a LUT into its XORCY');
  // the chain's carry in from logic (BX): a LUT of another slice into the first MUXCY's CI
  const bx = { f1: ff(3, 10), l1: cell('LUT1', { I0: 10 }, { O: 11 }), m1: cell('MUXCY', { S: '1', DI: '0', CI: 11 }, { O: 12 }),
    x: cell('XORCY', { LI: '1', CI: 11 }, { O: 16 }), f2: ff(12, 15), f3: ff(16, 17) };
  const ends = Object.fromEntries(pathEnds(netlistOf(bx), 't').ends.map(e => [e.cell, e.ns]));
  close(ends.f2, CKO + QN + LUT + LN(2) + CARRY.bx + CARRY.exit + LN(1) + SETUP, 'BX -> COUT, left');
  close(ends.f3, CKO + QN + LUT + LN(2) + CARRY.bx + SETUP, 'BX -> the XOR');
  // a long chain: 16 stages after its entry cost CARRY.ci each
  const long = { f1: ff(3, 10), l1: cell('LUT1', { I0: 10 }, { O: 11 }), m0: cell('MUXCY', { S: 11, DI: '0', CI: '0' }, { O: 100 }) };
  for (let i = 1; i <= 16; i++) long[`m${i}`] = cell('MUXCY', { S: '0', DI: '0', CI: 99 + i }, { O: 100 + i });
  long.f2 = ff(116, 15);
  close(criticalDelay(netlistOf(long), 't'), CKO + QN + LUT + CARRY.s + 16 * CARRY.ci + CARRY.exit + LN(1) + SETUP, '16 stages');
});

// lock (#5698): at Optimization Speed its comparisons on carry chains (116 MUXCY, the usual netlist) against the comparisons as
// logic (104): by the old estimate 10.07 and 10.72 ns, the carry one kept, routed 11.68 ns (nextpnr, best of 8 seeds, the
// Basys2-250); by this one 11.39 and 10.18, the one as logic kept, routed 9.77 ns, with fewer LUTs and slices.
// Its reset from two flip-flops since #11269: routed 10.12 ns (best of 8 seeds, the same board)
test('#5698 lock at Speed: its comparisons as logic kept, the carry chains\' netlist rated slower', { timeout: 300000 }, async () => {
  const ex = example('lock-fpga');
  const fe = flowFrontEnd(ex.sources.filter(s => s.role !== 'sim' && /^(vhdl|verilog)$/.test(s.lang)), ex.project.top);
  assert.deepEqual(fe.errors, []);
  const r = await synthesizeVerilog(fe.input(), { family: 'spartan3e', run: yosysNode, effort: 'high' });
  assert.deepEqual(r.warnings, []);   // no warnings
  const cmp = r.depth.cmp;
  assert.equal(cmp.comparisons, 4);
  assert.equal(cmp.kept, true, JSON.stringify(cmp));
  assert.equal(r.util.carry, 215);
  const ns = criticalDelay(r.files[`${r.top}.json`], r.top);
  assert.equal(cmp.ns, ns);
  assert.ok(ns > 9.12 && ns < 11.13, `the estimate within 10 % of the routed 10.12 ns: ${ns}`);
});
