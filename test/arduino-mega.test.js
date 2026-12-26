// The Arduino Mega 2560 (#10121). Its part against the board's own documents: its headers' places from the board's dimensions,
// each pin's port from its schematic (A000067), its chip's TQFP-100 from the data sheet (DS40002211A, figure 1-1); its
// drawing, its Show inside, the Uno's shield on it. In the emulator, from programs of Silinx's assembler: a call past 128 KB
// and its three-byte return address, a table past 64 KB read by elpm, its four USARTs, its SDA and SCL pulled up by the
// board, INT0's edge waking it, its watchdog's reset with its bootloader's time, its timers' outputs, its ADC's channel 15
// and a difference, the external memory said; its registers' vectors and addresses against avr-libc's; its starter's LED.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { AVR_CHIPS, AVR_BOARDS, avrBoard, avrConfig } from '../core/avr-chips.js';
import { REGISTERS, VECTORS, MEMORY } from '../core/avr-m2560.js';
import { avrAssemble, avrNames, avrMessage } from '../core/avr-asm.js';
import { AvrNode, CYCLE_PS, loadAvr8js, AVR2560_FIDELITY, AVR_FIDELITY } from '../core/bench-sim-avr.js';
import { partFidelity, systemFidelity } from '../core/bench-kinds.js';
import { partDef, partPins } from '../core/circuit-parts.js';
import { normalizeCircuit } from '../core/circuit.js';
import { checkCircuit } from '../core/circuit-check.js';
import { partInfo } from '../core/circuit-part-info.js';
import { shieldFits } from '../core/circuit-shields.js';
import { hasMcuChip, mcuWiring, mcuPoints, MCU_CHIP, MCU_LANES } from '../core/board-chip-mcu.js';
import { routeWires } from '../core/board-chip-route.js';
import { mcuBoard, normalizeSystem } from '../core/bench-doc.js';
import { systemInputs, systemFromInputs, loadEngines, disposeSystem } from '../core/bench-run.js';
import { runSteps } from '../core/bench-stimulus.js';
import { engineOf } from '../core/bench-contract.js';
import { MCU_USB } from '../core/bench-usb.js';
import { templatesOf } from '../core/source-templates.js';
import { checkAsm } from '../core/asm-check.js';
import { starterFiles, examplesFit } from '../core/processor-board.js';

const lib = await loadAvr8js(), names = await avrNames('ATmega2560');
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
const { programOverWebSerial } = await import('../web/js/bench-serial-program.js');
const { arduinoArt } = await import('../web/js/emulator-arduino.js');
const D = partDef('arduino-mega'), at = (name) => { const q = D.pins.find((p) => p.name === name); return [q.dx, q.dy]; };
const node = (src, o = {}) => {
  const a = avrAssemble(src, { file: 'p.asm', names });
  assert.deepEqual([a.errors.map(avrMessage), a.warnings.map(avrMessage)], [[], []]);
  return new AvrNode({ board: 'arduino-mega', firmware: { name: 'p.hex', data: a.hex }, ...o });
};
const cycles = (n) => n * CYCLE_PS;
const data = (name) => REGISTERS[name] + (REGISTERS[name] < 0x40 ? 0x20 : 0);
const STACK = 'ldi r16, high(RAMEND)\n out SPH, r16\n ldi r16, low(RAMEND)\n out SPL, r16\n';

// the schematic's pins: each port's bits 0 to 7, the header pin of each ('-': none)
const SCHEMATIC = { A: 'D22 D23 D24 D25 D26 D27 D28 D29', B: 'D53 D52 D51 D50 D10 D11 D12 D13', C: 'D37 D36 D35 D34 D33 D32 D31 D30', D: 'D21 D20 D19 D18 - - - D38',
  E: 'D0 D1 - D5 D2 D3 - -', F: 'A0 A1 A2 A3 A4 A5 A6 A7', G: 'D41 D40 D39 - - D4', H: 'D17 D16 - D6 D7 D8 D9 -', J: 'D15 D14 - - - - - -', K: 'A8 A9 A10 A11 A12 A13 A14 A15', L: 'D49 D48 D47 D46 D45 D44 D43 D42' };

test('#10121 its header pins: the schematic\'s ports; its headers where the board has them; its Wire, its supplies joined', () => {
  const want = Object.fromEntries(Object.entries(SCHEMATIC).flatMap(([k, l]) => l.split(' ').map((n, i) => [n, `P${k}${i}`])).filter(([n]) => n !== '-'));
  assert.deepEqual(AVR_BOARDS['arduino-mega'].pins, want);
  assert.equal(Object.keys(want).length, 70);
  // (inches from the board's left edge, 0.1 a pitch: D7 1.8, D14 2.7, A0 2.0, A8 2.9, D22 3.7, D23 3.8; from its top: 0.1, 2.0, 0.2)
  const inch = (name) => at(name).map((v, i) => Math.round(((i ? 0.1 : 0.7) + v / 10) * 100) / 100);
  assert.deepEqual(['D7', 'D0', 'D14', 'D21', 'VIN', 'A0', 'A7', 'A8', 'A15', 'D22', 'D23', 'D52', 'D53'].map(inch),
    [[1.8, 0.1], [2.5, 0.1], [2.7, 0.1], [3.4, 0.1], [1.8, 2], [2, 2], [2.7, 2], [2.9, 2], [3.6, 2], [3.7, 0.2], [3.8, 0.2], [3.7, 1.7], [3.8, 1.7]]);
  assert.equal(D.pins.length, 85);
  assert.equal(new Set(D.pins.map((p) => `${p.dx},${p.dy}`)).size, 85, 'no two pins in one place');
  // (each pair a pin and its header's first: 5 GND, 3 5V)
  const of = (b) => b.map((n) => D.pins.find((p) => p.n === n).name).sort().join(' ');
  const count = (name) => D.pins.filter((p) => p.name === name).length;
  assert.deepEqual([count('GND'), count('5V')], [5, 3]);
  assert.deepEqual(D.bridges.map(of).sort(), ['5V 5V', '5V 5V', 'D20 SDA', 'D21 SCL', 'GND GND', 'GND GND', 'GND GND', 'GND GND']);
  assert.deepEqual([D.size, D.vio], [{ x0: -7, y0: -1, x1: 33, y1: 20 }, 5]);
  assert.match(partInfo('arduino-mega').text ?? partInfo('arduino-mega').about ?? JSON.stringify(partInfo('arduino-mega')), /pulls up with 10 kΩ/);
});

test('#10121 the Uno\'s shield fits it, each of its pins on the Mega\'s pin of the same name', () => {
  const s = partDef('mfs'), uno = partDef('arduino-uno');
  assert.deepEqual([shieldFits(s, D), shieldFits(s, uno), shieldFits(s, partDef('arduino-nano'))], [true, true, false]);
  for (const q of s.pins) assert.ok(D.pins.some((p) => p.name === q.name && p.dx === q.dx && p.dy === q.dy), q.name);
});

test('#10121 its drawing: 4 by 2.1 inches, six holes, a pad on every pin, its LED L on the board', () => {
  const a = arduinoArt(mcuBoard('arduino-mega'));
  assert.deepEqual([a.W, a.H], [720, 378]);
  for (const p of D.pins) { const { x, y } = a.at(p.name); assert.ok(x > 0 && x < 720 && y > 0 && y < 378, p.name); }
  // (85 pins and the power header's first, not connected)
  assert.equal(a.art.match(/width="6" height="6"/g).length, 86);
  for (const [x, y] of [[99, 360], [108, 18], [468, 324], [468, 126], [639, 18], [684, 360]]) assert.ok(a.art.includes(`cx="${x}" cy="${y}"`), `a hole at ${x}, ${y}`);
  for (const s of ['ATmega2560', '16 MHz', 'MEGA', '16U2', 'COMMUNICATION', '>22<', '>53<', '>A15<']) assert.ok(a.art.includes(s), s);
  assert.deepEqual([a.l, a.on], [{ x: 198, y: 79 }, { x: 540, y: 117 }]);
});

test('#10121 Show inside: its TQFP-100, the data sheet\'s pins; each header pin one chip pin\'s; no wire over another pin\'s pad', () => {
  const w = mcuWiring(D), on = (pin) => w.wires.filter((x) => x.pin === pin).map((x) => x.name);
  assert.ok(hasMcuChip(D));
  assert.deepEqual([w.chip, w.pins.length], [{ device: 'ATMEGA2560', package: 'TQFP100' }, 100]);
  for (const [n, name] of Object.entries({ 1: 'PG5', 2: 'PE0', 10: 'VCC', 26: 'PB7', 30: 'RESET', 33: 'XTAL2', 34: 'XTAL1', 43: 'PD0', 50: 'PD7', 51: 'PG0', 70: 'PG2', 71: 'PA7', 78: 'PA0', 82: 'PK7', 97: 'PF0', 98: 'AREF', 100: 'AVCC' })) assert.equal(w.pins[n - 1][0], name, `pin ${n}`);
  for (const p of mcuBoard('arduino-mega').pins) assert.equal(w.wires.filter((x) => x.name === p).length, 1, p);
  assert.deepEqual([on('PB7'), on('PE0'), on('PE1'), on('PD0'), on('PD1'), on('RESET')], [['D13', 'L'], ['D0', '16U2 TX'], ['D1', '16U2 RX'], ['D21', 'SCL'], ['D20', 'SDA'], ['RESET', 'RESET button']]);
  const r = MCU_CHIP['arduino-mega'].chip, pts = mcuPoints(D, w), paths = routeWires(r, w.wires.map((x, n) => ({ from: x.from, to: pts[n] })), MCU_LANES);
  const pads = D.pins.map((p) => [p.name, 126 + p.dx * 18, 18 + p.dy * 18]);
  const over = [];
  w.wires.forEach((x, n) => { for (let i = 1; i < paths[n].length; i++) {
    const [[ax, ay], [bx, by]] = [paths[n][i - 1], paths[n][i]];
    for (const [name, px, py] of pads) if (name !== x.name
      && Math.min(ax, bx) < px + 3 && Math.max(ax, bx) > px - 3 && Math.min(ay, by) < py + 3 && Math.max(ay, by) > py - 3) over.push(`${x.pin} to ${x.name} over ${name}`);
  } });
  assert.deepEqual(over, []);
});

test('#10121 the ATmega2560\'s description against avr-libc\'s names: its memories, every interrupt\'s vector, every peripheral\'s registers', () => {
  const c = AVR_CHIPS.atmega2560, V = (n) => VECTORS[`${n}addr`];
  assert.deepEqual([c.flash - 1, c.ramStart, c.ramStart + c.ram - 1, c.eeprom - 1, c.retBytes], [MEMORY.FLASHEND, MEMORY.RAMSTART, MEMORY.RAMEND, MEMORY.E2END, 3]);
  c.timers.forEach((t, n) => {
    const k = avrConfig(lib, t);
    assert.deepEqual([k.compAInterrupt, k.compBInterrupt, k.ovfInterrupt], [V(`TIMER${n}_COMPA`), V(`TIMER${n}_COMPB`), V(`TIMER${n}_OVF`)], `timer ${n}`);
    assert.deepEqual([k.TCCRA, k.TCCRB, k.TIMSK], [data(`TCCR${n}A`), data(`TCCR${n}B`), data(`TIMSK${n}`)], `timer ${n}`);
    if (n % 2 || n === 4) assert.deepEqual([k.compCInterrupt, k.captureInterrupt, k.OCRC, k.ICR], [V(`TIMER${n}_COMPC`), V(`TIMER${n}_CAPT`), data(`OCR${n}CL`), data(`ICR${n}L`)], `timer ${n}`);
  });
  c.usarts.forEach((u, n) => { const k = avrConfig(lib, u); assert.deepEqual([k.rxCompleteInterrupt, k.dataRegisterEmptyInterrupt, k.txCompleteInterrupt, k.UCSRA, k.UDR], [V(`USART${n}_RX`), V(`USART${n}_UDRE`), V(`USART${n}_TX`), data(`UCSR${n}A`), data(`UDR${n}`)], `USART${n}`); });
  assert.deepEqual([avrConfig(lib, c.spi).spiInterrupt, avrConfig(lib, c.twi).twiInterrupt, avrConfig(lib, c.adc).adcInterrupt, c.eepromAt.eepromReadyInterrupt, c.wdt], [V('SPI_STC'), V('TWI'), V('ADC'), V('EE_READY'), V('WDT')]);
  assert.deepEqual(c.extInts.map((i) => i.vector), [4, 5, 6, 7].map((n) => V(`INT${n}`)));
  assert.deepEqual(c.ports.map((k) => avrConfig(lib, { config: `port${k}Config` }).PORT), c.ports.map((k) => data(`PORT${k}`)));
});

test('#10121 a call past 128 KB: three bytes on the stack, back where it was; EICALL through EIND', () => {
  const n = node(`${STACK} call far\n ldi r20, 0x11\n ldi r30, low(far2)\n ldi r31, high(far2)\n ldi r16, 1\n out EIND, r16\n eicall\n ldi r21, 0x22\n stop: rjmp stop
    .org 0x10100\n far: in r17, SPL\n ret\n far2: ldi r22, 0x33\n ret`);
  n.advanceTo(cycles(80));
  const r = n.registers();
  assert.deepEqual([r.r17, r.r20, r.r21, r.r22, r.SP, n.messages()], [(MEMORY.RAMEND - 3) & 0xff, 0x11, 0x22, 0x33, MEMORY.RAMEND, []]);
});

test('#10121 a table past 64 KB: RAMPZ and elpm Z+', () => {
  const n = node(`ldi r16, 1\n out RAMPZ, r16\n ldi r30, 0\n ldi r31, 0\n elpm r20, Z+\n elpm r21, Z\n stop: rjmp stop\n .org 0x8000\n .db 0x5a, 0xa5`);
  n.advanceTo(cycles(30));
  assert.deepEqual([n.registers().r20, n.registers().r21, n.messages()], [0x5a, 0xa5, []]);
});

test('#10121 its four USARTs, each on its TX pin; a byte in on each RX', () => {
  for (const [u, tx, rx] of [[0, 'D1', 'D0'], [1, 'D18', 'D19'], [2, 'D16', 'D17'], [3, 'D14', 'D15']]) {
    const n = node(`ldi r16, 0x18\n sts UCSR${u}B, r16\n ldi r16, 0x55\n sts UDR${u}, r16\n stop: rjmp stop`);
    n.setPin(rx, 1);
    const out = n.advanceTo(cycles(400)).filter((c) => c.pin === tx);
    assert.deepEqual(out.slice(1).map((c) => c.value), [0, 1, 0, 1, 0, 1, 0, 1, 0, 1], tx);
    n.setPin(rx, 0);
    n.advanceTo(cycles(400 + 16 * 5)); n.setPin(rx, 1);
    n.advanceTo(cycles(700));
    assert.deepEqual([n.cpu.readData(data(`UDR${u}`)), n.messages()], [0xf0, []], rx);
  }
});

test('#10121 SDA and SCL pulled up by the board: 1 with nothing wired, a circuit\'s 0 wins, an output the program\'s; the Uno\'s float', () => {
  const src = 'loop: in r20, PIND\n rjmp loop', n = node(src);
  n.advanceTo(cycles(20));
  assert.deepEqual([n.value('D20'), n.value('D21'), n.value('D19'), n.pulled('D20'), n.pulled('D21'), n.pulled('D19'), n.registers().r20 & 7], [1, 1, null, true, true, false, 3]);
  n.setPin('D20', 0);
  n.advanceTo(cycles(40));
  assert.equal(n.registers().r20 & 3, 1, 'SDA (PD1) held at 0');
  n.setPin('D20', null);
  n.advanceTo(cycles(60));
  assert.equal(n.registers().r20 & 3, 3, 'let go: 1 again');
  const o = node('sbi DDRD, 1\n stop: rjmp stop');
  o.advanceTo(cycles(20));
  assert.deepEqual([o.value('D20'), o.pulled('D20')], [0, false]);
  assert.deepEqual([[...avrBoard('arduino-mega').pullUps], [...avrBoard('arduino-uno').pullUps]], [['D20', 'D21'], []]);
});

test('#10121 an I²C display on D21 and D20 with no pull-up of its own: no warning, its bytes acknowledged and its pixels lit; on an Uno the warning', async () => {
  // (the TWI at 100 kHz: START, then each byte once the one before is sent; STOP)
  const send = (bytes) => ['ldi r16, 0xa4\n sts TWCR, r16\n rcall w', ...bytes.map((b) => `ldi r16, ${b}\n sts TWDR, r16\n ldi r16, 0x84\n sts TWCR, r16\n rcall w`), 'ldi r16, 0x94\n sts TWCR, r16'].join('\n ');
  const src = `${STACK} ldi r16, 72\n sts TWBR, r16\n ${send([0x78, 0x00, 0x8d, 0x14, 0xaf])}\n s: lds r17, TWCR\n sbrc r17, 4\n rjmp s\n ${send([0x78, 0x40, 0xff, 0x81])}\n stop: rjmp stop
    w: lds r17, TWCR\n sbrs r17, 7\n rjmp w\n lds r20, TWSR\n ret`;
  const bench = (type, sda, scl) => {
    const all = [{ id: 'A1', type, x: 0, y: 0, label: 'm', firmware: 'm/p.hex' }, { id: 'OLED1', type: 'oled-ssd1306', x: 60, y: 0 }];
    const xy = (id, name) => { const p = all.find((x) => x.id === id), q = partPins(p).find((k) => k.name === name); return [q.x, q.y]; };
    const wires = [['5V', 'VCC'], ['GND', 'GND'], [scl, 'SCL'], [sda, 'SDA']].map(([a, b], k) => ({ id: `w${k}`, points: [xy('A1', a), xy('OLED1', b)] }));
    return normalizeCircuit({ name: 'b', parts: all, wires });
  };
  const m = bench('arduino-mega', 'D20', 'D21'), pull = (c) => checkCircuit(c).map((x) => x.message).filter((x) => /pull-up/.test(x));
  assert.deepEqual([pull(m), pull(bench('arduino-uno', 'A4', 'A5')).length], [[], 2]);
  assert.deepEqual(D.pulls.map((u) => [D.pins.find((p) => p.n === u.pin).name, u.value]), [['SCL', '1'], ['SDA', '1']]);
  const system = normalizeSystem({ format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'm', kind: 'mcu', board: 'arduino-mega', firmware: 'm/p.hex', interfaces: [] }, { id: 'bench', kind: 'circuit', circuit: 'b.circ.json', interfaces: [] }], links: [] });
  const inputs = await systemInputs(system, { firmware: async () => avrAssemble(src, { names }).hex, circuit: async () => JSON.stringify(m), netlist: () => null });
  await loadEngines(system);
  const run = systemFromInputs(system, inputs);
  try {
    while (run.sim.now < 3e9) await runSteps(run, [], 3e9, { deadline: performance.now() + 1000 });
    const o = engineOf(run.sim.nodes.get('bench')).oleds().OLED1;
    assert.deepEqual([run.sim.messages('error'), run.sim.messages('warning'), o.on, o.lit], [[], [], true, 10]);
  } finally { disposeSystem(run); }
});

test('#10121 asleep in power-down: an edge on D21 (INT0) wakes it, one on D2 (INT4) does not and is said', () => {
  const src = (n, isc) => `rjmp main\n .org INT${n}addr\n rjmp isr\n .org 0x80\n main: ${STACK} ldi r16, ${isc}\n sts EICR${n < 4 ? 'A' : 'B'}, r16\n sbi EIMSK, ${n}\n sei\n ldi r16, 5\n out SMCR, r16\n sleep\n stop: rjmp stop\n isr: ldi r20, 1\n reti`;
  const wake = (n, pin) => { const k = node(src(n, 2)); k.setPin(pin, 1); k.advanceTo(cycles(1000)); k.setPin(pin, 0); k.advanceTo(cycles(1100)); k.setPin(pin, 1); k.advanceTo(cycles(60000)); return [k.registers().r20, k.messages().map((m) => m.text)]; };
  assert.deepEqual(wake(0, 'D21'), [1, []]);
  assert.deepEqual(wake(4, 'D2'), [0, ['D2 (INT4): an edge does not wake the ATmega2560 from power-down (its datasheet: on INT4 to INT7 only a low level, on INT0 to INT3 an edge too, or a pin change interrupt)']]);
});

test('#10121 its watchdog\'s reset: its program again once the bootloader\'s 13,421,797 cycles are over, MCUSR and the watchdog at 0', () => {
  const n = node('sbi DDRB, 7\n sbi PORTB, 7\n in r20, MCUSR\n ldi r16, 0x18\n sts WDTCSR, r16\n ldi r16, 8\n sts WDTCSR, r16\n stop: rjmp stop');
  const d13 = [...n.advanceTo(cycles(16e6 / 4)), ...n.advanceTo(cycles(16e6))].filter((c) => c.pin === 'D13').map((c) => [Math.round(c.t / CYCLE_PS), c.value]);
  // (an output at 0, 1, an input at the time-out, then an output again: 16 ms, then 65 ms and the bootloader)
  const off = d13.find(([t, v]) => t > 1000 && v !== 1), on = d13.find(([t, v]) => t > off[0] && v === 1);
  assert.ok(Math.abs(off[0] - 16e6 * 0.016) < 200, `off at ${off[0]}`);
  const delay = on[0] - off[0] - 13421797;
  assert.ok(delay > 16e6 * 0.064 && delay < 16e6 * 0.067, `the reset's own delay ${delay} cycles`);
  assert.equal(n.registers().r20, 0);
  assert.deepEqual(n.messages().map((m) => m.text), ['the watchdog reset the program (no wdr within 16 ms): it starts again, the watchdog off and MCUSR 0, as the board\'s bootloader leaves them (said once)']);
});

test('#10121 its timers\' outputs on their pins: a fast PWM of each compare output, its duty', () => {
  // (8 bits, no prescaler, OCR 63: 64 of 256 cycles high)
  const PWM = [['D13', 0, 'A', 'B', 7], ['D4', 0, 'B', 'G', 5], ['D11', 1, 'A', 'B', 5], ['D12', 1, 'B', 'B', 6], ['D10', 2, 'A', 'B', 4], ['D9', 2, 'B', 'H', 6], ['D5', 3, 'A', 'E', 3], ['D2', 3, 'B', 'E', 4],
    ['D3', 3, 'C', 'E', 5], ['D6', 4, 'A', 'H', 3], ['D7', 4, 'B', 'H', 4], ['D8', 4, 'C', 'H', 5], ['D46', 5, 'A', 'L', 3], ['D45', 5, 'B', 'L', 4], ['D44', 5, 'C', 'L', 5]];
  for (const [pin, t, x, port, bit] of PWM) {
    const wide = t !== 0 && t !== 2, com = 0x80 >> 2 * 'ABC'.indexOf(x);
    const n = node(`ldi r16, ${1 << bit}\n sts ${data(`DDR${port}`)}, r16\n ldi r16, 0\n${wide ? ` sts OCR${t}${x}H, r16\n` : ''} ldi r16, 63\n sts ${data(`OCR${t}${x}${wide ? 'L' : ''}`)}, r16
      ldi r16, ${com | (wide ? 1 : 3)}\n sts ${data(`TCCR${t}A`)}, r16\n ldi r16, ${wide ? 9 : 1}\n sts ${data(`TCCR${t}B`)}, r16\n stop: rjmp stop`);
    const e = n.advanceTo(cycles(2000)).filter((c) => c.pin === pin).map((c) => [c.t / CYCLE_PS, c.value]);
    const up = e.filter(([, v]) => v === 1).map(([c]) => c), [a, b] = up.slice(-2);
    assert.deepEqual([e.find(([c, v]) => c > a && v === 0)[0] - a, b - a], [64, 256], pin);
  }
});

test('#10121 its ADC: channel 15 (MUX5), a difference with its gain, its 2.56 V reference', () => {
  const read = (admux, b) => { const n = node(`ldi r16, ${admux}\n sts ADMUX, r16\n ldi r16, ${b}\n sts ADCSRB, r16\n ldi r16, 0xc7\n sts ADCSRA, r16\n w: lds r17, ADCSRA\n sbrc r17, 6\n rjmp w\n lds r20, ADCL\n lds r21, ADCH\n stop: rjmp stop`);
    n.setPin('~A15', 1.25); n.setPin('~A0', 0.1); n.setPin('~A1', 0.2); n.advanceTo(cycles(8000)); assert.deepEqual(n.messages(), []); const r = n.registers(); return r.r20 | r.r21 << 8; };
  assert.equal(read(0x47, 0x08), 256, 'A15 at 1.25 V of 5 V');
  assert.equal(read(0xc7, 0x08), 500, 'of 2.56 V');
  // (MUX 001001: ADC1 − ADC0, gain 10: 0.1 V x 10 of 5 V, 512 codes a full scale)
  assert.equal(read(0x49, 0), 102);
});

test('#10121 the external memory interface said once; the notes of its chip, the Uno\'s of its own', () => {
  const n = node('ldi r16, 0x80\n sts XMCRA, r16\n sts XMCRA, r16\n stop: rjmp stop');
  n.advanceTo(cycles(20));
  assert.deepEqual(n.messages().map((m) => [m.kind, m.text]), [['warning', 'the external memory interface (XMCRA\'s SRE) is not simulated: its addresses past the RAM hold nothing']]);
  assert.deepEqual(partFidelity(D), [{ name: null, notes: AVR2560_FIDELITY }]);
  assert.deepEqual(partFidelity(partDef('arduino-uno')), [{ name: null, notes: AVR_FIDELITY }]);
  assert.deepEqual(systemFidelity({ nodes: [{ id: 'm', kind: 'mcu', board: 'arduino-mega' }, { id: 'u', kind: 'mcu', board: 'arduino-uno' }] }), { m: AVR2560_FIDELITY, u: AVR_FIDELITY });
});

test('#10121 its assembly: its own include, registers and instructions; an Uno\'s refuses them; its starter\'s LED (PB7) and its templates', () => {
  const src = '.include "m2560def.inc"\n ldi r16, 1\n sts UDR3, r16\n eijmp\n';
  return (async () => {
    assert.deepEqual(await checkAsm(src, 'mega/x.asm', 'avr', 'ATmega2560'), []);
    assert.deepEqual(avrAssemble(src, { names }).errors, []);
    // (a port's bit by both its names, as avr-libc's portpins.h)
    assert.deepEqual(Object.entries(SCHEMATIC).flatMap(([k]) => (k === 'G' ? [0, 5] : [0, 7]).map((n) => [names.BITS[`P${k}${n}`], names.BITS[`PORT${k}${n}`]])).filter(([a, b]) => a == null || a !== b), []);
    assert.equal(avrAssemble(src).errors.length, 3, 'on an ATmega328P: its include, UDR3, eijmp');
    const s = starterFiles('arduino-mega', 'mega');
    assert.deepEqual([s.firmware, s.files.map((f) => f.path)], ['mega/build/blink.hex', ['mega/blink.asm']]);
    assert.match(s.files[0].text, /an ATmega2560 at 16 MHz\): its LED L \(D13, PB7\)/);
    const n = node(s.files[0].text), d13 = n.advanceTo(cycles(16e6 * 0.6)).filter((c) => c.pin === 'D13').map((c) => c.value);
    assert.deepEqual([d13, n.messages()], [[0, 1, 0, 1], []]);
    const asm = templatesOf('mega/x.asm', 'avr', 'ATmega2560')[0].text;
    assert.ok(/m2560def\.inc/.test(asm) && /sbi DDRB, DDB7 +; PB7 \(D13/.test(asm) && !/PB5|DDB5/.test(asm), asm);
    assert.ok(/m328Pdef\.inc/.test(templatesOf('uno/x.asm', 'avr', 'ATmega328P')[0].text));
    assert.match(templatesOf('mega/m.c', 'avr', 'ATmega2560')[0].text, /DDB7[\s\S]*PORTB7/);
    assert.deepEqual([examplesFit('arduino-uno', 'arduino-mega'), examplesFit('arduino-mega', 'arduino-uno')], [true, false]);
  })();
});

test('#10121 an Uno changed for a Mega 2560: what happened to its firmware, in Portuguese', () => {
  assert.equal(t("mega: its firmware mega/build/blink.hex was the ATmega328P's: its next Build, or its next run, makes the ATmega2560's", 'pt'), 'mega: o seu firmware mega/build/blink.hex era do ATmega328P: o próximo Construir, ou a próxima execução, faz o do ATmega2560');
  assert.equal(t('WARNING: uno: its program uno/given.hex was built for the ATmega2560: build it again for the ATmega328P'), 'WARNING: uno: o seu programa uno/given.hex foi construído para o ATmega2560: construa-o de novo para o ATmega328P');
});

test('#10121 the real board: Arduino\'s USB ids; Web Serial says it is the local server\'s to program', async () => {
  // (boards.txt: mega.vid / mega.pid)
  assert.deepEqual(MCU_USB['arduino-mega'].map((u) => `${u.vendor}:${u.product}`), ['2341:0010', '2341:0042', '2a03:0010', '2a03:0042', '2341:0210', '2341:0242', '1a86:7523']);
  const said = [];
  assert.equal(await programOverWebSerial({ project: 'p', node: { id: 'mega', board: 'arduino-mega' }, image: 'x.hex', log: (l, c) => said.push([l, c]), nav: {} }), false);
  assert.deepEqual(said, [['ERROR: mega: Silinx loads a firmware over Web Serial on an Arduino Uno, Nano or Pro Mini: an Arduino Mega 2560 is programmed by the local server, with arduino-cli', 'err']]);
});
