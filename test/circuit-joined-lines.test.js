// Open collector lines joined by closed contacts (#9945): two lines, each through a contact of its own onto one net (two
// keys of a keypad's row), are a wired AND: the net is low while any closed one's line is. The same in Try it's engine, in the
// circuit's HDL simulated and in its digital model (VHDL and Verilog, no warnings), and in its schematic, proved; each
// against the level computed here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proved } from './circuit-to-sch-helpers.mjs';
import { circuitBench, wiredCircuit } from './circuit-helpers.mjs';
import { generateCircuit } from '../core/circuit-hdl.js';
import { circuitPorts } from '../core/circuit.js';
import { createCircuitSim } from '../core/circuit-sim.js';
import { checkCircuit } from '../core/circuit-check.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { synthesisText } from '../core/translate-off.js';

const sw = (k, label) => ({ id: `S${k}`, type: 'logic-switch', label }), btn = (k, label) => ({ id: `B${k}`, type: 'button', label }), up = (k) => ({ id: `R${k}`, type: 'pull-up' });
/** A 7405's outputs 2 and 4 (of a and c), each pulled up and through a button (k1, k2) to one net; `parts` and `nets` the rest. */
const lines = (parts, nets) => wiredCircuit([{ id: 'P1', type: 'supply' }, { id: 'U1', type: '7405' }, sw(1, 'a'), sw(2, 'c'), btn(1, 'k1'), btn(2, 'k2'), up(1), up(2), { id: 'D1', type: 'led', label: 'y' }, ...parts],
  ['P1.1 U1.14', 'P1.2 U1.7 D1.2', 'S1.1 U1.1', 'S2.1 U1.3', 'U1.2 B1.1 R1.1', 'U1.4 B2.1 R2.1', ...nets]);
const U2 = { id: 'U2', type: '7404' }, inverted = ['P1.1 U2.14', 'P1.2 U2.7', 'U2.2 D1.1'];
const low = (v) => (v.k1 && v.a) || (v.k2 && v.c);
// { what: [the circuit, y expected, Check Circuit's messages, the conversion's warnings] }
const CASES = {
  'a pulled up net': [() => lines([U2, up(3)], [...inverted, 'B1.2 B2.2 U2.1 R3.1']), (v) => !!low(v), [], []],
  'a net with no pull of its own: its lines\', through the buttons': [() => lines([U2], [...inverted, 'B1.2 B2.2 U2.1']), (v) => !!low(v),
    ['warning: U2 pin 1 (1A) floats while the button B2 is released: a 74LS input reads high'],
    ['the net of B1 pin 2 (2), B2 pin 2 (2), U2 pin 1 (1A) floats while its contacts are open: the schematic reads it high (VCC)']],
  'an LED alone: dark while no button is pressed': [() => lines([], ['B1.2 B2.2 D1.1']), (v) => (v.k1 || v.k2) && !low(v), [], []],
  'a button to GND on the net too': [() => lines([U2, up(3), btn(3, 'k3')], [...inverted, 'B1.2 B2.2 B3.2 U2.1 R3.1', 'B3.1 P1.2']), (v) => !!(low(v) || v.k3), [], []],
  'a line through a slide switch, its other throw on a released one': [() => lines([U2, up(3), up(4), up(5), sw(3, 'e'), { id: 'X1', type: 'spdt', label: 'w' }], [...inverted, 'S3.1 U1.5', 'U1.6 X1.1 R4.1', 'U1.9 P1.2', 'U1.8 X1.3 R5.1', 'B1.2 B2.2 X1.2 U2.1 R3.1']),
    (v) => !!(low(v) || (!v.w && v.e)), [], []],
};
for (const [what, [make, y, check, warned]] of Object.entries(CASES)) {
  test(`#9945 open collector lines through contacts onto ${what}`, async () => {
    const m = make(), ins = circuitPorts(m).inputs.map((x) => x.name);
    const vectors = Array.from({ length: 2 ** ins.length }, (_, i) => Object.fromEntries(ins.map((n, j) => [n, (i >> j) & 1])));
    const want = vectors.map((v) => (y(v) ? '1' : '0'));
    assert.deepEqual(checkCircuit(m).map((d) => `${d.severity}: ${d.message}`), check);
    const sim = createCircuitSim(m), part = new Map(m.parts.filter((p) => ins.includes(p.label)).map((p) => [p.label, p.id]));
    assert.deepEqual(vectors.map((v) => { for (const n of ins) sim.set(part.get(n), !!v[n]); sim.run(); return String(sim.outputs().y); }), want, 'Try it');
    for (const lang of ['vhdl', 'verilog']) {
      const path = lang === 'vhdl' ? 'dut.vhd' : 'dut.v', g = generateCircuit({ ...m, lang }, lang);
      for (const [model, text] of [['simulation', g.code], ['digital', synthesisText(g.code, lang)]]) {
        const lib = compile([{ path, text }]), d = elaborate(lib, m.name);
        assert.deepEqual([...lib.errors, ...d.diags, ...designChecks(lib, d, { lint: true })].map((e) => e.message), [], `${lang} ${model}: no warnings`);
        const r = simulate([{ path, text }, { path: 'tb.v', text: circuitBench(m, vectors, { ins, outs: ['y'], ns: 1000 }) }], 'tb', { until: 1e12 });
        assert.deepEqual(r.errors, [], `${lang} ${model}`);
        assert.deepEqual(r.sim.log.map((e) => String(e.text).trim()).filter((x) => /^[01xz]$/i.test(x)), want, `${lang} ${model}`);
      }
      const v = await proved(m, lang);
      assert.deepEqual([v.r.errors, v.r.warnings, v.diagnostics, v.compiled, v.status, v.warnings], [undefined, warned, [], [], 'proved', []], `${lang}: its schematic, ${v.why}`);
    }
  });
}

test('#9945 one line at a time is a contact\'s copy, as before: a slide switch between two lines', () => {
  const m = lines([U2, up(3), { id: 'X1', type: 'spdt', label: 'w' }], [...inverted, 'B1.2 X1.1', 'U1.4 X1.3', 'X1.2 U2.1 R3.1']);
  for (const lang of ['vhdl', 'verilog']) assert.doesNotMatch(generateCircuit(m, lang).code, /through X1/, lang);
});

test('#9945 outputs driven both ways (a 7404\'s) fight still: X in Try it, their HDL copied by the contacts as before', () => {
  const m = lines([U2, up(3)], [...inverted, 'B1.2 B2.2 U2.1 R3.1']);
  m.parts.find((p) => p.id === 'U1').type = '7404';
  const sim = createCircuitSim(m);
  for (const id of ['S1', 'B1', 'B2']) sim.set(id, true);
  sim.run();
  assert.equal(sim.pin('U2', 1), 'X');
  for (const lang of ['vhdl', 'verilog']) assert.doesNotMatch(generateCircuit(m, lang).code, /through B1/, lang);
});
