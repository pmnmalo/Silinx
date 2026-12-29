// Petri net analysis (core/petri-analysis.js, #188): the reachability graph of the token game, bounds,
// deadlocks and the shortest way to each, liveness, reversibility, P- and T-invariants (Farkas).
import test from 'node:test';
import assert from 'node:assert/strict';
import { clockStep, newPetri, normalizePetri } from '../core/petri.js';
import { analyzePetri, checkPetri, incidence, semiflows } from '../core/petri-analysis.js';

const net = (places, transitions, arcs) => normalizePetri({ name: 'n', places: places.map(p => (typeof p === 'string' ? { id: p, name: p } : { name: p.id, ...p })),
  transitions: transitions.map(t => ({ id: t, name: t })), arcs: arcs.map(([from, to, weight = 1, inhibitor = false], i) => ({ id: `a${i}`, from, to, weight, ...(inhibitor ? { inhibitor } : {}) })) });
const summary = a => ({ states: a.states.length, truncated: a.truncated, bounds: a.bounds, safe: a.safe, deadlocks: a.deadlocks, liveness: a.liveness, live: a.live, reversible: a.reversible,
  pInvariants: a.pInvariants, tInvariants: a.tInvariants, conservative: a.conservative, atCapacity: a.atCapacity });

test('a new net: two markings, safe, live, reversible; idle + work = 1; start + done', () => {
  const a = analyzePetri(newPetri('ctl'));
  assert.deepEqual(summary(a), {
    states: 2, truncated: false, bounds: { p1: 1, p2: 1 }, safe: true, deadlocks: [], liveness: { t1: 'live', t2: 'live' }, live: true, reversible: true,
    pInvariants: [{ weights: { p1: 1, p2: 1 }, tokens: 1 }], tInvariants: [{ t1: 1, t2: 1 }], conservative: true, atCapacity: ['p1', 'p2'],
  });
  assert.deepEqual(a.states, [{ marking: { p1: 1, p2: 0 }, succ: [{ transition: 't1', to: 1 }] }, { marking: { p1: 0, p2: 1 }, succ: [{ transition: 't2', to: 0 }] }]);
});

test('two processes taking two resources in opposite orders: the deadlock and the shortest way to it', () => {
  // A: a0 -(r1)-> a1 -(r2)-> a0 (gives both back); B: b0 -(r2)-> b1 -(r1)-> b0
  const m = net([{ id: 'r1', tokens: 1 }, { id: 'r2', tokens: 1 }, { id: 'a0', tokens: 1 }, 'a1', { id: 'b0', tokens: 1 }, 'b1'], ['A1', 'A2', 'B1', 'B2'], [
    ['a0', 'A1'], ['r1', 'A1'], ['A1', 'a1'], ['a1', 'A2'], ['r2', 'A2'], ['A2', 'a0'], ['A2', 'r1'], ['A2', 'r2'],
    ['b0', 'B1'], ['r2', 'B1'], ['B1', 'b1'], ['b1', 'B2'], ['r1', 'B2'], ['B2', 'b0'], ['B2', 'r1'], ['B2', 'r2']]);
  const a = analyzePetri(m);
  assert.deepEqual(summary(a), {
    states: 4, truncated: false, bounds: { r1: 1, r2: 1, a0: 1, a1: 1, b0: 1, b1: 1 }, safe: true,
    deadlocks: [{ marking: { r1: 0, r2: 0, a0: 0, a1: 1, b0: 0, b1: 1 }, path: ['A1', 'B1'] }],
    liveness: { A1: 'fires', A2: 'fires', B1: 'fires', B2: 'fires' }, live: false, reversible: false,
    pInvariants: [{ weights: { r1: 1, a1: 1 }, tokens: 1 }, { weights: { a0: 1, a1: 1 }, tokens: 1 }, { weights: { r2: 1, b1: 1 }, tokens: 1 }, { weights: { b0: 1, b1: 1 }, tokens: 1 }],
    tInvariants: [{ A1: 1, A2: 1 }, { B1: 1, B2: 1 }], conservative: true, atCapacity: ['r1', 'r2', 'a0', 'a1', 'b0', 'b1'],
  });
  assert.equal(a.deadlockCount, 1);
});

test('weights, capacities, an inhibitor arc, a transition that never fires, a source (not conservative)', () => {
  // gen puts 2 into buf (capacity 4); eat takes 1 while stop is empty; never needs 5 tokens of buf (it
  // never fires, but 5 gen + 2 never is a T-invariant all the same: the invariants are of the structure)
  const m = net(['src', { id: 'buf', capacity: 4 }, 'stop'], ['gen', 'eat', 'never'], [['gen', 'buf', 2], ['buf', 'eat'], ['stop', 'eat', 1, true], ['buf', 'never', 5]]);
  const a = analyzePetri(m);
  assert.deepEqual(summary(a), {
    states: 5, truncated: false, bounds: { src: 0, buf: 4, stop: 0 }, safe: false, deadlocks: [],
    liveness: { gen: 'live', eat: 'live', never: 'dead' }, live: false, reversible: true,
    pInvariants: [{ weights: { src: 1 }, tokens: 0 }, { weights: { stop: 1 }, tokens: 0 }], tInvariants: [{ gen: 1, eat: 2 }, { gen: 5, never: 2 }], conservative: false, atCapacity: ['buf'],
  });
  assert.deepEqual(incidence(m), [[0, 0, 0], [2, -1, -5], [0, 0, 0]]);
});

test('the graph stopped at maxStates: partial results, liveness and reversibility unknown', () => {
  const m = net([{ id: 'c', capacity: 255 }], ['inc', 'dec'], [['inc', 'c'], ['c', 'dec']]);
  const a = analyzePetri(m, { maxStates: 10 });
  assert.equal(a.states.length, 10);
  assert.equal(a.truncated, true);
  assert.deepEqual(a.deadlocks, [], 'the last marking explored still has a way on: not a deadlock');
  assert.deepEqual(a.liveness, { inc: 'fires', dec: 'fires' });
  assert.equal(a.reversible, null);
  assert.equal(analyzePetri(m).states.length, 256);
});

test('semiflows: the minimal supports only, scaled to integers', () => {
  // y·A = 0, y >= 0: the minimal ones (a place in no column: a semiflow by itself)
  assert.deepEqual(semiflows([[1, 2], [-1, -2], [0, 0]]), [[0, 0, 1], [1, 1, 0]]);
  assert.deepEqual(semiflows([[2], [-1], [-1]]), [[1, 2, 0], [1, 0, 2]]);
  assert.deepEqual(semiflows([[1], [1]]), []);
});

test('#10795 a graph explored in part: what was not found is unknown, what was found is said; its capacities known', () => {
  // c fills to 50; late needs 9 of it: it fires at the 10th marking, not in the first 4
  const m = net([{ id: 'c', capacity: 50 }, { id: 'q', capacity: 3 }], ['inc', 'late'], [['inc', 'c'], ['c', 'late', 9], ['late', 'q']]);
  const a = analyzePetri(m, { maxStates: 4 });
  assert.deepEqual([a.truncated, a.mostKnown, a.safe, a.live, a.reversible, a.deadlockCount, a.liveness], [true, false, false, null, null, 0, { inc: 'fires', late: 'unknown' }]);
  assert.deepEqual(a.states.map(s => s.partial), [undefined, undefined, undefined, true]);
  assert.deepEqual([analyzePetri(m, { maxStates: 2 }).safe, analyzePetri(m).liveness.late], [null, 'fires'], 'one token at most so far: unknown; the whole graph has it fire');
  // places of capacity 1: safe whatever is left to explore
  const one = net([{ id: 'a', tokens: 1 }, 'b', { id: 'x', tokens: 1 }, 'y'], ['t', 'u'], [['a', 't'], ['t', 'b'], ['x', 'u'], ['u', 'y']]);
  assert.deepEqual((({ truncated, mostKnown, safe }) => [truncated, mostKnown, safe])(analyzePetri(one, { maxStates: 2 })), [true, true, true]);
  // a deadlock found is one: a and b, then the end, before the cycle of c is explored
  const dead = analyzePetri(net([{ id: 'a', tokens: 1 }, 'b', { id: 'c', capacity: 9 }], ['end', 'go', 'inc'], [['a', 'end'], ['a', 'go'], ['go', 'b'], ['b', 'inc'], ['inc', 'b'], ['inc', 'c']]), { maxStates: 3 });
  assert.deepEqual([dead.truncated, dead.deadlocks], [true, [{ marking: { a: 0, b: 0, c: 0 }, path: ['end'] }]]);
});

test('#10795 a net with no transitions: its marking a deadlock, not live', () => {
  const a = analyzePetri(net([{ id: 'p', tokens: 1 }], [], []));
  assert.deepEqual([a.states.length, a.deadlockCount, a.live, a.reversible, a.safe], [1, 1, false, true, true]);
});

// #10818: with inhibitor arcs, the hardware's clock step reaches markings the token game does not
const crossed = (guard = '') => ({ ...net([{ id: 'A', tokens: 1 }, { id: 'B', tokens: 1 }, 'X', 'Y'], ['t1', 't2', 't3'],
  [['A', 't1'], ['t1', 'X'], ['Y', 't1', 1, true], ['B', 't2'], ['t2', 'Y'], ['X', 't2', 1, true], ['X', 't3'], ['Y', 't3']]), ...(guard ? { inputs: [{ name: 'g', width: 1 }] } : {}) });
const warned = m => checkPetri(m).map(d => `${d.severity}: ${d.message}`);

test('#10818 two transitions, each inhibited by the place the other fills: they fire at one clock step, and the one after them fires', () => {
  const m = crossed(), a = analyzePetri(m);
  assert.deepEqual(clockStep(m, { A: 1, B: 1, X: 0, Y: 0 }).fired, ['t1', 't2']);
  assert.deepEqual(a.liveness, { t1: 'fires', t2: 'fires', t3: 'fires' });
  assert.deepEqual(a.states[0].succ, [{ transition: 't1', to: 1 }, { transition: 't2', to: 2 }, { step: ['t1', 't2'], to: 3 }]);
  assert.deepEqual(a.deadlocks, [{ marking: { A: 0, B: 0, X: 0, Y: 0 }, path: [['t1', 't2'], 't3'] }, { marking: { A: 0, B: 1, X: 1, Y: 0 }, path: ['t1'], gameOnly: true }, { marking: { A: 1, B: 0, X: 0, Y: 1 }, path: ['t2'], gameOnly: true }]);
  assert.deepEqual(warned(m), ['warning: the net can reach a deadlock, no transition able to fire: after t1+t2, t3']);
  // its last transition puts the tokens back: the hardware has no deadlock, the token game has
  const round = { ...m, arcs: [...m.arcs, { id: 'r1', from: 't3', to: 'A', weight: 1 }, { id: 'r2', from: 't3', to: 'B', weight: 1 }] };
  assert.deepEqual(warned(round), ['warning: the net can reach a deadlock, no transition able to fire: after t1 (in the token game, not by the clock step)']);
  // t2 with a guard: t1 may fire alone in the hardware too
  const g = crossed('g'); g.transitions = g.transitions.map(t => (t.id === 't2' ? { ...t, guard: 'g' } : t));
  assert.deepEqual(warned(g), ['warning: the net can reach a deadlock, no transition able to fire: after t1']);
  // a transition that neither fires is still said
  const never = { ...m, places: [...m.places, { ...m.places[2], id: 'Z', name: 'Z' }], arcs: [...m.arcs, { id: 'z', from: 'Z', to: 't3', weight: 1 }] };
  assert.ok(warned(never).includes('warning: transition t3 never fires: no reachable marking enables it'));
});

test('#10818 random nets with inhibitor arcs: every marking the clock step reaches, whatever the guards, is in the analysis, and what it fires is not said dead', () => {
  let s = 7, beyond = 0;
  const r = n => { s = (s * 1103515245 + 12345) & 0x7fffffff; return (s >> 8) % n; };
  const P = ['a', 'b', 'c', 'd', 'e', 'f'], T = ['t', 'u', 'v', 'w'];
  for (let k = 0; k < 1500; k++) {
    // each transition fills a place, takes from one or two, and is inhibited by places that others fill (as crossed's)
    const arcs = [], fills = T.map(() => P[r(6)]);
    T.forEach((t, i) => {
      const used = new Set([fills[i]]);
      const add = (p, arc) => { if (!used.has(p)) { used.add(p); arcs.push(arc); } };
      arcs.push([t, fills[i]]);
      for (let n = 1 + r(2); n--;) { const p = P[r(6)]; add(p, [p, t]); }
      for (const j of [r(4), r(4)]) if (j !== i) add(fills[j], [fills[j], t, 1, true]);
    });
    const m = net(P.map(id => ({ id, tokens: r(2), capacity: 1 + r(2) })), T, arcs);
    m.inputs = T.map(t => ({ name: `g${t}`, width: 1 }));
    m.transitions = m.transitions.map(t => ({ ...t, guard: r(2) ? `g${t.id}` : '' }));
    const a = analyzePetri(m), key = mk => P.map(p => mk[p]).join(), known = new Set(a.states.map(x => key(x.marking)));
    assert.equal(a.truncated, false);
    // the markings that firing one transition at a time reaches: the token game's
    const game = new Set([0]);
    for (const x of game) for (const e of a.states[x].succ) if (e.transition) game.add(e.to);
    const played = new Set([...game].map(x => key(a.states[x].marking)));
    let mk = Object.fromEntries(m.places.map(p => [p.id, p.tokens])), out = false;
    for (let i = 0; i < 40; i++) {
      const x = clockStep(m, mk, Object.fromEntries(T.map(t => [`g${t}`, BigInt(r(2))])));
      for (const t of x.fired) assert.notEqual(a.liveness[t], 'dead', `net ${k}: ${t}`);
      mk = x.marking;
      assert.ok(known.has(key(mk)), `net ${k}: ${key(mk)}`);
      out ||= !played.has(key(mk));
    }
    beyond += out;
  }
  assert.ok(beyond >= 20, `${beyond} nets whose clock steps leave the token game's markings`);
});

test('#10818 too many clock steps at a marking: the results are partial, nothing said absent', () => {
  const ids = [...Array(11).keys()], ps = ids.flatMap(i => [{ id: `p${i}`, tokens: 1 }, `q${i}`]);
  const m = net(ps, [...ids.map(i => `t${i}`), 'z'], [...ids.flatMap(i => [[`p${i}`, `t${i}`], [`t${i}`, `q${i}`]]), ['q0', 'z', 1, true], ['q1', 'z'], ['q2', 'z', 1, true], ['q3', 'z']]);
  m.inputs = [{ name: 'g', width: 11 }];
  m.transitions = m.transitions.map((t, i) => (i < 11 ? { ...t, guard: `g[${i}]` } : t));
  const a = analyzePetri(m, { maxStates: 100 });
  assert.deepEqual([a.truncated, a.live, a.reversible, a.states[0].partial], [true, null, null, true]);
  assert.deepEqual(warned({ ...m }).filter(x => /never fires|deadlock/.test(x)), []);
});
