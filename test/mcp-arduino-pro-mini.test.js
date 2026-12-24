// The Arduino Pro Mini through the MCP server (#10121): new_project with it (its blink program, its LED on D13), checked, built and
// simulated with no error and no warning, tried (its LED blinking); a sketch's .hex of Arduino's own toolchain, what it says on its
// adapter's terminal; its place among the circuit's parts, its A4 to A7 pins of it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mcpTools } from './mcp-tools.js';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-pro-mini-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const { ok } = mcpTools(handle);
const lines = (t) => t.split('\n').filter((l) => !/^\[End of untrusted/.test(l) && l);

test('#10121 new_project with a Pro Mini: its starter assembled for the ATmega328P, checked and simulated, its LED blinking under try_it', async () => {
  const r = await ok('new_project', { name: 'p1', board: 'arduino-pro-mini' });
  assert.deepEqual(lines(r.text), ['Project \'p1\' made for the Arduino Pro Mini: its program mini/blink.asm, which blinks its LED: Implement\'s Build makes its firmware mini/build/blink.hex.']);
  const c = await ok('check_drawing', { project: 'p1', file: 'bench.circ.json' });
  assert.deepEqual([lines(c.text)[0], c.data.errors, c.data.warnings], ['Bench p1: 1 device, 0 cables', [], []]);
  const s = await ok('simulate', { project: 'p1', top: 'bench.circ.json', time_ns: 1e6 });
  assert.deepEqual([s.data.time, s.data.errors, s.data.warnings], ['1 ms', [], []]);
  assert.equal(lines(s.text)[1], 'mini: its program mini/blink.asm for arduino-pro-mini, by Silinx\'s AVR assembler.');
  const t = await ok('try_it', { project: 'p1', bench: 'bench.circ.json', time_ns: 1.2e9 });
  assert.deepEqual([t.data.time, t.data.errors, t.data.warnings], ['1.2 s', [], []]);
  assert.equal(lines(t.text).find((l) => l.startsWith('mini\'s board:')), 'mini\'s board: LED (D13) on; pins high D13.');
});

test('#10121 a Pro Mini\'s sketch: its Serial on its adapter\'s terminal', async () => {
  await ok('new_project', { name: 'p2', board: 'arduino-pro-mini' });
  const hex = fs.readFileSync(new URL('./fixtures/arduino-pro-mini/serial.hex', import.meta.url), 'utf8');
  const bench = JSON.parse(lines((await ok('read_file', { project: 'p2', path: 'bench.circ.json' })).text).filter((l) => !/^\[/.test(l)).join('\n'));
  bench.parts[0].firmware = 'mini/serial.hex';
  await ok('write_file', { project: 'p2', path: 'mini/serial.hex', text: hex });
  await ok('write_file', { project: 'p2', path: 'bench.circ.json', text: JSON.stringify(bench) });
  const t = await ok('try_it', { project: 'p2', bench: 'bench.circ.json', time_ns: 1e8 });
  assert.deepEqual([t.data.errors, t.data.warnings], [[], []]);
  assert.match(t.text, /mini\.usb[^\n]*Pro Mini 1/);
});
