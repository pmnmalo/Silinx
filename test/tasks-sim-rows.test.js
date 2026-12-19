// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Simulation tab's rows (#8875, web/js/tasks-sim-rows.js) on a compiled project: the test benches alone, one under the
// other in the order given (no module's row of the design: #8650's tree gone), each told the module it tests and named with
// it, `tb : module` (#9131; none: its name alone), its instances under it as SSim's (`inst : module`, its unit under test's among them, a
// circuit's parts none); the instances' names as the Design pane's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile } from '../core/compile.js';
import { instancesOf } from '../core/hier-order.js';
import { benchLabel, benchRows, benchUuts, instLabel } from '../web/js/tasks-sim-rows.js';
import { designState } from '../web/js/state-design.js';

const V = {
  'basys2/src/top.v': 'module top(input a, output y, output z);\n  mid m1(.a(a), .y(y));\n  inv u2(.a(a), .y(z));\nendmodule\n',
  'basys2/src/mid.v': 'module mid(input a, output y);\n  inv i1(.a(a), .y(y));\nendmodule\n',
  'basys2/src/inv.v': 'module inv(input a, output y);\n  assign y = ~a;\nendmodule\n',
  'basys2/src/spare.v': 'module spare(input a, output y);\n  assign y = a;\nendmodule\n',
  'lib/shared.v': 'module shared(input a, output y);\n  assign y = a;\nendmodule\n',
  'src/onbench.v': 'module onbench(input a, output y);\n  assign y = a;\nendmodule\n',
  'basys2/sim/tb_top.v': 'module tb_top;\n  reg a; wire y, z;\n  top uut(.a(a), .y(y), .z(z));\nendmodule\n',
  'basys2/sim/tb_mid.v': 'module tb_mid;\n  reg a; wire y;\n  mid dut(.a(a), .y(y));\n  inv helper(.a(a), .y());\nendmodule\n',
  'basys2/sim/tb_inv.v': 'module tb_inv;\n  reg a; wire y;\n  inv x(.a(a), .y(y));\nendmodule\n',
  'basys2/sim/tb_empty.v': 'module tb_empty;\n  initial $finish;\nendmodule\n',
};
const lib = compile(Object.entries(V).map(([p, text]) => ({ path: p, lang: 'verilog', role: /\/sim\//.test(p) ? 'sim' : 'design', text })));
const role = (f) => (/\/sim\//.test(f) ? 'sim' : 'design');
const appOf = () => ({
  moduleInfo: (n) => { const m = lib.modules.get(String(n).toLowerCase()); return m ? { name: m.name, file: m.file, role: role(m.file), mod: m } : null; },
  instancesOf,
});
const BENCHES = ['tb_empty', 'tb_inv', 'tb_mid', 'tb_top'];
const bench = ({ name, uut, label, children }) => ({ name, label, uut, children });
// (the rows as `depth label`)
const lines = (defs, d = 0) => defs.flatMap((r) => [`${'  '.repeat(d)}${r.label}`, ...lines(r.children, d + 1)]);

test('#8875 the test benches alone, one under the other, each naming the module it tests; its instances under it, its unit under test\'s among them', () => {
  const rows = benchRows(appOf(), BENCHES, bench);
  assert.deepEqual(lines(rows), [
    'tb_empty',
    'tb_inv : inv', '  x : inv',
    'tb_mid : mid', '  dut : mid', '    i1 : inv', '  helper : inv',
    'tb_top : top', '  uut : top', '    m1 : mid', '      i1 : inv', '    u2 : inv',
  ]);
  assert.deepEqual(rows.map((r) => r.uut), [null, 'inv', 'mid', 'top']);
  // (the design's modules no rows of their own: spare, the top, none at the list's level)
  assert.deepEqual(rows.map((r) => r.name), BENCHES);
  // (the instances' rows: modules, names not translated)
  assert.ok(rows[3].children.every((c) => c.ico === 'module' && c.raw));
  // (no test bench: no row)
  assert.deepEqual(benchRows(appOf(), [], bench), []);
});

test('#8875 a circuit\'s parts no rows; a test bench of a part tests no module of the design', () => {
  const before = designState.partModules;
  designState.partModules = new Set(['inv']);
  try {
    assert.deepEqual(lines(benchRows(appOf(), ['tb_inv', 'tb_mid'], bench)), ['tb_inv', 'tb_mid : mid', '  dut : mid']);
  } finally { designState.partModules = before; }
});

test('#9131 a test bench\'s row\'s name, the module it tests after it; an instance\'s name', () => {
  assert.equal(benchLabel('tb01', 'main'), 'tb01 : main');
  assert.equal(benchLabel('tb01', null), 'tb01');
  // (the module each one tests, SSim's Instances' rows: none, null)
  assert.deepEqual([...benchUuts(appOf(), BENCHES)], [['tb_empty', null], ['tb_inv', 'inv'], ['tb_mid', 'mid'], ['tb_top', 'top']]);
  assert.deepEqual([...benchUuts(appOf(), [])], []);
  assert.equal(instLabel('uut', 'clock'), 'uut : clock');
  assert.equal(instLabel('Clock', 'clock'), 'clock');
});
