// A circuit's levels after a change (#10571, core/circuit-sim.js update): only the nodes a driver of which changed are worked
// out again, whatever the circuit holds; a closed contact changes the nodes, every one worked out again. Counts, not times.
// The levels are those of a new circuit given the same inputs, through random changes of switches, pins driven from outside
// (strong, weak, let go) and buttons.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCircuit } from '../core/circuit.js';
import { circuitNets } from '../core/circuit-net.js';
import { partDef } from '../core/circuit-parts.js';
import { createCircuitSim } from '../core/circuit-sim.js';

const at = (parts, ref) => { const [id, n] = ref.split('.'), p = parts.find((x) => x.id === id), q = partDef(p.type).pins.find((x) => String(x.n) === n); return [p.x + q.dx, p.y + q.dy]; };
// n logic switches, each with its own LED's anode on a net: n nodes with a driver, the cathodes n more with none
const lamps = (n) => {
  const parts = Array.from({ length: n }, (_, i) => [{ id: `S${i + 1}`, type: 'logic-switch', x: 0, y: 6 * i }, { id: `D${i + 1}`, type: 'led', x: 20, y: 6 * i }]).flat();
  return normalizeCircuit({ name: 'c', parts, wires: Array.from({ length: n }, (_, i) => ({ id: `w${i + 1}`, points: [at(parts, `S${i + 1}.1`), at(parts, `D${i + 1}.1`)] })) });
};

test('a switch set works out one node, in a small circuit and in a large one', () => {
  for (const n of [4, 64]) {
    const m = lamps(n), sim = createCircuitSim(m);
    sim.run();
    const before = sim.nodesWorked();
    for (let k = 0; k < 10; k++) { sim.set('S2', k % 2 === 0); sim.run(); }
    assert.equal(sim.nodesWorked() - before, 10, `${n} switches: one node a change`);
    assert.equal(sim.pin('D2', 1), '0');
    sim.set('S2', true);
    assert.equal(sim.pin('D2', 1), '1');
  }
});

test('time passing with nothing changed works out no node', () => {
  const sim = createCircuitSim(lamps(8));
  sim.run();
  const before = sim.nodesWorked();
  for (let k = 0; k < 100; k++) sim.advance(1000);
  assert.equal(sim.nodesWorked(), before);
});

test('random changes: the levels and the shorts are a new circuit\'s with the same inputs', () => {
  // S1 and S2 on one net while the button B1 is pressed (its contact joins their nodes), S3 on D1's anode
  const parts = [{ id: 'S1', type: 'logic-switch', x: 0, y: 0 }, { id: 'S2', type: 'logic-switch', x: 0, y: 10 }, { id: 'S3', type: 'logic-switch', x: 0, y: 20 },
    { id: 'B1', type: 'button', x: 20, y: 0 }, { id: 'D1', type: 'led', x: 40, y: 20 }];
  const c = normalizeCircuit({ name: 'c', parts, wires: [['S1.1', 'B1.1'], ['S2.1', 'B1.2'], ['S3.1', 'D1.1']].map((w, i) => ({ id: `w${i + 1}`, points: w.map((x) => at(parts, x)) })) });
  const n2 = circuitNets(c), pins = [...n2.pinNet.keys()], external = ['B1.1', 'D1.1', 'D1.2'];
  assert.equal(new Set(n2.pinNet.values()).size, 4, 'three nets wired, the LED\'s cathode alone');
  const make = () => { const s = createCircuitSim(c, { nets: n2, external }); s.run(); return s; };
  const sim = make(), given = new Map();
  let seed = 7;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  let shorts = 0;
  for (let k = 0; k < 400; k++) {
    const what = rnd(2) ? ['set', ['S1', 'S2', 'S3', 'B1'][rnd(4)], !!rnd(2)] : ['drive', external[rnd(3)], ['0', '1', 'Z'][rnd(3)], ['s', 'w'][rnd(2)]];
    given.set(what[0] + what[1], what);
    sim[what[0]](...what.slice(1)); sim.run();
    const fresh = make();
    for (const [f, ...a] of given.values()) { fresh[f](...a); fresh.run(); }
    assert.deepEqual([pins.map((p) => sim.pin(p)), sim.shorts()], [pins.map((p) => fresh.pin(p)), fresh.shorts()], `after change ${k}: ${what.join(' ')}`);
    shorts += sim.shorts().length ? 1 : 0;
  }
  assert.ok(shorts > 10, `shorts among them: ${shorts}`);
});
