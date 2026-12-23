// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The ESP32 DevKit V1 (#10123), DOIT's of 30 pins: its headers against DOIT's schematic ("esp32_Schematic Prints.pdf", its J1, J2
// and the nets of its U3), written out here as the sheet has them, the names A4 to A9 too; what it shares with the DevKitC (its module, its
// buses, its MicroPython) and what it does not (its LED, no GPIO0); its drawing's size by its pins' pitch and its parts'
// places; its module's wiring (Show inside); its levels; its LED, its starter and its console run, no warning.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { prepareSystem, systemReport, systemInputs, systemFromInputs, disposeSystem } from '../core/bench-run.js';
import { emulationBoards, withBoards, watchBoards, boardStates } from '../core/bench-emu.js';
import { mcuBoard, normalizeSystem } from '../core/bench-doc.js';
import { checkSystem } from '../core/bench-check.js';
import { boardChip, ESP32_CHIPS } from '../core/esp32-chips.js';
import { BOARD_ART, BOARD_PARTS, DEVKIT_V1_SILK } from '../core/circuit-boards.js';
import { partInfo } from '../core/circuit-part-info.js';
import { partDef } from '../core/circuit-parts.js';
import { MCU_USB } from '../core/bench-usb.js';
import { partFidelity, MCU_BOARD_FIDELITY } from '../core/bench-kinds.js';
import { ESP32_FIDELITY, prepareEsp32 } from '../core/bench-sim-esp32.js';
import { examplesFit, processorNodeId, starterFiles } from '../core/processor-board.js';
import { MCU_CHIP, mcuWiring } from '../core/board-chip-mcu.js';

const { devkitV1Art } = await import('../web/js/emulator-devkit-v1.js');
before(async () => { await import('../server/esp32-spawn.js'); });
const runs = [];
after(() => runs.forEach(disposeSystem));

const ID = 'esp32-devkit-v1';
// the sheet's J1 and J2 from their pin 1 (its names), and the module's pin (U3) of each name that is no GPIO's number
const J1 = 'VIN GND GPIO13 GPIO12 GPIO14 GPIO27 A9 A8 A5 A4 A7 A6 VN VP EN'.split(' ');
const J2 = 'VDD3V3 GND GPIO15 GPIO2 GPIO4 RX2 TX2 GPIO5 GPIO18 GPIO19 GPIO21 RX0 TX0 GPIO22 GPIO23'.split(' ');
const U3 = { A4: 'GPIO32', A5: 'GPIO33', A6: 'GPIO34', A7: 'GPIO35', A8: 'GPIO25', A9: 'GPIO26', VP: 'GPIO36', VN: 'GPIO39', RX0: 'GPIO3', TX0: 'GPIO1', RX2: 'GPIO16', TX2: 'GPIO17', VIN: '5V', VDD3V3: '3V3' };
const pinOf = (n) => U3[n] ?? n;
// what is printed on the board, from its antenna's end
const LEFT = 'EN VP VN D34 D35 D32 D33 D25 D26 D27 D14 D12 D13 GND VIN'.split(' '), RIGHT = 'D23 D22 TX0 RX0 D21 D19 D18 D5 TX2 RX2 D4 D2 D15 GND 3V3'.split(' ');

test('#10123 the ESP32 DevKit V1: its two headers of 15 as DOIT\'s schematic, 1 inch apart, EN not connected; its names on the board', () => {
  const p = BOARD_PARTS.find((x) => x.type === ID), of = (c) => p.pins.filter((q) => q.conn === c).sort((a, b) => a.no - b.no);
  assert.deepEqual([p.title, p.vio, p.pins.length], ['ESP32 DevKit V1', 3.3, 30]);
  assert.deepEqual([of('J1').map((q) => q.name), of('J2').map((q) => q.name)], [J1.map(pinOf), J2.map(pinOf)]);
  assert.deepEqual([of('J1').map((q) => q.no), of('J1').map((q) => [q.dx, q.dy])], [J1.map((_, i) => i + 1), J1.map((_, i) => [14 - i, 0])]);
  assert.deepEqual(of('J2').map((q) => [q.dx, q.dy]), J2.map((_, i) => [14 - i, -10]));
  const silk = (dy) => p.pins.filter((q) => q.dy === dy).sort((a, b) => a.dx - b.dx).map((q) => DEVKIT_V1_SILK[q.name] ?? q.name.replace(/^GPIO/, 'D'));
  assert.deepEqual([silk(0), silk(-10)], [LEFT, RIGHT]);
  assert.deepEqual(p.pins.filter((q) => q.dir === 'nc').map((q) => q.name), ['EN']);
  assert.deepEqual(p.pins.filter((q) => q.inputOnly).map((q) => q.name), ['GPIO36', 'GPIO39', 'GPIO34', 'GPIO35']);
  assert.deepEqual(p.pins.filter((q) => q.supply).map((q) => [q.name, q.volts ?? 0]), [['GND', 0], ['5V', 5], ['GND', 0], ['3V3', 3.3]]);
  assert.match(partInfo(ID).about, /^Its two rows of 15 pins, 1 inch apart/);
});

test('#10123 the DevKitC\'s module, buses, clock and MicroPython; its own LED, and no GPIO0 on its headers', () => {
  // (its own too: its node's name, its examples' suffix, its LED's name and its USB ids, #11096)
  const { id, name, led, starterLed, pins, nodeId, examples, ledName, usbIds, ...rest } = mcuBoard(ID);
  const { id: _, name: c, pins: cPins, nodeId: _n, examples: _e, usbIds: _u, qemu, ...same } = mcuBoard('esp32-devkitc');
  assert.deepEqual([id, name, c, led, starterLed, processorNodeId(ID)], [ID, 'ESP32 DevKit V1', 'ESP32 DevKitC', 'GPIO2', 'GPIO2', 'devkitv1']);
  assert.deepEqual([qemu, rest.qemu], ['esp32', undefined], 'its real firmware in QEMU: the DevKitC\'s alone (#9773)');
  assert.deepEqual([rest, pins], [same, cPins.filter((p) => p !== 'GPIO0')]);
  assert.deepEqual([...pins].sort(), [...J1, ...J2].map(pinOf).filter((n) => /^GPIO/.test(n)).sort());
  assert.deepEqual(boardChip(mcuBoard(ID)), ESP32_CHIPS.esp32);
  assert.deepEqual(MCU_USB[ID], [{ vendor: '10c4', product: 'ea60' }]);
  assert.deepEqual(partFidelity(partDef(ID)), [{ name: 'MicroPython', notes: ESP32_FIDELITY }, { name: 'The board', notes: MCU_BOARD_FIDELITY[ID] }]);
  assert.deepEqual([['esp32-devkitc', ID], [ID, 'esp32-devkitc'], [ID, ID]].map(([f, t]) => examplesFit(f, t)), [false, false, true]);
});

test('#10123 its drawing: 51 x 28 mm by its pins\' 0.1 inch, its pins where its part\'s are, its parts where the board has them', () => {
  const a = BOARD_ART[ID], { art, W, H, at, l, on } = devkitV1Art(), mm = (px) => px / a.pitch * 2.54;
  const pcb = Number(/^<rect x="1" y="1" width="([\d.]+)"/.exec(art)[1]) + 2;
  assert.ok(Math.abs(mm(pcb) - 51.3) < 0.3 && Math.abs(mm(H) - 28.1) < 0.3, `${mm(pcb)} x ${mm(H)}`);
  assert.deepEqual([W, H, at('EN'), at('5V'), at('3V3')], [a.w, a.h, { x: 56, y: 253 }, { x: 392, y: 253 }, { x: 392, y: 13 }]);
  // (its LEDs at the two ends of the row of resistors, the blue one on GPIO2's side; EN on VIN's side, BOOT on 3V3's; the regulator VIN's)
  assert.ok(l.x === on.x && l.y < H / 2 && on.y > H / 2);
  const { points } = MCU_CHIP[ID];
  assert.ok(points['EN button'].y > H / 2 && points['BOOT button'].y < H / 2 && points.LDO.y > H / 2 && points['CP2102 RXD'].y < H / 2);
  assert.ok(Math.hypot(points.LED.x - l.x, points.LED.y - l.y) < 16, 'the LED\'s wire on the LED');
});

test('#10123 Show inside: its ESP32-WROOM-32, each header\'s pin on its module\'s pin as the sheet\'s U3; IO0 on its BOOT button alone', () => {
  const w = mcuWiring(partDef(ID)), header = Object.fromEntries(w.wires.filter((x) => x.header).map((x) => [x.name, x.pin]));
  assert.deepEqual([w.chip, w.pins.length, w.wires.length], [{ device: 'ESP32-WROOM-32', package: 'module' }, 38, 34]);
  const io = (g) => ({ GPIO36: 'SENSOR_VP', GPIO39: 'SENSOR_VN', GPIO3: 'RXD0', GPIO1: 'TXD0' })[g] ?? g.replace('GPIO', 'IO');
  for (const n of [...J1, ...J2].map(pinOf).filter((x) => /^GPIO/.test(x))) assert.equal(header[n], io(n), n);
  assert.deepEqual([header.EN, header['3V3'], header.GND, header['5V']], ['EN', '3V3', 'GND', undefined]);
  assert.deepEqual(w.wires.filter((x) => !x.header).map((x) => `${x.pin} ${x.name}`).sort(), ['3V3 LDO', 'EN EN button', 'IO0 BOOT button', 'IO2 LED', 'RXD0 CP2102 TXD', 'TXD0 CP2102 RXD']);
});

test('#10123 its pins at 3.3 V, none 5 V tolerant: an Uno\'s output on one warned of, a Pico\'s not', () => {
  const gpio = (name, pin, dir) => ({ name, kind: 'gpio', pins: [pin], dir });
  const check = (from, pin) => checkSystem(normalizeSystem({ format: 'silinx-system', version: 1, name: 's', nodes: [
    { id: 'a', kind: 'mcu', board: from, firmware: 'a/a', interfaces: [gpio('out', pin, 'out')] },
    { id: 'x', kind: 'mcu', board: ID, firmware: 'x/main.py', interfaces: [gpio('in', 'GPIO4', 'in')] }], links: [{ id: 'w', kind: 'gpio', a: 'a.out', b: 'x.in' }] }), {})
    .filter((d) => d.ref.kind === 'link').map((d) => `${d.severity}: ${d.message}`);
  assert.deepEqual(check('arduino-uno', 'D3'), ['warning: w: a\'s D3, a 5 V output, drives x\'s GPIO4, a 3.3 V input of the ESP32 DevKit V1: the real board may be damaged; use a level shifter or a divider']);
  assert.deepEqual(check('pico', 'GP3'), []);
});

test('#10123 its program: a pin by its GPIO\'s number, its LED on at 1, its console; no warning', async () => {
  const py = 'from machine import Pin\nimport machine\nled = Pin(2, Pin.OUT, value=1)\nPin(23, Pin.OUT).value(1)\nprint(machine.freq(), led.value(), Pin(2))\n';
  const r = await prepareSystem({ format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'n1', kind: 'mcu', board: ID, lang: 'micropython', firmware: 'n1/main.py', interfaces: [] }], links: [] }, { firmware: async () => py });
  assert.ok(!r.error, r.error);
  runs.push(r);
  const n = r.sim.nodes.get('n1'), out = [];
  for (let t = 1e9; t <= 3e9; t += 1e9) out.push(...await n.advanceTo(t));
  assert.deepEqual([systemReport(r).terminals['n1.repl'].trim(), n.messages()], [`${ESP32_CHIPS.esp32.freq ?? 160e6} 1 Pin(2, mode=Pin.OUT)`, []]);
  assert.deepEqual([...new Set(out.map((e) => e.pin))].sort(), ['GPIO2', 'GPIO23']);
});

test('#10123 its starter blinks its LED, lit while GPIO2 is 1; no warning', async () => {
  const { firmware, files } = starterFiles(ID, 'devkitv1');
  assert.deepEqual([firmware, files.length], ['devkitv1/main.py', 1]);
  assert.ok(files[0].text.includes('its LED on GPIO2 on and off'), files[0].text);
  const sys = normalizeSystem({ format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'e', kind: 'mcu', board: ID, lang: 'micropython', firmware: 'e/main.py', interfaces: [] }], links: [] });
  const inputs = await systemInputs(sys, { firmware: async () => files[0].text });
  assert.ok(!inputs.error, inputs.error);
  await prepareEsp32(['e']);
  const boards = emulationBoards(sys, inputs), r = systemFromInputs(sys, withBoards(inputs, boards));
  runs.push(r);
  watchBoards(r.sim, boards);
  const led = (ms) => { r.sim.run((ms - 10) * 1e9); boardStates(r.sim, boards, 0, (ms - 10) * 1e9); r.sim.run(ms * 1e9); const s = boardStates(r.sim, boards, (ms - 10) * 1e9, ms * 1e9).e; return [s.pins.GPIO2, Math.round(s.led)]; };
  assert.deepEqual([led(300), led(800)], [[1, 1], [0, 0]]);
  assert.deepEqual(r.sim.nodes.get('e').messages(), []);
});
