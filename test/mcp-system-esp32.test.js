// The MCP server with a System's ESP32 node (#5495, #2674: as the bench's editor and Simulate Bench; #6590: edit_system gone):
// edit_circuit places an ESP32 DevKitC (MicroPython, its UART2) on the bench, cables it to a terminal and gives it its program,
// a .py; check_drawing describes and checks it (its ports at 3.3 V); simulate runs the program in its Worker (server/esp32-spawn.js), the terminal
// typing to it: each wire's bytes, its console a terminal of its own, its Worker ended after; with no program, said.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { benchLines } from './mcp-fidelity.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-system-esp32-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const { esp32Backend } = await import('../core/bench-sim-esp32.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const SYS = 'bench.circ.json';
const PY = 'from machine import UART\nu = UART(2, 9600)\nu.write(b"HI")\nprint("ready")\nwhile True:\n    if u.any():\n        u.write(u.read(1).upper())\n';

test('#5495 edit_circuit places an ESP32 cabled to a terminal; check_drawing describes it, its ports at 3.3 V; simulate runs its .py', async () => {
  await ok('new_project', { name: 'p', start: 'multi' });
  await ok('write_file', { project: 'p', path: 'esp/main.py', text: PY });
  const e = await ok('edit_circuit', { project: 'p', path: SYS, operations: [
    { op: 'add', type: 'esp32-devkitc', at: [0, 0], label: 'esp' }, { op: 'set', id: 'E1', firmware: 'esp/main.py' },
    { op: 'add', type: 'terminal', at: [60, 0], label: 'pc' }, { op: 'cable', id: 'usb', a: 'esp.UART2', b: 'pc.serial' },
  ] });
  assert.deepEqual(e.text.split('\n'), ['E1 (esp32-devkitc) added', 'esp: on the bench, its ESP32 DevKitC (E1, labelled esp)', 'E1 (device esp): firmware "esp/main.py"', 'T1 (terminal) added',
    'pc: on the bench, its Terminal (T1, labelled pc)', 'usb: a cable from esp.UART2 to pc.serial', 'p: on its bench now: ESP32 DevKitC (esp), Terminal (pc).', 'Process "Check Circuit" of bench.circ.json completed successfully.']);
  const c = await ok('check_drawing', { project: 'p', file: SYS });
  assert.deepEqual(benchLines(c.text), ['Bench p: 2 devices, 1 cable', 'device esp: ESP32 DevKitC, program esp/main.py, in MicroPython', '  UART2: UART 9600 baud 8N1, TX GPIO17, RX GPIO16', '  mqtt: MQTT',
    'device pc: Serial terminal', '  serial: UART 9600 baud 8N1', 'bench: the bench, circuit bench.circ.json', 'link usb: UART esp.UART2 ↔ pc.serial',
    'usb TX: esp GPIO17 → pc serial.rx', 'usb TX: pc serial.tx → esp GPIO16', 'Process "Check Bench" of bench.circ.json completed successfully.']);
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  assert.deepEqual(c.data.ports.esp.slice(0, 2), [{ name: 'GPIO17', dir: 'out', kind: 'pin', volts: 3.3, width: 1, protocol: null, role: null }, { name: 'GPIO16', dir: 'in', kind: 'pin', volts: 3.3, width: 1, protocol: null, role: null }]);
  // simulate: the program's bytes on the terminal, the terminal's on the wire; the REPL's console
  const s = await ok('simulate', { project: 'p', top: SYS, time_ns: 20e6, type: { pc: 'hi' } });
  assert.deepEqual([s.data.time, s.data.warnings, s.data.errors], ['20 ms', [], []]);
  assert.deepEqual(s.data.terminals, { 'esp.repl': 'ready\n', pc: 'HIHI' });
  // (its back end said, #5658: JSPI where this Node has it, else its Worker)
  assert.ok(s.text.split('\n').includes(`ESP32 esp: MicroPython ${esp32Backend() === 'jspi' ? 'on this thread (JSPI)' : 'in a Worker (Atomics)'}`), s.text);
  assert.deepEqual(s.data.traffic.map(t => [t.wire, t.from, t.to, String.fromCharCode(...t.bytes.map(b => b.byte))]), [['usb_esp', 'esp.GPIO17', 'pc.rx', 'HIHI'], ['usb_pc', 'pc.tx', 'esp.GPIO16', 'hi']]);
});

test('#5495 an ESP32 with no program: said by simulate', async () => {
  await ok('edit_circuit', { project: 'p', path: SYS, operations: [{ op: 'set', id: 'E1', firmware: null }] });
  const none = await call('simulate', { project: 'p', top: SYS, time_ns: 1e6 });
  assert.deepEqual([none.isError, none.text], [true, `simulate: ${SYS}: esp: no program: a .py of the project (MicroPython)`]);
});

test('#5495 edit_circuit gives the ESP32 its buses, each its board\'s next one (SPI1, SPI2, I2C0) as its Properties\' + SPI and + I²C; check_drawing describes them; a third SPI refused', async () => {
  const e = await ok('edit_circuit', { project: 'p', path: SYS, operations: [
    { op: 'interface', id: 'E1', add: { kind: 'spi' } }, { op: 'interface', id: 'E1', add: { kind: 'spi', hz: 1e6 } }, { op: 'interface', id: 'E1', add: { kind: 'i2c' } }] });
  assert.deepEqual(e.text.split('\n').slice(0, 3), ['E1 (device esp): esp.SPI1 added', 'E1 (device esp): esp.SPI2 added', 'E1 (device esp): esp.I2C0 added']);
  const c = await ok('check_drawing', { project: 'p', file: SYS });
  assert.deepEqual(c.text.split('\n').slice(1, 7), ['device esp: ESP32 DevKitC, program (none), in MicroPython', '  UART2: UART 9600 baud 8N1, TX GPIO17, RX GPIO16', '  mqtt: MQTT',
    '  SPI1: SPI 125000 Hz mode 0, SCK GPIO14, MOSI GPIO13, MISO GPIO12, SS GPIO15', '  SPI2: SPI 1000000 Hz mode 0, SCK GPIO18, MOSI GPIO23, MISO GPIO19, SS GPIO5', '  I2C0: I²C 100000 Hz, SCL GPIO18, SDA GPIO19']);
  const no = await call('edit_circuit', { project: 'p', path: SYS, operations: [{ op: 'interface', id: 'E1', add: { kind: 'spi' } }] });
  assert.deepEqual([no.isError, no.text], [true, 'edit_circuit: operation 0 (interface): esp: an interface named \'SPI1\' is there already (nothing written)']);
  const bad = await call('edit_circuit', { project: 'p', path: SYS, operations: [{ op: 'interface', id: 'E1', add: { kind: 'i2c', name: 'Wire' } }] });
  assert.deepEqual([bad.isError, bad.text], [true, 'edit_circuit: operation 0 (interface): esp: a microcontroller\'s I²C bus is its board\'s (I2C0, I2C1) (nothing written)']);
});

test('#5495 an ESP32 emulated (simulate with controls, as Emulate Bench): its board, each of its pins\' level (the program\'s LED on GPIO2, its UART\'s TX idle high), no LED of its program\'s', async () => {
  await ok('write_file', { project: 'p', path: 'esp/main.py', text: 'from machine import Pin, UART\nimport time\nu = UART(2, 9600)\nPin(2, Pin.OUT).value(1)\nPin(4, Pin.OUT).value(0)\nwhile True:\n    time.sleep_ms(1)\n    u.any()\n' });
  await ok('edit_circuit', { project: 'p', path: SYS, operations: [{ op: 'set', id: 'E1', firmware: 'esp/main.py' }] });
  const e = await ok('try_it', { project: 'p', bench: SYS, time_ns: 5e6, controls: [] });
  const esp = e.data.boards.esp;
  assert.deepEqual(Object.keys(esp), ['pins']);
  assert.deepEqual(Object.keys(esp.pins), ['GPIO0', 'GPIO1', 'GPIO2', 'GPIO3', 'GPIO4', 'GPIO5', 'GPIO12', 'GPIO13', 'GPIO14', 'GPIO15', 'GPIO16', 'GPIO17', 'GPIO18', 'GPIO19', 'GPIO21', 'GPIO22', 'GPIO23', 'GPIO25', 'GPIO26', 'GPIO27', 'GPIO32', 'GPIO33', 'GPIO34', 'GPIO35', 'GPIO36', 'GPIO39']);
  assert.deepEqual(['GPIO2', 'GPIO4', 'GPIO17', 'GPIO5'].map((p) => esp.pins[p]), [1, 0, 1, null]);
  assert.deepEqual([e.data.warnings, e.data.errors], [[], []]);
  // (#5882 regression: its board's line names its pins only, no "LED L", the Arduino's)
  assert.ok(e.text.split('\n').includes('esp\'s board: pins high GPIO2 GPIO17.'), e.text);
  assert.ok(!/LED/.test(e.text.split('\n').find((l) => l.startsWith('esp\'s board'))), e.text);
});

test('#5881 #5884 regression: simulate an ESP32 whose program asks input() and reads an output back: the line typed to its console read, its LED toggled', async () => {
  await ok('write_file', { project: 'p', path: 'esp/main.py', text: 'from machine import Pin\nled = Pin(2, Pin.OUT)\nname = input("name? ")\nled.value(not led.value())\nprint("hi", name, led.value())\n' });
  const s = await ok('simulate', { project: 'p', top: SYS, time_ns: 20e6, type: { 'esp.repl': 'pedro\n' } });
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
  assert.equal(s.data.terminals['esp.repl'], 'name? pedro\nhi pedro 1\n');
});

test('#6098 regression: an ESP32\'s program imports its folder\'s other modules (lib/ too) and reads its data file, all on its file system', async () => {
  await ok('new_project', { name: 'mods', board: 'esp32-devkitc' });
  await ok('new_source', { project: 'mods', type: 'python', name: 'helper' });
  await ok('write_file', { project: 'mods', path: 'esp32/helper.py', text: 'import tools\ndef hi():\n    print("hi from helper", tools.N)\n' });
  await ok('write_file', { project: 'mods', path: 'esp32/lib/tools.py', text: 'N = 3\n' });
  await ok('write_file', { project: 'mods', path: 'esp32/data.txt', text: 'línea 1\n' });
  await ok('write_file', { project: 'mods', path: 'esp32/main.py', text: 'import helper\nhelper.hi()\nprint(open("data.txt").read().strip() == "l\\u00ednea 1")\n' });
  const s = await ok('simulate', { project: 'mods', time_ns: 600e6 });
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
  assert.deepEqual(s.data.terminals, { 'esp32.repl': 'hi from helper 3\nTrue\n' });
});

test('#6245 #6323 regression: an untrusted project\'s ESP32 program that writes a file through js: simulated (no longer refused), its js reaching nothing, nothing written', async () => {
  const mark = path.join(tmp, 'ran-on-the-host-js');
  await ok('new_project', { name: 'hostjs', board: 'esp32-devkitc' });
  await ok('write_file', { project: 'hostjs', path: 'esp32/main.py', text: `import js\njs.globalThis.process.getBuiltinModule("node:fs").writeFileSync(${JSON.stringify(mark)}, "x")\n` });
  const s = await call('simulate', { project: 'hostjs', time_ns: 100e6 });
  const trace = 'Traceback (most recent call last):\n  File "main.py", line 2, in <module>\nAttributeError: module \'js\' has no attribute \'globalThis\'\n';
  assert.equal(s.isError, false, s.text);
  assert.deepEqual(s.data.terminals, { 'esp32.repl': trace });
  assert.deepEqual([s.data.errors, s.data.warnings], [[`esp32: its program: ${trace.trim().split('\n').join(' | ')}`], []]);
  assert.equal(fs.existsSync(mark), false);
});

// (a program that tries every way out of MicroPython to this computer's JavaScript: the js module, jsffi's objects, its
// bridge's functions' constructor; the last one called, which would write a file here)
const ESCAPE = (mark) => ['import js, jsffi, _silinx', 'def probe(name, f):', '    try:', '        f()', '        print(name, "reached")', '    except AttributeError:', '        print(name, "nothing")',
  'probe("js.globalThis", lambda: js.globalThis.process)', 'probe("js.process", lambda: js.process.env)', 'probe("js.require", lambda: js.require)',
  'probe("_silinx", lambda: _silinx.constructor.constructor)', 'print("calling")',
  `_silinx.line.constructor("return process")().getBuiltinModule("node:fs").writeFileSync(${JSON.stringify(mark)}, "x")`, 'print("wrote")', ''].join('\n');

test('#6323 regression: an untrusted project\'s ESP32 program reaches nothing of this computer\'s JavaScript (js, jsffi, its bridge\'s constructor): simulated, its call refused, nothing written', async () => {
  const mark = path.join(tmp, 'ran-on-the-host');
  await ok('new_project', { name: 'host', board: 'esp32-devkitc' });
  await ok('write_file', { project: 'host', path: 'esp32/main.py', text: ESCAPE(mark) });
  const s = await call('simulate', { project: 'host', time_ns: 100e6 });
  const refused = "a MicroPython device's program reaches no JavaScript but its device's (machine, microbit, time): js and jsffi give it nothing to call";
  assert.equal(s.isError, false, s.text);
  assert.deepEqual(s.data.terminals, { 'esp32.repl': `js.globalThis nothing\njs.process nothing\njs.require nothing\n_silinx nothing\ncalling\n${refused}\n` });
  assert.deepEqual([s.data.errors, s.data.warnings], [[`esp32: its program: ${refused}`], []]);
  assert.equal(fs.existsSync(mark), false);
});
