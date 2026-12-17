// The oscilloscope's front panel (#8799, core/scope.js turnKnob, core/circuit-scope.js): each channel's scale, on or off
// and position; each key's settings on the bench (scopeKeyProps, an edit of the part's as its Properties'), at its range's
// ends none; the settings refused; a run's samples sent to the page (drain, feed) drawing the same screens as where they
// were recorded; the bench's whole run's circuit node (core/bench-sim-circuit.js) recording its scopes, its screens on
// their settings and on a view over them, measured against the clock's own frequency.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { turnKnob, VSCALES, TIMEBASES } from '../core/scope.js';
import { createScopeRecorder, scopeSettings, scopeSettingError, scopeKeyProps, SCOPE_PROPS } from '../core/circuit-scope.js';
import { normalizeCircuit } from '../core/circuit.js';
import { createCircuitSim } from '../core/circuit-sim.js';
import { partPins } from '../core/circuit-parts.js';
import { setPartProps } from '../core/circuit-edit.js';
import { CircuitNode } from '../core/bench-sim-circuit.js';

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b} (±${tol})`);

// a 1 kHz clock on CH1, CH2 free; the scope's settings `scope`
function clocked(scope = {}, hz = 1000) {
  const parts = [{ id: 'CLK1', type: 'clock', x: 0, y: 0, hz }, { id: 'OSC1', type: 'oscilloscope', x: 10, y: 0, ...scope }];
  const at = (id, n) => { const q = partPins(parts.find((p) => p.id === id)).find((x) => x.n === n); return [q.x, q.y]; };
  return normalizeCircuit({ name: 'c', parts, wires: [{ id: 'w1', points: [at('CLK1', 1), at('OSC1', 1)] }] });
}

test('#8799 a channel\'s scale, on or off, position: normalized, CH2\'s scale CH1\'s until set; refused out of range', () => {
  assert.deepEqual(scopeSettings({ vdiv: 0.5 }), { ...scopeSettings({}), vdiv: 0.5, vdiv2: 0.5 }, 'CH2 follows CH1 while unset');
  const st = scopeSettings({ vdiv: 0.5, vdiv2: 2.2, on1: false, on2: 'no', pos1: 3.3, pos2: 99 });
  assert.deepEqual([st.vdiv, st.vdiv2, st.on1, st.on2, st.pos1, st.pos2], [0.5, 2, false, true, 3.5, 8], 'the nearest scale and half division; only false is off');
  assert.equal(scopeSettings({ pos1: -3 }).pos1, 0);
  assert.equal(scopeSettingError('vdiv2', 3), 'vdiv2: a scale of 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5 V a division');
  assert.equal(scopeSettingError('on2', 'yes'), 'on2: CH2 on (true) or off (false)');
  assert.equal(scopeSettingError('pos1', 8.5), 'pos1: CH1\'s 0 V from 0 to 8 divisions above the screen\'s bottom, by 0.5');
  assert.equal(scopeSettingError('pos2', 1.2), 'pos2: CH2\'s 0 V from 0 to 8 divisions above the screen\'s bottom, by 0.5');
  for (const [k, v] of [['vdiv2', 0.01], ['on1', false], ['on2', true], ['pos1', 0], ['pos2', 7.5]]) assert.equal(scopeSettingError(k, v), null, k);
  assert.deepEqual(SCOPE_PROPS, ['tdiv', 'vdiv', 'vdiv2', 'on1', 'on2', 'pos1', 'pos2', 'source', 'level', 'edge', 'mode']);
});

test('#8799 the keys (turnKnob): each channel\'s scale, its key, its position by half a division, the level within ±20 V', () => {
  const st = scopeSettings({});
  turnKnob(st, 'scope-v2-down');
  assert.deepEqual([st.vdiv, st.vdiv2], [1, 0.5], 'CH2\'s alone');
  turnKnob(st, 'scope-v-up');
  assert.deepEqual([st.vdiv, st.vdiv2], [2, 0.5], 'CH1\'s alone');
  turnKnob(st, 'scope-ch2'); assert.equal(st.on2, false); turnKnob(st, 'scope-ch2'); assert.equal(st.on2, true);
  turnKnob(st, 'scope-p1-up'); turnKnob(st, 'scope-p2-down');
  assert.deepEqual([st.pos1, st.pos2], [2.5, 1.5]);
  for (let k = 0; k < 30; k++) { turnKnob(st, 'scope-p1-up'); turnKnob(st, 'scope-p2-down'); turnKnob(st, 'scope-v2-up'); }
  assert.deepEqual([st.pos1, st.pos2, st.vdiv2], [8, 0, VSCALES.at(-1)], 'at their ends kept');
  const lv = scopeSettings({ level: 19.95 });
  turnKnob(lv, 'scope-l-up'); turnKnob(lv, 'scope-l-up');
  assert.equal(lv.level, 20, 'the level within its range');
});

test('#8799 a key on the bench (scopeKeyProps): the settings it changes, set as the Properties set them; none at an end', () => {
  const m = clocked(), p = m.parts.find((x) => x.id === 'OSC1');
  assert.deepEqual(scopeKeyProps(p, 'scope-t-up'), { tdiv: 2e-3 });
  // (a part saved before #8799, its CH2's scale unset: kept where it was, no longer following CH1's; a circuit's
  // normalized part has it)
  assert.deepEqual(scopeKeyProps({ id: 'OSC1', type: 'oscilloscope', vdiv: 0.5 }, 'scope-v-down'), { vdiv: 0.2, vdiv2: 0.5 }, 'CH2 kept where it was');
  assert.equal(p.vdiv2, 1, 'normalized: CH2\'s scale set');
  assert.deepEqual(scopeKeyProps(p, 'scope-v-down'), { vdiv: 0.5 });
  assert.deepEqual(scopeKeyProps(p, 'scope-v2-up'), { vdiv2: 2 });
  assert.deepEqual(scopeKeyProps(p, 'scope-ch1'), { on1: false });
  assert.deepEqual(scopeKeyProps({ ...p, on1: false }, 'scope-ch1'), { on1: true });
  assert.deepEqual(scopeKeyProps(p, 'scope-p2-up'), { pos2: 2.5 });
  assert.deepEqual(scopeKeyProps(p, 'scope-l-down'), { level: 1.4 });
  assert.deepEqual(scopeKeyProps(p, 'scope-source'), { source: 2 });
  assert.deepEqual(scopeKeyProps(p, 'scope-edge'), { edge: 'fall' });
  assert.deepEqual(scopeKeyProps(p, 'scope-mode'), { mode: 'normal' });
  assert.equal(scopeKeyProps({ ...p, tdiv: TIMEBASES[0] }, 'scope-t-down'), null, 'at its end: no edit');
  assert.equal(scopeKeyProps({ ...p, pos1: 8 }, 'scope-p1-up'), null);
  assert.equal(scopeKeyProps(p, 'scope-screen'), null, 'the screen no key');
  assert.equal(scopeKeyProps(p, 'temp-up'), null);
  // (an edit: the new model's part changed, the old one as it was, its undo)
  const r = setPartProps(m, 'OSC1', scopeKeyProps(p, 'scope-v-down'));
  assert.deepEqual([r.model.parts[1].vdiv, r.model.parts[1].vdiv2, p.vdiv, p.vdiv2], [0.5, 1, 1, 1]);
  const off = setPartProps(r.model, 'OSC1', scopeKeyProps(r.model.parts[1], 'scope-ch2'));
  assert.equal(off.model.parts[1].on2, false);
  assert.deepEqual(setPartProps(m, 'OSC1', { on1: 'off' }), { error: 'on1: CH1 on (true) or off (false)' });
});

test('#8799 a run\'s samples sent (drain) and recorded elsewhere (feed): the same screens; a channel off unshown', () => {
  const m = clocked({ tdiv: 2e-4 }), rec = createScopeRecorder(m), page = createScopeRecorder(m);
  let sim = null;
  sim = createCircuitSim(m, { onUpdate: (t) => sim && rec.sample(sim, t) });
  sim.run(); rec.sample(sim, sim.time);
  const st = scopeSettings(m.parts[1]);
  for (let k = 0; k < 20; k++) {
    for (let h = 0; h < 4; h++) { sim.set('CLK1', !sim.inputs().CLK1); sim.advance(5e5); }
    page.feed(rec.drain());
  }
  const now = sim.time * 1e-9, a = rec.screen('OSC1', st, now), b = page.screen('OSC1', st, now);
  assert.deepEqual(b, a, 'the page\'s screen the run\'s');
  assert.deepEqual(a.ch.map((c) => c.on), [true, false], 'CH2\'s lead free');
  assert.ok(Math.abs(a.m[0].frequency - 1000) < 1, `1 kHz: ${a.m[0].frequency}`);
  assert.deepEqual(rec.drain().OSC1.ch[0].t.length, 1, 'nothing new: its last sample again');
  const off = page.screen('OSC1', { ...st, on1: false }, now);
  assert.deepEqual(off.ch.map((c) => c.on), [false, false], 'CH1 off: not shown');
  page.clear();
  assert.deepEqual(page.scopes[0].ch.map((tr) => tr.t.length), [0, 0], 'cleared for a run again');
});

test('#8799 the bench\'s run\'s circuit node: its scopes\' samples with each state, their screens on their settings and a view', () => {
  // (a 50 Hz clock, a bench's fastest, over 200 ms: its 20 edges)
  const node = new CircuitNode({ model: clocked({ tdiv: 5e-3, vdiv: 2 }, 50), pins: [] });
  node.advanceTo(200e9);
  const d = node.scopes();
  assert.deepEqual(Object.keys(d), ['OSC1']);
  assert.deepEqual(d.OSC1.joined, [true, false]);
  assert.deepEqual(d.OSC1.ch[0].t.map((t) => Math.round(t * 1e4) / 1e4), [0, ...Array.from({ length: 20 }, (_, k) => (k + 1) * 0.01)].map((t) => Math.round(t * 1e4) / 1e4), 'its edges, from the run\'s 0');
  assert.deepEqual(node.scopes().OSC1.ch[0].t.length, 1, 'what is new since: its last sample again');
  const sc = node.scopeScreens();
  assert.deepEqual([sc.OSC1.settings.tdiv, sc.OSC1.settings.vdiv, sc.OSC1.m[1]], [5e-3, 2, null]);
  assert.ok(Math.abs(sc.OSC1.m[0].frequency - 50) < 0.01, `50 Hz: ${sc.OSC1.m[0].frequency}`);
  near(sc.OSC1.m[0].duty, 50, 1e-6, 'its duty cycle');
  const v = node.scopeScreens({ OSC1: { on1: false, tdiv: 1e-2 } });
  assert.deepEqual([v.OSC1.settings.tdiv, v.OSC1.m[0]], [1e-2, null], 'the view over its settings: CH1 off, unmeasured');
  assert.equal(new CircuitNode({ model: normalizeCircuit({ name: 'x', parts: [{ id: 'CLK1', type: 'clock', x: 0, y: 0 }], wires: [] }), pins: [] }).scopes(), null, 'no scope: none');
});
