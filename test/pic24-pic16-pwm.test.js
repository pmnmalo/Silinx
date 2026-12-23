// The PIC16F877A's CCP modules as PWMs (#5506, silinx-pic24/pic16's ccp.js), from the data sheet (DS39582C section 8.3):
// the period and the duty on each prescaler, their edges to the quarter of a cycle, 0 and past the period; the double
// buffer; CCP1 and CCP2 together; TRISC's; PR2 and TMR2 changed in a period; Sleep, a reset, the mode left; the modes not
// emulated. The warnings, exact.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pic16f877a, Pic16Node } from '../packages/silinx-pic24/src/pic16/index.js';
import { words, R, texts } from './pic24-pic16-lib.mjs';

const US = 1e6, HS = 0x3f3a;   // (4 MHz: a cycle is 1 us)

/** A device that idles, its registers written from outside; `edges`: [pin, value, the time in cycles]. */
function device(options = {}) {
  const mcu = new Pic16f877a({ program: words([['GOTO', 0]]), config: HS, ...options }), edges = [];
  mcu.ports.onChange((pin, v, t) => edges.push([pin, v, t / mcu.cyclePs]));
  const wr = (name, v) => mcu.cpu.wr(R[name], v), run = (cycles) => mcu.runTo((mcu.cpu.cycles + cycles) * mcu.cyclePs);
  return { mcu, edges, wr, run, said: () => texts(mcu.cpu) };
}
/** CCPn's PWM set up as section 8.3.3 says, then its first match, its edges from there on. */
function pwm({ n = 1, pr2 = 19, duty = 40, t2con = 4, ...options } = {}) {
  const d = device(options);
  d.wr('PR2', pr2);
  d.duty = (v) => { d.wr(`CCPR${n}L`, v >> 2); d.wr(`CCP${n}CON`, 0x0c | (v & 3) << 4); };
  d.wr('TRISC', n === 1 ? 0xfb : 0xfd);
  d.duty(duty);
  d.wr('T2CON', t2con);
  return d;
}
/** The rises' and the falls' times on a pin, the first rise at 0. */
function wave(edges, pin = 'RC2') {
  const e = edges.filter(([p]) => p === pin), first = e.findIndex(([, v]) => v === 1);
  return first < 0 ? [] : e.slice(first).map(([, v, t]) => [v, t - e[first][2]]);
}

test('#5506 the period (PR2 + 1) and the duty, 10 bits, on each prescaler: the edges to the quarter of a cycle', () => {
  for (const [pr2, duty, t2con, rate] of [[19, 40, 4, 1], [19, 41, 4, 1], [19, 42, 4, 1], [19, 43, 4, 1], [19, 1, 4, 1], [19, 79, 4, 1], [255, 512, 4, 1], [9, 13, 5, 4], [9, 13, 6, 16], [9, 13, 7, 16]]) {
    const d = pwm({ pr2, duty, t2con }), period = (pr2 + 1) * rate;
    d.run(5 * period);
    const w = wave(d.edges).slice(0, 6);
    assert.deepEqual(w, [0, 1, 2].flatMap((k) => [[1, k * period], [0, k * period + duty * rate / 4]]), `PR2 ${pr2}, duty ${duty}, T2CON ${t2con}`);
    assert.deepEqual(d.said(), []);
  }
});

test('#5506 table 8-3\'s frequencies at 20 MHz', () => {
  for (const [khz, t2con, pr2] of [[1.22, 6, 0xff], [4.88, 5, 0xff], [19.53, 4, 0xff], [78.12, 4, 0x3f], [156.3, 4, 0x1f], [208.3, 4, 0x17]]) {
    const d = pwm({ pr2, duty: 2, t2con, fosc: 20e6 });
    d.run(3 * 4096);
    const [a, , b] = wave(d.edges);
    assert.ok(Math.abs(5e3 / (b[1] - a[1]) - khz) < khz * 0.002, `${khz} kHz`);
  }
});

test('#5506 a duty of 0: never set; one of the period or longer: never cleared', () => {
  const none = pwm({ duty: 0 });
  none.run(200);
  assert.deepEqual(none.edges, [['RC2', 0, 0]]);
  for (const duty of [80, 81, 1023]) {
    const d = pwm({ duty });
    d.run(200);
    assert.deepEqual(wave(d.edges), [[1, 0]], `${duty}`);
  }
});

test('#5506 the duty written in a period is the next one\'s; CCPRxH the one latched, read-only', () => {
  const d = pwm({ duty: 40 });
  d.run(25);
  assert.equal(d.mcu.get('CCPR1H'), 10);
  d.duty(22);
  d.wr('CCPR1H', 0x77);
  assert.equal(d.mcu.get('CCPR1H'), 10);
  d.run(40);
  assert.deepEqual([wave(d.edges).slice(0, 4), d.mcu.get('CCPR1H')], [[[1, 0], [0, 10], [1, 20], [0, 25.5]], 5]);
  d.wr('CCP1CON', 0);
  d.wr('CCPR1H', 0x77);
  assert.equal(d.mcu.get('CCPR1H'), 0x77);
});

test('#5506 CCP1 on RC2 and CCP2 on RC1, the same period; the postscaler does not count', () => {
  const d = pwm({ duty: 40, t2con: 0x7c });
  d.wr('TRISC', 0xf9);
  d.wr('CCPR2L', 5);
  d.wr('CCP2CON', 0x2f);
  d.run(100);
  const one = wave(d.edges).slice(0, 4), two = wave(d.edges, 'RC1').slice(0, 4);
  assert.deepEqual([one, two, d.said()], [[[1, 0], [0, 10], [1, 20], [0, 30]], [[1, 0], [0, 5.5], [1, 20], [0, 25.5]], []]);
  const at = (pin) => d.edges.find(([p, v]) => p === pin && v)[2];
  assert.equal(at('RC1'), at('RC2'));
});

test('#5506 the pin an input in TRISC: said at the first period, the pin let go; an output again, the PWM on it', () => {
  const d = pwm();
  d.wr('TRISC', 0xff);
  d.run(60);
  assert.deepEqual([d.mcu.ports.value('RC2'), d.said()], [null, ['warning: CCP1\'s PWM runs with RC2 an input in TRISC: the pin does not show it']]);
  d.edges.length = 0;
  d.wr('TRISC', 0xfb);
  d.run(60);
  assert.deepEqual(wave(d.edges.slice(1)).slice(0, 3), [[1, 0], [0, 10], [1, 20]]);
});

test('#5506 the output is not PORTC\'s latch: a write to PORTC does nothing to it; the mode left, the port\'s back', () => {
  const d = pwm();
  d.wr('PORTC', 0x04);
  d.run(12);
  assert.equal(d.mcu.ports.value('RC2'), 0);   // (until the first match)
  d.run(33);
  assert.equal(wave(d.edges).length, 3);
  d.wr('CCP1CON', 0);
  assert.equal(d.mcu.ports.value('RC2'), 1);
  d.edges.length = 0;
  d.run(100);
  assert.deepEqual([d.edges, d.said()], [[], []]);
});

test('#5506 Timer2 changed in a period: written, PR2 lowered, its prescaler, stopped', () => {
  const start = () => { const d = pwm({ duty: 60 }); while (!d.mcu.ports.value('RC2')) d.run(1); d.edges.length = 0; return d; };
  // (what is left to the duty, 15, from TMR2's new value)
  const written = start();
  written.wr('TMR2', 10);
  written.run(8);
  assert.equal(written.edges.length, 1);
  const past = start();
  past.wr('TMR2', 17);   // (past the duty: no clear in this period)
  past.run(8);
  assert.deepEqual(past.edges, []);
  const lower = start();
  lower.wr('PR2', 11);   // (12 cycles, under the duty)
  lower.run(100);
  assert.deepEqual(lower.edges, []);
  const slower = start();
  slower.wr('T2CON', 5);
  slower.run(50);
  assert.deepEqual(slower.edges, []);
  slower.run(20);
  assert.deepEqual(slower.edges.map(([, v]) => v), [0]);
  const stopped = start();
  stopped.wr('T2CON', 0);
  stopped.run(500);
  assert.deepEqual([stopped.edges, stopped.mcu.ports.value('RC2')], [[], 1]);
});

test('#5506 asleep the pin stays as it is; a reset gives it back to the port', () => {
  const d = pwm();
  while (!d.mcu.ports.value('RC2')) d.run(1);
  d.edges.length = 0;
  d.mcu.cpu.sleep();
  d.run(500);
  assert.deepEqual([d.edges, d.mcu.ports.value('RC2')], [[], 1]);
  d.mcu.masterClear();
  assert.deepEqual([d.mcu.ports.value('RC2'), d.mcu.ports.latches.size, d.mcu.get('CCP1CON')], [null, 0, 0]);
  d.wr('TRISC', 0xfb);
  d.run(100);
  assert.deepEqual([d.mcu.ports.value('RC2'), d.said()], [0, []]);
});

test('#5506 the capture and compare modes, not emulated: each said once, the pin the port\'s', () => {
  const d = device();
  for (const mode of [0, 5, 6, 8, 11, 2]) d.wr('CCP1CON', mode);
  d.wr('CCP2CON', 11);
  assert.deepEqual(d.said(), [['1', 'the capture', '0101', 'RC2'], ['1', 'the compare', '1000', 'RC2'], ['1', 'a reserved', '0010', 'RC2'], ['2', 'the compare', '1011', 'RC1']]
    .map(([n, what, m, pin]) => `warning: CCP${n} in ${what} mode (CCP${n}M ${m}) is not emulated: ${pin} stays a port`));
  assert.equal(d.mcu.ports.latches.size, 0);
});

test('#5506 a program: a buzzer at 2 kHz on RC2, the same however the time is cut', () => {
  const p = [['BSF', 3, 5], ['BCF', 7, 2], ['MOVLW', 124], ['MOVWF', 0x12], ['BCF', 3, 5], ['MOVLW', 62], ['MOVWF', 0x15], ['MOVLW', 0x2c], ['MOVWF', 0x17], ['MOVLW', 5], ['MOVWF', 0x12], ['GOTO', 11]];
  const node = () => new Pic16Node({ program: words(p), config: HS });
  const whole = node(), all = whole.run(3000 * US).outputs;
  const w = wave(all.map((e) => [e.pin, e.value, e.t / US]));
  assert.deepEqual([w.slice(0, 4), whole.messages()], [[[1, 0], [0, 250], [1, 500], [0, 750]], []]);
  const cut = node(), pieces = [];
  let last = 0;
  for (let t = 0; t < 3000 * US;) {
    t += 33.3 * US;
    const r = cut.run(Math.min(t, 3000 * US));
    assert.ok(r.outputs.every((e) => e.t >= last && e.t <= r.t));
    last = r.outputs.at(-1)?.t ?? last;
    pieces.push(...r.outputs);
  }
  assert.deepEqual(pieces, all);
});
