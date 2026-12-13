// The files the implementation and the Board Emulator read beside the HDL (#4591, core/flow-files.js): the project's
// constraints (any family's format), then the memory images in natural order; none in build/, none that is not in the
// project folder, none in a design and simulation project.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONSTRAINTS_FILE, MEMORY_FILE, flowFiles } from '../core/flow-files.js';

const pj = (constraints, extra = {}) => ({ name: 'p', top: 'top', constraints, files: [], ...extra });

test('#4591 flowFiles: the constraints of every family\'s format, first', () => {
  for (const ext of ['ucf', 'pcf', 'lpf', 'cst', 'ccf', 'xdc']) {
    const c = `constraints/top.${ext}`;
    assert.deepEqual(flowFiles(pj(c), ['src/top.v', c, 'sim/tb.v']), [{ path: c, kind: 'constraints' }], ext);
    assert.ok(CONSTRAINTS_FILE.test(c), ext);
  }
});

test('#4591 flowFiles: the memory images after the constraints, in natural order; not build/\'s, not other data', () => {
  const tree = ['src/rom_10.mem', 'constraints/top.ucf', 'src/rom_2.mem', 'src/init.coe', 'data/font.HEX', 'build/x.mem', 'notes.txt', 'src/top.vhd', 'data.dat'];
  assert.deepEqual(flowFiles(pj('constraints/top.ucf'), tree), [
    { path: 'constraints/top.ucf', kind: 'constraints' },
    { path: 'data/font.HEX', kind: 'memory' },
    { path: 'src/init.coe', kind: 'memory' },
    { path: 'src/rom_2.mem', kind: 'memory' },
    { path: 'src/rom_10.mem', kind: 'memory' },
  ]);
  assert.ok(MEMORY_FILE.test('a.mem') && MEMORY_FILE.test('a.hex') && MEMORY_FILE.test('a.coe') && !MEMORY_FILE.test('a.txt'));
});

test('#4591 flowFiles: only the project\'s own constraints file, and only when it exists', () => {
  // another constraints file of the folder is not the project's: the flow does not read it
  assert.deepEqual(flowFiles(pj('constraints/top.ucf'), ['constraints/top.ucf', 'constraints/old.ucf']), [{ path: 'constraints/top.ucf', kind: 'constraints' }]);
  // a new project's path, its file not written yet
  assert.deepEqual(flowFiles(pj('constraints/top.ucf'), ['src/top.v']), []);
  assert.deepEqual(flowFiles(pj(null), ['constraints/top.ucf']), []);
  assert.deepEqual(flowFiles(pj(''), []), []);
});

test('#4591 flowFiles: none in a design and simulation project, none without a project', () => {
  assert.deepEqual(flowFiles(pj(null, { onBench: [] }), ['src/a.mem', 'constraints/top.ucf']), []);
  assert.deepEqual(flowFiles(null, ['constraints/top.ucf']), []);
  assert.deepEqual(flowFiles(undefined), []);
  // (the file tree left out: none)
  assert.deepEqual(flowFiles(pj('constraints/top.ucf')), []);
});

test('#6316 flowFiles: a multi-device project\'s FPGA nodes\' constraints, each in its node\'s folder (no project constraints of its own); not build/\'s', () => {
  // (several devices on its bench, #7925: what its bench holds, no type of project read)
  const sys = { name: 's', top: '', constraints: null, files: [], onBench: [{ id: 'F1', kind: 'fpga', board: 'basys2' }, { id: 'Z1', kind: 'fpga', board: 'zybo' }, { id: 'U1', kind: 'mcu', board: 'arduino-uno' }] };
  const tree = ['bench.circ.json', 'fpga/uart.vhd', 'fpga/uart.ucf', 'zybo/counter.xdc', 'uno/hello.asm', 'build/nodes/fpga/x.ucf', 'top.ucf'];
  assert.deepEqual(flowFiles(sys, tree), [{ path: 'fpga/uart.ucf', kind: 'constraints', node: 'fpga' }, { path: 'zybo/counter.xdc', kind: 'constraints', node: 'zybo' }]);
  // (an FPGA project: its own only, as before)
  assert.deepEqual(flowFiles(pj('top.ucf'), tree), [{ path: 'top.ucf', kind: 'constraints' }]);
});

test('#8300 flowFiles: a multi-device project\'s constraints file that is a device\'s too listed once, the device\'s', () => {
  // (blinky-fpga with a second Basys2, fpga, its silinx.json's constraints fpga's file: before, fpga's top.ucf twice)
  const sys = { name: 'b', top: '', constraints: 'fpga/constraints/top.ucf', files: [], onBench: [{ id: 'F1', kind: 'fpga', board: 'basys2' }, { id: 'F2', kind: 'fpga', board: 'basys2' }] };
  const tree = ['bench.circ.json', 'basys2/constraints/top.ucf', 'fpga/constraints/top.ucf', 'lib/top.vhd'];
  assert.deepEqual(flowFiles(sys, tree), [{ path: 'basys2/constraints/top.ucf', kind: 'constraints', node: 'basys2' }, { path: 'fpga/constraints/top.ucf', kind: 'constraints', node: 'fpga' }]);
  // (one in no device's folder, at the root: the project's, as before)
  assert.deepEqual(flowFiles({ ...sys, constraints: 'top.ucf' }, [...tree, 'top.ucf']).map((f) => f.path), ['top.ucf', 'basys2/constraints/top.ucf', 'fpga/constraints/top.ucf']);
});
