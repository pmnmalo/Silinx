// Check Syntax of one C source of an FPGA's project (#8865, core/c-syntax.js): Silinx HLS's checks, then, when they pass,
// the errors of its HDL's making (the Design pane's, core/view-hdl.js), with the same messages; its HDL not made when the
// checks already fail; the simulation's C (its role sim, sim/'s by its path, or one including svdpi.h) never made into
// HDL and checked as the DPI's C.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkCFile, cCheckerName } from '../core/c-syntax.js';
import { viewHdl, roleIn, isSimC } from '../core/view-hdl.js';

const CALLS_SV = 'int ref_of(int a);\nint expect_of(int a) { return ref_of(a) * 10; }\n';
const msgs = r => r.diagnostics.map(d => `${d.severity} ${d.file}:${d.line}:${d.col}: ${d.message}`);

test('#8865 checkCFile: a function declared, never defined: the HDL\'s error, as viewHdl says it (it passed before)', () => {
  const r = checkCFile('src/model.c', CALLS_SV);
  assert.deepEqual([r.checker, r.top, msgs(r)], ['Silinx HLS', 'expect_of', ["error src/model.c:2:31: 'ref_of' is declared but not defined"]]);
  // (the same message as the HDL's making, which the Design pane and the flows give)
  assert.deepEqual(viewHdl('src/model.c', CALLS_SV).errors, ["src/model.c: line 2: 'ref_of' is declared but not defined"]);
});

test('#8865 checkCFile: a clean source, no diagnostic; a front end\'s error alone (no HDL made, nothing said twice)', () => {
  assert.deepEqual(msgs(checkCFile('src/add.c', 'int add(int a, int b) { return a + b; }\n')), []);
  const bad = checkCFile('src/bad.c', 'int f(int a) { return a + q; }\n');
  assert.deepEqual(msgs(bad), ["error src/bad.c:1:27: 'q' is not declared"]);
  // (a warning of HLS's checks kept, its HDL's errors after it)
  const w = checkCFile('src/w.c', '#include <stdio.h>\nint g(int a);\nint f(int a) { printf("x"); return g(a); }\n');
  assert.deepEqual(msgs(w), ['warning src/w.c:3:16: printf is ignored by synthesis (it only prints in C simulation)', "error src/w.c:3:36: 'g' is declared but not defined"]);
});

test('#8865 the simulation\'s C: no HDL made, checked as the DPI\'s C (svdpi.h\'s types known, its errors said)', () => {
  // (its role: the project's list, else its path's: sim/, tb/, test/, tb_…)
  assert.deepEqual([roleIn({ files: [{ path: 'src/m.c', role: 'sim' }] }, 'src/m.c'), roleIn({}, 'basys2/sim/m.c'), roleIn({}, 'tb/m.c'), roleIn(null, 'src/m.c')], ['sim', 'sim', 'sim', 'design']);
  assert.deepEqual([isSimC('sim/m.c', '', 'sim'), isSimC('src/m.c', '#include "svdpi.h"\n', 'design'), isSimC('src/m.c', '', 'design'), isSimC('sim/m.v', '', 'sim')], [true, true, false, false]);
  assert.equal(viewHdl('sim/model.c', CALLS_SV, { role: 'sim' }), null);
  const r = checkCFile('sim/model.c', CALLS_SV, { role: 'sim' });
  assert.deepEqual([r.checker, r.top, msgs(r)], ['DPI C', null, []]);
  // (malloc and free: the C simulation's, no hardware's)
  assert.deepEqual(msgs(checkCFile('sim/m.c', '#include <stdlib.h>\nint f(int n) { int *p = malloc(n); free(p); return n; }\n', { role: 'sim' })), []);
  const v = checkCFile('src/vec.c', '#include "svdpi.h"\nvoid swap(const svBitVecVal *x, svBitVecVal *y) { y[0] = x[1]; }\nint bad(int a) { return b; }\n');
  assert.deepEqual([v.checker, msgs(v)], ['DPI C', ["error src/vec.c:3:25: 'b' is not declared"]]);
  assert.deepEqual([cCheckerName('sim/a.c', '', 'sim'), cCheckerName('src/a.c', '', 'design')], ['DPI C', 'Silinx HLS']);
});
