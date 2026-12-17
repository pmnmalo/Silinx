// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The side panel's tab a document brought to the front chooses (#8840, web/js/tasks.js pageOfDoc): the Simulation tab a test
// bench's source, a simulation, its coverage; the Design tab a drawing, a design source; the Implementation tab the Design
// Summary, iMPACT; none any other (I/O Pin Planning, the RTL schematic, the reports…).
import { test } from 'node:test';
import assert from 'node:assert/strict';
// (tasks.js in Node, as test/tasks.test.js loads it)
globalThis.addEventListener ??= () => {};
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
const { pageOfDoc } = await import('../web/js/tasks.js');

const MODS = [
  { name: 'counter', file: 'src/counter.vhd', role: 'design' },
  { name: 'tb_counter', file: 'sim/tb_counter.vhd', role: 'sim' },
  { name: 'tb_top', file: 'sim/tb_top.v', role: 'sim' },
  { name: 'top', file: 'src/top.sch', role: 'design' },
];
const file = (path) => ({ id: `file:${path}`, path });

test('#8840 a test bench\'s source, a simulation, its coverage: the Simulation tab', () => {
  assert.equal(pageOfDoc(file('sim/tb_counter.vhd'), MODS), 'sim');
  assert.equal(pageOfDoc(file('sim/tb_top.v'), MODS), 'sim');
  for (const id of ['isim:tb_counter', 'isim:tb_counter@post-route', 'syswaves', 'syssim:board', 'coverage:tb_counter']) assert.equal(pageOfDoc({ id }, MODS), 'sim', id);
});

test('#8840 a drawing, a design source (VHDL, Verilog, C): the Design tab', () => {
  assert.equal(pageOfDoc(file('src/counter.vhd'), MODS), 'design');
  // (a source the library does not hold yet: by its kind)
  assert.equal(pageOfDoc(file('src/new.v'), MODS), 'design');
  assert.equal(pageOfDoc(file('src/new.vhd'), []), 'design');
  assert.equal(pageOfDoc(file('cpu/main.c'), []), 'design');
  for (const id of ['sch:src/top.sch', 'fsm:src/m.fsm', 'asm:src/a.asm.json', 'circ:bench.circ.json', 'tt:src/t.tt', 'pn:src/p.pn', 'chdl:src/f.c', 'tr:src/a.vhd']) assert.equal(pageOfDoc({ id }, MODS), 'design', id);
});

test('#8840 the Design Summary, iMPACT: the Implementation tab', () => {
  for (const id of ['summary', 'summary:fpga', 'impact', 'impact:fpga']) assert.equal(pageOfDoc({ id }, MODS), 'impl', id);
});

test('#8840 any other document, or none: no tab chosen', () => {
  // (I/O Pin Planning, the design's, opened from the Implementation tab too, #8085; the RTL and Technology schematics, a
  // module's menu's too; the FPGA View; the reports)
  for (const id of ['pins', 'pins:fpga', 'rtl:top', 'tech:top', 'fpgaview', 'text:Power Report']) assert.equal(pageOfDoc({ id }, MODS), null, id);
  for (const p of ['build/top.syr', 'build/top_map.mrp', 'build/top.twr']) assert.equal(pageOfDoc(file(p), MODS), null, p);
  for (const d of [null, undefined, {}, { id: '' }, { id: 'find' }, { id: 'merge:x' }, { id: 'diff:a' }, { id: 'lab:1' }, file('src/top.ucf'), file('README.md'), file('data/rom.mem')]) assert.equal(pageOfDoc(d, MODS), null, JSON.stringify(d));
  // (a file document's path from its id when it has no path of its own)
  assert.equal(pageOfDoc({ id: 'file:sim/tb_counter.vhd' }, MODS), 'sim');
  assert.equal(pageOfDoc({ id: 'file:sim/tb_counter.vhd' }), 'design');   // (no modules known: by its kind)
  // (a test bench the library does not hold yet: its file's role)
  assert.equal(pageOfDoc(file('sim/tb_new.vhd'), [{ file: 'sim/tb_new.vhd', role: 'sim' }]), 'sim');
});
