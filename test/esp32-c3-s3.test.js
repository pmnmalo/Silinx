// The ESP32-C3-DevKitM-1 and the ESP32-S3-DevKitC-1 (#6645; core/esp32-chips.js, core/bench-doc.js MCU_BOARDS,
// core/circuit-boards.js): their boards' pins and buses against their chips' MicroPython (v1.29.0's esp32 port: its
// GPIOs, its buses' default pins, compared with the values read from its sources, not with the module's tables), their
// circuit parts (each header's pins in order, as Espressif's user guides give them, 0.9 inch apart), their memories; and
// their MicroPython run as an ESP32 node runs it: the chip's errors (an invalid pin, a bus or a UART it has not, an ADC
// pin), machine.freq(), a UART's frames on its default pins, an SPI bus's default pins; the ESP32's own unchanged.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prepareSystem, systemReport, disposeSystem } from '../core/bench-run.js';
import { MCU_BOARDS, mcuBoard } from '../core/bench-doc.js';
import { ESP32_CHIPS, esp32Chip, chipPython } from '../core/esp32-chips.js';
import { BOARD_ART, BOARD_PARTS, ESP32_DEVKIT_HEADERS } from '../core/circuit-boards.js';
import { partInfo } from '../core/circuit-part-info.js';
import { memorySizes } from '../core/mcu-memory.js';
import { processorNodeId, boardsOfType, examplesFit } from '../core/processor-board.js';
import { exampleOnBoard } from '../core/processor-example.js';

before(async () => { await import('../server/esp32-spawn.js'); });
const runs = [];
after(() => runs.forEach(disposeSystem));

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const gp = (...ns) => ns.map((n) => `GPIO${n}`);
const part = (id) => BOARD_PARTS.find((p) => p.type === id);

test('#6645 the ESP32 boards: the DevKitC, the C3\'s and the S3\'s, their chips, their node ids, the ESP32 type\'s', () => {
  assert.deepEqual(boardsOfType('esp32').map((b) => [b.id, b.name, b.mcu, b.chip ?? null, b.clockHz, processorNodeId(b.id)]), [
    ['esp32-devkitc', 'ESP32 DevKitC', 'ESP32-WROOM-32', null, 240e6, 'esp32'],
    ['esp32-devkit-v1', 'ESP32 DevKit V1', 'ESP32-WROOM-32', null, 240e6, 'devkitv1'],
    ['esp32-c3-devkitm', 'ESP32-C3-DevKitM-1', 'ESP32-C3-MINI-1', 'esp32c3', 160e6, 'esp32c3'],
    ['esp32-s3-devkitc', 'ESP32-S3-DevKitC-1', 'ESP32-S3-WROOM-1', 'esp32s3', 160e6, 'esp32s3'],
    ['xiao-esp32c3', 'XIAO ESP32C3', 'ESP32-C3', 'esp32c3', 160e6, 'xiaoc3'],
    ['xiao-esp32s3', 'XIAO ESP32S3', 'ESP32-S3', 'esp32s3', 240e6, 'xiaos3'],
    ['esp32c3-supermini', 'ESP32-C3 SuperMini', 'ESP32-C3', 'esp32c3', 160e6, 'supermini'],
    ['nano-esp32', 'Arduino Nano ESP32', 'ESP32-S3', 'esp32s3', 240e6, 'nanoesp32'],
    ['d1-mini', 'LOLIN D1 mini', 'ESP8266EX', 'esp8266', 80e6, 'd1mini'],
    ['nodemcu-v1', 'NodeMCU DevKit v1.0', 'ESP8266EX', 'esp8266', 80e6, 'nodemcu']]);   // (#10123: test/xiao-esp32c3.test.js, xiao-esp32s3.test.js)
  assert.deepEqual(Object.keys(ESP32_CHIPS), ['esp32', 'esp32c3', 'esp32s3', 'rp2350', 'nrf52840', 'esp8266']);   // (and the Pico 2's RP2350, #6644: test/system-sim-rp2350.test.js)
  assert.equal(esp32Chip(), ESP32_CHIPS.esp32);
  assert.equal(esp32Chip('esp32c6'), null);
});

test('#6645 the chips\' MicroPython (v1.29.0\'s machine_pin.h, machine_adc.c, machine_hw_spi.c, machine_i2c.h, machine_uart.h)', () => {
  const c3 = ESP32_CHIPS.esp32c3, s3 = ESP32_CHIPS.esp32s3;
  assert.deepEqual([c3.gpio, c3.adc, c3.spi, c3.i2c, c3.uart, c3.freq], [[...range(0, 13), 20, 21], [0, 1, 2, 3, 4, 5], { 1: [6, 7, 2] }, { 0: [9, 8] }, { 0: [21, 20], 1: [10, 9] }, 160e6]);
  assert.deepEqual([s3.gpio, s3.adc, s3.spi, s3.i2c, s3.uart, s3.freq], [[...range(0, 21), ...range(33, 48)], range(1, 20), { 1: [12, 11, 13], 2: [36, 35, 37] }, { 0: [9, 8], 1: [9, 8] }, { 0: [43, 44], 1: [10, 9], 2: [17, 16] }, 160e6]);
  // (as the node's machine reads it: tuples, int keys, a one-element tuple's comma)
  assert.equal(chipPython(c3), '_CHIP = {"name": "ESP32-C3", "gpio": (0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 20, 21), "input": (), "adc": (0, 1, 2, 3, 4, 5), "spi": {1: (6, 7, 2)}, "i2c": {0: (9, 8)}, "uart": {0: (21, 20), 1: (10, 9)}, "freq": 160000000}\n');
  assert.equal(chipPython({ name: 'x', gpio: [1], adc: [], spi: {}, i2c: {}, uart: {}, freq: 1 }), '_CHIP = {"name": "x", "gpio": (1,), "input": (), "adc": (), "spi": {}, "i2c": {}, "uart": {}, "freq": 1}\n');
});

test('#6645 each board\'s pins and buses: its headers\' GPIOs, each one its chip\'s; its System buses on its chip\'s default pins; no input-only pin but the ESP8266\'s A0', () => {
  const c3 = mcuBoard('esp32-c3-devkitm'), s3 = mcuBoard('esp32-s3-devkitc');
  assert.deepEqual(c3.pins, gp(...range(0, 10), 20, 21));
  assert.deepEqual(s3.pins, gp(...range(0, 21), ...range(35, 48)));
  for (const b of MCU_BOARDS.filter((x) => x.arch === 'esp32')) {
    const chip = esp32Chip(b.chip), all = [...Object.values(b.uarts), ...Object.values(b.spis), ...Object.values(b.i2cs)].flatMap((x) => Object.values(x));
    assert.deepEqual(b.pins.filter((p) => p !== 'A0' && !chip.gpio.includes(Number(p.slice(4)))), [], b.id);
    assert.deepEqual(all.filter((p) => !b.pins.includes(p)), [], `${b.id}: its buses on its pins`);
    if (b.chip) assert.deepEqual(b.inputOnly, b.chip === 'esp8266' ? ['A0'] : undefined, b.id);   // (the ESP8266's analog input, no GPIO, #10123)
  }
  assert.deepEqual([c3.uarts, c3.spis, c3.i2cs], [{ UART1: { tx: 'GPIO10', rx: 'GPIO9' } }, { SPI1: { sck: 'GPIO6', mosi: 'GPIO7', miso: 'GPIO2', ss: 'GPIO10' } }, { I2C0: { scl: 'GPIO9', sda: 'GPIO8' } }]);
  assert.deepEqual([s3.uarts, s3.spis, s3.i2cs], [{ UART2: { tx: 'GPIO17', rx: 'GPIO16' } },
    { SPI1: { sck: 'GPIO12', mosi: 'GPIO11', miso: 'GPIO13', ss: 'GPIO10' }, SPI2: { sck: 'GPIO36', mosi: 'GPIO35', miso: 'GPIO37', ss: 'GPIO39' } }, { I2C0: { scl: 'GPIO9', sda: 'GPIO8' } }]);
});

test('#6645 their circuit parts: J1 along the bottom, J3 0.9 inch above, as Espressif\'s user guides; the C3\'s USB pins and RST not connected; their supplies joined; their drawings\' sizes', () => {
  const c3 = part('esp32-c3-devkitm'), s3 = part('esp32-s3-devkitc');
  assert.deepEqual(ESP32_DEVKIT_HEADERS['esp32-c3-devkitm'], { apart: 9,
    j1: ['GND', '3V3', '3V3', 'GPIO2', 'GPIO3', 'GND', 'RST', 'GND', 'GPIO0', 'GPIO1', 'GPIO10', 'GND', '5V', '5V', 'GND'],
    j3: ['GND', 'GPIO21', 'GPIO20', 'GND', 'GPIO9', 'GPIO8', 'GND', 'GPIO7', 'GPIO6', 'GPIO5', 'GPIO4', 'GND', 'GPIO18', 'GPIO19', 'GND'] });
  assert.deepEqual(ESP32_DEVKIT_HEADERS['esp32-s3-devkitc'], { apart: 9,
    j1: ['3V3', '3V3', 'RST', ...gp(4, 5, 6, 7, 15, 16, 17, 18, 8, 3, 46, 9, 10, 11, 12, 13, 14), '5V', 'GND'],
    j3: ['GND', ...gp(43, 44, 1, 2, 42, 41, 40, 39, 38, 37, 36, 35, 0, 45, 48, 47, 21, 20, 19), 'GND', 'GND'] });
  assert.deepEqual([c3.kind, c3.board, c3.title, c3.prefix, c3.vio, c3.pins.length], ['board', 'esp32-c3-devkitm', 'ESP32-C3-DevKitM-1', 'E', 3.3, 30]);
  assert.deepEqual([s3.kind, s3.board, s3.title, s3.prefix, s3.vio, s3.pins.length], ['board', 'esp32-s3-devkitc', 'ESP32-S3-DevKitC-1', 'E', 3.3, 44]);
  for (const d of [c3, s3]) {
    const io = d.pins.filter((p) => p.dir === 'board');
    assert.deepEqual(io.map((p) => p.name).sort(), [...mcuBoard(d.board).pins].sort(), d.type);
    for (const p of io) assert.deepEqual([p.volts, p.inputOnly], [3.3, undefined], p.name);
  }
  assert.deepEqual(c3.pins.filter((p) => p.dir === 'nc').map((p) => p.name), ['RST', 'GPIO18', 'GPIO19']);
  assert.deepEqual(s3.pins.filter((p) => p.dir === 'nc').map((p) => p.name), ['RST']);
  assert.deepEqual([1, 15, 16, 30].map((n) => { const p = c3.pins[n - 1]; return [p.n, p.name, p.dx, p.dy]; }), [[1, 'GND', 0, 0], [15, 'GND', 14, 0], [16, 'GND', 0, -9], [30, 'GND', 14, -9]]);
  assert.deepEqual([1, 22, 23, 44].map((n) => { const p = s3.pins[n - 1]; return [p.n, p.name, p.dx, p.dy]; }), [[1, '3V3', 0, 0], [22, 'GND', 21, 0], [23, 'GND', 0, -9], [44, 'GND', 21, -9]]);
  // (each supply's pins joined to its first: the C3's nine GND, its 3V3 and 5V; the S3's 3V3, its four GND)
  assert.deepEqual(c3.bridges, [[1, 6], [1, 8], [1, 12], [1, 15], [1, 16], [1, 19], [1, 22], [1, 27], [1, 30], [2, 3], [13, 14]]);
  assert.deepEqual(s3.bridges, [[1, 2], [22, 23], [22, 43], [22, 44]]);
  // (their drawings: 24 pixels a 0.1 inch; the C3's 38.9 mm and its antenna past it, the S3's 62.7 mm; 25.4 mm wide)
  assert.deepEqual([BOARD_ART['esp32-c3-devkitm'], c3.size], [{ w: 410, h: 240, pitch: 24, pin1: [58, 228] }, { x0: -2.42, y0: -9.5, x1: 14.67, y1: 0.5 }]);
  assert.deepEqual([BOARD_ART['esp32-s3-devkitc'], s3.size], [{ w: 664, h: 240, pitch: 24, pin1: [74, 228] }, { x0: -3.08, y0: -9.5, x1: 24.58, y1: 0.5 }]);
  assert.equal(partInfo('esp32-c3-devkitm').pins.find((p) => p.name === 'GPIO8').role, "the board's pin");
});

test('#6645 their memories: the C3\'s 400 KiB, the S3\'s 512 KiB; MicroPython\'s file system, 2 MiB and 6 MiB', () => {
  const m = (board) => { const x = memorySizes({ id: 'e', kind: 'mcu', board }); return [x.ram.size, x.fs.size]; };
  assert.deepEqual([m('esp32-c3-devkitm'), m('esp32-s3-devkitc')], [[400 * 1024, 2 * 1024 * 1024], [512 * 1024, 6 * 1024 * 1024]]);
});

test('#6645 the ESP32 DevKitC\'s examples, wired to its pins, not on the C3\'s nor the S3\'s DevKit, which have their own (refused, said); an Uno\'s on the Nano, a Pico\'s on the Pico W still', () => {
  assert.deepEqual([['esp32-devkitc', 'esp32-devkit-v1', 'esp32-c3-devkitm'], ['esp32-devkitc', 'esp32-s3-devkitc'], ['esp32-devkitc', 'esp32-devkitc'], ['arduino-uno', 'arduino-nano'], ['pico', 'pico-w'], ['esp32-devkitc', 'pico'], ['basys2', 'pico']].map(([a, b]) => examplesFit(a, b)),
    [false, false, true, true, true, false, false]);
  const pj = { name: 'blinky-esp32', board: 'esp32-devkitc' }, bench = { path: 'bench.circ.json', text: '{"format":"silinx-circuit","version":1,"name":"bench","parts":[],"wires":[]}' };
  assert.deepEqual(exampleOnBoard(pj, bench, 'esp32-c3-devkitm'), { error: 'blinky-esp32 is wired to the ESP32 DevKitC\'s pins, not the ESP32-C3-DevKitM-1\'s: its own is blinky-esp32c3' });
  assert.deepEqual(exampleOnBoard(pj, bench, 'esp32-s3-devkitc'), { error: 'blinky-esp32 is wired to the ESP32 DevKitC\'s pins, not the ESP32-S3-DevKitC-1\'s: its own is blinky-esp32s3' });
  // (a board with no examples of its own takes another's that fits it: the Uno's on the Nano)
  assert.deepEqual(exampleOnBoard({ name: 'blinky-arduino', board: 'arduino-uno' }, bench, 'arduino-nano').project.board, 'arduino-nano');
});

// a program run alone on the board `board` for `ms`: its console, its messages, its pins' edges
async function alone(board, py, ms = 2) {
  const sys = { format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'esp', kind: 'mcu', board, lang: 'micropython', firmware: 'esp/main.py', interfaces: [] }], links: [] };
  const r = await prepareSystem(sys, { firmware: async () => py });
  assert.ok(!r.error, r.error);
  runs.push(r);
  const node = r.sim.nodes.get('esp'), edges = [];
  for (let t = 1e8; t <= ms * 1e9; t += 1e8) edges.push(...node.advanceTo(t).map((e) => [e.pin, e.value]));
  return { console: systemReport(r).terminals['esp.repl'], said: node.messages().map((m) => `${m.kind}: ${m.text}`), edges };
}
// a line that raises: MicroPython's error, as the console shows it
const raises = (lines) => ['from machine import Pin, UART, SPI, I2C, ADC', 'import machine', 'ok = []', ...lines.map((l) => `try:\n    ${l}\n    ok.append(1)\nexcept ValueError as e:\n    print(e)`), 'print(machine.freq(), len(ok))', ''].join('\n');

test('#6645 the C3\'s MicroPython: its GPIOs (GPIO18 an invalid pin), its one SPI and I2C, its UART(1), its ADC\'s pins, 160 MHz; no warning', async () => {
  const r = await alone('esp32-c3-devkitm', raises(['Pin(21, Pin.OUT)', 'Pin(18, Pin.OUT)', 'Pin(22)', 'SPI(1)', 'SPI(2)', 'I2C(0)', 'I2C(1)', 'UART(1)', 'UART(2)', 'ADC(Pin(5))', 'ADC(Pin(6))']));
  assert.deepEqual(r.said, []);
  assert.equal(r.console, 'invalid pin\ninvalid pin\nSPI(2) doesn\'t exist\nI2C(1) doesn\'t exist\nUART(2) does not exist\ninvalid Pin for ADC\n160000000 5\n');
});

test('#6645 the S3\'s MicroPython: GPIO48 and GPIO33 pins, GPIO22 and GPIO26 not; two SPI and I2C, three UARTs; its ADC\'s pins; no warning', async () => {
  const r = await alone('esp32-s3-devkitc', raises(['Pin(48, Pin.OUT)', 'Pin(33)', 'Pin(22)', 'Pin(26)', 'SPI(2)', 'SPI(3)', 'I2C(1)', 'UART(2)', 'ADC(Pin(20))', 'ADC(Pin(0))', 'ADC(Pin(21))']));
  assert.deepEqual(r.said, []);
  assert.equal(r.console, 'invalid pin\ninvalid pin\nSPI(3) doesn\'t exist\ninvalid Pin for ADC\ninvalid Pin for ADC\n160000000 6\n');
});

test('#6645 a UART on its chip\'s default pins: the C3\'s UART(1) on GPIO10, the S3\'s UART(2) on GPIO17 (the ESP32\'s on GPIO17 still); an SPI(1)\'s SCK, the C3\'s GPIO6, the S3\'s GPIO12', async () => {
  const py = (u) => `from machine import UART, SPI\nu = UART(${u}, 115200)\nu.write(b"U")\nSPI(1, baudrate=1000000).write(b"\\x01")\n`;
  const pins = async (board, u) => [...new Set((await alone(board, py(u))).edges.map((e) => e[0]))].sort();
  // (its TX, its SCK and MOSI driven; MISO an input)
  assert.deepEqual(await pins('esp32-c3-devkitm', 1), gp(10, 6, 7));
  assert.deepEqual(await pins('esp32-s3-devkitc', 2), gp(11, 12, 17));
  assert.deepEqual(await pins('esp32-devkitc', 2), gp(13, 14, 17));
});
