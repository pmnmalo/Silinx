// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Seeed Studio XIAO ESP32C3 (#10123; core/boards-mcu.js, core/esp32-chips.js ESP32_BOARDS, core/circuit-boards.js): its
// pads against Seeed's wiki's pin map and pinout picture, its buses against MicroPython v1.29.0's SEEED_XIAO_ESP32C3 (both
// written out here, not read from the module's tables), its part, its memory, its USB, its notes; its MicroPython run: a pin
// by its number or its name on the board, the board's own default pins, the ESP32-C3-DevKitM-1's its chip's as before.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prepareSystem, systemReport, disposeSystem } from '../core/bench-run.js';
import { mcuBoard } from '../core/bench-doc.js';
import { esp32Chip, boardChip, chipPython, ESP32_BOARDS } from '../core/esp32-chips.js';
import { BOARD_ART, BOARD_PARTS, XIAO_SILK } from '../core/circuit-boards.js';
import { normalizeSystem } from '../core/bench-doc.js';
import { checkSystem } from '../core/bench-check.js';
import { partInfo } from '../core/circuit-part-info.js';
import { memorySizes } from '../core/mcu-memory.js';
import { MCU_USB } from '../core/bench-usb.js';
import { partFidelity, MCU_BOARD_FIDELITY } from '../core/bench-kinds.js';
import { mcuWiring, mcuInsideLines } from '../core/board-chip-mcu.js';
import { partDef } from '../core/circuit-parts.js';
import { processorNodeId, starterFiles, examplesFit } from '../core/processor-board.js';

before(async () => { await import('../server/esp32-spawn.js'); });
const runs = [];
after(() => runs.forEach(disposeSystem));

const ID = 'xiao-esp32c3';
// (wiki.seeedstudio.com/XIAO_ESP32C3_Getting_Started, its pin map)
const PADS = { D0: 2, D1: 3, D2: 4, D3: 5, D4: 6, D5: 7, D6: 21, D7: 20, D8: 8, D9: 9, D10: 10 };

test('#10123 the board: its chip, its pads\' GPIOs, its buses MicroPython\'s own for it, its level', () => {
  const b = mcuBoard(ID);
  assert.deepEqual([b.name, b.arch, b.chip, b.mcu, b.clockHz, b.vio, b.firmwares, b.network, processorNodeId(ID)], ['XIAO ESP32C3', 'esp32', 'esp32c3', 'ESP32-C3', 160e6, 3.3, ['py', 'hex'], true, 'xiaoc3']);
  // (its C, #9232, its chip's; no console on its USB, the chip's own: Seeed's schematic v1.3)
  assert.deepEqual([b.build, b.cConsole], ['esp32c3', undefined]);
  assert.deepEqual(b.pins, Object.values(PADS).map((n) => `GPIO${n}`));
  // (MicroPython v1.29.0, boards/SEEED_XIAO_ESP32C3/mpconfigboard.h; its UART0 free: its REPL is on its USB)
  assert.deepEqual(b.spis, { SPI1: { sck: 'GPIO8', mosi: 'GPIO10', miso: 'GPIO9', ss: 'GPIO20' } });
  assert.deepEqual(b.i2cs, { I2C0: { scl: 'GPIO7', sda: 'GPIO6' } });
  assert.deepEqual(b.uarts, { UART0: { tx: 'GPIO21', rx: 'GPIO20' }, UART1: { tx: 'GPIO10', rx: 'GPIO9' } });
  const c = boardChip(b);
  assert.deepEqual([c.name, c.spi, c.i2c, c.uart, c.adc], ['ESP32-C3', { 1: [8, 10, 9] }, { 0: [7, 6] }, { 0: [21, 20], 1: [10, 9] }, [0, 1, 2, 3, 4, 5]]);
  assert.deepEqual(c.names, { ...PADS, A0: 2, A1: 3, A2: 4, BOOT: 9 });
  // (a board with no build of its own: its chip's, its description to Python as it was)
  assert.deepEqual(Object.keys(ESP32_BOARDS), [ID, 'xiao-esp32s3', 'nano-esp32', 'd1-mini', 'nodemcu-v1', 'nano-33-ble']);
  const devkit = boardChip(mcuBoard('esp32-c3-devkitm'));
  assert.deepEqual([devkit, chipPython(devkit)], [esp32Chip('esp32c3'), chipPython(esp32Chip('esp32c3'))]);
  assert.ok(!chipPython(devkit).includes('names'));
});

test('#10123 its part: 14 pads in two rows 0.6 inch apart, in Seeed\'s picture\'s order; its names, supplies, drawing and text', () => {
  const p = BOARD_PARTS.find((x) => x.type === ID);
  assert.deepEqual([p.kind, p.board, p.title, p.dip, p.vio], ['board', ID, 'XIAO ESP32C3', 14, 3.3]);
  // (its USB socket at the top there: D0…D6 down its left side, 5V, GND, 3V3, D10…D7 down its right; here on the left)
  const row = (dy) => p.pins.map((q, i) => [q, XIAO_SILK[i]]).filter(([q]) => q.dy === dy).sort(([a], [b]) => a.dx - b.dx).map(([, s]) => s);
  assert.deepEqual([row(0), row(-6)], [['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6'], ['5V', 'GND', '3V3', 'D10', 'D9', 'D8', 'D7']]);
  for (const [i, q] of p.pins.entries()) assert.equal(q.name, PADS[XIAO_SILK[i]] === undefined ? XIAO_SILK[i] : `GPIO${PADS[XIAO_SILK[i]]}`);
  assert.deepEqual(p.pins.filter((q) => q.supply).map((q) => [q.name, q.dir, q.volts]), [['3V3', 'vcc', 3.3], ['GND', 'gnd', undefined], ['5V', 'vcc', 5]]);
  assert.ok(p.pins.filter((q) => !q.supply).every((q) => q.dir === 'board' && q.volts === 3.3 && !q.inputOnly));
  // (21 x 17.8 mm at 24 pixels an inch's tenth, its socket 1.75 mm past its end; its rows centred)
  const a = BOARD_ART[ID], mm = a.pitch / 2.54;
  assert.ok(Math.abs(a.w - (21 + 1.75) * mm) < 1 && Math.abs(a.h - 17.8 * mm) < 1 && Math.abs(a.pin1[1] - 3 * a.pitch - a.h / 2) < 1, JSON.stringify(a));
  for (const [d, n] of Object.entries(PADS)) assert.ok(partInfo(ID).about.includes(`${d} GPIO${n}`), d);
});

test('#10123 its memory, its USB, its starter\'s LED on D10, its own examples, its notes', () => {
  assert.deepEqual(((m) => [m.ram.size, m.fs.size])(memorySizes({ id: 'x', kind: 'mcu', board: ID })), [400 * 1024, 2 * 1024 * 1024]);
  assert.deepEqual(MCU_USB[ID], [{ vendor: '303a', product: '1001' }]);
  const { firmware, files } = starterFiles(ID, 'xiaoc3');
  assert.deepEqual([firmware, files.length], ['xiaoc3/main.py', 1]);
  assert.ok(files[0].text.includes('an LED on GPIO10 on and off') && files[0].text.includes('led = Pin(10, Pin.OUT)\non = False\n'), files[0].text);
  assert.deepEqual([['esp32-c3-devkitm', ID], [ID, 'esp32-c3-devkitm'], ['esp32-devkitc', ID], [ID, ID]].map(([f, t]) => examplesFit(f, t)), [false, false, false, true]);
  assert.deepEqual(partFidelity(partDef(ID)).at(-1), { name: 'The board', notes: MCU_BOARD_FIDELITY[ID] });
  assert.ok(MCU_BOARD_FIDELITY[ID].some((n) => n.kind === 'omits' && /BOOT and RESET/.test(n.text)));
});

// (Espressif's ESP32-C3 data sheet v2.5, table 2-1: the QFN-32's pins by number)
const QFN32 = { 1: 'LNA_IN', 4: 'XTAL_32K_P', 6: 'GPIO2', 7: 'CHIP_EN', 8: 'GPIO3', 9: 'MTMS', 11: 'VDD3P3_RTC', 13: 'MTDO', 16: 'GPIO10', 17: 'VDD3P3_CPU', 21: 'SPICS0', 25: 'GPIO18', 27: 'U0RXD', 28: 'U0TXD', 32: 'VDDA' };
// (Seeed's schematic v1.3, sheet 3: U4's pins' nets)
const NETS = { D0: 6, D1: 8, D2: 9, D3: 10, D4: 12, D5: 13, D8: 14, D9: 15, D10: 16, D7: 27, D6: 28 };
test('#10123 Show inside: its bare ESP32-C3FH4, its pins the data sheet\'s, its pads\' wires the schematic\'s, its own parts\'', () => {
  const w = mcuWiring(partDef(ID));
  assert.deepEqual([w.chip, w.pins.length], [{ device: 'ESP32-C3FH4', package: 'QFN32' }, 32]);
  for (const [n, name] of Object.entries(QFN32)) assert.equal(w.pins[n - 1][0], name, `pin ${n}`);
  for (const [d, n] of Object.entries(NETS)) assert.deepEqual(w.wires.filter((x) => x.name === `GPIO${PADS[d]}`).map((x) => x.pin), [w.pins[n - 1][0]], d);
  assert.deepEqual(w.wires.filter((x) => !x.header).map((x) => `${x.pin} ${x.name}`), ['LNA_IN antenna', 'CHIP_EN RESET button', 'GPIO9 BOOT button', 'GPIO18 USB D-', 'GPIO19 USB D+']);
  assert.deepEqual(w.wires.filter((x) => x.dir === 'pwr').map((x) => `${x.pin} ${x.name}`), ['VDD3P3 3V3', 'VDD3P3_RTC 3V3', 'VDD3P3_CPU 3V3', 'VDDA 3V3']);
  const [line] = mcuInsideLines({ parts: [{ id: 'E1', type: ID, label: 'xiaoc3' }] });
  assert.match(line, /^Inside xiaoc3 \(XIAO ESP32C3\): ESP32-C3FH4 QFN32, its pins wired by the board: LNA_IN → antenna; VDD3P3 → 3V3; GPIO2 → GPIO2; CHIP_EN → RESET button; /);
});

test('#10123 its pins at 3.3 V, none 5 V tolerant (the data sheet\'s table 5-4: VIH at most VDD + 0.3 V): a 5 V output on one warned of', () => {
  const gpio = (name, pin, dir) => ({ name, kind: 'gpio', pins: [pin], dir });
  const check = (from) => checkSystem(normalizeSystem({ format: 'silinx-system', version: 1, name: 's', nodes: [
    { id: 'a', kind: 'mcu', board: from, firmware: 'a/a', interfaces: [gpio('out', from === 'pico' ? 'GP3' : 'D3', 'out')] },
    { id: 'x', kind: 'mcu', board: ID, firmware: 'x/main.py', interfaces: [gpio('in', 'GPIO3', 'in')] }], links: [{ id: 'w', kind: 'gpio', a: 'a.out', b: 'x.in' }] }), {})
    .filter((d) => d.ref.kind === 'link').map((d) => `${d.severity}: ${d.message}`);
  assert.deepEqual(check('arduino-uno'), ['warning: w: a\'s D3, a 5 V output, drives x\'s GPIO3, a 3.3 V input of the XIAO ESP32C3: the real board may be damaged; use a level shifter or a divider']);
  assert.deepEqual(check('pico'), []);
});

// a program run alone on the board `board` for `ms`: its console's lines, its messages, the pins it drives
async function alone(board, py, ms = 2) {
  const sys = { format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'esp', kind: 'mcu', board, lang: 'micropython', firmware: 'esp/main.py', interfaces: [] }], links: [] };
  const r = await prepareSystem(sys, { firmware: async () => py });
  assert.ok(!r.error, r.error);
  runs.push(r);
  const node = r.sim.nodes.get('esp'), driven = new Set();
  for (let t = 1e8; t <= ms * 1e9; t += 1e8) for (const e of node.advanceTo(t)) driven.add(e.pin);
  return { console: (systemReport(r).terminals['esp.repl'] ?? '').split(/\r?\n/).filter(Boolean), said: node.messages().map((m) => `${m.kind}: ${m.text}`), driven: [...driven].sort() };
}

const TRY = `from machine import Pin, SPI, I2C, UART, PWM, ADC
def t(what, f):
    try:
        print(what, f())
    except Exception as e:
        print(what, type(e).__name__, e)
`;
test('#10123 its MicroPython: a pin by its number or its name on the board, in every class; an unknown name refused', async () => {
  const r = await alone(ID, `${TRY}led = Pin('D10', Pin.OUT)
led.value(1)
print(Pin(10).value(), Pin.board.D10.value())
t('d6', lambda: Pin('D6').id)
t('boot', lambda: Pin.board.BOOT.id)
t('again', lambda: Pin(Pin('D3'), Pin.OUT).id)
t('gpio0', lambda: Pin(0).id)
t('d11', lambda: Pin('D11'))
t('gpio18', lambda: Pin(18))
t('adc', lambda: ADC('A0').read())
t('a3', lambda: ADC('A3'))
t('uart', lambda: UART(1, 9600, tx='D3', rx='D2') and 1)
`);
  assert.deepEqual(r.console, ['1 1', 'd6 21', 'boot 9', 'again 5', 'gpio0 0', 'd11 ValueError invalid pin', 'gpio18 ValueError invalid pin', 'adc 0', 'a3 ValueError invalid pin', 'uart 1']);
  assert.deepEqual(r.said, []);
});

test('#10123 its buses with no pins given: the board\'s, not its chip\'s; on the ESP32-C3-DevKitM-1 the chip\'s, and no names', async () => {
  const py = `${TRY}SPI(1, baudrate=1000000).write(b"\\x55")
UART(0, 115200).write(b"U")
t('name', lambda: Pin('D0').id)
`;
  const x = await alone(ID, py), c3 = await alone('esp32-c3-devkitm', py);
  // (SPI(1)'s SCK and MOSI, UART(0)'s TX)
  assert.deepEqual([x.driven, c3.driven], [['GPIO10', 'GPIO21', 'GPIO8'], ['GPIO21', 'GPIO6', 'GPIO7']]);
  assert.deepEqual([x.console, c3.console], [['name 2'], ['name ValueError invalid pin']]);
  assert.deepEqual([x.said, c3.said], [[], []]);
});
