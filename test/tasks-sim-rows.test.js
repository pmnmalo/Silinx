// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Simulation tab's rows under a device (#8650, web/js/tasks-sim-rows.js) on a compiled project: the device's roots as the
// Design pane's (the top first; no test bench, no Library module but its top, none of the bench's own in a project with a
// device, not the bench's circuit), its modules' hierarchy with each test bench's row under the module it tests (its row
// told which instance its unit under test is), one with none found after them; the top's icon; ids by a prefix.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile } from '../core/compile.js';
import { instancesOf } from '../core/hier-order.js';
import { deviceRoots, simRows } from '../web/js/tasks-sim-rows.js';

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
const appOf = (project) => ({
  S: { project },
  moduleInfo: (n) => { const m = lib.modules.get(String(n).toLowerCase()); return m ? { name: m.name, file: m.file, role: role(m.file), mod: m } : null; },
  instancesOf,
});
const PJ = { name: 'p', top: 'top', board: 'basys2', device: { part: 'xc3s250e', speed: '-4', package: 'cp132' } };
const BENCHES = ['tb_empty', 'tb_inv', 'tb_mid', 'tb_top'];
const bench = (name, inst) => ({ label: name, bench: true, inst, children: [] });
// (the rows as `depth label`, a test bench's `[label] its unit under test's instance`)
const lines = (defs, d = 0) => defs.flatMap((r) => [`${'  '.repeat(d)}${r.bench ? `[${r.label}] ${r.inst}` : `${r.label} ${r.ico}`}`, ...lines(r.children, d + 1)]);

test('#8650 the device\'s roots: the top first, no test bench, no Library module but its top, none of the bench\'s own', () => {
  assert.deepEqual(deviceRoots(appOf(PJ), lib, 'top'), ['top', 'spare']);
  // (a Library module the top: its root)
  assert.deepEqual(deviceRoots(appOf({ ...PJ, top: 'shared' }), lib, 'shared'), ['shared', 'spare', 'top']);
  // (the top one of the bench's own, a single device's src/: its root)
  assert.deepEqual(deviceRoots(appOf({ ...PJ, top: 'onbench' }), lib, 'onbench'), ['onbench', 'spare', 'top']);
  // (a project with no device, a Circuit project: the bench's own modules its roots)
  assert.ok(deviceRoots(appOf({ name: 'c', onBench: [] }), lib, '').includes('onbench'));
  assert.deepEqual(deviceRoots(appOf(PJ), null, 'top'), []);
});

test('#8650 each test bench\'s row under the module it tests, a submodule\'s under its first row; the rest after; the top\'s icon', () => {
  const app = appOf(PJ);
  const rows = simRows(app, { roots: deviceRoots(app, lib, 'top'), benches: BENCHES, bench, top: 'top' });
  assert.deepEqual(lines(rows), [
    'top moduleTop', '  [tb_top] uut',
    '  m1 : mid module', '    [tb_mid] dut', '    i1 : inv module', '      [tb_inv] x',
    '  u2 : inv module',
    'spare module',
    '[tb_empty] null',
  ]);
  assert.ok(rows.every((r) => !('id' in r)), 'no ids without a prefix');
  // (with a prefix: each module row's id its path)
  const ids = simRows(app, { roots: ['top'], benches: [], bench, top: 'top', id: 'sim-m-fpga' });
  assert.deepEqual([ids[0].id, ...ids[0].children.map((c) => c.id), ids[0].children[0].children[0].id], ['sim-m-fpga/top', 'sim-m-fpga/top/m1', 'sim-m-fpga/top/u2', 'sim-m-fpga/top/m1/i1']);
});

test('#8650 regression: no test bench flat under the device beside the others when it tests a submodule', () => {
  const app = appOf(PJ);
  const rows = simRows(app, { roots: deviceRoots(app, lib, 'top'), benches: BENCHES, bench, top: 'top' });
  assert.deepEqual(rows.filter((r) => r.bench).map((r) => r.label), ['tb_empty']);
});
