// The ESP32-C3 SuperMini (#10123; core/boards-mcu.js, core/circuit-boards.js, core/board-chip-mcu.js): its pads against Nologo
// Tech's pin map, its size against its dimension drawing, its chip's wiring against its schematic (all written out here, not
// read from the module's tables), its buses MicroPython's generic build's for its chip, its LED lit at 0; its starters in
// MicroPython and in C, its LED on the run, its notes, its levels.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prepareSystem, systemInputs, systemFromInputs, systemReport, disposeSystem } from '../core/bench-run.js';
import { mcuBoard, normalizeSystem } from '../core/bench-doc.js';
import { esp32Chip, boardChip } from '../core/esp32-chips.js';
import { BOARD_ART, BOARD_PARTS } from '../core/circuit-boards.js';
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

const ID = 'esp32c3-supermini';
// (Nologo Tech's pin map, from the USB socket: the board seen from above, its socket at the top, its left row then its right)
const LEFT = [5, 6, 7, 8, 9, 10, 20, 21], RIGHT = ['5V', 'GND', '3V3', 4, 3, 2, 1, 0];
const name = (x) => (typeof x === 'number' ? `GPIO${x}` : x);

test('#10123 the board: its chip, its pads, its buses its chip\'s own MicroPython\'s, its LED on GPIO8 at 0, its C with no console on its USB', () => {
  const b = mcuBoard(ID);
  assert.deepEqual([b.name, b.arch, b.chip, b.mcu, b.clockHz, b.vio, b.firmwares, b.build, b.cConsole, b.network, processorNodeId(ID)],
    ['ESP32-C3 SuperMini', 'esp32', 'esp32c3', 'ESP32-C3', 160e6, 3.3, ['py', 'hex'], 'esp32c3', undefined, true, 'supermini']);
  assert.deepEqual([b.led, b.ledOn, b.starterLed], ['GPIO8', 0, 'GPIO8']);
  assert.deepEqual([...b.pins].sort(), [...LEFT, 4, 3, 2, 1, 0].map(name).sort());
  assert.deepEqual(boardChip(b), esp32Chip('esp32c3'));
  const c3 = mcuBoard('esp32-c3-devkitm');
  assert.deepEqual([b.spis, b.i2cs, b.uarts], [c3.spis, c3.i2cs, { UART1: c3.uarts.UART1, UART0: { tx: 'GPIO21', rx: 'GPIO20' } }]);
  assert.deepEqual([MCU_USB[ID], ((m) => [m.ram.size, m.fs.size])(memorySizes({ id: 'x', kind: 'mcu', board: ID }))], [[{ vendor: '303a', product: '1001' }], [400 * 1024, 2 * 1024 * 1024]]);
});

test('#10123 its part: its pads in the maker\'s picture\'s order, its headers\' pins its schematic\'s, its size its dimension drawing\'s', () => {
  const p = BOARD_PARTS.find((x) => x.type === ID), row = (dy) => p.pins.filter((q) => q.dy === dy).sort((a, b) => a.dx - b.dx);
  assert.deepEqual([p.title, p.dip, p.vio, row(0).map((q) => q.name), row(-6).map((q) => q.name)], ['ESP32-C3 SuperMini', 16, 3.3, LEFT.map(name), RIGHT.map(name)]);
  // (H1's 1 GPIO5 to its 8 GPIO21; H2's 1 GPIO0 to its 8 VBUS)
  assert.deepEqual([row(0).map((q) => `${q.conn}.${q.no}`), row(-6).map((q) => `${q.conn}.${q.no}`)], [[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `H1.${n}`), [8, 7, 6, 5, 4, 3, 2, 1].map((n) => `H2.${n}`)]);
  assert.deepEqual(p.pins.filter((q) => q.supply).map((q) => [q.name, q.dir, q.volts]), [['3V3', 'vcc', 3.3], ['GND', 'gnd', undefined], ['5V', 'vcc', 5]]);
  const a = BOARD_ART[ID], mm = a.pitch / 2.54;
  assert.ok(Math.abs(a.w - (22.52 + 1.88) * mm) < 2 && Math.abs(a.h - 18 * mm) < 1 && Math.abs(a.pin1[1] - 3 * a.pitch - a.h / 2) < 1, JSON.stringify(a));
  assert.match(partInfo(ID).about, /its LED is GPIO8's \(on at 0\)/);
});

test('#10123 its own examples, its notes', () => {
  assert.deepEqual([['esp32-c3-devkitm', ID], ['xiao-esp32c3', ID], [ID, 'esp32-c3-devkitm'], [ID, ID]].map(([f, t]) => examplesFit(f, t)), [false, false, false, true]);
  assert.deepEqual(partFidelity(partDef(ID)).at(-1), { name: 'The board', notes: MCU_BOARD_FIDELITY[ID] });
});

// (Espressif's ESP32-C3 data sheet v2.5, table 2-1: the QFN-32's pins by number)
const QFN32 = { 1: 'LNA_IN', 4: 'XTAL_32K_P', 6: 'GPIO2', 7: 'CHIP_EN', 8: 'GPIO3', 9: 'MTMS', 11: 'VDD3P3_RTC', 13: 'MTDO', 16: 'GPIO10', 17: 'VDD3P3_CPU', 21: 'SPICS0', 25: 'GPIO18', 27: 'U0RXD', 28: 'U0TXD', 32: 'VDDA' };
// (Nologo Tech's schematic: its chip's pins' nets)
const NETS = { 0: 4, 1: 5, 2: 6, 3: 8, 4: 9, 5: 10, 6: 12, 7: 13, 8: 14, 9: 15, 10: 16, 20: 27, 21: 28 };
test('#10123 Show inside: its ESP32-C3FN4, its pins the data sheet\'s, its pads\' wires the schematic\'s, its own parts\'', () => {
  const w = mcuWiring(partDef(ID));
  assert.deepEqual([w.chip, w.pins.length], [{ device: 'ESP32-C3FN4', package: 'QFN32' }, 32]);
  for (const [n, s] of Object.entries(QFN32)) assert.equal(w.pins[n - 1][0], s, `pin ${n}`);
  for (const [g, n] of Object.entries(NETS)) assert.deepEqual(w.wires.filter((x) => x.name === `GPIO${g}`).map((x) => x.pin), [w.pins[n - 1][0]], g);
  assert.deepEqual(w.wires.filter((x) => !x.header).map((x) => `${x.pin} ${x.name}`).sort(),
    ['CHIP_EN RST button', 'GPIO18 USB D-', 'GPIO19 USB D+', 'GPIO8 LED', 'GPIO9 BOOT button', 'LNA_IN antenna', 'XTAL_N CY1 N', 'XTAL_P CY1 P']);
});

test('#10123 its pins at 3.3 V, none 5 V tolerant (the data sheet\'s table 5-4: VIH at most VDD + 0.3 V): a 5 V output on one warned of', () => {
  const gpio = (name, pin, dir) => ({ name, kind: 'gpio', pins: [pin], dir });
  const check = (from) => checkSystem(normalizeSystem({ format: 'silinx-system', version: 1, name: 's', nodes: [
    { id: 'a', kind: 'mcu', board: from, firmware: 'a/a', interfaces: [gpio('out', from === 'pico' ? 'GP3' : 'D3', 'out')] },
    { id: 'x', kind: 'mcu', board: ID, firmware: 'x/main.py', interfaces: [gpio('in', 'GPIO3', 'in')] }], links: [{ id: 'w', kind: 'gpio', a: 'a.out', b: 'x.in' }] }), {})
    .filter((d) => d.ref.kind === 'link').map((d) => `${d.severity}: ${d.message}`);
  assert.deepEqual(check('arduino-uno'), ['warning: w: a\'s D3, a 5 V output, drives x\'s GPIO3, a 3.3 V input of the ESP32-C3 SuperMini: the real board may be damaged; use a level shifter or a divider']);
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

test('#10123 its MicroPython: a pin by its number, no names; its buses\' default pins its chip\'s', async () => {
  const r = await alone(ID, `from machine import Pin, SPI, UART
SPI(1, baudrate=1000000).write(b"\\x55")
UART(1, 115200).write(b"U")
for p in ('D0', 18):
    try:
        print(Pin(p))
    except Exception as e:
        print(type(e).__name__, e)
`);
  assert.deepEqual([r.console, r.said, r.driven], [['ValueError invalid pin', 'ValueError invalid pin'], [], ['GPIO10', 'GPIO6', 'GPIO7']]);
});

test('#10123 its starters: MicroPython\'s blinks its LED, lit while GPIO8 is 0, no warning; C\'s on GPIO8', async () => {
  const { firmware, files } = starterFiles(ID, 'supermini');
  assert.deepEqual([firmware, files.length], ['supermini/main.py', 1]);
  assert.ok(files[0].text.includes('its LED on GPIO8 on and off'), files[0].text);
  const c = starterFiles(ID, 'supermini', null, 'c').files[0].text;
  assert.ok(/^#define LED 8$/m.test(c) && c.includes('Hello from the ESP32-C3 SuperMini'), c);
  const sys = normalizeSystem({ format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'e', kind: 'mcu', board: ID, lang: 'micropython', firmware: 'e/main.py', interfaces: [] }], links: [] });
  const inputs = await systemInputs(sys, { firmware: async () => files[0].text });
  assert.ok(!inputs.error, inputs.error);
  await prepareEsp32(['e']);
  const boards = emulationBoards(sys, inputs), r = systemFromInputs(sys, withBoards(inputs, boards));
  runs.push(r);
  watchBoards(r.sim, boards);
  const led = (ms) => { r.sim.run((ms - 10) * 1e9); boardStates(r.sim, boards, 0, (ms - 10) * 1e9); r.sim.run(ms * 1e9); const s = boardStates(r.sim, boards, (ms - 10) * 1e9, ms * 1e9).e; return [s.pins.GPIO8, Math.round(s.led)]; };
  assert.deepEqual([led(300), led(800)], [[1, 0], [0, 1]]);
  assert.deepEqual(r.sim.nodes.get('e').messages(), []);
});
