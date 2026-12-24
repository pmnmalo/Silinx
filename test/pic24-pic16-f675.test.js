// The PIC12F675 and the PIC12F629 as chips of the mid-range core and as devices (#10068, packages/silinx-pic24/src/pic16): their
// memories, their registers, their configuration word, GPIO (TRISIO, WPU, IOC, GP3, the oscillator's pins), Timer0's and
// Timer1's clocks and gate, the A/D converter, the one comparator, OSCCAL's factory word, what they do not emulate; C compiled
// for them. From their data sheet (DS41190G). The exact warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { words, texts } from './pic24-pic16-lib.mjs';
import { errorsOf, ran, built } from './pic24-pic16-cc-lib.mjs';
import { Pic16Mcu, Pic16Node, parseHex, writeHex, readConfig, device } from '../packages/silinx-pic24/src/pic16/index.js';

const { PIC12F675, PIC12F629 } = device, R = PIC12F675.names;
const MS = 1e9, US = 1e6;
// the internal oscillator with GP4 and GP5 ports, no watchdog, GP3 an input; a crystal (XT) and the RC with its clock out from it
const INT = 0x3fff & ~0x03 & ~0x08 & ~0x20, XT = (INT & ~7) | 1, OUT = INT | 1;
const mcuOf = (lines = [], more = {}) => new Pic16Mcu({ device: PIC12F675, program: words([...lines, ['GOTO', lines.length]]), config: INT, ...more });
const wr = (mcu, regs) => { for (const [n, v] of Object.entries(regs)) mcu.cpu.wr(mcu.regs[n], v); };
const rd = (mcu, n) => mcu.cpu.rd(mcu.regs[n]);
const DIGITAL = { ANSEL: 0, CMCON: 7 };

test('#10068 the PIC12F675\'s memories (table 1-1, figure 2-2): 1K words, 64 bytes of RAM in both banks, 128 of EEPROM; the PIC12F629\'s, with no A/D converter', () => {
  for (const chip of [PIC12F675, PIC12F629]) {
    const { map, sfrs, flashWords, eepromBytes } = chip;
    assert.deepEqual([flashWords, new Set([...map].filter((a) => a >= 0 && !sfrs.includes(a))).size, eepromBytes], [1024, 64, 128]);
    for (const [a, b] of [[0x20, 0x20], [0xa0, 0x20], [0xdf, 0x5f], [0x83, 0x03], [0x8b, 0x0b]]) assert.equal(map[a], b, a.toString(16));
    for (const a of [0x06, 0x07, 0x0d, 0x11, 0x60, 0x70, 0x7f, 0x86, 0xe0, 0xff, 0x101, 0x120, 0x1a0, 0x1ff]) assert.equal(map[a], -1, a.toString(16));
  }
  assert.deepEqual(Object.keys(R).filter((n) => !(n in PIC12F629.names)), ['ADRESH', 'ADCON0', 'ADRESL', 'ANSEL']);
});

test('#10068 table 9-7: every register after a power-on and after another reset; every bit written, the read-only ones stay', () => {
  const X = 'xxxxxxxx', U = 'uuuuuuuu', O = '00000000', I = '11111111';
  const TABLE = { TMR0: [0x01, X, U, 0xff], FSR: [0x04, X, U, 0xff], GPIO: [0x05, '--xxxxxx', '--uuuuuu', 0x3f], PCLATH: [0x0a, '---00000', '---00000', 0x1f], INTCON: [0x0b, O, '0000000u', 0xff],
    PIR1: [0x0c, '00--0--0', '00--0--0', 0xc9], TMR1L: [0x0e, X, U, 0xff], TMR1H: [0x0f, X, U, 0xff], T1CON: [0x10, '-0000000', '-uuuuuuu', 0x7f], CMCON: [0x19, '-0-00000', '-0-00000', 0x1f],
    ADRESH: [0x1e, X, U, 0xff], ADCON0: [0x1f, '00--0000', '00--0000', 0xcf], OPTION_REG: [0x81, I, I, 0xff], TRISIO: [0x85, '--111111', '--111111', 0x37], PIE1: [0x8c, '00--0--0', '00--0--0', 0xc9],
    OSCCAL: [0x90, '100000--', '100000--', 0xfc], WPU: [0x95, '--11-111', '--11-111', 0x37], IOC: [0x96, '--000000', '--000000', 0x3f], VRCON: [0x99, '0-0-0000', '0-0-0000', 0xaf],
    EEDATA: [0x9a, O, O, 0xff], EEADR: [0x9b, '-0000000', '-0000000', 0x7f], EECON1: [0x9c, '----x000', '----u000', 0x0f], ADRESL: [0x9e, X, U, 0xff], ANSEL: [0x9f, '-0001111', '-0001111', 0x7f] };
  const { names, por, kept, writable } = PIC12F675, bits = (s, one) => [...s].reduce((v, b) => (v << 1) | (one.includes(b) ? 1 : 0), 0);
  assert.deepEqual([...Object.keys(TABLE), 'STATUS', 'PCON', 'PCL', 'EECON2'].sort(), Object.keys(names).sort());
  for (const [n, [a, cold, warm, w]] of Object.entries(TABLE)) {
    assert.deepEqual([names[n], por[a], kept[a], writable[a]], [a, bits(cold, '1'), bits(warm, 'u'), w], n);
    if (n in PIC12F629.names) assert.deepEqual([PIC12F629.por[a], PIC12F629.kept[a], PIC12F629.writable[a]], [por[a], kept[a], n === 'PIR1' || n === 'PIE1' ? 0x89 : w], n);
  }
});

test('#10068 the configuration word (register 9-1), the same of both; an erased one said, with no low-voltage programming', () => {
  const read = (w) => readConfig(w, PIC12F675), erased = read(0x3fff);
  assert.deepEqual(erased, { word: 0x31ff, oscillator: 'RC', clockOut: true, masterClear: true, watchdog: true, powerUpTimer: false, brownOut: true, lowVoltageProgramming: false,
    dataProtected: false, writeProtected: 0, debugger: false, codeProtected: false });
  for (const [bit, name, v] of [[3, 'watchdog', false], [4, 'powerUpTimer', true], [5, 'masterClear', false], [6, 'brownOut', false], [7, 'codeProtected', true], [8, 'dataProtected', true]]) {
    assert.deepEqual(read(0x3fff & ~(1 << bit)), { ...erased, word: 0x31ff & ~(1 << bit), [name]: v }, name);
  }
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((f) => { const c = read(0x3ff8 | f); return `${c.oscillator}${c.clockOut ? ' out' : ''}`; }), ['LP', 'XT', 'HS', 'EC', 'INTOSC', 'INTOSC out', 'RC', 'RC out']);
  assert.deepEqual(readConfig(0x3000 | 0x1a4, PIC12F629), read(0x3000 | 0x1a4));
  assert.deepEqual(parseHex(writeHex({ 0: [1] }), PIC12F675).warnings, ['no configuration word (0x2007) in the .hex: the erased one is used (the RC oscillator, the watchdog on)']);
});

test('#10068 the factory\'s word at 3FFh: RETLW 80h where the .hex has none, the .hex\'s own else; OSCCAL given another value is said; 4 MHz always', () => {
  const load = [['BSF', 3, 5], ['CALL', 0x3ff], ['MOVWF', 0x10], ['BCF', 3, 5], ['MOVWF', 0x20]];
  const mcu = mcuOf(load);
  mcu.runTo(20 * US);
  assert.deepEqual([mcu.cpu.mem[0x20], rd(mcu, 'OSCCAL'), mcu.fosc, texts(mcu.cpu)], [0x80, 0x80, 4e6, []]);
  const own = new Pic16Node({ device: PIC12F675, hex: writeHex({ 0: words([...load, ['GOTO', 5]]), 0x3ff: [0x345c], 0x2007: [INT] }) });
  own.run(20 * US);
  assert.deepEqual([own.mcu.cpu.mem[0x20], own.mcu.get('OSCCAL'), own.messages()], [0x5c, 0x5c, []]);
  wr(mcu, { OSCCAL: 0x40 });
  assert.deepEqual([mcu.fosc, texts(mcu.cpu)], [4e6, ['warning: the internal oscillator\'s calibration (OSCCAL) is not emulated: it stays at 4 MHz']]);
  assert.equal(mcuOf([], { config: XT, fosc: 20e6 }).fosc, 20e6);   // (the board's)
  assert.equal(mcuOf([], { fosc: 20e6 }).fosc, 4e6);
});

test('#10068 GPIO: six pins, GP3 an input only; the analog ones (ANSEL, the comparator\'s mode) read 0; the oscillator\'s pins', () => {
  const mcu = mcuOf(), { ports } = mcu;
  assert.deepEqual([ports.pins.map((p) => p.name), ports.analogPins], [['GP0', 'GP1', 'GP2', 'GP3', 'GP4', 'GP5'], ['GP0', 'GP1', 'GP2', 'GP4']]);
  for (const p of ports.pins) ports.setInput(p.name, 1);
  assert.equal(rd(mcu, 'GPIO'), 0x28);                      // (after a reset: GP3 and GP5 alone)
  wr(mcu, { ANSEL: 0 });
  assert.equal(rd(mcu, 'GPIO'), 0x3c);                      // (CMCON 000: GP0 and GP1 the comparator's)
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((m) => { wr(mcu, { CMCON: m }); return rd(mcu, 'GPIO') & 3; }), [0, 0, 0, 1, 1, 0, 0, 3]);   // (figure 6-2)
  wr(mcu, { TRISIO: 0, GPIO: 0x15 });
  assert.deepEqual([rd(mcu, 'TRISIO'), ports.pins.map((p) => ports.driven.get(p.name)), rd(mcu, 'GPIO')], [0x08, [1, 0, 1, null, 1, 0], 0x1d]);
  const xt = mcuOf([], { config: XT });
  wr(xt, { ...DIGITAL, TRISIO: 0, GPIO: 0x3f });
  assert.deepEqual(['GP2', 'GP4', 'GP5'].map((p) => xt.ports.driven.get(p)), [1, null, null]);
  const out = mcuOf([], { config: OUT });
  wr(out, { ...DIGITAL, TRISIO: 0, GPIO: 0x3f });
  assert.deepEqual(['GP4', 'GP5'].map((p) => out.ports.driven.get(p)), [null, 1]);
  const small = new Pic16Mcu({ device: PIC12F629, program: words([['GOTO', 0]]), config: INT });
  small.ports.setInput('GP2', 1); small.ports.setInput('GP0', 1);
  assert.deepEqual([rd(small, 'GPIO'), small.ports.analogPins, small.adc, small.usart, small.timer2], [4, ['GP0', 'GP1'], null, null, null]);
  assert.throws(() => small.ports.setInput('RA0', 1), /the PIC12F629 has no pin 'RA0'/);
});

test('#10068 GP3 as MCLR: low from outside resets the device, and it reads 0; as an input it does neither', () => {
  const mcu = mcuOf([['INCF', 0x20, 1]], { config: INT | 0x20 });
  mcu.ports.setInput('GP3', 1);
  mcu.runTo(10 * US);
  assert.deepEqual([mcu.cpu.mem[0x20], rd(mcu, 'GPIO') & 8], [1, 0]);
  mcu.ports.setInput('GP3', 0);
  mcu.runTo(20 * US);
  assert.equal(mcu.cpu.mem[0x20], 2);
  const input = mcuOf([['INCF', 0x20, 1]]);
  input.runTo(10 * US); input.ports.setInput('GP3', 1); input.ports.setInput('GP3', 0); input.runTo(20 * US);
  assert.equal(input.cpu.mem[0x20], 1);
});

test('#10068 the pull-ups, a pin each by WPU: with GPPU 0, on an input that is not analog; GP3 has none', () => {
  const mcu = mcuOf(), { ports } = mcu, pulled = () => ports.pins.filter((p) => ports.pulled(p.name)).map((p) => p.name).join(' ');
  wr(mcu, { CMCON: 7 });
  assert.equal(pulled(), '');
  wr(mcu, { OPTION_REG: 0x7f });
  assert.equal(pulled(), 'GP5');                            // (the others analog)
  wr(mcu, { ANSEL: 0 });
  assert.deepEqual([pulled(), rd(mcu, 'GPIO')], ['GP0 GP1 GP2 GP4 GP5', 0x37]);
  wr(mcu, { WPU: 0x05 });
  assert.equal(pulled(), 'GP0 GP2');
  wr(mcu, { TRISIO: 0x3e });
  assert.equal(pulled(), 'GP2');
});

test('#10068 the change interrupt, a pin each by IOC, against GPIO as last read; INT on GP2; GP3 may interrupt', () => {
  const mcu = mcuOf(), { ports } = mcu, flags = () => { const v = mcu.get('INTCON') & 3; mcu.cpu.mem[R.INTCON] &= ~3; return v; };
  wr(mcu, DIGITAL); rd(mcu, 'GPIO'); flags();
  for (const p of ['GP0', 'GP3', 'GP5']) ports.setInput(p, 1);
  assert.equal(flags(), 0);
  rd(mcu, 'GPIO');
  wr(mcu, { IOC: 0x09 });
  ports.setInput('GP5', 0);
  assert.equal(flags(), 0);
  ports.setInput('GP3', 0);
  assert.equal(flags(), 1);
  wr(mcu, { INTCON: 0 });                                   // (the mismatch goes on till GPIO is read)
  assert.equal(flags(), 1);
  rd(mcu, 'GPIO'); wr(mcu, { INTCON: 0 });
  assert.equal(flags(), 0);
  ports.setInput('GP2', 1);
  assert.equal(flags(), 2);
  wr(mcu, { OPTION_REG: 0xbf });
  ports.setInput('GP2', 0);
  assert.equal(flags(), 2);
  wr(mcu, { ANSEL: 4 }); flags(); ports.setInput('GP2', 1); ports.setInput('GP2', 0);
  assert.equal(flags(), 0);                                 // (analog: no digital buffer)
});

test('#10068 Timer0 counts GP2; Timer1 counts GP5, and T1G (GP4) at 1 stops it with TMR1GE, on its own clock too', () => {
  const mcu = mcuOf(), { ports } = mcu, pulse = (pin, n) => { for (let i = 0; i < n; i++) { ports.setInput(pin, 0); ports.setInput(pin, 1); } };
  wr(mcu, { ...DIGITAL, OPTION_REG: 0xe8, TMR0: 0 });
  pulse('GP2', 3);
  assert.equal(rd(mcu, 'TMR0'), 3);
  ports.setInput('GP5', 1);
  wr(mcu, { TMR1L: 0, TMR1H: 0, T1CON: 0x07 });
  pulse('GP5', 4);
  assert.equal(rd(mcu, 'TMR1L'), 4);
  ports.setInput('GP4', 1);
  wr(mcu, { T1CON: 0x47 });
  pulse('GP5', 4);
  assert.equal(rd(mcu, 'TMR1L'), 4);
  ports.setInput('GP4', 0);
  pulse('GP5', 2);
  assert.equal(rd(mcu, 'TMR1L'), 6);
  const own = mcuOf();
  wr(own, { ...DIGITAL, T1CON: 0x41 });
  own.runTo(100 * US);
  own.ports.setInput('GP4', 1);
  const at = rd(own, 'TMR1L');
  own.runTo(200 * US);
  assert.deepEqual([at >= 99 && at <= 101, rd(own, 'TMR1L') - at], [true, 0]);
  own.ports.setInput('GP4', 0);
  own.runTo(300 * US);
  assert.ok(rd(own, 'TMR1L') - at >= 99);
  wr(own, { T1CON: 0x01 }); own.ports.setInput('GP4', 1);   // (TMR1GE 0: no gate)
  const free = rd(own, 'TMR1L'); own.runTo(350 * US);
  assert.ok(rd(own, 'TMR1L') > free);
});

test('#10068 Timer1\'s oscillator: on the internal clock with no clock out alone; its pins read 0 and as inputs; with no crystal it is said', () => {
  const mcu = mcuOf();
  wr(mcu, { ...DIGITAL, TRISIO: 0, GPIO: 0x30, T1CON: 0x0b });
  assert.deepEqual([rd(mcu, 'TRISIO'), rd(mcu, 'GPIO'), mcu.ports.driven.get('GP4'), texts(mcu.cpu)],
    [0x38, 0, null, ['warning: Timer1\'s own crystal (T1CON\'s T1OSCEN) is not emulated: its clock is GP4\'s level, given from outside']]);
  mcu.ports.setInput('GP5', 1); mcu.ports.setInput('GP4', 1);
  assert.equal(rd(mcu, 'GPIO'), 0);
  const out = mcuOf([], { config: OUT });
  wr(out, { ...DIGITAL, T1CON: 0x0f });
  out.ports.setInput('GP5', 1); out.ports.setInput('GP5', 0); out.ports.setInput('GP5', 1);
  assert.deepEqual([rd(out, 'TMR1L'), rd(out, 'GPIO') & 0x20, rd(out, 'TRISIO'), texts(out.cpu)], [1, 0x20, 0x3f, []]);
});

test('#10068 the A/D converter: its four channels, both justifications, GP1 as its reference, 11 TAD, its clocks by ANSEL', () => {
  const mcu = mcuOf(), { ports } = mcu, volts = { GP0: 1, GP1: 2, GP2: 3, GP4: 4 };
  for (const [p, v] of Object.entries(volts)) ports.setAnalog(p, v);
  const convert = (adcon0, ansel = 0x1f) => {
    wr(mcu, { ANSEL: ansel, CMCON: 7, ADCON0: adcon0 | 1 });
    mcu.runTo(mcu.time + 20 * US);
    wr(mcu, { PIR1: 0, ADCON0: adcon0 | 3 });
    const from = mcu.time;
    while (rd(mcu, 'ADCON0') & 2) mcu.cpu.step();
    return { code: (rd(mcu, 'ADRESH') << 8) | rd(mcu, 'ADRESL'), us: (mcu.time - from) / US, flag: mcu.get('PIR1') };
  };
  Object.values(volts).forEach((v, i) => assert.equal(convert(0x80 | (i << 2)).code, Math.floor(v / 5 * 1024), `channel ${i}`));
  assert.equal(convert(0x04).code, Math.floor(2 / 5 * 1024) << 6);
  assert.equal(convert(0xc0).code, 512);                    // (GP0's 1 V of GP1's 2 V)
  const r = convert(0x80);
  assert.deepEqual([r.us >= 22 && r.us <= 25, r.flag], [true, 0x40]);   // (Fosc / 8: 2 us)
  const slow = convert(0x80, 0x6f), rc = convert(0x80, 0x3f);
  assert.deepEqual([slow.us >= 176 && slow.us <= 179, rc.us >= 44 && rc.us <= 47, texts(mcu.cpu)], [true, true, []]);
  convert(0x80, 0x0f);
  assert.deepEqual(texts(mcu.cpu), ['warning: the A/D converter\'s clock is too fast: TAD 0.5 us (Fosc / 2), 1.6 us at least']);
  const soon = mcuOf();
  wr(soon, { ANSEL: 0x1f, ADCON0: 1 }); wr(soon, { ADCON0: 3 });
  assert.deepEqual(texts(soon.cpu), ['warning: an A/D conversion of GP0 0 us after its channel was selected: it needs 5 us at least to acquire it']);
  const off = mcuOf(); wr(off, { ADCON0: 2 });
  assert.deepEqual(texts(off.cpu), ['warning: ADCON0\'s GO set with the A/D converter off (ADON 0): no conversion']);
});

test('#10068 the comparator (figure 6-2): its eight modes, CINV, CIS, the reference; COUT on GP2 in three of them; CMIF', () => {
  const mcu = mcuOf(), { ports } = mcu, cout = (cmcon) => { wr(mcu, { CMCON: cmcon }); return (rd(mcu, 'CMCON') >> 6) & 1; };
  wr(mcu, { ANSEL: 0, TRISIO: 0x3b });
  ports.setAnalog('GP0', 3); ports.setAnalog('GP1', 1);
  wr(mcu, { VRCON: 0xac });                                 // (low range, 12 / 24 of 5 V: 2.5 V)
  assert.equal(mcu.comparators.reference, 2.5);
  // GP0 above GP1; the reference above GP1, below GP0
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(cout), [0, 1, 1, 1, 1, 1, 1, 0]);
  assert.deepEqual([5, 6].map((m) => cout(m | 0x08)), [0, 0]);
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((m) => cout(m | 0x10)), [0, 0, 0, 0, 0, 0]);
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((m) => { cout(m); return ports.driven.get('GP2'); }), [1, 0, 1, 0, 1, 0]);
  cout(1); wr(mcu, { PIR1: 0 });
  ports.setAnalog('GP0', 0.5);
  assert.deepEqual([mcu.get('PIR1'), ports.driven.get('GP2')], [0x08, 0]);
  rd(mcu, 'CMCON'); wr(mcu, { PIR1: 0, VRCON: 0x8f });
  assert.deepEqual([mcu.get('PIR1'), mcu.comparators.reference, texts(mcu.cpu)], [0, 5 / 4 + 15 / 32 * 5, []]);
});

test('#10068 the EEPROM\'s 128 bytes, EEIF in PIR1; the wake-up from Sleep in 3 us; OPTION and TRIS are no instructions', () => {
  const mcu = mcuOf([['BSF', 3, 5], ['MOVLW', 0x7f], ['MOVWF', 0x1b], ['MOVLW', 0x3c], ['MOVWF', 0x1a], ['BSF', 0x1c, 2], ['MOVLW', 0x55], ['MOVWF', 0x1d], ['MOVLW', 0xaa], ['MOVWF', 0x1d], ['BSF', 0x1c, 1]]);
  mcu.runTo(5 * MS);
  assert.deepEqual([mcu.eeprom.bytes[0x7f], mcu.get('PIR1'), texts(mcu.cpu)], [0x3c, 0x80, []]);
  const asleep = mcuOf([['BSF', 0x0b, 4], ['SLEEP'], ['INCF', 0x20, 1]]);
  wr(asleep, DIGITAL);
  asleep.runTo(10 * US);
  asleep.ports.setInput('GP2', 1);
  asleep.runTo(13 * US);
  assert.deepEqual([asleep.cpu.sleeping, asleep.cpu.mem[0x20]], [false, 0]);
  asleep.runTo(16 * US);
  assert.equal(asleep.cpu.mem[0x20], 1);
  const old = mcuOf([0x0062]);
  old.runTo(5 * US);
  assert.deepEqual(texts(old.cpu), ['warning: PC 0x0000: OPTION is not in the PIC12F675\'s instruction set (0x0062): done as a NOP']);
});

const XC = '#include <xc.h>\n#define _XTAL_FREQ 4000000\n';
test('#10068 C for both: their names and settings; the program memory\'s last word left to the factory, OSCCAL given its value on the internal oscillator', () => {
  const pragma = '#pragma config FOSC = INTRCIO, WDTE = OFF, PWRTE = ON, MCLRE = OFF, BOREN = ON, CP = OFF, CPD = OFF\n';
  const body = (text, vars = '') => `${pragma}${XC}${vars}void main(void) {\n${text}\ndone = 1; for (;;); }`;
  for (const chip of ['PIC12F629', 'PIC12F675']) {
    const src = body('CMCON = 7; TRISIO = 0x08; GPIObits.GP0 = 1; x = GPIO; __delay_us(50); WPUbits.WPU2 = 0; y = WPU;', 'unsigned char x, y, done;\n');
    const { r, get, node, log } = ran(src, { chip });
    assert.deepEqual([r.config, r.config2, get('x') & (chip === 'PIC12F629' ? 0x37 : 1), get('y'), node.mcu.get('OSCCAL'), log], [0x3fc4, null, chip === 'PIC12F629' ? 1 : 0, 0x33, 0x80, []], chip);
    assert.deepEqual(r.code.slice(1).filter((i) => /3FF|OSCCAL/.test(i.text)).map((i) => i.text), ['CALL 0x03FF', 'MOVWF OSCCAL']);
    assert.ok(r.code.every((i) => i.addr < 0x3ff));
    const xt = built(`#pragma config FOSC = XT\n${XC}void main(void) { for (;;); }`, { chip });
    assert.deepEqual(xt.code.filter((i) => /OSCCAL/.test(i.text)), []);
  }
  assert.deepEqual(errorsOf(body('ANSEL = 0;', 'char done;\n'), { chip: 'PIC12F629' }), ['6: there is no ANSEL here: it is not declared']);
  assert.deepEqual(errorsOf(body('PIR1bits.ADIF = 0;', 'char done;\n'), { chip: 'PIC12F629' }), ['6: PIR1 has no bit ADIF: it has EEIF, CMIF, TMR1IF']);
  assert.deepEqual(errorsOf(`#pragma config LVP = OFF\n${body('', 'char done;\n')}`, { chip: 'PIC12F675' }), ['1: #pragma config: the PIC12F675 has no setting LVP: it has FOSC, WDTE, PWRTE, MCLRE, BOREN, CP, CPD']);
});

test('#10068 C on 64 bytes: an interrupt keeps what it changes; a loop of zeros, a const table; the memories full, each with its size', () => {
  const src = `${XC}const unsigned char t[5] = {3, 1, 4, 1, 5};\nunsigned char a[12], n, s, done; volatile unsigned char ticks;\nvoid __interrupt() isr(void) { if (T0IF) { T0IF = 0; ticks++; } }
unsigned char sum(const unsigned char *p, unsigned char k) { unsigned char v = 0; while (k--) v += *p++; return v; }
void main(void) { OPTION_REG = 0x80; T0IE = 1; GIE = 1; for (n = 0; n < 5; n++) a[n] = t[n]; s = sum(a, 12) + sum(t, 5); while (ticks < 3); GIE = 0; done = 1; for (;;); }`;
  const { get, log } = ran(src, { chip: 'PIC12F675' });
  assert.deepEqual([get('s'), get('ticks'), log], [28, 3, []]);
  const vars = (n) => `${Array.from({ length: n }, (_, i) => `char v${i} = 1;`).join('\n')}\nvoid main(void) { ${Array.from({ length: n }, (_, i) => `v${i}++;`).join('')} for (;;); }`;
  assert.equal(built(vars(60), { chip: 'PIC12F675' }).ram, 60);
  assert.deepEqual(errorsOf(vars(61), { chip: 'PIC12F675' }), ['61: the data memory is full: v60 has no room in the PIC12F675\'s 60 bytes']);
  assert.match(errorsOf(`#include <xc.h>\nvoid main(void) { ${'_delay(100); '.repeat(300)} }`, { chip: 'PIC12F629' })[0], /the program memory is full: main has no room in the PIC12F629's 1023 words/);
});

test('#10068 the watchdog\'s typical time-out is this chip\'s, 17 ms (table 12-4: 31), not the PIC16F877A\'s 18', () => {
  const at = (device, config) => {
    const mcu = new Pic16Mcu({ device, program: words([['GOTO', 0]]), config }), out = [];
    mcu.cpu.wr(device.names.OPTION_REG, 0xf7);
    mcu.cpu.watchdog = ((own) => function () { out.push(Math.round(mcu.eventTime / 1e8) / 10); own.call(this); })(mcu.cpu.watchdog);
    mcu.runTo(20e9);
    return out;
  };
  assert.deepEqual([at(device.PIC12F675, 0x3f9c), at(device.PIC12F629, 0x3f9c), at(device.PIC16F877A, 0x3f7d)], [[17], [17], [18]]);
});
