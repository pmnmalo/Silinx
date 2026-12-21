// What a bench's parts sense while its Try it runs (core/bench-sensed.js, #9270): each part's saved value, else its
// default; a value set kept for the run, the next click stepping from it; the run's older state drawn with it; a new run,
// the saved values again; an LM75's temperature in its range.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSensed, savedSense } from '../core/bench-sensed.js';
import { PARTS, nudged } from '../core/circuit-parts.js';

test('#9270 a part\'s saved value: its own, a part package\'s potentiometer\'s, else its default; none for what it does not sense', () => {
  assert.equal(savedSense({ id: 'RV1', type: 'potentiometer', pos: 30 }, 'pos'), 30);
  assert.equal(savedSense({ id: 'RV1', type: 'potentiometer', pos: 0 }, 'pos'), 0, '0 is a value');
  assert.equal(savedSense({ id: 'RV1', type: 'potentiometer' }, 'pos'), 50);
  assert.equal(savedSense({ id: 'P1', type: 'mod:pots', sensed: { R6: 20 } }, 'R6'), 20);
  assert.equal(savedSense({ id: 'RV1', type: 'potentiometer' }, 'lux'), undefined);
  assert.equal(savedSense(undefined, 'pos'), undefined);
});

test('#9270 every sensing part: each − or + steps from the value the run holds, up to its range; a new run, the saved one', () => {
  const sensing = Object.values(PARTS).filter((d) => d.sense?.length);
  for (const type of ['potentiometer', 'ldr', 'thermistor', 'function-generator', 'hc-sr04', 'dht11', 'dht22']) assert.ok(sensing.some((d) => d.type === type), type);
  for (const d of sensing) for (const x of d.sense) {
    const s = createSensed(), p = { id: 'X1', type: d.type }, step = (dir) => s.set('X1', x.prop, nudged(x, s.value(p, x.prop), dir));
    step(1); step(1);
    assert.equal(s.value(p, x.prop), nudged(x, nudged(x, x.default, 1), 1), `${d.type}'s ${x.prop}: two up`);
    step(-1);
    assert.equal(s.value(p, x.prop), nudged(x, nudged(x, nudged(x, x.default, 1), 1), -1), `${d.type}'s ${x.prop}: one down`);
    for (let k = 0; k < 1000; k++) step(-1);
    assert.equal(s.value(p, x.prop), x.min);
    s.clear();
    assert.equal(s.value(p, x.prop), x.default);
  }
});

test('#9270 a DHT\'s two values apart; the run\'s states with the values set since; an LM75\'s temperature in its range', () => {
  const s = createSensed(), dht = { id: 'DHT1', type: 'dht22', temp: 20, hum: 40 };
  s.set('DHT1', 'hum', 45);
  assert.deepEqual([s.value(dht, 'temp'), s.value(dht, 'hum')], [20, 45]);
  const states = { DHT1: { temp: 20, hum: 40, reads: 3 }, DHT2: { temp: 1, hum: 2, reads: 0 } };
  assert.deepEqual(s.over(states), { DHT1: { temp: 20, hum: 45, reads: 3 }, DHT2: { temp: 1, hum: 2, reads: 0 } });
  assert.equal(states.DHT1.hum, 40, 'the run\'s state left as it is');
  assert.equal(s.over(null), null, 'no state yet');
  s.setTemp('T1', 26); assert.equal(s.over({ T1: { temp: 25, os: false } }).T1.temp, 26);
  s.setTemp('T1', 126); assert.equal(s.over({ T1: { temp: 25 } }).T1.temp, 125);
  s.setTemp('T1', -56); assert.equal(s.over({ T1: { temp: 25 } }).T1.temp, -55);
});
