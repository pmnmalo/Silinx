// The Arduino Nano ESP32 (#10123; core/boards-mcu.js, core/esp32-chips.js, core/circuit-boards.js, core/board-chip-mcu.js): its
// pins against Arduino's data sheet ABX00083 (sections 12.1 and 12.2) and its schematic V0.3, its names and buses against MicroPython
// v1.29.0's ARDUINO_NANO_ESP32 (all written out here, not read from the module's tables), its two numberings, its LED on the
// run, its notes, its levels.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prepareSystem, systemInputs, systemFromInputs, systemReport, disposeSystem } from '../core/bench-run.js';
import { mcuBoard, normalizeSystem } from '../core/bench-doc.js';
import { boardChip } from '../core/esp32-chips.js';
import { BOARD_ART, BOARD_PARTS, NANO_ESP32_SILK } from '../core/circuit-boards.js';
import { checkSystem } from '../core/bench-check.js';
import { partInfo } from '../core/circuit-part-info.js';
import { memorySizes } from '../core/mcu-memory.js';
import { MCU_USB } from '../core/bench-usb.js';
import { partFidelity, MCU_BOARD_FIDELITY } from '../core/bench-kinds.js';
import { mcuWiring } from '../core/board-chip-mcu.js';
import { partDef } from '../core/circuit-parts.js';
import { processorNodeId, starterFiles, examplesFit } from '../core/processor-board.js';
import { prepareEsp32 } from '../core/bench-sim-esp32.js';
import { watchBoards, emulationBoards, withBoards, boardStates } from '../core/bench-emu.js';

before(async () => { await import('../server/esp32-spawn.js'); });
const runs = [];
after(() => runs.forEach(disposeSystem));

const ID = 'nano-esp32';
// (the schematic's headers, from their pin 1: each pin's name on the board, its GPIO or its supply)
const JP1 = [['D13', 48], ['3V3', '3V3'], ['B0', 46], ['A0', 1], ['A1', 2], ['A2', 3], ['A3', 4], ['A4', 11], ['A5', 12], ['A6', 13], ['A7', 14], ['VBUS', '5V'], ['B1', 0], ['GND', 'GND'], ['VIN', 'VIN']];
const JP2 = [['D1', 43], ['D0', 44], ['RST', 'RST'], ['GND', 'GND'], ['D2', 5], ['D3', 6], ['D4', 7], ['D5', 8], ['D6', 9], ['D7', 10], ['D8', 17], ['D9', 18], ['D10', 21], ['D11', 38], ['D12', 47]];
const name = (x) => (typeof x === 'number' ? `GPIO${x}` : x);

test('#10123 the board: its chip at 240 MHz, its pins, its buses its own MicroPython\'s, its LED on D13 at 1, MicroPython alone', () => {
  const b = mcuBoard(ID);
  assert.deepEqual([b.name, b.arch, b.chip, b.mcu, b.clockHz, b.vio, b.firmwares, b.network, processorNodeId(ID)],
    ['Arduino Nano ESP32', 'esp32', 'esp32s3', 'ESP32-S3', 240e6, 3.3, ['py'], true, 'nanoesp32']);
  assert.deepEqual([b.led, b.ledOn, b.starterLed], ['GPIO48', undefined, 'GPIO48']);
  assert.deepEqual([...b.pins].sort(), [...JP1, ...JP2].filter(([, g]) => typeof g === 'number').map(([, g]) => name(g)).sort());
  assert.deepEqual([b.uarts, b.spis, b.i2cs], [{ UART0: { tx: 'GPIO43', rx: 'GPIO44' } }, { SPI1: { sck: 'GPIO48', mosi: 'GPIO38', miso: 'GPIO47', ss: 'GPIO21' } }, { I2C0: { scl: 'GPIO12', sda: 'GPIO11' } }]);
  // (its build's mpconfigboard.h)
  const c = boardChip(b);
  assert.deepEqual([c.spi, c.i2c, c.freq, [32, 33, 37, 38, 48].map((g) => c.gpio.includes(g))], [{ 1: [48, 38, 47], 2: [18, 10, 17] }, { 0: [12, 11], 1: [8, 9] }, 240e6, [false, false, false, true, true]]);
  assert.deepEqual([MCU_USB[ID], ((m) => [m.ram.size, m.fs.size])(memorySizes({ id: 'x', kind: 'mcu', board: ID }))], [[{ vendor: '2341', product: '056b' }, { vendor: '2341', product: '0070' }], [512 * 1024, 0x960000]]);
});

test('#10123 its part: its headers\' pins the schematic\'s, each its name on the board, in the Nano\'s places, its size the data sheet\'s', () => {
  const p = BOARD_PARTS.find((x) => x.type === ID), of = (conn) => p.pins.filter((q) => q.conn === conn).sort((a, b) => a.no - b.no);
  for (const [conn, rows] of [['JP1', JP1], ['JP2', JP2]]) assert.deepEqual(of(conn).map((q) => [NANO_ESP32_SILK[q.name] ?? q.name, q.name]), rows.map(([s, g]) => [s, name(g)]), conn);
  const nano = BOARD_PARTS.find((x) => x.type === 'arduino-nano'), at = (d, silk = {}) => Object.fromEntries(d.pins.map((q) => [`${q.dx},${q.dy}`, silk[q.name] ?? q.name]));
  // (as a Nano's, but its B0 and B1 where a Nano has AREF and its second RST, its VBUS its 5V)
  const mine = at(p, NANO_ESP32_SILK), theirs = at(nano);
  assert.deepEqual(Object.keys(theirs).filter((k) => mine[k] !== theirs[k]).map((k) => `${theirs[k]} ${mine[k]}`).sort(), ['5V VBUS', 'AREF B0', 'RST B1']);
  assert.deepEqual(p.pins.filter((q) => q.supply).map((q) => [q.name, q.dir, q.volts]), [['GND', 'gnd', undefined], ['3V3', 'vcc', 3.3], ['5V', 'vcc', 5], ['GND', 'gnd', undefined]]);
  const a = BOARD_ART[ID], mm = a.pitch / 2.54;
  assert.ok(Math.abs(a.w - (43.18 + 1.06) * mm) < 1 && Math.abs(a.h - 17.78 * mm) < 1, JSON.stringify(a));
  assert.match(partInfo(ID).about, /D13 GPIO48, its LED's, on at 1/);
});

test('#10123 its own examples, its notes', () => {
  assert.deepEqual([['esp32-s3-devkitc', ID], ['nano-33-ble', ID], ['arduino-nano', ID], [ID, 'esp32-s3-devkitc'], [ID, ID]].map(([f, t]) => examplesFit(f, t)), [false, false, false, false, true]);
  assert.deepEqual(partFidelity(partDef(ID)).at(-1), { name: 'The board', notes: MCU_BOARD_FIDELITY[ID] });
});

// (the schematic's M1: its pads' numbers by their signal, and what each is wired to besides the headers)
const M1 = { GPIO48: 'L', GPIO46: 'RGB red', GPIO0: 'RGB green', GPIO45: 'RGB blue', RESET_N: 'RST button', GPIO19: 'USB D-', GPIO20: 'USB D+', GPIO15: 'Y1 1', GPIO16: 'Y1 2',
  GPIO29: 'FLASH CS', GPIO30: 'FLASH CLK', GPIO32: 'FLASH IO0', GPIO31: 'FLASH IO1', GPIO28: 'FLASH IO2', GPIO27: 'FLASH IO3' };
test('#10123 Show inside: its NORA-W106 module, every header pin wired to its own pad, its own parts as the schematic', () => {
  const w = mcuWiring(partDef(ID));
  assert.deepEqual([w.chip, w.pins.length, w.wires.length], [{ device: 'NORA-W106-10B', package: 'module' }, 38, 42]);
  for (const [s, g] of [...JP1, ...JP2]) if (typeof g === 'number') assert.deepEqual(w.wires.filter((x) => x.header && x.name === name(g)).map((x) => x.pin), [name(g)], s);
  assert.deepEqual(w.wires.filter((x) => x.header && !/^GPIO/.test(x.name)).map((x) => `${x.pin} ${x.name}`).sort(), ['GND GND', 'RESET_N RST', 'VCC 3V3']);
  assert.deepEqual(w.wires.filter((x) => !x.header).map((x) => `${x.pin} ${x.name}`).sort(), Object.entries(M1).map((x) => x.join(' ')).sort());
});

test('#10123 its pins at 3.3 V, none 5 V tolerant (the data sheet\'s section 11.2): a 5 V output on one warned of', () => {
  const gpio = (name, pin, dir) => ({ name, kind: 'gpio', pins: [pin], dir });
  const check = (from) => checkSystem(normalizeSystem({ format: 'silinx-system', version: 1, name: 's', nodes: [
    { id: 'a', kind: 'mcu', board: from, firmware: 'a/a', interfaces: [gpio('out', from === 'pico' ? 'GP3' : 'D3', 'out')] },
    { id: 'x', kind: 'mcu', board: ID, firmware: 'x/main.py', interfaces: [gpio('in', 'GPIO5', 'in')] }], links: [{ id: 'w', kind: 'gpio', a: 'a.out', b: 'x.in' }] }), {})
    .filter((d) => d.ref.kind === 'link').map((d) => `${d.severity}: ${d.message}`);
  assert.deepEqual(check('arduino-uno'), ['warning: w: a\'s D3, a 5 V output, drives x\'s GPIO5, a 3.3 V input of the Arduino Nano ESP32: the real board may be damaged; use a level shifter or a divider']);
  assert.deepEqual(check('pico'), []);
});

// a program run alone on it for `ms`: its console's lines, its messages, the pins it drives
async function alone(py, ms = 2) {
  const sys = { format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'esp', kind: 'mcu', board: ID, lang: 'micropython', firmware: 'esp/main.py', interfaces: [] }], links: [] };
  const r = await prepareSystem(sys, { firmware: async () => py });
  assert.ok(!r.error, r.error);
  runs.push(r);
  const node = r.sim.nodes.get('esp'), driven = new Set();
  for (let t = 1e8; t <= ms * 1e9; t += 1e8) for (const e of node.advanceTo(t)) driven.add(e.pin);
  return { console: (systemReport(r).terminals['esp.repl'] ?? '').split(/\r?\n/).filter(Boolean), said: node.messages().map((m) => `${m.kind}: ${m.text}`), driven: [...driven].sort() };
}

test('#10123 its two numberings: Pin(5) and Pin(\'D2\') one pin, Pin(2) A1; its names; its PSRAM\'s and unknown names no pins', async () => {
  const r = await alone(`from machine import Pin
import machine
print(machine.freq())
for a, b in ((5, 'D2'), (2, 'A1'), (48, 'LED_BUILTIN'), (48, 'D13'), (46, 'LED_RED'), (0, 'LED_GREEN'), (45, 'LED_BLUE'), (11, 'SDA'), (12, 'SCL'), (43, 'TX'), (44, 'RX'), (21, 'SS')):
    print(Pin(a) is Pin(b), end=' ')
print()
for p in ('D14', 'B0', 35):
    try:
        print(Pin(p))
    except Exception as e:
        print(type(e).__name__, e)
Pin('D2', Pin.OUT).value(1)
Pin(6, Pin.OUT).value(1)
`);
  assert.deepEqual([r.console, r.said, r.driven], [['240000000', 'True True True True True True True True True True True True ', 'ValueError invalid pin', 'ValueError invalid pin', 'ValueError invalid pin'], [], ['GPIO5', 'GPIO6']]);
});

test('#10123 its buses with no pins given: SPI(1) on D13 and D11, UART(0) on D1', async () => {
  const r = await alone(`from machine import SPI, UART
SPI(1, baudrate=1000000).write(b"\\x55")
UART(0, 115200).write(b"U")
`);
  assert.deepEqual([r.console, r.said, r.driven], [[], [], ['GPIO38', 'GPIO43', 'GPIO48']]);
});

test('#10123 its starter: MicroPython\'s blinks its LED, lit while GPIO48 is 1, no warning', async () => {
  const { firmware, files } = starterFiles(ID, 'nanoesp32');
  assert.deepEqual([firmware, files.length], ['nanoesp32/main.py', 1]);
  assert.ok(files[0].text.includes('its LED on GPIO48 on and off'), files[0].text);
  const sys = normalizeSystem({ format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'e', kind: 'mcu', board: ID, lang: 'micropython', firmware: 'e/main.py', interfaces: [] }], links: [] });
  const inputs = await systemInputs(sys, { firmware: async () => files[0].text });
  assert.ok(!inputs.error, inputs.error);
  await prepareEsp32(['e']);
  const boards = emulationBoards(sys, inputs), r = systemFromInputs(sys, withBoards(inputs, boards));
  runs.push(r);
  watchBoards(r.sim, boards);
  const led = (ms) => { r.sim.run((ms - 10) * 1e9); boardStates(r.sim, boards, 0, (ms - 10) * 1e9); r.sim.run(ms * 1e9); const s = boardStates(r.sim, boards, (ms - 10) * 1e9, ms * 1e9).e; return [s.pins.GPIO48, Math.round(s.led)]; };
  assert.deepEqual([led(300), led(800)], [[1, 1], [0, 0]]);
  assert.deepEqual(r.sim.nodes.get('e').messages(), []);
});
