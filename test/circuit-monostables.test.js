// The monostables (#9237, core/circuit-model-monostables.js, circuit-pulse.js): each chip against its
// data sheet's function, written here (what triggers it, what ends its pulse, whether one more trigger prolongs it), on
// random inputs, every edge of Q and Q̅ at its instant, in the engine and in the circuit's HDL in VHDL and in Verilog, no
// warnings; its pulse's length against the data sheets' own examples; the resistor and the capacitor as the circuit has
// them, one missing or impossible said by Check Circuit and the outputs X; in a device, no pulse; KiCad's symbols of them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PARTS, partPins } from '../core/circuit-parts.js';
import { newCircuit, normalizeCircuit } from '../core/circuit.js';
import { circuitNets } from '../core/circuit-net.js';
import { createCircuitSim } from '../core/circuit-sim.js';
import { checkCircuit } from '../core/circuit-check.js';
import { generateCircuit } from '../core/circuit-hdl.js';
import { pulseTiming } from '../core/circuit-pulse.js';
import { MONOSTABLE_ICS, k123 } from '../core/circuit-model-monostables.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { synthesisText } from '../core/translate-off.js';
import { partInfo } from '../core/circuit-part-info.js';
import { CATALOGUE } from '../core/kicad-catalogue-data.js';
import { CIRCUIT_PT } from '../web/js/i18n-circuit.js';
import { checkCores } from './circuit-model-sheet.mjs';

const bar = (s) => s.replace(/(.)$/, '$1̅');
const N123 = [bar('1A'), '1B', bar('1CLR'), bar('1Q'), '2Q', '2Cext', '2Rext/Cext', 'GND', bar('2A'), '2B', bar('2CLR'), bar('2Q'), '1Q', '1Cext', '1Rext/Cext', 'VCC'];
const n4000 = (r, up, dn) => ['CX1', 'RXCX1', `${bar(r)}1`, `${up}1`, `${dn}1`, 'Q1', `${bar('Q')}1`, 'VSS', `${bar('Q')}2`, 'Q2', `${dn}2`, `${up}2`, `${bar(r)}2`, 'RXCX2', 'CX2', 'VDD'];
// A data sheet's function, by pin number: `fires(c, p, s)`: the inputs p, then c, start a pulse; `clr` the pin that ends it
// while low; `again`: one more prolongs it, after `hold` (a part of its length, or ns per pF: ignored before)
const lsDual = { fires: (c, p) => c[3] && !c[1] && c[2] && !(p[3] && !p[1] && p[2]), clr: 3, again: true };
const edge4000 = { fires: (c, p) => c[3] && p[3] && ((!p[4] && c[4] && c[5] && p[5]) || (p[5] && !c[5] && !c[4] && !p[4])), clr: 3, again: true };
// (0.7 of the 74121's and 74221's formula: their data sheets' rounding of ln 2, the formula they give)
const SHEETS = {
  74121: { names: [bar('Q'), 'NC', 'A1', 'A2', 'B', 'Q', 'GND', 'NC', 'Rint', 'Cext', 'Rext/Cext', 'NC', 'NC', 'VCC'], ins: [3, 4, 5], ohms: 10e3, farads: 1e-9, tw: Math.LN2 * 10e3 * 1e-9,
    fires: (c, p) => ((!c[3] || !c[4]) && c[5] && !((!p[3] || !p[4]) && p[5])) },
  74122: { names: ['A1', 'A2', 'B1', 'B2', bar('CLR'), bar('Q'), 'GND', 'Q', 'Rint', 'NC', 'Cext', 'NC', 'Rext/Cext', 'VCC'], ins: [1, 2, 3, 4, 5], ohms: 20e3, farads: 1e-8, tw: 0.328 * 20e3 * 1e-8, clr: 5, again: true, hold: 0.22 * 1e4,
    fires: (c, p) => { const on = (x) => x[5] && (!x[1] || !x[2]) && x[3] && x[4]; return on(c) && !on(p); } },
  74123: { names: N123, ins: [1, 2, 3], ohms: 20e3, farads: 1e-8, tw: 0.328 * 20e3 * 1e-8, hold: 0.22 * 1e4, ...lsDual },
  '74HC123': { names: N123, ins: [1, 2, 3], ohms: 10e3, farads: 1e-8, tw: 0.45 * 10e3 * 1e-8, ...lsDual },
  '74AHCT123': { names: N123, ins: [1, 2, 3], ohms: 10e3, farads: 1e-8, tw: 10e3 * 1e-8, hold: 0.3 * 1e5, ...lsDual },
  // (its latch, `s.set`: A̅ high or B low while CLR̅ is high; a trigger resets it: CLR̅'s rise starts a pulse only after it)
  74221: { names: N123, ins: [1, 2, 3], ohms: 10e3, farads: 1e-9, tw: Math.LN2 * 10e3 * 1e-9, clr: 3,
    fires(c, p, s) { const rests = (x) => x[3] && (x[1] || !x[2]); if (rests(p)) s.set = true; const on = c[3] && !c[1] && c[2]; if (!on || (p[3] && !p[1] && p[2])) return false; const was = s.set; s.set = false; return was; } },
  4098: { names: n4000('RESET', '+TR', '-TR'), ins: [3, 4, 5], ohms: 10e3, farads: 1e-8, tw: 0.5 * 10e3 * 1e-8, ...edge4000 },
  4528: { names: n4000('CD', 'A', 'B'), ins: [3, 4, 5], ohms: 10e3, farads: 1e-8, tw: 0.2 * 10e3 * 1e-8 * Math.log(5), ...edge4000 },
  4538: { names: n4000('RESET', 'A', 'B'), ins: [3, 4, 5], ohms: 10e3, farads: 1e-8, tw: 10e3 * 1e-8, ...edge4000 },
};

/** The bench of the chip's first pulse: its resistor and capacitor (null: none; `over`: changes of the drawing), its inputs' switches `i<pin>`, its Q
 *  and Q̅ on LEDs q and qn, the second half's inputs on GND. */
function bench(type, { ohms = SHEETS[type]?.ohms, farads = SHEETS[type]?.farads, high = [], rint = false, over = null, ground = false } = {}) {
  const m = newCircuit('mono', 'vhdl', { breadboard: false }), d = PARTS[type], u = d.pulse.units[0];
  let w = 0;
  const W = (...points) => m.wires.push({ id: `w${++w}`, points, color: 'blue' });
  const add = (id, t, x, y, more = {}) => { const p = { id, type: t, x, y, ...more }; m.parts.push(p); return new Map(partPins(p).map((q) => [q.n, [q.x, q.y]])); };
  const c = add('U1', type, 0, 0), v = add('V1', 'supply', -20, -20), plus = v.get(1), minus = v.get(2);
  for (const q of d.pins) if (q.dir === 'vcc') W(plus, c.get(q.n)); else if (q.dir === 'gnd') W(minus, c.get(q.n));
  if (ohms != null) { const r = add('R1', 'resistor', 40, 0, { ohms }); W(plus, r.get(1)); W(r.get(2), c.get(u.rc)); }
  if (farads != null) { const k = add('C1', 'capacitor', 50, 0, { farads }); W(k.get(1), c.get(u.rc)); W(k.get(2), ground ? minus : c.get(u.cx)); }
  if (rint) W(plus, c.get(u.rint));
  const ins = SHEETS[type].ins;
  ins.forEach((n, i) => W(add(`S${n}`, 'logic-switch', -40, 5 * i, { label: `i${n}`, on: high.includes(n) }).get(1), c.get(n)));
  for (const q of d.pins) if (q.dir === 'in' && !ins.includes(q.n)) W(minus, c.get(q.n));
  [[u.q, 'q'], [u.qn, 'qn']].forEach(([n, label], i) => { const r = add(`RL${i}`, 'resistor', 40, 30 + 5 * i, { ohms: 470 }), l = add(`D${i}`, 'led', 60, 30 + 5 * i, { label }); W(c.get(n), r.get(1)); W(r.get(2), l.get(1)); W(minus, l.get(2)); });
  over?.({ m, add, W, c, plus, minus, u });
  return normalizeCircuit(m);
}
let seed = 9237;
const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
/** Random inputs, one changed at a time: [{ t, n, v }], and the edges of Q the data sheet gives: [[t, level]]. */
function story(type, steps = 260) {
  const s = SHEETS[type], tw = Math.round(s.tw * 1e9), cur = Object.fromEntries(s.ins.map((n) => [n, 0])), at = [], want = [], mem = {}, hold = s.hold ?? 0, seen = { started: 0, prolonged: 0, ignored: 0, ended: 0 };
  seed = 9237;
  let t = 0, end = null, free = 0;
  const over = (now) => { if (end != null && now >= end) { want.push([end, 0]); end = null; } };
  for (let k = 0; k < steps; k++) {
    t += 320 + rnd(200) + (rnd(3) ? 0 : rnd(Math.round(tw / 3))) + (rnd(12) ? 0 : 2 * tw);
    // (its clear let go soon, and pulled low seldom, so that most pulses run)
    let n = s.ins[rnd(s.ins.length)];
    if (s.clr && (cur[s.clr] ? n === s.clr && rnd(3) : rnd(4))) n = cur[s.clr] ? s.ins.find((x) => x !== s.clr) : s.clr;
    const p = { ...cur };
    cur[n] ^= 1;
    at.push({ t, n, v: cur[n] });
    over(t);
    if (s.clr && !cur[s.clr] && end != null) { want.push([t, 0]); end = null; seen.ended++; }
    if (!s.fires(cur, p, mem)) continue;
    if (end == null) { want.push([t, 1]); seen.started++; } else if (!s.again || t < free) { seen.ignored++; continue; } else seen.prolonged++;
    end = t + tw; free = t + hold;
  }
  over(Infinity);
  return { at, want, seen, until: t + 3 * tw, tw };
}
const texts = (m, more) => checkCircuit(m, undefined, more).map((d) => `${d.severity}: ${d.message}`);

test('#9237 the monostables written once in VHDL: their pins their data sheets\', their cores in both languages with no warnings', () => {
  checkCores(MONOSTABLE_ICS, SHEETS);
  assert.deepEqual(MONOSTABLE_ICS.filter((d) => !PARTS[d.type]).map((d) => d.type), []);
});

for (const type of Object.keys(SHEETS)) {
  test(`#9237 the ${type}: each edge of its pulses at its data sheet's instant, in the engine, in VHDL and in Verilog`, () => {
    const m = bench(type), s = story(type), tpd = PARTS[type].tpd, u = PARTS[type].pulse.units[0];
    assert.deepEqual(texts(m), []);
    assert.ok(s.seen.started > 5, 'pulses started');
    if (SHEETS[type].again) assert.ok(s.seen.prolonged > 1, 'prolonged'); else assert.ok(s.seen.ignored > 2, 'ignored');
    if (SHEETS[type].hold) assert.ok(s.seen.ignored > 0, 'too early');
    if (SHEETS[type].clr) assert.ok(s.seen.ended > 1, 'cleared');
    const { at, want, until } = s;
    assert.equal(pulseTiming(m, circuitNets(m), m.parts[0], u).ns, s.tw, 'its formula');
    const edges = want.map(([t, v]) => `${t + tpd} ${v}${1 - v}`);
    // the engine
    const nets = circuitNets(m), got = [], qNet = nets.pinNet.get(`U1.${u.q}`), qnNet = nets.pinNet.get(`U1.${u.qn}`);
    let sim = null;
    sim = createCircuitSim(m, { nets, onUpdate: (t) => { const x = sim && `${sim.level(qNet)}${sim.level(qnNet)}`; if (t > 310 && got.at(-1)?.x !== x) got.push({ t, x }); } });
    sim.run();
    assert.equal(`${sim.level(qNet)}${sim.level(qnNet)}`, '01', 'at rest');
    for (const e of at) { sim.advance(e.t - sim.time); sim.set(`S${e.n}`, e.v === 1); }
    sim.advance(until - sim.time);
    assert.deepEqual(got.filter((x, i) => i || x.x !== '01').map((x) => `${x.t} ${x.x}`), edges, 'the engine');
    // the circuit's HDL
    const ins = SHEETS[type].ins;
    const tb = ['`timescale 1ns / 1ps', 'module tb;', `  reg ${ins.map((n) => `i${n} = 0`).join(', ')};`, '  wire q, qn;', `  mono dut (${ins.map((n) => `.i${n}(i${n})`).join(', ')}, .q(q), .qn(qn));`,
      '  always @(q or qn) #0 if ($time > 310) $display("%0d %b%b", $time, q, qn);', '  initial begin', ...at.map((e, i) => `    #${e.t - (at[i - 1]?.t ?? 0)} i${e.n} = ${e.v};`), `    #${until - at.at(-1).t} $finish;`, '  end', 'endmodule'].join('\n');
    for (const lang of ['vhdl', 'verilog']) {
      const path = lang === 'vhdl' ? 'dut.vhd' : 'dut.v', g = generateCircuit(m, lang), lib = compile([{ path, text: g.code }]), d = elaborate(lib, 'mono');
      assert.deepEqual([...lib.errors, ...d.diags, ...designChecks(lib, d, { lint: true })].map((e) => e.message), [], `${lang}: no warnings`);
      const r = simulate([{ path, text: g.code }, { path: 'tb.v', text: tb }], 'tb', { until: 1e13 });
      assert.deepEqual(r.errors, [], lang);
      const log = r.sim.log.map((e) => String(e.text).trim()).filter((x) => /^\d+ [01xz]{2}$/.test(x));
      assert.deepEqual(log.filter((x, i) => x !== log[i - 1]), edges, lang);
    }
  });
}

/** The timing the circuit gives the chip's first pulse. */
const timing = (m) => pulseTiming(m, circuitNets(m), m.parts[0], PARTS[m.parts[0].type].pulse.units[0]);

test('#9237 the data sheets\' own examples: each length by the chip\'s formula within the sheet\'s least and most', () => {
  // [type, ohms, farads, least, most (s)], at 5 V, 25 °C
  const EXAMPLES = [['74121', null, 80e-12, 70e-9, 150e-9], ['74121', 10e3, 100e-12, 600e-9, 800e-9], ['74121', 10e3, 1e-6, 6e-3, 8e-3],
    ['74221', 10e3, 100e-12, 670e-9, 810e-9], ['74221', 10e3, 1e-6, 6e-3, 7.5e-3], ['74HC123', 10e3, 10e-9, 40e-6, 50e-6],
    ['74AHCT123', 10e3, 0.01e-6, 90e-6, 110e-6], ['74AHCT123', 10e3, 0.1e-6, 0.9e-3, 1.1e-3],
    ['4528', 10e3, 10e-9, 15e-6, 45e-6], ['4538', 100e3, 0.002e-6, 198e-6, 230e-6], ['4538', 100e3, 0.1e-6, 9.3e-3, 10.5e-3], ['4538', 100e3, 10e-6, 0.91, 1.03]];
  for (const [type, ohms, farads, least, most] of EXAMPLES) {
    const { ns, why } = timing(bench(type, { ohms, farads, rint: ohms == null }));
    assert.deepEqual(why, []);
    assert.ok(ns >= least * 1e9 && ns <= most * 1e9, `${type}, ${ohms ?? 'Rint'} Ω, ${farads} F: ${ns} ns, its data sheet ${least} to ${most} s`);
  }
  // the 74LS122 and 74LS123: 0.33 from 1 µF, their figure 7 below (its curve's points); their table's example at 1000 pF
  // and 10 kΩ, 4 to 5 µs, is not what that figure gives, 3.63 µs: the figure, their formula's own, is what is kept
  assert.deepEqual([1e-5, 1e-6, 1e-7, 1e-8, 1e-9, 1e-10].map((c) => Number(k123(c).toFixed(3))), [0.33, 0.33, 0.316, 0.328, 0.363, 0.495]);
  assert.equal(timing(bench('74123', { ohms: 10e3, farads: 1e-9 })).ns, 3630);
  // the 74LS122's own 10 kΩ
  assert.equal(timing(bench('74122', { ohms: null, rint: true, farads: 1e-6 })).ns, 3.3e6);
  // the CD4098B's: half of R × C, no other example
  assert.equal(timing(bench('4098', { ohms: 100e3, farads: 1e-6 })).ns, 50e6);
});

test('#9237 the resistor and the capacitor are the circuit\'s: in series, in parallel, a potentiometer turned while running, the capacitor to the supply\'s −', () => {
  const kohm = (over, more = {}) => Math.round(timing(bench('4538', { ohms: null, over, ...more })).ohms);
  // (10 kΩ, then 4.7 kΩ and 4.7 kΩ in parallel after it; a dead end that adds nothing)
  assert.equal(kohm(({ add, W, c, plus, u }) => {
    const a = add('R1', 'resistor', 40, -10, { ohms: 10e3 }), b = add('R2', 'resistor', 50, -10, { ohms: 4700 }), e = add('R3', 'resistor', 50, -15, { ohms: 4700 });
    W(plus, a.get(1)); for (const x of [b, e]) { W(a.get(2), x.get(1)); W(x.get(2), c.get(u.rc)); }
    W(a.get(2), add('R4', 'resistor', 70, -10, { ohms: 100 }).get(1));
  }), 12350);
  const pot = (at) => ({ add, W, c, plus, u }) => { const a = add('R1', 'resistor', 40, -10, { ohms: 10e3 }), v = add('RV1', 'potentiometer', 50, -10, { ohms: 100e3, pos: 20 }); W(plus, a.get(1)); W(a.get(2), v.get(at[0])); W(v.get(at[1]), c.get(u.rc)); if (at[2]) W(v.get(at[1]), v.get(at[2])); };
  assert.deepEqual([[1, 2], [2, 3], [3, 2], [1, 2, 3], [3, 2, 1], [1, 3]].map((at) => kohm(pot(at))), [30e3, 90e3, 90e3, 30e3, 90e3, 110e3]);
  // turned while it runs: the next pulse longer
  const m = bench('4538', { ohms: null, farads: 1e-8, high: [3, 5], over: pot([1, 2]) }), sim = createCircuitSim(m), long = [];
  sim.run();
  for (const pos of [20, 50]) {
    sim.setSensed('RV1', 'pos', pos); sim.run();
    const t = sim.time;
    sim.set('S4', true); sim.run();
    long.push(Math.round((sim.nextWake() - t) / 1000));
    sim.set('S4', false); sim.advance(2e6);
    assert.equal(sim.pin('U1', 6), '0');
  }
  assert.ok(long[0] <= 300 && long[1] <= 600, String(long));
  // the capacitors in parallel; to the supply's −, where the chip's Cext pin is its ground, and only there
  assert.equal(timing(bench('4538', { over: ({ add, W, c, u }) => { const k = add('C2', 'capacitor', 60, -10, { farads: 2e-8 }); W(k.get(1), c.get(u.cx)); W(k.get(2), c.get(u.rc)); } })).farads.toPrecision(3), '3.00e-8');
  for (const type of ['74123', '4098', '4528', '4538']) assert.deepEqual(texts(bench(type, { ground: true })), [], type);
  assert.deepEqual(texts(bench('74HC123', { ground: true })), ['warning: U1: it has no timing capacitor: one goes between its pin 14 (1Cext) and its pin 15 (1Rext/Cext). The length of its pulse on pin 13 (1Q) is not known: it reads X']);
});

test('#9237 a potentiometer turned out of what the data sheet takes and back while running: Q X meanwhile, no pulse left without an end, the next one its length', () => {
  const over = ({ add, W, c, plus, u }) => { const a = add('R1', 'resistor', 40, -10, { ohms: 10e3 }), v = add('RV1', 'potentiometer', 50, -10, { ohms: 1e6, pos: 2 }); W(plus, a.get(1)); W(a.get(2), v.get(1)); W(v.get(2), c.get(u.rc)); };
  // (not retriggerable: the 74121, the 74221; retriggerable: the 74123. 30 kΩ, then 910 kΩ)
  for (const [type, go, high] of [['74121', 'S5', []], ['74221', 'S2', [3]], ['74123', 'S2', [3]]]) {
    const m = bench(type, { ohms: null, farads: 1e-8, high, over }), u = PARTS[type].pulse.units[0], tw = timing(m).ns, sim = createCircuitSim(m), q = () => sim.pin('U1', u.q) + sim.pin('U1', u.qn);
    const turn = (pos) => { sim.setSensed('RV1', 'pos', pos); sim.advance(200); };
    const pulse = (what) => {
      sim.set(go, true); sim.advance(tw - 100);
      assert.equal(q(), '10', `${type}, ${what}: it lasts`);
      sim.advance(300);
      assert.equal(q(), '01', `${type}, ${what}: it ends`);
      sim.set(go, false); sim.advance(500);
    };
    assert.ok(tw > 50e3 && tw < 300e3, `${type}: ${tw}`);
    sim.advance(1000);
    pulse('before');
    turn(90);
    assert.equal(q(), 'XX', `${type}: turned out`);
    sim.set(go, true); sim.advance(1000);
    assert.equal(q(), 'XX', `${type}: triggered meanwhile`);
    turn(2);
    assert.equal(q(), '01', `${type}: turned back, its trigger still held`);
    sim.set(go, false); sim.advance(1000);
    assert.equal(q(), '01', `${type}: its trigger let go`);
    pulse('after');
    // (one started before: X while turned out, its end where it was)
    sim.set(go, true); sim.advance(tw / 4);
    turn(90); assert.equal(q(), 'XX', type);
    turn(2); assert.equal(q(), '10', `${type}: the pulse still on`);
    sim.advance(tw);
    assert.equal(q(), '01', `${type}: over`);
  }
});

test('#9237 a resistor or a capacitor missing or impossible is said, and nothing guessed: Q and Q̅ X, in the engine and in the HDL', () => {
  const after = '. The length of its pulse on pin 13 (1Q) is not known: it reads X', at = 'its pin 15 (1Rext/Cext)';
  const said = (o, type = '74123') => texts(bench(type, o)).map((x) => x.replace('warning: U1: ', '').replace(after, '…'));
  assert.deepEqual(said({ ohms: null }), [`it has no timing resistor: one goes from ${at} to the supply's +…`]);
  assert.deepEqual(said({ farads: null }), [`it has no timing capacitor: one goes between its pin 14 (1Cext) and ${at}…`]);
  assert.deepEqual(said({ ohms: null, farads: null }).length, 2);
  assert.deepEqual(said({ ohms: 1000 }), ['its timing resistor is 1 kΩ: its data sheet takes 5 kΩ to 260 kΩ…']);
  assert.deepEqual(said({ ohms: 470e3 }), ['its timing resistor is 470 kΩ: its data sheet takes 5 kΩ to 260 kΩ…']);
  assert.deepEqual(said({ farads: 47e-12 }), ['its timing capacitor is 47 pF: its data sheet takes 100 pF or more…']);
  assert.deepEqual(said({ farads: 100e-12 }, '74HC123'), ['its timing capacitor is 100 pF: its data sheet takes 1 nF or more…']);
  assert.deepEqual(said({ farads: 0.002 }, '74221'), ['its timing capacitor is 2 mF: its data sheet takes up to 1 mF…']);
  assert.deepEqual(texts(bench('4538', { ohms: 5000, farads: 1e-9 })), ['warning: U1: its pulse would last 5 µs: its data sheet takes 10 µs or more. The length of its pulse on pin 6 (Q1) is not known: it reads X']);
  assert.deepEqual(said({ over: ({ add, W, c, minus, u }) => { const r = add('R2', 'resistor', 70, -10, { ohms: 10e3 }); W(r.get(1), c.get(u.rc)); W(r.get(2), minus); } }), [`${at} is driven: only its timing resistor, to the supply's +, and its capacitor go there…`]);
  // its second half, whose outputs nothing reads, has none: not said. Each half its own
  assert.deepEqual(texts(bench('74123', { over: ({ add, W, c }) => W(c.get(5), add('LP1', 'probe', 70, 10).get(1)) })), ['it has no timing resistor: one goes from its pin 7 (2Rext/Cext) to the supply\'s +', 'it has no timing capacitor: one goes between its pin 6 (2Cext) and its pin 7 (2Rext/Cext)'].map((x) => `warning: U1: ${x}. The length of its pulse on pin 5 (2Q) is not known: it reads X`));
  const m = bench('74123', { farads: null }), sim = createCircuitSim(m);
  sim.run();
  assert.deepEqual([sim.pin('U1', 13), sim.pin('U1', 4)], ['X', 'X']);
  for (const lang of ['vhdl', 'verilog']) {
    const path = lang === 'vhdl' ? 'dut.vhd' : 'dut.v', g = generateCircuit(m, lang);
    assert.match(g.code, lang === 'vhdl' ? /generic map \(tw1 => 0 ns, th1 => 0 ns, tw2 => 0 ns, th2 => 0 ns\)/ : /#\(\.TW1\(64'd0\), \.TH1\(64'd0\)/);
    // (an LED does not show an X: the chip alone, its lengths not known)
    const inner = simulate([{ path, text: g.code }, { path: 'tb.v', text: `module tb; reg a = 1, b = 0; wire q, qn; ${lang === 'vhdl' ? 'mono_sn74ls123' : /module (mono_sn74ls123)\b/i.exec(g.code)[1]} c (.a1_n(a), .b1(b), .clr1_n(1'b1), .q1(q), .q1_n(qn), .a2_n(1'b1), .b2(1'b1), .clr2_n(1'b1), .q2(), .q2_n(), .vcc(1'b1), .gnd(1'b0)); initial begin #500 $display("%b%b", q, qn); a = 0; b = 1; #500 $display("%b%b", q, qn); $finish; end endmodule` }], 'tb', { until: 1e9 });
    assert.deepEqual([inner.errors, inner.sim?.log.map((e) => String(e.text).trim()).filter((x) => /^[01xz]{2}$/i.test(x)).map((x) => x.toLowerCase())], [[], ['xx', 'xx']], lang);
  }
});

test('#9237 at power on no pulse starts by itself, its inputs already as a trigger leaves them; the lengths of whole seconds in the HDL', () => {
  for (const [type, high] of [['74123', [2, 3]], ['74221', [2, 3]], ['74121', [5]], ['4538', [3, 4, 5]]]) {
    const m = bench(type, { high }), sim = createCircuitSim(m), u = PARTS[type].pulse.units[0], ins = SHEETS[type].ins;
    sim.run(); sim.advance(1000);
    assert.equal(sim.pin('U1', u.q), '0', type);
    for (const lang of ['vhdl', 'verilog']) {
      const g = generateCircuit(m, lang), tb = `\`timescale 1ns / 1ps\nmodule tb; reg ${ins.map((n) => `i${n} = ${high.includes(n) ? 1 : 0}`).join(', ')}; wire q, qn; mono dut (${ins.map((n) => `.i${n}(i${n})`).join(', ')}, .q(q), .qn(qn)); always @(posedge q) $display("pulse"); initial begin #5000 $display("%b", q); $finish; end endmodule`;
      const r = simulate([{ path: lang === 'vhdl' ? 'dut.vhd' : 'dut.v', text: g.code }, { path: 'tb.v', text: tb }], 'tb', { until: 1e10 });
      assert.deepEqual([r.errors, r.sim.log.map((e) => String(e.text).trim()).filter((x) => /^(pulse|[01xz])$/.test(x))], [[], ['0']], `${type} ${lang}`);
    }
  }
  const slow = bench('4538', { ohms: 1e6, farads: 1e-5 });
  assert.match(generateCircuit(slow, 'vhdl').code, /generic map \(tw1 => 10000000 us, tw2 => 0 ns\)/);
  assert.match(generateCircuit(slow, 'verilog').code, /#\(\.TW1\(64'd10000000000\), \.TW2\(64'd0\)\)/);
});

test('#9237 in a device nothing times a pulse: said in a device\'s circuit, its outputs at rest in what synthesis builds', () => {
  const m = bench('74123');
  assert.deepEqual(texts(m, { path: 'node1/src/mono.circ.json' }), ['warning: U1 (74123): a resistor and a capacitor time its pulse, and a device has neither: in it, its pulse never starts']);
  assert.deepEqual(texts(m, { path: 'src/mono.circ.json' }), []);
  for (const lang of ['vhdl', 'verilog']) {
    const path = lang === 'vhdl' ? 'dut.vhd' : 'dut.v', text = synthesisText(generateCircuit(m, lang).code, lang), lib = compile([{ path, text }]), d = elaborate(lib, 'mono');
    // (its inputs go nowhere: said, exactly those)
    assert.deepEqual([...new Set([...lib.errors, ...d.diags, ...designChecks(lib, d, { lint: true })].map((e) => e.message))].sort(),
      ['a1_n', 'a2_n', 'b1', 'b2', 'clr1_n', 'clr2_n', 'gnd', 'i1', 'i2', 'i3', 'vcc'].map((x) => `Input <${x}> is never used.`), lang);
    const r = simulate([{ path, text }, { path: 'tb.v', text: 'module tb; reg i1 = 0, i2 = 0, i3 = 1; wire q, qn; mono dut (.i1(i1), .i2(i2), .i3(i3), .q(q), .qn(qn)); initial begin #100 i2 = 1; #100 $display("%b%b", q, qn); $finish; end endmodule' }], 'tb', { until: 1e9 });
    assert.deepEqual([r.errors, r.sim.log.map((e) => String(e.text).trim()).filter((x) => /^[01xz]{2}$/.test(x))], [[], ['01']], lang);
  }
});

test('#9237 their Part info: the formula and the values the data sheet takes, the timing pins\' roles, in Portuguese too; KiCad\'s twelve behave as them', () => {
  const FORMULA = { 74121: '0.7 × R × C', 74122: 'K × R × C', 74123: 'K × R × C', '74HC123': '0.45 × R × C', '74AHCT123': 'R × C', 74221: '0.7 × R × C', 4098: '0.5 × R × C', 4528: '0.2 × R × C × ln(VDD), 0.32 × R × C at 5 V', 4538: 'R × C' };
  for (const [type, f] of Object.entries(FORMULA)) {
    const info = partInfo(type), roles = info.pins.map((p) => p.role).filter((r) => /timing/.test(r)), n = PARTS[type].pulse.units.length;
    assert.match(info.note, /^Its pulses? lasts? /, type);
    assert.ok(info.note.replace(/^Its pulses? lasts? /, '').startsWith(f), `${type}: ${info.note}`);
    assert.match(info.note, /reads? X\.$/, type);
    assert.deepEqual([roles.filter((r) => r === 'timing capacitor').length, roles.filter((r) => r === 'timing resistor and capacitor').length, roles.filter((r) => r === 'its own timing resistor').length],
      [n, n, ['74121', '74122'].includes(type) ? 1 : 0], type);
    for (const x of [info.note, ...roles]) assert.ok(CIRCUIT_PT[x], `${type}: '${x}' in Portuguese`);
  }
  assert.deepEqual(Object.fromEntries(CATALOGUE.filter((e) => PARTS[e.as]?.pulse).map((e) => [e.value, e.as])), { '74LS121': '74121', '74LS122': '74122', '74LS123': '74123', '74LS221': '74221', '74AHCT123': '74AHCT123', '74HC123': '74HC123',
    '74HCT123': '74HC123', 4098: '4098', 4538: '4538', 14528: '4528', 14538: '4538', 4528: '4528' });
});
