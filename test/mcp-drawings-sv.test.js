// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// Drawings in SystemVerilog through the MCP (#8034, phase 4, the maintainer's D3): an example made in SystemVerilog, its
// drawings' HDL SystemVerilog (.sv), checked with no warning and simulated; Eject of a drawing's SystemVerilog a .sv of its
// own; convert_drawing's and convert_module's drawings SystemVerilog's (a SystemVerilog module read back, linked to its .sv);
// a drawing's own language Verilog (.v) and back.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-drawings-sv-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const model = async (name, path) => JSON.parse(await P.readFile(name, path));

test('#8034 traffic in SystemVerilog: its drawings\' HDL .sv, checked with no warning, simulated; Eject, convert_drawing, convert_module in it', async () => {
  const r = await ok('new_project_from_example', { name: 'tsv', example: 'traffic-fpga', language: 'systemverilog' });
  assert.deepEqual(r.text.split('\n').slice(1), [
    'tsv: made from the example traffic-fpga in SystemVerilog, the project\'s Preferred Language (the example\'s own: VHDL-2008); 2 drawing(s) made again in it.',
    'tsv: its HDL written by hand stays as the example has it: basys2/src/timer.vhd, basys2/src/top.vhd, basys2/sim/tb_traffic.vhd in VHDL-2008; basys2/src/sevenseg.v in Verilog; new sources are SystemVerilog.',
    'basys2/src/lamps.bool.json: its HDL is now in SystemVerilog, basys2/src/lamps.sv (basys2/src/lamps.vhd removed)',
    'basys2/src/traffic.fsm.json: its HDL is now in SystemVerilog, basys2/src/traffic.sv (basys2/src/traffic.vhd removed)']);
  assert.deepEqual(r.data.warnings, []);
  for (const [d, file] of [['lamps.bool.json', 'lamps.sv'], ['traffic.fsm.json', 'traffic.sv']]) {
    const m = await model('tsv', `basys2/src/${d}`);
    assert.deepEqual([m.lang, m.verilogStandard, m.generatedFile], ['verilog', 'sv', `basys2/src/${file}`]);
  }
  const fsm = await P.readFile('tsv', 'basys2/src/traffic.sv');
  assert.match(fsm, /\balways_ff @\(posedge clk/);
  assert.doesNotMatch(fsm, /\breg\b/);
  assert.equal((await ok('check_syntax', { project: 'tsv' })).text, 'Process "Check Syntax" of <top> completed successfully (43 signals, 32 processes).');
  const sim = await ok('simulate', { project: 'tsv', time_ns: 200, signals: [] });
  assert.deepEqual([sim.data.failed, sim.data.warnings], [false, []]);

  // Eject: the drawing's SystemVerilog a .sv of its own
  const e = await ok('eject', { project: 'tsv', path: 'basys2/src/traffic.fsm.json' });
  assert.equal(e.text, 'basys2/src/traffic.sv ejected as basys2/src/traffic_copy.sv: the module traffic_copy, a source of its own, no longer made from basys2/src/traffic.fsm.json (rename it with rename_module).');
  const ejected = await P.readFile('tsv', 'basys2/src/traffic_copy.sv');
  assert.match(ejected, /^\/\/ traffic_copy: ejected from basys2\/src\/traffic\.fsm\.json's HDL \(basys2\/src\/traffic\.sv\)/);
  assert.match(ejected, /^module traffic_copy\b[\s\S]*\balways_ff\b/m);

  // convert_drawing: the ASM chart SystemVerilog's; convert_module of the ejected SystemVerilog: a state diagram linked to it
  assert.equal((await ok('convert_drawing', { project: 'tsv', path: 'basys2/src/traffic.fsm.json', to: 'asm' })).text,
    'State diagram \'basys2/src/traffic.fsm.json\' -> ASM chart basys2/src/traffic_asm.asm.json (module \'traffic_asm\'; not linked to the diagram).');
  const asm = await model('tsv', 'basys2/src/traffic_asm.asm.json');
  assert.deepEqual([asm.lang, asm.verilogStandard], ['verilog', 'sv']);
  assert.equal((await ok('convert_module', { project: 'tsv', module: 'traffic_copy', to: 'fsm' })).text,
    '\'traffic_copy\' converted to the state diagram basys2/src/traffic_copy.fsm.json; it stays in sync with basys2/src/traffic_copy.sv.');
  const back = await model('tsv', 'basys2/src/traffic_copy.fsm.json');
  assert.deepEqual([back.lang, back.verilogStandard, back.generatedFile], ['verilog', 'sv', 'basys2/src/traffic_copy.sv']);
  // (its file made from the diagram from now on, in SystemVerilog; the text written by hand kept in a version)
  assert.equal((await ok('check_syntax', { project: 'tsv' })).text, ['basys2/src/traffic_copy.sv updated from basys2/src/traffic_copy.fsm.json (its text before, from a file with no silinx-sync line, is kept in version 3)',
    'Process "Check Syntax" of <top> completed successfully (43 signals, 32 processes).'].join('\n'));
  assert.match(await P.readFile('tsv', 'basys2/src/traffic_copy.sv'), /\balways_ff\b[\s\S]*\/\/ silinx-sync drawing:/);

  // a drawing's own language Verilog: its HDL .v; the project's again: .sv
  const v = await ok('set_source_properties', { project: 'tsv', path: 'basys2/src/lamps.bool.json', language: 'verilog' });
  assert.deepEqual(v.data.messages, ['basys2/src/lamps.bool.json: its HDL is now in Verilog, basys2/src/lamps.v (basys2/src/lamps.sv removed)']);
  assert.equal((await model('tsv', 'basys2/src/lamps.bool.json')).verilogStandard, undefined);
  const s = await ok('set_source_properties', { project: 'tsv', path: 'basys2/src/lamps.bool.json', language: 'project' });
  assert.deepEqual(s.data.messages, ['basys2/src/lamps.bool.json: its HDL is now in SystemVerilog, basys2/src/lamps.sv (basys2/src/lamps.v removed)']);
  assert.equal((await ok('check_syntax', { project: 'tsv' })).text, 'Process "Check Syntax" of <top> completed successfully (43 signals, 32 processes).');
});
