// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An instrument on the bench (#12125: a part's `instrument`, core/circuit-parts.js): what only measures, or feeds a signal by
// hand, and is no port of the HDL. With none of its leads on anything Check Circuit says nothing of it; with one lead wired,
// or all, what it said before; every other part unwired still joins nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PARTS, PART_ORDER } from '../core/circuit-parts.js';
import { normalizeCircuit } from '../core/circuit.js';
import { checkCircuit } from '../core/circuit-check.js';

const INSTRUMENTS = ['probe', 'voltmeter', 'oscilloscope', 'function-generator'];
const said = (parts, wires = []) => checkCircuit(normalizeCircuit({ name: 'c', parts, wires })).map((d) => `${d.severity}: ${d.message}`);
const at = (type) => ({ id: 'X1', type, x: 0, y: 0 });
const R1 = { id: 'R1', type: 'resistor', x: 0, y: 10 };
// a wire from the instrument's lead i to the resistor's
const lead = (type, i) => ({ id: `w${i + 1}`, points: [[PARTS[type].pins[i].dx, 0], [PARTS.resistor.pins[i].dx, 10]], color: 'red' });

test('#12125 the instruments of the library: the logic probe, the voltmeter, the oscilloscope and the function generator, no other', () => {
  assert.deepEqual(PART_ORDER.filter((t) => PARTS[t].instrument), INSTRUMENTS);
});

for (const type of INSTRUMENTS) {
  test(`#12125 ${type}: no wire, one lead, all its leads: no warnings; a wire on it that goes nowhere still said`, () => {
    assert.deepEqual(said([at(type)]), []);
    const leads = PARTS[type].pins.map((_, i) => lead(type, i));
    for (const w of leads) assert.deepEqual(said([at(type), R1], [w]), [], w.id);
    assert.deepEqual(said([at(type), R1], leads), []);
    assert.deepEqual(said([at(type)], [{ id: 'w9', points: [[0, 0], [0, 5]], color: 'red' }]), ["warning: The wire w9's end (0,5) joins nothing"]);
    // (beside it, the part it is not wired to is still said)
    assert.deepEqual(said([at(type), R1]), ['warning: R1 (Resistor) joins nothing']);
  });
}

test('#12125 an ordinary part unwired still joins nothing: a passive one, an input, an output, a supply, a sensor', () => {
  for (const type of ['resistor', 'potentiometer', 'logic-switch', 'clock', 'led', 'buzzer', 'supply', 'lm75', 'mqtt-broker']) {
    assert.deepEqual(said([at(type)]), [`warning: X1 (${PARTS[type].title}) joins nothing`]);
  }
});
