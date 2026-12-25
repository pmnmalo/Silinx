// The MCP's single device project for a processor board alone (#5756, roadmap #5753: server/mcp-processor.js on
// core/processor-board.js): new_project with an Arduino (its blink firmware written), project_info's mode and node,
// check_system and simulate on it (no error, no warning), list_devices' processor boards, a Pico under CircuitPython,
// set_design_properties mode up to System and back down to the board; the refusals, each said.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-processor-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${message}`); };
const lines = t => t.split('\n').filter(l => !/^\[End of untrusted/.test(l) && l);
// (up to a System with one device, or down from one: format 6 reads a lone device as a single device, #7925)

test('#5756 new_project with an Arduino Uno: a single device project of it alone, its blink program, checked and simulated, its .hex built first (#7787)', async () => {
  const r = await ok('new_project', { name: 'u1', board: 'arduino-uno' });
  assert.deepEqual(lines(r.text), ['Project \'u1\' made for the Arduino Uno: its program uno/blink.asm, which blinks its LED: Implement\'s Build makes its firmware uno/build/blink.hex.']);
  assert.deepEqual(r.data, { project: 'u1', board: 'arduino-uno', devices: [{ id: 'A1', name: 'uno', kind: 'mcu', board: 'arduino-uno', type: 'arduino-uno' }], bench: 'bench.circ.json', node: 'uno', system: 'bench.circ.json', firmware: 'uno/build/blink.hex', trusted: false });
  assert.ok(['uno/blink.asm', 'bench.circ.json'].every(f => fs.existsSync(path.join(P.projectDir('u1'), f))));
  assert.ok(!fs.existsSync(path.join(P.projectDir('u1'), 'uno/build/blink.hex')), 'no .hex shipped');
  const info = (await ok('project_info', { project: 'u1' })).data;
  assert.deepEqual(info.devices, r.data.devices, 'the devices as project_info says them (#10872)');
  assert.deepEqual([info.devices.length, info.board, info.deviceDetails.map(n => [n.id, n.kind, n.board, n.files])], [1, 'arduino-uno', [['uno', 'mcu', 'arduino-uno', ['uno/build/blink.hex']], ['bench', 'circuit', null, ['bench.circ.json']]]]);   // (its bench's node too, #7735)
  assert.equal((await ok('list_projects', {})).data.projects.find(p => p.name === 'u1').devices.length, 1);
  const c = await ok('check_drawing', { project: 'u1', file: 'bench.circ.json' });
  assert.deepEqual([lines(c.text)[0], c.data.errors, c.data.warnings], ['Bench u1: 1 device, 0 cables', [], []]);
  const s = await ok('simulate', { project: 'u1', top: 'bench.circ.json', time_ns: 1e6 });
  assert.deepEqual([s.data.time, s.data.errors, s.data.warnings], ['1 ms', [], []]);
  assert.deepEqual(lines(s.text).slice(0, 3), ['Building uno\'s firmware first (no uno/build/blink.hex yet)', 'uno: its program uno/blink.asm for arduino-uno, by Silinx\'s AVR assembler.',
    'uno: its firmware uno/build/blink.hex, 30 bytes of the flash.']);
  assert.ok(fs.existsSync(path.join(P.projectDir('u1'), 'uno/build/blink.hex')));
});

test('#5756 a Pico under CircuitPython; list_devices\' processor boards; refusals', async () => {
  const p = await ok('new_project', { name: 'p1', board: 'pico', start: 'single', runtime: 'circuitpython' });
  assert.equal(p.data.firmware, 'pico/code.py');
  assert.match(fs.readFileSync(path.join(P.projectDir('p1'), 'pico/code.py'), 'utf8'), /^# code\.py: the starter program of a Raspberry Pi Pico's project \(CircuitPython\)/);
  const e = await ok('new_project', { name: 'x1', board: 'explorer-1632' });
  // (its starter main.c, #7896: built by Silinx's XC16, test/xc16-open.test.js)
  assert.deepEqual([e.data.firmware, lines(e.text)[0]], ['pic/build/pic.hex', 'Project \'x1\' made for the Explorer 16/32: its program pic/main.c, which blinks its LED: Implement\'s Build makes its firmware pic/build/pic.hex.']);
  assert.match(fs.readFileSync(path.join(P.projectDir('x1'), 'pic/main.c'), 'utf8'), /^\/\* main\.c: the starter program of an Explorer 16\/32 project/);
  const d = await ok('list_devices', {});
  assert.deepEqual(d.data.processorBoards.map(b => [b.id, b.type]), [['arduino-uno', 'avr'], ['arduino-nano', 'avr'], ['arduino-pro-mini', 'avr'], ['arduino-pro-mini-3v3', 'avr'], ['arduino-mega', 'avr'], ['arduino-leonardo', 'avr'], ['pro-micro', 'avr'], ['pro-micro-3v3', 'avr'], ['explorer-1632', 'pic24'], ['explorer-1632-dspic33', 'dspic33'], ['explorer-1632-pic32', 'pic32'], ['picdem2plus', 'pic16'], ['picdem4', 'pic16'], ['pico', 'rp2040'], ['pico-w', 'rp2040'], ['pico2', 'rp2040'], ['pico2-w', 'rp2040'], ['esp32-devkitc', 'esp32'], ['esp32-devkit-v1', 'esp32'], ['esp32-c3-devkitm', 'esp32'], ['esp32-s3-devkitc', 'esp32'], ['xiao-esp32c3', 'esp32'], ['xiao-esp32s3', 'esp32'], ['esp32c3-supermini', 'esp32'], ['nano-esp32', 'esp32'], ['d1-mini', 'esp32'], ['nodemcu-v1', 'esp32'], ['microbit-v2', 'nrf52'], ['nano-33-ble', 'avr'], ['nucleo-f401re', 'stm32'], ['nucleo-f446re', 'stm32'], ['bluepill', 'stm32'], ['blackpill', 'stm32'], ['uno-r4-minima', 'avr'], ['uno-r4-wifi', 'avr'], ['msp-exp430g2et', 'msp430'], ['msp-exp430fr2433', 'msp430']]);
  assert.deepEqual(lines(d.text).slice(-38), ['Processor boards (each alone on a bench: new_project board):', '  arduino-uno: Arduino Uno (ATmega328P)', '  arduino-nano: Arduino Nano (ATmega328P)', '  arduino-pro-mini: Arduino Pro Mini (ATmega328P)', '  arduino-pro-mini-3v3: Arduino Pro Mini 3.3 V (ATmega328P)', '  arduino-mega: Arduino Mega 2560 (ATmega2560)', '  arduino-leonardo: Arduino Leonardo (ATmega32U4)', '  pro-micro: SparkFun Pro Micro (ATmega32U4)', '  pro-micro-3v3: SparkFun Pro Micro 3.3 V (ATmega32U4)',
    '  explorer-1632: Explorer 16/32 (PIC24FJ1024GB610)', '  explorer-1632-dspic33: Explorer 16/32 (dsPIC33EP512MU810)', '  explorer-1632-pic32: Explorer 16/32 (PIC32MX360F512L)', '  picdem2plus: PICDEM 2 Plus (PIC16F877A)', '  picdem4: PICDEM 4 (PIC16F628A, PIC16F627A, PIC16F648A, PIC16F88, PIC16F819, PIC16F818, PIC12F675, PIC12F629, PIC16F676, PIC16F630, PIC16F684)', '  pico: Raspberry Pi Pico (RP2040)', '  pico-w: Raspberry Pi Pico W (RP2040)', '  pico2: Raspberry Pi Pico 2 (RP2350)', '  pico2-w: Raspberry Pi Pico 2 W (RP2350)', '  esp32-devkitc: ESP32 DevKitC (ESP32-WROOM-32)', '  esp32-devkit-v1: ESP32 DevKit V1 (ESP32-WROOM-32)',
    '  esp32-c3-devkitm: ESP32-C3-DevKitM-1 (ESP32-C3-MINI-1)', '  esp32-s3-devkitc: ESP32-S3-DevKitC-1 (ESP32-S3-WROOM-1)', '  xiao-esp32c3: XIAO ESP32C3 (ESP32-C3)', '  xiao-esp32s3: XIAO ESP32S3 (ESP32-S3)', '  esp32c3-supermini: ESP32-C3 SuperMini (ESP32-C3)', '  nano-esp32: Arduino Nano ESP32 (ESP32-S3)', '  d1-mini: LOLIN D1 mini (ESP8266EX)', '  nodemcu-v1: NodeMCU DevKit v1.0 (ESP8266EX)', '  microbit-v2: BBC micro:bit v2 (nRF52833)', '  nano-33-ble: Arduino Nano 33 BLE Rev2 (nRF52840)', '  nucleo-f401re: Nucleo-F401RE (STM32F401RE)', '  nucleo-f446re: Nucleo-F446RE (STM32F446RE)', '  bluepill: Blue Pill (STM32F103C8)', '  blackpill: Black Pill (STM32F411CE)', '  uno-r4-minima: Arduino Uno R4 Minima (RA4M1)', '  uno-r4-wifi: Arduino Uno R4 WiFi (RA4M1)', '  msp-exp430g2et: MSP-EXP430G2ET (MSP430G2553)', '  msp-exp430fr2433: MSP-EXP430FR2433 (MSP430FR2433)']);
  await fails('new_project', { name: 'r1', board: 'arduino-uno', runtime: 'circuitpython' }, 'the Arduino Uno has no Python firmware to choose');
  await fails('new_project', { name: 'r2', board: 'pico', language: 'vhdl' }, 'language: a processor board\'s project has none (its firmware is its program)');
  await fails('new_project', { name: 'r3', runtime: 'micropython' }, 'runtime: a Raspberry Pi Pico\'s Python firmware: give a processor board (board pico, pico-w, pico2 or pico2-w)');
  await fails('new_project', { name: 'r4', board: 'pico', start: 'circuit' }, 'start circuit: a new project begins with no device; give start circuit or a board, not both');
  const names = (await P.listProjects()).map(x => x.name);
  for (const n of ['r1', 'r2', 'r3', 'r4']) assert.ok(!names.includes(n), `${n} not made`);
});

test('#5875 the ESP32\'s starter: no Pin.toggle (the ESP32\'s MicroPython has none), its level kept by the program: GPIO2 on, then off, no error', async () => {
  await ok('new_project', { name: 'e2', board: 'esp32-devkitc' });
  const py = fs.readFileSync(path.join(P.projectDir('e2'), 'esp32/main.py'), 'utf8');
  assert.ok(!py.includes('toggle') && py.includes('    on = not on\n    led.value(on)\n'), py);
  const at = async ms => { const s = await ok('try_it', { project: 'e2', bench: true, time_ns: ms * 1e6, controls: [] }); assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text); return s.data.boards.esp32.pins.GPIO2; };
  assert.deepEqual([await at(300), await at(800)], [1, 0]);
});

test('#6110 regression: project_info on a processor board\'s single device project says its board and its microcontroller, no FPGA device, top nor constraints', async () => {
  const want = { 'arduino-uno': 'Arduino Uno (ATmega328P)', 'arduino-nano': 'Arduino Nano (ATmega328P)', pico: 'Raspberry Pi Pico (RP2040)', 'esp32-devkitc': 'ESP32 DevKitC (ESP32-WROOM-32)', 'explorer-1632': 'Explorer 16/32 (PIC24FJ1024GB610)', 'explorer-1632-dspic33': 'Explorer 16/32 (dsPIC33EP512MU810)', 'explorer-1632-pic32': 'Explorer 16/32 (PIC32MX360F512L)', 'microbit-v2': 'BBC micro:bit v2 (nRF52833)' };
  for (const [board, said] of Object.entries(want)) {
    const name = `i6110_${board.replace(/-/g, '_')}`;
    await ok('new_project', { name, board });
    const r = await ok('project_info', { project: name });
    assert.equal(lines(r.text)[0], `${name}: one device on its bench, the ${said}`);
    assert.ok(!/xc3s|top \(none\)|constraints \(none\)/.test(r.text), r.text);
    assert.deepEqual([r.data.devices.length, r.data.board, r.data.device, r.data.constraints], [1, board, null, null]);
  }
  // (an FPGA's single device project as before)
  await ok('new_project', { name: 'i6110_basys2', board: 'basys2' });
  assert.match(lines((await ok('project_info', { project: 'i6110_basys2' })).text)[0], /^i6110_basys2: top \(none\), test bench \(none\), basys2 \(xc3s250ecp132-4\), constraints /);
});

test('#6111 regression: a processor board\'s single device project, and a new multi-device project, have no src/, sim/ nor constraints/ (each node\'s sources in its folder); an FPGA\'s and a Circuit\'s theirs', async () => {
  const dirs = name => fs.readdirSync(P.projectDir(name), { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort();
  await ok('new_project', { name: 'd6111_uno', board: 'arduino-uno' });
  assert.deepEqual(dirs('d6111_uno'), ['uno']);
  await ok('new_project', { name: 'd6111_pico', board: 'pico' });
  assert.deepEqual(dirs('d6111_pico'), ['pico']);
  await ok('new_project', { name: 'd6111_sys', start: 'multi' });
  assert.deepEqual(dirs('d6111_sys'), []);   // (its bench, its one node, #6328, at its root, #7426)
  await ok('new_project', { name: 'd6111_fpga', board: 'basys2' });
  assert.deepEqual(dirs('d6111_fpga'), ['basys2']);   // (its bench at its root, #6834, #7426; its files in its device's folder, #7013)
  assert.deepEqual(fs.readdirSync(path.join(P.projectDir('d6111_fpga'), 'basys2'), { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort(), ['constraints', 'sim', 'src']);
  await ok('new_project', { name: 'd6111_circ', start: 'circuit' });
  assert.deepEqual(dirs('d6111_circ'), ['sim', 'src']);   // (its bench at its root, #7426)
  // (the Uno's project still made, compiled and simulated: its files in its node's folder)
  const s = await ok('simulate', { project: 'd6111_uno', top: 'bench.circ.json', time_ns: 1e6 });
  assert.deepEqual([s.data.errors, s.data.warnings], [[], []]);
});
