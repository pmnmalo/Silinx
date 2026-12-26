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
import { INPUT_SPEC, OUTPUT_SPEC } from '../core/circuit-analog-parts.js';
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

/** The bench `m` run for `seconds`, the pins `pins` ('C1.1') traced: { sim, own, spice }, each { pin: its trace } (core/scope.js),
 *  Silinx's sampled at each of its updates, ngspice's on the same run; no warning from either. */
async function run(m, pins, seconds) {
  const traces = () => Object.fromEntries(pins.map((p) => [p, createTrace()]));
  const own = traces(), spice = traces();
  let sim = null;
  sim = createCircuitSim(m, { onUpdate: (t) => { if (sim) for (const p of pins) own[p].add(t * 1e-9, sim.pinVolts(p)); } });
  assert.equal(sim.analog, true);
  sim.recordSpice();
  const r = [sim.run()];
  while (sim.time < seconds * 1e9) r.push(sim.advance(Math.min(0.1e9, seconds * 1e9 - sim.time)));
  assert.deepEqual([...new Set(r.flatMap((x) => runMessages(sim, x)))], [], 'the run: no warnings');
  assert.deepEqual(sim.servoWarnings(), [], 'no part with too much current');
  const n = spiceNetlist(sim.spiceRecord());
  assert.deepEqual(n.warnings, []);
  const step = (seconds / 1e4).toExponential();
  const { result, errors } = await ng.run(n.text.replace(/^\.tran \S+ (\S+) UIC$/m, `.tran ${step} $1 0 ${step} UIC`));
  assert.deepEqual(errors, []);
  const w = readSpiceResult(result, n.nodes);
  for (const p of pins) { const v = w.byNet.get(sim.nets.pinNet.get(p)); w.t.forEach((t, i) => spice[p].add(t, v[i])); }
  return { sim, own, spice };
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
