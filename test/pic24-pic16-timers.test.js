// The PIC16F877A's timers and watchdog (#5506, packages/silinx-pic24/src/pic16/timers.js, wdt.js; DS39582C sections 5
// to 7, 14.13): their counts cycle by cycle, prescalers, external clocks, overflows and matches, in Sleep; the
// watchdog's time-out with its postscaler. The expected values are computed from the sections' rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pic16f877a } from '../packages/silinx-pic24/src/pic16/index.js';
import { op, words, steps, texts, R } from './pic24-pic16-lib.mjs';

const HS = 0x3f3a, RC_WDT = 0x3f3f;
const mcuWith = (lines = [], options = {}) => {
  const program = words(lines);
  while (program.length < 0x1fff) program.push(op('NOP'));
  program.push(op('GOTO', 0x7ff));
  return new Pic16f877a({ program, config: HS, ...options });
};
const write = (mcu, name, v) => mcu.cpu.wr(R[name], v);
const read = (mcu, name) => mcu.cpu.rd(R[name]);

test('#5506 Timer0 after MOVWF TMR0: the two cycles inhibited, then one a cycle; its overflow sets TMR0IF', () => {
  const mcu = mcuWith([['MOVWF', 1], ...Array(5).fill(['MOVF', 1, 0])]);
  write(mcu, 'OPTION_REG', 0xd8);   // the prescaler the watchdog's
  mcu.cpu.w = 0xfd;
  steps(mcu.cpu);
  const seen = Array.from({ length: 5 }, () => { steps(mcu.cpu); return mcu.cpu.w; });
  assert.deepEqual(seen, [0xfd, 0xfd, 0xfd, 0xfe, 0xff]);
  assert.equal(mcu.get('INTCON') & 4, 4);
  assert.equal(read(mcu, 'TMR0'), 0);
});

test('#5506 Timer0\'s prescalers, 1:2 to 1:256: an overflow each 256 of them', () => {
  for (let ps = 0; ps < 8; ps++) {
    const mcu = mcuWith();
    write(mcu, 'OPTION_REG', 0xd0 | ps);
    const at = [];
    const set = mcu.cpu.setFlag.bind(mcu.cpu);
    mcu.cpu.setFlag = (a, bits, on) => { if (a === R.INTCON && bits === 4) at.push(mcu.cpu.now); set(a, bits, on); };
    mcu.cpu.run(2 * 256 * (2 << ps) + 1);
    assert.deepEqual(at, [1, 2].map((k) => k * 256 * (2 << ps)), `PS ${ps}`);
  }
});

test('#5506 Timer0 counts RA4\'s edges, T0SE\'s, through the prescaler; none in Sleep', () => {
  const mcu = mcuWith([['SLEEP']]);
  write(mcu, 'OPTION_REG', 0xe8);
  const pulse = (n) => { for (let i = 0; i < n; i++) { mcu.ports.setInput('RA4', 1); mcu.ports.setInput('RA4', 0); } };
  mcu.ports.setInput('RA4', 1);
  assert.equal(read(mcu, 'TMR0'), 1);
  mcu.ports.setInput('RA4', 0);
  pulse(4);
  assert.equal(read(mcu, 'TMR0'), 5);
  write(mcu, 'OPTION_REG', 0xf1);   // the falling edge, 1:4
  write(mcu, 'TMR0', 0xff);
  pulse(3);
  assert.deepEqual([read(mcu, 'TMR0'), mcu.get('INTCON') & 4], [0xff, 0]);
  pulse(1);
  assert.deepEqual([read(mcu, 'TMR0'), mcu.get('INTCON') & 4], [0, 4]);
  steps(mcu.cpu);
  pulse(8);
  assert.equal(read(mcu, 'TMR0'), 0);
});

test('#5506 Timer1: its prescalers, its two halves, stopped with TMR1ON 0; TMR1IF at 0xFFFF to 0', () => {
  for (let ps = 0; ps < 4; ps++) {
    const mcu = mcuWith();
    write(mcu, 'TMR1H', 0xff);
    write(mcu, 'TMR1L', 0xf0);
    write(mcu, 'T1CON', (ps << 4) | 1);
    mcu.cpu.run(15 << ps);
    assert.deepEqual([read(mcu, 'TMR1H'), read(mcu, 'TMR1L'), mcu.get('PIR1') & 1], [0xff, 0xff, 0]);
    mcu.cpu.run(1 << ps);
    assert.deepEqual([read(mcu, 'TMR1H'), read(mcu, 'TMR1L'), mcu.get('PIR1') & 1], [0, 0, 1]);
    write(mcu, 'T1CON', ps << 4);
    mcu.cpu.run(100);
    assert.equal(read(mcu, 'TMR1L'), 0);
  }
});

test('#5506 Timer1 as a counter: RC0\'s rising edges after a first falling one (RC1\'s with T1OSCEN); in Sleep only unsynchronised', () => {
  const pulse = (mcu, pin, n) => { for (let i = 0; i < n; i++) { mcu.ports.setInput(pin, 1); mcu.ports.setInput(pin, 0); } };
  for (const [control, pin] of [[0x03, 'RC0'], [0x0b, 'RC1']]) {
    const mcu = mcuWith([['SLEEP']]);
    write(mcu, 'T1CON', control);
    pulse(mcu, pin, 5);
    assert.equal(read(mcu, 'TMR1L'), 4, pin);
    pulse(mcu, pin === 'RC0' ? 'RC1' : 'RC0', 3);
    assert.equal(read(mcu, 'TMR1L'), 4);
    steps(mcu.cpu);
    pulse(mcu, pin, 3);
    assert.equal(read(mcu, 'TMR1L'), 4, 'synchronised: none in Sleep');
    write(mcu, 'T1CON', control | 4);
    pulse(mcu, pin, 3);
    assert.equal(read(mcu, 'TMR1L'), 7);
  }
});

test('#5506 Timer1 unsynchronised overflows in Sleep and wakes the device', () => {
  const mcu = mcuWith([['SLEEP']], { config: 0x3f3b });   // RC: no start-up
  mcu.cpu.mem[R.INTCON] = 0x40; mcu.cpu.mem[R.PIE1] = 1;
  write(mcu, 'TMR1H', 0xff); write(mcu, 'TMR1L', 0xff);
  write(mcu, 'T1CON', 0x07);
  steps(mcu.cpu);
  mcu.ports.setInput('RC0', 1); mcu.ports.setInput('RC0', 0);
  steps(mcu.cpu);
  assert.equal(mcu.cpu.sleeping, true);
  mcu.ports.setInput('RC0', 1);
  steps(mcu.cpu);
  assert.deepEqual([mcu.cpu.sleeping, mcu.cpu.pc], [false, 1]);
});

test('#5506 Timer2: a period of PR2 + 1 times its prescaler, TMR2IF each postscaler\'s; PR2 below the count waits for 0xFF', () => {
  for (const [t2con, pre, post] of [[0x04, 1, 1], [0x05, 4, 1], [0x06, 16, 1], [0x07, 16, 1], [0x14, 1, 3], [0x7d, 4, 16]]) {
    const mcu = mcuWith();
    write(mcu, 'PR2', 9);
    write(mcu, 'T2CON', t2con);
    const cycles = 10 * pre * post;
    mcu.cpu.run(cycles - 1);
    assert.equal(mcu.get('PIR1') & 2, 0, `T2CON ${t2con}`);
    mcu.cpu.run(1);
    assert.deepEqual([mcu.get('PIR1') & 2, read(mcu, 'TMR2')], [2, 0], `T2CON ${t2con}`);
  }
  const mcu = mcuWith();
  let matches = 0;
  mcu.timer2.onMatch(() => matches++);
  write(mcu, 'T2CON', 0x04);
  mcu.cpu.run(20);
  write(mcu, 'PR2', 9);
  mcu.cpu.run(236);
  assert.deepEqual([read(mcu, 'TMR2'), matches], [0, 0]);
  mcu.cpu.run(10);
  assert.deepEqual([read(mcu, 'TMR2'), matches], [0, 1]);
});

test('#5506 the internal clocks stop in Sleep, and through the oscillator\'s start-up', () => {
  const mcu = mcuWith([['SLEEP'], ['NOP'], ['NOP']]);
  mcu.cpu.mem[R.INTCON] = 0x10;
  write(mcu, 'T1CON', 1);
  write(mcu, 'T2CON', 4);
  steps(mcu.cpu, 2);   // (asleep from cycle 1)
  mcu.cpu.addClockEvent(() => mcu.ports.setInput('RB0', 1), 5000);
  while (mcu.cpu.sleeping) mcu.cpu.step();
  steps(mcu.cpu, 2);
  assert.deepEqual([read(mcu, 'TMR1L'), read(mcu, 'TMR1H'), read(mcu, 'TMR2')], [3, 0, 3]);
});

test('#5506 a timer that wraps as it is stopped still sets its flag', () => {
  const mcu = mcuWith([['BCF', 0x10, 0], ['NOP']]);
  write(mcu, 'TMR1H', 0xff); write(mcu, 'TMR1L', 0xff);
  write(mcu, 'T1CON', 1);
  steps(mcu.cpu, 2);
  assert.deepEqual([mcu.get('PIR1') & 1, read(mcu, 'TMR1L'), read(mcu, 'TMR1H')], [1, 0, 0]);
});

test('#5506 the watchdog: 18 ms, times the postscaler; CLRWDT holds it; off by the configuration word; said once', () => {
  const resets = (mcu, ms) => { const at = []; const was = mcu.cpu.onReset; mcu.cpu.onReset = (c) => { at.push([c, Math.round(mcu.time / 1e7) / 100]); was(c); }; mcu.runTo(ms * 1e9); return at; };
  let mcu = mcuWith([['BSF', 3, 5], ['BCF', 1, 3], ['BCF', 3, 5]], { config: RC_WDT });   // PSA 0: no postscaler
  assert.deepEqual(resets(mcu, 40), [['watchdog', 18], ['watchdog', 36]]);
  assert.deepEqual(texts(mcu.cpu), ['warning: the watchdog timed out: the device resets (CLRWDT in the program\'s loop, or WDTEN off in its configuration word)']);
  mcu = mcuWith([], { config: RC_WDT });   // the reset's OPTION_REG: 1:128
  assert.deepEqual(resets(mcu, 2400), [['watchdog', 2304]]);
  mcu = mcuWith([['CLRWDT'], ['GOTO', 0]], { config: RC_WDT });
  mcu.cpu.wr(R.OPTION_REG, 0xf7);
  assert.deepEqual(resets(mcu, 60), []);
  mcu = mcuWith();
  assert.deepEqual([resets(mcu, 60), texts(mcu.cpu)], [[], []]);
});

test('#5506 the watchdog wakes the device from Sleep: no reset, TO and PD 0, nothing said', () => {
  const mcu = mcuWith([['SLEEP'], ['NOP']], { config: RC_WDT });
  mcu.cpu.wr(R.OPTION_REG, 0xf7);
  steps(mcu.cpu, 2);
  assert.deepEqual([mcu.cpu.sleeping, mcu.cpu.pc, mcu.get('STATUS') & 0x18, Math.round(mcu.time / 1e9), texts(mcu.cpu)], [false, 1, 0, 18, []]);
});

test('#5506 asleep, runTo ends at its time, not at the next event (the watchdog\'s, 2.3 s away)', () => {
  const mcu = mcuWith([['SLEEP']], { config: RC_WDT });
  mcu.runTo(1e9);
  assert.deepEqual([mcu.cpu.sleeping, mcu.time], [true, 1e9]);
  mcu.runTo(1.5e9);
  assert.deepEqual([mcu.cpu.sleeping, mcu.time, texts(mcu.cpu)], [true, 1.5e9, []]);
});
