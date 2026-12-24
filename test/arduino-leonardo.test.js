// The Arduino Leonardo (#10121). Its part against the board's own documents: its headers' places, each pin's port from its
// schematic (A000057), its ICSP header, its chip's TQFP-44 from the data sheet (Atmel-7766J, figure 1-1); its drawing, its Show
// inside. In the emulator: a sketch built by Arduino's own toolchain (test/fixtures/arduino-leonardo) read by the computer on its
// USB, typed to, its watchdog's reset; its twelve analog channels, its seven PWM pins; its fast timer 4 against the data
// sheet's figures, dead times and fault too; what its USB says of a wrong clock and of a refused request; its registers' vectors
// and addresses against avr-libc's; its bench's terminal; its starter's LED.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './ui/core-hooks.js';
import { AVR_CHIPS, AVR_BOARDS, avrConfig } from '../core/avr-chips.js';
import { REGISTERS, VECTORS, MEMORY } from '../core/avr-m32u4.js';
import { avrAssemble, avrNames, avrMessage } from '../core/avr-asm.js';
import { AvrNode, CYCLE_PS, loadAvr8js, AVR32U4_FIDELITY } from '../core/bench-sim-avr.js';
import { partFidelity } from '../core/bench-kinds.js';
import { partDef } from '../core/circuit-parts.js';
import { partInfo } from '../core/circuit-part-info.js';
import { shieldFits } from '../core/circuit-shields.js';
import { hasMcuChip, mcuWiring, mcuPoints, MCU_CHIP, MCU_LANES } from '../core/board-chip-mcu.js';
import { routeWires } from '../core/board-chip-route.js';
import { mcuBoard, normalizeSystem } from '../core/bench-doc.js';
import { systemInputs, systemFromInputs, loadEngines, disposeSystem, systemReport, termCaption } from '../core/bench-run.js';
import { runSteps } from '../core/bench-stimulus.js';
import { terminalPeer } from '../core/serial-line.js';
import { runProblems, programProblems } from '../core/grade-program-format.js';
import { MCU_USB } from '../core/bench-usb.js';
import { templatesOf } from '../core/source-templates.js';
import { checkAsm } from '../core/asm-check.js';
import { vocabularyOf } from '../core/editor-vocab.js';
import { starterFiles } from '../core/processor-board.js';

const lib = await loadAvr8js(), names = await avrNames('ATmega32U4');
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
const { programOverWebSerial } = await import('../web/js/bench-serial-program.js');
const { arduinoArt } = await import('../web/js/emulator-arduino.js');
const SKETCH = fs.readFileSync(new URL('./fixtures/arduino-leonardo/serial.hex', import.meta.url), 'utf8');
const D = partDef('arduino-leonardo'), at = (name) => { const q = D.pins.find((p) => p.name === name); return [q.dx, q.dy]; };
const node = (src, o = {}) => {
  const a = avrAssemble(src, { file: 'p.asm', names });
  assert.deepEqual([a.errors.map(avrMessage), a.warnings.map(avrMessage)], [[], []]);
  return new AvrNode({ board: 'arduino-leonardo', firmware: { name: 'p.hex', data: a.hex }, ...o });
};
const cycles = (n) => n * CYCLE_PS, MS = 1e9;
const data = (name) => REGISTERS[name] + (REGISTERS[name] < 0x40 ? 0x20 : 0);
const set = (r, v) => `ldi r16, ${v}\n sts ${data(r)}, r16\n `;
const texts = (n) => n.messages().map((m) => m.text);
const text = (n, from = 0) => n.received.slice(from).map((b) => String.fromCharCode(b.byte)).join('');

const SCHEMATIC = { D0: 'PD2', D1: 'PD3', D2: 'PD1', D3: 'PD0', D4: 'PD4', D5: 'PC6', D6: 'PD7', D7: 'PE6', D8: 'PB4', D9: 'PB5', D10: 'PB6', D11: 'PB7', D12: 'PD6', D13: 'PC7',
  A0: 'PF7', A1: 'PF6', A2: 'PF5', A3: 'PF4', A4: 'PF1', A5: 'PF0', MISO: 'PB3', SCK: 'PB1', MOSI: 'PB2' };

test('#10121 the Leonardo\'s header pins: the schematic\'s ports; its headers where the board has them, its ICSP header; its Wire, its supplies joined', () => {
  assert.deepEqual(AVR_BOARDS['arduino-leonardo'].pins, SCHEMATIC);
  // (inches from the board's left edge and from its top)
  const inch = (name) => at(name).map((v, i) => Math.round(((i ? 0.1 : 0.7) + v / 10) * 100) / 100);
  assert.deepEqual(['D7', 'D0', 'VIN', 'A0', 'A5', 'MISO', 'SCK', 'MOSI'].map(inch), [[1.8, 0.1], [2.5, 0.1], [1.8, 2], [2, 2], [2.5, 2], [2.5, 0.9], [2.5, 1], [2.6, 1]]);
  assert.equal(D.pins.length, 37);
  assert.equal(new Set(D.pins.map((p) => `${p.dx},${p.dy}`)).size, 37, 'no two pins in one place');
  assert.deepEqual(D.pins.slice(-6).map((p) => p.name), ['MISO', '5V', 'SCK', 'MOSI', 'RESET', 'GND']);
  const of = (b) => b.map((n) => D.pins.find((p) => p.n === n).name).sort().join(' ');
  assert.deepEqual(D.bridges.map(of).sort(), ['5V 5V', 'D2 SDA', 'D3 SCL', 'GND GND', 'GND GND', 'GND GND', 'RESET RESET']);
  assert.deepEqual([D.vio, D.pulls, shieldFits(partDef('mfs'), D)], [5, undefined, true]);
  assert.match(partInfo('arduino-leonardo').text ?? JSON.stringify(partInfo('arduino-leonardo')), /ICSP header, where its SPI is/);
});

test('#10121 the Leonardo\'s drawing: the Uno\'s size, four holes, a pad on every pin, its micro USB, its LEDs', () => {
  const a = arduinoArt(mcuBoard('arduino-leonardo'));
  assert.deepEqual([a.W, a.H, a.l, a.on], [486, 378, { x: 31, y: 234 }, { x: 31, y: 261 }]);
  for (const p of D.pins) { const { x, y } = a.at(p.name); assert.ok(x > 0 && x < 486 && y > 0 && y < 378, p.name); }
  assert.equal(a.art.match(/width="6" height="6"/g).length, 38);   // (37 pins and the power header's first, not connected)
  for (const [x, y] of [[99, 360], [108, 18], [468, 324], [468, 126]]) assert.ok(a.art.includes(`cx="${x}" cy="${y}"`), `a hole at ${x}, ${y}`);
  for (const s of ['ATmega32U4', '16 MHz', 'LEONARDO', 'ICSP', '>MISO 5V<', '>SCK MOSI<', '>RESET GND<', '>TX<', '>RX<', '>L<', '>ON<']) assert.ok(a.art.includes(s), s);
});

test('#10121 the Leonardo\'s Show inside: its TQFP-44, the data sheet\'s pins; each header pin one chip pin\'s; no wire over another pin\'s pad', () => {
  const w = mcuWiring(D), on = (pin) => w.wires.filter((x) => x.pin === pin).map((x) => x.name);
  assert.ok(hasMcuChip(D));
  assert.deepEqual([w.chip, w.pins.length], [{ device: 'ATMEGA32U4', package: 'TQFP44' }, 44]);
  for (const [n, name] of Object.entries({ 1: 'PE6', 3: 'D-', 4: 'D+', 8: 'PB0', 11: 'PB3', 12: 'PB7', 13: 'RESET', 16: 'XTAL2', 17: 'XTAL1', 18: 'PD0', 22: 'PD5', 25: 'PD4', 31: 'PC6', 32: 'PC7', 33: 'PE2', 36: 'PF7', 41: 'PF0', 42: 'AREF', 44: 'AVCC' })) assert.equal(w.pins[n - 1][0], name, `pin ${n}`);
  for (const p of mcuBoard('arduino-leonardo').pins) assert.equal(w.wires.filter((x) => x.name === p).length, 1, p);
  assert.deepEqual([on('PC7'), on('PD5'), on('PB0'), on('PD0'), on('PD1'), on('D-'), on('RESET')], [['D13', 'L'], ['TX'], ['RX'], ['D3', 'SCL'], ['D2', 'SDA'], ['USB D-'], ['RESET', 'RESET button']]);
  const r = MCU_CHIP['arduino-leonardo'].chip, pts = mcuPoints(D, w), paths = routeWires(r, w.wires.map((x, n) => ({ from: x.from, to: pts[n] })), MCU_LANES), over = [];
  w.wires.forEach((x, n) => { for (let i = 1; i < paths[n].length; i++) {
    const [[ax, ay], [bx, by]] = [paths[n][i - 1], paths[n][i]];
    for (const p of D.pins) { const px = 126 + p.dx * 18, py = 18 + p.dy * 18;
      if (p.name !== x.name && Math.min(ax, bx) < px + 3 && Math.max(ax, bx) > px - 3 && Math.min(ay, by) < py + 3 && Math.max(ay, by) > py - 3) over.push(`${x.pin} to ${x.name} over ${p.name}`); }
  } });
  assert.deepEqual(over, []);
});

test('#10121 the ATmega32U4\'s description against avr-libc\'s names: its memories, every interrupt\'s vector, every peripheral\'s registers', () => {
  const c = AVR_CHIPS.atmega32u4, V = (n) => VECTORS[`${n}addr`];
  assert.deepEqual([c.flash - 1, c.ramStart + c.ram - 1, c.eeprom - 1, c.retBytes], [MEMORY.FLASHEND, MEMORY.RAMEND, MEMORY.E2END, 2]);
  c.timers.forEach((x, i) => {
    const k = avrConfig(lib, x), n = [0, 1, 3][i];
    assert.deepEqual([k.compAInterrupt, k.compBInterrupt, k.ovfInterrupt, k.TCCRA, k.TCCRB, k.TIMSK], [V(`TIMER${n}_COMPA`), V(`TIMER${n}_COMPB`), V(`TIMER${n}_OVF`), data(`TCCR${n}A`), data(`TCCR${n}B`), data(`TIMSK${n}`)], `timer ${n}`);
    if (n) assert.deepEqual([k.compCInterrupt, k.captureInterrupt, k.OCRC, k.ICR], [V(`TIMER${n}_COMPC`), V(`TIMER${n}_CAPT`), data(`OCR${n}CL`), data(`ICR${n}L`)], `timer ${n}`);
  });
  const a = c.timer4.at;
  assert.deepEqual([a.compAInterrupt, a.compBInterrupt, a.compDInterrupt, a.ovfInterrupt, a.faultInterrupt], ['COMPA', 'COMPB', 'COMPD', 'OVF', 'FPF'].map((k) => V(`TIMER4_${k}`)));
  for (const [k, r] of Object.entries({ TCNT: 'TCNT4', TCH: 'TC4H', TCCRA: 'TCCR4A', TCCRB: 'TCCR4B', TCCRC: 'TCCR4C', TCCRD: 'TCCR4D', TCCRE: 'TCCR4E', OCRA: 'OCR4A', OCRB: 'OCR4B', OCRC: 'OCR4C', OCRD: 'OCR4D', DT: 'DT4', TIMSK: 'TIMSK4', TIFR: 'TIFR4' })) assert.equal(a[k], data(r), r);
  assert.deepEqual([c.pll.PLLCSR, c.pll.PLLFRQ, c.usb], [data('PLLCSR'), data('PLLFRQ'), { general: V('USB_GEN'), endpoint: V('USB_COM'), PLLFRQ: data('PLLFRQ') }]);
  const u = avrConfig(lib, c.usarts[0]);
  assert.deepEqual([u.rxCompleteInterrupt, u.dataRegisterEmptyInterrupt, u.txCompleteInterrupt, u.UCSRA, u.UDR], [V('USART1_RX'), V('USART1_UDRE'), V('USART1_TX'), data('UCSR1A'), data('UDR1')]);
  assert.deepEqual([avrConfig(lib, c.spi).spiInterrupt, avrConfig(lib, c.twi).twiInterrupt, avrConfig(lib, c.adc).adcInterrupt, c.eepromAt.eepromReadyInterrupt, c.wdt, c.extInts[0].vector], ['SPI_STC', 'TWI', 'ADC', 'EE_READY', 'WDT', 'INT6'].map(V));
  assert.deepEqual(c.ports.map((k) => avrConfig(lib, { config: `port${k}Config` }).PORT), c.ports.map((k) => data(`PORT${k}`)));
});

test('#10121 a sketch of Arduino\'s own toolchain: the computer opens its Serial and reads it, its analog channels, a letter typed answered, its PWM pins, its watchdog\'s reset', () => {
  const n = new AvrNode({ board: 'arduino-leonardo', firmware: { name: 's.hex', data: SKETCH } });
  ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'D4', 'D6', 'D8', 'D9', 'D10', 'D12'].forEach((p, i) => n.setPin(`~${p}`, (i + 1) * 0.4));
  const w = [], go = (ms) => { for (const end = n.now + ms * MS; n.now < end;) w.push(...n.advanceTo(Math.min(end, n.now + MS / 10))); };
  go(100);
  // (0.4 V a channel more, of 5 V in 1024 codes; the 200 figures several packets long)
  const hello = `Leonardo\r\n${Array.from({ length: 12 }, (_, i) => Math.floor((i + 1) * 0.4 / 5 * 1024 + 1e-9)).join(' ')} \r\n${'0123456789'.repeat(20)}\r\n`;
  assert.equal(text(n), hello);
  // (Arduino's: timers 1, 3 and 4 in phase correct PWM, 490 Hz, timer 0 in fast PWM, 977 Hz, its duty one more)
  const duty = (pin) => { const e = w.filter((x) => x.pin === pin).slice(-6), i = e.findIndex((x) => x.value === 1); return [(e[i + 1].t - e[i].t) / CYCLE_PS, (e[i + 2].t - e[i].t) / CYCLE_PS]; };
  assert.deepEqual(['D5', 'D6', 'D9', 'D10', 'D13', 'D3', 'D11'].map(duty), [[1280, 32640], [25600, 32640], [12800, 32640], [6400, 32640], [8192, 32640], [8256, 16384], [1984, 16384]]);
  const before = n.received.length;
  n.send([...Buffer.from('HAL')]);
  go(20);
  assert.equal(text(n, before), 'IBM');
  assert.deepEqual(texts(n), []);
  const again = n.received.length;
  n.send([...Buffer.from('R')]);
  go(200);
  assert.equal(text(n, again), hello, 'its bootloader, then its program: the computer finds it again');
  assert.deepEqual(texts(n), ['the watchdog reset the program (no wdr within 16 ms): it starts again, the watchdog off and MCUSR 0, as the board\'s bootloader leaves them (said once)']);
});

test('#10121 on the bench: its Serial\'s terminal, typed to, with no baud; its real board\'s; a graded text', async () => {
  const system = normalizeSystem({ format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'leo', kind: 'mcu', board: 'arduino-leonardo', firmware: 'l/p.hex', interfaces: [] }], links: [] });
  const inputs = await systemInputs(system, { firmware: async () => SKETCH, netlist: () => null });
  await loadEngines(system);
  const run = systemFromInputs(system, inputs), go = async (end) => { while (run.sim.now < end) await runSteps(run, [], end, { deadline: performance.now() + 1000 }); };
  try {
    assert.deepEqual([[...run.terminals.keys()], termCaption('leo.usb', null, system)], [['leo.usb'], 'leo · Serial (USB)']);
    await go(100 * MS);
    run.terminals.get('leo.usb').send([...Buffer.from('HAL')]);
    await go(130 * MS);
    const said = systemReport(run).terminals['leo.usb'];
    assert.ok(said.startsWith('Leonardo\r\n') && said.endsWith('9\r\nIBM'), said);
    assert.deepEqual([run.sim.messages('error'), run.sim.messages('warning')], [[], []]);
  } finally { disposeSystem(run); }
  assert.equal(terminalPeer(system, 'leo.usb').node.id, 'leo');
  const program = { board: 'arduino-leonardo' }, test1 = { ms: 10, expect: [{ text: 'IBM', at_ms: 5 }] };
  assert.deepEqual([programProblems(program), programProblems({ ...program, baud: 9600 })], [[], ['"program.baud": the Arduino Leonardo\'s serial port has none (it is its USB\'s)']]);
  assert.deepEqual(runProblems(test1, program, { languages: ['cpp'] }), []);
});

// ---- timer 4, against the data sheet's chapter 15

const PLL = `${set('PLLFRQ', 0x6a)}${set('PLLCSR', 0x12)}w: lds r17, ${data('PLLCSR')}\n sbrs r17, 0\n rjmp w\n `;
const OUT = `${set('DDRC', 0xc0)}${set('DDRD', 0xc0)}${set('DDRB', 0x60)}`;
const run4 = (src, ms) => { const n = node(`${src} stop: rjmp stop`), w = []; for (let k = MS / 100; k <= ms * MS; k += MS / 100) w.push(...n.advanceTo(k)); assert.deepEqual(texts(n), []); return { n, of: (pin) => w.filter((e) => e.pin === pin).map((e) => [Math.round(e.t / CYCLE_PS * 1000) / 1000, e.value]) }; };
const duty4 = (e) => { const l = e.slice(-9), i = l.findIndex((x) => x[1] === 1); return [l[i + 1][0] - l[i][0], l[i + 2][0] - l[i][0]]; };

test('#10121 timer 4 at 64 MHz from its PLL: the data sheet\'s duties (p. 150), its enhanced mode half a clock finer', () => {
  for (const [ocr, enhanced, percent] of [[0x42, 0, '51.56'], [0x43, 0, '52.34'], [0x85, 0x40, '51.95']]) {
    const [high, period] = duty4(run4(`${PLL}${OUT}${set('OCR4C', 0x7f)}${set('TCCR4E', enhanced)}${set('OCR4A', ocr)}${set('TCCR4A', 0x82)}${set('TCCR4B', 1)}`, 1).of('D13'));
    assert.deepEqual([(100 * high / period).toFixed(2), Math.round(period * 100) / 100], [percent, 32], `0x${ocr.toString(16)}`);
  }
});

test('#10121 timer 4\'s phase correct PWM: 2·OCR of 2·TOP; 0 always low, TOP always high', () => {
  const at4 = (v) => run4(`${OUT}${set('OCR4A', v)}${set('TCCR4D', 1)}${set('TCCR4A', 0x82)}${set('TCCR4B', 7)}`, 10);
  for (const v of [1, 64, 254]) assert.deepEqual(duty4(at4(v).of('D13')), [128 * v, 32640], `OCR4A ${v}`);
  assert.deepEqual([at4(0).n.value('D13'), at4(255).n.value('D13')], [0, 1]);
});

test('#10121 timer 4\'s complementary outputs with their dead times; its fault input lets both go', () => {
  const src = `${OUT}${set('OCR4C', 99)}${set('OCR4D', 40)}${set('DT4', 0x35)}${set('TCCR4C', 0x05)}`;
  // (OC4D on D6, its complement on D12: 40 of 100 clocks high, 3 late; its complement 5 late)
  const r = run4(`${src}${set('TCCR4B', 1)}`, 0.1), up = (pin, v) => r.of(pin).filter((e) => e[1] === v).at(-2)[0];
  const [on, off, notOn, notOff] = [up('D6', 1), up('D6', 0), up('D12', 1), up('D12', 0)], mod = (x) => ((x % 100) + 100) % 100;
  assert.deepEqual([mod(off - on), mod(on - notOff), mod(notOn - off)], [37, 3, 5]);
  const n = node(`${src}${set('TCCR4D', 0x80 | 0x40 | 0x08)}${set('TCCR4B', 1)} stop: rjmp stop`);
  n.setPin('D3', 1);
  assert.ok(n.advanceTo(cycles(1000)).filter((e) => e.pin === 'D6').length > 10);
  n.setPin('D3', 0);
  n.advanceTo(cycles(1100));
  assert.deepEqual(n.advanceTo(cycles(3000)).filter((e) => /^D(6|12)$/.test(e.pin)), [], 'a falling edge on INT0 (D3)');
});

test('#10121 its USB with a clock that is not 48 MHz, or a refused request: said once; no port opened', () => {
  // (attached with the PLL at 96 MHz, its USB half of none; PLLFRQ 0x0a: 96 MHz, 0x4a: halved, 48)
  const attach = (frq) => `${set('UHWCON', 1)}${set('PLLFRQ', frq)}${set('PLLCSR', 0x12)}w: lds r17, ${data('PLLCSR')}\n sbrs r17, 0\n rjmp w\n ${set('USBCON', 0x90)}${set('UDCON', 0)}`;
  const run = (src) => { const n = node(src); n.advanceTo(60 * MS); return [texts(n), n.received.length]; };
  const CLOCK = 'the USB\'s clock is not 48 MHz (PLLFRQ, PLLCSR\'s PINDIV): the computer does not see the board';
  const STALL = 'the program refuses a request of the computer\'s (its USB\'s STALLRQ): its serial port does not open';
  assert.deepEqual(run(`${attach(0x0a)}stop: rjmp stop`), [[CLOCK], 0]);
  // (its control endpoint enabled, 64 bytes, then every SETUP refused)
  const ep0 = `${set('UENUM', 0)}${set('UECONX', 1)}${set('UECFG0X', 0)}${set('UECFG1X', 0x32)}`;
  assert.deepEqual(run(`${attach(0x4a)}${ep0}s: lds r17, ${data('UEINTX')}\n sbrs r17, 3\n rjmp s\n ${set('UECONX', 0x21)}${set('UEINTX', 0xf7)}rjmp s`), [[STALL], 0]);
  assert.deepEqual([t(`leo: ${CLOCK}`), t(`leo: ${STALL}`)], ['leo: o relógio do USB não é de 48 MHz (PLLFRQ, PINDIV de PLLCSR): o computador não vê a placa', 'leo: o programa recusa um pedido do computador (STALLRQ do seu USB): a sua porta série não abre']);
});

test('#10121 the notes of its chip; its assembly\'s include and registers; its starter\'s LED (PC7) and its templates', async () => {
  assert.deepEqual(partFidelity(D), [{ name: null, notes: AVR32U4_FIDELITY }]);
  const src = '.include "m32u4def.inc"\n ldi r16, 1\n sts UEDATX, r16\n out PORTC, r16\n';
  assert.deepEqual([await checkAsm(src, 'l/x.asm', 'avr', 'ATmega32U4'), avrAssemble(src).errors.length], [[], 2]);
  assert.ok(vocabularyOf('asm-avr', 'avr', 'ATmega32U4').some((w) => w.label === 'UEDATX') && !vocabularyOf('asm-avr', 'avr', 'ATmega328P').some((w) => w.label === 'UEDATX'));
  const s = starterFiles('arduino-leonardo', 'leonardo');
  assert.deepEqual([s.firmware, s.files.map((f) => f.path)], ['leonardo/build/blink.hex', ['leonardo/blink.asm']]);
  assert.match(s.files[0].text, /an ATmega32U4 at 16 MHz\): its LED L \(D13, PC7\)/);
  const n = node(s.files[0].text);
  assert.deepEqual([n.advanceTo(600 * MS).filter((c) => c.pin === 'D13').map((c) => c.value), texts(n)], [[0, 1, 0, 1], []]);
  const asm = templatesOf('l/x.asm', 'avr', 'ATmega32U4')[0].text, c = templatesOf('l/m.c', 'avr', 'ATmega32U4')[0].text;
  assert.ok(/m32u4def\.inc/.test(asm) && /sbi DDRC, DDC7/.test(asm) && !/PB5|DDRB/.test(asm), asm);
  assert.ok(/DDRC \|= _BV\(DDC7\);\s+\/\/ PC7 \(D13/.test(c) && /PORTC \^= _BV\(PORTC7\)/.test(c), c);
});

test('#10121 the real Leonardo: Arduino\'s USB ids; Web Serial says it is the local server\'s to program', async () => {
  assert.deepEqual(MCU_USB['arduino-leonardo'].map((u) => `${u.vendor}:${u.product}`), ['2341:0036', '2341:8036', '2a03:0036', '2a03:8036']);
  const said = [];
  assert.equal(await programOverWebSerial({ project: 'p', node: { id: 'leo', board: 'arduino-leonardo' }, image: 'x.hex', log: (l, c) => said.push([l, c]), nav: {} }), false);
  assert.deepEqual(said, [['ERROR: leo: Silinx loads a firmware over Web Serial on an Arduino Uno, Nano or Pro Mini: an Arduino Leonardo is programmed by the local server, with arduino-cli', 'err']]);
});
