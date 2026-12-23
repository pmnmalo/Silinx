// The PIC16F877A's MSSP as an I2C master (#5506, silinx-pic24/pic16's mssp.js), from the data sheet (DS39582C section
// 9.4): its waveforms and their times, against a peripheral on the pins (core/circuit-i2c.js: apart from the module), a
// byte written, not acknowledged, read; a repeated start; the clock stretched; BF, ACKSTAT, SSPIF, WCOL, SSPOV, S and P;
// the bus collisions; Sleep, a reset, SSPEN cleared; the modes not emulated. The warnings, exact.
// (Not a pic24-*.test.js: those import the package alone, silinx-pic24-release-workflow.test.js; this one core/'s peripheral.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pic16f877a } from '../packages/silinx-pic24/src/pic16/index.js';
import { createI2cPeripheral } from '../core/circuit-i2c.js';
import { words, R, texts } from './pic24-pic16-lib.mjs';

const US = 1e6, HS = 0x3f3a, BANK1 = ['BSF', 3, 5], BANK0 = ['BCF', 3, 5];
const SEN = 1, RSEN = 2, PEN = 4, RCEN = 8, ACKEN = 0x10, ACKDT = 0x20, ACKSTAT = 0x40;
const BF = 1, RW = 4, S = 8, P = 0x10, SSPIF = 8, BCLIF = 8;
const COLLISION = (what) => [`warning: an I2C bus collision (BCLIF): ${what}; is each line pulled up?`];

/** A device that idles, its registers written from outside; its lines pulled up, `slave` on them. */
function bus({ slave = null, add = 9, fosc = 4e6, pulled = true, mcu = new Pic16f877a({ program: words([['GOTO', 0]]), config: HS, fosc }) } = {}) {
  const b = { mcu, edges: [], hold: false };
  const drive = () => { if (pulled) { mcu.ports.setInput('RC3', b.hold ? 0 : 1); mcu.ports.setInput('RC4', slave?.pulling || b.low ? 0 : 1); } };
  const line = (pin) => (mcu.ports.driven.get(pin) === 0 ? 0 : pin === 'RC3' ? (b.hold ? 0 : 1) : slave?.pulling || b.low ? 0 : 1);
  const see = () => { slave?.feed(String(line('RC3')), String(line('RC4'))); };
  mcu.ports.onChange((pin, v, t) => { if (pin !== 'RC3' && pin !== 'RC4') return; b.edges.push([pin === 'RC3' ? 'SCL' : 'SDA', v === 0 ? 0 : 1, Math.round(t / mcu.cyclePs)]); see(); drive(); });
  b.drive = () => { drive(); see(); drive(); };
  drive();
  see();
  b.wr = (name, v) => mcu.cpu.wr(R[name], v);
  b.get = (name) => mcu.get(name);
  // cycles run; an event set off, and the cycles to its SSPIF (or BCLIF)
  b.run = (n) => mcu.runTo((mcu.cpu.cycles + n) * mcu.cyclePs);
  b.until = (most = 2000) => {
    const from = mcu.cpu.cycles;
    while (!(b.get('PIR1') & SSPIF) && !(b.get('PIR2') & BCLIF)) { assert.ok(mcu.cpu.cycles - from < most, 'no end'); mcu.cpu.step(); }
    mcu.cpu.mem[R.PIR1] = 0;
    return mcu.cpu.cycles - from;
  };
  b.event = (bits) => { b.wr('SSPCON2', bits); return b.until(); };
  b.send = (v) => { b.wr('SSPBUF', v); return b.until(); };
  b.wr('SSPADD', add);
  b.wr('SSPCON', 0x28);
  b.said = () => texts(mcu.cpu);
  return b;
}
/** A peripheral that keeps what it hears; its bytes to send. */
function peripheral(address, bytes = []) {
  const heard = [];
  const p = createI2cPeripheral(address, { onStart: (read) => heard.push(read ? 'read' : 'write'), onByte: (v) => heard.push(v), onRead: () => bytes.shift() ?? 0xff, onStop: () => heard.push('stop') });
  return Object.assign(p, { heard });
}
const near = (got, want) => assert.ok(got >= want && got <= want + 1, `${got} cycles, not ${want}`);

test('#5506 a start, a byte, a stop: the lines\' edges at their half periods; SSPIF, S and P', () => {
  const slave = peripheral(0x50), b = bus({ slave });   // (a period of 10 cycles: TBRG 5)
  assert.deepEqual([b.edges, b.get('SSPSTAT')], [[], 0]);
  near(b.event(SEN), 10);
  const t0 = b.edges[0][2];
  assert.deepEqual(b.edges.map(([l, v, t]) => [l, v, t - t0]), [['SDA', 0, 0], ['SCL', 0, 5]]);
  assert.deepEqual([b.get('SSPCON2'), b.get('SSPSTAT')], [0, S]);
  b.edges.length = 0;
  b.wr('SSPBUF', 0xa0);
  assert.equal(b.get('SSPSTAT'), S | RW | BF);
  near(b.until(), 90);
  // each bit 10 cycles, SCL up at 5; SDA only where the bit changes, at SCL's fall
  const scl = b.edges.filter(([l]) => l === 'SCL'), t1 = scl[0][2] - 5;
  assert.deepEqual(scl.map(([, v, t]) => [v, t - t1]), Array.from({ length: 9 }, (_, i) => [[1, 10 * i + 5], [0, 10 * i + 10]]).flat());
  assert.deepEqual(b.edges.filter(([l]) => l === 'SDA').map(([, v, t]) => [v, t - t1]), [[1, 0], [0, 10], [1, 20], [0, 30], [1, 80]]);
  assert.deepEqual([b.get('SSPCON2') & ACKSTAT, b.get('SSPSTAT')], [0, S]);
  b.edges.length = 0;
  near(b.event(PEN), 15);
  const t2 = b.edges[0][2];
  assert.deepEqual(b.edges.map(([l, v, t]) => [l, v, t - t2]), [['SDA', 0, 0], ['SCL', 1, 5], ['SDA', 1, 10]]);
  assert.deepEqual([b.get('SSPCON2'), b.get('SSPSTAT'), slave.heard, b.said()], [0, P, ['write', 'stop'], []]);
});

test('#5506 SCL\'s period: SSPADD + 1 cycles (table 9-3), its low 7 bits; an odd one kept', () => {
  for (const [add, period] of [[0, 1], [3, 4], [10, 11], [0x28, 41], [0x7f, 128], [0x80 | 9, 10]]) {
    const b = bus({ slave: peripheral(0x50), add });
    b.event(SEN);
    b.edges.length = 0;
    b.send(0xa0);
    const falls = b.edges.filter(([l, v]) => l === 'SCL' && !v).map(([, , t]) => t);
    assert.deepEqual([falls.length, falls[8] - falls[0]], [9, 8 * period], `SSPADD ${add}`);
    assert.deepEqual(b.said(), []);
  }
});

test('#5506 a write and a read by a repeated start, as a serial EEPROM\'s: the bytes, BF, the master\'s acknowledges', () => {
  const slave = peripheral(0x50, [0x5a, 0xc3]), b = bus({ slave });
  b.event(SEN);
  b.send(0xa0);
  b.send(0x12);
  near(b.event(RSEN), 15);
  assert.deepEqual([b.get('SSPCON2'), b.get('SSPSTAT')], [0, S]);
  b.send(0xa1);
  const got = [];
  for (const last of [false, true]) {
    near(b.event(RCEN), 80);
    assert.deepEqual([b.get('SSPCON2') & RCEN, b.get('SSPSTAT')], [0, S | BF]);
    got.push(b.mcu.cpu.rd(R.SSPBUF));
    assert.equal(b.get('SSPSTAT'), S);
    near(b.event(ACKEN | (last ? ACKDT : 0)), 10);
    assert.equal(b.get('SSPCON2') & ACKEN, 0);
  }
  b.event(PEN);
  assert.deepEqual([got, slave.heard, b.said()], [[0x5a, 0xc3], ['write', 0x12, 'stop', 'read'], []]);   // (not acknowledged, it leaves the bus: no stop heard)
});

test('#5506 an address that nobody has: ACKSTAT 1; the next that is acknowledged clears it', () => {
  const b = bus({ slave: peripheral(0x50) });
  b.event(SEN);
  b.send(0x90);
  assert.equal(b.get('SSPCON2'), ACKSTAT);
  b.event(RSEN);
  b.send(0xa0);
  assert.deepEqual([b.get('SSPCON2'), b.said()], [0, []]);
});

test('#5506 SCL held low by a slave: the module waits, then counts its high half whole', () => {
  const b = bus({ slave: peripheral(0x50) });
  b.event(SEN);
  b.hold = true;
  b.drive();
  b.wr('SSPBUF', 0xa0);
  b.run(500);
  assert.deepEqual([b.edges.filter(([l, v]) => l === 'SCL' && v).length, b.get('PIR1') & SSPIF, b.get('SSPSTAT') & BF], [1, 0, BF]);
  b.hold = false;
  b.drive();
  near(b.until(), 85);
  assert.deepEqual([b.get('SSPCON2'), b.said()], [0, []]);
});

test('#5506 SSPBUF and SSPCON2 written while an event goes on: WCOL, the byte not sent; the event not taken', () => {
  const slave = peripheral(0x50), b = bus({ slave });
  b.mcu.cpu.mem[R.SSPBUF] = 0x33;
  b.wr('SSPCON2', SEN);
  b.wr('SSPBUF', 0xa0);
  b.wr('SSPCON2', SEN | PEN);
  assert.deepEqual([b.get('SSPBUF'), b.get('SSPCON') & 0x80, b.get('SSPCON2') & 0x1f], [0x33, 0x80, SEN]);
  b.until();
  assert.deepEqual([b.get('SSPCON2') & 0x1f, slave.heard], [0, []]);
  assert.deepEqual(b.said(), ['warning: SSPBUF written before the MSSP\'s last event ended (SSPIF): not sent (WCOL)',
    'warning: SSPCON2\'s events written before the MSSP\'s last one ended (SSPIF): not taken']);
});

test('#5506 a byte received with the last unread: SSPOV, SSPBUF kept', () => {
  const b = bus({ slave: peripheral(0x50, [0x11, 0x22]) });
  b.event(SEN);
  b.send(0xa1);
  b.event(RCEN);
  b.event(ACKEN);
  b.event(RCEN);
  assert.deepEqual([b.get('SSPBUF'), b.get('SSPCON'), b.get('SSPSTAT') & BF, b.said()], [0x11, 0x68, BF, ['warning: the MSSP received a byte with the last one unread in SSPBUF: it is lost (SSPOV)']]);
});

test('#5506 the bus collisions: no pull-ups, a line held low, a 1 read as 0; BCLIF, idle, no SSPIF', () => {
  const idle = (b) => [b.get('SSPCON2') & 0x1f, b.get('SSPSTAT') & (RW | BF), b.get('PIR2') & BCLIF, b.get('PIR1') & SSPIF, b.mcu.ports.driven.get('RC3'), b.mcu.ports.driven.get('RC4')];
  const lost = [0, 0, BCLIF, 0, null, null];
  const none = bus({ pulled: false });
  none.event(SEN);
  assert.deepEqual([idle(none), none.said()], [lost, COLLISION('SDA at 0 at a start')]);
  const clock = bus();
  clock.hold = true;
  clock.drive();
  clock.event(SEN);
  assert.deepEqual([idle(clock), clock.said()], [lost, COLLISION('SCL at 0 at a start')]);
  // SDA held low from after the start: each event that releases it
  for (const [set, what] of [[(b) => b.send(0x80), 'SDA at 0 while the MSSP sends a 1'], [(b) => b.event(RSEN), 'SDA at 0 in a repeated start'],
    [(b) => b.event(PEN), 'SDA at 0 after a stop'], [(b) => b.event(ACKEN | ACKDT), 'SDA at 0 while the MSSP does not acknowledge']]) {
    const b = bus();
    b.event(SEN);
    b.low = true;
    b.drive();
    set(b);
    assert.deepEqual([idle(b), b.said()], [lost, COLLISION(what)], what);
    // the bus let go: a start again
    b.low = false;
    b.mcu.cpu.mem[R.PIR2] = 0;
    b.drive();
    b.mcu.cpu.mem[R.PIR1] = 0;
    near(b.event(SEN), 10);
  }
  const late = bus();
  late.wr('SSPCON2', SEN);
  late.run(2);
  late.hold = true;
  late.drive();
  late.until();
  assert.deepEqual([idle(late), late.said()], [lost, COLLISION('SCL at 0 in a start')]);
});

test('#5506 another master\'s start and stop: S, P and SSPIF', () => {
  const b = bus();
  b.low = true;
  b.drive();
  assert.deepEqual([b.get('SSPSTAT'), b.get('PIR1') & SSPIF], [S, SSPIF]);
  b.mcu.cpu.mem[R.PIR1] = 0;
  b.low = false;
  b.drive();
  assert.deepEqual([b.get('SSPSTAT'), b.get('PIR1') & SSPIF, b.said()], [P, SSPIF, []]);
});

test('#5506 SSPEN cleared, a reset: the event dropped, the pins the port\'s; the modes not emulated said, TRISC too', () => {
  const b = bus();
  b.wr('SSPCON2', SEN);
  b.run(7);
  assert.equal(b.mcu.ports.driven.get('RC4'), 0);
  b.wr('SSPCON', 0);
  b.run(100);
  assert.deepEqual([b.mcu.ports.driven.get('RC4'), b.get('SSPCON2'), b.get('SSPSTAT'), b.get('PIR1') & SSPIF, b.mcu.ports.overrides.size], [null, 0, 0, 0, 0]);
  b.wr('SSPCON', 0x28);
  b.wr('SSPCON2', SEN);
  b.run(7);
  b.mcu.masterClear();
  b.run(100);
  assert.deepEqual([b.get('SSPCON'), b.get('SSPCON2'), b.get('SSPSTAT'), b.mcu.ports.overrides.size, b.said()], [0, 0, 0, 0, []]);
  for (const mode of [0, 5, 6, 7, 9, 11, 14, 15]) b.wr('SSPCON', 0x20 | mode);
  b.wr('SSPCON', 0x28);
  b.wr('TRISC', 0xe7);
  b.wr('SSPCON2', SEN);
  assert.deepEqual(b.said(), [['SPI', '0000'], ['an I2C slave', '0110'], ['a reserved mode', '1001'], ['a firmware controlled I2C master', '1011']]
    .map(([what, m]) => `warning: the MSSP as ${what} (SSPM ${m}) is not emulated: RC3, RC4 and RC5 stay ports`).concat('warning: RC3 (SCL) and RC4 (SDA) must be inputs in TRISC for the MSSP\'s I2C'));
});

test('#5506 asleep in an event: it stops where it is, and goes on when the device wakes', () => {
  // SSPADD 99, a start, SLEEP; RB0/INT wakes it (INTE)
  const mcu = new Pic16f877a({ config: 0x3f3b, program: words([BANK1, ['MOVLW', 99], ['MOVWF', 0x13], BANK0, ['MOVLW', 0x28], ['MOVWF', 0x14], ['BSF', 0x0b, 4], BANK1, ['BSF', 0x11, 0], BANK0, ['SLEEP'], ['GOTO', 11]]) });   // (RC: no start-up time)
  const b = bus({ mcu, add: 99 });
  mcu.cpu.mem[R.SSPCON] = 0;
  mcu.masterClear();
  b.drive();
  mcu.runTo(1000 * US);
  assert.deepEqual([mcu.cpu.sleeping, b.get('SSPCON2'), b.get('PIR1') & SSPIF], [true, SEN, 0]);
  mcu.ports.setInput('RB0', 1);
  const awake = mcu.cpu.cycles;
  while (!(b.get('PIR1') & SSPIF)) { mcu.cpu.step(); assert.ok(mcu.cpu.cycles - awake < 200); }
  assert.ok(mcu.cpu.cycles - awake >= 90 && mcu.cpu.cycles - awake <= 101, `${mcu.cpu.cycles - awake}`);
  assert.deepEqual([b.get('SSPSTAT'), b.said()], [S, []]);
});

test('#5506 a program: a TC74\'s temperature read (its register 0), shown on PORTB', () => {
  const wait = (at) => [['BTFSS', 0x0c, 3], ['GOTO', at], ['BCF', 0x0c, 3]];
  const p = [BANK1, ['CLRF', 6], ['MOVLW', 9], ['MOVWF', 0x13], BANK0, ['MOVLW', 0x28], ['MOVWF', 0x14]];
  const event = (bits) => { p.push(BANK1, ['MOVLW', bits], ['MOVWF', 0x11], BANK0); p.push(...wait(p.length)); };
  const send = (v) => { p.push(['MOVLW', v], ['MOVWF', 0x13]); p.push(...wait(p.length)); };
  event(SEN); send(0x9a); send(0); event(RSEN); send(0x9b); event(RCEN);
  p.push(['MOVF', 0x13, 0], ['MOVWF', 6]);
  event(ACKEN | ACKDT); event(PEN);
  p.push(['GOTO', p.length]);
  const slave = peripheral(0x4d, [25]), mcu = new Pic16f877a({ program: words(p), config: HS });
  const b = bus({ slave, mcu });
  mcu.masterClear();
  b.drive();
  mcu.runTo(1000 * US);
  assert.deepEqual([mcu.ports.read('B'), slave.heard, b.get('SSPSTAT'), b.said()], [25, ['write', 0, 'stop', 'read'], P, []]);
});
