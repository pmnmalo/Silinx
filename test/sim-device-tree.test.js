// The Simulation tab's tree with a test bench simulated (web/js/sim-device-tree.js, #11282): the simulated module's row in its
// test bench's place, its instances and processes under it, every other row kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instanceRows, withSimulated } from '../web/js/sim-device-tree.js';

const bench = (at, name) => ({ id: `sim-tb-${at}-${name}`, label: `${name} : fsm`, ico: 'sim', li: 'task-sim-bench', data: { 'data-bench': name }, children: [{ id: `sim-tb-${at}-${name}/uut : fsm`, label: 'uut : fsm', children: [] }] });
const device = (id, kids) => ({ id: `sim-n-${id}`, label: id, hier: true, children: [...kids, { id: `sim-node-${id}`, label: 'Simulate Device' }] });
const library = { id: 'sim-library', label: 'Library', hier: true, children: [bench('lib', 'tb')] };
const DEFS = [{ id: 'sim-system', label: 'P', raw: true, children: [{ id: 'sim-system-run', label: 'Simulate Bench' },
  device('uno', []), device('fa', [bench('fa', 'tb')]), device('fb', [bench('fb', 'tb'), bench('fb', 'tb2')]), bench('bench', 'tb'), library] }];
const lines = (defs, d = 0) => defs.flatMap((x) => [`${'  '.repeat(d)}${x.label}${x.open ? ' <' : ''}`, ...lines(x.children || [], d + 1)]);
const row = (at, name) => ({ id: `sim-tb-${at}-${name}`, label: name, ico: 'moduleTop', open: true, children: [] });
const ALL = ['P', '  Simulate Bench', '  uno', '    Simulate Device', '  fa', '    tb : fsm', '      uut : fsm', '    Simulate Device',
  '  fb', '    tb : fsm', '      uut : fsm', '    tb2 : fsm', '      uut : fsm', '    Simulate Device', '  tb : fsm', '    uut : fsm', '  Library', '    tb : fsm', '      uut : fsm'];
// the tree with the row at `i` the simulated one, its instances' row (none here) gone
const with_ = (i) => [...ALL.slice(0, i), `${ALL[i]} <`, ...ALL.slice(i + 2)];

test('#11282, #11308 the simulated test bench\'s row takes its own place among those of its name: a device\'s, the bench\'s, the Library\'s', () => {
  const kept = structuredClone(DEFS);
  assert.deepEqual(lines(DEFS), ALL);
  for (const [at, i] of [['fa', 5], ['fb', 9], ['bench', 14], ['lib', 17]]) assert.deepEqual(lines(withSimulated(DEFS, { row: row(at, 'tb'), under: `sim-n-${at}` })), with_(i), at);
  assert.deepEqual(DEFS, kept, 'the tree given is not changed');
  // (named and marked as it was: the module it tests after its name, a test bench's icon, its item's class and attributes)
  const r = withSimulated(DEFS, { row: row('bench', 'tb') })[0].children[4];
  assert.deepEqual([r.label, r.ico, r.li, r.data, r.open], ['tb : fsm', 'sim', 'task-sim-bench', { 'data-bench': 'tb' }, true]);
});

test('#11282 a module with no row: the first under its device\'s or the Library\'s; else under the project, after the devices and the bench\'s, before the Library', () => {
  assert.deepEqual(lines(withSimulated(DEFS, { row: row('fa', 'fsm'), under: 'sim-n-fa' })), [...ALL.slice(0, 5), '    fsm <', ...ALL.slice(5)]);
  assert.deepEqual(lines(withSimulated(DEFS, { row: row('lib', 'fsm'), under: 'sim-library' })), [...ALL.slice(0, 17), '    fsm <', ...ALL.slice(17)]);
  assert.deepEqual(lines(withSimulated(DEFS, { row: row('bench', 'fsm') })), [...ALL.slice(0, 16), '  fsm <', ...ALL.slice(16)]);
  // (a Library with no test bench has no row; a project with none: under it, its last)
  const none = [{ id: 'sim-project', label: 'P', children: [] }];
  assert.deepEqual(lines(withSimulated(none, { row: row('lib', 'fsm'), under: 'sim-library' })), ['P', '  fsm <']);
  assert.deepEqual(withSimulated([], { row: row('bench', 't') }), []);
});

test('#11282 the simulated row: its instances (inst : module), then its processes but the glue ones; what each does; their ids', () => {
  const uut = { name: 'uut', module: 'fsm', children: [], procs: [{ name: 'reg_p', kind: 'process', loc: { line: 7 } }] };
  const same = { name: 'clock', module: 'clock', children: [], procs: [] };
  const top = { name: 'tb', module: 'tb', children: [uut, same], procs: [{ name: 'g', kind: 'glue' }, { name: 'stim', kind: 'initial' }] };
  const ids = new Map(), r = instanceRows(top, { id: 'sim-tb-fa-tb', ids, of: (i, p) => ({ does: `${i.name}${p ? `/${p.name}` : ''}` }), top: { label: 'tb', ico: 'moduleTop' } });
  const flat = (x) => [[x.id, x.label, x.meta ?? null, x.ico, x.title ?? null, x.does], ...(x.children || []).flatMap(flat)];
  assert.deepEqual(flat(r), [['sim-tb-fa-tb', 'tb', null, 'moduleTop', null, 'tb'], ['sim-tb-fa-tb/uut', 'uut : fsm', null, 'module', null, 'uut'],
    ['sim-tb-fa-tb/uut#0', 'reg_p', null, 'process', 'process (line 7)', 'uut/reg_p'], ['sim-tb-fa-tb/clock', 'clock', null, 'module', null, 'clock'], ['sim-tb-fa-tb#0', 'stim', null, 'process', 'initial', 'tb/stim']]);
  assert.deepEqual([ids.get(top), ids.get(uut)], ['sim-tb-fa-tb', 'sim-tb-fa-tb/uut']);
});
