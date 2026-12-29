// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// The MCP's side of #8614: an ASM chart's ⋮ Encoding (set_fsm encoding on a .asm.json: binary, gray, onehot, enum, never
// the user's codes), Arrange of an ASM chart and of a state diagram (set_fsm arrange, through core/asm-arrange.js and
// core/fsm.js arrangeFsm, as the editors' toolbars), and a truth table's Algebra from Module (set_output_logic
// from_module, through core/logic.js truthTableFromModule and withModuleTable, the editor's console line); the drawing
// written and its HDL made again; the refusals and their messages.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { newModel } from '../core/asm.js';
import { asmLayout } from '../core/asm-layout.js';
import { autoLayout } from '../core/fsm.js';
import { mcpTools } from './mcp-tools.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-arrange-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const { call, ok } = mcpTools(handle, { data: unlabelled });
const no = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); return r.text; };
const saved = async (pj, f) => JSON.parse((await ok('read_file', { project: pj, path: f })).text);

const machine = {
  name: 'me', lang: 'verilog', inputs: [{ name: 'go', width: 1 }], outputs: [{ name: 'z', width: 1, default: '0' }],
  states: [{ id: 'a', name: 'A', x: 0, y: 0 }, { id: 'b', name: 'B', x: 0, y: 0 }, { id: 'c', name: 'C', x: 0, y: 0, outputs: { z: '1' } }],
  transitions: [{ id: 't1', from: 'a', to: 'b', cond: 'go', bend: 40 }, { id: 't2', from: 'b', to: 'c', cond: 'go' }, { id: 't3', from: 'c', to: 'a', cond: 'go' }], initial: 'a',
};

test('#8614 set_fsm encoding of an ASM chart: binary, gray, onehot, enum as its ⋮ Encoding, its HDL made again; the user\'s refused', async () => {
  const pj = 'asmenc', F = 'src/ctl.asm.json', H = 'src/ctl.v';
  await ok('new_project', { name: pj });
  await ok('write_file', { project: pj, path: F, text: JSON.stringify(newModel('ctl', 'verilog'), null, 2) });
  const set = (args) => call('set_fsm', { action: 'encoding', project: pj, path: F, ...args });
  assert.deepEqual(await set({ encoding: 'onehot' }), { isError: false, text: `Encoding set: onehot: IDLE = 001, RUN = 010, FINISH = 100\n${H} updated from ${F}`,
    data: { project: pj, path: F, encoding: 'onehot', codes: { IDLE: '001', RUN: '010', FINISH: '100' }, hdl: { file: H, written: true } } });
  assert.equal((await saved(pj, F)).encoding, 'onehot');
  assert.match((await ok('read_file', { project: pj, path: H })).text, /3'b100/);
  assert.equal((await set({ encoding: 'gray' })).text.split('\n')[0], 'Encoding set: gray: IDLE = 00, RUN = 01, FINISH = 11');
  // (the same again: nothing written)
  assert.deepEqual(await set({ encoding: 'gray' }), { isError: false, text: 'The encoding is already this: gray: IDLE = 00, RUN = 01, FINISH = 11',
    data: { project: pj, path: F, encoding: 'gray', codes: { IDLE: '00', RUN: '01', FINISH: '11' } } });
  assert.equal((await set({ encoding: 'enum' })).text.split('\n')[0], 'Encoding set: enum');
  // refused, nothing written
  const user = 'set_fsm: src/ctl.asm.json: an ASM chart\'s encoding is binary, gray, onehot, enum: its states take no codes of the user\'s';
  assert.equal(await no('set_fsm', { action: 'encoding', project: pj, path: F, encoding: 'user' }), user);
  assert.equal(await no('set_fsm', { action: 'encoding', project: pj, path: F, codes: { IDLE: '11' } }), user);
  assert.equal(await no('set_fsm', { action: 'encoding', project: pj, path: F }), 'set_fsm: give encoding');
  assert.equal((await saved(pj, F)).encoding, 'enum');
  assert.equal(await no('set_fsm', { action: 'encoding', project: pj, path: 'src/ctl.v', encoding: 'gray' }), 'set_fsm: src/ctl.v: not a state diagram (.fsm.json) nor an ASM chart (.asm.json)');
});

test('#8614 set_fsm arrange: an ASM chart\'s boxes where asmLayout puts them, a state diagram\'s states where autoLayout does, the bends dropped', async () => {
  const pj = 'arrange', A = 'src/ctl.asm.json', F = 'src/me.fsm.json';
  await ok('new_project', { name: pj });
  const chart = newModel('ctl', 'verilog');
  for (const n of chart.nodes) { n.x = 0; n.y = 0; }
  chart.edges[0].points = [[10, 10]];
  await ok('write_file', { project: pj, path: A, text: JSON.stringify(chart, null, 2) });
  const want = Object.fromEntries(asmLayout(chart).nodes.map((n) => [n.id, [n.x, n.y]]));
  assert.deepEqual(await call('set_fsm', { action: 'arrange', project: pj, path: A }), { isError: false, text: `${A} arranged: 6 box(es) laid out again`,
    data: { project: pj, path: A, positions: want, hdl: { file: 'src/ctl.v', written: false } } });
  const a = await saved(pj, A);
  assert.deepEqual(Object.fromEntries(a.nodes.map((n) => [n.id, [n.x, n.y]])), want);
  assert.ok(a.edges.every((e) => !('points' in e)));

  await ok('write_file', { project: pj, path: F, text: JSON.stringify({ ...machine, entryAngle: 1 }, null, 2) });
  const wantF = Object.fromEntries(autoLayout(machine).states.map((s) => [s.id, [s.x, s.y]]));
  assert.deepEqual(await call('set_fsm', { action: 'arrange', project: pj, path: F }), { isError: false, text: `${F} arranged: 3 state(s) laid out again`,
    data: { project: pj, path: F, positions: wantF, hdl: { file: 'src/me.v', written: false } } });
  const f = await saved(pj, F);
  assert.ok(!('entryAngle' in f) && f.transitions.every((t) => !('bend' in t)));
  // refused
  assert.equal(await no('set_fsm', { action: 'arrange', project: pj, path: 'src/me.v' }), 'set_fsm: src/me.v: not a state diagram (.fsm.json) nor an ASM chart (.asm.json)');
  assert.equal(await no('set_fsm', { action: 'arrange', project: pj, path: 'src/none.fsm.json' }), `set_fsm: no file 'src/none.fsm.json' in the project '${pj}'`);
});

test('#8614 set_output_logic from_module: Algebra from Module, the table replaced by a module\'s truth table; refused: its own, a sequential one, with other arguments', async () => {
  const pj = 'algebra', T = 'src/tt.bool.json', H = 'src/tt.v';
  await ok('new_project', { name: pj });
  await ok('write_file', { project: pj, path: 'src/and2.v', text: 'module and2(input a, input b, output y); assign y = a & b; endmodule\n' });
  await ok('write_file', { project: pj, path: 'src/cnt.v', text: 'module cnt(input clk, output reg q); always @(posedge clk) q <= ~q; endmodule\n' });
  await ok('write_file', { project: pj, path: T, text: JSON.stringify({ name: 'tt', lang: 'verilog', inputs: ['x'], outputs: ['f'], table: { f: '01' }, exprs: { f: 'x' } }) });
  assert.deepEqual(await call('set_output_logic', { project: pj, path: T, from_module: 'and2' }), { isError: false,
    text: `${T}: truth table of 'and2' (4 rows, exhaustive simulation).\n${H} updated from ${T}`,
    data: { project: pj, path: T, module: 'and2', inputs: ['a', 'b'], outputs: ['y'], table: { y: '0001' }, warnings: [], hdl: { file: H, written: true } } });
  const t = await saved(pj, T);
  assert.deepEqual([t.name, t.inputs, t.outputs, t.table, t.exprs], ['tt', ['a', 'b'], ['y'], { y: '0001' }, {}]);
  assert.match((await ok('read_file', { project: pj, path: H })).text, /module tt/);
  // 13 input bits: more than a test bench's 4096 vectors (#10817)
  await ok('write_file', { project: pj, path: 'src/par.v', text: 'module par(input [12:0] a, output y); assign y = ^a; endmodule\n' });
  const w = { ...await saved(pj, T), name: 'wide' };
  await ok('write_file', { project: pj, path: 'src/wide.bool.json', text: JSON.stringify(w) });
  assert.equal((await ok('set_output_logic', { project: pj, path: 'src/wide.bool.json', from_module: 'par' })).text.split('\n')[0], "src/wide.bool.json: truth table of 'par' (8192 rows, exhaustive simulation).");
  // refused, nothing written
  assert.equal(await no('set_output_logic', { project: pj, path: T, from_module: 'tt' }), `set_output_logic: Algebra from Module: 'tt' is the module of ${T} itself`);
  assert.match(await no('set_output_logic', { project: pj, path: T, from_module: 'cnt' }), /^set_output_logic: Algebra from Module: 'cnt' is sequential \(it has clocked logic: clk\); a truth table needs a combinational module$/);
  assert.equal(await no('set_output_logic', { project: pj, path: T, from_module: 'nope' }), "set_output_logic: Algebra from Module: 'nope' cannot be compiled: top module 'nope' not found");
  assert.equal(await no('set_output_logic', { project: pj, path: T, from_module: 'and2', output: 'y' }), 'set_output_logic: from_module: alone (the table\'s contents replaced)');
  assert.deepEqual((await saved(pj, T)).table, { y: '0001' });
});
