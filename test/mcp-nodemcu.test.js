// The MCP on the NodeMCU DevKit v1.0 (#10123, server/mcp-processor.js): list_devices names it among the processor
// boards, of the type esp32; new_project of it (a single device project of its node, nodemcu, its starter on its LED, GPIO2, checked and
// tried with no warning: GPIO2 1, then 0), project_info's board and chip; its part's pins (circuit_parts); a program
// that lights its LED with a 0; another ESP32 board's example on it refused, its own named.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-nodemcu-v1-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const lines = (t) => t.split('\n').filter((l) => !/^\[End of untrusted/.test(l) && l);
const BOARD = 'nodemcu-v1';
const HELD = "E1's GPIO0 (pin 12) is held at 0 by GND: the NodeMCU DevKit v1.0 reads it as it starts, and runs its program only if it is 1";

test('#10123 list_devices and circuit_parts: the NodeMCU DevKit v1.0, of the type esp32, its 30 pins', async () => {
  const d = await ok('list_devices', {});
  assert.equal(d.data.processorBoards.find((b) => b.id === BOARD).type, 'esp32');
  assert.deepEqual(lines(d.text).filter((l) => l.startsWith(`  ${BOARD}`)), ['  nodemcu-v1: NodeMCU DevKit v1.0 (ESP8266EX)']);
  const p = await ok('circuit_parts', { type: BOARD });
  assert.deepEqual(['GPIO1', 'GPIO16', 'A0', '3V3'].filter((n) => !p.text.includes(n)), []);
});

test('#10123 new_project: its node and starter, project_info, checked; tried, GPIO2 1 then 0, no warning', async () => {
  const r = await ok('new_project', { name: 'x', board: BOARD });
  assert.deepEqual(lines(r.text), ['Single device project \'x\' made for the NodeMCU DevKit v1.0: its firmware nodemcu/main.py, which blinks its LED.']);
  assert.deepEqual(r.data, { project: 'x', board: BOARD, devices: [{ id: 'E1', name: 'nodemcu', kind: 'mcu', board: BOARD, type: BOARD }], bench: 'bench.circ.json', node: 'nodemcu', system: 'bench.circ.json', firmware: 'nodemcu/main.py', trusted: false });
  const main = path.join(P.projectDir('x'), 'nodemcu/main.py'), py = fs.readFileSync(main, 'utf8');
  assert.ok(py.startsWith('# main.py: the starter program of a NodeMCU DevKit v1.0\'s project (MicroPython): its LED on GPIO2 on and off every half second.\n'), py);
  assert.equal(lines((await ok('project_info', { project: 'x' })).text)[0], 'x: one device on its bench, the NodeMCU DevKit v1.0 (ESP8266EX)');
  const c = await ok('check_drawing', { project: 'x', file: 'bench.circ.json' });
  assert.deepEqual([lines(c.text)[0], c.data.errors, c.data.warnings], ['Bench x: 1 device, 0 cables', [], []]);
  const at = async (ms) => { const s = await ok('try_it', { project: 'x', bench: true, time_ns: ms * 1e6, controls: [] }); assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text); return s.data.boards.nodemcu.pins.GPIO2; };
  assert.deepEqual([await at(300), await at(800)], [1, 0]);
  // (its LED, on at 0: try_it's led its brightness; a pin it starts by held the wrong way: the circuit's check says it, edit_circuit's)
  fs.writeFileSync(main, 'from machine import Pin\nPin(2, Pin.OUT).off()\n');
  assert.equal(await at(100), 0);
  const s = await ok('try_it', { project: 'x', bench: true, time_ns: 1e8, controls: [] });
  assert.equal(s.data.boards.nodemcu.led, 1);
  await ok('new_project', { name: 'held', board: BOARD });
  const e = await ok('edit_circuit', { project: 'held', path: 'bench.circ.json', operations: [{ op: 'wire', from: 'E1.GPIO0', to: 'E1.GND' }] });
  assert.ok(e.text.includes(HELD), e.text);
});

test('#10123 new_project_from_example: its own on it; the XIAO ESP32C3\'s refused, its own named, nothing made', async () => {
  const r = await call('new_project_from_example', { name: 'n1', example: 'blinky-xiaoc3', board: BOARD });
  assert.deepEqual([r.isError, r.text], [true, 'new_project_from_example: board: blinky-xiaoc3 is wired to the XIAO ESP32C3\'s pins, not the NodeMCU DevKit v1.0\'s: its own is blinky-nodemcu']);
  assert.ok(!(await P.listProjects()).some((x) => x.name === 'n1'));
  const s = await ok('new_project_from_example', { name: 'n2', example: 'blinky-nodemcu' });
  assert.equal(lines(s.text)[0], 'Single device project \'n2\' made from the example blinky-nodemcu for the NodeMCU DevKit v1.0: its firmware nodemcu/main.py. New Project opens it on bench.circ.json.');
});
