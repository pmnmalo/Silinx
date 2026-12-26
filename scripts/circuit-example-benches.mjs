#!/usr/bin/env node
// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Circuit examples' benches of 74xx ICs (#7044; Pedro: most of the examples of New Project's Start with Circuit are a
// circuit only, their bench alone, no other source): each a full breadboard and its supply (core/circuit-templates.js
// boards), its ICs placed and wired with jumpers by the Circuit Wizard's assemblies' builder (core/circuit-assemblies.js),
// its switches, buttons and clocks its inputs, its LEDs and 7-segment displays its outputs, each labelled:
//   - gates-circuit: a 4-bit number's primality, the gates example's NAND form: 7404 (a̅, b̅, c̅), two 7410 (four 3-input
//     NANDs), a 7420 (their 4-input NAND) on the LED prime; the switches sw[0]…sw[3] (d, c, b, a);
//   - breadboard-circuit: its own bench, drawn by hand (a 74161 counting the presses of a button synchronised by a 74194);
//   - blinky-circuit: a knight rider: a clock into a 74161 (counting while the switch run is on; off, cleared), its QA…QC
//     each XORed with QD (7486: 0…7 then 7…0) into a 74138, its outputs (active low) on 8 LEDs from +: one lit, sweeping
//     back and forth;
//   - stopwatch-circuit: a 10 Hz clock ANDed with a switch run (7408) into two 7490s (BCD: tenths, then seconds on the
//     first one's QD), each on a 7447 and a common anode display; a button clear resets both (press it first: a 7490 starts
//     at no count, as the Circuit Wizard's counter).
// The analog ones (#10947), each of a few parts on a half breadboard, its holes given by hand, its instruments above it:
//   - rc-circuit: a function generator (a square wave, 100 Hz) charging and discharging 100 nF through 10 kΩ, the generator
//     and the capacitor on an oscilloscope, 1 ms (a time constant) a division;
//   - oscillator-circuit: a 7414's inverter with 330 Ω from its output to its input and 1000 µF to GND, both on an
//     oscilloscope, its output through a second inverter on an LED.
// Run: node scripts/circuit-example-benches.mjs [--write] (writes examples/<name>/bench/bench.circ.json; without --write
// it checks that the files are the ones it makes).
import fs from 'node:fs';
import path from 'node:path';
import { circuitTemplate } from '../core/circuit-templates.js';
import { bench, decoder, button } from '../core/circuit-assemblies.js';
import { normalizeCircuit } from '../core/circuit.js';
import { addPart, addWire, setPartProps } from '../core/circuit-edit.js';

const ROOT = path.join(import.meta.dirname, '..');
const board = (name) => bench(circuitTemplate('boards', { n: 1, size: 'full' }, { name, lang: 'vhdl' }));
// an IC's unused inputs on −: none floating (a 74LS input left open reads high, said by the check)
const tie = (b, U, pins) => { for (const n of pins) b.link(`${U}.${n}`, '-'); };

// the circuit `m` gone on with by hand: a part at a hole of the breadboard ('b5') or a grid point, a wire from a hole or a
// point to another, by its bends
function byHand(m) {
  let c = m;
  const ok = (r) => { if (r.error) throw new Error(r.error); c = r.model; return r.id; };
  const at = (x) => (Array.isArray(x) || x.includes('.') ? x : `BB1.${x}`);
  return {
    get model() { return c; },
    put(type, where, { rot = 0, label, ...props } = {}) {
      const id = ok(addPart(c, { type, at: at(where), rot, label }));
      if (Object.keys(props).length) ok(setPartProps(c, id, props));
      return id;
    },
    wire(color, from, to, ...via) { ok(addWire(c, { from: at(from), to: at(to), color, via })); },
  };
}
const half = () => byHand(circuitTemplate('boards', { n: 1, size: 'half' }, { name: 'bench', lang: 'vhdl' }));

function gates() {
  const b = board('bench');
  // d, c, b, a: the switches sw[0] (the lsb) … sw[3]
  const [d, c, bb, a] = [0, 1, 2, 3].map((k) => `${b.switch(2 + 2 * k, `sw[${k}]`)}.out`);
  const N = b.put('7404', 'f12');
  b.power(N);
  b.link(a, `${N}.1`); b.link(bb, `${N}.3`); b.link(c, `${N}.5`);
  tie(b, N, [9, 11, 13]);
  const [na, nb, nc] = [`${N}.2`, `${N}.4`, `${N}.6`];
  // q1 = (a̅ b̅ c)̅, q2 = (a̅ b d)̅, q3 = (b c̅ d)̅ on the first 7410; q4 = (b̅ c d)̅ on the second
  const T1 = b.put('7410', 'f21'), T2 = b.put('7410', 'f30');
  b.power(T1); b.power(T2);
  [[na, nb, c], [na, bb, d], [bb, nc, d]].forEach((ins, g) => ins.forEach((s, j) => b.link(s, `${T1}.${[[1, 2, 13], [3, 4, 5], [9, 10, 11]][g][j]}`)));
  [nb, c, d].forEach((s, j) => b.link(s, `${T2}.${[1, 2, 13][j]}`));
  tie(b, T2, [3, 4, 5, 9, 10, 11]);
  // prime = (q1 q2 q3 q4)̅
  const F = b.put('7420', 'f39');
  b.power(F);
  [[`${T1}.12`, 1], [`${T1}.6`, 2], [`${T1}.8`, 4], [`${T2}.12`, 5]].forEach(([s, n]) => b.link(s, `${F}.${n}`));
  tie(b, F, [9, 10, 12, 13]);
  b.led(48, 'prime', `${F}.6`);
  return b.model;
}

function blinky() {
  const b = board('bench');
  const ck = `${b.put('clock', 'a2', { label: 'clk', hz: 8 })}.out`;
  const run = `${b.switch(4, 'run')}.out`;
  // a 74161 counting while run is on (off: cleared, CLR̅ low), LOAD̅, ENP, ENT high, its data inputs on −
  const C = b.put('74161', 'f8');
  b.power(C);
  b.link(ck, `${C}.2`, 'yellow'); b.link(run, `${C}.1`);
  for (const n of [9, 7, 10]) b.link(`${C}.${n}`, '+');
  tie(b, C, [3, 4, 5, 6]);
  // QA, QB, QC each XORed with QD: 0…7, then 7…0
  const X = b.put('7486', 'f16');
  b.power(X);
  [[14, 1], [13, 4], [12, 9]].forEach(([q, n]) => { b.link(`${C}.${q}`, `${X}.${n}`); b.link(`${C}.11`, `${X}.${n + 1}`); });
  tie(b, X, [12, 13]);
  // a 74138 enabled (G1 high, G2A̅ and G2B̅ low), its outputs active low on the LEDs from +
  const D = b.put('74138', 'f25');
  b.power(D);
  [3, 6, 8].forEach((y, k) => b.link(`${X}.${y}`, `${D}.${k + 1}`));
  b.link(`${D}.6`, '+'); tie(b, D, [4, 5]);
  [15, 14, 13, 12, 11, 10, 9, 7].forEach((n, k) => {
    const id = b.put('led', `i${34 + 3 * k}`, { label: `led[${k}]` });
    b.link(`${id}.A`, '+'); b.link(`${id}.K`, `${D}.${n}`);
  });
  return b.model;
}

function stopwatch() {
  const b = board('bench');
  const ck = `${b.put('clock', 'a2', { label: 'clk', hz: 10 })}.out`;
  const run = `${b.switch(4, 'run')}.out`;
  const clear = button(b, 6, 'clear', true);
  // the clock while run is on
  const A = b.put('7408', 'f11');
  b.power(A);
  b.link(ck, `${A}.1`, 'yellow'); b.link(run, `${A}.2`);
  tie(b, A, [4, 5, 9, 10, 12, 13]);
  // two 7490s, BCD (QA into CKB): the tenths on the gated clock, the seconds on the tenths' QD; clear on R0(1), R0(2)
  const T = b.put('7490', 'f19'), S = b.put('7490', 'f27');
  for (const U of [T, S]) {
    b.power(U);
    b.link(`${U}.12`, `${U}.1`);
    tie(b, U, [6, 7]);
  }
  // (clear to the first one's R0(1), on from there: the button's strip has holes for one jumper more)
  b.link(clear, `${T}.2`); b.link(`${T}.2`, `${T}.3`); b.link(`${T}.2`, `${S}.2`); b.link(`${S}.2`, `${S}.3`);
  b.link(`${A}.3`, `${T}.14`, 'yellow'); b.link(`${T}.11`, `${S}.14`, 'yellow');
  const q = (U) => [12, 9, 8, 11].map((n) => `${U}.${n}`);
  decoder(b, b.put('7447', 'f35'), q(T), b.put('seg7-ca', 'i59', { label: 'tenths' }), true);
  decoder(b, b.put('7447', 'f44'), q(S), b.put('seg7-ca', 'i53', { label: 'secs' }), true);
  return b.model;
}

function rc() {
  const b = half();
  b.put('function-generator', [2, -7], { hz: 100, vhigh: 5, vlow: 0, duty: 50 });
  b.put('oscilloscope', [15, -7], { tdiv: 1e-3, vdiv: 1, level: 2.5 });
  // the generator through R1 into C1, C1 to GND
  b.put('resistor', 'b5', { ohms: 10e3 });
  b.put('capacitor', 'e9', { farads: 100e-9 });
  b.wire('yellow', 'FG1.OUT', 'c5', [2, 2]);
  b.wire('black', 'FG1.COM', 'tn4');
  b.wire('black', 'a10', 'tn10');
  // CH1 the generator, CH2 the capacitor
  b.wire('yellow', 'OSC1.CH1', 'a5', [15, -2], [4, -2]);
  b.wire('blue', 'OSC1.CH2', 'a9', [16, -1], [8, -1]);
  return b.model;
}

function oscillator() {
  const b = half();
  b.put('oscilloscope', [6, -7], { tdiv: 0.1, vdiv: 1, level: 1.2 });
  b.put('7414', 'f12');
  b.wire('red', 'a12', 'tp12'); b.wire('black', 'j18', 'bn18');
  // R1 from the sixth inverter's output (pin 12) to its input (pin 13), C1 from its input to GND
  b.put('resistor', 'b4', { ohms: 330 });
  b.put('capacitor', 'e3', { farads: 1000e-6 });
  b.wire('blue', 'c4', 'c13'); b.wire('green', 'd8', 'd14'); b.wire('black', 'a3', 'tn3');
  // its output through the fifth (pins 11 and 10), which sinks an LED's current from + through R2 (a 74LS output sinks 8 mA
  // and sources 0.4 mA): lit while the oscillator's output is high. Green: a 74LS high output is 3.4 V only, and a red LED would
  // keep a faint current
  b.wire('green', 'b14', 'b15');
  b.put('resistor', 'b19', { ohms: 470 }); b.wire('red', 'a19', 'tp19');
  b.put('led', 'e23', { label: 'blink', color: 'green' });
  b.wire('blue', 'd16', 'd24');
  // the other inverters' inputs on −
  for (const [h, r] of [['j12', 'bn12'], ['j14', 'bn14'], ['j16', 'bn16'], ['a17', 'tn17']]) b.wire('black', h, r);
  // CH1 the capacitor, CH2 the output
  b.wire('blue', 'OSC1.CH1', 'a4', [6, -1], [3, -1]);
  b.wire('green', 'OSC1.CH2', 'a8');
  return b.model;
}

// (breadboard-fpga's circuit before that example was removed, #8041: the bench keeps it as it is)
const breadboardCircuit = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/breadboard-circuit/bench/bench.circ.json'), 'utf8'));

/** The benches, by example. */
const BENCHES = { 'gates-circuit': gates, 'breadboard-circuit': breadboardCircuit, 'blinky-circuit': blinky, 'stopwatch-circuit': stopwatch,
  'rc-circuit': rc, 'oscillator-circuit': oscillator };
/** An example's bench's text, as the file holds it. */
const benchText = (name) => `${JSON.stringify(normalizeCircuit(BENCHES[name]()), null, 2)}\n`;

if (import.meta.url === `file://${process.argv[1]}`) {
  const write = process.argv.includes('--write');
  let stale = 0;
  for (const name of Object.keys(BENCHES)) {
    const file = path.join(ROOT, 'examples', name, 'bench', 'bench.circ.json'), text = benchText(name);
    if (write) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); console.log(`${name}: written`); continue; }
    const same = fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text;
    if (!same) { stale++; console.log(`${name}: not the bench this script makes (node scripts/circuit-example-benches.mjs --write)`); }
  }
  if (stale) process.exit(1);
}
