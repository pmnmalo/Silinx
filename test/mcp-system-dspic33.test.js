// The MCP server with the dsPIC33's Explorer 16/32 on the bench (#5506, #2674): new_project makes one, its C no .hex yet, said; its
// .hex given by edit_circuit; check_drawing describes it; try_it runs it with S3 held and R6 set, and says what its board
// shows; an I²C interface refused by the check with its reason. No warnings.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { mcpTools } from './mcp-tools.js';
import { processorProject } from '../core/processor-board.js';
import { showHex } from './dspic33-node-lib.mjs';
import { dspic33Main } from './node-main-helpers.mjs';
import './xc16-example-build.mjs';   // (the package kept in the tests' shared folder)

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-system-dspic33-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const { ok, call } = mcpTools(handle, { data: unlabelled });
const BENCH = 'bench.circ.json', NAME = 'Explorer 16/32 (dsPIC33EP512MU810)';

test('#5506 a project of the dsPIC33\'s board by the MCP: its starter; a .hex given, checked and tried with its controls', async () => {
  await ok('new_project', { name: 'd', start: 'single', board: 'explorer-1632-dspic33' });
  assert.match((await ok('read_file', { project: 'd', path: 'dspic/main.c' })).text, /Build it \(Implement ▸ Build\), then try it on its board \(Try it\)/);
  await ok('write_file', { project: 'd', path: 'dspic/a.hex', text: showHex() });
  const bench = processorProject({ name: 'd' }, 'explorer-1632-dspic33').writes[0].text, part = JSON.parse(bench).parts.find((p) => p.type === 'explorer-1632-dspic33').id;
  await ok('edit_circuit', { project: 'd', path: BENCH, operations: [{ op: 'set', id: part, firmware: 'dspic/a.hex' }] });
  const c = await ok('check_drawing', { project: 'd', file: BENCH });
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  assert.ok(c.text.split('\n').includes(`device dspic: ${NAME}, firmware dspic/a.hex, in C`), c.text);
  const s = await ok('try_it', { project: 'd', bench: BENCH, time_ns: 40e6, controls: [{ node: 'dspic', control: 'S3', on: true, at_ns: 5e6 }, { node: 'dspic', control: 'R6', value: 0.25, at_ns: 5e6 }] });
  const b = s.data.boards.dspic;
  assert.deepEqual([Object.keys(b.leds).filter((d) => b.leds[d] > 0.5), b.held, b.analog, b.lcd], [['D3', 'D4', 'D5'], { S3: true }, { R6: 0.25, TC1047A: 25 }, ['Silinx dsPIC33  ', 'Explorer 16/32  ']]);
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
});

test('#11044 its starter simulated by the MCP with no .hex yet: its C built first by Silinx\'s XC16, then run, no warning', { timeout: 300000 }, async () => {
  await ok('new_project', { name: 'c', start: 'single', board: 'explorer-1632-dspic33' });
  const at = async (ms) => { const s = await ok('try_it', { project: 'c', bench: BENCH, time_ns: ms * 1e6 }); assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text); const { leds } = s.data.boards.dspic; return Object.keys(leds).filter((d) => leds[d] > 0.5); };
  // (D10: RA7, S5's input here, lit by its pull-up: #5880)
  assert.deepEqual([await at(250), await at(750)], [['D3', 'D10'], ['D10']]);
  assert.match((await ok('read_file', { project: 'c', path: 'dspic/build/dspic.hex' })).text, /^:/m);
});

test('#11169 a drawing on the dsPIC33 by the MCP: a state diagram written, its C made at once, called by main.c, built and tried on the board, no warning; a schematic refused', { timeout: 300000 }, async () => {
  await ok('new_project', { name: 'dr', start: 'single', board: 'explorer-1632-dspic33' });
  assert.equal((await call('new_source', { project: 'dr', type: 'schematic', name: 'no' })).isError, true);
  // (two states, its button S3 held, 0, to the second: D3 lit in the first, D4 in the second)
  const fsm = { version: 1, kind: 'fsm', name: 'lamp', lang: 'vhdl', type: 'moore', clock: 'clk', reset: { name: 'rst', active: 'high', sync: false }, encoding: 'binary',
    inputs: [{ name: 'up', width: 1 }], outputs: [{ name: 'a', width: 1, default: '0' }, { name: 'b', width: 1, default: '0' }],
    states: [{ id: 's0', name: 'FIRST', x: 0, y: 0, outputs: { a: '1' } }, { id: 's1', name: 'SECOND', x: 200, y: 0, outputs: { b: '1' } }],
    transitions: [{ id: 't0', from: 's0', to: 's1', cond: '!up' }, { id: 't1', from: 's1', to: 's0', cond: 'up' }], initial: 's0' };
  const w = await ok('write_file', { project: 'dr', path: 'dspic/lamp.fsm.json', text: JSON.stringify(fsm) });
  assert.deepEqual(w.text.split('\n').slice(1), ['dspic/lamp.c generated from dspic/lamp.fsm.json']);
  await ok('write_file', { project: 'dr', path: 'dspic/main.c', text: dspic33Main('dspic', [{ module: 'lamp', file: 'lamp.fsm.json' }], { mark: 'its test\'s' }) });
  const b = await ok('run_process', { project: 'dr', process: 'firmware' });
  assert.doesNotMatch(b.text, /WARNING|ERROR/);
  const lit = async (controls) => {
    const s = await ok('try_it', { project: 'dr', bench: BENCH, time_ns: 60e6, controls });
    assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text);
    return ['D3', 'D4'].filter((d) => s.data.boards.dspic.leds[d] > 0.5);
  };
  assert.deepEqual([await lit([]), await lit([{ node: 'dspic', control: 'S3', on: true, at_ns: 5e6 }])], [['D3'], ['D4']]);
});
