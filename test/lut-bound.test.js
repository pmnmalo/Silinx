// Lower bounds on a circuit's K-LUT count (#7478, scripts/lut-bound.mjs): what simulation proves of the outputs (their
// supports against a brute-force truth table, the trivial and the equal ones), and the three bounds on circuits whose
// optimum is known by hand, never above it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bounds, facts } from '../scripts/lut-bound.mjs';
import { readLuts } from '../scripts/exact-resynth.mjs';

/** A chain of 2-input gates of one kind over the named inputs, its last signal the given output. */
const chain = (ins, out, cube, pre = out) => ins.slice(1).map((x, i) => `.names ${i ? `${pre}_${i - 1}` : ins[0]} ${x} ${i === ins.length - 2 ? out : `${pre}_${i}`}\n${cube}`).join('');
const blif = (ins, outs, body) => `.model m\n.inputs ${ins.join(' ')}\n.outputs ${outs.join(' ')}\n${body}.end\n`;
const names = (p, n) => Array.from({ length: n }, (_, i) => `${p}${i}`);
const XOR = '10 1\n01 1\n', AND = '11 1\n';

/** A netlist's output's support by brute force, from its truth table (an independent reference). */
function bruteSupport(net, o) {
  const value = (v, s) => { if (net.inputs.includes(s)) return (v >> net.inputs.indexOf(s)) & 1; const n = net.nodes.get(s); return n.tt[n.ins.reduce((t, x, j) => t | (value(v, x) << j), 0)]; };
  return net.inputs.filter((x, j) => Array.from({ length: 1 << net.inputs.length }, (_, v) => v).some(v => value(v, o) !== value(v ^ (1 << j), o)));
}

test('the facts: an output\'s support as the brute force finds it, a structural but redundant input left out', () => {
  // y = a AND (b OR NOT b) AND c: b is read but changes nothing
  const net = readLuts(blif(['a', 'b', 'c'], ['y'], '.names b t\n1 1\n0 1\n.names a t c y\n111 1\n'));
  const [f] = facts(net);
  assert.deepEqual([...f.support], ['a', 'c']);
  assert.deepEqual([...f.support], bruteSupport(net, 'y'));
  const par = readLuts(blif(names('x', 7), ['p'], chain(names('x', 7), 'p', XOR)));
  assert.deepEqual([...facts(par)[0].support], bruteSupport(par, 'p'));
});

test('the facts: constants, inputs and their complements trivial; equal outputs one signature', () => {
  const net = readLuts(blif(['a', 'b'], ['c0', 'c1', 'buf', 'inv', 'y', 'z'],
    '.names c0\n.names c1\n1\n.names a buf\n1 1\n.names a inv\n0 1\n.names a b y\n11 1\n.names b a z\n11 1\n'));
  const f = facts(net);
  assert.deepEqual(f.map(x => x.trivial), [true, true, true, true, false, false]);
  assert.equal(f[4].signature, f[5].signature);
  assert.deepEqual(bounds(net, 4), { outputs: 1, cone: 1, network: 1, support: 2, bound: 1 });
});

test('the bounds: a cone\'s support, and the network\'s pins, each the optimum where it is tight', () => {
  // 7-input parity in 4-LUTs: two LUTs (4 inputs, then 3 more), the cone bound ceil(6/3)
  const par = readLuts(blif(names('x', 7), ['p'], chain(names('x', 7), 'p', XOR)));
  assert.deepEqual(bounds(par, 4), { outputs: 1, cone: 2, network: 2, support: 7, bound: 2 });
  // two 3-input ANDs on disjoint inputs in 2-LUTs: four LUTs; only the network bound sees it (ceil((6-2)/1))
  const ins = names('a', 3).concat(names('b', 3));
  const two = readLuts(blif(ins, ['y', 'z'], chain(names('a', 3), 'y', AND) + chain(names('b', 3), 'z', AND)));
  assert.deepEqual(bounds(two, 2), { outputs: 2, cone: 2, network: 4, support: 6, bound: 4 });
});

test('past 16 inputs the vectors are random: what they cannot prove is left out, the bound only lower', () => {
  const ins = names('x', 20);
  const xor = readLuts(blif(ins, ['p'], chain(ins, 'p', XOR)));
  assert.equal(facts(xor)[0].support.size, 20);
  assert.equal(bounds(xor, 6).bound, 4);   // (ceil(19/5); the optimum is 4 too)
  // a 20-input AND is 1 on one vector in a million: it looks constant, and counts nothing
  const and = readLuts(blif(ins, ['y'], chain(ins, 'y', AND)));
  assert.equal(facts(and)[0].trivial, true);
  assert.equal(bounds(and, 6).bound, 0);
});
