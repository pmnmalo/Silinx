// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A microcontroller's program as its top (#7197, the project model #7189's phase 9: core/bench-top.js nodeTop's
// microcontroller, programFirmware): the MCP's set_top with a program source's path (main.py, a sketch's .ino) makes it
// its node's program, its firmware built from it (a MicroPython's .py itself), written on its bench's part; what Try it
// and the build run then; refused for a file that is no program of its node.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { mcpTools } from './mcp-tools.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcu-top-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const { call, ok } = mcpTools(handle);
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

test('#11279 set_top of a Library drawing with a microcontroller as its node: refused, no program of it; nothing written', async () => {
  await ok('new_project_from_example', { example: 'uart-avr', name: 'lt' });
  const d = JSON.parse(fs.readFileSync(new URL('../examples/traffic-fpga/src/traffic.fsm.json', import.meta.url), 'utf8'));
  delete d.generatedFile;
  await ok('write_file', { project: 'lt', path: 'lib/fsm.fsm.json', text: JSON.stringify({ ...d, name: 'fsm' }) });
  const bench = path.join(tmp, 'ws', 'lt', 'bench.circ.json'), before = fs.readFileSync(bench, 'utf8');
  const r = await call('set_top', { project: 'lt', top: 'fsm', node: 'uno' });
  assert.equal(r.isError, true);
  assert.match(r.text, /^set_top: lib\/fsm\.(vhd|fsm\.json) is no program of uno \(an \.ino, a C or C\+\+ source, or an assembly program\)$/);
  assert.equal(fs.readFileSync(bench, 'utf8'), before);
});
