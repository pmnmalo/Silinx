// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Seeed Studio XIAO ESP32S3 (#10123), as test/xiao-esp32c3.test.js the ESP32C3: its pads against Seeed's wiki's pinout
// picture and schematic v1.4, its buses and names against MicroPython v1.29.0's SEEED_XIAO_ESP32S3 (written out here, not read
// from the module's tables), its chip against Espressif's data sheet; its LED on GPIO21, lit at 0; its MicroPython run.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prepareSystem, systemReport, disposeSystem } from '../core/bench-run.js';
import { mcuBoard } from '../core/bench-doc.js';
import { boardChip } from '../core/esp32-chips.js';
import { BOARD_PARTS, XIAO_SILK } from '../core/circuit-boards.js';
import { partInfo } from '../core/circuit-part-info.js';
import { memorySizes } from '../core/mcu-memory.js';
import { MCU_USB } from '../core/bench-usb.js';
import { partFidelity, MCU_BOARD_FIDELITY } from '../core/bench-kinds.js';
import { mcuWiring } from '../core/board-chip-mcu.js';
import { partDef } from '../core/circuit-parts.js';
import { processorNodeId, starterFiles, examplesFit } from '../core/processor-board.js';

before(async () => { await import('../server/esp32-spawn.js'); });
const runs = [];
after(() => runs.forEach(disposeSystem));

const ID = 'xiao-esp32s3';
const PADS = { D0: 1, D1: 2, D2: 3, D3: 4, D4: 5, D5: 6, D6: 43, D7: 44, D8: 7, D9: 8, D10: 9 };

test('#10123 the board: its chip at 240 MHz, its pads\' GPIOs and its LED\'s, its buses MicroPython\'s own for it', () => {
  const b = mcuBoard(ID);
  assert.deepEqual([b.name, b.arch, b.chip, b.mcu, b.clockHz, b.vio, b.led, b.ledOn, b.firmwares, b.network, processorNodeId(ID)], ['XIAO ESP32S3', 'esp32', 'esp32s3', 'ESP32-S3', 240e6, 3.3, 'GPIO21', 0, ['py'], true, 'xiaos3']);
  assert.deepEqual(b.pins, [...Object.values(PADS), 21].map((n) => `GPIO${n}`));
  // (mpconfigboard.h; pins.csv)
  assert.deepEqual(b.spis, { SPI1: { sck: 'GPIO7', mosi: 'GPIO9', miso: 'GPIO8', ss: 'GPIO44' } });
  assert.deepEqual(b.i2cs, { I2C0: { scl: 'GPIO6', sda: 'GPIO5' } });
  assert.deepEqual(b.uarts, { UART0: { tx: 'GPIO43', rx: 'GPIO44' } });
  const c = boardChip(b);
  assert.deepEqual([c.name, c.spi[1], c.i2c[0], c.uart[0], c.freq], ['ESP32-S3', [7, 9, 8], [6, 5], [43, 44], 240e6]);
  assert.deepEqual(c.names, { ...PADS, D11: 38, D12: 39, D13: 40, D14: 41, D15: 42, D16: 10, D17: 13, D18: 12, D19: 11, A0: 1, A1: 2, A2: 3, A3: 4, LED: 21, BOOT: 0 });
  // (machine_pin.h: its octal PSRAM's GPIO33 to GPIO37 none)
  assert.deepEqual(c.gpio.filter((n) => n > 21), [38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48]);
});

test('#10123 its part: the pads in Seeed\'s picture\'s order; its text, memory, USB, starter on its LED, examples, notes', () => {
  const p = BOARD_PARTS.find((x) => x.type === ID);
  assert.deepEqual([p.kind, p.title, p.dip, p.vio, p.pins.length], ['board', 'XIAO ESP32S3', 14, 3.3, 14]);
  const row = (dy) => p.pins.map((q, i) => [q, XIAO_SILK[i]]).filter(([q]) => q.dy === dy).sort(([a], [b]) => a.dx - b.dx).map(([, s]) => s);
  assert.deepEqual([row(0), row(-6)], [['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6'], ['5V', 'GND', '3V3', 'D10', 'D9', 'D8', 'D7']]);
  for (const [i, q] of p.pins.entries()) assert.equal(q.name, PADS[XIAO_SILK[i]] === undefined ? XIAO_SILK[i] : `GPIO${PADS[XIAO_SILK[i]]}`);
  for (const [d, n] of Object.entries(PADS)) assert.ok(partInfo(ID).about.includes(`${d} GPIO${n}`), d);
  const m = memorySizes({ id: 'x', kind: 'mcu', board: ID });
  assert.deepEqual([m.ram.size, m.fs.size], [512 * 1024, 6 * 1024 * 1024]);
  assert.deepEqual(MCU_USB[ID], [{ vendor: '303a', product: '4001' }, { vendor: '303a', product: '1001' }]);
  const { firmware, files } = starterFiles(ID, 'xiaos3');
  assert.equal(firmware, 'xiaos3/main.py');
  assert.ok(files[0].text.includes('its LED on GPIO21 on and off') && files[0].text.includes('led = Pin(21, Pin.OUT)\non = False\n'), files[0].text);
  assert.deepEqual([['esp32-s3-devkitc', ID], ['xiao-esp32c3', ID], [ID, ID]].map(([f, t]) => examplesFit(f, t)), [false, false, true]);
  assert.deepEqual(partFidelity(partDef(ID)).at(-1), { name: 'The board', notes: MCU_BOARD_FIDELITY[ID] });
});

// (Espressif's ESP32-S3 data sheet v2.2, table 2-1: the QFN-56's pins by number; Seeed's schematic v1.4, sheet 4: U1's nets)
const QFN56 = { 1: 'LNA_IN', 4: 'CHIP_PU', 5: 'GPIO0', 14: 'GPIO9', 20: 'VDD3P3_RTC', 21: 'XTAL_32K_P', 25: 'GPIO19', 27: 'GPIO21', 29: 'VDD_SPI', 37: 'SPICLK_P', 42: 'GPIO37', 44: 'MTCK', 48: 'MTMS', 49: 'U0TXD', 50: 'U0RXD', 56: 'VDDA' };
const NETS = { D0: 6, D1: 7, D2: 8, D3: 9, D4: 10, D5: 11, D8: 12, D9: 13, D10: 14, D6: 49, D7: 50 };
test('#10123 Show inside: its bare ESP32-S3R8, its pins the data sheet\'s, its pads\' wires the schematic\'s, its own parts\'', () => {
  const w = mcuWiring(partDef(ID));
  assert.deepEqual([w.chip, w.pins.length], [{ device: 'ESP32-S3R8', package: 'QFN56' }, 56]);
  for (const [n, name] of Object.entries(QFN56)) assert.equal(w.pins[n - 1][0], name, `pin ${n}`);
  for (const [d, n] of Object.entries(NETS)) assert.deepEqual(w.wires.filter((x) => x.name === `GPIO${PADS[d]}`).map((x) => x.pin), [w.pins[n - 1][0]], d);
  assert.deepEqual(w.wires.filter((x) => !x.header).map((x) => `${x.pin} ${x.name}`), ['LNA_IN antenna', 'CHIP_PU RESET button', 'GPIO0 BOOT button', 'GPIO19 USB D-', 'GPIO20 USB D+', 'GPIO21 LED']);
  assert.deepEqual(w.wires.filter((x) => x.dir === 'pwr').map((x) => x.pin), ['VDD3P3', 'VDD3P3_RTC', 'VDD3P3_CPU', 'VDDA']);
});

test('#10123 its MicroPython: its names, GPIO35 its PSRAM\'s, 240 MHz, its buses\' default pins; no warning', async () => {
  const py = `from machine import Pin, SPI, UART
import machine
def t(what, f):
    try:
        print(what, f())
    except Exception as e:
        print(what, type(e).__name__, e)
Pin.board.LED.init(Pin.OUT)
Pin('LED').value(0)
t('d10', lambda: Pin('D10').id)
t('d11', lambda: Pin.board.D11.id)
t('d20', lambda: Pin('D20'))
t('gpio35', lambda: Pin(35))
t('freq', machine.freq)
SPI(1, baudrate=1000000).write(b"\\x55")
UART(0, 115200).write(b"U")
`;
  const r = await prepareSystem({ format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'esp', kind: 'mcu', board: ID, lang: 'micropython', firmware: 'esp/main.py', interfaces: [] }], links: [] }, { firmware: async () => py });
  assert.ok(!r.error, r.error);
  runs.push(r);
  const node = r.sim.nodes.get('esp'), driven = new Set();
  for (let t = 1e8; t <= 2e9; t += 1e8) for (const e of node.advanceTo(t)) driven.add(e.pin);
  assert.deepEqual(systemReport(r).terminals['esp.repl'].split(/\r?\n/).filter(Boolean), ['d10 9', 'd11 38', 'd20 ValueError invalid pin', 'gpio35 ValueError invalid pin', 'freq 240000000']);
  assert.deepEqual([...driven].sort(), ['GPIO21', 'GPIO43', 'GPIO7', 'GPIO9']);
  assert.deepEqual(node.messages(), []);
});
