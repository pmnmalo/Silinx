// What a Petri net's Analysis says (#8613: core/petri-analysis-text.js, out of web/js/petri-sim.js): lock-fpga's alarm net
// (a deadlock after three failures), a live cycle, a net whose graph is cut short, every line as the editor's panel says it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { analyzePetri } from '../core/petri-analysis.js';
import { analysisText, markingText } from '../core/petri-analysis-text.js';
import { normalizePetri } from '../core/petri.js';

const alarm = normalizePetri(JSON.parse(fs.readFileSync(new URL('../examples/lock-fpga/src/alarm.pn.json', import.meta.url), 'utf8')));

test('#8613 lock-fpga\'s alarm: safe, one deadlock after fail1, fail2, fail3, its invariants', () => {
  const t = analysisText(alarm, analyzePetri(alarm));
  assert.equal(t.summary, 'The token game, whatever the inputs (the guards are not taken into account): 4 reachable markings.');
  assert.deepEqual(t.props, [
    { name: 'Bounded', ok: true, text: 'safe (at most 1 token in each place)' },
    { name: 'Deadlocks', ok: false, text: '1 reachable marking where no transition can fire' },
    { name: 'Live', ok: false, text: 'no' },
    { name: 'Reversible', ok: false, text: 'no' },
    { name: 'Conservative', ok: true, text: 'yes: every place is in a P-invariant' }]);
  assert.deepEqual(t.places.map(p => [p.name, p.most, p.capacity, p.bits]), [['none', '1', '1 (reached)', '1 flip-flop'], ['one', '1', '1 (reached)', '1 flip-flop'],
    ['two', '1', '1 (reached)', '1 flip-flop'], ['alarmed', '1', '1 (reached)', '1 flip-flop']]);
  assert.deepEqual(t.transitions.map(x => [x.name, x.ok, x.text]), ['fail1', 'fail2', 'fail3', 'forgive1', 'forgive2'].map(n => [n, null, 'can fire, but not always again']));
  assert.deepEqual(t.deadlocks.map(d => [d.text, d.after]), [['none=0  one=0  two=0  alarmed=1', 'fail1, fail2, fail3']]);
  assert.deepEqual(t.pInvariants, ['none + one + two + alarmed = 1']);
  assert.deepEqual(t.tInvariants, ['fail1 + forgive1', 'fail1 + fail2 + forgive2']);
  assert.equal(t.graph.title, 'Reachability graph');
  assert.equal(t.graph.lines.length, 4);
  assert.equal(t.graph.lines[0], 'none=1  one=0  two=0  alarmed=0  →  fail1: M1');
  assert.match(t.graph.lines.at(-1), /\(deadlock\)$/);
});

test('#8613 a live cycle: live, reversible, no deadlock; a 3-bounded place\'s bits; an empty invariant list said none', () => {
  const m = normalizePetri({ name: 'c', places: [{ id: 'p1', name: 'a', tokens: 3, capacity: 3 }, { id: 'p2', name: 'b', tokens: 0, capacity: 3 }],
    transitions: [{ id: 't1', name: 'go' }, { id: 't2', name: 'back' }],
    arcs: [{ id: 'a1', from: 'p1', to: 't1' }, { id: 'a2', from: 't1', to: 'p2' }, { id: 'a3', from: 'p2', to: 't2' }, { id: 'a4', from: 't2', to: 'p1' }] });
  const t = analysisText(m, analyzePetri(m));
  assert.deepEqual(t.props.map(p => p.text), ['3-bounded', 'none', 'yes: every transition can always fire again', 'yes: the initial marking can always be reached again', 'yes: every place is in a P-invariant']);
  assert.deepEqual(t.places.map(p => p.bits), ['2 bits', '2 bits']);
  assert.deepEqual(t.transitions.map(x => [x.ok, x.text]), [[true, 'live'], [true, 'live']]);
  assert.deepEqual(t.deadlocks, []);
  assert.deepEqual(t.pInvariants, ['a + b = 3']);
  assert.equal(markingText(m, { p1: 2 }), 'a=2  b=0');
});

test('#8613 a graph cut short: partial, liveness and reversibility unknown', () => {
  const m = normalizePetri({ name: 'g', places: [{ id: 'p', name: 'p', tokens: 0, capacity: 50 }], transitions: [{ id: 't', name: 'add' }], arcs: [{ id: 'a', from: 't', to: 'p' }] });
  const t = analysisText(m, analyzePetri(m, { maxStates: 5 }));
  assert.equal(t.summary, 'The token game, whatever the inputs (the guards are not taken into account): 5+ reachable markings (stopped at 5: the results are partial).');
  assert.deepEqual(t.props.slice(2).map(p => [p.ok, p.text]), [[null, 'unknown (partial graph)'], [null, 'unknown (partial graph)'], [null, 'no']]);
});
