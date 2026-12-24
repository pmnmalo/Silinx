// The scheduler's word on a short over a cable (#10305, core/bench-sim.js: SystemSim.shorts, SHORT): on nodes that say what
// they drive (strong()) from a script. Both ends to 0 and 1 for 1 ms in all without letting go: one warning a wire, at the time it began;
// not a shorter one, an instant as both change, a line handed over again and again, a level pulled or heard, nor a
// circuit's wire. Then what each engine says it drives itself: no pull, no I²C line, no open drain, no 'Z'.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { SystemSim, SHORT, WIDE } from '../core/bench-sim.js';
import { cableOf, createNode } from '../core/bench-kinds.js';
import { stm32Contract } from '../core/bench-sim-stm32.js';
import { engineOf } from '../core/bench-contract.js';
import { EventNode } from '../core/bench-sim-event.js';
import { designOf } from './compiled-diff.js';
import { compiledNodeModel, CompiledNode } from '../core/bench-sim-compiled.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t: pt, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;

const US = 1e6, MS = 1e9, STEP = US / 2;
/** A node with the pin P, what it drives itself at t: `drives(t)` (null: nothing); no strong() with `mute`. */
class Script {
  constructor(drives, { mute = false } = {}) {
    this.drives = drives; this.now = 0; this.inputs = ['P']; this.outputs = ['P']; this.finished = null; this.heard = null;
    if (!mute) this.strong = () => this.drives(this.now);
  }
  value() { return this.drives(this.now) ?? this.heard; }
  setPin(_, v) { this.heard = v; }
  nextEventTime() { return Infinity; }
  messages() { return []; }
  advanceTo(t) {
    const out = [];
    // (its changes, to half a microsecond)
    for (let u = Math.floor(this.now / STEP) + 1; u * STEP <= t; u++) if (this.drives(u * STEP) !== this.drives((u - 1) * STEP)) out.push({ pin: 'P', t: u * STEP, value: this.drives(u * STEP) });
    this.now = t;
    return out;
  }
}
const run = (a, b, until, link = { cable: 'c1' }, o = {}) => {
  const sim = new SystemSim();
  sim.addNode('na', new Script(a));
  sim.addNode('nb', new Script(b, o));
  sim.link({ from: 'na.P', to: 'nb.P', ...link });
  if (o.back) sim.link({ from: 'nb.P', to: 'na.P', ...link });
  sim.run(until);
  return sim.log;
};
const said = (time, a = 0, b = 1) => [{ node: 'nb', kind: 'warning', time, text: `P driven to ${b} while na's P drives it to ${a} over the cable c1: a short circuit` }];
const zero = () => 0, one = () => 1;

test('#10305 a cable\'s line driven to 0 and to 1 for 1 ms: one warning, at the time it began; not before 1 ms', () => {
  assert.deepEqual([SHORT, WIDE], [1 * MS, 0.1 * MS], 'over the longest window, so that one alone is never a short');
  const log = run(zero, one, 50 * MS);
  assert.equal(log.length, 1);
  assert.ok(log[0].time <= WIDE, `from the start (${log[0].time})`);
  assert.deepEqual(log, said(log[0].time));
  assert.deepEqual(run(one, zero, 50 * MS).map(m => m.text), said(0, 1, 0).map(m => m.text));
  assert.deepEqual(run(zero, one, 0.9 * MS), []);
  // (from 5 ms on: said so, to a window)
  const [late] = run(zero, t => (t < 5 * MS ? null : 1), 50 * MS);
  assert.ok(late.time >= 5 * MS && late.time <= 5 * MS + WIDE, `${late.time}`);
});

test('#10305 the warning in Portuguese, as the console says it', () => {
  const [m] = run(zero, one, 5 * MS);
  assert.equal(pt(`${m.node}: ${m.text}`), 'nb: P posto a 1 enquanto P de na o põe a 0 pelo cabo c1: um curto-circuito');
});

test('#10305 no short: a line let go in time however often, the same level, an instant as both change, a pull, a level heard', () => {
  const cases = {
    // (na drives for 5 ms, lets go; nb takes the line 0.3 ms before it does, each 10 ms: 3 ms in all in 100 ms)
    'handed over, 0.3 ms both': [t => (t % (10 * MS) < 5 * MS ? 0 : null), t => (t % (10 * MS) >= 4.7 * MS && t % (10 * MS) < 9.9 * MS ? 1 : null)],
    'the same level': [one, one],
    // (both toggled every millisecond, nb half a microsecond after na)
    'both change at once': [t => Math.floor(t / MS) % 2, t => Math.floor((t - US / 2) / MS) % 2],
    'one instant apart': [t => (t < 5 * MS ? 0 : 1), t => (t < 5.02 * MS ? 0 : 1)],
    'one an input or a pull': [zero, () => null],
    'the other one': [() => null, one],
  };
  for (const [what, [a, b]] of Object.entries(cases)) assert.deepEqual(run(a, b, 100 * MS), [], what);
  assert.deepEqual(run(zero, one, 50 * MS, { cable: 'c1' }, { mute: true }), [], 'an engine that does not say what it drives');
  assert.deepEqual(run(zero, one, 50 * MS, {}), [], 'a wire of no cable: its circuit\'s to say');
});

test('#10305 a square wave against a level held is a short too, its halves summed; an I²C\'s SDA, a wire each way, once', () => {
  const [m, ...more] = run(t => Math.floor(t / (100 * US)) % 2, one, 50 * MS);
  assert.deepEqual([m.text, more], [said(0)[0].text, []]);
  assert.equal(run(zero, one, 50 * MS, { cable: 'c1' }, { back: true }).length, 1);
});

test('#10305 a plan\'s wires: a cable\'s, a circuit\'s, a USB serial port\'s, an MQTT link\'s; a node\'s pins others say the shorts of', () => {
  const sys = { nodes: [{ id: 'nu', kind: 'mcu' }, { id: 'bench', kind: 'circuit' }], links: [{ id: 'c1', kind: 'wire' }, { id: 'm1', kind: 'mqtt' }] };
  const w = (link, kind, from, to) => ({ link, kind, from, to });
  const wires = [w('c1', 'wire', 'na.D2', 'nu.PB4'), w('bench', 'wire', 'bench.x', 'nu.PA1'), w('nu.usb', 'uart', 'u.tx', 'nu.PA3'), w('m1', 'mqtt', 'nu.net_tx', 'k.rx'), w('nu.regs', 'wire', 'nu.a', 'nu.b')];
  const plan = { wires, circuits: [{ id: 'bench', pins: [{ node: 'nu', nodePin: 'PA1' }, { node: 'nu', nodePin: 'PA10' }] }], idle: [{ node: 'nu', pin: 'PA10', value: 1 }] };
  assert.deepEqual(wires.map(x => cableOf(sys, plan, x)), ['c1', null, null, null, null]);
  // (the pins the STM32 says no short of itself: not the USB chip's nor one held idle)
  const { soc } = engineOf(createNode({ ...sys.nodes[0], board: 'nucleo-f401re' }, { sys, plan, firmware: { nu: { name: 'p.hex', data: ':00000001FF\n' } } }).node).node;
  assert.deepEqual([...soc.pins].filter(([, p]) => p.circuit).map(([n]) => n).sort(), ['PA1', 'PB4']);
});

test('#10305 what a part drives itself: an open drain, an I²C line and a pull nothing, its output its level', () => {
  const st = engineOf(stm32Contract({ part: 'stm32f401re', hse: 8e6, firmware: { name: 'p.hex', data: ':00000001FF\n' } })), pin = st.node.soc.pin('PB4');
  st.node.soc.pinChanged('PB4', 0, 1);
  assert.equal(st.strong('PB4'), 0);
  st.node.soc.pinChanged('PB4', 0, 1, true);
  assert.equal(st.strong('PB4'), null, 'open drain');
  st.node.soc.pinChanged('PB4', null, 1);
  assert.deepEqual([st.strong('PB4'), pin.level], [null, 1], 'pulled up');
  const make = (board, firmware) => engineOf(createNode({ id: 'p', kind: 'mcu', board }, { sys: { nodes: [], links: [] }, plan: { wires: [], circuits: [], idle: [] }, firmware: { p: firmware } }).node);
  // (the PIC24's RF4: TRISF 0, LATF 0, then ODCF)
  const pic = make('explorer-1632', { name: 'p.hex', data: ':00000001FF\n' }), ports = pic.pic.device.ports;
  ports.setReg('F', 'TRIS', 0xffef);
  assert.deepEqual([pic.strong('RF4'), pic.strong('RF5')], [0, null]);
  ports.setReg('F', 'ODC', 0x10);
  assert.equal(pic.strong('RF4'), null, 'ODC');
  ports.setReg('F', 'ODC', 0);
  ports.override('RF4', 'SDA2', 0);
  assert.equal(pic.strong('RF4'), null, 'its I²C\'s');
  // (the G2553's P1.7, UCB0SIMO or UCB0SDA by UCMODEx)
  const m = make('msp-exp430g2et', { name: 'p.hex', data: ':00000001FF\n' }), { cpu } = m.node;
  cpu.bus.write8(0x26, 0x80); cpu.bus.write8(0x41, 0x80);
  cpu.ports.drive('UCB0SIMO/UCB0SDA', 0);
  assert.equal(m.strong('P1_7'), 0, 'its SPI\'s MOSI');
  cpu.bus.write8(0x68, 0x0f);
  cpu.ports.drive('UCB0SIMO/UCB0SDA', 0);
  assert.equal(m.strong('P1_7'), null, 'its I²C\'s SDA');
});

test('#10305 what an FPGA drives itself: an inout where its enable is 1, an output always, an input nothing', () => {
  const T = { WIDTH: 1 };
  const net = { modules: { t: { ports: { oe: { direction: 'input', bits: [2] }, d: { direction: 'input', bits: [3] }, io: { direction: 'inout', bits: [4] }, q: { direction: 'output', bits: [3] } },
    cells: { m: { type: '$mux', parameters: T, port_directions: { A: 'input', B: 'input', S: 'input', Y: 'output' }, connections: { A: ['z'], B: [3], S: [2], Y: [4] } } }, netnames: {} } } };
  const n = new CompiledNode({ ...compiledNodeModel(net, { top: 't', pins: ['q'] }), period: 20000 });
  const at = (oe, d, io) => { n.setPin('oe', oe); n.setPin('d', d); n.setPin('io', io); n.advanceTo(n.now + 40000); return ['io', 'q', 'd'].map(p => n.strong(p)); };
  assert.deepEqual([at(0, 1, 1), at(1, 0, 1), at(1, 1, 0)], [[null, 1, null], [0, 0, null], [1, 1, null]]);
});

test('#10305 what an FPGA drives itself, by the event-driven engine: an inout of several drivers, what the outside sets left out', () => {
  const text = (body) => `library ieee;\nuse ieee.std_logic_1164.all;\nentity t is port (oe, d : in std_logic; io : inout std_logic; q : out std_logic); end t;\narchitecture a of t is\nbegin\n  q <= d;\n${body}end a;\n`;
  const drive = "  io <= d when oe = '1' else 'Z';\n";
  const at = (body, oe, d, io) => {
    const n = new EventNode({ design: designOf([{ path: 't.vhd', lang: 'vhdl', role: 'design', text: text(body) }], 't'), pins: ['q'] });
    n.setPin('oe', oe); n.setPin('d', d); n.advanceTo(1000); n.setPin('io', io); n.advanceTo(2000);
    return ['io', 'q', 'd'].map(p => n.strong(p));
  };
  const two = `${drive}  io <= 'Z';\n`;
  assert.deepEqual([at(two, 0, 1, 1), at(two, 1, 0, 1), at(two, 1, 1, 0)], [[null, 1, null], [0, 0, null], [1, 1, null]]);
  assert.deepEqual(at(`  io <= 'H';\n  io <= 'Z';\n`, 0, 1, 0), [null, 1, null], 'a weak level');
  assert.deepEqual(at(drive, 1, 0, 1), [null, 0, null], 'of one driver, the outside\'s hides it: not told');
});

test('#10305 a processor stopped before a window\'s end, on again: the short said once, at the time of a run with no stop; none made by the stop', () => {
  // (na stops at each of `stops`, as at a breakpoint, and catches up when the run goes on)
  class Stopping extends Script {
    constructor(drives, stops) { super(drives); this.stops = [...stops]; this.hit = null; }
    advanceTo(t) {
      const at = this.stops[0] > this.now && this.stops[0] < t ? this.stops.shift() : null;
      if (at != null) this.hit = { pc: 0, t: at };
      return super.advanceTo(at ?? t);
    }
    takeBreak() { const h = this.hit; this.hit = null; return h; }
    resume() { return null; }
  }
  const through = (a, b, stops) => {
    const sim = new SystemSim();
    let n = 0;
    sim.addNode('na', new Stopping(a, stops));
    sim.addNode('nb', new Script(b));
    sim.link({ from: 'na.P', to: 'nb.P', cable: 'c1' });
    for (let x = sim.run(20 * MS); x.stopped; x = sim.run(20 * MS)) { n++; sim.resume(); }
    assert.equal(n, stops.length);
    return sim.log;
  };
  const stops = [1.23, 5.03, 5.21, 5.77, 9.99].map(x => x * MS);
  const late = t => (t < 5 * MS ? null : 0), square = t => Math.floor(t / (100 * US)) % 2;
  for (const a of [late, square]) {
    const plain = through(a, one, []);
    assert.equal(plain.length, 1);
    assert.deepEqual(through(a, one, stops), plain);
  }
  // (na lets go at 5.05 ms, just after a stop, as nb takes the line: the stop does not hold na's level on)
  assert.deepEqual(through(t => (t < 5.05 * MS ? 0 : null), t => (t < 5.05 * MS ? null : 1), stops), []);
});

test('#10305 what it costs: the engines asked ten times in SHORT, and at the changes of an end only while the other one drives', () => {
  const asked = (a, b) => {
    const sim = new SystemSim(), n = { na: 0, nb: 0 };
    for (const [id, drives] of [['na', a], ['nb', b]]) {
      const node = new Script(drives), strong = node.strong;
      node.strong = () => { n[id]++; return strong(); };
      sim.addNode(id, node);
    }
    sim.link({ from: 'na.P', to: 'nb.P', cable: 'c1' });
    sim.run(20 * MS);
    assert.deepEqual(sim.log, []);
    return [n.na, n.nb];
  };
  const fast = t => Math.floor(t / STEP) % 2, most = 20 * 10 + 1;
  // (na's line toggled every half a microsecond, 40000 times, or held; nb an input)
  for (const a of [fast, zero]) {
    const [na, nb] = asked(a, () => null);
    assert.equal(na, 0, 'nb drives nothing: na not asked');
    assert.ok(nb >= 190 && nb <= most, `${nb}`);
  }
  // (nb takes the line at 7 ms, na having let it go at 6: nb's change seen at once, then both asked as before)
  const [na, nb] = asked(t => (t < 6 * MS ? fast(t) : null), t => (t < 7 * MS ? null : 1));
  assert.ok(na >= 120 && na <= 135 && nb >= 190 && nb <= most + 2, `${na} ${nb}`);
});
