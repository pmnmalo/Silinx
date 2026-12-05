// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A circuit cannot hold itself through other circuits, at any depth (#7195, core/circuit-check.js circuitCycle,
// circuitChipsOf): A holds B, B holds C, C holds A: A's Check says the cycle; a chain with no way back says nothing;
// the server's projectHdl gives the project's circuits' chips (the MCP's check_drawing and simulate_drawing).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { circuitCycle, circuitChipsOf, checkCircuit } from '../core/circuit-check.js';
import { modulePart } from '../core/circuit-modules.js';
import { setModuleParts } from '../core/circuit-parts.js';
import { normalizeCircuit } from '../core/circuit.js';

test('#7195 circuitCycle: the path back to the circuit, any depth; none without one', () => {
  const chips = { a: ['b'], b: ['c', 'x'], c: ['a'], x: [] };
  assert.deepEqual(circuitCycle('b', 'a', chips), ['b', 'c', 'a']);
  assert.equal(circuitCycle('x', 'a', chips), null);
  assert.equal(circuitCycle('b', 'a', { a: ['b'], b: ['c'], c: ['d'] }), null, 'a chain: no cycle');
  assert.deepEqual(circuitCycle('B', 'A', { b: ['a'] }), ['B', 'a'], 'any case');
});

test('#7195 circuitChipsOf: each circuit\'s chips\' modules, by its name', () => {
  const c = (name, mods) => JSON.stringify({ name, parts: [...mods.map((m, i) => ({ id: `U${i}`, type: `module:${m}`, x: 0, y: 0 })), { id: 'R1', type: 'resistor', x: 0, y: 0 }], wires: [] });
  assert.deepEqual(circuitChipsOf({ 'a.circ.json': c('A', ['b']), 'b.circ.json': c('b', ['C', 'x']), 'bad.circ.json': '{' }), { a: ['b'], b: ['c', 'x'] });
});

test('#7195 checkCircuit: A holding B, which holds C, which holds A: the cycle said, an error; with no way back: nothing', () => {
  const port = (name, dir) => ({ name, dir, width: 1 });
  setModuleParts(['b', 'x'].map((n) => modulePart({ name: n, ports: [port('i', 'in'), port('o', 'out')] }, `src/${n}.circ.json`).def));
  const a = normalizeCircuit({ name: 'a', parts: [{ id: 'U1', type: 'module:b', x: 0, y: 0 }], wires: [] });
  const errs = (chips) => checkCircuit(a, undefined, { circuitChips: chips }).filter((d) => d.severity === 'error').map((d) => d.message);
  assert.ok(errs({ a: ['b'], b: ['c'], c: ['a'] }).includes('U1 (b): a circuit cannot hold itself: a → b → c → a'));
  assert.ok(!errs({ a: ['b'], b: ['c'], c: [] }).some((m) => /hold itself/.test(m)));
  assert.ok(!checkCircuit(a).some((d) => /hold itself/.test(d.message)), 'no circuits given: not checked');
});
