// The MM74C923 (#9237, core/circuit-model-decoders.js) on a 4×4 keypad, the keypad's rows on Y1–Y4 and its columns on
// X1–X4: each key's code and DA, its two-key roll-over (two keys of one row too, #9945), its outputs' last code kept, through the engine and through the
// circuit's HDL, in VHDL and in Verilog, its digital model's too, with no warnings; its rows pulled up inside the chip
// (no key pressed, none floats: Check Circuit says nothing); its clock left open is said; KiCad's symbol of it; its Part info.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PARTS, partPins, readInput } from '../core/circuit-parts.js';
import { KEYPAD_KEYS } from '../core/circuit-keypad.js';
import { newCircuit, normalizeCircuit, circuitPorts } from '../core/circuit.js';
import { createCircuitSim } from '../core/circuit-sim.js';
import { checkCircuit } from '../core/circuit-check.js';
import { generateCircuit } from '../core/circuit-hdl.js';
import { partInfo } from '../core/circuit-part-info.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { synthesisText } from '../core/translate-off.js';
import { CIRCUIT_PT } from '../web/js/i18n-circuit.js';
import { circuitBench } from './circuit-helpers.mjs';
import { loadTranslator } from '../core/translate-lazy.js';

await loadTranslator();   // (the circuits' Verilog, #10009)

function bench({ clock = true } = {}) {
  const m = newCircuit('kpenc', 'vhdl', { breadboard: false });
  const add = (id, type, x, y, more = {}) => { const p = { id, type, x, y, ...more }; m.parts.push(p); return new Map(partPins(p).map((q) => [q.n, [q.x, q.y]])); };
  let w = 0;
  const W = (...points) => m.wires.push({ id: `w${++w}`, points, color: 'blue' });
  const u = add('U1', '74923', 0, 0), v = add('V1', 'supply', -20, -20), k = add('KP1', 'keypad-4x4', 0, 40);
  const [plus, minus] = [v.get(1), v.get(2)];
  W(plus, u.get(20)); W(minus, u.get(10)); W(minus, u.get(14));
  [1, 2, 3, 4, 12, 11, 9, 8].forEach((n, i) => W(k.get(i + 1), u.get(n)));
  if (clock) W(add('S1', 'logic-switch', -40, 0, { label: 'ck' }).get(1), u.get(6));
  [13, 15, 16, 17, 18, 19].forEach((n, i) => { const d = add(`D${i + 1}`, 'led', 30 + 3 * i, 20, { label: ['da', 'e4', 'e3', 'e2', 'e1', 'e0'][i] }); W(u.get(n), d.get(1)); W(minus, d.get(2)); });
  return normalizeCircuit(m);
}
// what is done: keys pressed and let go, the clock's periods between; and DA and the code (E…A) expected after each
const press = (...keys) => ({ keys, n: 9 }), code = (k) => `1${KEYPAD_KEYS.indexOf(k).toString(2).padStart(5, '0')}`;
const last = (k) => `0${code(k).slice(1)}`;
const STEPS = [...KEYPAD_KEYS.flatMap((k) => [[press(k), code(k)], [press(), last(k)]]),
  // (two-key roll-over: 5 held, 9 pressed too: 5's code; 5 let go: DA low, then 9's; 9 let go: its code kept)
  [press('5'), code('5')], [press('5', '9'), code('5')], [{ keys: ['9'], n: 4 }, last('5')], [press('9'), code('9')], [press(), last('9')],
  // (two keys of one row, #9945: its line low with either's column: 4's code, then 6's; and the other way round)
  ...[['4', '6'], ['6', '4']].flatMap(([a, b]) => [[press(a), code(a)], [press(a, b), code(a)], [{ keys: [b], n: 4 }, last(a)], [press(b), code(b)], [press(), last(b)]])];
/** The vectors of the bench's inputs, two a period, and the places where STEPS' outputs are read. */
function vectors() {
  const v = [], read = [];
  for (const [{ keys, n }, want] of STEPS) {
    for (let i = 0; i < n; i++) for (const ck of [0, 1]) v.push({ ck, on: keys });
    read.push([v.length - 1, want]);
  }
  return { v, read };
}

test('#9237 the MM74C923 on a keypad, in the engine: every key\'s code, its roll-over, the last code kept; Check clean', () => {
  const m = bench(), { v, read } = vectors(), sim = createCircuitSim(m);
  assert.deepEqual(checkCircuit(m), [], 'its rows, pulled up inside, do not float while no key is pressed');
  const got = v.map(({ ck, on }) => {
    KEYPAD_KEYS.forEach((k, i) => sim.set('KP1', on.includes(k), i));
    sim.run();
    sim.set('S1', ck === 1);
    sim.run();
    const o = sim.outputs();
    return ['da', 'e4', 'e3', 'e2', 'e1', 'e0'].map((x) => o[x]).join('');
  });
  for (const [i, want] of read) assert.equal(got[i], want, `period ${i >> 1}`);
});

test('#9237 the same in the circuit\'s HDL, VHDL and Verilog, simulated, and the digital model synthesis builds: no warnings', () => {
  const m = bench(), { v, read } = vectors(), { inputs, outputs } = circuitPorts(m), names = ['da', 'e4', 'e3', 'e2', 'e1', 'e0'];
  assert.deepEqual(outputs.map((x) => x.name).sort(), [...names].sort());
  const key = (name) => KEYPAD_KEYS.find((k) => name === `KP1_${k === '*' ? 'star' : k === '#' ? 'hash' : k}`);
  const given = v.map(({ ck, on }) => Object.fromEntries(inputs.map((i) => [i.name, i.name === 'ck' ? ck : on.includes(key(i.name)) ? 1 : 0])));
  for (const lang of ['vhdl', 'verilog']) {
    const path = lang === 'vhdl' ? 'dut.vhd' : 'dut.v', g = generateCircuit(m, lang);
    for (const [what, text] of [['simulation', g.code], ['digital', synthesisText(g.code, lang)]]) {
      const lib = compile([{ path, text }]), d = elaborate(lib, m.name);
      assert.deepEqual([...lib.errors, ...d.diags, ...designChecks(lib, d, { lint: true })].map((e) => e.message), [], `${lang} ${what}: no warnings`);
      const r = simulate([{ path, text }, { path: 'tb.v', text: circuitBench(m, given, { ins: inputs.map((x) => x.name), outs: names, ns: 1000 }) }], 'tb', { until: 1e12 });
      assert.deepEqual(r.errors, [], `${lang} ${what}`);
      const got = r.sim.log.map((e) => String(e.text).trim()).filter((x) => /^[01xz]+$/.test(x));
      assert.equal(got.length, v.length);
      for (const [i, want] of read) assert.equal(got[i], want, `${lang} ${what}, period ${i >> 1}`);
    }
  }
});

test('#9237 its clock left open is said, its rows left open are not; how a pulled up input reads; its Part info in both languages', () => {
  assert.deepEqual(checkCircuit(bench({ clock: false })).map((d) => `${d.severity}: ${d.message}`), ['warning: U1 pin 6 (OSC) is floating: a CMOS input reads X']);
  assert.deepEqual([readInput('cmos', 'Z', true), readInput('cmos', 'Z'), readInput('cmos', '0', true), readInput('cmos', 'X', true)], ['1', 'X', '0', 'X']);
  assert.deepEqual(PARTS['74923'].pins.filter((q) => q.pullup).map((q) => q.name), ['Y1', 'Y2', 'Y3', 'Y4', 'Y5']);
  const info = partInfo('74923');
  assert.deepEqual([info.chip, info.package, info.power, info.delay, [info.pins[6].n, info.pins[6].name, info.pins[6].role]], ['MM74C923', 'DIP-20', 'VCC 20, GND 10', 60, [7, 'KBM', 'not simulated']]);
  assert.match(info.note, /^Its clock goes on OSC \(pin 6\), 10 kHz at most: .* four periods of OSC; /);
  assert.match(CIRCUIT_PT[info.note], /^O relógio liga a OSC \(pino 6\), 10 kHz no máximo: /);
});
