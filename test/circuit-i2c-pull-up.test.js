// The pull-ups of an I²C part's SCL and SDA in Check Circuit (#9283, core/circuit-check.js): a resistor to the supply's +,
// or a chain of them, as the Pull-up part, on a graphic OLED and on an LM75; the warning kept with no path to +.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCircuit } from '../core/circuit.js';
import { partPins } from '../core/circuit-parts.js';
import { checkCircuit } from '../core/circuit-check.js';

// an I²C part powered, `parts` more on it, `joins` lists of pins by name ('SCL', 'SDA', 'PLUS', 'MINUS') or 'R1.1'
function lines(type, parts, joins) {
  const all = [{ id: 'P1', type: 'supply', x: -20, y: -20 }, { id: 'U1', type, x: 0, y: 0 }, ...parts], pins = (id) => partPins(all.find((p) => p.id === id));
  const name = (n) => { const q = pins('U1').find((x) => x.name === n); return [q.x, q.y]; };
  const at = (ref) => { if (ref === 'PLUS' || ref === 'MINUS') ref = ref === 'PLUS' ? 'P1.1' : 'P1.2'; if (!ref.includes('.')) return name(ref); const [id, n] = ref.split('.'), q = pins(id).find((x) => String(x.n) === n); return [q.x, q.y]; };
  const wires = [['PLUS', 'VCC'], ['MINUS', 'GND'], ...joins].flatMap(([a, ...more]) => more.map((b) => [a, b])).map(([a, b], k) => ({ id: `w${k + 1}`, points: [at(a), at(b)] }));
  return checkCircuit(normalizeCircuit({ name: 'i2c', parts: all, wires })).map((x) => `${x.severity}: ${x.message}`);
}
const r = (id, y, type = 'resistor') => ({ id, type, x: 30, y, ...(type === 'resistor' ? { ohms: 4700 } : {}) });
const PIN = { 'oled-ssd1306': { SCL: 3, SDA: 4 }, lm75: { SCL: 2, SDA: 1 } };
const none = (type, n) => `warning: U1's ${n} (pin ${PIN[type][n]}) has no pull-up: the I²C bus's lines are released high by a pull-up each`;

for (const type of ['oled-ssd1306', 'lm75']) {
  test(`#9283 ${type}: SCL and SDA pulled up by a resistor to the supply's +, or a chain of them: no warning`, () => {
    assert.deepEqual(lines(type, [r('R1', 0), r('R2', 4)], [['SCL', 'R1.1'], ['SDA', 'R2.1'], ['PLUS', 'R1.2', 'R2.2']]), []);
    assert.deepEqual(lines(type, [r('R1', 0), r('R2', 4), r('R3', 8)], [['SCL', 'R1.1'], ['SDA', 'R2.1'], ['R1.2', 'R2.2', 'R3.1'], ['PLUS', 'R3.2']]), [], 'both through R3');
    assert.deepEqual(lines(type, [r('R1', 0, 'pull-up'), r('R2', 4, 'pull-up')], [['SCL', 'R1.1'], ['SDA', 'R2.1']]), [], 'the Pull-up part');
    // (SCL driven by an output, a logic switch: its resistor its pull-up all the same)
    assert.deepEqual(lines(type, [r('R1', 0), r('R2', 4), { id: 'S1', type: 'logic-switch', x: 40, y: 0 }], [['SCL', 'R1.1', 'S1.1'], ['SDA', 'R2.1'], ['PLUS', 'R1.2', 'R2.2']]), [], 'SCL driven');
  });
  test(`#9283 ${type}: the warning stays with no path to the supply's +`, () => {
    assert.deepEqual(lines(type, [r('R1', 0), r('R2', 4)], [['SCL', 'R1.1'], ['SDA', 'R2.1'], ['MINUS', 'R1.2', 'R2.2']]), [none(type, 'SCL'), none(type, 'SDA')], 'to the supply\'s −');
    assert.deepEqual(lines(type, [r('R1', 0), r('R2', 4)], [['SCL', 'R1.1'], ['PLUS', 'R1.2'], ['SDA', 'R2.1']]), [none(type, 'SDA')], 'SDA\'s resistor joined to nothing');
    // (SCL on the + rail itself is not pulled up)
    assert.deepEqual(lines(type, [r('R1', 0)], [['PLUS', 'SCL', 'R1.2'], ['SDA', 'R1.1']]), [none(type, 'SCL')], 'SCL on the rail');
  });
}
