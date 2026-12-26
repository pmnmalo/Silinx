// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The analog Circuit examples (#10947: core/examples.js ANALOG_ORDER, scripts/circuit-example-benches.mjs): each one's
// figures by its formula, by hand from its bench's own part values, against Silinx's solver (core/circuit-analog.js) and
// against ngspice (server/ngspice.js) on the same run; Check Circuit with no warnings, the run with none.
//
// The tolerances: Silinx's solver steps 50 mV at most, by the trapezoidal rule, and finds a crossing within a millivolt:
// 2 mV on a voltage; on a time, 0.25 % (a millivolt past each threshold is 0.12 % of the oscillator's charge).
// ngspice, in steps a ten thousandth of the run at most: 5 mV and 0.25 %.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { normalizeCircuit } from '../core/circuit.js';
import { createCircuitSim, runMessages } from '../core/circuit-sim.js';
import { checkCircuit } from '../core/circuit-check.js';
import { isAnalogCircuit } from '../core/circuit-analog.js';
import { INPUT_SPEC, OUTPUT_SPEC, ldrOhms } from '../core/circuit-analog-parts.js';
import { GENERATOR_OHMS } from '../core/circuit-analog-devices.js';
import { createTrace, crossings, measure } from '../core/scope.js';
import { spiceNetlist, readSpiceResult } from '../core/circuit-spice.js';
import { createNgspice } from '../server/ngspice.js';
import { ANALOG_ORDER, CIRCUIT_ORDER } from '../core/examples.js';

const MV = 2e-3, MV_SPICE = 5e-3, REL = 0.0025;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b} (±${tol})`);
const bench = (ex) => normalizeCircuit(JSON.parse(fs.readFileSync(new URL(`../examples/${ex}/bench/bench.circ.json`, import.meta.url), 'utf8')));
const part = (m, id) => m.parts.find((p) => p.id === id);
const ng = await createNgspice();
after(() => ng.close());

/** The bench `m` run for `seconds`, the pins `pins` ('C1.1') traced: { sim, own, spice, t0 }, own and spice each { pin: its
 *  trace } (core/scope.js), Silinx's sampled at each of its updates, ngspice's on the same run; no warning from either.
 *  `still`: a circuit with nothing moving but its changes, its voltages held between them. `before(sim)`: what is done first, not traced; the run starts at `t0`. `during(sim)`: the run itself, else `seconds`. */
async function run(m, pins, seconds, { before = () => {}, during = null, still = false } = {}) {
  const traces = (o) => Object.fromEntries(pins.map((p) => [p, createTrace(o)]));
  const own = traces({ step: still }), spice = traces();
  let sim = null, on = false;
  sim = createCircuitSim(m, { onUpdate: (t) => { if (on) for (const p of pins) own[p].add(t * 1e-9, sim.pinVolts(p)); } });
  assert.equal(sim.analog, true);
  const r = [sim.run()];
  before(sim);
  sim.recordSpice();
  on = true;
  for (const p of pins) own[p].add(sim.time * 1e-9, sim.pinVolts(p));
  const t0 = sim.time * 1e-9, end = sim.time + seconds * 1e9;
  if (during) during(sim);
  while (sim.time < end) r.push(sim.advance(Math.min(0.1e9, end - sim.time)));
  assert.deepEqual([...new Set(r.flatMap((x) => runMessages(sim, x)))], [], 'the run: no warnings');
  assert.deepEqual(sim.servoWarnings(), [], 'no part with too much current');
  const n = spiceNetlist(sim.spiceRecord());
  assert.deepEqual(n.warnings, []);
  const step = (seconds / 1e4).toExponential();
  const { result, errors } = await ng.run(n.text.replace(/^\.tran \S+ (\S+) UIC$/m, `.tran ${step} $1 0 ${step} UIC`));
  assert.deepEqual(errors, []);
  const w = readSpiceResult(result, n.nodes);
  for (const p of pins) { const v = w.byNet.get(sim.nets.pinNet.get(p)); w.t.forEach((t, i) => spice[p].add(t0 + t, v[i])); }
  return { sim, own, spice, t0 };
}
// (the two solvers' traces, each with its voltage's tolerance)
const both = ({ own, spice }) => [['Silinx', own, MV], ['ngspice', spice, MV_SPICE]];
const widths = (xs) => xs.slice(1).map((x, i) => ({ s: x.t - xs[i].t, dir: xs[i].dir }));

test('#10947 the analog examples: after the digital ones, each solved as a circuit, Check Circuit with no warnings', () => {
  assert.deepEqual(CIRCUIT_ORDER.slice(-ANALOG_ORDER.length), ANALOG_ORDER);
  assert.deepEqual(CIRCUIT_ORDER.filter((n) => fs.existsSync(new URL(`../examples/${n}/bench/bench.circ.json`, import.meta.url)) && isAnalogCircuit(bench(n))), ANALOG_ORDER);
  for (const n of ANALOG_ORDER) assert.deepEqual(checkCircuit(bench(n)).map((d) => `${d.severity}: ${d.message}`), [], n);
});

test('#10947 rc-circuit: the capacitor\'s exponentials, τ = (R + 50 Ω) C: 63 % after a τ, its swing, its rise and fall times; ngspice the same', async () => {
  const m = bench('rc-circuit'), { hz, vhigh, vlow, duty } = part(m, 'FG1');
  assert.deepEqual([vhigh, vlow, duty], [5, 0, 50]);
  // (the generator's 50 Ω in series with R1)
  const tau = (part(m, 'R1').ohms + GENERATOR_OHMS) * part(m, 'C1').farads, T = 1 / hz;
  near(tau, 1.005e-3, 1e-9, 'τ');
  assert.ok(Math.abs(tau / part(m, 'OSC1').tdiv - 1) < 0.01, 'a time constant a division of the oscilloscope');
  // periodic: it charges from lo to hi in half a period, hi + lo = 5 V, hi − lo = 5 V (1 − x) / (1 + x), x = e^(−T/2τ)
  const x = Math.exp(-T / 2 / tau), hi = vhigh / (1 + x), lo = vhigh - hi;
  const r = await run(m, ['FG1.1', 'C1.1'], 6 * T);
  for (const [who, tr, mv] of both(r)) {
    const c = tr['C1.1'], t0 = 4 * T;   // (a rising edge, four periods on: 40 τ from the start)
    near(c.at(t0), lo, mv, `${who}: discharged`);
    near(c.at(t0 + T / 2), hi, mv, `${who}: charged`);
    for (const k of [1, 2, 3]) {
      near(c.at(t0 + k * tau), vhigh - (vhigh - lo) * Math.exp(-k), mv, `${who}: ${k} τ after the rise`);
      near(c.at(t0 + T / 2 + k * tau), hi * Math.exp(-k), mv, `${who}: ${k} τ after the fall`);
    }
    // the time to 63.2 % of the way from lo to 5 V: a τ
    const [up] = crossings(c, lo + (vhigh - lo) * (1 - Math.exp(-1)), t0, t0 + T / 2);
    near(up.t - t0, tau, REL * tau, `${who}: τ`);
    // its rise time, from 10 % to 90 % of its swing (2.2 τ of a full one)
    const at = (f) => tau * Math.log((vhigh - lo) / (vhigh - lo - f * (hi - lo))), q = measure(c, t0, t0 + T);
    near(q.rise, at(0.9) - at(0.1), REL * tau * 2, `${who}: its rise time`);
    near(q.vpp, hi - lo, 2 * mv, `${who}: its swing`);
    near(q.mean, 2.5, mv, `${who}: its mean`);
  }
});

test('#10947 oscillator-circuit: the 7414\'s hysteresis and its two exponentials: the period, the duty cycle, the thresholds; the LED blinks; ngspice the same', async () => {
  const m = bench('oscillator-circuit'), R = part(m, 'R1').ohms, C = part(m, 'C1').farads;
  // the output (6Y): its level through its resistance, with the second inverter's input on it (1.5 V through 4 kΩ); then R1
  // to the capacitor, the first inverter's own input on it (1.5 V through 4 kΩ): where it goes to, and its τ
  const { schmitt: { vtp, vtn }, src } = INPUT_SPEC.ttl, o = OUTPUT_SPEC.ttl;
  const beside = (v, ohms) => { const g = 1 / ohms + 1 / src.ohms; return { v: (v / ohms + src.volts / src.ohms) / g, ohms: 1 / g }; };
  const toward = (v, ohms) => { const y = beside(v, ohms), c = beside(y.v, y.ohms + R); return { v: c.v, tau: c.ohms * C }; };
  const h = toward(o.voh, o.rh), l = toward(o.vol, o.rl);
  const up = h.tau * Math.log((h.v - vtn) / (h.v - vtp)), down = l.tau * Math.log((vtp - l.v) / (vtn - l.v)), T = up + down;
  near(T, 0.436, 0.001, 'the period by the formula: about 2.3 Hz, an LED\'s blink the eye follows');
  assert.ok(10 * part(m, 'OSC1').tdiv > 2 * T, 'two periods on the oscilloscope\'s screen');
  const r = await run(m, ['C1.2', 'U1.12'], 3);
  for (const [who, tr, mv] of both(r)) {
    // (from its second edge: the first charge is from 0 V)
    const ws = widths(crossings(tr['U1.12'], 1.5)).slice(1);
    assert.ok(ws.length >= 8, `${who}: ${ws.length} half periods`);
    for (const w of ws) near(w.s, w.dir > 0 ? up : down, REL * (w.dir > 0 ? up : down), `${who}: ${w.dir > 0 ? 'high, charging' : 'low, discharging'}`);
    near(ws[0].s + ws[1].s, T, REL * T, `${who}: the period`);
    const q = measure(tr['C1.2'], 1, 3);
    near(q.min, vtn, mv, `${who}: the capacitor turns at the falling threshold`);
    near(q.max, vtp, mv, `${who}: and at the rising one`);
  }
  // the LED: lit while the output is high, the second inverter sinking its current from +, within a 74LS14's 8 mA; off while
  // it is low, that inverter's high level 3.4 V: under the 0.1 mA an LED is lit from
  const s = createCircuitSim(m), seen = { 0: new Set(), 1: new Set() };
  s.run();
  for (let k = 0; k < 300; k++) {
    s.advance(10e6);
    const mA = s.lampCurrents().D1, high = s.pin('U1', 12) === '1';
    seen[high ? 1 : 0].add(s.outputs().blink);
    if (high) near(mA, 6, 0.05, 'its current (mA)'); else assert.ok(mA < 0.05, `off: ${mA} mA`);
  }
  assert.deepEqual([[...seen[0]], [...seen[1]]], [['0'], ['1']]);
});

// a square wave between `lo` and `hi` volts, high for the share `d` of its period T, through a resistance into a capacitor
// (τ `tau`), once settled: its mean and its ripple, peak to peak
const filtered = ({ hi, lo = 0, d, T, tau }) => ({ mean: lo + d * (hi - lo), ripple: (hi - lo) * (1 - Math.exp(-d * T / tau)) * (1 - Math.exp(-(1 - d) * T / tau)) / (1 - Math.exp(-T / tau)) });

test('#10947 pwm-circuit: the mean its duty cycle\'s share of 5 V, its ripple by the exponentials, at 50 % and at 25 %; ngspice the same', async () => {
  const m = bench('pwm-circuit'), { hz, vhigh, duty } = part(m, 'FG1'), T = 1 / hz;
  const tau = (part(m, 'R1').ohms + GENERATOR_OHMS) * part(m, 'C1').farads;
  assert.deepEqual([hz, vhigh, duty], [1000, 5, 50]);
  near(filtered({ hi: 5, d: 0.5, T, tau }).ripple, 0.124, 0.001, 'the ripple by the formula');
  for (const d of [50, 25]) {
    const f = filtered({ hi: vhigh, d: d / 100, T, tau });
    // (settled: ten τ and more before the run)
    const r = await run(m, ['C1.1', 'VM1.1'], 10 * T, { before: (s) => { s.setSensed('FG1', 'duty', d); s.advance(0.12e9); } });
    for (const [who, tr, mv] of both(r)) {
      const q = measure(tr['C1.1'], r.t0 + 2 * T, r.t0 + 8 * T);
      near(q.mean, f.mean, mv, `${who}, ${d} %: its mean`);
      near(q.vpp, f.ripple, mv, `${who}, ${d} %: its ripple`);
      near(tr['VM1.1'].at(r.t0 + 5 * T), tr['C1.1'].at(r.t0 + 5 * T), 1e-9, 'the voltmeter on the capacitor');
    }
  }
});

test('#10947 ladder-circuit: the 16 steps by Thévenin, stage by stage, within 20 mV of 5 V × code / 16; ngspice the same', async () => {
  const m = bench('ladder-circuit'), o = OUTPUT_SPEC.cmos;
  assert.deepEqual(m.parts.filter((p) => p.type === 'resistor' && p.id !== 'R1').map((p) => p.ohms).sort((a, b) => a - b), [...Array(3).fill(10e3), ...Array(5).fill(20e3)]);
  // from the end on −, each bit joins its node through 20 kΩ and its output's 400 Ω, then 10 kΩ to the next
  const volts = (code) => {
    let v = 0, ohms = 20e3;
    for (let k = 0; k < 4; k++) {
      const vk = (code >> k) & 1 ? o.voh : o.vol, leg = 20e3 + ((code >> k) & 1 ? o.rh : o.rl);
      v = (v / ohms + vk / leg) / (1 / ohms + 1 / leg); ohms = 1 / (1 / ohms + 1 / leg);
      if (k < 3) ohms += 10e3;
    }
    return v;
  };
  const step = 0.002, clk = m.parts.find((p) => p.type === 'clock').id;
  const r = await run(m, ['VM1.1'], 17 * step, { before: (s) => s.advance(0.1e9),
    during: (s) => { for (let k = 0; k < 16; k++) { s.set(clk, true); s.advance(step * 5e8); s.set(clk, false); s.advance(step * 5e8); } } });
  for (const [who, tr, mv] of both(r)) {
    for (let k = 0; k < 16; k++) {
      const code = (k + 1) % 16;
      near(tr['VM1.1'].at(r.t0 + (k + 0.75) * step), volts(code), mv, `${who}: the code ${code}`);
      // (the outputs' 400 Ω, 2 % of a leg: a fifteenth of a step at most. A real 4520's, up to about 800 Ω at 5 V, more)
      near(volts(code), 5 * code / 16, 0.02, `the code ${code} by the ideal ladder`);
    }
  }
});

test('#10947 nightlight-circuit: the divider and the threshold by Ohm\'s law, the light it switches at by the LDR\'s curve; ngspice the same', async () => {
  const m = bench('nightlight-circuit'), R = part(m, 'R1').ohms;
  // the light at which the LDR\'s share of 5 V is the potentiometer\'s: R(lux) = R1 pos / (1 − pos), R(lux) = 10 kΩ (lux / 10)^−0.7
  const luxAt = (pos) => 10 * (10e3 / (R * pos / (1 - pos))) ** (1 / 0.7);
  near(luxAt(0.5), 87, 0.1, 'the threshold in the middle: 87 lux');
  const s = createCircuitSim(m);
  s.run();
  assert.equal(s.outputs().light, '0', 'as it opens, 100 lux: off');
  s.setSensed('LDR1', 'lux', 20); s.run();
  near(s.lampCurrents()[m.parts.find((p) => p.label === 'light').id], 4.7, 0.05, 'the LED\'s current (mA), under the 6 mA an LM393 is guaranteed to sink');
  for (const pos of [30, 50, 70]) {
    s.setSensed('RV1', 'pos', pos);
    const x = luxAt(pos / 100);
    for (const [lux, lit] of [[Math.ceil(x), '0'], [Math.floor(x), '1'], [0, '1'], [1000, '0']]) {
      s.setSensed('LDR1', 'lux', lux); s.run();
      assert.equal(s.outputs().light, lit, `${pos} %, ${lux} lux (switching at ${x.toFixed(1)})`);
    }
  }
  const r = await run(m, ['VM1.1', 'VM2.1'], 4e-3, { still: true, during: (x) => { x.advance(1e6); x.setSensed('LDR1', 'lux', 20); x.advance(1e6); x.setSensed('RV1', 'pos', 80); x.advance(1e6); } });
  const divider = (lux) => 5 * ldrOhms(lux) / (R + ldrOhms(lux));
  for (const [who, tr, mv] of both(r)) {
    for (const [ms, lux, pos] of [[0.5, 100, 50], [1.5, 20, 50], [2.5, 20, 80]]) {
      near(tr['VM1.1'].at(r.t0 + ms * 1e-3), divider(lux), mv, `${who}: the light's voltage at ${lux} lux`);
      near(tr['VM2.1'].at(r.t0 + ms * 1e-3), 5 * pos / 100, mv, `${who}: the threshold at ${pos} %`);
    }
  }
});

test('#10947 debounce-circuit: the contact\'s chatter filtered under the Schmitt trigger\'s threshold, its release an exponential; one count a press; ngspice the same', async () => {
  const m = bench('debounce-circuit'), { hz, vhigh, duty } = part(m, 'FG1'), T = 1 / hz;
  const pull = part(m, 'R1').ohms, R = part(m, 'R2').ohms, C = part(m, 'C1').farads, { vtp, vtn } = INPUT_SPEC.cmos.schmitt;
  const press = m.parts.find((p) => p.label === 'press').id;
  assert.equal(part(m, 'U1').type, '40106');
  // pressed: the line the generator's, through its 50 Ω against R1's 5 V; its mean and its ripple on C1
  const line = (v) => (v / GENERATOR_OHMS + 5 / pull) / (1 / GENERATOR_OHMS + 1 / pull), src = 1 / (1 / GENERATOR_OHMS + 1 / pull);
  const tau = (R + src) * C, f = filtered({ hi: line(vhigh), lo: line(0), d: duty / 100, T, tau });
  assert.ok(f.mean + f.ripple < vtn, `held, the chatter stays under both thresholds: ${f.mean} V, ${f.ripple} V of ripple`);
  const held = await run(m, ['C1.1'], 10 * T, { before: (s) => { s.advance(0.2e9); s.set(press, true); s.advance(0.15e9); } });
  for (const [who, tr, mv] of both(held)) {
    const q = measure(tr['C1.1'], held.t0 + T, held.t0 + 9 * T);
    near(q.mean, f.mean, 2 * mv, `${who}, held: its mean`);
    near(q.vpp, f.ripple, 2 * mv, `${who}, held: its ripple`);
  }
  // let go: C1 charged through R1 and R2, up to the rising threshold
  const up = (pull + R) * C, free = await run(m, ['C1.1'], 0.06, { before: (s) => { s.advance(0.2e9); s.set(press, true); s.advance(0.15e9); s.set(press, false); } });
  for (const [who, tr, mv] of both(free)) {
    const c = tr['C1.1'], v0 = c.at(free.t0 + 1e-4);
    for (const t of [5e-3, 20e-3, 50e-3]) near(c.at(free.t0 + 1e-4 + t), 5 - (5 - v0) * Math.exp(-t / up), mv, `${who}, let go: ${t} s on`);
    const [x] = crossings(c, vtp, free.t0), want = 1e-4 + up * Math.log((5 - v0) / (5 - vtp));
    near(x.t - free.t0, want, 2 * REL * want, `${who}: the time to ${vtp} V`);
  }
  // ten presses of different lengths: the clean count one more each, the direct one every falling edge of the line
  const s = createCircuitSim(m), count = (n) => [2, 1, 0].reduce((v, k) => 2 * v + Number(s.outputs()[`${n}[${k}]`]), 0);
  s.run(); s.advance(0.1e9);
  assert.deepEqual([count('direct'), count('clean')], [0, 0], 'both cleared as the power comes on');
  let edges = 0, last = s.pin('U1', 13);
  const wait = (ms) => { for (let k = 0; k < ms * 10; k++) { s.advance(1e5); const v = s.pin('U1', 13); if (last === '1' && v === '0') edges++; last = v; } };
  for (let k = 1; k <= 10; k++) {
    const was = edges;
    s.set(press, true); wait(40 + 7 * k); s.set(press, false); wait(60);
    assert.equal(count('clean'), k % 8, `press ${k}`);
    assert.ok(edges - was > 5, `press ${k}: ${edges - was} edges of the contact`);
    assert.equal(count('direct'), edges % 8, `press ${k}: the direct count its edges`);
    // (the LEDs lit by a 4520's output at 5 V, in Silinx: about 1 mA from a real one)
    for (const mA of Object.values(s.lampCurrents())) assert.ok(mA < 0.001 || (mA > 2.2 && mA < 2.5), `an LED's ${mA} mA`);
  }
});
