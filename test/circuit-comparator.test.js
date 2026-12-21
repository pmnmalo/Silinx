// An LM393 on a circuit's bench: its open collector output pulled up by a resistor, or a chain of them, to the supply's +
// (#9274, core/circuit-check.js: no warning; kept with no path to +), and its inputs equal (#9275,
// core/circuit-sim-devices.js: its output low at every tie, never an oscillation; one that is fed back still said).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCircuit } from '../core/circuit.js';
import { createCircuitSim, runMessages } from '../core/circuit-sim.js';
import { partPins } from '../core/circuit-parts.js';
import { checkCircuit } from '../core/circuit-check.js';

function circuit(name, parts, joins) {
  const at = (ref) => { const [id, n] = ref.split('.'); const q = partPins(parts.find((p) => p.id === id)).find((x) => String(x.n) === n); return [q.x, q.y]; };
  const wires = [];
  for (const list of joins) for (const ref of list.slice(1)) wires.push({ id: `w${wires.length + 1}`, points: [at(list[0]), at(ref)] });
  return normalizeCircuit({ name, parts, wires });
}
/**
 * The issues' circuit: two potentiometers on 1IN+ (RV1) and 1IN− (RV2), 1OUT into a 7404, an LED on its 1Y (lit while 1OUT
 * is low). pull: the parts that pull 1OUT up, `joins` their nets' other pins (OC: 1OUT's net, PLUS, MINUS: the rails).
 */
function comparator({ ohms = [10e3, 10e3], pull = [], joins = [] } = {}) {
  const NETS = { PLUS: 'P1.1', MINUS: 'P1.2', OC: 'U1.1' };
  return circuit('comparator', [{ id: 'P1', type: 'supply', x: -20, y: -20 }, { id: 'RV1', type: 'potentiometer', x: -12, y: 6, ohms: ohms[0] }, { id: 'RV2', type: 'potentiometer', x: -12, y: 12, ohms: ohms[1] },
    { id: 'U1', type: 'lm393', x: 0, y: 0 }, { id: 'U2', type: '7404', x: 14, y: 0 }, { id: 'R9', type: 'resistor', x: 14, y: 12, ohms: 330 }, { id: 'D1', type: 'led', x: 24, y: 12 }, ...pull],
  [['P1.1', 'RV1.3', 'RV2.3', 'U1.8', 'U2.14'], ['P1.2', 'RV1.1', 'RV2.1', 'U1.4', 'U2.7', 'D1.2'], ['RV1.2', 'U1.3'], ['RV2.2', 'U1.2'], ['U1.1', 'U2.1'], ['U2.2', 'R9.1'], ['R9.2', 'D1.1'],
    ...joins.map((l) => l.map((x) => NETS[x] ?? x))]);
}
const resistor = (id, y) => ({ id, type: 'resistor', x: 30, y, ohms: 10e3 });
const PULLED = { pull: [resistor('R1', 0)], joins: [['PLUS', 'R1.1'], ['OC', 'R1.2']] };
const PART = { pull: [{ id: 'R1', type: 'pull-up', x: 30, y: 0 }], joins: [['OC', 'R1.1']] };
const messages = (o) => checkCircuit(comparator(o)).map((d) => `${d.severity}: ${d.message}`);
const NO_PULLUP = 'warning: U1 1OUT: open collector with no pull-up: the net floats while it is off (a 74LS input reads it high, an LED stays off)';

test('#9274 an open collector pulled up by a resistor to the supply\'s +, a chain of them, a potentiometer or a Pull-up part: no warning', () => {
  assert.deepEqual(messages(PULLED), []);
  assert.deepEqual(messages({ ...PULLED, joins: [['OC', 'R1.1'], ['PLUS', 'R1.2']] }), [], 'the resistor the other way round');
  assert.deepEqual(messages({ pull: [resistor('R1', 0), resistor('R2', 4), resistor('R3', 8)], joins: [['OC', 'R1.1'], ['R1.2', 'R2.1'], ['R2.2', 'R3.1'], ['PLUS', 'R3.2']] }), [], 'a chain');
  assert.deepEqual(messages({ pull: [{ id: 'RV3', type: 'potentiometer', x: 30, y: 0 }], joins: [['OC', 'RV3.2'], ['PLUS', 'RV3.3'], ['MINUS', 'RV3.1']] }), [], 'a potentiometer\'s wiper');
  assert.deepEqual(messages(PART), [], 'the Pull-up part');
  assert.deepEqual(messages({ pull: [resistor('R1', 0), { id: 'R2', type: 'pull-up', x: 40, y: 0 }], joins: [['OC', 'R1.1'], ['R1.2', 'R2.1']] }), [], 'the Pull-up part through a resistor');
});

test('#9274 the warning stays for an open collector with no path to the supply\'s +', () => {
  assert.deepEqual(messages(), [NO_PULLUP], 'nothing on it');
  assert.deepEqual(messages({ pull: [resistor('R1', 0)], joins: [['OC', 'R1.1'], ['MINUS', 'R1.2']] }), [NO_PULLUP], 'a resistor to the supply\'s −');
  // (a way to + through the supply's − is none; nor through an output, the 7404's 1Y)
  assert.deepEqual(messages({ pull: [resistor('R1', 0), resistor('R2', 4)], joins: [['OC', 'R1.1'], ['MINUS', 'R1.2', 'R2.1'], ['PLUS', 'R2.2']] }), [NO_PULLUP], 'past the supply\'s −');
  assert.deepEqual(messages({ pull: [resistor('R1', 0), resistor('R2', 4)], joins: [['OC', 'R1.1'], ['U2.2', 'R1.2', 'R2.1'], ['PLUS', 'R2.2']] }), [NO_PULLUP], 'past an output');
  assert.deepEqual(messages({ pull: [resistor('R1', 0), { id: 'R2', type: 'pull-down', x: 40, y: 0 }], joins: [['OC', 'R1.1'], ['R1.2', 'R2.1']] }), [NO_PULLUP], 'a Pull-down part through a resistor');
});

test('#9275 an LM393\'s inputs equal: its output low at every position, quiet, with a resistor, a Pull-up part or no pull-up', () => {
  // (pots of different resistances, up to the library's largest: the same voltages but for the solver's leakage; not at
  // the ends, where a potentiometer's 0.5 Ω left makes them differ)
  for (const ohms of [[10e3, 10e3], [10e3, 100e3], [100e3, 10e3], [10e6, 1e3], [1e3, 10e6]]) {
    for (const [what, o] of [['a resistor', PULLED], ['a Pull-up part', PART], ['none', {}]]) {
      const s = createCircuitSim(comparator({ ohms, ...o })), wrong = [];
      s.run();
      for (let pos = 10; pos <= 90; pos++) {
        for (const id of ['RV1', 'RV2']) {
          s.setSensed(id, 'pos', pos);
          const said = runMessages(s, s.run());
          if (said.length) wrong.push(`${id} at ${pos} %: ${said}`);
        }
        if (s.pin('U1.1') !== '0' || s.leds().D1 !== 'on') wrong.push(`${pos} %: 1OUT ${s.pin('U1.1')}, D1 ${s.leds().D1}`);
      }
      assert.deepEqual(wrong, [], `${ohms.join(' Ω and ')} Ω, ${what}`);
    }
  }
});

test('#9275 apart by 1 mV it still compares, both ways', () => {
  const m = circuit('mv', [{ id: 'P1', type: 'supply', x: -20, y: -20 }, { id: 'U1', type: 'lm393', x: 0, y: 0 }, { id: 'RA', type: 'resistor', x: -12, y: 6, ohms: 10e3 }, { id: 'RB', type: 'resistor', x: -12, y: 10, ohms: 4 },
    { id: 'RC', type: 'resistor', x: -12, y: 14, ohms: 10e3 }, { id: 'R1', type: 'resistor', x: 10, y: 6, ohms: 10e3 }, { id: 'R2', type: 'resistor', x: 10, y: 10, ohms: 10e3 }],
  // (RA, RB, RC from + to −: RB's two ends 1 mV apart, the upper on 1IN+ and on 2IN−)
  [['P1.1', 'U1.8', 'RA.1', 'R1.1', 'R2.1'], ['P1.2', 'U1.4', 'RC.2'], ['RA.2', 'RB.1', 'U1.3', 'U1.6'], ['RB.2', 'RC.1', 'U1.2', 'U1.5'], ['U1.1', 'R1.2'], ['U1.7', 'R2.2']]);
  const s = createCircuitSim(m);
  assert.deepEqual(runMessages(s, s.run()), []);
  const d = s.pinVolts('U1.3') - s.pinVolts('U1.2');
  assert.ok(d > 0.9e-3 && d < 1.1e-3, `${d} V apart`);
  assert.deepEqual([s.pin('U1.1'), s.pin('U1.7')], ['1', '0']);
});

test('#9275 a comparator whose output is fed back to its IN− does oscillate, and is said to', () => {
  const m = circuit('ring', [{ id: 'P1', type: 'supply', x: -20, y: -20 }, { id: 'U1', type: 'lm393', x: 0, y: 0 }, { id: 'RV1', type: 'potentiometer', x: -12, y: 6 }, { id: 'R1', type: 'resistor', x: 10, y: 6, ohms: 10e3 }],
    [['P1.1', 'U1.8', 'RV1.3', 'R1.1'], ['P1.2', 'U1.4', 'RV1.1'], ['RV1.2', 'U1.3'], ['U1.1', 'U1.2', 'R1.2']]);
  const s = createCircuitSim(m), r = s.run(), said = runMessages(s, r);
  assert.equal(r.quiet, false);
  assert.deepEqual(said, ['WARNING: The circuit oscillates: still changing 1000 ns after 0 ns (U1 pin 1 (1OUT), U1 pin 2 (1IN−), R1 pin 2 (2))']);
});
