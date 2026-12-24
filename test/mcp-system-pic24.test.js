// The MCP server with a System's PIC24 node (#5484, #2674: as the bench's editor and Simulate Bench; #6590: edit_system
// gone): edit_circuit places an Explorer 16/32 (its UART) on the bench, cables it to a terminal and gives it its .hex;
// check_drawing describes and checks it (its
// typed ports at 3.3 V; an .elf refused); simulate runs its firmware (made by the tests' assembler) with the terminal
// typing to it, each wire's bytes; with no firmware, said; a drawing written in its folder, its C not made, said; with
// controls (Emulate Bench), its Explorer 16/32's buttons, R6 and temperature set, what it shows (its LEDs, its LCD).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import path from 'node:path';
import { echoHex, explorerHex, buttonsHex } from './pic24-node-lib.mjs';
import { systemFileText } from '../core/bench-doc.js';
import { partDef } from '../core/circuit-parts.js';
import { benchLines } from './mcp-fidelity.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-system-pic24-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const BENCH = 'bench.circ.json';
const P = await import('../server/projects.js');
// the System `sys` written as the project `name`'s bench (#7925: a System document of before is its migration's alone)
const setBench = (name, sys) => fs.writeFileSync(path.join(P.projectDir(name), BENCH), systemFileText(BENCH, sys, '', { defOf: partDef }));

test('#5484 edit_circuit places an Explorer 16/32 cabled to a terminal; check_drawing describes it, its ports at 3.3 V; simulate runs its .hex', async () => {
  await ok('new_project', { name: 'pb', start: 'multi' });
  await ok('write_file', { project: 'pb', path: 'pic/echo.hex', text: echoHex() });
  const e = await ok('edit_circuit', { project: 'pb', path: BENCH, operations: [
    { op: 'add', type: 'explorer-1632', at: [0, 0], label: 'pic' }, { op: 'set', id: 'X1', firmware: 'pic/echo.hex' },
    { op: 'add', type: 'terminal', at: [100, 0], label: 'pc' }, { op: 'cable', id: 'usb', a: 'pic.UART', b: 'pc.serial' },
  ] });
  assert.deepEqual(e.text.split('\n'), ['X1 (explorer-1632) added', 'pic: on the bench, its Explorer 16/32 (X1, labelled pic)', 'X1 (node pic): firmware "pic/echo.hex"', 'T1 (terminal) added',
    'pc: on the bench, its Terminal (T1, labelled pc)', 'usb: a cable from pic.UART to pc.serial', 'pb: on its bench now: Explorer 16/32 (pic), Terminal (pc).', 'Process "Check Circuit" of bench.circ.json completed successfully.']);
  const c = await ok('check_drawing', { project: 'pb', file: BENCH });
  assert.deepEqual(benchLines(c.text), ['Bench pb: 2 devices, 1 cable', 'node pic: Explorer 16/32, firmware pic/echo.hex, in C', '  UART: UART 9600 baud 8N1, TX RF5, RX RF4',
    'node pc: Serial terminal', '  serial: UART 9600 baud 8N1', 'node bench: the bench, circuit bench.circ.json', 'link usb: UART pic.UART ↔ pc.serial',
    'usb TX: pic RF5 → pc serial.rx', 'usb TX: pc serial.tx → pic RF4', 'Process "Check Bench" of bench.circ.json completed successfully.']);
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  assert.deepEqual(c.data.ports.pic, [{ name: 'RF5', dir: 'out', kind: 'pin', volts: 3.3, width: 1, protocol: null, role: null }, { name: 'RF4', dir: 'in', kind: 'pin', volts: 3.3, width: 1, protocol: null, role: null }]);
  // simulate: its prompt, then what the terminal types echoed
  const s = await ok('simulate', { project: 'pb', top: BENCH, time_ns: 20e6, type: { pc: 'Hi' } });
  assert.deepEqual([s.data.time, s.data.warnings, s.data.errors], ['20 ms', [], []]);
  const bytes = w => String.fromCharCode(...s.data.traffic.find(t => t.wire === w).bytes.map(b => b.byte));
  assert.deepEqual(s.data.traffic.map(t => [t.wire, t.from, t.to]), [['usb_pic', 'pic.RF5', 'pc.rx'], ['usb_pc', 'pc.tx', 'pic.RF4']]);
  assert.deepEqual([bytes('usb_pic'), bytes('usb_pc'), s.data.terminals], ['>Hi', 'Hi', { pc: '>Hi' }]);
  assert.equal(s.text.split('\n')[0], 'Simulate Bench: 20 ms simulated.');
});

test('#5484 a PIC24 node with no firmware, or an .elf: said by simulate and check_system; #5552 a drawing in its folder, its C made, no main.c (#7197: the user\'s, #7261)', async () => {
  await ok('edit_circuit', { project: 'pb', path: BENCH, operations: [{ op: 'set', id: 'X1', firmware: null }] });
  const none = await call('simulate', { project: 'pb', top: BENCH, time_ns: 1e6 });
  assert.deepEqual([none.isError, none.text], [true, `simulate: ${BENCH}: pic: no firmware: a .hex of the project (XC16's)`]);
  await ok('write_file', { project: 'pb', path: 'pic/echo.elf', text: 'x' });
  await ok('edit_circuit', { project: 'pb', path: BENCH, operations: [{ op: 'set', id: 'X1', firmware: 'pic/echo.elf' }] });
  const elf = await ok('check_drawing', { project: 'pb', file: BENCH });
  assert.deepEqual(elf.text.split('\n').slice(-2), ['ERROR: pic: its firmware pic/echo.elf is not a .hex (XC16\'s Intel HEX)', 'Process "Check Bench" of bench.circ.json failed (1 error(s), 0 warning(s)).']);
  const fsm = JSON.parse(fs.readFileSync(new URL('../examples/traffic-fpga/src/traffic.fsm.json', import.meta.url), 'utf8'));
  delete fsm.generatedFile;
  const w = await ok('write_file', { project: 'pb', path: 'pic/traffic.fsm.json', text: JSON.stringify(fsm, null, 2) });
  assert.deepEqual(w.text.split('\n').slice(1), ['pic/traffic.c generated from pic/traffic.fsm.json']);
  assert.match((await ok('read_file', { project: 'pb', path: 'pic/traffic.c' })).text, /\nvoid traffic_tick\(void\) \{/);
  // (no main.c made from the drawings, #7197: the node's program the user's)
  assert.equal((await call('read_file', { project: 'pb', path: 'pic/main.c' })).isError, true);
});

test('#5484 simulate with controls on an Explorer 16/32: S3 pressed, R6 and the temperature set; its LEDs, buttons and LCD said; wrong controls refused', async () => {
  // (its bench its one board, #6590)
  await ok('new_project_from_example', { name: 'p', example: 'uart-avr' });
  await ok('write_file', { project: 'p', path: 'pic/explorer.hex', text: explorerHex() });
  setBench('p', { format: 'silinx-system', version: 2, name: 'pic_board', nodes: [
    { id: 'pic', kind: 'mcu', board: 'explorer-1632', firmware: 'pic/explorer.hex', interfaces: [], x: 0, y: 0 }], links: [] });
  const s = await ok('try_it', { project: 'p', bench: BENCH, time_ns: 30e6, controls: [
    { node: 'pic', control: 'S3', on: true, at_ns: 5e6 }, { node: 'pic', control: 'R6', value: 0.25, at_ns: 5e6 }, { node: 'pic', control: 'TC1047A', value: 30, at_ns: 6e6 }] });
  assert.deepEqual(s.data.boards.pic.lcd, ['Silinx PIC24    ', 'Explorer 16/32  ']);
  assert.deepEqual([Object.entries(s.data.boards.pic.leds).filter(([, v]) => v > 0.5).map(([d]) => d), s.data.boards.pic.held, s.data.boards.pic.analog], [['D3', 'D4', 'D5'], { S3: true }, { R6: 0.25, TC1047A: 30 }]);
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
  assert.ok(s.text.split('\n').includes('pic\'s Explorer 16/32: LEDs D3 D4 D5; held S3; R6 at 25 %, 30 °C; LCD "Silinx PIC24" / "Explorer 16/32".'), s.text);
  const bad = async (controls, message) => { const x = await call('try_it', { project: 'p', bench: BENCH, time_ns: 1e6, controls }); assert.deepEqual([x.isError, x.text], [true, `try_it: ${message}`]); };
  await bad([{ node: 'pic', control: 'S9', on: true }], 'controls[0]: no button, potentiometer nor temperature sensor \'S9\' nor a free port pin on pic\'s Explorer 16/32 (S3, S4, S5, S6, R6, TC1047A, RA0…)');
  await bad([{ node: 'pic', control: 'R6', value: 2 }], 'controls[0]: R6\'s value: its travel from 0 to 1');
  await bad([{ node: 'pic', control: 'TC1047A', value: 200 }], 'controls[0]: TC1047A\'s value: a temperature (°C) from -40 to 125');
  await bad([{ node: 'nope', control: 'S3', on: true }], 'controls[0]: no FPGA node \'nope\' with a board, a circuit, an Explorer 16/32 nor a PICDEM 2 Plus, on the bench');
});

test('#5880 regression: simulate with S5 held on an Explorer 16/32 whose program reads RA7: D10 (RA7 too) off, the line says it; let go, lit by the pull-up', async () => {
  await ok('write_file', { project: 'p', path: 'pic/buttons.hex', text: buttonsHex() });
  setBench('p', { format: 'silinx-system', version: 2, name: 'pic_buttons', nodes: [
    { id: 'pic', kind: 'mcu', board: 'explorer-1632', firmware: 'pic/buttons.hex', interfaces: [], x: 0, y: 0 }], links: [] });
  const held = await ok('try_it', { project: 'p', bench: BENCH, time_ns: 40e6, controls: [{ node: 'pic', control: 'S5', on: true, at_ns: 20e6 }] });
  const lit = (r) => Object.entries(r.data.boards.pic.leds).filter(([, v]) => v > 0.5).map(([d]) => d);
  assert.deepEqual([lit(held), held.data.boards.pic.leds.D10, held.data.boards.pic.held], [['D7'], 0, { S5: true }]);
  assert.ok(held.text.split('\n').includes('pic\'s Explorer 16/32: LEDs D7; held S5; R6 at 50 %, 25 °C; LCD "" / "".'), held.text);
  assert.deepEqual([held.data.warnings, held.data.errors], [[], []]);
  const free = await ok('try_it', { project: 'p', bench: BENCH, time_ns: 40e6, controls: [] });
  assert.deepEqual([lit(free), free.data.boards.pic.leds.D10], [['D10'], 1]);
});

test('#6074 edit_circuit gives the PIC24 its buses, its board\'s next one (mikroBUS_A, mikroBUS_B, I2C1) as its Properties\' + SPI and + I²C; check_drawing describes them; a third SPI refused', async () => {
  await ok('new_project', { name: 'pi', start: 'multi' });
  const e = await ok('edit_circuit', { project: 'pi', path: BENCH, operations: [
    { op: 'add', type: 'explorer-1632', at: [0, 0], label: 'pic' },
    { op: 'interface', id: 'X1', add: { kind: 'spi' } }, { op: 'interface', id: 'X1', add: { kind: 'spi', hz: 1e6 } }, { op: 'interface', id: 'X1', add: { kind: 'i2c' } }] });
  // (its board alone on its bench, named as every device placed is, its label its node's, #7925)
  assert.deepEqual(e.text.split('\n').slice(0, 5), ['X1 (explorer-1632) added', 'pic: on the bench, its Explorer 16/32 (X1, labelled pic)', 'X1 (node pic): pic.mikroBUS_A added', 'X1 (node pic): pic.mikroBUS_B added', 'X1 (node pic): pic.I2C1 added']);
  const c = await call('check_drawing', { project: 'pi', file: BENCH });
  assert.deepEqual(c.text.split('\n').slice(1, 6), ['node pic: Explorer 16/32, firmware (none), in C', '  UART: UART 9600 baud 8N1, TX RF5, RX RF4',
    '  mikroBUS_A: SPI 125000 Hz mode 0, SCK RG6, MOSI RG8, MISO RG7, SS RG9', '  mikroBUS_B: SPI 1000000 Hz mode 0, SCK RB0, MOSI RF8, MISO RD2, SS RB2', '  I2C1: I²C 100000 Hz, SCL RA14, SDA RA15']);
  const no = await call('edit_circuit', { project: 'pi', path: BENCH, operations: [{ op: 'interface', id: 'X1', add: { kind: 'spi' } }] });
  assert.deepEqual([no.isError, no.text], [true, 'edit_circuit: operation 0 (interface): pic: an interface named \'mikroBUS_A\' is there already (nothing written)']);
  const bad = await call('edit_circuit', { project: 'pi', path: BENCH, operations: [{ op: 'interface', id: 'X1', add: { kind: 'i2c', name: 'I2C2' } }] });
  assert.deepEqual([bad.isError, bad.text], [true, 'edit_circuit: operation 0 (interface): pic: a microcontroller\'s I²C bus is its board\'s (I2C1) (nothing written)']);
});
