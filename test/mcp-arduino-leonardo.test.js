// The Arduino Leonardo through the MCP server (#10121): new_project with it (its blink program for the ATmega32U4, its LED on
// PC7), checked, built and simulated with no error and no warning, tried (its LED L blinking); a sketch's .hex of Arduino's own
// toolchain simulated, what its Serial says on its USB's terminal.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-leonardo-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function ok(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal(r.isError, false, r.content[0].text);
  return { text: r.content[0].text, data: r.structuredContent };
}
const lines = (t) => t.split('\n').filter((l) => !/^\[End of untrusted/.test(l) && l);

test('#10121 new_project with a Leonardo: its starter assembled for the ATmega32U4, checked and simulated, its LED blinking under try_it', async () => {
  const r = await ok('new_project', { name: 'l1', board: 'arduino-leonardo' });
  assert.deepEqual(lines(r.text), ['Single device project \'l1\' made for the Arduino Leonardo: its program leonardo/blink.asm, which blinks its LED: Implement\'s Build makes its firmware leonardo/build/blink.hex.']);
  const c = await ok('check_drawing', { project: 'l1', file: 'bench.circ.json' });
  assert.deepEqual([lines(c.text)[0], c.data.errors, c.data.warnings], ['Bench l1: 1 device, 0 cables', [], []]);
  const s = await ok('simulate', { project: 'l1', top: 'bench.circ.json', time_ns: 1e6 });
  assert.deepEqual([s.data.time, s.data.errors, s.data.warnings], ['1 ms', [], []]);
  assert.equal(lines(s.text)[1], 'leonardo: its program leonardo/blink.asm for arduino-leonardo, by Silinx\'s AVR assembler.');
  const t = await ok('try_it', { project: 'l1', bench: 'bench.circ.json', time_ns: 1.2e9 });
  assert.deepEqual([t.data.time, t.data.errors, t.data.warnings], ['1.2 s', [], []]);
  assert.equal(lines(t.text).find((l) => l.startsWith('leonardo\'s board:')), 'leonardo\'s board: LED L on; pins high D0 D13.');
});

test('#10121 a Leonardo\'s sketch: its Serial on its USB\'s terminal', async () => {
  await ok('new_project', { name: 'l2', board: 'arduino-leonardo' });
  const hex = fs.readFileSync(new URL('./fixtures/arduino-leonardo/serial.hex', import.meta.url), 'utf8');
  const bench = JSON.parse(lines((await ok('read_file', { project: 'l2', path: 'bench.circ.json' })).text).filter((l) => !/^\[/.test(l)).join('\n'));
  bench.parts[0].firmware = 'leonardo/serial.hex';
  await ok('write_file', { project: 'l2', path: 'leonardo/serial.hex', text: hex });
  await ok('write_file', { project: 'l2', path: 'bench.circ.json', text: JSON.stringify(bench) });
  const t = await ok('try_it', { project: 'l2', bench: 'bench.circ.json', time_ns: 1e8 });
  assert.deepEqual([t.data.errors, t.data.warnings], [[], []]);
  assert.match(t.text, /leonardo\.usb[^\n]*Leonardo/);
});
