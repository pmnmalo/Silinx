// The PIC18F452's ports, clock and watchdog (#5506, packages/silinx-pic24/src/pic18/ports.js, mcu.js, wdt.js; DS39564C sections
// 2, 9 and 19.2): PORT, LAT and TRIS, the analog pins, the pull-ups, the external interrupts and the change one, the pins the
// configuration takes; the PLL, the start-up after Sleep, the switch to Timer1's oscillator; the watchdog's times.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mcuWith, write, read, steps, texts, R } from './pic24-pic18-lib.mjs';

test('#5506 a write of PORT or LAT sets the latch; PORT reads the pins, LAT the latch', () => {
  const mcu = mcuWith();
  write(mcu, 'TRISC', 0xf0);
  write(mcu, 'LATC', 0xa5);
  assert.equal(read(mcu, 'LATC'), 0xa5);
  assert.equal(read(mcu, 'PORTC'), 0x05);
  mcu.ports.setInput('RC6', 1);
  assert.equal(read(mcu, 'PORTC'), 0x45);
  write(mcu, 'PORTC', 0x3a);
  assert.deepEqual([read(mcu, 'LATC'), read(mcu, 'PORTC')], [0x3a, 0x4a]);
  assert.deepEqual(['RC0', 'RC1', 'RC4'].map((p) => mcu.ports.driven.get(p)), [0, 1, null]);
  assert.deepEqual(texts(mcu.cpu), []);
});

test('#5506 BSF on PORT takes the levels of the pins into the latch, on LAT it does not', () => {
  for (const [name, latch] of [['PORTC', 0x01], ['LATC', 0x03]]) {
    const mcu = mcuWith([['BSF', R[name] & 0xff, 0, 0]]);
    write(mcu, 'LATC', 0x02);   // (RC1 an input at 0, its latch at 1)
    steps(mcu.cpu);
    assert.equal(read(mcu, 'LATC'), latch, name);
  }
});

test('#5506 the latches are kept through a reset, the TRIS set', () => {
  const mcu = mcuWith();
  for (const p of 'ABCDE') { write(mcu, `TRIS${p}`, 0); write(mcu, `LAT${p}`, 0x55); }
  mcu.masterClear();
  assert.deepEqual([...'ABCDE'].map((p) => [read(mcu, `LAT${p}`), read(mcu, `TRIS${p}`)]), [[0x55, 0x7f], [0x55, 0xff], [0x55, 0xff], [0x55, 0xff], [0x05, 0x07]]);
  assert.equal(mcu.ports.driven.get('RC0'), null);
});

test('#5506 ADCON1 makes the pins analog: they read as 0 (register 17-2, each of its 16 values)', () => {
  const pins = ['RE2', 'RE1', 'RE0', 'RA5', 'RA3', 'RA2', 'RA1', 'RA0'];
  const digital = ['', '', 'DDD', 'DDD', 'DDDD D  ', 'DDDD D  ', 'DDDDDDDD', 'DDDDDDDD', '', 'DD', 'DD', 'DD', 'DDD', 'DDDD', 'DDDDDDD ', 'DDDD  D '];
  digital.forEach((row, pcfg) => {
    const mcu = mcuWith();
    for (const p of pins) mcu.ports.setInput(p, 1);
    write(mcu, 'ADCON1', pcfg);
    const on = pins.map((p) => (read(mcu, `PORT${p[1]}`) >> p[2]) & 1);
    assert.deepEqual(on, pins.map((_, i) => (row[i] === 'D' ? 1 : 0)), `PCFG ${pcfg}`);
  });
});

test('#5506 RA4 is an open drain; RA6 a port\'s pin only in the modes that give it', () => {
  const mcu = mcuWith();
  write(mcu, 'TRISA', 0);
  write(mcu, 'LATA', 0x50);
  assert.deepEqual([mcu.ports.driven.get('RA4'), mcu.ports.driven.get('RA6')], [null, null]);
  mcu.ports.setInput('RA6', 1);
  assert.equal(read(mcu, 'PORTA') & 0x40, 0);
  for (const fosc of [0x25, 0x27]) {   // (EC and RC with RA6)
    const io = mcuWith([], { bytes: { 1: 0x20 | (fosc & 7) } });
    write(io, 'TRISA', 0);
    write(io, 'LATA', 0x40);
    assert.equal(io.ports.driven.get('RA6'), 1);
    assert.equal(read(io, 'PORTA') & 0x40, 0x40);
  }
});

test('#5506 PORTB\'s pull-ups by RBPU, on the inputs alone', () => {
  const mcu = mcuWith();
  assert.equal(read(mcu, 'PORTB'), 0);
  write(mcu, 'TRISB', 0xfe);
  write(mcu, 'INTCON2', 0x75);
  assert.equal(read(mcu, 'PORTB'), 0xfe);
  mcu.ports.setInput('RB7', 0);
  assert.equal(read(mcu, 'PORTB'), 0x7e);
});

test('#5506 INT0, INT1 and INT2 at the edge that INTCON2 chooses', () => {
  for (const [pin, edge, reg, flag] of [['RB0', 0x40, 'INTCON', 0x02], ['RB1', 0x20, 'INTCON3', 0x01], ['RB2', 0x10, 'INTCON3', 0x02]]) {
    for (const rising of [true, false]) {
      const mcu = mcuWith();
      write(mcu, 'INTCON2', rising ? 0xf5 : 0xf5 & ~edge);
      const seen = [1, 0].map((v) => { mcu.ports.setInput(pin, v); const f = mcu.get(reg) & flag; mcu.cpu.mem[R[reg]] &= ~flag; return f; });
      assert.deepEqual(seen, rising ? [flag, 0] : [0, flag], `${pin} ${rising}`);
    }
  }
});

test('#5506 INT1 wakes the device and is served at the low priority\'s vector', () => {
  const mcu = mcuWith({ 0: [['SLEEP'], ['BRA', -2]], 0x18: [['SETF', 0x10], ['BRA', -1]] }, { bytes: { 1: 0x24 } });
  write(mcu, 'RCON', 0x9c);
  write(mcu, 'INTCON', 0xc0);
  write(mcu, 'INTCON3', 0x08);   // INT1IE, low
  mcu.runTo(1e8);
  assert.ok(mcu.cpu.sleeping);
  mcu.ports.setInput('RB1', 1);
  mcu.runTo(2e8);
  assert.equal(mcu.cpu.mem[0x10], 0xff);
  assert.deepEqual(texts(mcu.cpu), []);
});

test('#5506 the PORTB change interrupt: a mismatch sets RBIF until PORTB is read; outputs excluded', () => {
  const mcu = mcuWith();
  write(mcu, 'TRISB', 0x7f);
  const flag = () => mcu.get('INTCON') & 1;
  const clear = () => write(mcu, 'INTCON', 0);
  read(mcu, 'PORTB');
  write(mcu, 'LATB', 0x80);
  assert.equal(flag(), 0, 'an output');
  mcu.ports.setInput('RB3', 1);
  assert.equal(flag(), 0, 'RB3 is none of its pins');
  mcu.ports.setInput('RB4', 1);
  assert.equal(flag(), 1);
  clear();
  assert.equal(flag(), 1, 'the mismatch is still there');
  read(mcu, 'PORTB');
  clear();
  assert.equal(flag(), 0);
});

test('#11005 an instruction that writes PORTB ends the mismatch by the read before it; MOVFF to PORTB, which has none, does not', () => {
  const f = R.PORTB & 0xff, after = (line) => {
    const mcu = mcuWith([line]);
    read(mcu, 'PORTB');
    mcu.ports.setInput('RB4', 1);
    assert.equal(mcu.get('INTCON') & 1, 1);
    steps(mcu.cpu);
    write(mcu, 'INTCON', 0);
    assert.deepEqual(texts(mcu.cpu), []);
    return [mcu.get('INTCON') & 1, mcu.get('LATB')];
  };
  assert.deepEqual([['MOVWF', f], ['CLRF', f], ['SETF', f], ['BSF', f, 0], ['MOVF', f, 0]].map(after), [[0, 0], [0, 0], [0, 0xff], [0, 0x11], [0, 0]]);
  assert.deepEqual([['MOVFF', 0x20, R.PORTB], ['MOVFF', R.PORTB, 0x20], ['MOVWF', R.LATB & 0xff]].map(after), [[1, 0], [0, 0], [1, 0]]);
});

test('#5506 the pins the configuration takes are not driven, and it is said', () => {
  const mcu = mcuWith([], { bytes: { 6: 0x05 } });   // LVP, the debugger
  write(mcu, 'TRISB', 0);
  write(mcu, 'LATB', 0xff);
  assert.deepEqual(['RB4', 'RB5', 'RB6', 'RB7'].map((p) => mcu.ports.driven.get(p)), [1, null, null, null]);
  assert.deepEqual(texts(mcu.cpu), [
    'warning: RB5 is low-voltage programming (LVP)\'s in the configuration: the program does not drive it',
    'warning: RB6 is the in-circuit debugger\'s in the configuration: the program does not drive it',
    'warning: RB7 is the in-circuit debugger\'s in the configuration: the program does not drive it',
  ]);
  write(mcu, 'TRISB', 0xff);
  write(mcu, 'INTCON2', 0x75);
  assert.equal(read(mcu, 'PORTB'), 0xdf, 'no pull-up on RB5');
});

test('#5506 what is not emulated is said: the Parallel Slave Port, the low-voltage detect', () => {
  const mcu = mcuWith();
  write(mcu, 'TRISE', 0x17);
  write(mcu, 'LVDCON', 0x15);
  assert.deepEqual(texts(mcu.cpu), [
    'warning: the Parallel Slave Port (TRISE\'s PSPMODE) is not emulated: PORTD and PORTE stay ports',
    'warning: the low-voltage detect (LVDCON\'s LVDEN) is not emulated: LVDIF stays 0',
  ]);
});

// ---- the clock
test('#5506 an instruction cycle is 4 periods of the clock, the PLL\'s four times the crystal\'s', () => {
  assert.equal(mcuWith([], { fosc: 4e6 }).cyclePs, 1e6);
  const pll = mcuWith([], { fosc: 10e6, bytes: { 1: 0x26 } });
  assert.equal(pll.cyclePs, 1e5);
  assert.deepEqual(texts(pll.cpu), []);
  assert.deepEqual(texts(mcuWith([], { fosc: 20e6, bytes: { 1: 0x26 } }).cpu), ['warning: the PLL (HS with PLL in the configuration) takes a crystal of 4 to 10 MHz, not 20 MHz']);
  assert.throws(() => mcuWith([], { fosc: 41e6 }), /the PIC18F452's clock is up to 40 MHz, not 41000000 Hz/);
});

test('#5506 the wake-up from Sleep: 1024 periods of a crystal, 2 ms more with the PLL, none with EC and RC (table 3-1)', () => {
  for (const [mode, ps] of [[0, 256e6], [1, 256e6], [2, 256e6], [3, 0], [4, 0], [5, 0], [6, 256e6 + 2e9], [7, 0]]) {
    const mcu = mcuWith([['SLEEP'], ['SETF', 0x10]], { fosc: 4e6, bytes: { 1: 0x20 | mode } });
    write(mcu, 'INTCON', 0x10);
    steps(mcu.cpu);
    const t = mcu.time;
    mcu.ports.setInput('RB0', 1);
    while (!mcu.cpu.mem[0x10]) steps(mcu.cpu);
    assert.equal(mcu.time - t - mcu.cyclePs, ps, `FOSC ${mode}`);
  }
});

const SWITCHING = { 1: 0x02 };   // HS, OSCSEN 0
test('#5506 OSCCON\'s SCS: Timer1\'s oscillator the clock after 8 of its periods, the main one after 1024 + 8 of its own', () => {
  const mcu = mcuWith([['BSF', R.OSCCON & 0xff, 0, 0], ['NOP'], ['BCF', R.OSCCON & 0xff, 0, 0], ['NOP']], { fosc: 4e6, bytes: SWITCHING });
  mcu.timer1.crystal(32768);
  write(mcu, 'T1CON', 0x08);
  const period = 1e12 / 32768, near = (a, b) => assert.ok(Math.abs(a - b) < 1, `${a} ${b}`);
  steps(mcu.cpu);
  near(mcu.time, 1e6 + 8 * period);
  steps(mcu.cpu);
  near(mcu.time, 1e6 + 12 * period);
  steps(mcu.cpu);
  near(mcu.time, 1e6 + 16 * period + 1032 * 25e4);
  steps(mcu.cpu);
  near(mcu.time, 2e6 + 16 * period + 1032 * 25e4);
  assert.deepEqual(texts(mcu.cpu), []);
});

test('#5506 SCS is forced to 0 without OSCSEN or T1OSCEN, and at a reset; with no crystal the clock stays, said', () => {
  const plain = mcuWith([]);
  write(plain, 'T1CON', 0x08);
  write(plain, 'OSCCON', 1);
  assert.equal(read(plain, 'OSCCON'), 0);
  const mcu = mcuWith([], { bytes: SWITCHING });
  mcu.timer1.crystal(32768);
  write(mcu, 'OSCCON', 1);
  assert.equal(read(mcu, 'OSCCON'), 0);
  write(mcu, 'T1CON', 0x08);
  write(mcu, 'OSCCON', 1);
  assert.deepEqual([read(mcu, 'OSCCON'), mcu.fosc], [1, 32768]);
  write(mcu, 'T1CON', 0x00);
  assert.deepEqual([read(mcu, 'OSCCON'), mcu.fosc], [0, 4e6]);
  write(mcu, 'T1CON', 0x08);
  write(mcu, 'OSCCON', 1);
  mcu.masterClear();
  assert.deepEqual([read(mcu, 'OSCCON'), mcu.fosc], [0, 4e6]);
  const none = mcuWith([], { bytes: SWITCHING });
  write(none, 'T1CON', 0x08);
  write(none, 'OSCCON', 1);
  assert.equal(none.fosc, 4e6);
  assert.deepEqual(texts(none.cpu), ['warning: OSCCON\'s SCS switches the clock to Timer1\'s oscillator, which has no crystal: the device would stop; its clock stays the main one here']);
});

// ---- the watchdog
test('#5506 the watchdog: 18 ms times its postscaler, each of the eight; the reset has TO 0', () => {
  for (let ps = 0; ps < 8; ps++) {
    const mcu = mcuWith([], { bytes: { 3: 1 | (ps << 1) } });
    const at = [], { onReset } = mcu.cpu;
    mcu.cpu.onReset = (cause) => { at.push([cause, mcu.eventTime]); onReset(cause); };
    mcu.runTo(18e9 * (1 << ps) + 1e7);
    assert.deepEqual(at, [['watchdog', 18e9 * (1 << ps)]], `WDTPS ${ps}`);
    assert.equal(mcu.get('RCON') & 0x0c, 0x04);
    assert.deepEqual(texts(mcu.cpu), ['warning: the watchdog timed out: the device resets (CLRWDT in the program\'s loop, or the watchdog off: WDTEN in its configuration, SWDTEN)']);
  }
});

test('#5506 SWDTEN turns the watchdog on and off when the configuration leaves it off; CLRWDT clears it', () => {
  const mcu = mcuWith([['CLRWDT'], ['BRA', -2]], { bytes: { 3: 0x00 } });
  write(mcu, 'WDTCON', 1);
  mcu.runTo(50e9);
  assert.deepEqual(texts(mcu.cpu), []);
  const late = mcuWith([], { bytes: { 3: 0x00 } });
  late.runTo(30e9);
  write(late, 'WDTCON', 1);
  late.runTo(47e9);
  assert.deepEqual(texts(late.cpu), []);
  late.runTo(49e9);
  assert.equal(late.cpu.log.length, 1);
  assert.equal(read(late, 'WDTCON'), 0);
});

test('#5506 the watchdog wakes the device from Sleep, TO and PD 0, and the program goes on', () => {
  const mcu = mcuWith([['SLEEP'], ['SETF', 0x10], ['BRA', -1]], { bytes: { 1: 0x24, 3: 0x01 } });
  mcu.runTo(17.9e9);
  assert.ok(mcu.cpu.sleeping);
  mcu.runTo(18.1e9);
  assert.equal(mcu.cpu.mem[0x10], 0xff);
  assert.equal(mcu.get('RCON') & 0x0c, 0);
  assert.deepEqual(texts(mcu.cpu), []);
});
