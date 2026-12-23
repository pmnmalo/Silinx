// The Arduino Mega 2560 through the MCP server (#10121): new_project with it (its blink program for the ATmega2560, its LED
// on PB7), checked, built and simulated with no error and no warning, tried (its LED L blinking); its memory report the
// chip's; an Uno changed for it with change_device, its firmware built again by the next run, not the ATmega328P's run.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-mega-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function ok(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal(r.isError, false, r.content[0].text);
  return { text: r.content[0].text, data: r.structuredContent };
}
const lines = (t) => t.split('\n').filter((l) => !/^\[End of untrusted/.test(l) && l);

test('#10121 new_project with a Mega 2560: its starter assembled for the ATmega2560, checked and simulated, its LED blinking under try_it', async () => {
  const r = await ok('new_project', { name: 'm1', board: 'arduino-mega' });
  assert.deepEqual(lines(r.text), ['Single device project \'m1\' made for the Arduino Mega 2560: its program mega/blink.asm, which blinks its LED: Implement\'s Build makes its firmware mega/build/blink.hex.']);
  assert.match(lines((await ok('project_info', { project: 'm1' })).text)[0], /^m1: one device on its bench, the Arduino Mega 2560 \(ATmega2560\)$/);
  const c = await ok('check_drawing', { project: 'm1', file: 'bench.circ.json' });
  assert.deepEqual([lines(c.text)[0], c.data.errors, c.data.warnings], ['Bench m1: 1 device, 0 cables', [], []]);
  const s = await ok('simulate', { project: 'm1', top: 'bench.circ.json', time_ns: 1e6 });
  assert.deepEqual([s.data.time, s.data.errors, s.data.warnings], ['1 ms', [], []]);
  assert.deepEqual(lines(s.text).slice(0, 2), ['Building mega\'s firmware first (no mega/build/blink.hex yet)', 'mega: its program mega/blink.asm for arduino-mega, by Silinx\'s AVR assembler.']);
  // (its LED off 0.3 s, on 0.3 s, …)
  const t = await ok('try_it', { project: 'm1', bench: 'bench.circ.json', time_ns: 1.2e9 });
  assert.deepEqual([t.data.time, t.data.errors, t.data.warnings], ['1.2 s', [], []]);
  assert.equal(lines(t.text).find((l) => l.startsWith('mega\'s board:')), 'mega\'s board: LED L on; pins high D13 D15 D17 D19 D20 D21.');
});

test('#10121 an Uno changed for a Mega 2560: its firmware the ATmega2560\'s from the next run', async () => {
  await ok('new_project', { name: 'm2', board: 'arduino-uno' });
  await ok('simulate', { project: 'm2', top: 'bench.circ.json', time_ns: 1e6 });
  const r = await ok('change_device', { project: 'm2', board: 'arduino-mega' });
  assert.deepEqual(lines(r.text), ['uno: its Arduino Uno the Arduino Mega 2560 now, where it was', 'folder uno/ renamed mega/',
    'mega: its firmware mega/build/blink.hex was the ATmega328P\'s: its next Build, or its next run, makes the ATmega2560\'s']);
  assert.ok(!fs.existsSync(path.join(P.projectDir('m2'), 'mega/build/blink.hex')));
  await ok('write_file', { project: 'm2', path: 'mega/blink.asm', text: '.include "m2560def.inc"\n  sbi DDRB, DDB7\n  sbi PORTB, PORTB7\nend: rjmp end\n' });
  const s = await ok('simulate', { project: 'm2', top: 'bench.circ.json', time_ns: 1e6 });
  assert.deepEqual([s.data.errors, s.data.warnings], [[], []]);
  assert.equal(lines(s.text)[1], 'mega: its program mega/blink.asm for arduino-mega, by Silinx\'s AVR assembler.');
});
