// The Arduino Pro Mini at 5 V and 16 MHz (#10121). Its part against SparkFun's schematic of the board (v14) and its pin data
// sheet: its two rows, A4 to A7 inside, off a breadboard's holes, a wire's end on each; its drawing, its chip turned 45 degrees,
// its Show inside. In the emulator: a sketch built by Arduino's own toolchain (test/fixtures/arduino-pro-mini), MCUSR as its
// bootloader leaves it, its analog inputs, its PWM; its watchdog's reset, which its bootloader never lets end, said, in
// Portuguese too. Its board: built by both toolchains' names, programmed through an adapter, over its bootloader's STK500.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './ui/core-hooks.js';
import { AVR_BOARDS } from '../core/avr-chips.js';
import { avrAssemble, avrMessage } from '../core/avr-asm.js';
import { watchdogCycles } from '../core/bench-sim-avr-watchdog.js';
import { AvrNode, CYCLE_PS, loadAvr8js, AVR_PRO_MINI_FIDELITY } from '../core/bench-sim-avr.js';
import { partFidelity } from '../core/bench-kinds.js';
import { partDef, partPins, onboardPoints } from '../core/circuit-parts.js';
import { partInfo } from '../core/circuit-part-info.js';
import { normalizeCircuit } from '../core/circuit.js';
import { circuitNets } from '../core/circuit-net.js';
import { shieldFits } from '../core/circuit-shields.js';
import { hasMcuChip, mcuWiring, mcuPoints, mcuInsideLines, MCU_CHIP, MCU_LANES } from '../core/board-chip-mcu.js';
import { routeWires, turnedBox } from '../core/board-chip-route.js';
import { mcuBoard, normalizeSystem } from '../core/bench-doc.js';
import { systemInputs, systemFromInputs, loadEngines, disposeSystem, systemReport, termCaption } from '../core/bench-run.js';
import { runSteps } from '../core/bench-stimulus.js';
import { MCU_USB, adapterNote, boardLines, matchBoards } from '../core/bench-usb.js';
import { mcuIdentifyHow } from '../core/identify-mcu.js';
import { BOOTLOADERS } from '../core/stk500.js';
import { Optiboot, simulatedPort } from '../core/stk500-sim.js';
import { readFirmware } from '../core/avr-firmware.js';
import { starterFiles } from '../core/processor-board.js';

await loadAvr8js();
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
const { programOverWebSerial } = await import('../web/js/bench-serial-program.js');
const { api } = await import('../web/js/api.js');
const { arduinoArt } = await import('../web/js/emulator-arduino.js');
const SKETCH = fs.readFileSync(new URL('./fixtures/arduino-pro-mini/serial.hex', import.meta.url), 'utf8');
const ID = 'arduino-pro-mini', D = partDef(ID), MS = 1e9;
const texts = (n) => n.messages().map((m) => m.text);
const node = (src, o = {}) => {
  const a = avrAssemble(src);
  assert.deepEqual([a.errors.map(avrMessage), a.warnings.map(avrMessage)], [[], []]);
  return new AvrNode({ board: ID, firmware: { name: 'p.hex', data: a.hex }, ...o });
};
// the schematic's headers, JP7 from its pin 12 (TXO) to its pin 1 and JP6 from its pin 1 (RAW) to its pin 12, and its chip's ports
const JP7 = ['D1', 'D0', 'RST', 'GND', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9'];
const JP6 = ['RAW', 'GND', 'RST', 'VCC', 'A3', 'A2', 'A1', 'A0', 'D13', 'D12', 'D11', 'D10'];
const PORTS = { D0: 'PD0', D1: 'PD1', D2: 'PD2', D3: 'PD3', D4: 'PD4', D5: 'PD5', D6: 'PD6', D7: 'PD7', D8: 'PB0', D9: 'PB1', D10: 'PB2', D11: 'PB3', D12: 'PB4', D13: 'PB5',
  A0: 'PC0', A1: 'PC1', A2: 'PC2', A3: 'PC3', A4: 'PC4', A5: 'PC5', A6: 'ADC6', A7: 'ADC7' };

test('#10121 the Pro Mini\'s pins: the schematic\'s ports, its headers\' order 0.6 inch apart; its supplies, RAW and RST not simulated', () => {
  assert.deepEqual(AVR_BOARDS[ID].pins, PORTS);
  const row = (dy) => D.pins.filter((p) => p.dy === dy).sort((a, b) => a.dx - b.dx).map((p) => [p.name, p.dx]);
  assert.deepEqual([row(0), row(-6)], [JP7, JP6].map((names) => names.map((n, i) => [n, i])));
  assert.deepEqual(D.pins.map((p) => p.n), Array.from({ length: 28 }, (_, i) => i + 1));
  const dirs = (d) => [...new Set(D.pins.filter((p) => p.dir === d).map((p) => p.name))].join(' ');
  assert.deepEqual([dirs('vcc'), dirs('gnd'), dirs('nc'), D.pins.find((p) => p.name === 'VCC').volts], ['VCC', 'GND', 'RST RAW', 5]);
  assert.deepEqual(D.pins.filter((p) => p.inputOnly).map((p) => p.name), ['A6', 'A7']);
  assert.deepEqual(D.bridges.map((b) => b.map((n) => D.pins[n - 1].name)), [['GND', 'GND'], ['RST', 'RST']]);
  assert.deepEqual([D.size, D.vio, shieldFits(partDef('mfs'), D)], [{ x0: -1.5, y0: -6.5, x1: 11.5, y1: 0.5 }, 5, false], '1.3 x 0.7 inch');
});

test('#10121 on a breadboard: a hole for each pin of its rows, none for A4 to A7, inside; a wire\'s end stays on one, turned too', () => {
  const bench = (rot = 0) => ({ parts: [{ id: 'BB1', type: 'breadboard-half', x: 0, y: 0 }, { id: 'A1', type: ID, x: 5, y: 8, rot }] });
  const m = normalizeCircuit(bench()), mini = partPins(m.parts[1]), nets = circuitNets(m);
  const holes = (q) => nets.at.get(`${q.x},${q.y}`)?.holes.length ?? 0;
  assert.deepEqual(mini.filter((q) => holes(q) === 1).map((q) => q.name), [...JP7, ...[...JP6].reverse()]);
  const inner = mini.filter((q) => q.onboard);
  assert.deepEqual(inner.map((q) => [q.name, q.x, q.y, holes(q)]), [['A4', 9.42, 3.19, 0], ['A5', 8.42, 3.19, 0], ['A6', 13.5, 3.19, 0], ['A7', 12.51, 3.19, 0]]);
  for (const rot of [0, 1, 2, 3]) {
    const p = partPins({ ...bench(rot).parts[1] }).find((q) => q.name === 'A5');
    const w = normalizeCircuit({ ...bench(rot), wires: [{ id: 'w1', points: [[p.x, p.y], [30, 20]] }] });
    assert.deepEqual(w.wires[0].points, [[p.x, p.y], [30, 20]], `turned ${rot}`);
    const n = circuitNets(w), net = n.nets[n.pinNet.get('A1.26')];
    assert.deepEqual([net.wires.length, net.pins.map((q) => q.name)], [1, ['A5']]);
  }
  // (a wire to the hole beside it is that hole's, never moved onto the pin)
  assert.deepEqual(normalizeCircuit({ ...bench(), wires: [{ id: 'w1', points: [[8, 3], [30, 20]] }] }).wires[0].points, [[8, 3], [30, 20]]);
  assert.ok([...onboardPoints(m).values()].every((g) => g === null));
});

test('#10121 its drawing: its size, a hole on every pin and on its serial header\'s six, its silkscreen\'s names, its LEDs, its chip turned', () => {
  const a = arduinoArt(mcuBoard(ID));
  assert.deepEqual([a.W, a.H, a.l, a.on], [312, 168, { x: 295, y: 38 }, { x: 105, y: 84 }]);
  for (const p of D.pins) { const { x, y } = a.at(p.name); assert.ok(x > 0 && x < 312 && y > 0 && y < 168, p.name); }
  assert.equal(a.art.match(/r="7"/g).length, 34);
  for (const s of ['ATmega328P', '16 MHz', 'Arduino Pro Mini', '>TXO<', '>RXI<', '>RAW<', '>VCC<', '>13<', '>2<', '>GRN<', '>BLK<', '>Reset<', 'rotate(-45 180 84)']) assert.ok(a.art.includes(s), s);
  assert.ok(!/>D\d|>A[4-7]</.test(a.art), 'no name its silkscreen has not');
});

test('#10121 its Show inside: its TQFP-32 turned, its pin 1 toward the serial header; each pin one chip pin\'s; no wire over another pin\'s hole', () => {
  const w = mcuWiring(D), on = (pin) => w.wires.filter((x) => x.pin === pin).map((x) => x.name), c = MCU_CHIP[ID].chip, r = turnedBox(c);
  assert.ok(hasMcuChip(D));
  assert.deepEqual([w.chip, w.pins.length, w.pins[0][0]], [{ device: 'ATMEGA328P', package: 'TQFP32' }, 32, 'PD3']);
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 12;
  assert.ok(near(w.pins[0][1], [r.x, 84]) && near(w.pins[8][1], [180, r.y + r.h]) && near(w.pins[16][1], [r.x + r.w, 84]) && near(w.pins[24][1], [180, r.y]), 'pins 1, 9, 17 and 25 at its left, bottom, right and top corners');
  for (const p of mcuBoard(ID).pins) assert.deepEqual(w.wires.filter((x) => x.name === p).map((x) => x.pin), [PORTS[p]], p);
  assert.deepEqual([on('PB5'), on('PC6'), on('PD0'), on('PD1'), on('AVCC')], [['D13', 'LED'], ['RST', 'RST button'], ['D0', 'JP1 RXI'], ['D1', 'JP1 TXO'], ['VCC']]);
  const pts = mcuPoints(D, w), paths = routeWires(r, w.wires.map((x, n) => ({ from: x.from, to: pts[n] })), MCU_LANES), over = [];
  w.wires.forEach((x, n) => { for (let i = 1; i < paths[n].length; i++) {
    const [[ax, ay], [bx, by]] = [paths[n][i - 1], paths[n][i]];
    for (const p of D.pins) { const px = 36 + p.dx * 24, py = 156 + p.dy * 24;
      if (p.name !== x.name && Math.min(ax, bx) < px + 3 && Math.max(ax, bx) > px - 3 && Math.min(ay, by) < py + 3 && Math.max(ay, by) > py - 3) over.push(`${x.pin} to ${x.name} over ${p.name}`); }
  } });
  assert.deepEqual(over, []);
  assert.match(mcuInsideLines({ parts: [{ id: 'A1', type: ID, label: 'mini' }] })[0], /^Inside mini \(Arduino Pro Mini\): ATMEGA328P TQFP32, its pins wired by the board: PD3 → D3; /);
});

test('#10121 a sketch of Arduino\'s own toolchain on the bench: MCUSR 1 (its bootloader keeps it), its eight analog inputs, a letter typed answered, its PWM, its LED', async () => {
  const system = normalizeSystem({ format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'mini', kind: 'mcu', board: ID, firmware: 'm/p.hex', interfaces: [] }], links: [] });
  const inputs = await systemInputs(system, { firmware: async () => SKETCH, netlist: () => null });
  await loadEngines(system);
  const run = systemFromInputs(system, inputs), go = async (end) => { while (run.sim.now < end) await runSteps(run, [], end, { deadline: performance.now() + 1000 }); };
  try {
    assert.deepEqual([[...run.terminals.keys()], termCaption('mini.usb', undefined, system)], [['mini.usb'], 'mini · Serial (USB) · 9600 8N1']);
    await go(100 * MS);
    run.terminals.get('mini.usb').send([...Buffer.from('HAL')]);
    await go(130 * MS);
    assert.match(systemReport(run).terminals['mini.usb'], /^Pro Mini 1\r\n(?:\d+ ){6}0 0 \r\nIBM$/);
    assert.deepEqual([run.sim.messages('error'), run.sim.messages('warning')], [[], []]);
  } finally { disposeSystem(run); }
  const n = new AvrNode({ board: ID, firmware: { name: 's.hex', data: SKETCH } }), w = [];
  ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7'].forEach((p, i) => n.setPin(`~${p}`, (i + 1) * 0.6));
  const sent = [];
  for (let k = MS; k <= 100 * MS; k += MS) w.push(...n.advanceTo(k));
  for (let i = 0; i < 8; i++) sent.push(n.adc.channelValues[i]);
  assert.deepEqual(sent.map((v) => Math.round(v * 10) / 10), [0.6, 1.2, 1.8, 2.4, 3, 3.6, 4.2, 4.8]);
  // (timer 1 in phase correct PWM: 2 x 100 x 64 of 2 x 255 x 64 cycles)
  const e = w.filter((x) => x.pin === 'D9').slice(-4), i = e.findIndex((x) => x.value === 1);
  assert.deepEqual([(e[i + 1].t - e[i].t) / CYCLE_PS, (e[i + 2].t - e[i].t) / CYCLE_PS], [12800, 32640]);
  assert.deepEqual([n.value('D13'), texts(n)], [1, []]);
});

test('#10121 a watchdog reset: its bootloader leaves the watchdog on, so its program does not start again; said once, in Portuguese too; a chip on its own does', () => {
  // (r20 MCUSR's; D2 high while the program runs; the watchdog on at 16 ms)
  const src = 'in r20, 0x34\n ldi r16, 4\n out 0x0A, r16\n out 0x0B, r16\n ldi r16, 0x08\n sts 0x60, r16\nh: rjmp h';
  const run = (o) => { const n = node(src, o), w = n.advanceTo(3000 * MS).filter((x) => x.pin === 'D2'); return { n, w, said: n.messages() }; };
  const { n, w, said } = run({});
  assert.deepEqual([w.map((x) => x.value), n.cpu.data[20], n.value('D2')], [[0, 1, null], 1, null], 'an output, on, then an input for ever; PORF at the power-on');
  assert.equal(Math.round(w[2].t / MS), 16);
  const TEXT = 'the watchdog reset the program (no wdr within 16 ms): the board\'s bootloader leaves the watchdog on at 16 ms, which resets it again before the program starts, until its power is cut; wdt_disable() does not help, the program never reaches it: on the real board, cut its power, then load a program that keeps to its watchdog';
  assert.deepEqual(said.map((m) => [m.kind, m.text]), [['warning', TEXT]]);
  assert.equal(t(`WARNING: Simulate Bench: mini: ${TEXT}`), 'WARNING: Simular a Bancada: mini: o watchdog reiniciou o programa (nenhum wdr em 16 ms): o bootloader da placa deixa o watchdog ligado a 16 ms, que a reinicia outra vez antes de o programa começar, até se lhe cortar a alimentação; wdt_disable() não ajuda, o programa nunca lá chega: na placa real, corte-lhe a alimentação e depois carregue um programa que cumpra o seu watchdog');
  assert.ok(run({ bootloader: false }).w.length > 4, 'no bootloader: its program again and again');
});

// Arduino's ATmegaBOOT_168_atmega328.hex, run on this engine as a chip's own program (2026-12-24): its cycles from a reset to its jump
// to the program with nothing on its serial port; it has no `wdr` and writes neither MCUSR nor WDTCSR
const BOOT = 22209788;
test('#10121 why: a program of ours as long as its bootloader in its place, run whole: after a watchdog reset it never ends, with wdt_disable() after it too', () => {
  // (113 x 256 x 256 x 3 cycles or so, no wdr; then the program: the watchdog off, r21 MCUSR's, D2 high, the watchdog on at 16 ms)
  const src = 'ldi r18, 113\na: ldi r19, 0\nb: ldi r20, 0\nc: dec r20\n brne c\n dec r19\n brne b\n dec r18\n brne a\n in r21, 0x34\n ldi r17, 0\n out 0x34, r17\n'
    + ' ldi r16, 0x18\n sts 0x60, r16\n sts 0x60, r17\n ldi r16, 4\n out 0x0A, r16\n out 0x0B, r16\n ldi r16, 0x08\n sts 0x60, r16\nh: rjmp h';
  const n = node(src, { bootloader: false }), w = n.advanceTo(6000 * MS).filter((x) => x.pin === 'D2' && x.value === 1);
  const cycles = w[0].t / 62500;
  assert.ok(cycles >= BOOT && cycles < BOOT * 1.01, `${cycles} cycles, as the bootloader's`);
  assert.ok(BOOT > watchdogCycles(0) * 86, 'more than 86 of its 16 ms');
  assert.deepEqual([w.length, n.value('D2')], [1, null], 'its program once in 6 s, at the power-on');
});

test('#10121 its notes, its tip, its starter: exact, each in Portuguese', () => {
  assert.deepEqual(partFidelity(D), [{ name: null, notes: AVR_PRO_MINI_FIDELITY }]);
  const info = partInfo(ID), tip = info.text ?? info;
  assert.match(JSON.stringify(tip), /It has no USB: its serial header, drawn, takes a USB-serial adapter\./);
  for (const s of AVR_PRO_MINI_FIDELITY.map((x) => x.text)) assert.notEqual(t(s), s);
  const s = starterFiles(ID, 'mini');
  assert.deepEqual([s.firmware, s.files.map((f) => f.path)], ['mini/build/blink.hex', ['mini/blink.asm']]);
  const n = node(s.files[0].text);
  assert.deepEqual([n.advanceTo(600 * MS).filter((c) => c.pin === 'D13').map((c) => c.value), texts(n)], [[0, 1, 0, 1], []]);
});

test('#10121 the real Pro Mini: no USB, its adapter said where it is programmed, in Portuguese too; loaded over Web Serial at its bootloader\'s 57600 baud', async () => {
  const NOTE = 'the Arduino Pro Mini has no USB: its programs go in through a USB-serial adapter on its serial header, the adapter\'s DTR joined to its DTR; an adapter does not say which board is on it: it is taken for the project\'s';
  const mini = { id: 'mini', kind: 'mcu', board: ID };
  assert.deepEqual([adapterNote(mini), adapterNote({ board: 'arduino-nano' }), adapterNote({ board: 'bluepill' }), mcuIdentifyHow(ID)], [NOTE, null, null, 'reset']);
  assert.deepEqual(MCU_USB[ID].map((u) => `${u.vendor}:${u.product}`), ['0403:6001', '1a86:7523']);
  const none = matchBoards({ nodes: [mini] }, []).nodes[0].message;
  assert.equal(none, `mini: no USB-serial adapter connected for it (USB 0403:6001 or 1a86:7523); ${NOTE}`);
  const PT = 'o Arduino Pro Mini não tem USB: os seus programas entram por um adaptador USB-série no seu conector série, com o DTR do adaptador ligado ao seu DTR; um adaptador não diz que placa está nele: toma-se pela do projeto';
  assert.equal(t(none), `mini: nenhum adaptador USB-série ligado para ele (USB 0403:6001 ou 1a86:7523); ${PT}`);
  assert.equal(t(`NOTE: mini: ${NOTE}.`), `NOTE: mini: ${PT}.`);
  // (what is found is an adapter, one, several, or another than its own: never a Pro Mini)
  const ft = (serial) => ({ vendor: '0403', product: '6001', serial, name: null, port: null }), of = (devices, usb) => matchBoards({ nodes: [{ ...mini, usb }] }, devices);
  const said1 = [boardLines(of([ft('A1')]), [ft('A1')]).at(-1).trim(), ...[of([ft('A1'), ft('A2')]), of([ft('A1')], { serial: 'B7' }), of([ft('A1'), ft('A2')], { serial: 'B7' })].map((m) => m.nodes[0].message)];
  assert.deepEqual(said1, ['mini: a USB-serial adapter, USB 0403:6001, serial A1',
    'mini: 2 connected USB-serial adapters could be its (USB 0403:6001, serial A1; USB 0403:6001, serial A2): give it its adapter\'s serial number',
    'mini: its adapter (serial B7) is not connected; another USB-serial adapter is (USB 0403:6001, serial A1): use it if its board is on it',
    'mini: its adapter (serial B7) is not connected; 2 other USB-serial adapters are (USB 0403:6001, serial A1; USB 0403:6001, serial A2): use the one its board is on']);
  assert.deepEqual(said1.map((x) => t(x)), ['mini: um adaptador USB-série, USB 0403:6001, número de série A1',
    'mini: 2 adaptadores USB-série ligados podem ser o seu (USB 0403:6001, número de série A1; USB 0403:6001, número de série A2): dê-lhe o número de série do seu adaptador',
    'mini: o seu adaptador (número de série B7) não está ligado; está outro adaptador USB-série (USB 0403:6001, número de série A1): use-o se a sua placa estiver nele',
    'mini: o seu adaptador (número de série B7) não está ligado; estão 2 outros adaptadores USB-série (USB 0403:6001, número de série A1; USB 0403:6001, número de série A2): use aquele em que está a sua placa']);
  assert.deepEqual(BOOTLOADERS[ID], { baud: 57600, chip: 'ATmega328P', signature: [0x1e, 0x95, 0x0f], page: 128, flash: 30720 });
  const boot = new Optiboot({ baud: 57600 }), port = simulatedPort(boot, { usbVendorId: 0x0403, usbProductId: 0x6001 }), said = [], read = api.readFile;
  api.readFile = async () => SKETCH;
  try {
    assert.equal(await programOverWebSerial({ project: 'p', node: mini, image: 'm/p.hex', log: (l, c) => said.push([l, c]), nav: { serial: { requestPort: async () => port } } }), true);
  } finally { api.readFile = read; }
  const fw = readFirmware('p.hex', SKETCH), pages = Math.ceil(fw.size / 128);
  assert.deepEqual(said.map(([l]) => l), [`NOTE: mini: ${NOTE}.`, `mini: loading m/p.hex (${fw.size} bytes) on USB 0403:6001 through its bootloader (STK500, 57600 baud, Web Serial).`,
    `mini: ${pages} page(s) written.`, `mini: ${pages} page(s) verified.`, `mini: programmed (${fw.size} bytes, ${pages} page(s) of 128, verified); its program runs.`]);
  assert.equal(port.opens[0].baudRate, 57600);
});
