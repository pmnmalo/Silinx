// The PICDEM 2 Plus around the PIC16F877A (#5506, silinx-pic24/pic16's Picdem2Plus), its pins from Microchip's user's guide
// (the board of 2002, DS51275B): its LEDs, its buttons with their pull-ups, S1's reset, its LCD on four data lines and
// PORTA's control lines, analog after a reset; the newer board's LCD, its power by RD7; Timer1's crystal; the warnings,
// exact; a pull-up's 1 among a node's outputs when it is asked for.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pic16Node, Picdem2Plus, PICDEM_2_PLUS, device } from '../packages/silinx-pic24/src/pic16/index.js';
import { words, R, texts } from './pic24-pic16-lib.mjs';

const US = 1e6, MS = 1e9, HS = 0x3f3a, BANK1 = ['BSF', 3, 5], BANK0 = ['BCF', 3, 5];
const on = (lines, options) => {
  const node = new Pic16Node({ program: words(lines), config: HS });
  return { node, mcu: node.mcu, cpu: node.mcu.cpu, board: new Picdem2Plus(node.mcu, options) };
};

test('#5506 the board\'s pins: each one of the device\'s, as the guide\'s table A-1 and its schematic', () => {
  const { node } = on([['GOTO', 0]]), b = PICDEM_2_PLUS;
  const pins = [...Object.values(b.leds), ...Object.values(b.buttons), ...Object.values(b.analog), b.buzzer, ...Object.values(b.uart), ...Object.values(b.i2c), ...Object.values(b.lcd).flat(), ...Object.values(b.newerLcd).flat()];
  for (const p of pins) assert.ok(node.pins.includes(p), p);
  assert.deepEqual(b.leds, { D2: 'RB0', D3: 'RB1', D4: 'RB2', D5: 'RB3' });
  assert.deepEqual([b.buttons, b.uart, b.i2c], [{ S2: 'RA4', S3: 'RB0' }, { tx: 'RC6', rx: 'RC7' }, { scl: 'RC3', sda: 'RC4' }]);
  assert.deepEqual(b.lcd, { rs: 'RA3', rw: 'RA2', e: 'RA1', data: ['RD0', 'RD1', 'RD2', 'RD3'] });
  assert.deepEqual(b.newerLcd, { rs: 'RD4', rw: 'RD5', e: 'RD6', data: ['RD0', 'RD1', 'RD2', 'RD3'], power: 'RD7' });
});

test('#5506 the LEDs lit by a 1; S2 and S3 at 1 till pressed; S1 resets the program', () => {
  // RB1 to RB3 outputs, RB1 at 1; RB2 follows S2 (RA4), RB3 follows S3 (RB0); the passes counted in 0x20
  const { node, cpu, board } = on([['INCF', 0x20, 1], BANK1, ['MOVLW', 0xf1], ['MOVWF', 6], BANK0, ['BSF', 6, 1],
    ['BTFSC', 5, 4], ['BSF', 6, 2], ['BTFSS', 5, 4], ['BCF', 6, 2], ['BTFSC', 6, 0], ['BSF', 6, 3], ['BTFSS', 6, 0], ['BCF', 6, 3], ['GOTO', 6]]);
  const at = (us) => { node.run(us * US); return board.leds(); };
  assert.deepEqual(board.leds(), { D2: false, D3: false, D4: false, D5: false });
  assert.deepEqual(at(100), { D2: false, D3: true, D4: true, D5: true });
  board.press('S2');
  assert.deepEqual(at(200), { D2: false, D3: true, D4: false, D5: true });
  board.release('S2');
  board.press('S3');
  assert.deepEqual(at(300), { D2: false, D3: true, D4: true, D5: false });
  board.release('S3');
  assert.deepEqual(at(400), { D2: false, D3: true, D4: true, D5: true });
  assert.equal(cpu.mem[0x20], 1);
  board.press('S1');
  board.press('S1');   // (held: one reset)
  assert.deepEqual([cpu.pc, board.leds().D3], [0, false]);
  board.release('S1');
  at(500);
  assert.equal(cpu.mem[0x20], 2);
  assert.throws(() => board.press('S4'), /^Error: the PICDEM 2 Plus has no button 'S4' \(S1, S2, S3\)$/);
  assert.deepEqual(texts(cpu), []);
});

// ---- the LCD: a program that writes nibbles, each with E up then down, and waits after
const { lcd: wiring, newerLcd } = PICDEM_2_PLUS, NEWER = { lcd: newerLcd };
const E = ['BSF', 5, 1], E0 = ['BCF', 5, 1];
/** The program: its ports set up, then each of `ops`: { rs, v, wait (µs), nibbles: 1 }; then a stop. adcon1: null, left as
 *  after a reset; bits: RS set, then E, by BSF; whole: E's fall a
 *  write of PORTA too, not a BCF. power: the newer board's, RD7's bit. */
function lcdProgram(ops, { adcon1 = 0x06, bits = false, whole = false, power = null } = {}) {
  const p = [BANK1, ['CLRF', 8], ...(adcon1 == null ? [] : [['MOVLW', adcon1], ['MOVWF', 0x1f]]), ['MOVLW', 0x31], ['MOVWF', 5], BANK0];
  const nibble = (rs, n) => power == null
    ? p.push(['MOVLW', n], ['MOVWF', 8], ...(bits ? [[rs ? 'BSF' : 'BCF', 5, 3], E] : [['MOVLW', rs << 3 | 2], ['MOVWF', 5]]), ...(whole ? [['MOVLW', rs << 3], ['MOVWF', 5]] : [E0]))
    : p.push(['MOVLW', power | 0x40 | rs << 4 | n], ['MOVWF', 8], ['BCF', 8, 6]);
  const wait = (us) => { for (let left = us; left > 0; left -= 750) { p.push(['MOVLW', Math.min(250, Math.ceil(left / 3))], ['MOVWF', 0x20]); p.push(['DECFSZ', 0x20, 1], ['GOTO', p.length]); } };
  for (const { rs = 0, v, wait: us = 45, nibbles = 2 } of ops) { nibble(rs, v >> 4); if (nibbles === 2) nibble(rs, v & 15); wait(us); }
  p.push(['GOTO', p.length]);
  return p;
}
const INIT = [{ v: 0x20, nibbles: 1 }, { v: 0x28 }, { v: 0x0c }, { v: 0x01, wait: 1600 }, { v: 0x06 }];
const text = (s) => [...s].map((c) => ({ rs: 1, v: c.charCodeAt(0) }));
const blank = ' '.repeat(16);

test('#5506 the LCD on four data lines: set up, its two rows written; no other pin moves it', () => {
  const { node, cpu, board } = on(lcdProgram([...INIT, ...text('PICDEM 2 Plus'), { v: 0xc0 }, ...text('RD0-RD3')]));
  assert.deepEqual(board.lcd.lines(), [blank, blank]);
  node.run(10 * MS);
  assert.deepEqual(board.lcd.lines(), ['PICDEM 2 Plus   ', 'RD0-RD3         ']);
  assert.deepEqual([board.lcdPowered, texts(cpu)], [true, []]);
  node.mcu.cpu.mem[R.PORTD] ^= 0xf0;
  node.mcu.ports.update();
  assert.deepEqual([board.lcdPowered, board.lcd.lines()[0]], [true, 'PICDEM 2 Plus   ']);
});

test('#5506 RA1 to RA3 analog after a reset: whole writes of PORTA reach the LCD; a BSF or a BCF of E clears RS, till ADCON1', () => {
  const line = (options) => { const { node, cpu, board } = on(lcdProgram([...INIT, ...text('AB')], options)); node.run(10 * MS); return [board.lcd.lines()[0].trim(), texts(cpu)]; };
  assert.deepEqual(line({ adcon1: null, whole: true }), ['AB', []]);
  assert.deepEqual(line({ bits: true }), ['AB', []]);
  assert.deepEqual(line({ bits: true, adcon1: 0x0e }), ['AB', []]);
  // RS read as 0 by E's BCF, or its BSF: the characters taken as commands, none shown
  assert.deepEqual(line({ adcon1: null }), ['', []]);
  assert.deepEqual(line({ bits: true, adcon1: null }), ['', []]);
});

test('#5506 the newer board\'s LCD, on PORTD: its two rows written, its power off by RD7 blanks it', () => {
  const { node, cpu, board } = on(lcdProgram([...INIT, ...text('RD0-RD7')], { power: 0x80 }), NEWER);
  node.run(10 * MS);
  assert.deepEqual([board.lcd.lines(), board.lcdPowered, texts(cpu)], [['RD0-RD7         ', blank], true, []]);
  cpu.mem[R.PORTD] &= 0x7f;
  node.mcu.ports.update();
  assert.deepEqual([board.lcdPowered, board.lcd.lines()], [false, [blank, blank]]);
});

test('#5506 the LCD written with no wait, or the newer board\'s with its power off: said once, the writes ignored', () => {
  const fast = on(lcdProgram(INIT.map((o) => ({ ...o, wait: 0 }))));
  fast.node.run(10 * MS);
  assert.deepEqual(texts(fast.cpu), ['warning: the LCD was written while busy (its busy flag set): the write is ignored']);
  const off = on(lcdProgram([...INIT, ...text('A')], { power: 0 }), NEWER);
  off.node.run(10 * MS);
  assert.deepEqual(texts(off.cpu), ['warning: the LCD is written with its power off (RD7 is not 1): the write is ignored']);
  assert.deepEqual(off.board.lcd.lines(), [blank, blank]);
});

test('#5506 the LCD read: its busy flag and its address counter, two nibbles; the data lines let go after', () => {
  // three characters written, then R/W 1: the high nibble with E up in 0x21, the low one in 0x22, at once; then again
  const p = lcdProgram([...INIT, ...text('ab'), { rs: 1, v: 0x63, wait: 0 }]).slice(0, -1);
  const read = (to) => [E, ['MOVF', 8, 0], ['MOVWF', to], E0];
  p.push(BANK1, ['MOVLW', 0x0f], ['MOVWF', 8], BANK0, ['MOVLW', 0x04], ['MOVWF', 5], ...read(0x21), ...read(0x22), ['MOVLW', 20], ['MOVWF', 0x20]);
  p.push(['DECFSZ', 0x20, 1], ['GOTO', p.length]);
  p.push(...read(0x23), ...read(0x24));
  p.push(['GOTO', p.length]);
  const { node, cpu, board } = on(p);
  node.run(10 * MS);
  assert.deepEqual([...cpu.mem.slice(0x21, 0x25)].map((v) => v & 15), [0x8, 0x3, 0x0, 0x3]);
  assert.deepEqual(wiring.data.map((pin) => node.value(pin)), [null, null, null, null]);
  assert.deepEqual([board.lcd.lines()[0].trim(), texts(cpu)], ['abc', []]);
});

test('#5506 Timer1 on the board\'s 32.768 kHz crystal: a second in 32768 counts, asleep too; none without T1OSCEN or a crystal', () => {
  // TMR1 at 0x8000, T1OSCEN, not synchronised, on, external; its interrupt wakes the device each second: 0x20 counts them
  const clock = [BANK1, ['BSF', 0x0c, 0], BANK0, ['BSF', 0x0b, 6], ['MOVLW', 0x80], ['MOVWF', 0x0f], ['MOVLW', 0x0f], ['MOVWF', 0x10],
    ['SLEEP'], ['BSF', 0x0f, 7], ['BCF', 0x0c, 0], ['INCF', 0x20, 1], ['GOTO', 8]];
  const { node, cpu } = on(clock);
  node.run(0.99e12);
  assert.deepEqual([cpu.mem[0x20], cpu.sleeping], [0, true]);
  node.run(1.01e12);
  assert.equal(cpu.mem[0x20], 1);
  node.run(3.01e12);
  assert.deepEqual([cpu.mem[0x20], cpu.sleeping, texts(cpu)], [3, true, []]);
  const counts = (t1con, board) => {
    const n = new Pic16Node({ program: words([['MOVLW', t1con], ['MOVWF', 0x10], ['GOTO', 2]]), config: HS });
    if (board) new Picdem2Plus(n.mcu);
    n.run(10 * MS);
    return n.mcu.timer1.counter.value;
  };
  assert.ok(Math.abs(counts(0x0f, true) - 327) <= 1, `${counts(0x0f, true)}`);
  assert.deepEqual([counts(0x07, true), counts(0x0f, false), counts(0x0e, true)], [0, 0, 0]);
});

test('#5506 a node\'s outputs with its pull-ups: PORTB\'s when RBPU is 0, the board\'s; what is driven wins; without them, null', () => {
  const p = [BANK1, ['BCF', 1, 7], ['BCF', 6, 4], ['NOP'], ['BSF', 6, 4], ['BSF', 1, 7], ['GOTO', 6]];
  const outs = (pulls) => new Pic16Node({ program: words(p), config: HS, pulls }).run(20 * US).outputs.map((o) => [o.pin, o.value, o.t / US]);
  assert.deepEqual(outs(false), [['RB4', 0, 3], ['RB4', null, 5]]);
  assert.deepEqual(outs(true), [...Array.from({ length: 8 }, (_, i) => [`RB${i}`, 1, 2]), ['RB4', 0, 3], ['RB4', 1, 5], ...Array.from({ length: 8 }, (_, i) => [`RB${i}`, null, 6])]);
  const node = new Pic16Node({ program: words([['GOTO', 0]]), config: HS, pulls: true }), board = new Picdem2Plus(node.mcu), { ports } = node.mcu;
  assert.deepEqual(node.run(US).outputs.map((o) => [o.pin, o.value]), [['RA4', 1], ['RB0', 1], ['RC3', 1], ['RC4', 1]]);
  assert.deepEqual(['RA4', 'RB0', 'RB1'].map((pin) => ports.pulled(pin)), [true, true, false]);
  board.press('S3');
  assert.deepEqual([node.value('RB0'), node.value('RA4'), ports.pulled('RB0')], [0, 1, true]);
  assert.equal(device.PIC16F877A.name, 'PIC16F877A');
});

test('#5506 the potentiometer on RA0: half its travel at rest, a share of the supply, past its ends at them', () => {
  // a conversion of AN0 after another, right justified: ADRESH at 0x20, ADRESL at 0x21
  const { node, cpu, board } = on([BANK1, ['MOVLW', 0x8e], ['MOVWF', 0x1f], BANK0, ['MOVLW', 0x41], ['MOVWF', 0x1f],
    ['MOVLW', 7], ['MOVWF', 0x22], ['DECFSZ', 0x22, 1], ['GOTO', 8], ['BSF', 0x1f, 2], ['BTFSC', 0x1f, 2], ['GOTO', 11],
    ['MOVF', 0x1e, 0], ['MOVWF', 0x20], BANK1, ['MOVF', 0x1e, 0], BANK0, ['MOVWF', 0x21], ['GOTO', 6]]);
  let t = 0;
  const read = () => { node.run(t += 1000 * US); return cpu.mem[0x20] << 8 | cpu.mem[0x21]; };
  assert.deepEqual([board.potentiometer, read()], [0.5, 512]);
  for (const [share, want, level] of [[0.3, 307, 0], [1, 1023, 1], [0, 0, 0], [7, 1023, 1], [-1, 0, 0]]) {
    board.setPotentiometer(share);
    assert.deepEqual([board.potentiometer, read(), board.ports.value('RA0')], [Math.max(0, Math.min(1, share)), want, level], String(share));
  }
  assert.deepEqual(texts(cpu), []);
});

test('#5506 the I2C lines pulled up; a part of the board holds one low as an open drain, over the pull-up, not over the device', () => {
  const { node, mcu } = on([['GOTO', 0]]), p = mcu.ports;
  assert.deepEqual(['RC3', 'RC4', 'RC5'].map((n) => [p.value(n), p.pulled(n)]), [[1, true], [1, true], [null, false]]);
  p.holdLow('RC4', true);
  p.holdLow('RC4', true);
  assert.deepEqual([p.value('RC4'), p.pulled('RC4'), p.value('RC3')], [0, false, 1]);
  p.holdLow('RC4', false);
  assert.deepEqual([p.value('RC4'), p.pulled('RC4')], [1, true]);
  // (RC4 driven to 1 by the program: its own level, whatever the part does)
  const d = on([BANK1, ['BCF', 7, 4], BANK0, ['BSF', 7, 4], ['GOTO', 4]]);
  d.node.run(100 * US);
  d.mcu.ports.holdLow('RC4', true);
  assert.equal(d.mcu.ports.value('RC4'), 1);
  assert.deepEqual([...texts(node.mcu.cpu), ...texts(d.cpu)], []);
});
