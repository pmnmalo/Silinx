// SparkFun's Pro Micro at 5 V and 16 MHz (#10121). Its part against SparkFun's schematic of the board (v1.3) and its pin data sheet:
// its two rows on a breadboard; its drawing, its chip turned 45 degrees, its Show inside; the Leonardo's pins it has not. In the
// emulator: a sketch built by Arduino's own toolchain for a Leonardo, as its own are (test/fixtures/arduino-leonardo), its USB's
// Serial, its RX LED, lit at 0; its starter, its notes; the Uno's examples not offered on it; its real board's ids and refusals.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './ui/core-hooks.js';
import { AVR_BOARDS } from '../core/avr-chips.js';
import { avrAssemble, avrMessage } from '../core/avr-asm.js';
import { AvrNode, loadAvr8js, AVR_PRO_MICRO_FIDELITY } from '../core/bench-sim-avr.js';
import { partFidelity } from '../core/bench-kinds.js';
import { partDef, partPins } from '../core/circuit-parts.js';
import { partInfo } from '../core/circuit-part-info.js';
import { normalizeCircuit } from '../core/circuit.js';
import { circuitNets } from '../core/circuit-net.js';
import { shieldFits } from '../core/circuit-shields.js';
import { hasMcuChip, mcuWiring, mcuPoints, MCU_CHIP, MCU_LANES } from '../core/board-chip-mcu.js';
import { routeWires, turnedBox } from '../core/board-chip-route.js';
import { mcuBoard, normalizeSystem } from '../core/bench-doc.js';
import { systemInputs, systemFromInputs, loadEngines, disposeSystem, systemReport, termCaption } from '../core/bench-run.js';
import { emulationBoards } from '../core/bench-emu.js';
import { runSteps } from '../core/bench-stimulus.js';
import { MCU_USB, adapterNote, matchBoards } from '../core/bench-usb.js';
import { starterFiles, examplesFit } from '../core/processor-board.js';
import { exampleOnBoard } from '../core/processor-example.js';
import { AVR_FQBN } from '../core/avr-compile.js';
import { BOARDS as GCC_BOARDS } from '../packages/silinx-avr-gcc/src/flags.js';

await loadAvr8js();
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
const { programOverWebSerial } = await import('../web/js/bench-serial-program.js');
const { arduinoArt } = await import('../web/js/emulator-arduino.js');
const { ledTip } = await import('../web/js/circuit-draw-tips.js');
const SKETCH = fs.readFileSync(new URL('./fixtures/arduino-leonardo/serial.hex', import.meta.url), 'utf8');
const ID = 'pro-micro', D = partDef(ID), MS = 1e9;
const texts = (n) => n.messages().map((m) => m.text);
const node = (src) => {
  const a = avrAssemble(src);
  assert.deepEqual([a.errors.map(avrMessage), a.warnings.map(avrMessage)], [[], []]);
  return new AvrNode({ board: ID, firmware: { name: 'p.hex', data: a.hex } });
};
// the schematic's headers, JP7 from its pin 12 (TXO) to its pin 1 and JP6 from its pin 1 (RAW) to its pin 12, and its chip's ports
const JP7 = ['D1', 'D0', 'GND', 'GND', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9'];
const JP6 = ['RAW', 'GND', 'RST', 'VCC', 'A3', 'A2', 'A1', 'A0', 'D15', 'D14', 'D16', 'D10'];
const PORTS = { D0: 'PD2', D1: 'PD3', D2: 'PD1', D3: 'PD0', D4: 'PD4', D5: 'PC6', D6: 'PD7', D7: 'PE6', D8: 'PB4', D9: 'PB5', D10: 'PB6', D14: 'PB3', D15: 'PB1', D16: 'PB2', D17: 'PB0',
  A0: 'PF7', A1: 'PF6', A2: 'PF5', A3: 'PF4' };

test('#10121 the Pro Micro\'s pins: the schematic\'s ports, its headers\' order 0.6 inch apart, each in a breadboard\'s hole; its supplies, RAW and RST not simulated', () => {
  assert.deepEqual(AVR_BOARDS[ID].pins, PORTS);
  assert.deepEqual(['D11', 'D12', 'D13', 'A4', 'A5'].filter((p) => mcuBoard(ID).pins.includes(p)), [], 'not the Leonardo\'s other pins');
  const row = (dy) => D.pins.filter((p) => p.dy === dy).sort((a, b) => a.dx - b.dx).map((p) => [p.name, p.dx]);
  assert.deepEqual([row(0), row(-6)], [JP7, JP6].map((names) => names.map((n, i) => [n, i])));
  const dirs = (d) => [...new Set(D.pins.filter((p) => p.dir === d).map((p) => p.name))].join(' ');
  assert.deepEqual([dirs('vcc'), dirs('gnd'), dirs('nc'), D.pins.find((p) => p.name === 'VCC').volts, D.vio], ['VCC', 'GND', 'RST RAW', 5, 5]);
  assert.deepEqual([D.size, shieldFits(partDef('mfs'), D)], [{ x0: -1.5, y0: -6.5, x1: 11.5, y1: 0.5 }, false], '1.3 x 0.7 inch');
  const m = normalizeCircuit({ parts: [{ id: 'BB1', type: 'breadboard-half', x: 0, y: 0 }, { id: 'A1', type: ID, x: 5, y: 8, rot: 0 }] }), nets = circuitNets(m);
  assert.deepEqual(partPins(m.parts[1]).map((q) => nets.at.get(`${q.x},${q.y}`)?.holes.length), Array(24).fill(1));
});

test('#10121 its drawing: a hole on every pin, its silkscreen\'s names, its LEDs, its chip turned, its board red', () => {
  const a = arduinoArt(mcuBoard(ID));
  assert.deepEqual([a.W, a.H, a.l, a.on], [312, 168, { x: 265, y: 125 }, { x: 73, y: 119 }]);
  assert.equal(a.art.match(/r="7"/g).length, 24);
  assert.deepEqual([a.at('D1'), a.at('D10')], [{ x: 36, y: 156 }, { x: 300, y: 12 }]);
  for (const s of ['ATmega32U4', '16 MHz', '>Pro Micro<', '>TXO<', '>RXI<', '>RAW<', '>VCC<', '>16<', '>J1<', 'rotate(-45 179 84)', '#b3202a']) assert.ok(a.art.includes(s), s);
  assert.ok(!/>D\d|>13</.test(a.art), 'no name its silkscreen has not');
  assert.deepEqual([ledTip(ID), t(ledTip(ID))], ['RX LED (D17)', 'LED RX (pino D17)']);
});

test('#10121 its Show inside: its QFN-44 turned, its pin 1 toward the USB socket; each pin one chip pin\'s; no wire over another pin\'s hole', () => {
  const w = mcuWiring(D), on = (pin) => w.wires.filter((x) => x.pin === pin).map((x) => x.name), r = turnedBox(MCU_CHIP[ID].chip);
  assert.ok(hasMcuChip(D));
  assert.deepEqual([w.chip, w.pins.length, w.pins[0][0]], [{ device: 'ATMEGA32U4', package: 'QFN44' }, 44, 'PE6']);
  assert.ok(Math.hypot(w.pins[0][1][0] - r.x, w.pins[0][1][1] - 84) < 12, 'pin 1 at its left corner');
  for (const p of mcuBoard(ID).pins.filter((x) => x !== 'D17')) assert.deepEqual(w.wires.filter((x) => x.name === p).map((x) => x.pin), [PORTS[p]], p);
  assert.deepEqual([on('PB0'), on('PD5'), on('D-'), on('VBUS'), on('PE2'), on('VCC')], [['RX'], ['TX'], ['USB D-'], ['USB 5V'], ['GND'], ['VCC']]);
  assert.deepEqual(['PB7', 'PD6', 'PC7', 'PF1', 'PF0', 'AREF'].flatMap(on), [], 'the schematic\'s "Not used", and AREF, on its capacitor alone');
  const pts = mcuPoints(D, w), paths = routeWires(r, w.wires.map((x, n) => ({ from: x.from, to: pts[n] })), MCU_LANES), over = [];
  w.wires.forEach((x, n) => { for (let i = 1; i < paths[n].length; i++) {
    const [[ax, ay], [bx, by]] = [paths[n][i - 1], paths[n][i]];
    for (const p of D.pins) { const px = 36 + p.dx * 24, py = 156 + p.dy * 24;
      if (p.name !== x.name && Math.min(ax, bx) < px + 3 && Math.max(ax, bx) > px - 3 && Math.min(ay, by) < py + 3 && Math.max(ay, by) > py - 3) over.push(`${x.pin} to ${x.name} over ${p.name}`); }
  } });
  assert.deepEqual(over, []);
});

test('#10121 a sketch built as a Leonardo\'s on the bench: its Serial its USB\'s terminal, a letter typed answered; its RX LED lit at 0', async () => {
  assert.deepEqual([AVR_FQBN[ID], GCC_BOARDS[ID]], [AVR_FQBN['arduino-leonardo'], GCC_BOARDS['arduino-leonardo']]);
  const system = normalizeSystem({ format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'micro', kind: 'mcu', board: ID, firmware: 'm/p.hex', interfaces: [] }], links: [] });
  const inputs = await systemInputs(system, { firmware: async () => SKETCH, netlist: () => null });
  await loadEngines(system);
  const run = systemFromInputs(system, inputs), go = async (end) => { while (run.sim.now < end) await runSteps(run, [], end, { deadline: performance.now() + 1000 }); };
  try {
    assert.deepEqual([[...run.terminals.keys()], termCaption('micro.usb', undefined, system)], [['micro.usb'], 'micro · Serial (USB)']);
    await go(100 * MS);
    run.terminals.get('micro.usb').send([...Buffer.from('HAL')]);
    await go(130 * MS);
    const said = systemReport(run).terminals['micro.usb'];
    assert.ok(said.startsWith('Leonardo\r\n') && said.endsWith('IBM'), said);
    assert.deepEqual([run.sim.messages('error'), run.sim.messages('warning')], [[], []]);
    const b = emulationBoards(inputs.system, inputs).find((x) => x.id === 'micro');
    assert.deepEqual([b.led, b.ledOn, b.outputs.includes('D17')], ['D17', 0, true]);
  } finally { disposeSystem(run); }
});

test('#10121 its starter blinks its RX LED (PB0); its notes, its tip, exact, each in Portuguese', () => {
  const s = starterFiles(ID, 'micro');
  assert.deepEqual([s.firmware, s.files.map((f) => f.path)], ['micro/build/blink.hex', ['micro/blink.asm']]);
  assert.match(s.files[0].text, /an ATmega32U4 at 16 MHz\): its RX LED \(D17, PB0, lit at 0\)/);
  assert.ok(!/D13|PB5/.test(s.files[0].text), s.files[0].text);
  const n = node(s.files[0].text);
  assert.deepEqual([n.advanceTo(600 * MS).filter((c) => c.pin === 'D17').map((c) => c.value), texts(n)], [[0, 1, 0, 1], []]);
  assert.deepEqual(partFidelity(D), [{ name: null, notes: AVR_PRO_MICRO_FIDELITY }]);
  for (const x of AVR_PRO_MICRO_FIDELITY.map((y) => y.text)) assert.notEqual(t(x), x);
  const info = partInfo(ID), tip = info.text ?? info;
  assert.match(JSON.stringify(tip), /It has no LED on D13: its RX LED, D17, lit at 0, is its program's\./);
});

test('#10121 the Uno\'s examples, wired to D11, D12, D13 and A4: not made on it, said; its real board\'s ids; Web Serial says it is the local server\'s to program', async () => {
  assert.deepEqual([examplesFit('arduino-uno', ID), examplesFit(ID, 'arduino-uno'), examplesFit(ID, ID)], [false, false, true]);
  const text = fs.readFileSync(new URL('../examples/blinky-arduino/bench/bench.circ.json', import.meta.url), 'utf8');
  assert.deepEqual(exampleOnBoard({ name: 'blinky-arduino', board: 'arduino-uno' }, { path: 'bench.circ.json', text }, ID),
    { error: 'blinky-arduino is wired to the Arduino Uno\'s pins, not the SparkFun Pro Micro\'s: start the SparkFun Pro Micro\'s project empty' });
  const nano = fs.readFileSync(new URL('../examples/blinky-nano33ble/bench/bench.circ.json', import.meta.url), 'utf8');
  assert.deepEqual(exampleOnBoard({ name: 'blinky-nano33ble', board: 'nano-33-ble' }, { path: 'bench.circ.json', text: nano }, ID),
    { error: 'blinky-nano33ble is wired to the Arduino Nano 33 BLE Rev2\'s pins, not the SparkFun Pro Micro\'s: start the SparkFun Pro Micro\'s project empty' });
  assert.deepEqual(MCU_USB[ID].map((u) => `${u.vendor}:${u.product}`), ['1b4f:9205', '1b4f:9206', '2341:8036']);
  const none = matchBoards({ nodes: [{ id: 'micro', kind: 'mcu', board: ID }] }, []).nodes[0].message;
  assert.deepEqual([adapterNote({ board: ID }), none], [null, 'micro: no board connected for it (SparkFun Pro Micro, USB 1b4f:9205 or 1b4f:9206 or 2341:8036)']);
  const said = [];
  assert.equal(await programOverWebSerial({ project: 'p', node: { id: 'micro', board: ID }, image: 'x.hex', log: (l, c) => said.push([l, c]), nav: {} }), false);
  assert.deepEqual(said, [['ERROR: micro: Silinx loads a firmware over Web Serial on an Arduino Uno, Nano or Pro Mini: a SparkFun Pro Micro is programmed by the local server, with arduino-cli', 'err']]);
});
