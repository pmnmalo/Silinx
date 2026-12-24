// The PIC16 C compiler on programs as a course writes them (#10325, test/fixtures/pic16-course/): a keypad scanned, an LCD's
// 4-bit bus written by hand, 7-segment digits multiplexed in the interrupt, the data EEPROM, a PWM, a serial calculator, a
// state machine, strings: each compiled with no warning and run on its board, or its chip with what is on its pins, for what
// it should do. The emulator says nothing of any.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './ui/core-hooks.js';
import { emulationBoards, withBoards, watchBoards, boardStates, setBoardInput } from '../core/bench-emu.js';
import { systemFromInputs } from '../core/bench-run.js';
import { systemPlan } from '../core/bench-build.js';
import { normalizeSystem } from '../core/bench-doc.js';
import { built, nodeOf, ran } from './pic24-pic16-cc-lib.mjs';

const US = 1e6, MS = 1e9;
const source = (name) => fs.readFileSync(new URL(`./fixtures/pic16-course/${name}.c`, import.meta.url), 'utf8');
const node = (name, chip) => nodeOf(built(source(name), chip ? { chip } : {}), chip);

function emulate(board, chip, name) {
  const sys = normalizeSystem({ name: 's', nodes: [{ id: 'p', kind: 'mcu', board, firmware: 'p/a.hex', interfaces: [] }], links: [] });
  const inputs = { plan: systemPlan(sys, {}), netlists: {}, firmware: { p: { name: 'p/a.hex', data: built(source(name), { chip }).hex } } };
  const boards = emulationBoards(sys, inputs), r = systemFromInputs(sys, withBoards(inputs, boards));
  watchBoards(r.sim, boards);
  let from = 0;
  return { set: (part, v) => setBoardInput(r.sim, boards[0], part, v), log: r.sim.log, to: (t) => { r.sim.run(t); const s = boardStates(r.sim, boards, from, t).p; from = t; return s; } };
}
const lit = (s) => Object.keys(s.leds).filter((d) => s.leds[d] > 0.99).sort();

test('#10325 a 4x4 keypad scanned: each key read once when it is let go, a bounce not read, the code 190D', () => {
  const n = node('keypad'), KEYS = ['123A', '456B', '789C', '*0#D'], port = () => [...Array(8).keys()].reduce((v, i) => v | (n.value(`RD${i}`) ? 1 << i : 0), 0);
  let t = 0;
  // (the key joins its row to its column; the others are pulled up)
  const go = (ms, key = null) => {
    const row = KEYS.findIndex((r) => r.includes(key)), col = key ? KEYS[row].indexOf(key) : -1;
    for (const end = t + ms * MS; t < end;) { t += 5 * US; n.run(t, [0, 1, 2, 3].map((c) => ({ pin: `RB${4 + c}`, t, value: c === col && n.value(`RB${row}`) === 0 ? 0 : 1 }))); }
  };
  go(10);
  const press = (key) => { go(60, key); go(5); return String.fromCharCode(port() & 0x7f) + (port() & 0x80 ? '!' : ''); };
  assert.deepEqual([...'5A#'].map(press), ['5', 'A', '#']);
  go(8, '7'); go(40);
  assert.equal(String.fromCharCode(port()), '#');
  go(60, '*'); go(5);
  assert.equal(port(), 0);
  assert.deepEqual([...'190D'].map(press), ['1', '9', '0', 'D!']);
  assert.deepEqual(n.messages(), []);
});

test('#10325 an LCD written by hand: the PICDEM 2 Plus\'s potentiometer in volts', () => {
  const b = emulate('picdem2plus', 'PIC16F877A', 'lcdvolt');
  assert.deepEqual(b.to(400 * MS).lcd, ['R16: 0512       ', '2.502 V         ']);
  b.set('R16', 1);
  assert.deepEqual(b.to(800 * MS).lcd, ['R16: 1023       ', '5.000 V         ']);
  b.set('R16', 0);
  assert.deepEqual(b.to(1200 * MS).lcd, ['R16: 0000       ', '0.000 V         ']);
  assert.deepEqual(b.log, []);
});

test('#10325 four 7-segment digits multiplexed in the interrupt: 9995 counted to 0002, one digit lit at a time', () => {
  const n = node('sevenseg'), SEGMENTS = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f], seen = [];
  const pins = (p, count) => [...Array(count).keys()].reduce((v, i) => v | (n.value(`${p}${i}`) ? 1 << i : 0), 0);
  const now = ['?', '?', '?', '?'];
  let most = 0;
  for (let t = 5 * MS; t < 215 * MS; t += 50 * US) {
    n.run(t);
    const on = pins('RC', 4), k = [1, 2, 4, 8].indexOf(on);
    most = Math.max(most, [...on.toString(2)].filter((x) => x === '1').length);
    if (k < 0) continue;
    now[3 - k] = SEGMENTS.indexOf(pins('RD', 7));
    if (k === 3 && seen.at(-1) !== now.join('')) seen.push(now.join(''));
  }
  // (a digit is shown as it changes: 9999 and 0000 may be seen mixed, once)
  const numbers = seen.filter((s, i) => ['9995', '9996', '9997', '9998', '9999', '0000', '0001', '0002', '0003'].includes(s));
  assert.equal(most, 1);
  assert.deepEqual(numbers.slice(0, 7), ['9995', '9996', '9997', '9998', '9999', '0000', '0001']);
  assert.ok(seen.length - numbers.length <= 2, seen.join());
  assert.deepEqual(n.messages(), []);
});

test('#10325 the PICDEM 4\'s starts counted in its data EEPROM: S2, its reset, adds one', () => {
  const b = emulate('picdem4', 'PIC16F628A', 'eeprom'), LEDS = [['D9'], ['D11'], ['D11', 'D9'], ['D13']], seen = [];
  let t = 0;
  for (let i = 0; i < 4; i++) {
    seen.push(lit((b.to(t += 60 * MS), b.to(t += 5 * MS))));
    b.set('S2', 1); b.to(t += 5 * MS); b.set('S2', 0);
  }
  assert.deepEqual(seen, LEDS);
  assert.deepEqual(b.log, []);
});

test('#10325 a lamp\'s PWM by the potentiometer: 1 kHz, its duty the mean of eight samples', () => {
  const n = node('pwm');
  let t = 0;
  const duty = (volts) => {
    n.setAnalog('RA0', volts);
    n.run(t += 30 * MS);
    const start = t, o = n.run(t += 20 * MS).outputs.filter((x) => x.pin === 'RC2');
    const up = o.filter((x) => x.value === 1), high = o.reduce((sum, x, i) => (x.value === 1 && o[i + 1] ? sum + o[i + 1].t - x.t : sum), 0);
    return [up.length, up.length > 1 ? Math.round((up[1].t - up[0].t) / US) : n.value('RC2'), Math.round(high / MS / up.length * 1000)];
  };
  assert.deepEqual(duty(2.5), [20, 1000, 500]);
  assert.deepEqual(duty(1), [20, 1000, 199]);
  assert.deepEqual(duty(4), [20, 1000, 799]);
  assert.deepEqual(n.messages(), []);
});

test('#10325 a calculator on the serial port, its receiver the interrupt: its echo and its answers', () => {
  const n = node('serial'), BIT = 1e12 / 9615.4, changes = [];
  let t = 0;
  const run = (to, events = []) => { changes.push(...n.run(t = to, events).outputs.filter((o) => o.pin === 'RC6')); };
  const send = (text) => { const e = []; let at = t + BIT; for (const c of text) { const bits = [0, ...Array.from({ length: 8 }, (_, i) => (c.charCodeAt(0) >> i) & 1), 1]; for (const value of bits) { e.push({ pin: 'RC7', t: at, value }); at += BIT; } } run(at, e); };
  const said = () => {
    let text = '', at = 0;
    const level = (time) => changes.findLast((c) => c.t <= time)?.value ?? 1;
    for (;;) {
      const start = changes.find((c) => c.t >= at && c.value === 0);
      if (!start) return text;
      text += String.fromCharCode([...Array(8).keys()].reduce((v, i) => v | (level(start.t + (i + 1.5) * BIT) << i), 0));
      at = start.t + 9.5 * BIT;
    }
  };
  run(20 * MS, [{ pin: 'RC7', t: 0, value: 1 }]);
  for (const sum of ['12+34=', '7-1000=', '1234*5678=', '100000/7=', '5/0=']) { send(sum); run(t + 60 * MS); }
  assert.equal(said(), 'Ready\r\n12+34=46\r\n7-1000=-993\r\n1234*5678=7006652\r\n100000/7=14285\r\n5/0=Error\r\n');
  assert.deepEqual(n.messages(), []);
});

test('#10325 a pedestrian crossing, a state machine timed by Timer1: green until S1 asks, then its states in their times', () => {
  const b = emulate('picdem4', 'PIC16F628A', 'crossing'), seen = [], GREEN = 'D14+D8+D9';
  b.to(900 * MS);
  assert.equal(lit(b.to(1000 * MS)).join('+'), GREEN);
  b.set('S1', 1); b.to(1020 * MS); b.set('S1', 0);
  for (let t = 1040; t < 2900; t += 20) {
    const state = b.to(t * MS), s = lit(state).join('+');
    if (Object.values(state.leds).some((v) => v > 0.01 && v < 0.99)) continue;   // (they changed within these 20 ms)
    if (seen.at(-1)?.[0] === s) seen.at(-1)[1] += 20; else seen.push([s, 20]);
  }
  // (the program's table: 0x92, 0x94, 0x64, 0x14 on RB7 to RB4 and RA3 to RA0; the first asked between two tenths)
  assert.deepEqual(seen.map(([s]) => s), ['D11+D14+D8', 'D13+D14+D8', 'D10+D12+D13', 'D13+D8', GREEN]);
  const [yellow, red, walk, flash, green] = seen.map(([, ms]) => ms), about = (ms, want) => assert.ok(Math.abs(ms - want) <= 40, `${ms} ms, not ${want}`);
  assert.ok(yellow >= 160 && yellow <= 300, `${yellow} ms`);
  about(red, 200); about(walk, 600); about(flash, 400);
  assert.ok(green > 300);
  assert.deepEqual(b.log, []);
});

test('#10325 strings: words sorted, measured, their vowels counted, one turned round', () => {
  const r = ran(source('names')), { mem } = r.node.mcu.cpu;
  const text = (name, from = 0) => { let s = '', a = r.r.variables[name].addr + from; while (mem[a]) s += String.fromCharCode(mem[a++]); return s; };
  assert.deepEqual([0, 1, 2, 3, 4].map((i) => text('words', 8 * i)), ['apple', 'banana', 'fig', 'lemon', 'pear']);
  assert.deepEqual([text('first'), text('turned'), r.get('longest'), r.get('vowels')], ['apple', 'raep', 6, 10]);
  assert.deepEqual(r.log, []);
});
