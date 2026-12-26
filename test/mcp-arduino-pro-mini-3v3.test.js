// The Arduino Pro Mini at 3.3 V and 8 MHz through the MCP server (#10430): new_project with it (its blink program, its LED on D13),
// checked, built and simulated with no error and no warning, tried (its LED blinking).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mcpTools } from './mcp-tools.js';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-pro-mini-3v3-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const { ok } = mcpTools(handle);
const lines = (t) => t.split('\n').filter((l) => !/^\[End of untrusted/.test(l) && l);

test('#10430 new_project with a Pro Mini 3.3 V: its starter assembled for the ATmega328P, checked and simulated, its LED blinking under try_it', async () => {
  const r = await ok('new_project', { name: 'p1', board: 'arduino-pro-mini-3v3' });
  assert.deepEqual(lines(r.text), ['Project \'p1\' made for the Arduino Pro Mini 3.3 V: its program mini/blink.asm, which blinks its LED: Implement\'s Build makes its firmware mini/build/blink.hex.']);
  const c = await ok('check_drawing', { project: 'p1', file: 'bench.circ.json' });
  assert.deepEqual([lines(c.text)[0], c.data.errors, c.data.warnings], ['Bench p1: 1 device, 0 cables', [], []]);
  const s = await ok('simulate', { project: 'p1', top: 'bench.circ.json', time_ns: 1e6 });
  assert.deepEqual([s.data.time, s.data.errors, s.data.warnings], ['1 ms', [], []]);
  assert.equal(lines(s.text)[1], 'mini: its program mini/blink.asm for arduino-pro-mini-3v3, by Silinx\'s AVR assembler.');
  const t = await ok('try_it', { project: 'p1', bench: 'bench.circ.json', time_ns: 1.2e9 });
  assert.deepEqual([t.data.time, t.data.errors, t.data.warnings], ['1.2 s', [], []]);
  assert.equal(lines(t.text).find((l) => l.startsWith('mini\'s board:')), 'mini\'s board: LED (D13) on; pins high D13.');
});
