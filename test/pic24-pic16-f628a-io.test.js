// The PIC16F628A as a device (#10068, packages/silinx-pic24/src/pic16's mcu.js, ports.js, timers.js, ccp.js, usart.js, wdt.js):
// its pins by its configuration word, its timers', CCP1's and USART's pins, its internal oscillator at its two speeds,
// from its data sheet (DS40044G). The exact warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { words, texts, R as R877 } from './pic24-pic16-lib.mjs';
import { Pic16Mcu, Pic16Node, writeHex, device } from '../packages/silinx-pic24/src/pic16/index.js';

const { PIC16F628A } = device, R = PIC16F628A.names;
const MS = 1e9, US = 1e6;
// the configuration words: INTOSC, no watchdog, no LVP, RA5 an input; and the others from it
const INT = 0x3f50 & ~0x20 & ~0x04 & ~0x80, XT = (INT & ~0x13) | 1;
const osc = (f, base = INT) => (base & ~0x13) | ((f & 4) << 2) | (f & 3);
const mcuOf = (lines = [], more = {}) => new Pic16Mcu({ device: PIC16F628A, program: words([...lines, ['GOTO', lines.length]]), config: INT, ...more });
const wr = (mcu, regs) => { for (const [n, v] of Object.entries(regs)) mcu.cpu.wr(R[n], v); };

test('#10068 its 16 pins; one it has not is an error by its name; its oscillator up to 20 MHz', () => {
  const node = new Pic16Node({ device: PIC16F628A, config: INT });
  assert.deepEqual(node.pins, [...'01234567'].map((b) => `RA${b}`).concat([...'01234567'].map((b) => `RB${b}`)));
  assert.deepEqual(node.analogPins, ['RA0', 'RA1', 'RA2', 'RA3']);
  assert.throws(() => node.run(1, [{ pin: 'RC0', t: 0, value: 1 }]), /^Error: the PIC16F628A has no pin 'RC0'$/);
  assert.throws(() => node.mcu.ports.setInput('RE0', 1), /^Error: the PIC16F628A has no pin 'RE0'$/);
  assert.throws(() => node.setAnalog('RA4', 1), /^Error: RA4 is not an analog pin of the PIC16F628A \(RA0, RA1, RA2, RA3\)$/);
  assert.throws(() => mcuOf([], { fosc: 21e6 }), /^Error: the PIC16F628A's oscillator is up to 20 MHz, not 21000000 Hz$/);
});

test('#10068 RA5 to RA7 by the configuration word: outputs, inputs, or 0 with TRISA ignored; RA4 an open drain; no warning', () => {
  // [the oscillator's bits, RA6 is a port's, RA7 is] (register 14-1)
  for (const [f, ra6, ra7] of [[0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 1, 0], [4, 1, 1], [5, 0, 1], [6, 1, 0], [7, 0, 0]]) {
    const mcu = mcuOf([], { config: osc(f) });
    wr(mcu, { CMCON: 7, TRISA: 0, PORTA: 0xff });
    assert.deepEqual(['RA0', 'RA3', 'RA4', 'RA5', 'RA6', 'RA7'].map((p) => mcu.ports.driven.get(p)), [1, 1, null, null, ra6 ? 1 : null, ra7 ? 1 : null], `FOSC ${f}`);
    wr(mcu, { TRISA: 0xff });
    for (const p of ['RA5', 'RA6', 'RA7']) mcu.ports.setInput(p, 1);
    assert.equal(mcu.cpu.rd(R.PORTA), 0x20 | (ra6 << 6) | (ra7 << 7), `FOSC ${f}`);
    assert.deepEqual(texts(mcu.cpu), []);
  }
  const mcu = mcuOf();
  wr(mcu, { TRISA: 0 });
  assert.equal(mcu.get('TRISA'), 0x20, 'RA5 always an input');
  wr(mcu, { PORTA: 0 });
  assert.equal(mcu.ports.driven.get('RA4'), 0);
});

test('#10068 MCLRE: RA5 the reset, once as it falls, 0 to the program; an input without it', () => {
  const run = (config) => {
    const node = new Pic16Node({ device: PIC16F628A, config, program: words([['INCF', 0x20, 1], ['GOTO', 1]]) }), { cpu } = node.mcu;
    node.run(50 * US, [{ pin: 'RA5', t: 10 * US, value: 1 }]);
    const high = cpu.rd(R.PORTA) & 0x20;
    node.run(300 * US, [{ pin: 'RA5', t: 100 * US, value: 0 }, { pin: 'RA5', t: 200 * US, value: 1 }, { pin: 'RA5', t: 250 * US, value: 0 }]);
    return [high, cpu.mem[0x20], node.messages()];
  };
  assert.deepEqual(run(INT | 0x20), [0, 3, []]);
  assert.deepEqual(run(INT), [0x20, 1, []]);
});

test('#10068 low-voltage programming keeps RB4: not driven (said), no pull-up, no change interrupt (table 5-3)', () => {
  const mcu = mcuOf([], { config: INT | 0x80 });
  wr(mcu, { OPTION_REG: 0x7f });
  assert.deepEqual(['RB3', 'RB4', 'RB5'].map((p) => mcu.ports.pulled(p)), [true, false, true]);
  mcu.cpu.rd(R.PORTB);
  wr(mcu, { INTCON: 0 });
  mcu.ports.setInput('RB4', 1);
  assert.equal(mcu.get('INTCON') & 1, 0);
  mcu.ports.setInput('RB5', 0);
  assert.equal(mcu.get('INTCON') & 1, 1);
  wr(mcu, { TRISB: 0 });
  assert.deepEqual([mcu.ports.driven.get('RB4'), mcu.ports.driven.get('RB3'), texts(mcu.cpu)], [null, 0, ['warning: RB4 is low-voltage programming (LVP)\'s in the configuration word: the program does not drive it']]);
  // (off: RB4 as the others; and the PIC16F877A's RB3 still pulled up, as its data sheet has it)
  const off = mcuOf();
  wr(off, { OPTION_REG: 0x7f });
  assert.equal(off.ports.pulled('RB4'), true);
  const f877 = new Pic16Mcu({ config: 0x3ffb });
  f877.cpu.wr(R877.OPTION_REG, 0x7f);
  assert.equal(f877.ports.pulled('RB3'), true);
});

test('#10068 Timer1: its clock on RB6, on RB7 with T1OSCEN (said with no crystal), a 32.768 kHz crystal; the two pins 0, TRISB ignored', () => {
  const pulses = (mcu, pin, n) => { mcu.ports.setInput(pin, 1); for (let i = 0; i < n; i++) for (const v of [0, 1]) mcu.ports.setInput(pin, v); };
  const count = (mcu) => mcu.cpu.rd(R.TMR1L) | (mcu.cpu.rd(R.TMR1H) << 8);
  const a = mcuOf();
  wr(a, { T1CON: 0x03 });
  pulses(a, 'RB6', 5); pulses(a, 'RB7', 3);
  assert.deepEqual([count(a), texts(a.cpu)], [5, []]);
  const b = mcuOf();
  wr(b, { T1CON: 0x0b });
  pulses(b, 'RB6', 5); pulses(b, 'RB7', 3);
  assert.deepEqual([count(b), texts(b.cpu)], [3, ['warning: Timer1\'s own crystal (T1CON\'s T1OSCEN) is not emulated: its clock is RB7\'s level, given from outside']]);
  const c = mcuOf();
  c.timer1.crystal(32768);
  wr(c, { TRISB: 0, PORTB: 0xff, T1CON: 0x0b });
  assert.deepEqual(['RB5', 'RB6', 'RB7'].map((p) => c.ports.driven.get(p)), [1, null, null]);
  c.ports.setInput('RB6', 1);
  assert.equal(c.cpu.rd(R.PORTB) & 0xc0, 0);
  c.runTo(1000 * MS);
  assert.ok(Math.abs(count(c) - 32768) <= 1, `${count(c)}`);
  assert.deepEqual(texts(c.cpu), []);
});

test('#10068 CCP1\'s PWM on RB3: 1 kHz, a quarter on; RB3 an input in TRISB said', () => {
  const pwm = (trisb) => {
    const mcu = mcuOf(), edges = [];
    mcu.ports.onChange((pin, v, t) => { if (pin === 'RB3') edges.push([v, t / US]); });
    wr(mcu, { TRISB: trisb, PR2: 249, CCPR1L: 62, CCP1CON: 0x2c, T2CON: 0x05 });   // (62.5 of 250 counts, 4 us each)
    mcu.runTo(3 * MS);
    return [edges.map(([v, t]) => [v, +t.toFixed(2)]), texts(mcu.cpu)];
  };
  const [edges, said] = pwm(0xf7), first = edges.findIndex(([v]) => v === 1);
  assert.deepEqual(said, []);
  const from = edges[first][1], at = edges.slice(first, first + 4).map(([v, t]) => [v, +(t - from).toFixed(2)]);
  assert.deepEqual(at, [[1, 0], [0, 250], [1, 1000], [0, 1250]]);
  assert.deepEqual(pwm(0xff), [[], ['warning: CCP1\'s PWM runs with RB3 an input in TRISB: the pin does not show it']]);
  const mcu = mcuOf();
  wr(mcu, { CCP1CON: 0x05 });
  assert.deepEqual(texts(mcu.cpu), ['warning: CCP1 in the capture mode (CCP1M 0101) is not emulated: RB3 stays a port']);
});

test('#10068 the USART: sent on RB2, received on RB1, at 9600 baud from 4 MHz (SPBRG 25, BRGH 1); the synchronous mode said', () => {
  const mcu = mcuOf(), sent = [];
  mcu.ports.onChange((pin, v, t) => { if (pin === 'RB2') sent.push([v, t]); });
  wr(mcu, { SPBRG: 25, TXSTA: 0x24, RCSTA: 0x90, TXREG: 0x55 });
  mcu.runTo(2 * MS);
  // (0x55: a change at each bit, the start bit's to the stop bit's)
  const bits = sent.slice(1);
  assert.deepEqual([sent[0][0], bits.map(([v]) => v).join('')], [1, '0101010101']);
  assert.deepEqual(bits.slice(1).map(([, t], i) => (t - bits[i][1]) / US), Array(9).fill(104));
  const at = mcu.time, frame = [0, 1, 1, 0, 0, 0, 1, 0, 1, 1];   // (0xA3, the low bit first)
  frame.forEach((v, i) => mcu.scheduleTime(at + i * 104 * US, () => mcu.ports.setInput('RB1', v)));
  mcu.ports.setInput('RB1', 1);
  mcu.runTo(at + 2 * MS);
  assert.deepEqual([mcu.get('PIR1') & 0x20, mcu.cpu.rd(R.RCREG), mcu.cpu.rd(R.PIR1) & 0x20, texts(mcu.cpu)], [0x20, 0xa3, 0, []]);
  wr(mcu, { TXSTA: 0x10 });
  assert.deepEqual(texts(mcu.cpu), ['warning: the USART\'s synchronous modes (TXSTA\'s SYNC) are not emulated: RB2 and RB1 stay ports']);
});

test('#10068 OPTION and TRIS, the older family\'s instructions, load W whatever the bank (section 15); TRIS for a port it has not is none', () => {
  const mcu = mcuOf([['MOVLW', 0x5a], 0x0062, ['MOVLW', 0xd1], 0x0065, ['BSF', 3, 5], ['MOVLW', 0x3c], 0x0066, 0x0067]);
  mcu.runTo(20 * US);
  assert.deepEqual([mcu.get('OPTION_REG'), mcu.get('TRISA'), mcu.get('TRISB')], [0x5a, 0xf1, 0x3c]);
  assert.deepEqual(texts(mcu.cpu), ['warning: PC 0x0007: no instruction has this opcode (0x0067): done as a NOP']);
});

// ---- the internal oscillator
// RB0 toggled for ever, 4 cycles a change: [the time of each change (us)], after `first` lines
const toggles = (first, until, more = {}) => {
  const n = first.length + 5;
  const node = new Pic16Node({ device: PIC16F628A, config: INT, program: words([['BSF', 3, 5], ['BCF', 6, 0], ...first, ['BCF', 3, 5], ['MOVLW', 1], ['XORWF', 6, 1], ['NOP'], ['GOTO', n - 1]]), ...more });
  const { outputs } = node.run(until);
  return { node, at: outputs.filter((o) => o.pin === 'RB0').slice(1).map((o) => o.t / US) };
};
const gaps = (at) => at.slice(1).map((t, i) => +(t - at[i]).toFixed(3));

test('#10068 INTOSC runs at 4 MHz whatever the board\'s clock is; a crystal at the board\'s', () => {
  assert.deepEqual([...new Set(gaps(toggles([], 1 * MS, { fosc: 20e6 }).at))], [4]);
  assert.deepEqual([...new Set(gaps(toggles([], 1 * MS, { fosc: 20e6, config: XT }).at))], [0.8]);
});

test('#10068 OSCF 0: 48 kHz (section 14.2.8), after two clocks of the old speed and eight of the new; the same in one run or in many', () => {
  const slow = 4e6 / 48e3;                     // (a cycle, us)
  const { node, at } = toggles([['BCF', 0x0e, 3]], 20 * MS);
  assert.deepEqual([...new Set(gaps(at).map((g) => +g.toFixed(1)))], [+(4 * slow).toFixed(1)]);
  // three cycles at 1 us (BSF, BCF, BCF), the change, then BCF, MOVLW, XORWF (its write at its first cycle's end)
  assert.ok(Math.abs(at[0] - (3 + 2 / 4 + 8 / 0.048 + 3 * slow)) < 0.01, `${at[0]}`);
  assert.deepEqual([node.mcu.fosc, node.messages()], [48e3, []]);
  const cut = new Pic16Node({ device: PIC16F628A, config: INT, program: node.mcu.cpu.prog }), out = [];
  for (let t = 0; t < 20 * MS; t += 0.37 * MS) out.push(...cut.run(Math.min(t + 0.37 * MS, 20 * MS)).outputs);
  assert.deepEqual(out.filter((o) => o.pin === 'RB0').slice(1).map((o) => o.t / US), at);
  // (a crystal's: OSCF changes nothing)
  assert.deepEqual([...new Set(gaps(toggles([['BCF', 0x0e, 3]], 1 * MS, { config: XT }).at))], [4]);
});

test('#10068 at 48 kHz: what comes from outside and what has its own clock keep their time (an input, Timer1\'s crystal, the watchdog); a reset brings 4 MHz back', () => {
  const lines = [['BSF', 3, 5], ['BCF', 0x0e, 3], ['BCF', 3, 5], ['MOVLW', 0x0b], ['MOVWF', 0x10]];
  const node = new Pic16Node({ device: PIC16F628A, config: INT, program: words([...lines, ['GOTO', 5]]) }), { mcu } = node;
  mcu.timer1.crystal(32768);
  const seen = [];
  mcu.ports.onLevel('RB0', (v) => seen.push([v, mcu.eventTime / MS]));
  node.run(500 * MS, [{ pin: 'RB0', t: 200 * MS, value: 1 }]);
  assert.ok(seen.length === 1 && Math.abs(seen[0][1] - 200) < 0.1, `${seen}`);
  const n = mcu.cpu.rd(R.TMR1L) | (mcu.cpu.rd(R.TMR1H) << 8);
  assert.ok(Math.abs(n - 16384) <= 16, `${n}`);
  mcu.masterClear();
  assert.deepEqual([mcu.fosc, mcu.get('PCON') & 8, node.messages()], [4e6, 8, []]);
  // the watchdog: 18 ms at either speed, its message at its own time
  for (const slow of [false, true]) {
    const w = new Pic16Node({ device: PIC16F628A, config: INT | 4, program: words([['BSF', 3, 5], ['BCF', 0x81 & 0x7f, 3], ...(slow ? [['BCF', 0x0e, 3]] : []), ['GOTO', slow ? 3 : 2]]) });
    w.run(19 * MS);
    const said = w.messages();
    assert.deepEqual(said.map((m) => m.text), ['the watchdog timed out: the device resets (CLRWDT in the program\'s loop, or WDTEN off in its configuration word)']);
    assert.ok(Math.abs(said[0].time / MS - 18) < 0.1, `${said[0].time / MS} ms`);
  }
});

test('#10068 asleep, INTOSC wakes in 6 us (table 14-3)', () => {
  const node = new Pic16Node({ device: PIC16F628A, config: INT, program: words([['MOVLW', 0x10], ['MOVWF', 0x0b], ['BSF', 3, 5], ['BCF', 6, 1], ['BCF', 3, 5], ['SLEEP'], ['BSF', 6, 1], ['GOTO', 7]]) });
  const { outputs } = node.run(200 * US, [{ pin: 'RB0', t: 100 * US, value: 1 }]);
  const up = outputs.find((o) => o.pin === 'RB1' && o.value === 1).t / US;
  assert.ok(up >= 107 && up <= 109, `${up} us`);
  assert.deepEqual(node.messages(), []);
});
