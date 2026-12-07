// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A microcontroller's program as its top (#7197, the project model #7189's phase 9: core/system-top.js nodeTop's
// microcontroller, programFirmware): the MCP's set_top with a program source's path (main.py, a sketch's .ino) makes it
// its node's program, its firmware built from it (a MicroPython's .py itself), written on its bench's part; what Try it
// and the build run then; refused for a file that is no program of its node.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { setBuildChannel } from '../core/build-channel.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcu-top-'); setBuildChannel('dev'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const firmware = (pj) => JSON.parse(fs.readFileSync(path.join(tmp, 'ws', pj, 'bench.circ.json'), 'utf8')).parts.find((p) => p.firmware)?.firmware;

test('#7197 set_top on a Pico\'s .py: its program, its firmware; again: already; a C file refused, nothing written', async () => {
  await ok('new_project_from_example', { example: 'blinky-pico', name: 'pt' });
  assert.equal(firmware('pt'), 'pico/main.py');
  await ok('write_file', { project: 'pt', path: 'pico/app.py', text: 'from machine import Pin\nPin(25, Pin.OUT).value(1)\n' });
  const r = await ok('set_top', { project: 'pt', top: 'pico/app.py' });
  assert.equal(r.text, 'pt: pico/app.py is now pico\'s program, its top (its firmware pico/app.py).');
  assert.deepEqual([r.data.node, r.data.firmware, r.data.changed], ['pico', 'pico/app.py', true]);
  assert.equal(firmware('pt'), 'pico/app.py');
  assert.equal((await ok('set_top', { project: 'pt', top: 'pico/app.py' })).text, 'pt: pico/app.py is already pico\'s program.');
  const bad = await call('set_top', { project: 'pt', top: 'pico/app.c' });
  assert.deepEqual([bad.isError, bad.text], [true, 'set_top: pico/app.c is no program of pico (a MicroPython .py)']);
  assert.equal(firmware('pt'), 'pico/app.py');
});

test('#7197 set_top on an Arduino\'s sketch: its .hex named after it', async () => {
  await ok('new_project_from_example', { example: 'blinky-arduino', name: 'at' });
  assert.equal(firmware('at'), 'uno/build/blinky.hex');
  assert.equal((await ok('set_top', { project: 'at', top: 'uno/blinky.ino' })).text, 'at: uno/blinky.ino is already uno\'s program.');
  await ok('write_file', { project: 'at', path: 'uno/other.ino', text: 'void setup() {}\nvoid loop() {}\n' });
  assert.equal((await ok('set_top', { project: 'at', top: 'uno/other.ino' })).data.firmware, 'uno/build/other.hex');
  assert.equal(firmware('at'), 'uno/build/other.hex');
});
