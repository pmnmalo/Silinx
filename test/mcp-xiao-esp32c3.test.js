// The MCP on the Seeed Studio XIAO ESP32C3 (#10123, server/mcp-processor.js): list_devices names it among the processor
// boards, of the type esp32; new_project of it (a single device project of its node, xiaoc3, its starter on D10, checked and
// tried with no warning: GPIO10 on, then off), project_info's board and chip; its part's pins (circuit_parts); a program
// that names a pin as the board does; another ESP32 board's example on it refused, its own named.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-xiao-esp32c3-'); });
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
const BOARD = 'xiao-esp32c3';

test('#10123 list_devices and circuit_parts: the XIAO ESP32C3, of the type esp32, its 14 pads', async () => {
  const d = await ok('list_devices', {});
  assert.equal(d.data.processorBoards.find((b) => b.id === BOARD).type, 'esp32');
  assert.deepEqual(lines(d.text).filter((l) => l.startsWith(`  ${BOARD}`)), ['  xiao-esp32c3: XIAO ESP32C3 (ESP32-C3)']);
  const p = await ok('circuit_parts', { type: BOARD });
  assert.deepEqual(['GPIO2', 'GPIO21', 'GPIO10', '3V3'].filter((n) => !p.text.includes(n)), []);
});

test('#10123 new_project: its node and starter, project_info, checked; tried, GPIO10 on then off, no warning', async () => {
  const r = await ok('new_project', { name: 'x', board: BOARD });
  assert.deepEqual(lines(r.text), ['Single device project \'x\' made for the XIAO ESP32C3: its firmware xiaoc3/main.py, which blinks its LED.']);
  assert.deepEqual(r.data, { project: 'x', board: BOARD, devices: [{ id: 'E1', name: 'xiaoc3', kind: 'mcu', board: BOARD, type: BOARD }], bench: 'bench.circ.json', node: 'xiaoc3', system: 'bench.circ.json', firmware: 'xiaoc3/main.py', trusted: false });
  const main = path.join(P.projectDir('x'), 'xiaoc3/main.py'), py = fs.readFileSync(main, 'utf8');
  assert.ok(py.startsWith('# main.py: the starter program of a XIAO ESP32C3\'s project (MicroPython): an LED on GPIO10 on and off every half second.\n'), py);
  assert.equal(lines((await ok('project_info', { project: 'x' })).text)[0], 'x: one device on its bench, the XIAO ESP32C3 (ESP32-C3)');
  const c = await ok('check_drawing', { project: 'x', file: 'bench.circ.json' });
  assert.deepEqual([lines(c.text)[0], c.data.errors, c.data.warnings], ['Bench x: 1 device, 0 cables', [], []]);
  const at = async (ms) => { const s = await ok('try_it', { project: 'x', bench: true, time_ns: ms * 1e6, controls: [] }); assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text); return s.data.boards.xiaoc3.pins.GPIO10; };
  assert.deepEqual([await at(300), await at(800)], [1, 0]);
  // (the same LED by the board's name for its pin)
  fs.writeFileSync(main, 'from machine import Pin\nPin("D10", Pin.OUT).on()\n');
  assert.equal(await at(100), 1);
});

test('#10123 new_project_from_example: its own on it; the ESP32-C3-DevKitM-1\'s refused, its own named, nothing made', async () => {
  const r = await call('new_project_from_example', { name: 'n1', example: 'blinky-esp32c3', board: BOARD });
  assert.deepEqual([r.isError, r.text], [true, 'new_project_from_example: board: blinky-esp32c3 is wired to the ESP32-C3-DevKitM-1\'s pins, not the XIAO ESP32C3\'s: its own is blinky-xiaoc3']);
  assert.ok(!(await P.listProjects()).some((x) => x.name === 'n1'));
  const s = await ok('new_project_from_example', { name: 'n2', example: 'blinky-xiaoc3' });
  assert.equal(lines(s.text)[0], 'Single device project \'n2\' made from the example blinky-xiaoc3 for the XIAO ESP32C3: its firmware xiaoc3/main.py. New Project opens it on bench.circ.json.');
});
