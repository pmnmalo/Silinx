// The MCP server with a System's RP2040 node (#5494, #2674: as the bench's editor and Simulate Bench; #6590: edit_system
// gone): edit_circuit places a Raspberry Pi Pico (MicroPython, its UARTs) on the bench, cables its UART0 to a terminal and
// gives it its program, a .py; check_drawing describes and checks it (its ports at 3.3 V); simulate runs the program with the terminal typing to it: each wire's
// bytes, its REPL's console as a terminal of its own; with no program, said. Its firmware CircuitPython's (#5697, as its
// Properties' Firmware): edit_circuit's runtime, check_drawing's description, simulate running its code.py with a module of
// its folder; another firmware refused. Its input's pull-up a weak 1 in its shield's circuit: a button to GND wins
// (#6072). Its buses (#9095): an I²C cable to an FPGA, machine.I2C on it. The firmware's files from the tests' shared folder (SILINX_RP2040_CACHE: downloaded once).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { rewrite } from './mcp-rewrite-helper.js';
import { benchLines } from './mcp-fidelity.js';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-system-rp2040-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const BENCH = 'bench.circ.json';
// (MicroPython boots in about 0.3 s of the System's time: what the terminal types before is lost, as on the board)
const PY = 'from machine import UART, Pin\nu = UART(0, 9600, tx=Pin(0), rx=Pin(1))\nu.write(b"HI")\nprint("ready")\n';

test('#5494 edit_circuit places a Pico cabled to a terminal; check_drawing describes it, its ports at 3.3 V; simulate runs its .py', async () => {
  await ok('new_project', { name: 'p', start: 'multi' });
  await ok('write_file', { project: 'p', path: 'pico/main.py', text: PY });
  const e = await ok('edit_circuit', { project: 'p', path: BENCH, operations: [
    { op: 'add', type: 'pico', at: [0, 0] }, { op: 'set', id: 'RP1', firmware: 'pico/main.py' },
    { op: 'add', type: 'terminal', at: [60, 0], label: 'pc' }, { op: 'cable', id: 'usb', a: 'pico.UART0', b: 'pc.serial' },
  ] });
  assert.deepEqual(e.text.split('\n'), ['RP1 (pico) added', 'pico: on the bench, its Raspberry Pi Pico (RP1, labelled pico)', 'RP1 (device pico): firmware "pico/main.py"', 'T1 (terminal) added',
    'pc: on the bench, its Terminal (T1, labelled pc)', 'usb: a cable from pico.UART0 to pc.serial', 'p: on its bench now: Raspberry Pi Pico (pico), Terminal (pc).', 'Process "Check Circuit" of bench.circ.json completed successfully.']);
  const c = await ok('check_drawing', { project: 'p', file: BENCH });
  assert.deepEqual(benchLines(c.text), ['Bench p: 2 devices, 1 cable', 'device pico: Raspberry Pi Pico, program pico/main.py, in MicroPython', '  UART0: UART 9600 baud 8N1, TX GP0, RX GP1', '  UART1: UART 9600 baud 8N1, TX GP4, RX GP5',
    'device pc: Serial terminal', '  serial: UART 9600 baud 8N1', 'bench: the bench, circuit bench.circ.json', 'link usb: UART pico.UART0 ↔ pc.serial',
    'usb TX: pico GP0 → pc serial.rx', 'usb TX: pc serial.tx → pico GP1', 'Process "Check Bench" of bench.circ.json completed successfully.']);
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  assert.deepEqual(c.data.ports.pico.slice(0, 2), [{ name: 'GP0', dir: 'out', kind: 'pin', volts: 3.3, width: 1, protocol: null, role: null }, { name: 'GP1', dir: 'in', kind: 'pin', volts: 3.3, width: 1, protocol: null, role: null }]);
  // simulate: the program's bytes on the terminal, the terminal's on the wire; the REPL's console
  const s = await ok('simulate', { project: 'p', top: BENCH, time_ns: 800e6, type: { pc: 'hi' } });
  assert.deepEqual([s.data.time, s.data.warnings, s.data.errors], ['800 ms', [], []]);
  assert.deepEqual(s.data.terminals, { pc: 'HI', 'pico.repl': 'ready\r\n>>> ' });
  assert.deepEqual(s.data.traffic.map(t => [t.wire, t.from, t.to, String.fromCharCode(...t.bytes.map(b => b.byte))]), [['usb_pico', 'pico.GP0', 'pc.rx', 'HI'], ['usb_pc', 'pc.tx', 'pico.GP1', 'hi']]);
});

test('#5494 a Pico with no program: said by simulate', async () => {
  await ok('edit_circuit', { project: 'p', path: BENCH, operations: [{ op: 'set', id: 'RP1', firmware: null }] });
  const none = await call('simulate', { project: 'p', top: BENCH, time_ns: 1e6 });
  assert.deepEqual([none.isError, none.text], [true, `simulate: ${BENCH}: pico: no program: a .py of the project (MicroPython or CircuitPython)`]);
});

test('#5697 edit_circuit makes the Pico\'s firmware CircuitPython: check_drawing says it, simulate runs its program as code.py with its folder\'s module; another refused', async () => {
  await ok('write_file', { project: 'p', path: 'pico/main.py', text: 'import board, busio\nfrom greet import TEXT\nu = busio.UART(board.GP0, board.GP1, baudrate=9600)\nu.write(TEXT)\nprint("ready")\nwhile True:\n    pass\n' });
  await ok('write_file', { project: 'p', path: 'pico/greet.py', text: 'TEXT = b"CP"\n' });
  const e = await ok('edit_circuit', { project: 'p', path: BENCH, operations: [{ op: 'set', id: 'RP1', firmware: 'pico/main.py', runtime: 'circuitpython' }] });
  assert.deepEqual([e.text.split('\n')[0], e.data.errors, e.data.warnings], ['RP1 (device pico): firmware "pico/main.py", runtime "circuitpython"', [], []]);
  assert.match((await ok('read_file', { project: 'p', path: BENCH })).text, /"firmware": "pico\/main\.py",\n {6}"runtime": "circuitpython"/);
  const c = await ok('check_drawing', { project: 'p', file: BENCH });
  assert.equal(c.text.split('\n')[1], 'device pico: Raspberry Pi Pico, CircuitPython, program pico/main.py');
  assert.deepEqual(c.data.plan.nodes.map(n => [n.id, n.programmer, n.reason]), [['pico', 'circuitpy', 'a CircuitPython program runs as it is']]);
  const s = await ok('simulate', { project: 'p', top: BENCH, time_ns: 500e6 });
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
  assert.deepEqual(s.data.terminals, { pc: 'CP', 'pico.repl': 'code.py output:\r\nready\r\n' });
  const bad = await call('edit_circuit', { project: 'p', path: BENCH, operations: [{ op: 'set', id: 'RP1', runtime: 'lua' }] });
  assert.deepEqual([bad.isError, bad.text], [true, 'edit_circuit: operation 0 (set): pico: the Raspberry Pi Pico\'s firmware is micropython or circuitpython, not lua (nothing written)']);
  await ok('edit_circuit', { project: 'p', path: BENCH, operations: [{ op: 'set', id: 'RP1', runtime: 'micropython' }] });
  assert.equal((await ok('check_drawing', { project: 'p', file: BENCH })).text.split('\n')[1], 'device pico: Raspberry Pi Pico, program pico/main.py, in MicroPython');
});

test('#5909 regression: a Pico emulated (simulate with controls, as Emulate Bench): its board, each of its pins\' level, its LED on GP25; its line says them', async () => {
  await ok('write_file', { project: 'p', path: 'pico/main.py', text: 'from machine import Pin\nimport time\nPin(25, Pin.OUT).value(1)\nPin(2, Pin.OUT).value(1)\nPin(3, Pin.OUT).value(0)\nwhile True:\n    time.sleep_ms(1)\n' });
  const e = await ok('try_it', { project: 'p', bench: BENCH, time_ns: 300e6, controls: [] });
  const pico = e.data.boards.pico;
  assert.deepEqual(Object.keys(pico), ['pins', 'led'], 'its board (none on the old code)');
  assert.deepEqual(Object.keys(pico.pins), [...[...Array(23).keys()], 25, 26, 27, 28].map((n) => `GP${n}`));
  assert.deepEqual(['GP25', 'GP2', 'GP3', 'GP0'].map((p) => pico.pins[p]), [1, 1, 0, 0], 'GP0, its UART0\'s TX, not set up by this program');
  assert.ok(pico.led > 0.99, `its LED: ${pico.led}`);
  // (GP5: UART1's RX, which no link drives, held idle at 1)
  assert.ok(e.text.split('\n').includes('pico\'s board: LED (GP25) on; pins high GP2 GP5 GP25.'), e.text);
  assert.deepEqual([e.data.warnings, e.data.errors], [[], []]);
});

test('#6098 regression: a MicroPython Pico\'s program imports its folder\'s other modules (lib/ too) and reads its data file, all on its file system', async () => {
  await ok('new_project', { name: 'mods', board: 'pico' });
  await ok('new_source', { project: 'mods', type: 'python', name: 'helper' });
  await ok('write_file', { project: 'mods', path: 'pico/helper.py', text: 'import tools\ndef hi():\n    print("hi from helper", tools.N)\n' });
  await ok('write_file', { project: 'mods', path: 'pico/lib/tools.py', text: 'N = 3\n' });
  await ok('write_file', { project: 'mods', path: 'pico/data.txt', text: 'línea 1\n' });
  await ok('write_file', { project: 'mods', path: 'pico/main.py', text: 'import helper\nhelper.hi()\nprint(open("data.txt").read().strip() == "l\\u00ednea 1")\n' });
  const s = await ok('simulate', { project: 'mods', time_ns: 600e6 });
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
  assert.deepEqual(s.data.terminals, { 'pico.repl': 'hi from helper 3\r\nTrue\r\n>>> ' });
});

// a Pico's shield: BTN0 from GP14 to GND, the LED LD0 on GP0 (its cathode on GND)
// (its System the shield's, #6477: the Pico's node settings its part's)
const BUTTON_TO_GND = { format: 'silinx-circuit', version: 1, name: 'shield', system: 'blinky_pico', parts: [{ id: 'RP1', type: 'pico', x: 0, y: 0, label: 'pico', firmware: 'pico/main.py', lang: 'micropython' }, { id: 'BTN0', type: 'button', x: 18, y: 6, rot: 1 }, { id: 'LD0', type: 'led', x: 0, y: 6, rot: 1 }],
  wires: [{ id: 'w1', points: [[18, 0], [18, 6]] }, { id: 'w2', points: [[18, 9], [17, 9], [17, 0]] }, { id: 'w3', points: [[0, 0], [0, 6]] }, { id: 'w4', points: [[0, 7], [0, 8], [2, 8], [2, 0]] }] };

test('#6072 regression: a Pico\'s input with its pull-up is a weak 1 in its shield\'s circuit: a button to GND pressed reads 0, no short', async () => {
  const p = 'pull6072';
  await ok('new_project_from_example', { name: p, example: 'blinky-pico' });
  await rewrite(ok, { project: p, path: 'bench.circ.json', text: JSON.stringify(BUTTON_TO_GND) });
  await rewrite(ok, { project: p, path: 'pico/main.py', text: 'from machine import Pin\nimport time\nb = Pin(14, Pin.IN, Pin.PULL_UP)\nled = Pin(0, Pin.OUT)\nwhile True:\n    led.value(1 - b.value())\n    time.sleep_ms(1)\n' });
  const run = async (controls) => {
    const s = await ok('try_it', { project: p, bench: true, time_ns: 900e6, controls });
    assert.deepEqual([s.data.warnings, s.data.errors], [[], []], 'a short circuit on the old code');
    return s.data.boards.bench.leds.LD0;
  };
  // (released: the pull-up's 1, LD0 off; pressed once MicroPython runs: GND's 0 wins, LD0 on)
  assert.equal(await run([]), 'off');
  assert.equal(await run([{ node: 'bench', control: 'BTN0', on: true, at_ns: 700e6 }]), 'on');
});

test('#9095 edit_circuit gives a Pico its buses (I2C0, SPI0: its board\'s, MicroPython\'s default pins) and cables its I2C0 to the i2c-avr example\'s FPGA; check_drawing describes them; simulate: machine.I2C\'s write and read on the cable; a bus of another name refused', async () => {
  await ok('new_project_from_example', { name: 'pbus', example: 'i2c-avr' });
  await ok('write_file', { project: 'pbus', path: 'pico/main.py', text: 'from machine import I2C\ni2c = I2C(0, freq=100000)\ni2c.writeto(0x42, b"\\x05")\nprint(i2c.readfrom(0x42, 1))\n' });
  // (the example's Uno and its cable taken away, a Pico in its place)
  const e = await ok('edit_circuit', { project: 'pbus', path: BENCH, operations: [{ op: 'delete', id: 'i2c' }, { op: 'delete', id: 'M1' }, { op: 'add', type: 'pico', at: [0, 40] }, { op: 'set', id: 'RP1', firmware: 'pico/main.py' },
    { op: 'interface', id: 'RP1', add: { kind: 'i2c' } }, { op: 'interface', id: 'RP1', add: { kind: 'spi' } }, { op: 'cable', id: 'i2c', a: 'pico.I2C0', b: 'fpga.bus' }] });
  assert.deepEqual(e.text.split('\n').slice(4, 8), ['RP1 (device pico): firmware "pico/main.py"', 'RP1 (device pico): pico.I2C0 added', 'RP1 (device pico): pico.SPI0 added', 'i2c: a cable from pico.I2C0 to fpga.bus']);
  const c = await ok('check_drawing', { project: 'pbus', file: BENCH });
  const lines = c.text.split('\n');
  assert.deepEqual(lines.slice(lines.indexOf('device pico: Raspberry Pi Pico, program pico/main.py, in MicroPython'), lines.indexOf('device pico: Raspberry Pi Pico, program pico/main.py, in MicroPython') + 5), ['device pico: Raspberry Pi Pico, program pico/main.py, in MicroPython',
    '  UART0: UART 9600 baud 8N1, TX GP0, RX GP1', '  UART1: UART 9600 baud 8N1, TX GP4, RX GP5', '  I2C0: I²C 100000 Hz, SCL GP5, SDA GP4', '  SPI0: SPI 125000 Hz mode 0, SCK GP18, MOSI GP19, MISO GP16, SS GP17']);
  assert.ok(lines.includes('link i2c: I²C pico.I2C0 ↔ fpga.bus') && lines.includes('i2c SCL: pico GP5 → fpga scl (pin B2)') && lines.includes('i2c SDA: pico GP4 → fpga sda (pin A3)'), c.text);
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  // simulate: 0x05 written at 0x42 (its LEDs), a byte read back (its switches, 0)
  const s = await ok('simulate', { project: 'pbus', top: BENCH, time_ns: 100e6 });
  assert.deepEqual(s.data.i2c.map(b => [b.link, b.from, b.to, b.hz, b.transfers.map(x => [x.read ? 'R' : 'W', x.addr, x.ack, x.data.map(d => [d.byte, d.ack])])]), [['i2c', 'pico', 'fpga', 100000, [['W', 0x42, true, [[5, true]]], ['R', 0x42, true, [[0, false]]]]]]);
  assert.ok(s.text.split('\n').includes('i2c (I²C pico → fpga, 100000 Hz): 2 transfer(s): W 42: 05; R 42: 00 NACK'), s.text);
  assert.deepEqual([s.data.terminals, s.data.warnings, s.data.errors], [{ 'pico.repl': "b'\\x00'\r\n>>> " }, [], []]);
  const bad = await call('edit_circuit', { project: 'pbus', path: BENCH, operations: [{ op: 'interface', id: 'RP1', add: { kind: 'i2c', name: 'Wire' } }] });
  assert.deepEqual([bad.isError, bad.text], [true, 'edit_circuit: operation 0 (interface): pico: a microcontroller\'s I²C bus is its board\'s (I2C0, I2C1) (nothing written)']);
});
