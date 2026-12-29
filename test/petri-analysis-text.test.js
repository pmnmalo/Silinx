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

// #10795: a graph stopped at its limit said "Deadlocks: none", "Bounded: safe" and "never fires" of what it had not explored
const partial = (maxStates) => {
  const m = normalizePetri({ name: 'g', places: [{ id: 'p', name: 'p', capacity: 50 }, { id: 'q', name: 'q' }], transitions: [{ id: 't', name: 'add' }, { id: 'u', name: 'late' }],
    arcs: [{ id: 'a', from: 't', to: 'p' }, { id: 'b', from: 'p', to: 'u', weight: 9 }, { id: 'c', from: 'u', to: 'q' }] });
  return analysisText(m, analyzePetri(m, { maxStates }));
};
test('#10795 a graph cut short: what was not found is said of the markings explored', () => {
  const t = partial(2);
  assert.deepEqual(t.props.slice(0, 4), [
    { name: 'Bounded', ok: null, text: 'unknown (partial graph): at most 1 token in a place in the markings explored' },
    { name: 'Deadlocks', ok: null, text: 'none in the markings explored (partial graph)' },
    { name: 'Live', ok: null, text: 'unknown (partial graph)' },
    { name: 'Reversible', ok: null, text: 'unknown (partial graph)' }]);
  assert.deepEqual(t.places.map(p => [p.name, p.most, p.capacity, p.bits]), [['p', '1 or more', '50', '1 flip-flop or more'], ['q', '0 or more', '1', '1 flip-flop or more']]);
  assert.deepEqual(t.transitions.map(x => [x.name, x.ok, x.text]), [['add', null, 'can fire; always again: unknown'], ['late', null, 'did not fire in the markings explored']]);
  assert.deepEqual(t.graph.lines, ['p=0  q=0  →  add: M1', 'p=1  q=0  →  …'], 'the last marking explored is no deadlock');
  assert.deepEqual([partial(5).props[0].text, partial(5).places[0].bits], ['unknown (partial graph): at most 4 tokens in a place in the markings explored', '3 bits or more']);
});

test('#10795 a graph cut short: a deadlock found is counted as at least one; places of capacity 1 are safe all the same', () => {
  const m = normalizePetri({ name: 'd', places: [{ id: 'a', name: 'a', tokens: 1 }, { id: 'b', name: 'b' }, { id: 'c', name: 'c' }], transitions: [{ id: 'e', name: 'end' }, { id: 'g', name: 'go' }, { id: 'h', name: 'on' }],
    arcs: [{ id: '1', from: 'a', to: 'e' }, { id: '2', from: 'a', to: 'g' }, { id: '3', from: 'g', to: 'b' }, { id: '4', from: 'b', to: 'h' }, { id: '5', from: 'h', to: 'c' }] });
  const t = analysisText(m, analyzePetri(m, { maxStates: 3 }));
  assert.deepEqual(t.props.slice(0, 2), [{ name: 'Bounded', ok: true, text: 'safe (at most 1 token in each place)' }, { name: 'Deadlocks', ok: false, text: 'at least 1 reachable marking where no transition can fire' }]);
  assert.deepEqual(t.places.map(p => [p.most, p.capacity]), [['1', '1 (reached)'], ['1', '1 (reached)'], ['0 or more', '1']]);
});

test('#10795 a net with no transitions is not live', () => {
  const m = normalizePetri({ name: 'n', places: [{ id: 'p', name: 'p', tokens: 1 }] });
  assert.deepEqual(analysisText(m, analyzePetri(m)).props.slice(0, 3), [{ name: 'Bounded', ok: true, text: 'safe (at most 1 token in each place)' },
    { name: 'Deadlocks', ok: false, text: '1 reachable marking where no transition can fire' }, { name: 'Live', ok: false, text: 'no: the net has no transitions' }]);
});

// #10826: one transition from 72 places to 72 others: 72 × 72 P-invariants, past the limit; it is conservative, and was said not to be
test('#10826 the invariants too many to compute: conservative unknown', () => {
  const ids = (c) => Array.from({ length: 72 }, (_, i) => `${c}${i}`);
  const m = normalizePetri({ name: 'wide', places: [...ids('a'), ...ids('b')].map(id => ({ id, name: id, tokens: id[0] === 'a' ? 1 : 0 })), transitions: [{ id: 't', name: 't' }],
    arcs: [...ids('a').map(p => ({ id: `x${p}`, from: p, to: 't' })), ...ids('b').map(p => ({ id: `x${p}`, from: 't', to: p }))] });
  const a = analyzePetri(m), t = analysisText(m, a);
  assert.deepEqual([a.truncated, a.pInvariants, a.conservative, t.pInvariants], [false, null, null, null]);
  assert.deepEqual(t.props.at(-1), { name: 'Conservative', ok: null, text: 'unknown (too many invariants to compute)' });
});

test('#10818 a net with inhibitor arcs: its clock steps in the summary, the deadlocks and the graph', () => {
  const arc = ([from, to, inhibitor], i) => ({ id: `x${i}`, from, to, weight: 1, ...(inhibitor ? { inhibitor } : {}) });
  const m = normalizePetri({ name: 'n', places: ['A', 'B', 'X', 'Y'].map((id, i) => ({ id, name: id, tokens: i < 2 ? 1 : 0 })), transitions: ['t1', 't2', 't3'].map(id => ({ id, name: id })),
    arcs: [['A', 't1'], ['t1', 'X'], ['Y', 't1', true], ['B', 't2'], ['t2', 'Y'], ['X', 't2', true], ['X', 't3'], ['Y', 't3']].map(arc) });
  const x = analysisText(m, analyzePetri(m));
  assert.equal(x.summary, 'The token game and the clock step, whatever the inputs (the guards are not taken into account): 5 reachable markings.');
  assert.deepEqual(x.transitions.map(v => v.text), Array(3).fill('can fire, but not always again'));
  assert.deepEqual(x.deadlocks.map(d => d.after), ['t1+t2, t3', 't1 (in the token game, not by the clock step)', 't2 (in the token game, not by the clock step)']);
  assert.equal(x.graph.lines[0], 'A=1  B=1  X=0  Y=0  →  t1: M1, t2: M2, t1+t2: M3');
});
