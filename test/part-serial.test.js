// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// A part package's serial text display (#6504): its grammar, its receiver (core/circuit-uart.js) against frames built
// here bit by bit (8N1, the least significant bit first), and in a circuit: its pin driven from outside, a frame each
// character, what it shows (sim.serials()).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { checkPart, partFile, PartError } from '../core/part-check.js';
import { partDefOf } from '../core/part-package.js';
import { useProjectParts } from '../core/circuit-kicad.js';
import { setProjectParts } from '../core/circuit-parts.js';
import { checkCircuit } from '../core/circuit-check.js';
import { createCircuitSim } from '../core/circuit-sim.js';
import { newCircuit, normalizeCircuit } from '../core/circuit.js';
import { createUartRx } from '../core/circuit-uart.js';
import { BAUDS } from '../core/uart.js';
import { generateCircuit } from '../core/circuit-hdl.js';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';

beforeEach(() => setProjectParts([]));
const refused = (m, reason) => assert.throws(() => checkPart(m), (e) => e instanceof PartError && e.message === reason, reason);
const store = (files) => ({ fileTree: async () => Object.keys(files), readFile: async (_, f) => files[f], writeFile: async (_, f, t) => { files[f] = t; } });

const PINS = [{ n: 1, name: 'GND', dir: 'gnd' }, { n: 2, name: 'RX', dir: 'in' }, { n: 3, name: 'TX', dir: 'out' }];
const TERM = { kind: 'serial', name: 'term', pin: 'RX', baud: 9600, rows: 2, cols: 16, at: [0, -3] };
const PART = (bits) => ({ format: 'silinx-part', version: 1, id: 'term', name: 'A serial terminal', number: 'TRM1', footprint: 'PinHeader_1x03_P2.54mm', pins: PINS, behaviour: { kind: 'drawn' }, bits });

// a byte's frame: its levels, one a bit (start, eight from the least significant, stop)
const frame = (b) => ['0', ...Array.from({ length: 8 }, (_, k) => String((b >> k) & 1)), '1'];
// a receiver fed levels each `bit` ns (its line's changes and its own wake-ups, in time order)
function feed(rx, levels, bit, { t0 = 1000, skew = 1 } = {}) {
  let wake = null, t = 0;
  const at = (lv, when) => {
    while (wake != null && wake <= when) { const w = wake; wake = null; const n = rx.step(lv.prev, w); if (n != null) wake = n; }
    const n = rx.step(lv.now, when);
    if (n != null) wake = n;
  };
  let prev = '1';
  rx.step('1', 0);
  levels.forEach((v, k) => { t = t0 + k * bit * skew; at({ prev, now: v }, t); prev = v; });
  at({ prev, now: prev }, t + 20 * bit);
}
const bytes = (s) => [...Buffer.from(s, 'utf8')];

test('#6504 a UART receiver: 8N1 frames decoded at every baud rate, a terminal\'s lines (wrap, line feed, carriage return, clear)', () => {
  for (const baud of BAUDS) {
    const rx = createUartRx({ baud, rows: 2, cols: 16 });
    feed(rx, bytes('Hi!').flatMap(frame), 1e9 / baud);
    assert.deepEqual(rx.state(), { lines: ['Hi!'], received: 3, errors: 0 }, `${baud} baud`);
  }
  // a sender 3 % slow or fast: still each bit sampled within it
  for (const skew of [0.97, 1.03]) {
    const rx = createUartRx({ baud: 9600, rows: 1, cols: 16 });
    feed(rx, bytes('ok').flatMap(frame), 1e9 / 9600, { skew });
    assert.deepEqual(rx.state().lines, ['ok'], `skew ${skew}`);
  }
  const shown = (s, rows = 2, cols = 8) => { const rx = createUartRx({ baud: 115200, rows, cols }); feed(rx, bytes(s).flatMap(frame), 1e9 / 115200); return rx.state(); };
  assert.deepEqual(shown('ABCDEFGHIJ').lines, ['ABCDEFGH', 'IJ'], 'a full line goes on to the next');
  assert.deepEqual(shown('one\r\ntwo\r\nthree').lines, ['two', 'three'], 'the top line scrolled away');
  assert.deepEqual(shown('12345\rab').lines, ['ab345'], 'a carriage return: the line\'s start, written over');
  assert.deepEqual(shown('abc\bX').lines, ['abX'], 'a backspace: one back');
  assert.deepEqual(shown('old\fnew').lines, ['new'], 'a form feed clears it');
  assert.deepEqual(shown('ção', 1, 8), { lines: ['??o'], received: 5, errors: 0 }, 'a UTF-8 character: one ?');
  assert.deepEqual(shown('a\x00\x07\x1bb').lines, ['ab'], 'other control characters: nothing');
  // a stop bit at 0: a framing error, no character; a pulse shorter than half a bit: not a start bit
  const bad = createUartRx({ baud: 9600, rows: 1, cols: 8 }), bit = 1e9 / 9600;
  feed(bad, [...frame(0x41).slice(0, 9), '0', '1', ...frame(0x42)], bit);
  assert.deepEqual(bad.state(), { lines: ['B'], received: 1, errors: 1 });
  const glitch = createUartRx({ baud: 9600, rows: 1, cols: 8 });
  feed(glitch, ['1', '1'], bit);
  glitch.step('0', 50000); glitch.step('1', 50000 + bit / 4);
  assert.equal(glitch.step('1', 50000 + bit / 2), null, 'its start bit gone at its middle');
  assert.deepEqual(glitch.state(), { lines: [''], received: 0, errors: 0 });
});

test('#6504 a serial bit\'s grammar: written back; its pin an input; its baud rate, lines and columns', () => {
  const p = checkPart(PART([TERM]));
  assert.deepEqual(p.bits, [TERM]);
  assert.deepEqual(JSON.parse(partFile(p).text).bits, [TERM]);
  const d = partDefOf('parts/term.silinx-part.json', p);
  assert.deepEqual(d.serials, [{ name: 'term', pin: 2, baud: 9600, rows: 2, cols: 16 }]);
  // (its pin read, not driven: a switch's pin wired to it no short)
  assert.deepEqual(d.pins.map((q) => [q.name, q.dir]), [['GND', 'none'], ['RX', 'in'], ['TX', 'none']]);
  refused(PART([{ ...TERM, pin: 'TX' }]), 'bit term\'s pin TX is out, not in: a serial display reads it');
  refused(PART([{ ...TERM, pin: 'NOPE' }]), 'bit term\'s pin "NOPE" is no pin\'s name');
  refused(PART([{ ...TERM, baud: 9601 }]), 'bit term\'s "baud" is not one of 1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200');
  refused(PART([{ ...TERM, baud: '9600' }]), 'bit term\'s "baud" is not one of 1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200');
  refused(PART([{ ...TERM, rows: 3 }]), 'bit term\'s "rows" is not 1 or 2 lines');
  refused(PART([{ ...TERM, cols: 40 }]), 'bit term\'s "cols" is not 8 to 20 characters a line');
  refused(PART([{ ...TERM, cols: 7.5 }]), 'bit term\'s "cols" is not 8 to 20 characters a line');
  refused(PART([{ ...TERM, parity: 'even' }]), 'bit term has "parity", which a part may not have');
});

test('#6504 a serial text display in a circuit: its pin\'s frames decoded by the simulator\'s wake-ups, no warning', async () => {
  const path = 'parts/term.silinx-part.json';
  await useProjectParts(store({ [path]: partFile(checkPart(PART([{ ...TERM, baud: 115200 }]))).text }), 'p');
  const m = newCircuit('st', 'vhdl', { breadboard: false });
  m.parts.push({ id: 'M1', type: path, x: 0, y: 0 }, { id: 'P1', type: 'supply', x: -10, y: 0 });
  m.wires.push({ id: 'w1', points: [[-10, 1], [0, 0]] });
  const c = normalizeCircuit(m);
  assert.deepEqual(checkCircuit(c).map((x) => x.message), [], 'no "drawn only" warning: its display works');
  for (const lang of ['vhdl', 'verilog']) {
    const path = lang === 'vhdl' ? 'st.vhd' : 'st.v', lib = compile([{ path, text: generateCircuit(c, lang).code }]), el = elaborate(lib, 'st');
    assert.deepEqual([...lib.errors, ...el.diags, ...designChecks(lib, el, { lint: true })].map((e) => `${e.severity}: ${e.message}`), [], `${lang}: its HDL, no warnings`);
  }
  const sim = createCircuitSim(c, { external: ['M1.2'] });
  const bit = 1e9 / 115200;
  sim.drive('M1.2', '1'); sim.run(); sim.advance(5 * bit);
  for (const v of bytes('Hello\nSilinx').flatMap(frame)) { sim.drive('M1.2', v); sim.advance(bit); }
  sim.advance(2 * bit);
  assert.deepEqual(sim.serials(), { M1: { term: { lines: ['Hello', 'Silinx'], received: 12, errors: 0 } } });
  assert.equal(sim.nextWake(), null, 'idle: no wake-up left');
});
