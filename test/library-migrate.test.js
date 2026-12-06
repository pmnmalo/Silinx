// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project of before's listed modules moved into its Library (#7428, core/library-migrate.js): a module a device lists
// from the root's src/ or another device's folder moves into lib/, its drawing's HDL file with it and its link followed;
// one in the device's own folder, one lib/ has already, or one with no file stays; the console's line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { libraryPlan, libraryLines } from '../core/library-migrate.js';

const bench = (parts) => JSON.stringify({ format: 'silinx-circuit', parts });
const FSM = JSON.stringify({ name: 'traffic', generatedFile: 'src/traffic.vhd', states: [] }, null, 2);

test('#7428 a listed drawing from src/ into lib/, its HDL file with it, its link followed; HDL alone too; its own and the Library\'s stay', () => {
  const files = ['bench.circ.json', 'src/traffic.fsm.json', 'src/traffic.vhd', 'fpga/debounce.vhd', 'uno/blink.fsm.json', 'lib/shared.vhd', 'src/top.vhd'];
  const b = bench([{ id: 'U1', label: 'uno', modules: ['traffic', 'blink', 'shared', 'gone'] }, { id: 'F1', label: 'other', modules: ['debounce', 'Traffic'] }]);
  const p = libraryPlan(b, files, { 'src/traffic.fsm.json': FSM });
  assert.deepEqual(p.moves, [
    { from: 'src/traffic.fsm.json', to: 'lib/traffic.fsm.json' }, { from: 'src/traffic.vhd', to: 'lib/traffic.vhd' },
    { from: 'fpga/debounce.vhd', to: 'lib/debounce.vhd' }]);
  assert.deepEqual(p.writes, [{ path: 'lib/traffic.fsm.json', text: JSON.stringify({ name: 'traffic', generatedFile: 'lib/traffic.vhd', states: [] }, null, 2) }]);
  assert.deepEqual(p.moved, ['traffic', 'debounce']);
  assert.equal(libraryLines('p', p), 'Project "p": the modules its devices list moved into its Library, lib/ (traffic, debounce), its version before kept.');
});

test('#7428 nothing listed, or all in lib/ or the device\'s own: no plan; a bench that does not read: none', () => {
  assert.equal(libraryPlan(bench([{ id: 'U1', label: 'uno' }]), ['src/a.vhd']), null);
  assert.equal(libraryPlan(bench([{ id: 'U1', label: 'uno', modules: ['a', 'b'] }]), ['lib/a.vhd', 'uno/b.fsm.json']), null);
  assert.equal(libraryPlan('{', ['src/a.vhd']), null);
  assert.equal(libraryPlan(bench([{ id: 'U1', label: 'uno', modules: ['nothere'] }]), ['src/a.vhd']), null);
});

test('#7428 a name lib/ has already: the Library\'s, the copy elsewhere stays; the others move, once each whatever their case', () => {
  const p = libraryPlan(bench([{ id: 'U1', label: 'uno', modules: ['a', 'b', 'B'] }]), ['src/a.vhd', 'lib/a.fsm.json', 'src/a.fsm.json', 'src/b.vhd']);
  assert.deepEqual([p.moves, p.moved], [[{ from: 'src/b.vhd', to: 'lib/b.vhd' }], ['b']]);
  assert.equal(libraryLines('p', p), 'Project "p": the modules its devices list moved into its Library, lib/ (b), its version before kept.');
});
