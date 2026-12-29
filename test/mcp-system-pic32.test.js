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
import './mips-gcc-lib.mjs';   // (its compiler kept in the tests' shared folder)

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-system-pic32-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const { ok } = mcpTools(handle, { data: unlabelled });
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
