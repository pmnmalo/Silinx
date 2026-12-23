// A circuit's node reads an analog pin's voltage only when it can have changed (#10021): a net of digital parts again
// only once one of its drivers or its contacts did, a net solved as a circuit (it moves in time) at each update. Counted,
// not timed; and the voltages sent the same as a node's that reads every pin at every update.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCircuit } from '../core/circuit.js';
import { circuitNets } from '../core/circuit-net.js';
import { PARTS } from '../core/circuit-parts.js';
import { CircuitNode } from '../core/bench-sim-circuit.js';

const at = (type, name) => { const q = PARTS[type].pins.find((x) => x.name === name); return { n: q.n, xy: [q.dx, q.dy] }; };
const uno = (name) => at('arduino-uno', name), pico = (name) => { const q = at('pico', name); return { n: q.n, xy: [q.xy[0], q.xy[1] + 60] }; };
const wire = (id, a, b) => ({ id, points: [a, b] });
// an Uno A1 and a Pico P1 below it: the Uno's D2 on the Pico's GP26 (an ADC's), its D3 on GP2 (none), its D4 on GP27
// through a button; `pot`: a potentiometer between the Pico's supply and its ground, its wiper on GP28
function model(pot = false) {
  const [bx, by] = [PARTS['button'].pins[0], PARTS['button'].pins.find((q) => q.dx !== PARTS['button'].pins[0].dx || q.dy !== PARTS['button'].pins[0].dy)];
  return normalizeCircuit({ name: 'bench', parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0 }, { id: 'P1', type: 'pico', x: 0, y: 60 }, { id: 'B1', type: 'button', x: 60, y: 40 },
    ...(pot ? [{ id: 'R1', type: 'potentiometer', x: 80, y: 40, pos: 50 }] : [])],
  wires: [wire('a', uno('D2').xy, pico('GP26').xy), wire('b', uno('D3').xy, pico('GP2').xy), wire('c', uno('D4').xy, [60 + bx.dx, 40 + bx.dy]), wire('d', [60 + by.dx, 40 + by.dy], pico('GP27').xy),
    ...(pot ? [wire('e', pico('3V3').xy, [80, 40]), wire('f', pico('GP28').xy, [81, 40]), wire('g', pico('GND').xy, [82, 40])] : [])] });
}
const PINS = (pot) => [...['D2', 'D3', 'D4'].map((k) => ({ name: `A1:${k}`, part: 'A1', n: uno(k).n })), { name: 'P1:GP2', part: 'P1', n: pico('GP2').n },
  ...['GP26', 'GP27', ...(pot ? ['GP28'] : [])].map((k) => ({ name: `P1:${k}`, part: 'P1', n: pico(k).n, analog: true }))];
// a node and the readings of each of its analog pins' voltages from now on; `every`: read at every update, as before
function node({ pot = false, every = false } = {}) {
  const c = new CircuitNode({ model: model(pot), pins: PINS(pot) }), reads = {}, read = c.sim.pinVolts;
  c.sim.pinVolts = (ref) => { reads[ref] = (reads[ref] ?? 0) + 1; return read(ref); };
  if (every) c.sim.voltsStamp = () => NaN;
  return { c, count: (k) => reads[`P1.${pico(k).n}`] ?? 0 };
}
const volts = (events) => events.filter((e) => e.pin.startsWith('~'));

test('#10021 the test\'s circuit: its nets as drawn', () => {
  const nets = circuitNets(model(true)), net = (p, k) => nets.pinNet.get(`${p}.${(p === 'A1' ? uno : pico)(k).n}`);
  assert.equal(net('A1', 'D2'), net('P1', 'GP26'));
  assert.equal(net('A1', 'D3'), net('P1', 'GP2'));
  assert.equal(net('P1', 'GP28'), nets.pinNet.get('R1.2'));
  assert.equal(new Set([net('A1', 'D2'), net('A1', 'D3'), net('A1', 'D4'), net('P1', 'GP27'), net('P1', 'GP28')]).size, 5);
});

test('#10021 another net\'s changes and the time passing read no analog pin again; its own change reads it once', () => {
  const { c, count } = node();
  for (let k = 1; k <= 500; k++) { c.setPin('A1:D3', k % 2); c.advanceTo(k * 2e6); }
  assert.deepEqual([count('GP26'), count('GP27')], [0, 0], '500 changes of another net, 500 windows');
  c.setPin('A1:D2', 1);
  assert.deepEqual(volts(c.advanceTo(1002e6)), [{ pin: '~P1:GP26', t: 1000e6, value: c.value('~P1:GP26') }]);
  assert.deepEqual([count('GP26'), count('GP27')], [1, 0]);
  // (a driver behind a button: once it is pressed, its net's; the contact's change read once a pin)
  c.setPin('A1:D4', 1);
  c.advanceTo(1004e6);
  assert.deepEqual([count('GP26'), count('GP27')], [1, 0]);
  c.setInput('B1', true);
  assert.deepEqual(volts(c.advanceTo(1006e6)).map((e) => e.pin), ['~P1:GP27']);
  c.setPin('A1:D4', 0);
  assert.deepEqual(volts(c.advanceTo(1008e6)).map((e) => e.pin), ['~P1:GP27']);
  assert.deepEqual([count('GP26'), count('GP27')], [2, 2]);
  assert.deepEqual(c.messages(), []);
});

test('#10021 a net\'s driver changed with its level the same: its voltage read again (3.3 V and 5 V on one net)', () => {
  const { c } = node();
  c.setPin('A1:D2', 1);
  c.setPin('P1:GP26', 1);
  c.advanceTo(2e6);
  const both = c.value('~P1:GP26');
  c.setPin('A1:D2', null);
  c.advanceTo(4e6);
  const own = c.value('~P1:GP26');
  assert.equal(c.value('P1:GP26'), 1);
  assert.ok(both - own > 1, `${both} V, then the Pico's ${own} V`);
});

test('#10021 a net solved as a circuit read at each update, the digital ones beside it not', () => {
  const { c, count } = node({ pot: true });
  const pot = c.value('~P1:GP28');
  for (let k = 1; k <= 100; k++) { c.setPin('A1:D3', k % 2); c.advanceTo(k * 2e6); }
  assert.ok(count('GP28') >= 100);
  assert.deepEqual([count('GP26'), count('GP27')], [0, 0]);
  c.setSensed('R1', 'pos', 25);
  assert.deepEqual(volts(c.advanceTo(202e6)).map((e) => e.pin), ['~P1:GP28']);
  assert.ok(c.value('~P1:GP28') > pot);
});

test('#10021 the same voltages at the same times as a node that reads every pin at every update', () => {
  for (const pot of [false, true]) {
    const a = node({ pot }), b = node({ pot, every: true });
    let seed = 10021, t = 0, sent = 0;
    const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
    const weak = { 'A1:D2': false, 'P1:GP27': false };
    for (const x of [a, b]) for (const k of Object.keys(weak)) x.c.weakWhile(k, () => weak[k]);
    for (let k = 0; k < 1500; k++) {
      const what = rnd(10), pin = ['A1:D2', 'A1:D3', 'A1:D4', 'P1:GP26', 'P1:GP27'][rnd(5)], v = [0, 1, null][rnd(3)];
      if (what === 0) { const on = rnd(2) === 1; for (const x of [a, b]) x.c.setInput('B1', on); }
      else if (what === 1) weak[Object.keys(weak)[rnd(2)]] = rnd(2) === 1;
      else if (what === 2 && pot) { const pos = rnd(101); for (const x of [a, b]) x.c.setSensed('R1', 'pos', pos); }
      else for (const x of [a, b]) x.c.setPin(pin, v);
      // (windows shorter than a microsecond too: a move held to a later sample)
      t += [1e5, 4e5, 3e6][rnd(3)];
      const [ea, eb] = [a, b].map((x) => x.c.advanceTo(t));
      assert.deepEqual(ea, eb, `step ${k}`);
      sent += volts(ea).length;
    }
    assert.ok(sent > 200, `${sent} voltages sent`);
    assert.ok(a.count('GP26') < b.count('GP26') / 2, `${a.count('GP26')} readings of ${b.count('GP26')}`);
    assert.deepEqual(a.c.messages(), b.c.messages());
  }
});

test('#10062 a board\'s ADC pin and its digital input behind a chip\'s switch, a 4066\'s and a 4051\'s: their new level once it changes, no reading before', () => {
  // (the Uno's D2 to one side of the switch, its D3 its control, on at `on`; the other side on the Pico's GP26 and GP2)
  for (const [type, vcc, gnd, ctl, a, b, on] of [['4066', 14, [7], 13, 1, 2, 1], ['4051', 16, [7, 8, 10, 9, 11], 6, 13, 3, 0]]) {
    const u = (n) => { const q = PARTS[type].pins.find((x) => x.n === n); return [120 + q.dx, 40 + q.dy]; };
    const m = normalizeCircuit({ name: 'bench', parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0 }, { id: 'P1', type: 'pico', x: 0, y: 60 }, { id: 'U1', type, x: 120, y: 40 }],
      wires: [[uno('5V').xy, u(vcc)], ...gnd.map((n) => [uno('GND').xy, u(n)]), [uno('D2').xy, u(a)], [uno('D3').xy, u(ctl)], [pico('GP26').xy, u(b)], [pico('GP2').xy, u(b)]].map(([x, y], i) => wire(`w${i}`, x, y)) });
    const c = new CircuitNode({ model: m, pins: [...['D2', 'D3'].map((k) => ({ name: `A1:${k}`, part: 'A1', n: uno(k).n })), { name: 'P1:GP2', part: 'P1', n: pico('GP2').n }, { name: 'P1:GP26', part: 'P1', n: pico('GP26').n, analog: true }] });
    let reads = 0, t = 0;
    const read = c.sim.pinVolts, step = () => { t += 2e6; return c.advanceTo(t); };
    c.sim.pinVolts = (ref) => { reads++; return read(ref); };
    c.setPin('A1:D2', 1); c.setPin('A1:D3', 1 - on); step();
    assert.equal(c.value('P1:GP2'), null, `${type} open: nothing drives the pin`);
    for (const [ctlAt, d, level] of [[on, 1, 1], [on, 0, 0], [on, 1, 1], [1 - on, 1, null], [on, 1, 1]]) {
      c.setPin('A1:D3', ctlAt); c.setPin('A1:D2', d); step();
      assert.equal(c.value('P1:GP2'), level, `${type}: its control ${ctlAt}, D2 ${d}`);
      const v = c.value('~P1:GP26');
      if (level == null) assert.ok(v == null, `${type} open: ${v} V`); else assert.ok(level ? v > 4 : v < 0.5, `${type}: ${v} V at ${level}`);
      const n = reads; step(); step();
      assert.equal(reads, n, `${type}: nothing changed, no reading`);
    }
    assert.deepEqual(c.messages(), []);
  }
});
