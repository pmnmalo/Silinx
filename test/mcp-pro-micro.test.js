// SparkFun's Pro Micro through the MCP server (#10121): new_project with it (its blink program, its RX LED on D17), checked, built and
// simulated with no error and no warning, tried (its LED blinking); a sketch's .hex of Arduino's own toolchain, what it says on its USB's
// terminal.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mcpTools } from './mcp-tools.js';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-pro-micro-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const { ok } = mcpTools(handle);
const lines = (t) => t.split('\n').filter((l) => !/^\[End of untrusted/.test(l) && l);

test('#10121 new_project with a Pro Micro: its starter assembled for the ATmega32U4, checked and simulated, its LED blinking under try_it', async () => {
  const r = await ok('new_project', { name: 'm1', board: 'pro-micro' });
  assert.deepEqual(lines(r.text), ['Project \'m1\' made for the SparkFun Pro Micro: its program micro/blink.asm, which blinks its LED: Implement\'s Build makes its firmware micro/build/blink.hex.']);
  const c = await ok('check_drawing', { project: 'm1', file: 'bench.circ.json' });
  assert.deepEqual([lines(c.text)[0], c.data.errors, c.data.warnings], ['Bench m1: 1 device, 0 cables', [], []]);
  const s = await ok('simulate', { project: 'm1', top: 'bench.circ.json', time_ns: 1e6 });
  assert.deepEqual([s.data.time, s.data.errors, s.data.warnings], ['1 ms', [], []]);
  assert.equal(lines(s.text)[1], 'micro: its program micro/blink.asm for pro-micro, by Silinx\'s AVR assembler.');
  const t = await ok('try_it', { project: 'm1', bench: 'bench.circ.json', time_ns: 1.2e9 });
  assert.deepEqual([t.data.time, t.data.errors, t.data.warnings], ['1.2 s', [], []]);
  assert.equal(lines(t.text).find((l) => l.startsWith('micro\'s board:')), 'micro\'s board: RX LED (D17) off; pins high D0 D17.');
  // (lit at 0: half a blink later D17 is low and it is on)
  const on = await ok('try_it', { project: 'm1', bench: 'bench.circ.json', time_ns: 1.4e9 });
  assert.equal(lines(on.text).find((l) => l.startsWith('micro\'s board:')), 'micro\'s board: RX LED (D17) on; pins high D0.');
});

test('#10121 a Pro Micro\'s sketch: its Serial on its USB\'s terminal', async () => {
  await ok('new_project', { name: 'm2', board: 'pro-micro' });
  const hex = fs.readFileSync(new URL('./fixtures/arduino-leonardo/serial.hex', import.meta.url), 'utf8');
  const bench = JSON.parse(lines((await ok('read_file', { project: 'm2', path: 'bench.circ.json' })).text).filter((l) => !/^\[/.test(l)).join('\n'));
  bench.parts[0].firmware = 'micro/serial.hex';
  await ok('write_file', { project: 'm2', path: 'micro/serial.hex', text: hex });
  await ok('write_file', { project: 'm2', path: 'bench.circ.json', text: JSON.stringify(bench) });
  const t = await ok('try_it', { project: 'm2', bench: 'bench.circ.json', time_ns: 1e8 });
  assert.deepEqual([t.data.errors, t.data.warnings], [[], []]);
  assert.match(t.text, /micro\.usb[^\n]*Leonardo/);
});
