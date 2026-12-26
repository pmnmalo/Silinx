// The PIC18F452's timers and CCP modules (#5506, packages/silinx-pic24/src/pic18/timers.js, ccp.js; DS39564C sections 10 to 14):
// the counts, the prescalers, the 16-bit reads and writes, the external clocks, Sleep; the captures, the compares with their
// special event, the PWM. The expected values are computed from the sections' rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mcuWith, write, read, raised, steps, texts, R } from './pic24-pic18-lib.mjs';

const pulse = (mcu, pin, n = 1) => { for (let i = 0; i < n; i++) { mcu.ports.setInput(pin, 1); mcu.ports.setInput(pin, 0); } };
const wide = (mcu, n) => { const low = read(mcu, `TMR${n}L`); return (read(mcu, `TMR${n}H`) << 8) | low; };

test('#5506 Timer0 of 8 and of 16 bits, each prescaler: an overflow each 2^8 or 2^16 of its counts', () => {
  for (const bits of [8, 16]) for (let ps = -1; ps < 8; ps++) {
    const mcu = mcuWith(), rate = ps < 0 ? 1 : 2 << ps, whole = rate * 2 ** bits;
    write(mcu, 'T0CON', 0x80 | (bits === 8 ? 0x40 : 0) | (ps < 0 ? 8 : ps));
    // (near the first overflow: the count written, its two cycles inhibited)
    write(mcu, 'TMR0H', 0xff);
    write(mcu, 'TMR0L', 0xfe);
    const at = raised(mcu, 'INTCON', 4);
    mcu.cpu.run(bits === 8 ? 2 * whole + 2 * rate + 3 : 2 * rate + 3);
    assert.deepEqual(at, (bits === 8 ? [0, 1, 2] : [0]).map((k) => 2 + 2 * rate + k * whole), `${bits} bits, PS ${ps}`);
  }
});

test('#5506 Timer0\'s 16 bits: TMR0H a buffer, TMR0L\'s read fills it, its write takes it', () => {
  const mcu = mcuWith();
  write(mcu, 'T0CON', 0x88);
  write(mcu, 'TMR0H', 0x12);
  assert.equal(mcu.timer0.counter.value, 0);
  write(mcu, 'TMR0L', 0xf0);
  assert.equal(mcu.timer0.counter.value, 0x12f0);
  mcu.cpu.run(2 + 0x20);
  assert.equal(read(mcu, 'TMR0H'), 0x12);
  assert.equal(read(mcu, 'TMR0L'), 0x10);
  assert.equal(read(mcu, 'TMR0H'), 0x13);
});

// each timer's 16 bits loaded as a program does: its high byte's buffer, then its low byte by `name`; what it holds, its buffer
const loaded = (n, name, { con, before = 0xab00 }) => {
  const f = (r) => R[r] & 0xff, mcu = mcuWith([['MOVLW', 0x12], ['MOVWF', f(`TMR${n}H`)], ['MOVLW', 0x34], name === 'MOVFF' ? [name, R.WREG, R[`TMR${n}L`]] : [name, f(`TMR${n}L`)]]);
  write(mcu, n ? `T${n}CON` : 'T0CON', con);
  write(mcu, `TMR${n}H`, before >> 8);
  write(mcu, `TMR${n}L`, before & 0xff);
  steps(mcu.cpu, 4);
  assert.deepEqual(texts(mcu.cpu), []);
  return [mcu[`timer${n}`].counter.value, mcu.get(`TMR${n}H`)];
};
for (const [n, con] of [[0, 0x08], [1, 0x80], [3, 0x80]]) {
  test(`#10948 Timer${n}'s 16 bits loaded by MOVWF, CLRF, SETF and MOVFF to TMR${n}L: the high byte is TMR${n}H's buffer`, () => {
    const load = (name, options) => loaded(n, name, { con, ...options });
    assert.deepEqual(['MOVWF', 'CLRF', 'SETF', 'MOVFF'].map((name) => load(name)), [[0x1234, 0x12], [0x1200, 0x12], [0x12ff, 0x12], [0x1234, 0x12]]);
    // (an instruction that uses what it reads takes the timer's high byte: NEGF)
    assert.deepEqual(load('NEGF', { before: 0xab01 }), [0xabff, 0xab]);
  });
}

test('#10948 with no buffer (Timer0 of 8 bits, RD16 0) the same instructions write the low byte alone', () => {
  assert.deepEqual(['MOVWF', 'CLRF', 'SETF'].map((name) => loaded(0, name, { con: 0x48 })[0]), [0x34, 0, 0xff]);
  for (const n of [1, 3]) assert.deepEqual(['MOVWF', 'CLRF', 'SETF'].map((name) => loaded(n, name, { con: 0 })[0]), [0x1234, 0x1200, 0x12ff]);
});

test('#5506 Timer0 stopped by TMR0ON; its counts of RA4\'s edges, none in Sleep; after a reset it counts RA4', () => {
  const mcu = mcuWith([['SLEEP']]);
  write(mcu, 'T0CON', 0x48);
  mcu.cpu.pc = 0x100;   // (NOPs, not the SLEEP yet)
  mcu.cpu.run(10);
  assert.equal(read(mcu, 'TMR0L'), 0);
  write(mcu, 'T0CON', 0xe8);
  pulse(mcu, 'RA4', 3);
  assert.equal(read(mcu, 'TMR0L'), 3);
  write(mcu, 'T0CON', 0xf1);   // the falling edge, 1:4
  pulse(mcu, 'RA4', 8);
  assert.equal(read(mcu, 'TMR0L'), 5);
  mcu.masterClear();
  assert.deepEqual([read(mcu, 'T0CON'), read(mcu, 'TMR0L')], [0xff, 5]);
  write(mcu, 'T0CON', 0xe8);
  steps(mcu.cpu);
  assert.ok(mcu.cpu.sleeping);
  pulse(mcu, 'RA4', 4);
  assert.equal(read(mcu, 'TMR0L'), 5);
});

test('#5506 Timer1 and Timer3, each prescaler: overflows, and their own flags', () => {
  for (const [n, reg, bit] of [[1, 'PIR1', 1], [3, 'PIR2', 2]]) for (let ps = 0; ps < 4; ps++) {
    const mcu = mcuWith(), at = raised(mcu, reg, bit);
    write(mcu, `TMR${n}H`, 0xff);
    write(mcu, `TMR${n}L`, 0xf0);
    write(mcu, `T${n}CON`, 0x01 | (ps << 4));
    mcu.cpu.run((16 << ps) + (0x10000 << ps) + 1);
    assert.deepEqual(at, [16 << ps, (16 << ps) + (0x10000 << ps)], `Timer${n} PS ${ps}`);
  }
});

test('#5506 RD16: TMRxH a buffer for the reads and the writes of TMRxL; without it each half is its own', () => {
  for (const n of [1, 3]) {
    const mcu = mcuWith();
    write(mcu, `TMR${n}H`, 0x12);
    write(mcu, `TMR${n}L`, 0xff);
    assert.equal(wide(mcu, n), 0x12ff);
    write(mcu, `T${n}CON`, 0x81);
    assert.equal(read(mcu, `TMR${n}L`), 0xff);
    mcu.cpu.run(1);
    assert.equal(read(mcu, `TMR${n}H`), 0x12, 'the byte of the last read');
    assert.equal(wide(mcu, n), 0x1300);
    write(mcu, `TMR${n}H`, 0x45);
    assert.equal(mcu[`timer${n}`].value, 0x1300);
    write(mcu, `TMR${n}L`, 0x67);
    assert.equal(mcu[`timer${n}`].value, 0x4567);
  }
});

test('#5506 the external clock of Timer1 and Timer3: from the first falling edge; in Sleep only unsynchronised', () => {
  const mcu = mcuWith([['SLEEP']]);
  write(mcu, 'T1CON', 0x03);
  write(mcu, 'T3CON', 0x07);
  pulse(mcu, 'RC0', 4);
  assert.deepEqual([wide(mcu, 1), wide(mcu, 3)], [3, 3]);
  steps(mcu.cpu);
  pulse(mcu, 'RC0', 5);
  assert.deepEqual([wide(mcu, 1), wide(mcu, 3)], [3, 8]);
});

test('#5506 Timer1\'s crystal counts Timer1 and Timer3 at its own frequency, asleep too; its pins read as 0', () => {
  const mcu = mcuWith([['SLEEP'], ['BRA', -2]], { bytes: { 1: 0x24 } });
  mcu.timer1.crystal(32768);
  mcu.ports.setInput('RC0', 1);
  write(mcu, 'T1CON', 0x0f);
  write(mcu, 'T3CON', 0x37);   // 1:8
  mcu.runTo(1e12 / 2);
  assert.equal(read(mcu, 'PORTC') & 3, 0);
  assert.ok(Math.abs(wide(mcu, 1) - 16384) <= 1, `${wide(mcu, 1)}`);
  assert.ok(Math.abs(wide(mcu, 3) - 2048) <= 1, `${wide(mcu, 3)}`);
  assert.deepEqual(texts(mcu.cpu), []);
});

test('#5506 Timer2 matches PR2, its prescaler and postscaler: TMR2IF', () => {
  for (const [ck, rate] of [[0, 1], [1, 4], [2, 16], [3, 16]]) for (const post of [0, 2, 15]) {
    const mcu = mcuWith(), at = raised(mcu, 'PIR1', 2);
    write(mcu, 'PR2', 24);
    write(mcu, 'T2CON', 0x04 | ck | (post << 3));
    const each = 25 * rate * (post + 1);
    mcu.cpu.run(2 * each);
    assert.deepEqual(at, [each, 2 * each]);
  }
});

// ---- the CCP modules
test('#5506 the captures: each mode\'s edges, the timer that T3CON chooses, CCP2 on RC1 or RB3', () => {
  for (const ccp2mx of [1, 0]) for (const [n, pin, flag] of [[1, 'RC2', ['PIR1', 4]], [2, ccp2mx ? 'RC1' : 'RB3', ['PIR2', 1]]]) {
    for (const [mode, edge, every] of [[4, 0, 1], [5, 1, 1], [6, 1, 4], [7, 1, 16]]) for (const [t3, of3] of [[0x00, false], [0x08, n === 2], [0x40, true], [0x48, true]]) {
      const mcu = mcuWith([], { bytes: { 5: ccp2mx } }), at = raised(mcu, ...flag);
      write(mcu, 'TMR3H', 0x40);
      write(mcu, 'T3CON', t3 | 1);
      write(mcu, 'T1CON', 1);
      write(mcu, `CCP${n}CON`, mode);
      const expected = [];
      for (let i = 1; i <= 2 * every; i++) for (const level of [1, 0]) {
        mcu.cpu.run(10);
        if (level === edge && i % every === 0) expected.push(mcu.cpu.cycles);
        mcu.ports.setInput(pin, level);
      }
      assert.deepEqual(at, expected, `CCP${n} mode ${mode}`);
      assert.equal((read(mcu, `CCPR${n}H`) << 8) | read(mcu, `CCPR${n}L`), expected.at(-1) + (of3 ? 0x4000 : 0), `CCP${n} T3CON ${t3}`);
      assert.deepEqual(texts(mcu.cpu), []);
    }
  }
});

test('#5506 the compares: the output set, cleared, toggled or left, the flag, at the timer\'s count, each round of it', () => {
  for (const [mode, before, after, again] of [[8, 0, 1, 1], [9, 1, 0, 0], [2, 0, 1, 0], [10, 1, 1, 1]]) {
    const mcu = mcuWith(), at = raised(mcu, 'PIR1', 4), level = () => mcu.ports.driven.get('RC2');
    write(mcu, 'TRISC', 0xfb);
    write(mcu, 'LATC', 0x04);
    write(mcu, 'CCPR1H', 0x01);
    write(mcu, 'CCPR1L', 0x00);
    write(mcu, 'CCP1CON', mode);
    write(mcu, 'T1CON', 0x11);   // 1:2
    mcu.cpu.run(511);
    assert.equal(level(), before, `mode ${mode}`);
    mcu.cpu.run(2);
    assert.equal(level(), after, `mode ${mode}`);
    mcu.cpu.run(0x20000);
    assert.equal(level(), again, `mode ${mode}`);
    assert.deepEqual(at, [512, 512 + 0x20000]);
    write(mcu, 'CCP1CON', 0);
    assert.equal(level(), 1, 'the port\'s latch again');
  }
});

test('#5506 a compare on Timer3 counting an external clock', () => {
  const mcu = mcuWith(), at = raised(mcu, 'PIR2', 1);
  write(mcu, 'T3CON', 0x4b);
  write(mcu, 'CCPR2L', 3);
  write(mcu, 'CCP2CON', 10);
  mcu.ports.setInput('RC0', 1);
  mcu.ports.setInput('RC0', 0);
  pulse(mcu, 'RC0', 2);
  assert.equal(at.length, 0);
  pulse(mcu, 'RC0', 1);
  assert.equal(at.length, 1);
});

test('#5506 the special event: the timer\'s period is CCPRx + 1 counts, with no overflow\'s flag; CCP2\'s starts a conversion', () => {
  for (const n of [1, 2]) for (const t of [1, 3]) for (const ps of [0, 3]) {
    const mcu = mcuWith(), at = raised(mcu, ...(n === 1 ? ['PIR1', 4] : ['PIR2', 1]));
    const over = raised(mcu, ...(t === 1 ? ['PIR1', 1] : ['PIR2', 2])), rate = 1 << ps, period = 1000 * rate;
    write(mcu, 'ADCON0', 0x81);
    const converted = raised(mcu, 'PIR1', 0x40);
    write(mcu, `CCPR${n}H`, 999 >> 8);
    write(mcu, `CCPR${n}L`, 999 & 0xff);
    write(mcu, `CCP${n}CON`, 11);
    if (t === 3) write(mcu, 'T3CON', 0x41 | (ps << 4)); else write(mcu, 'T1CON', 0x01 | (ps << 4));
    mcu.cpu.run(3 * period - 1);
    assert.deepEqual(at, [1, 2, 3].map((k) => k * period - rate), `CCP${n} Timer${t}`);
    assert.deepEqual(over, []);
    // (12 TAD of Fosc / 32: 96 cycles)
    assert.deepEqual(converted, n === 2 ? at.map((c) => c + 96).filter((c) => c < 3 * period) : []);
    assert.deepEqual(texts(mcu.cpu), []);
  }
});

test('#5506 a write of the timer takes precedence over the special event\'s reset', () => {
  const mcu = mcuWith();
  write(mcu, 'CCPR1L', 10);
  write(mcu, 'CCP1CON', 11);
  write(mcu, 'T1CON', 0x01);
  mcu.cpu.run(10);
  write(mcu, 'TMR1L', 20);
  mcu.cpu.run(5);
  assert.equal(wide(mcu, 1), 25);
});

test('#5506 the PWM: its period and its duty in quarters of a cycle, on the pin when TRIS makes it an output', () => {
  for (const [n, pin] of [[1, 'RC2'], [2, 'RC1']]) for (const duty of [0, 1, 50, 399, 400, 1023]) {
    const mcu = mcuWith(), edges = [];
    write(mcu, 'TRISC', 0xf9);
    mcu.ports.onChange((p, value, t) => { if (p === pin) edges.push([value, t / 1e6]); });
    write(mcu, 'PR2', 99);
    write(mcu, `CCPR${n}L`, duty >> 2);
    write(mcu, `CCP${n}CON`, 0x0c | ((duty & 3) << 4));
    write(mcu, 'T2CON', 0x04);
    mcu.cpu.run(299);
    const expected = duty === 0 ? [] : duty >= 400 ? [[1, 100]] : [[1, 100], [0, 100 + duty / 4], [1, 200], [0, 200 + duty / 4]];
    assert.deepEqual(edges, expected.filter(([, t]) => t <= 299), `CCP${n} duty ${duty}`);
    assert.equal(read(mcu, `CCPR${n}H`), duty >> 2);
    write(mcu, `CCPR${n}H`, 0x77);
    assert.equal(read(mcu, `CCPR${n}H`), duty >> 2, 'read-only');
    assert.deepEqual(texts(mcu.cpu), []);
  }
});

test('#5506 the CCP modules\' warnings: a reserved mode, a PWM on an input', () => {
  const mcu = mcuWith();
  write(mcu, 'CCP1CON', 1);
  write(mcu, 'CCP2CON', 12);
  write(mcu, 'T2CON', 4);
  mcu.cpu.run(300);
  assert.deepEqual(texts(mcu.cpu), [
    'warning: CCP1CON\'s CCP1M 0001 is reserved: the module does nothing',
    'warning: CCP2\'s PWM runs with RC1 an input in TRISC: the pin does not show it',
  ]);
});
