// The MCP on the Arduino Nano 33 BLE Rev2 (#10124, server/mcp-processor.js): list_devices names it among the processor
// boards, of the type avr (its Board Type Arduino); new_project of it (a single device project of its node, nano33ble, its
// starter on its LED, checked and tried with no warning: D13's P13 0, then 1), project_info's board and chip; its part's
// pins (circuit_parts); 5 V on one of its pins said; an Arduino Uno's example on it refused, its own named, and its on an Uno.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { NRF52840_FIDELITY } from '../core/bench-sim-esp32.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-nano-33-ble-'); });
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
const BOARD = 'nano-33-ble';

test('#10124 list_devices and circuit_parts: the Nano 33 BLE Rev2, of the type avr, its pins', async () => {
  const d = await ok('list_devices', {});
  assert.equal(d.data.processorBoards.find((b) => b.id === BOARD).type, 'avr');
  assert.deepEqual(lines(d.text).filter((l) => l.startsWith(`  ${BOARD}`)), ['  nano-33-ble: Arduino Nano 33 BLE Rev2 (nRF52840)']);
  const p = await ok('circuit_parts', { type: BOARD });
  assert.deepEqual(['P13', 'P35', 'P42', '3V3', 'VUSB'].filter((n) => !p.text.includes(n)), []);
});

test('#10124 new_project: its node and starter, project_info, checked; tried, its LED off then on, no warning', async () => {
  const r = await ok('new_project', { name: 'x', board: BOARD });
  assert.deepEqual(lines(r.text), ['Single device project \'x\' made for the Arduino Nano 33 BLE Rev2: its firmware nano33ble/main.py, which blinks its LED.']);
  assert.deepEqual(r.data, { project: 'x', board: BOARD, devices: [{ id: 'A1', name: 'nano33ble', kind: 'mcu', board: BOARD, type: BOARD }], bench: 'bench.circ.json', node: 'nano33ble', system: 'bench.circ.json', firmware: 'nano33ble/main.py', trusted: false });
  const py = fs.readFileSync(path.join(P.projectDir('x'), 'nano33ble/main.py'), 'utf8');
  assert.ok(py.startsWith('# main.py: the starter program of an Arduino Nano 33 BLE Rev2\'s project (MicroPython)'), py);
  assert.equal(lines((await ok('project_info', { project: 'x' })).text)[0], 'x: one device on its bench, the Arduino Nano 33 BLE Rev2 (nRF52840)');
  const c = await ok('check_drawing', { project: 'x', file: 'bench.circ.json' });
  assert.deepEqual([lines(c.text)[0], c.data.errors, c.data.warnings], ['Bench x: 1 device, 0 cables', [], []]);
  const at = async (ms) => { const s = await ok('try_it', { project: 'x', bench: true, time_ns: ms * 1e6, controls: [] }); assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text); const b = s.data.boards.nano33ble; return [b.pins.P13, b.led]; };
  assert.deepEqual([await at(300), await at(800)], [[1, 1], [0, 0]]);
  // (what its engine leaves out, said by the run as Check Bench says it, #10220)
  const t = await ok('try_it', { project: 'x', bench: true, time_ns: 1e6, controls: [] });
  assert.deepEqual(lines(t.text).filter((l) => l.startsWith('nano33ble: ')), [`nano33ble: not simulated: ${NRF52840_FIDELITY.filter((n) => n.kind === 'omits').map((n) => n.text).join('; ')}.`]);
});

test('#10124 new_project_from_example: its own on it; the Arduino Uno\'s refused, its own named, and its on an Uno; nothing made', async () => {
  const no = async (example, board, want) => {
    const r = await call('new_project_from_example', { name: 'n1', example, board });
    assert.deepEqual([r.isError, r.text], [true, `new_project_from_example: board: ${want}`]);
    assert.ok(!(await P.listProjects()).some((x) => x.name === 'n1'));
  };
  await no('blinky-arduino', BOARD, 'blinky-arduino is wired to the Arduino Uno\'s pins, not the Arduino Nano 33 BLE Rev2\'s: its own is blinky-nano33ble');
  await no('blinky-nano33ble', 'arduino-uno', 'blinky-nano33ble is wired to the Arduino Nano 33 BLE Rev2\'s pins, not the Arduino Uno\'s: its own is blinky-arduino');
  const s = await ok('new_project_from_example', { name: 'n2', example: 'blinky-nano33ble' });
  assert.equal(lines(s.text)[0], 'Single device project \'n2\' made from the example blinky-nano33ble for the Arduino Nano 33 BLE Rev2: its firmware nano33ble/main.py. New Project opens it on bench.circ.json.');
});
