// The circuit editor's inputs clicked while trying it (web/js/circuit-try-input.js, #7521: moved out of
// mountCircuitEditor as it was), on a stand-in simulation and Try it that log what they are asked: each input's action, a
// button's press returned as the drag that releases it. The drawing's bounds (web/js/circuit-draw.js circuitBounds, moved
// too) against the half adder's points reckoned here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { halfAdder } from './circuit-helpers.mjs';
import { partPins, partHoles } from '../core/circuit-parts.js';

const { tryInput, benchKey } = await import('../web/js/circuit-try-input.js');
const { circuitBounds, P } = await import('../web/js/circuit-draw.js');

// a simulation and a Try it, logging their calls
function stand() {
  const log = [], f = (name) => (...a) => log.push(`${name}(${a.join(',')})`);
  const sim = { setTemp: f('setTemp'), setSensed: f('setSensed'), sensors: () => ({ T1: { temp: 25 } }), sensed: () => 100,
    inputs: () => ({ S1: false, DS1: [true, false, false, false] }) };
  const tryIt = { setInput: f('setInput'), runSim: f('runSim'), turn: f('turn'), scopeInput: f('scopeInput') };
  return { log, sim, tryIt };
}
const M = { parts: [{ id: 'US1', type: 'hc-sr04', x: 0, y: 0 }], wires: [] };
const ev = { clientX: 30, target: { closest: () => ({ getBoundingClientRect: () => ({ left: 10, width: 80 }) }) } };

test('#8799 an oscilloscope\'s key on the bench (benchKey): an edit of its settings; at its end, read-only, its screen: none', () => {
  const OSC = { parts: [{ id: 'OSC1', type: 'oscilloscope', x: 0, y: 0, tdiv: 1, vdiv: 1, vdiv2: 1 }], wires: [] };
  const run = (t, { readOnly = false, ok = true } = {}) => { const log = []; const was = benchKey(t, { M: OSC, readOnly, edit: (r) => { log.push(['edit', r.error ?? r.model.parts[0]]); return ok; }, select: () => log.push(['select']) }); return [was, log]; };
  const [was, [[what, p]]] = run({ id: 'OSC1', input: 'scope-t-down' });
  assert.deepEqual([was, what, p.tdiv, OSC.parts[0].tdiv], [true, 'edit', 0.5, 1], 'a new model, the old one kept: its undo');
  assert.deepEqual(run({ id: 'OSC1', input: 'scope-ch2' })[1][0][1].on2, false);
  assert.deepEqual(run({ id: 'OSC1', input: 'scope-t-up' }), [true, [['select']]], 'at its end: the part selected, no edit');
  assert.deepEqual(run({ id: 'OSC1', input: 'scope-t-down' }, { readOnly: true }), [true, [['select']]], 'read-only');
  assert.deepEqual(run({ id: 'OSC1', input: 'scope-t-down' }, { ok: false })[1].at(-1), ['select'], 'an edit refused (trying it)');
  assert.deepEqual(run({ id: 'OSC1', input: 'scope-screen' }), [false, []], 'its screen: no key');
  assert.deepEqual(run({ id: 'S1', input: 'switch' }), [false, []]);
  assert.deepEqual(run(null), [false, []]);
});

test('an input clicked while trying it: each its action; a button held, its press the drag returned', () => {
  const run = (t) => { const s = stand(); const d = tryInput(t, ev, { M, sim: s.sim, tryIt: s.tryIt }); return [d, s.log]; };
  assert.deepEqual(run({ id: 'T1', input: 'temp-up' }), [null, ['setTemp(T1,26)', 'runSim()']]);
  assert.deepEqual(run({ id: 'T1', input: 'temp-down' }), [null, ['setTemp(T1,24)', 'runSim()']]);
  // (an ultrasonic sensor's object 5 cm nearer or farther)
  assert.deepEqual(run({ id: 'US1', input: 'sense-up', lever: 0 }), [null, ['setSensed(US1,cm,105)', 'runSim()']]);
  assert.deepEqual(run({ id: 'US1', input: 'sense-down', lever: 0 }), [null, ['setSensed(US1,cm,95)', 'runSim()']]);
  assert.deepEqual(run({ id: 'E1', input: 'enc-cw' }), [null, ['turn(E1,1)']]);
  assert.deepEqual(run({ id: 'E1', input: 'enc-ccw' }), [null, ['turn(E1,-1)']]);
  // (an oscilloscope's screen clicked a quarter of its width in)
  assert.deepEqual(run({ id: 'O1', input: 'scope-screen' }), [null, ['scopeInput(O1,scope-screen,0.25)']]);
  assert.deepEqual(run({ id: 'S1', input: 'switch' }), [null, ['setInput(S1,true)']]);
  assert.deepEqual(run({ id: 'DS1', input: 'dip', lever: 0 }), [null, ['setInput(DS1,false,0)']]);
  assert.deepEqual(run({ id: 'B1', input: 'button', lever: 0 }), [{ kind: 'press', id: 'B1', lever: 0 }, ['setInput(B1,true,0)']]);
});

test('the drawing\'s bounds: every pin, hole and wire point with a margin; none for an empty circuit', () => {
  const m = halfAdder(), xs = [], ys = [];
  for (const p of m.parts) for (const q of [...partPins(p), ...partHoles(p)]) { xs.push(q.x); ys.push(q.y); }
  for (const w of m.wires) for (const [x, y] of w.points) { xs.push(x); ys.push(y); }
  assert.deepEqual(circuitBounds(m), { l: (Math.min(...xs) - 4) * P, r: (Math.max(...xs) + 3) * P, t: (Math.min(...ys) - 3) * P, b: (Math.max(...ys) + 3) * P });
  assert.equal(circuitBounds({ parts: [], wires: [] }), null);
});
