// A lone FPGA's models in its Try it (#8118): core/bench-models.js ownTrySystem, ownModelOf, ownRunModels, ownModelFile:
// its System for its Try it Properties (the models its project's tool makes), its chosen model kept in silinx.json by its
// node's id, the run's by its bench's label; a model its tool makes no more, its RTL; none for a bench of several devices.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MODEL_NAMES, modelRefusal, nodeModelFile, nodeModels, ownModelFile, ownModelOf, ownRunModels, ownTrySystem, withEmulateModels } from '../core/bench-models.js';
import { simModelsOf, toolOf } from '../core/tool-descriptors.js';

const S3E = { family: 'spartan3e', part: 'xc3s100e', package: 'cp132', speed: '-5' };
const PJ = { name: 'g', top: 'gates', board: 'basys2', device: S3E, constraints: 'basys2/constraints/top.ucf', files: [{ path: 'basys2/src/gates.vhd', role: 'design' }] };
const ALL = ['postsynth', 'posttrans', 'postmap', 'postpar'];

test('#8118 a lone FPGA\'s System for its Try it Properties: its one node, its tool\'s models; its model kept, taken away', () => {
  assert.deepEqual(simModelsOf(toolOf(S3E, true)), ALL);
  const own = ownTrySystem(PJ, ALL), n = own.nodes[0];
  assert.deepEqual([own.nodes.length, n.kind, n.module, nodeModels(n)], [1, 'fpga', 'gates', ALL]);
  assert.equal(ownModelOf(PJ, ALL), 'rtl');
  const pj = withEmulateModels(PJ, own, { [n.id]: 'postmap' });
  assert.deepEqual(pj.system, { emulate: { models: { [n.id]: 'postmap' } } });
  assert.equal(ownModelOf(pj, ALL), 'postmap');
  assert.equal(withEmulateModels(pj, own, { [n.id]: 'rtl' }).system, undefined);
  // (a model its tool makes no more, its device changed: its RTL)
  assert.equal(ownModelOf(pj, ['postsynth']), 'rtl');
  assert.equal(ownModelOf(pj, []), 'rtl');
  assert.equal(modelRefusal(ownTrySystem(PJ, ['postsynth']).nodes[0], 'postmap'), `${n.id}: no model 'postmap' (its board's toolchain makes rtl, postsynth)`);
});

test('#8118 a lone FPGA\'s run\'s models: by its bench\'s label, the one asked for before its properties\', none on its RTL', () => {
  const own = ownTrySystem(PJ, ALL), pj = withEmulateModels(PJ, own, { [own.nodes[0].id]: 'postpar' });
  const bench = { nodes: [{ id: 'bench', kind: 'circuit' }, { id: 'myboard', kind: 'fpga', module: 'gates' }] };
  assert.deepEqual(ownRunModels(pj, ALL, bench), { myboard: 'postpar' });
  assert.deepEqual(ownRunModels(pj, ALL, bench, 'postsynth'), { myboard: 'postsynth' });
  assert.deepEqual(ownRunModels(pj, ALL, bench, 'rtl'), {});
  assert.deepEqual(ownRunModels(PJ, ALL, bench), {});
  assert.deepEqual(ownRunModels(pj, ALL, { nodes: [] }), {});
});

test('#8118 no System of its own: a project with no device, a bench of several devices, none open', () => {
  assert.equal(ownTrySystem(null, ALL), null);
  assert.equal(ownTrySystem({ name: 'd', onBench: [] }, ALL), null);
  assert.equal(ownModelOf(null, ALL), 'rtl');
});

test('#8118 a model\'s file: the project\'s own build\'s, a node\'s under its folder; the board\'s with the design\'s generics first; none not made', () => {
  const rep = { simModels: { postsynth: { path: 'build/a.vhd', board: { path: 'build/a_board.vhd' } }, postmap: { path: 'build/m.vhd' } } };
  assert.deepEqual(['postsynth', 'postmap', 'postpar'].map((m) => ownModelFile(rep, m)), ['build/a_board.vhd', 'build/m.vhd', null]);
  assert.deepEqual(['postsynth', 'postpar'].map((m) => nodeModelFile(rep, 'f', m)), ['build/nodes/f/build/a_board.vhd', null]);
  assert.equal(ownModelFile(null, 'postmap'), null);
  assert.deepEqual(Object.keys(MODEL_NAMES), ['rtl', ...ALL]);
});
