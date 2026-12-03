// A System as a project's top (#5402, core/system-top.js): refused in a release, in a design and simulation project and
// (#6714) in an FPGA project (a multi-device project is made by a second device on its bench, #6906); a System
// project's top its System again, what it kept kept; a module of a multi-device project as the top: its FPGA node's top
// module, the System still the project's top (#5583).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setBuildChannel, SYSTEMS_OFF } from '../core/build-channel.js';
import { systemTopRefusal, toSystemTop, nodeTop, NODE_UNSET_REFUSAL } from '../core/system-top.js';
import { newProjectJson } from '../core/project-defaults.js';
import { newSystem } from '../core/system-doc.js';
import { asSystemProject } from '../core/project-kind.js';
import { resolveBoard } from '../core/devices.js';

const fpga = () => ({ ...newProjectJson('p', { board: 'nexys2', device: resolveBoard('nexys2').device }), top: 'blinky' });

test('#5402 #6714 a System as the top: refused in a release, in a design project and in an FPGA project, with the interface\'s messages', () => {
  setBuildChannel('release');
  assert.equal(systemTopRefusal(fpga()), SYSTEMS_OFF);
  setBuildChannel('dev');
  assert.equal(systemTopRefusal({ kind: 'design' }), 'a design and simulation project\'s top is a drawing: a System is a multi-device project\'s top (New Project ▸ System)');
  // (#6714 regression: an FPGA project no longer made a multi-device project through a System document)
  assert.equal(systemTopRefusal(fpga()), 'the project \'p\' is no multi-device project: a multi-device project\'s top is its bench (bench/bench.circ.json), a second device placed on it makes it one (#6906; the MCP\'s edit_circuit)');
  assert.equal(systemTopRefusal(asSystemProject(fpga())), null);
});

test('#5402 a multi-device project\'s top its System again: nothing written, what it kept kept', () => {
  setBuildChannel('dev');
  const sys = { ...asSystemProject(fpga()), top: 'blinky', fpga: { board: 'nexys2' } };
  const r = toSystemTop(sys, 'bench/bench.circ.json');
  assert.deepEqual([r.pj.profile, r.pj.board, r.pj.top, r.file, r.pj.fpga, 'write' in r], ['system', null, '', 'bench/bench.circ.json', { board: 'nexys2' }, false]);
});

test('#5583 a module of a multi-device project as the top: its FPGA node\'s top module, the System still the project\'s top; refused outside an FPGA node\'s folder', () => {
  setBuildChannel('dev');
  const sys = { ...newSystem('lab'), nodes: [
    { id: 'fpga', kind: 'fpga', module: 'Uart', board: 'basys2', variant: '100', lang: 'vhdl', interfaces: [] },
    { id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'uno/a.hex', lang: 'c', interfaces: [] }] };
  // (another module of its folder: now its top, the document's only change)
  const a = nodeTop(sys, 'blinky', 'fpga/blinky.vhd');
  assert.deepEqual([a.node, a.text, a.system.nodes[0].module, a.system.nodes.map((n) => n.id)], ['fpga', '\'blinky\' is now fpga\'s top module (the System lab stays the project\'s top)', 'blinky', ['fpga', 'uno']]);
  assert.deepEqual({ ...a.system.nodes[0], module: 'Uart' }, { ...sys.nodes[0], x: 0, y: 0 });   // (normalized: its place)
  assert.equal(sys.nodes[0].module, 'Uart', 'the System given unchanged');
  // (its top already, whatever its case: nothing to write)
  assert.deepEqual(nodeTop(sys, 'uart', 'fpga/uart.vhd'), { system: null, node: 'fpga', text: '\'uart\' is already fpga\'s top module' });
  // refused: a module in no node's folder, in a microcontroller's
  assert.deepEqual(nodeTop(sys, 'blinky', 'src/blinky.vhd'), { error: '\'blinky\' is in no board\'s folder of the bench: a multi-device project\'s top is its bench, and an FPGA board\'s top module is a module of its folder' });
  assert.deepEqual(nodeTop(sys, 'blinky', null), { error: '\'blinky\' is in no board\'s folder of the bench: a multi-device project\'s top is its bench, and an FPGA board\'s top module is a module of its folder' });
  assert.deepEqual(nodeTop(sys, 'ctl', 'uno/ctl.vhd'), { error: '\'ctl\' is in the folder of uno, a Microcontroller node: only an FPGA node has a top module' });
  assert.equal(NODE_UNSET_REFUSAL, 'a multi-device project\'s top is its System, and each FPGA node always has a top module: Set as Top Module on another module of its folder changes it');
});
