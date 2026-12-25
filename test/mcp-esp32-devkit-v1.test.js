// The MCP on the ESP32 DevKit V1 (#10123, server/mcp-processor.js): list_devices names it among the processor boards, of
// the type esp32; new_project of it (a project of its device, devkitv1, its starter on its LED, GPIO2, checked and
// tried with no warning: GPIO2 1, then 0), project_info's board and chip; its part's pins (circuit_parts); a program that
// lights its LED with a 1; another ESP32 board's example on it refused, its own named.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { mcpTools } from './mcp-tools.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-devkitv1-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const { call, ok } = mcpTools(handle);
const lines = (t) => t.split('\n').filter((l) => !/^\[End of untrusted/.test(l) && l);
const BOARD = 'esp32-devkit-v1';

test('#10123 list_devices and circuit_parts: the ESP32 DevKit V1, of the type esp32, its 30 pins', async () => {
  const d = await ok('list_devices', {});
  assert.equal(d.data.processorBoards.find((b) => b.id === BOARD).type, 'esp32');
  assert.deepEqual(lines(d.text).filter((l) => l.startsWith(`  ${BOARD}`)), ['  esp32-devkit-v1: ESP32 DevKit V1 (ESP32-WROOM-32)']);
  const p = await ok('circuit_parts', { type: BOARD });
  assert.deepEqual(['GPIO1', 'GPIO16', 'GPIO36', '5V', '3V3'].filter((n) => !p.text.includes(n)), []);
});

test('#10123 new_project: its device and starter, project_info, checked; tried, GPIO2 1 then 0, no warning', async () => {
  const r = await ok('new_project', { name: 'x', board: BOARD });
  assert.deepEqual(lines(r.text), ['Project \'x\' made for the ESP32 DevKit V1: its firmware devkitv1/main.py, which blinks its LED.']);
  assert.deepEqual(r.data, { project: 'x', board: BOARD, devices: [{ id: 'E1', name: 'devkitv1', kind: 'mcu', board: BOARD, type: BOARD }], bench: 'bench.circ.json', node: 'devkitv1', system: 'bench.circ.json', firmware: 'devkitv1/main.py', trusted: false });
  const main = path.join(P.projectDir('x'), 'devkitv1/main.py'), py = fs.readFileSync(main, 'utf8');
  assert.ok(py.startsWith('# main.py: the starter program of an ESP32 DevKit V1\'s project (MicroPython): its LED on GPIO2 on and off every half second.\n'), py);
  assert.equal(lines((await ok('project_info', { project: 'x' })).text)[0], 'x: one device on its bench, the ESP32 DevKit V1 (ESP32-WROOM-32)');
  const c = await ok('check_drawing', { project: 'x', file: 'bench.circ.json' });
  assert.deepEqual([lines(c.text)[0], c.data.errors, c.data.warnings], ['Bench x: 1 device, 0 cables', [], []]);
  const at = async (ms) => { const s = await ok('try_it', { project: 'x', bench: true, time_ns: ms * 1e6, controls: [] }); assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text); return s.data.boards.devkitv1.pins.GPIO2; };
  assert.deepEqual([await at(300), await at(800)], [1, 0]);
  // (its LED, on at 1: try_it's led its brightness; its second program a pin of each header, by its GPIO's number)
  fs.writeFileSync(main, 'from machine import Pin\nPin(2, Pin.OUT).on()\nPin(26, Pin.OUT).on()\n');
  const s = await ok('try_it', { project: 'x', bench: true, time_ns: 1e8, controls: [] }), b = s.data.boards.devkitv1;
  assert.deepEqual([b.led, b.pins.GPIO2, b.pins.GPIO26, s.data.warnings, s.data.errors], [1, 1, 1, [], []]);
});

test('#10123 new_project_from_example: its own on it; the XIAO ESP32C3\'s refused, its own named, nothing made', async () => {
  const r = await call('new_project_from_example', { name: 'n1', example: 'blinky-xiaoc3', board: BOARD });
  assert.deepEqual([r.isError, r.text], [true, 'new_project_from_example: board: blinky-xiaoc3 is wired to the XIAO ESP32C3\'s pins, not the ESP32 DevKit V1\'s: its own is blinky-devkitv1']);
  assert.ok(!(await P.listProjects()).some((x) => x.name === 'n1'));
  const s = await ok('new_project_from_example', { name: 'n2', example: 'blinky-devkitv1' });
  assert.equal(lines(s.text)[0], 'Project \'n2\' made from the example blinky-devkitv1 for the ESP32 DevKit V1: its firmware devkitv1/main.py. New Project opens it on bench.circ.json.');
});
