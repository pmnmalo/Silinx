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
// The analog ones (#10947), each of a few parts on a breadboard, its holes given by hand, its instruments above it:
//   - rc-circuit: a function generator (a square wave, 100 Hz) charging and discharging 100 nF through 10 kΩ, the generator
//     and the capacitor on an oscilloscope, 1 ms (a time constant) a division;
//   - oscillator-circuit: a 7414's inverter with 330 Ω from its output to its input and 1000 µF to GND, both on an
//     oscilloscope, its output through a second inverter on an LED;
//   - debounce-circuit: a contact that chatters (a button to a function generator, 200 Hz: Try it's button does not bounce),
//     counted straight and through 10 kΩ, 1 µF and a Schmitt trigger (a 40106), each count on three LEDs (a 4520);
//   - pwm-circuit: a 1 kHz PWM through 10 kΩ and 1 µF, a voltmeter and an oscilloscope;
//   - ladder-circuit: a 4520 counting a 50 Hz clock on an R-2R ladder (10 kΩ, 20 kΩ), its staircase on an oscilloscope;
//   - nightlight-circuit: a light-dependent resistor under 2.2 kΩ, an LM393, its threshold a potentiometer's, an LED.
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
const byHandOn = (size) => byHand(circuitTemplate('boards', { n: 1, size }, { name: 'bench', lang: 'vhdl' }));
const half = () => byHandOn('half'), full = () => byHandOn('full');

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

function debounce() {
  const h = full();
  // the contact: the button to the generator, whose 5 V one millisecond in five opens it again; its line pulled up by R1,
  // straight to a 40106's inverter, and through R2 and C1 to another; each inverter's output on a counter of the 4520 (both
  // cleared as the power comes on by C2 and R3), its three bits on LEDs through 1 kΩ (a 4520's
  // output at 5 V gives about 1 mA). The probe on the generator's line says what it stands for
  h.put('oscilloscope', [13, -7], { tdiv: 5e-3, vdiv: 1, level: 2.5, edge: 'fall', mode: 'normal' });
  h.put('function-generator', [1, 20], { hz: 200, vhigh: 5, vlow: 0, duty: 20 });
  h.put('button', 'j2', { label: 'press' });
  h.put('resistor', 'h1', { ohms: 10e3 }); h.put('resistor', 'g5', { ohms: 10e3 }); h.put('capacitor', 'i9', { farads: 1e-6 });
  h.wire('red', 'j1', 'bp1'); h.wire('black', 'j10', 'bn10');
  h.wire('yellow', 'FG1.OUT', 'i2', [1, 21], [-3, 21], [-3, 10]); h.wire('black', 'FG1.COM', 'bn8', [2, 22], [7, 22]);
  h.put('probe', 'g2', { label: 'contact_chatter' });
  h.put('40106', 'f11'); h.wire('red', 'a11', 'tp11'); h.wire('black', 'j17', 'bn17');
  for (const k of [11, 13, 15]) h.wire('black', `j${k}`, `bn${k}`); h.wire('black', 'a14', 'tn14');
  h.wire('yellow', 'f5', 'c12', [4, 6], [7, 6], [7, 2]); h.wire('blue', 'f9', 'd16', [8, 3]);
  h.put('4520', 'f22'); h.wire('red', 'a22', 'tp22'); h.wire('black', 'j29', 'bn29'); h.wire('red', 'j23', 'bp23'); h.wire('red', 'a28', 'tp28');
  h.wire('yellow', 'a13', 'a29', [12, -1], [28, -1]); h.wire('blue', 'c17', 'h22', [17, 2], [17, 6], [20, 6], [20, 9]);
  h.put('capacitor', 'h19', { farads: 100e-9 }); h.put('resistor', 'i20', { rot: 1, ohms: 100e3 }); h.wire('red', 'j19', 'bp19');
  h.wire('white', 'j20', 'j28', [20, 11], [20, 13], [27, 13]); h.wire('white', 'f20', 'd23', [19, 3]);
  for (const [k, c, top, bottom] of [[2, 33, 'b', 'i'], [1, 38, 'c', 'h'], [0, 43, 'd', 'g']]) {
    h.put('led', `e${c}`, { label: `direct[${k}]` });
    h.put('resistor', [c, -3], { rot: 1, ohms: 1e3 });
    h.wire('yellow', `${top}${27 - k}`, `${top}${c}`);
    h.put('led', `f${c}`, { label: `clean[${k}]`, color: 'green' });
    h.put('resistor', [c, 10], { rot: 1, ohms: 1e3 });
    h.wire('blue', `${bottom}${24 + k}`, `${bottom}${c}`);
  }
  h.wire('yellow', 'OSC1.CH1', 'a12', [13, -2], [11, -2]); h.wire('blue', 'OSC1.CH2', 'a16', [14, -1], [15, -1]);
  return h.model;
}

function pwm() {
  const b = half();
  // the generator (a PWM, its duty cycle turned while trying it) through R1 into C1, read by VM1
  b.put('function-generator', [2, -7], { hz: 1000, vhigh: 5, vlow: 0, duty: 50 });
  b.put('oscilloscope', [15, -7], { tdiv: 5e-4, vdiv: 1, level: 2.5 });
  b.put('resistor', 'b5', { ohms: 10e3 }); b.put('capacitor', 'e13', { farads: 1e-6 }); b.put('voltmeter', 'e18');
  b.wire('yellow', 'FG1.OUT', 'c5', [2, 2]); b.wire('black', 'FG1.COM', 'tn4');
  b.wire('blue', 'd9', 'd13'); b.wire('blue', 'b13', 'b18'); b.wire('black', 'a14', 'tn14'); b.wire('black', 'a19', 'tn19');
  b.wire('yellow', 'OSC1.CH1', 'a5', [15, -2], [4, -2]); b.wire('blue', 'OSC1.CH2', 'a13', [16, -1], [12, -1]);
  return b.model;
}

function ladder() {
  const b = half();
  // the 4520's first counter on the clock (its enable high), cleared as the power comes on by C1 and R1; the second one's
  // inputs on −. Its Q1…Q4 each through 20 kΩ to a node of the ladder, 10 kΩ between the nodes, 20 kΩ from the first to −
  b.put('oscilloscope', [10, -7], { tdiv: 0.05, vdiv: 1, level: 2.5, on2: false }); b.put('voltmeter', [28, -7]);
  b.put('4520', 'f7'); const CK = b.put('clock', [-4, 6], { label: 'clk', hz: 50 });
  b.wire('red', 'a7', 'tp7'); b.wire('black', 'j14', 'bn14'); b.wire('red', 'j8', 'bp8');
  for (const k of [8, 13, 14]) b.wire('black', `a${k}`, `tn${k}`);
  b.wire('yellow', `${CK}.out`, 'g7', [5, 6], [5, 8]);
  b.put('capacitor', 'h3', { farads: 100e-9 }); b.put('resistor', 'i4', { rot: 1, ohms: 100e3 });
  b.wire('red', 'j3', 'bp3'); b.wire('white', 'j4', 'j13', [5, 11], [5, 13], [12, 13]);
  [17, 21, 25, 29].forEach((c) => b.put('resistor', `e${c}`, { rot: 1, ohms: 20e3 }));
  b.put('resistor', 'c13', { ohms: 20e3 });
  for (const h of ['b17', 'c21', 'd25']) b.put('resistor', h, { ohms: 10e3 });
  b.wire('green', 'j9', 'j17'); b.wire('green', 'i10', 'i21'); b.wire('green', 'h11', 'h25'); b.wire('green', 'j12', 'j29', [11, 12], [28, 12]);
  b.wire('blue', 'VM1.+', 'a29'); b.wire('black', 'VM1.COM', 'tn30');
  b.wire('yellow', 'OSC1.CH1', 'b29', [10, -1], [26, -1], [26, 1]);
  return b.model;
}

function nightLight() {
  const b = half();
  // the light's divider (R1 over LDR1) on the second comparator's IN−, the threshold (RV1) on its IN+: in the dark the
  // first is above the second, the output low, the LED lit through R2, 4.7 mA (an
  // LM393 is guaranteed to sink 6 mA); R3 its pull-up. The first comparator's inputs on −
  b.put('voltmeter', [21, -7]); b.put('voltmeter', [26, -7]);
  b.put('lm393', 'f12'); b.wire('red', 'a12', 'tp12'); b.wire('black', 'j15', 'bn15'); b.wire('black', 'j13', 'bn13'); b.wire('black', 'j14', 'bn14');
  b.put('resistor', [17, -4], { rot: 1, ohms: 2200 }); b.put('ldr', 'e22', { lux: 100 }); b.wire('black', 'a23', 'tn23');
  b.put('potentiometer', 'e26', { ohms: 10e3, pos: 50 }); b.wire('black', 'a26', 'tn26'); b.wire('red', 'a28', 'tp28');
  b.wire('blue', 'c22', 'c18'); b.wire('blue', 'b18', 'b14'); b.wire('green', 'b27', 'a15', [24, 1], [24, -1], [14, -1]);
  b.put('resistor', 'b5', { ohms: 680 }); b.wire('red', 'a5', 'tp5'); b.put('led', 'e9', { label: 'light' }); b.wire('blue', 'd10', 'd13'); b.put('resistor', [12, -4], { rot: 1, ohms: 10e3 });
  b.wire('blue', 'VM1.+', 'a22'); b.wire('black', 'VM1.COM', 'tn24', [22, -5], [23, -5]);
  b.wire('green', 'VM2.+', 'a27'); b.wire('black', 'VM2.COM', 'tn29', [27, -5], [28, -5]);
  return b.model;
}

// (breadboard-fpga's circuit before that example was removed, #8041: the bench keeps it as it is)
const breadboardCircuit = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/breadboard-circuit/bench/bench.circ.json'), 'utf8'));

/** The benches, by example. */
const BENCHES = { 'gates-circuit': gates, 'breadboard-circuit': breadboardCircuit, 'blinky-circuit': blinky, 'stopwatch-circuit': stopwatch,
  'rc-circuit': rc, 'oscillator-circuit': oscillator,
  'debounce-circuit': debounce, 'pwm-circuit': pwm, 'ladder-circuit': ladder, 'nightlight-circuit': nightLight };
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
