// The Raspberry Pi Pico 2 by the MCP server (#6644, #2674: as New Project, the Board Emulator and Implement do it):
// list_devices lists it among the processor boards, of the Pico's Board Type; new_project makes its single device project (its
// node, its main.py that blinks its LED, "LED"); simulate runs it (its RP2350 emulated on MicroPython's own firmware,
// #7038, from the tests' shared folder: the LED's GP25 blinks);
// the Pico's examples made on it (new_project_from_example's board) and run on it, as on the Pico; set_design_properties
// says its board is its node's; its build plan: a MicroPython program, programmed by its REPL.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';

// (MicroPython's firmware for the Pico 2 from the tests' shared folder, #7038)
process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-pico2-'); });
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${message}`); };
const lines = t => t.split('\n').filter(l => l && !/^\[End of untrusted/.test(l));

test('#6644 list_devices: the Pico 2 among the processor boards, its MCU the RP2350, of the Pico\'s Board Type', async () => {
  const r = await ok('list_devices');
  const picos = r.data.processorBoards.filter(b => b.type === 'rp2040');
  assert.deepEqual(picos, [{ id: 'pico', name: 'Raspberry Pi Pico', class: 'mcu', mcu: 'RP2040', type: 'rp2040' }, { id: 'pico-w', name: 'Raspberry Pi Pico W', class: 'mcu', mcu: 'RP2040', type: 'rp2040' },
    { id: 'pico2', name: 'Raspberry Pi Pico 2', class: 'mcu', mcu: 'RP2350', type: 'rp2040' }, { id: 'pico2-w', name: 'Raspberry Pi Pico 2 W', class: 'mcu', mcu: 'RP2350', type: 'rp2040' }]);
});

test('#6644 new_project for the Pico 2: its node and main.py blinking its LED; simulate runs it, GP25 blinks; set_design_properties: its board its node\'s', async () => {
  const n = await ok('new_project', { name: 'p2', board: 'pico2' });
  assert.equal(lines(n.text)[0], 'Single device project \'p2\' made for the Raspberry Pi Pico 2: its firmware pico2/main.py, which blinks its LED.');
  const main = await ok('read_file', { project: 'p2', path: 'pico2/main.py' });
  assert.match(main.text, /led = Pin\("LED", Pin\.OUT\)\nwhile True:\n {4}led\.toggle\(\)\n {4}time\.sleep\(0\.5\)\n/);
  const info = await ok('project_info', { project: 'p2' });
  assert.deepEqual([info.data.devices.length, info.data.deviceDetails.map(x => [x.id, x.kind, x.board])], [1, [['pico2', 'mcu', 'pico2'], ['bench', 'circuit', null]]]);   // (its bench's node too, #7735)
  const s = await ok('simulate', { project: 'p2', top: 'bench.circ.json', time_ns: 1.2e9 });
  assert.deepEqual([s.data.time, s.data.warnings, s.data.errors, s.data.terminals], ['1.2 s', [], [], { 'pico2.repl': '' }], s.text);
  // (emulated, #7038: not the behavioural engine's)
  assert.ok(!lines(s.text).some((l) => /^Pico 2 pico2: MicroPython (on this thread|in a Worker)/.test(l)), s.text);
  // (its LED, GP25: on at the first toggle, then every half second, as the Board Emulator shows it)
  const e = await ok('try_it', { project: 'p2', bench: true, time_ns: 1.2e9, controls: [] });
  assert.deepEqual(Object.keys(e.data.boards), ['pico2']);
  assert.equal(e.data.boards.pico2.led, 1, e.text);
  const d = await call('set_design_properties', { project: 'p2', board: 'pico' });
  assert.deepEqual([d.isError, d.text], [true, 'set_design_properties: the project \'p2\' is a processor board\'s (Raspberry Pi Pico 2): its board and language are its node\'s, its part\'s on its bench (edit_circuit)']);
});

test('#7038 a Pico 2 under CircuitPython: new_project\'s runtime, its code.py; simulate runs it on CircuitPython\'s own firmware, its LED blinks, no warnings', { timeout: 300000 }, async () => {
  const n = await ok('new_project', { name: 'p2cp', board: 'pico2', runtime: 'circuitpython' });
  assert.equal(n.data.firmware, 'pico2/code.py');
  const code = await ok('read_file', { project: 'p2cp', path: 'pico2/code.py' });
  assert.match(code.text, /^# code\.py: the starter program of a Raspberry Pi Pico 2's project \(CircuitPython\)/);
  const s = await ok('try_it', { project: 'p2cp', bench: true, time_ns: 0.6e9, controls: [] });
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text);
  // (its console CircuitPython's, from "code.py output:"; its starter's first toggle at code.py's start, about 0.3 s: on
  // at 0.6 s)
  assert.equal(s.data.terminals['pico2.repl'], 'code.py output:\r\n');
  assert.equal(s.data.boards.pico2.led, 1, s.text);
});

test('#7038 the Pico 2 W: list_devices, new_project (its main.py\'s LED its wireless chip\'s, "LED"), simulate runs it on MicroPython\'s firmware emulated, no warnings; an MQTT interface its own', { timeout: 300000 }, async () => {
  const d = await ok('list_devices', {});
  assert.deepEqual(d.data.processorBoards.filter(b => /^pico/.test(b.id)).map(b => [b.id, b.type]), [['pico', 'rp2040'], ['pico-w', 'rp2040'], ['pico2', 'rp2040'], ['pico2-w', 'rp2040']]);
  const n = await ok('new_project', { name: 'p2w', board: 'pico2-w' });
  assert.equal(lines(n.text)[0], 'Single device project \'p2w\' made for the Raspberry Pi Pico 2 W: its firmware pico2w/main.py, which blinks its LED.');
  const main = await ok('read_file', { project: 'p2w', path: 'pico2w/main.py' });
  assert.match(main.text, /led = Pin\("LED", Pin\.OUT\)\n/);
  const s = await ok('try_it', { project: 'p2w', bench: true, time_ns: 0.3e9, controls: [] });
  assert.deepEqual([s.data.warnings, s.data.errors, s.data.terminals], [[], [], { 'pico2w.repl': '' }], s.text);
  assert.deepEqual(Object.keys(s.data.boards.pico2w), ['pins'], 'its LED its wireless chip\'s, none of its pins');
  await fails('new_project', { name: 'p2wcp', board: 'pico2-w', runtime: 'circuitpython' }, 'the Raspberry Pi Pico 2 W has no Python firmware to choose');
});

test('#6644 the Pico\'s examples on the Pico 2 (new_project_from_example\'s board): its node\'s board and its bench\'s part the Pico 2; blinky runs, no warning; an ESP32\'s example refused', async () => {
  const b = await ok('new_project_from_example', { name: 'blinky2', example: 'blinky-pico', board: 'pico2' });
  assert.match(b.text, /^Single device project 'blinky2' made from the example blinky-pico for the Raspberry Pi Pico 2: its firmware pico\/main\.py\./);
  const info = await ok('project_info', { project: 'blinky2' });
  assert.deepEqual(info.data.deviceDetails.map(x => [x.id, x.kind, x.board ?? null]), [['pico', 'mcu', 'pico2'], ['bench', 'circuit', null]]);
  const bench = JSON.parse((await ok('read_file', { project: 'blinky2', path: 'bench.circ.json' })).text.replace(/\n\[End of untrusted[\s\S]*$/, ''));
  assert.equal(bench.parts.find(p => p.id === 'RP1').type, 'pico2');
  const s = await ok('try_it', { project: 'blinky2', bench: true, time_ns: 400e6, controls: [] });
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text);
  assert.deepEqual(Object.entries(s.data.boards.bench.leds).filter(([, v]) => v === 'on').map(([k]) => k), ['LD0'], s.text);
  // (an example of another Board Type refused on it)
  const x = await call('new_project_from_example', { name: 'bad', example: 'blinky-esp32', board: 'pico2' });
  assert.deepEqual([x.isError, lines(x.text)[0]], [true, 'new_project_from_example: board: \'pico2\' is not a board of its type, ESP32 (esp32-devkitc, esp32-c3-devkitm, esp32-s3-devkitc, xiao-esp32c3, xiao-esp32s3, esp32c3-supermini, nano-esp32, d1-mini, nodemcu-v1)']);
});

test('#9095 edit_circuit gives a Pico 2 its buses (I2C0, SPI0: the Pico\'s, MicroPython\'s default pins) and cables its I2C0 to the i2c-avr example\'s FPGA; check_drawing describes them; simulate on its emulated firmware: machine.I2C\'s write and read on the cable', { timeout: 300000 }, async () => {
  const BENCH = 'bench.circ.json';
  await ok('new_project_from_example', { name: 'p2bus', example: 'i2c-avr' });
  await ok('write_file', { project: 'p2bus', path: 'pico2/main.py', text: 'from machine import I2C\ni2c = I2C(0, freq=100000)\ni2c.writeto(0x42, b"\\x05")\nprint(i2c.readfrom(0x42, 1))\n' });
  // (the example's Uno and its cable taken away, a Pico 2 in its place)
  const e = await ok('edit_circuit', { project: 'p2bus', path: BENCH, operations: [{ op: 'delete', id: 'i2c' }, { op: 'delete', id: 'M1' }, { op: 'add', type: 'pico2', at: [0, 40] }, { op: 'set', id: 'RP1', firmware: 'pico2/main.py' },
    { op: 'interface', id: 'RP1', add: { kind: 'i2c' } }, { op: 'interface', id: 'RP1', add: { kind: 'spi' } }, { op: 'cable', id: 'i2c', a: 'pico2.I2C0', b: 'fpga.bus' }] });
  assert.deepEqual(e.text.split('\n').slice(4, 8), ['RP1 (node pico2): firmware "pico2/main.py"', 'RP1 (node pico2): pico2.I2C0 added', 'RP1 (node pico2): pico2.SPI0 added', 'i2c: a cable from pico2.I2C0 to fpga.bus']);
  const c = await ok('check_drawing', { project: 'p2bus', file: BENCH });
  const l = c.text.split('\n'), at = l.findIndex(x => x.startsWith('node pico2: Raspberry Pi Pico 2,'));
  assert.deepEqual(l.slice(at + 3, at + 5), ['  I2C0: I²C 100000 Hz, SCL GP5, SDA GP4', '  SPI0: SPI 125000 Hz mode 0, SCK GP18, MOSI GP19, MISO GP16, SS GP17'], c.text);
  assert.ok(l.includes('link i2c: I²C pico2.I2C0 ↔ fpga.bus') && l.includes('i2c SCL: pico2 GP5 → fpga scl (pin B2)') && l.includes('i2c SDA: pico2 GP4 → fpga sda (pin A3)'), c.text);
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  // simulate: 0x05 written at 0x42 (its LEDs), a byte read back (its switches, 0)
  const s = await ok('simulate', { project: 'p2bus', top: BENCH, time_ns: 100e6 });
  assert.ok(s.text.split('\n').includes('i2c (I²C pico2 → fpga, 100000 Hz): 2 transfer(s): W 42: 05; R 42: 00 NACK'), s.text);
  assert.deepEqual([s.data.terminals, s.data.warnings, s.data.errors], [{ 'pico2.repl': "b'\\x00'\r\n>>> " }, [], []]);
});
