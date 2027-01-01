// The MCP server with the PIC32's Explorer 16/32 on the bench (#5506, #2674): new_project makes one, its C built by the first
// simulate; a .hex made elsewhere given by edit_circuit; check_drawing describes it; try_it runs it with S3 held and R6 set, and says what its board
// shows. No warnings.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { mcpTools } from './mcp-tools.js';
import { processorProject } from '../core/processor-board.js';
import { fw, SHOW } from './pic24-pic32-node-lib.mjs';
import { pic32Main } from './node-main-helpers.mjs';
import './mips-gcc-lib.mjs';   // (its compiler kept in the tests' shared folder)

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-system-pic32-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const { ok, call } = mcpTools(handle, { data: unlabelled });
const BENCH = 'bench.circ.json', NAME = 'Explorer 16/32 (PIC32MX360F512L)';

test('#5506 a project of the PIC32\'s board by the MCP: its C built by the first simulate; a .hex given, checked and tried with its controls', async () => {
  await ok('new_project', { name: 'd', start: 'single', board: 'explorer-1632-pic32' });
  assert.match((await ok('read_file', { project: 'd', path: 'pic32/main.c' })).text, /Build it \(Implement ▸ Build\)/);
  // (simulate builds its C first, #11103)
  const first = await ok('simulate', { project: 'd', top: BENCH, time_ns: 1e6 });
  assert.ok(first.text.startsWith("Building pic32's firmware first (no pic32/build/pic32.hex yet)\n") && !/^(WARNING|ERROR)/m.test(first.text), first.text);
  assert.match((await ok('read_file', { project: 'd', path: 'pic32/build/pic32.hex' })).text, /:00000001FF/);
  await ok('write_file', { project: 'd', path: 'pic32/a.hex', text: fw(SHOW).data });
  const bench = processorProject({ name: 'd' }, 'explorer-1632-pic32').writes[0].text, part = JSON.parse(bench).parts.find((p) => p.type === 'explorer-1632-pic32').id;
  await ok('edit_circuit', { project: 'd', path: BENCH, operations: [{ op: 'set', id: part, firmware: 'pic32/a.hex' }] });
  const c = await ok('check_drawing', { project: 'd', file: BENCH });
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  assert.ok(c.text.split('\n').includes(`device pic32: ${NAME}, firmware pic32/a.hex, in C`), c.text);
  const s = await ok('try_it', { project: 'd', bench: BENCH, time_ns: 40e6, controls: [{ node: 'pic32', control: 'S3', on: true, at_ns: 5e6 }, { node: 'pic32', control: 'R6', value: 0.25, at_ns: 5e6 }] });
  const b = s.data.boards.pic32;
  assert.deepEqual([Object.keys(b.leds).filter((d) => b.leds[d] > 0.5), b.held, b.analog, b.lcd], [['D3', 'D4', 'D5', 'D10'], { S3: true }, { R6: 0.25, TC1047A: 25 }, ['Silinx PIC32    ', 'Explorer 16/32  ']]);
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
});

test('#12185 a drawing on the PIC32 by the MCP: a state diagram written, its C made at once, called by main.c, built and tried on the board, no warning; a Library one it lists built by the server; a schematic refused', { timeout: 300000 }, async () => {
  await ok('new_project', { name: 'dr', start: 'single', board: 'explorer-1632-pic32' });
  assert.equal((await call('new_source', { project: 'dr', type: 'schematic', name: 'no' })).isError, true);
  // (two states, its button S3 held, 0, to the second: D3 lit in the first, D4 in the second)
  const fsm = { version: 1, kind: 'fsm', name: 'lamp', lang: 'vhdl', type: 'moore', clock: 'clk', reset: { name: 'rst', active: 'high', sync: false }, encoding: 'binary',
    inputs: [{ name: 'up', width: 1 }], outputs: [{ name: 'a', width: 1, default: '0' }, { name: 'b', width: 1, default: '0' }],
    states: [{ id: 's0', name: 'FIRST', x: 0, y: 0, outputs: { a: '1' } }, { id: 's1', name: 'SECOND', x: 200, y: 0, outputs: { b: '1' } }],
    transitions: [{ id: 't0', from: 's0', to: 's1', cond: '!up' }, { id: 't1', from: 's1', to: 's0', cond: 'up' }], initial: 's0' };
  const w = await ok('write_file', { project: 'dr', path: 'pic32/lamp.fsm.json', text: JSON.stringify(fsm) });
  assert.deepEqual(w.text.split('\n').slice(1), ['pic32/lamp.c generated from pic32/lamp.fsm.json']);
  await ok('write_file', { project: 'dr', path: 'pic32/main.c', text: pic32Main('pic32', [{ module: 'lamp', file: 'lamp.fsm.json' }], { mark: 'its test\'s' }) });
  const build = async () => { const b = await ok('run_process', { project: 'dr', process: 'firmware' }); assert.doesNotMatch(b.text, /WARNING|ERROR/); return b.text; };
  const lit = async (controls) => {
    const s = await ok('try_it', { project: 'dr', bench: BENCH, time_ns: 60e6, controls });
    assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text);
    return ['D3', 'D4'].filter((d) => s.data.boards.pic32.leds[d] > 0.5);
  };
  const both = async () => [await lit([]), await lit([{ node: 'pic32', control: 'S3', on: true, at_ns: 5e6 }])];
  await build();
  assert.deepEqual(await both(), [['D3'], ['D4']]);
  // (the same drawing in the Library, listed by the device)
  await ok('move_to_library', { project: 'dr', module: 'lamp', node: 'pic32' });
  assert.match(await build(), /pic32: its Library modules, made for its pins: lamp\.c \(lib\/lamp\.fsm\.json\)/);
  assert.deepEqual(await both(), [['D3'], ['D4']]);
});
