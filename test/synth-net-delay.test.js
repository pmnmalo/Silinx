// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only (NOTICE)
// The open synthesis's estimate of a connection between slices (#6682, packages/silinx-fpga/src/synth-open-path.js NET): by
// its driver (a flip-flop's or logic's) and its fan-out, on small netlists; and the examples whose estimate was furthest
// below their routed period with the fixed 0.45 ns of before (uart and pong at Fast on the Basys2-250: 5.40 and 7.76 ns
// estimated, 6.85 and 9.50 routed by nextpnr and Silinx's static timing, 21 and 18 % short).
import test from 'node:test';
import assert from 'node:assert/strict';
import { NET, criticalDelay, pathEnds } from '../packages/silinx-fpga/src/synth-open-path.js';
import { synthesizeFast } from '../packages/silinx-fpga/src/index.js';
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
const ff = (d, q) => cell('FDRE', { C: 2, D: d, CE: '1', R: '0' }, { Q: q });

test('#6682 NET: a connection out of logic 0.47 ns and 0.08 more each time its loads double; out of a flip-flop 0.85 (the routed nets of the examples\' critical paths)', () => {
  assert.deepEqual(NET, { base: 0.47, perLog2: 0.08, ff: 0.85 });
  // the routed means (1457 nets): out of a LUT of 1 load 0.52, 2 to 4 0.56, 5 to 16 0.65, 17 or more 0.86; out of a flip-flop 0.85
  const lut = fo => NET.base + NET.perLog2 * Math.log2(fo);
  close(lut(1), 0.52, 'one load', 0.06);
  close(lut(3), 0.56, '2 to 4', 0.06);
  close(lut(9), 0.65, '5 to 16', 0.1);
  close(lut(32), 0.86, '17 or more', 0.05);
});

test('#6682 the estimate of a path\'s connections: by their driver and their loads', () => {
  // FF -> LUT -> LUT -> FF: the flip-flop's connection, then a LUT's of one load
  const two = { f1: ff(3, 10), l1: cell('LUT2', { I0: 10, I1: 10 }, { O: 11 }), l2: cell('LUT1', { I0: 11 }, { O: 12 }), f2: ff(12, 13) };
  close(criticalDelay(netlistOf(two), 't'), CKO + NET.ff + LUT + NET.base + LUT + SETUP, 'one load');
  // the first LUT's output into 16 LUTs: its connection 0.47 + 4 x 0.08
  const wide = { ...two };
  for (let i = 0; i < 15; i++) { wide[`x${i}`] = cell('LUT1', { I0: 11 }, { O: 40 + i }); wide[`g${i}`] = ff(40 + i, 60 + i); }
  close(criticalDelay(netlistOf(wide), 't'), CKO + NET.ff + LUT + NET.base + 4 * NET.perLog2 + LUT + SETUP, '16 loads');
  // a flip-flop's connection the same whatever its loads
  const fan = { ...two, l3: cell('LUT1', { I0: 10 }, { O: 14 }), l4: cell('LUT1', { I0: 10 }, { O: 15 }), f3: ff(14, 16), f4: ff(15, 17) };
  close(pathEnds(netlistOf(fan), 't').ends.find(e => e.cell === 'f3').ns, CKO + NET.ff + LUT + SETUP, 'a flip-flop of 5 loads');
  // (the fixed 0.45 of before: this path 0.40 + 0.34 ns shorter)
  close(criticalDelay(netlistOf(wide), 't') - (CKO + 0.45 + LUT + 0.45 + LUT + SETUP), 0.40 + 0.34, 'the old model shorter');
});

// the examples at Fast (Basys2-250): the estimate within 10 % of the routed period, where the fixed 0.45 ns was 18 to 21 % short
for (const [name, routed] of [['uart-fpga', 6.85], ['pong-fpga', 9.50]]) {
  test(`#6682 ${name} at Fast: the estimate within 10 % of its routed ${routed} ns`, { timeout: 300000 }, async () => {
    const ex = example(name);
    const fe = flowFrontEnd(ex.sources.filter(s => s.role !== 'sim' && /^(vhdl|verilog)$/.test(s.lang)), ex.project.top);
    assert.deepEqual(fe.errors, []);
    const r = await synthesizeFast(fe.input(), { family: 'spartan3e', run: yosysNode, effort: 'normal' });
    assert.deepEqual(r.warnings, []);   // no warnings
    const ns = criticalDelay(r.files[`${r.top}.json`], r.top);
    assert.ok(Math.abs(ns / routed - 1) < 0.1, `${ns} against ${routed}`);
  });
}
