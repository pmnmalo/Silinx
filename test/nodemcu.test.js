// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The NodeMCU DevKit v1.0 (#10123), the ESP8266's second board: its pins against its project's pin map
// (github.com/nodemcu/nodemcu-devkit-v1.0, Documents/NODEMCU_DEVKIT_V1.0_PINMAP.png), written out here; what it shares with the
// D1 mini (its chip, its buses, its examples' GPIOs), its LED and its A0 as its program has them; its own warning of a pin it
// starts by. The ESP8266's machine itself: test/d1-mini.test.js.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { prepareSystem, systemReport, disposeSystem } from '../core/bench-run.js';
import { mcuBoard } from '../core/bench-doc.js';
import { boardChip, ESP32_CHIPS } from '../core/esp32-chips.js';
import { BOARD_PARTS } from '../core/circuit-boards.js';
import { partInfo } from '../core/circuit-part-info.js';
import { partDef } from '../core/circuit-parts.js';
import { MCU_USB } from '../core/bench-usb.js';
import { partFidelity, MCU_BOARD_FIDELITY } from '../core/bench-kinds.js';
import { ESP8266_FIDELITY } from '../core/bench-sim-esp32.js';
import { examplesFit, processorNodeId } from '../core/processor-board.js';
import { checkCircuit } from '../core/circuit-check.js';
import { circuitNets } from '../core/circuit-net.js';
import { newCircuit } from '../core/circuit.js';
import { mcuWiring } from '../core/board-chip-mcu.js';

before(async () => { await import('../server/esp32-spawn.js'); });
const runs = [];
after(() => runs.forEach(disposeSystem));

const ID = 'nodemcu-v1';
// (the pin map turned, its USB on the left: its right column, its D pins', below; its left one above)
const D = { D0: 16, D1: 5, D2: 4, D3: 0, D4: 2, D5: 14, D6: 12, D7: 13, D8: 15, D9: 3, D10: 1 };
const BOTTOM = ['3V3', 'GND', 'D10', 'D9', 'D8', 'D7', 'D6', 'D5', 'GND', '3V3', 'D4', 'D3', 'D2', 'D1', 'D0'].map((n) => (n in D ? `GPIO${D[n]}` : n));
const TOP = ['5V', 'GND', 'RST', 'EN', '3V3', 'GND', 'CLK', 'SD0', 'CMD', 'SD1', 'SD2', 'SD3', 'RSV', 'RSV', 'A0'];

test('#10123 the NodeMCU: the D1 mini\'s chip, level, LED, start and buses; its two rows as its pin map; its flash\'s pins not connected', () => {
  // (its own: its node's name, its examples' suffix and its USB ids, #11096)
  const b = mcuBoard(ID), { id, name, nodeId, examples, usbIds, ...rest } = b, { id: _, name: d1, nodeId: _n, examples: _e, usbIds: _u, ...same } = mcuBoard('d1-mini');
  assert.deepEqual([id, name, d1, processorNodeId(ID)], [ID, 'NodeMCU DevKit v1.0', 'LOLIN D1 mini', 'nodemcu']);
  assert.deepEqual(rest, same);
  assert.deepEqual(boardChip(b), { ...ESP32_CHIPS.esp8266, adcFull: 3.2 });
  const p = BOARD_PARTS.find((x) => x.type === ID), row = (dy) => p.pins.filter((q) => q.dy === dy).sort((x, y) => x.dx - y.dx).map((q) => q.name);
  assert.deepEqual([p.title, p.vio, p.pins.length, row(-9), row(0)], ['NodeMCU DevKit v1.0', 3.3, 30, TOP, BOTTOM]);
  assert.deepEqual(p.pins.filter((q) => q.dir === 'nc').map((q) => q.name), ['RSV', 'RSV', 'SD3', 'SD2', 'SD1', 'CMD', 'SD0', 'CLK', 'EN', 'RST']);
  const about = partInfo(ID).about;
  assert.deepEqual(Object.entries(D).filter(([n]) => Number(n.slice(1)) < 9 && !about.includes(`${n} GPIO${D[n]}`)), []);
  assert.deepEqual(MCU_USB[ID], [{ vendor: '10c4', product: 'ea60' }]);
  assert.deepEqual(partFidelity(partDef(ID)), [{ name: 'MicroPython', notes: ESP8266_FIDELITY }, { name: 'The board', notes: MCU_BOARD_FIDELITY[ID] }]);
  assert.deepEqual([['d1-mini', ID], [ID, 'd1-mini'], [ID, ID]].map(([f, t]) => examplesFit(f, t)), [false, false, true]);
});

// its schematic's sheet 2: the ESP-12E's 22 pins, each one's net on its headers (sheet 5: SPI_MOSI its CMD, SPI_MISO its SD0, SPI_INT its SD1)
const ESP12E = [['RST', 'RST'], ['ADC', 'A0'], ['EN', 'EN'], ['GPIO16', 'D0'], ['GPIO14', 'D5'], ['GPIO12', 'D6'], ['GPIO13', 'D7'], ['VDD', '3V3'], ['CMD', 'CMD'], ['SD0', 'SD0'], ['SD2', 'SD2'], ['SD3', 'SD3'],
  ['SD1', 'SD1'], ['CLK', 'CLK'], ['GND', 'GND'], ['GPIO15', 'D8'], ['GPIO2', 'D4'], ['GPIO0', 'D3'], ['GPIO4', 'D2'], ['GPIO5', 'D1'], ['RXD0', 'D9'], ['TXD0', 'D10']];
test('#10123 Show inside: its ESP-12E, each of its 22 pins on its header\'s pin as its schematic\'s, its own parts\' wires', () => {
  const w = mcuWiring(partDef(ID));
  assert.deepEqual([w.chip, w.pins.map(([n]) => n)], [{ device: 'ESP-12E', package: 'module' }, ESP12E.map(([n]) => n)]);
  for (const [pin, pad] of ESP12E) assert.deepEqual(w.wires.filter((x) => x.pin === pin && x.header).map((x) => x.name), [pad in D ? `GPIO${D[pad]}` : pad], pin);
  assert.deepEqual(w.wires.filter((x) => !x.header).map((x) => `${x.pin} ${x.name}`), ['RST RST button', 'GPIO16 LED1', 'VDD LDO', 'GPIO0 FLASH button', 'RXD0 CP2102 TXD', 'TXD0 CP2102 RXD']);
});

test('#10123 its examples\' programs the D1 mini\'s but for the board\'s name: the same GPIOs', () => {
  const of = (n, k) => fs.readFileSync(new URL(`../examples/${n}-${k}/${k}/main.py`, import.meta.url), 'utf8');
  for (const n of ['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart']) {
    const code = (t) => t.split('\n').map((l) => l.replace(/#.*$/, '').trimEnd()).filter(Boolean);
    assert.deepEqual(code(of(n, 'nodemcu')).map((l) => l.replace(/NodeMCU DevKit v1\.0/g, 'LOLIN D1 mini')), code(of(n, 'd1mini')), n);
  }
});

test('#10123 its program: its LED on at 0, A0 0 to 1024; no warning', async () => {
  const py = 'from machine import Pin, ADC\nled = Pin(2, Pin.OUT, value=0)\nprint(led.value(), ADC(0).read())\n';
  const r = await prepareSystem({ format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'n1', kind: 'mcu', board: ID, lang: 'micropython', firmware: 'n1/main.py', interfaces: [] }], links: [] }, { firmware: async () => py });
  assert.ok(!r.error, r.error);
  runs.push(r);
  const n = r.sim.nodes.get('n1'), out = [];
  n.setPin('~A0', 1.6);
  for (let t = 1e9; t <= 3e9; t += 1e9) out.push(...await n.advanceTo(t));
  assert.deepEqual([systemReport(r).terminals['n1.repl'].trim(), n.messages()], ['0 512', []]);
  assert.deepEqual(out.filter((e) => e.pin === 'GPIO2').map((e) => e.value).at(-1), 0);
});

test('#10123 D8 (GPIO15) on the 3V3: the check says so with the board\'s name', () => {
  const m = newCircuit('c'), pins = partDef(ID).pins, at = (n) => { const q = pins.find((x) => x.name === n); return [10 + q.dx, 20 + q.dy]; };
  m.parts.push({ id: 'E1', type: ID, x: 10, y: 20, rot: 0 });
  m.wires.push({ id: 'w1', points: [at('GPIO15'), at('3V3')], color: 'red' });
  assert.deepEqual(checkCircuit(m, circuitNets(m)).map((x) => x.message).filter((x) => /as it starts/.test(x)),
    ["E1's GPIO15 (pin 5) is held at 1 by the supply's +: the NodeMCU DevKit v1.0 reads it as it starts, and runs its program only if it is 0"]);
});
