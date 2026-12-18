// A System as a project's top (#5402, core/bench-top.js): refused in a release, in a design and simulation project and
// (#6714) in an FPGA project (a multi-device project is made by a second device on its bench, #6906); a System
// project's top its System again, what it kept kept; a module of a multi-device project as the top: its FPGA node's top
// module, the System still the project's top (#5583).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setBuildChannel, SYSTEMS_OFF } from '../core/build-channel.js';
import { systemTopRefusal, toSystemTop, nodeTop, nodeUntop, nodesWithTop, programFirmware, NODE_UNSET_REFUSAL } from '../core/bench-top.js';
import { newProjectJson } from '../core/project-defaults.js';
import { newSystem } from '../core/bench-doc.js';
import { asSystemProject } from '../core/project-start.js';
import { resolveBoard } from '../core/devices.js';

// (several devices on its bench: a multi-device project, no profile, #7925 A3)
const TWO = [{ id: 'fpga', kind: 'fpga', board: 'nexys2', type: null }, { id: 'uno', kind: 'mcu', board: 'arduino-uno', type: null }];
const fpga = () => ({ ...newProjectJson('p', { board: 'nexys2', device: resolveBoard('nexys2').device }), top: 'blinky' });

test('#5402 #6714 a System as the top: refused in a release, in a design project and in an FPGA project, with the interface\'s messages', () => {
  setBuildChannel('release');
  assert.equal(systemTopRefusal(fpga()), SYSTEMS_OFF);
  setBuildChannel('dev');
  assert.equal(systemTopRefusal({ name: 'd', kind: 'design', onBench: [] }), 'the project \'d\' has no device on its bench: its top is a drawing (devices placed on its bench make the bench its top)');
  // (#7925: its kind not read; read without its bench, one FPGA's)
  assert.equal(systemTopRefusal({ name: 'd', kind: 'design' }), 'the project \'d\' has no bench of several devices: a bench of several devices is its project\'s top (bench.circ.json); place a second device on it (#6906; the MCP\'s edit_circuit)');
  // (#7892: its bench asked, not its kind: one with no device on it, its profile FPGA)
  assert.equal(systemTopRefusal({ ...fpga(), onBench: [] }), 'the project \'p\' has no device on its bench: its top is a drawing (devices placed on its bench make the bench its top)');
  // (#6714 regression: an FPGA project no longer made a multi-device project through a System document)
  assert.equal(systemTopRefusal(fpga()), 'the project \'p\' has no bench of several devices: a bench of several devices is its project\'s top (bench.circ.json); place a second device on it (#6906; the MCP\'s edit_circuit)');
  assert.equal(systemTopRefusal({ ...asSystemProject(fpga()), onBench: TWO }), null);
});

test('#5402 a multi-device project\'s top its System again: nothing written, what it kept kept', () => {
  setBuildChannel('dev');
  const sys = { ...asSystemProject(fpga()), onBench: TWO, top: 'blinky', fpga: { board: 'nexys2' } };
  const r = toSystemTop(sys, 'bench.circ.json');
  assert.deepEqual([r.pj.onBench, r.pj.board, r.pj.top, r.file, r.pj.fpga, 'write' in r], [TWO, null, '', 'bench.circ.json', { board: 'nexys2' }, false]);
});

test('#5583 a module of a multi-device project as the top: its FPGA node\'s top module, the System still the project\'s top; refused outside an FPGA node\'s folder', () => {
  setBuildChannel('dev');
  const sys = { ...newSystem('lab'), nodes: [
    { id: 'fpga', kind: 'fpga', module: 'Uart', board: 'basys2', variant: '100', lang: 'vhdl', interfaces: [] },
    { id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'uno/a.hex', lang: 'c', interfaces: [] }] };
  // (another module of its folder: now its top, the document's only change)
  const a = nodeTop(sys, 'blinky', 'fpga/blinky.vhd');
  assert.deepEqual([a.node, a.text, a.system.nodes[0].module, a.system.nodes.map((n) => n.id)], ['fpga', '\'blinky\' is now fpga\'s top module (the bench stays the project\'s top)', 'blinky', ['fpga', 'uno']]);
  // (its constraints file its new top's, #8302: none yet, its I/O Pin Planning makes it)
  const { constraints, ...rest } = a.system.nodes[0];
  assert.equal(constraints, 'fpga/constraints/blinky.ucf');
  assert.deepEqual({ ...rest, module: 'Uart' }, { ...sys.nodes[0], x: 0, y: 0 });   // (normalized: its place)
  assert.equal(sys.nodes[0].module, 'Uart', 'the System given unchanged');
  // (its top already, whatever its case: nothing to write)
  assert.deepEqual(nodeTop(sys, 'uart', 'fpga/uart.vhd'), { system: null, node: 'fpga', text: '\'uart\' is already fpga\'s top module' });
  // refused: a module in no node's folder, in a microcontroller's
  assert.deepEqual(nodeTop(sys, 'blinky', 'src/blinky.vhd'), { error: '\'blinky\' is in no board\'s folder of the bench: with several devices on the bench the project\'s top is its bench, and an FPGA board\'s top module is a module of its folder' });
  assert.deepEqual(nodeTop(sys, 'blinky', null), { error: '\'blinky\' is in no board\'s folder of the bench: with several devices on the bench the project\'s top is its bench, and an FPGA board\'s top module is a module of its folder' });
  assert.deepEqual(nodeTop(sys, 'ctl', 'uno/ctl.vhd'), { error: 'uno/ctl.vhd is no program of uno (an .ino, a C or C++ source, or an assembly program)' });
  assert.equal(NODE_UNSET_REFUSAL, 'with several devices on the bench the project\'s top is its bench: Unset as Top Module unsets an FPGA board\'s top module');
});

test('#7533 a device\'s top unset: the FPGA node whose folder holds it none then, the others kept (one of the same name too); refusals', () => {
  setBuildChannel('dev');
  const sys = { ...newSystem('lab'), nodes: [
    { id: 'f1', kind: 'fpga', module: 'Bool', board: 'basys2', variant: '100', lang: 'vhdl', interfaces: [] },
    { id: 'f2', kind: 'fpga', module: 'bool', board: 'nexys2', variant: '500', lang: 'vhdl', interfaces: [] },
    { id: 'f3', kind: 'fpga', module: 'other', board: 'nexys2', variant: '500', lang: 'vhdl', interfaces: [] },
    { id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'uno/a.hex', lang: 'c', interfaces: [] }] };
  const tops = (s) => s.nodes.map((n) => n.module ?? n.firmware ?? null);
  assert.deepEqual([nodesWithTop(sys, 'BOOL'), nodesWithTop(sys, 'other'), nodesWithTop(sys, 'none')], [['f1', 'f2'], ['f3'], []]);
  // (by its file: f2's bool, f1's kept)
  const a = nodeUntop(sys, 'bool', 'f2/bool.vhd');
  assert.deepEqual([a.node, a.text, tops(a.system)], ['f2', '\'bool\' is no longer f2\'s top module: f2 has none (Set as Top Module makes one; the bench stays the project\'s top)', ['Bool', null, 'other', 'uno/a.hex']]);
  assert.deepEqual(tops(sys), ['Bool', 'bool', 'other', 'uno/a.hex'], 'the System given unchanged');
  // (no file: the one node whose top it is; set again by nodeTop)
  const b = nodeUntop(sys, 'other');
  assert.deepEqual([b.node, tops(b.system)], ['f3', ['Bool', 'bool', null, 'uno/a.hex']]);
  assert.equal(nodeTop(b.system, 'other', 'f3/other.vhd').system.nodes[2].module, 'other');
  // refused: two nodes' top and no file; a module that is no node's top; a file in another node's folder
  assert.deepEqual(nodeUntop(sys, 'bool'), { error: '\'bool\' is the top module of f1, f2: say which board\'s top it is no longer' });
  assert.deepEqual(nodeUntop(sys, 'none'), { error: `'none' is the top module of no FPGA board of the bench: ${NODE_UNSET_REFUSAL}` });
  assert.deepEqual(nodeUntop(sys, 'other', 'f1/other.vhd'), { error: `'other' is the top module of no FPGA board of the bench: ${NODE_UNSET_REFUSAL}` });
});

test('#7197 a microcontroller\'s program as its top: its firmware built from it (an Arduino\'s .hex, a MicroPython\'s .py itself); refused for another file', () => {
  setBuildChannel('dev');
  const sys = { ...newSystem('lab'), nodes: [
    { id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'uno/blink.hex', lang: 'c', interfaces: [] },
    { id: 'pico', kind: 'mcu', board: 'pico', firmware: 'pico/main.py', lang: 'micropython', interfaces: [] },
    { id: 'term', kind: 'terminal', interfaces: [] }] };
  const a = nodeTop(sys, null, 'uno/lab.ino');
  assert.deepEqual([a.node, a.firmware, a.text, a.system.nodes[0].firmware], ['uno', 'uno/build/lab.hex', 'uno/lab.ino is now uno\'s program, its top (its firmware uno/build/lab.hex)', 'uno/build/lab.hex']);
  assert.equal(sys.nodes[0].firmware, 'uno/blink.hex', 'the System given unchanged');
  assert.equal(nodeTop(sys, null, 'uno/asm/fast.asm').firmware, 'uno/build/fast.hex', 'in a folder of its own: its .hex in the node\'s build/ (#7787)');
  assert.deepEqual(nodeTop(sys, null, 'uno/blink.asm'), { system: null, node: 'uno', text: 'uno/blink.asm is already uno\'s program' });
  assert.equal(nodeTop(sys, null, 'pico/app.py').system.nodes[1].firmware, 'pico/app.py');
  assert.deepEqual(nodeTop(sys, null, 'pico/main.py'), { system: null, node: 'pico', text: 'pico/main.py is already pico\'s program' });
  assert.deepEqual(nodeTop(sys, null, 'pico/main.c'), { error: 'pico/main.c is no program of pico (a MicroPython .py)' });
  assert.deepEqual(nodeTop(sys, null, 'uno/notes.txt'), { error: 'uno/notes.txt is no program of uno (an .ino, a C or C++ source, or an assembly program)' });
  assert.deepEqual(nodeTop(sys, null, 'term/x.py'), { error: '\'term/x.py\' is in the folder of term, a Serial terminal node: only an FPGA node has a top module, a microcontroller a program' });
  // (a PIC24's C, an STM32's: their .hex, their .elf)
  assert.deepEqual(programFirmware({ id: 'pic', board: 'explorer-1632' }, 'pic/main.c'), { firmware: 'pic/build/main.hex' });
  assert.deepEqual(programFirmware({ id: 'st', board: 'nucleo-f401re' }, 'st/main.c'), { firmware: 'st/main.elf' });
});

test('#8228 a Library module as a board\'s top: the board said (its row\'s) sets and unsets it, it listed then; the one board listing it when none is said; refusals', () => {
  setBuildChannel('dev');
  const sys = { ...newSystem('lab'), nodes: [
    { id: 'basys2', kind: 'fpga', module: 'top', modules: ['top'], board: 'basys2', variant: '250', lang: 'vhdl', interfaces: [] },
    { id: 'fpga', kind: 'fpga', board: 'basys2', variant: '250', lang: 'vhdl', interfaces: [] },
    { id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'uno/a.hex', lang: 'c', interfaces: [] }] };
  // (before #8228: refused, a Library module's file in no board's folder)
  const a = nodeTop(sys, 'top', 'lib/top.vhd', { node: 'fpga' });
  assert.deepEqual([a.node, a.text, a.system.nodes[1].module, a.system.nodes[1].modules], ['fpga', '\'top\' is now fpga\'s top module (the bench stays the project\'s top)', 'top', ['top']]);
  assert.equal(sys.nodes[1].module, undefined, 'the System given unchanged');
  assert.deepEqual(nodeTop(sys, 'top', 'lib/top.vhd', { node: 'basys2' }), { system: null, node: 'basys2', text: '\'top\' is already basys2\'s top module' });
  // (no board said: the one FPGA board listing it; a module of its folder with its own board, as before)
  assert.equal(nodeTop({ ...sys, nodes: [{ ...sys.nodes[0], module: null }, sys.nodes[1]] }, 'top', 'lib/top.vhd').node, 'basys2');
  assert.equal(nodeTop(sys, 'knight', 'basys2/src/knight.vhd', { node: 'basys2' }).system.nodes[0].module, 'knight');
  // unset: the board said, else the one board whose top it is (its file the Library's)
  const u = nodeUntop(a.system, 'top', 'lib/top.vhd', { node: 'basys2' });
  assert.deepEqual([u.node, u.system.nodes.map((n) => n.module ?? null)], ['basys2', [null, 'top', null]]);
  assert.equal(nodeUntop(sys, 'top', 'lib/top.vhd').node, 'basys2');
  // refusals
  assert.deepEqual(nodeUntop(a.system, 'top', 'lib/top.vhd'), { error: '\'top\' is the top module of basys2, fpga: say which board\'s top it is no longer' });
  assert.deepEqual(nodeUntop(sys, 'top', 'lib/top.vhd', { node: 'fpga' }), { error: '\'top\' is not fpga\'s top module (it is basys2\'s)' });
  assert.deepEqual(nodeTop(sys, 'top', 'lib/top.vhd', { node: 'nexys9' }), { error: 'no board \'nexys9\' on the bench (basys2, fpga, uno)' });
  assert.deepEqual(nodeTop(sys, 'knight', 'basys2/src/knight.vhd', { node: 'fpga' }), { error: '\'knight\' is neither in fpga\'s folder nor in the Library' });
  assert.deepEqual(nodeTop(sys, 'lone', 'src/lone.vhd', { node: 'fpga' }), { error: '\'lone\' is neither in fpga\'s folder nor in the Library' });
  assert.deepEqual(nodeTop(a.system, 'top', 'lib/top.vhd'), { error: '\'top\' is a Library module: say which board\'s top it is (basys2, fpga)' });
  assert.deepEqual(nodeTop(sys, 'shared', 'lib/shared.vhd'), { error: '\'shared\' is a Library module: say which board\'s top it is (none lists it)' });
});
