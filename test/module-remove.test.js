// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// One Remove for a module (#7625, core/module-remove.js): a Library module's uses on the bench (a device's top, its listing,
// a chip), named in the warning with its instances in other modules; removed at one place, or everywhere. A missing module's
// references (#7940), a bench module's warning (#7942), a module renamed in a circuit (#7941).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { benchUses, leavingUses, missingRemovedLine, moduleRemovalUses, removeMissing, useWords, usesWarning, removeUses, useRemovedLine } from '../core/module-remove.js';
import { renameModuleInCircuit } from '../core/rename.js';
import { listModule, placeModule } from '../core/module-drop.js';
import { modulePart } from '../core/circuit-modules.js';
import { setModuleParts } from '../core/circuit-parts.js';
import { normalizeCircuit } from '../core/circuit.js';

// uart-avr's bench (fpga: its top uart; uno) with bool listed in uno and fpga, a chip of bool (U1) and of uart (U2)
function bench() {
  setModuleParts([modulePart({ name: 'bool', ports: [{ name: 'a', dir: 'in', width: 1 }, { name: 'y', dir: 'out', width: 1 }] }, 'lib/bool.vhd').def,
    modulePart({ name: 'uart', ports: [{ name: 'a', dir: 'in', width: 1 }, { name: 'y', dir: 'out', width: 1 }] }, 'fpga/uart.vhd').def]);
  let m = normalizeCircuit(JSON.parse(fs.readFileSync(new URL('../examples/uart-avr/bench/bench.circ.json', import.meta.url), 'utf8')));
  m = listModule(m, 'fpga', 'bool').model;
  m = listModule(m, 'uno', 'bool', { drawn: true }).model;
  m = placeModule(m, 'bool').model;
  return m;
}
const kinds = (us) => us.map((u) => `${u.kind}:${u.place}`);

test('#7625 benchUses: a device\'s top, its listings, a chip, in the bench\'s order; a single device\'s top the project\'s; none', () => {
  const m = bench();
  assert.deepEqual(kinds(benchUses(m, 'BOOL')), ['listed:uno', 'listed:fpga', 'chip:U1']);
  assert.deepEqual(kinds(benchUses(m, 'uart')), ['top:fpga']);
  // (a single device project: its top the project's, no part of it; one its part has too not twice)
  assert.deepEqual(benchUses(m, 'bool', { single: { id: 'xc3s250e', top: 'Bool' } })[0], { kind: 'top', place: 'xc3s250e', part: null });
  assert.deepEqual(kinds(benchUses(m, 'uart', { single: { id: 'fpga', top: 'uart' } })), ['top:fpga']);
  assert.deepEqual(benchUses(m, 'nothere'), []);
  assert.deepEqual(benchUses(null, 'bool'), []);
});

test('#7625 the warning: every use named once (moduleUses\' and the listings), its count; a use\'s words; none: no warning', () => {
  const m = bench();
  const uses = moduleRemovalUses('bool', [{ in: 'xc3s250e', instance: null, top: true }, { in: 'F2', instance: null, top: true },
    { in: 'bench.circ.json', instance: 'U1' }, { in: 'traffic', instance: 'u7' }], m);
  assert.deepEqual(kinds(uses), ['top:xc3s250e', 'top:F2', 'chip:U1', 'instance:u7', 'listed:uno', 'listed:fpga']);
  assert.equal(usesWarning('bool', uses), 'bool is used 6 times: as xc3s250e\'s top, as F2\'s top, as U1 on the bench, as u7 in traffic, listed in uno, listed in fpga.');
  assert.equal(usesWarning('bool', [{ kind: 'chip', place: 'U3', in: 'sub/c.circ.json' }]), 'bool is used 1 time: as U3 in sub/c.circ.json.');
  assert.equal(usesWarning('bool', []), '');
  assert.equal(useWords({ kind: 'chip', place: 'U2' }), 'as U2 on the bench');
});

test('#7625 removeUses at a place: a device\'s listing dropped, the others kept; a chip deleted; a top unset; no use there refused', () => {
  const m = bench();
  const a = removeUses(m, 'bool', 'fpga');
  assert.ok(!a.error, a.error);
  assert.deepEqual(kinds(a.removed), ['listed:fpga']);
  assert.equal(a.model.parts.find((p) => p.label === 'fpga').modules, undefined);
  assert.deepEqual(kinds(benchUses(a.model, 'bool')), ['listed:uno', 'chip:U1']);
  assert.equal(useRemovedLine('bool', a.removed[0]), 'fpga no longer lists bool.');
  const c = removeUses(m, 'bool', 'u1');
  assert.ok(!c.model.parts.some((p) => p.id === 'U1'));
  assert.deepEqual(kinds(benchUses(c.model, 'bool')), ['listed:uno', 'listed:fpga']);
  assert.equal(useRemovedLine('bool', c.removed[0]), 'U1 (bool) deleted from the bench.');
  const t = removeUses(m, 'uart', 'fpga');
  assert.equal(t.model.parts.find((p) => p.label === 'fpga').module, undefined);
  assert.equal(t.projectTop, false);
  assert.equal(useRemovedLine('uart', t.removed[0]), 'uart is no longer fpga\'s top module: fpga has none.');
  assert.deepEqual(removeUses(m, 'bool', 'nowhere'), { error: 'bool is not used at nowhere: neither its top, nor listed there, nor a chip of it' });
  // (a single device's top: the project's, said to the caller, the bench unchanged)
  const s = removeUses(m, 'other', 'xc3s250e', { single: { id: 'xc3s250e', top: 'other' } });
  assert.deepEqual([s.model, s.projectTop], [null, true]);
});

test('#7625 removeUses everywhere: every listing, chip and top; the bench as it was when none; the input left as it was', () => {
  const m = bench(), before = JSON.stringify(m);
  const r = removeUses(m, 'bool');
  assert.deepEqual(kinds(r.removed), ['listed:uno', 'listed:fpga', 'chip:U1']);
  assert.deepEqual(benchUses(r.model, 'bool'), []);
  assert.equal(r.model.parts.find((p) => p.label === 'fpga').module, 'uart');
  assert.equal(JSON.stringify(m), before);
  assert.deepEqual(removeUses(m, 'nothere'), { model: null, removed: [], projectTop: false });
});

test('#7940 removeMissing: a missing module\'s references at a place or everywhere, as removeUses\'s; none refused; its line', () => {
  const m = bench();
  const c = removeMissing(m, 'bool', 'U1');
  assert.deepEqual(kinds(c.removed), ['chip:U1']);
  const all = removeMissing(m, 'BOOL');
  assert.deepEqual(kinds(all.removed), ['listed:uno', 'listed:fpga', 'chip:U1']);
  assert.deepEqual(removeMissing(m, 'nothere'), { error: 'nothere is not used on the bench: nothing to remove (an instance of it in another module is that module\'s code)' });
  assert.deepEqual(removeMissing(m, 'bool', 'nowhere'), { error: 'bool is not used at nowhere: neither its top, nor listed there, nor a chip of it' });
  assert.deepEqual(removeMissing(null, 'bool').error, 'bool is not used on the bench: nothing to remove (an instance of it in another module is that module\'s code)');
  assert.equal(missingRemovedLine('aaa'), 'aaa removed from the project: its source is missing, no file to delete.');
});

test('#7942 leavingUses: a Library module\'s every use; a bench module\'s only when it has chips (then all); a device\'s none', () => {
  const m = bench(), inst = [{ in: 'traffic', instance: 'u7' }];
  assert.deepEqual(kinds(leavingUses('lib/bool.vhd', inst, m)), ['instance:u7', 'listed:uno', 'listed:fpga', 'chip:U1']);
  assert.deepEqual(kinds(leavingUses('src/bool.sch.json', inst, m)), ['instance:u7', 'listed:uno', 'listed:fpga', 'chip:U1']);
  assert.deepEqual(leavingUses('src/other.vhd', [{ in: 'traffic', instance: 'u8' }], m), []);
});

test('#7941 renameModuleInCircuit: its chips, its devices\' tops and listings renamed; another module\'s kept; none: unchanged', () => {
  const m = JSON.parse(JSON.stringify(bench()));
  assert.equal(renameModuleInCircuit(m, 'BOOL', 'bool2'), true);
  assert.deepEqual(kinds(benchUses(m, 'bool2')), ['listed:uno', 'listed:fpga', 'chip:U1']);
  assert.deepEqual(benchUses(m, 'bool'), []);
  assert.equal(renameModuleInCircuit(m, 'uart', 'uart2'), true);
  assert.deepEqual(kinds(benchUses(m, 'uart2')), ['top:fpga']);
  assert.equal(renameModuleInCircuit(m, 'nothere', 'x'), false);
});

// #7958 regression: a single device with no folder of its own (a bench holding no device's, its id null) names no top use
test('#7958 benchUses: a single device of no id gives no top use ("as null\'s top" before); one of an id still does', () => {
  assert.deepEqual(benchUses({ parts: [] }, 'lights', { single: { id: null, top: 'lights' } }), []);
  assert.deepEqual(benchUses({ parts: [] }, 'lights', { single: { id: 'basys2', top: 'lights' } }), [{ kind: 'top', place: 'basys2', part: null }]);
  assert.deepEqual(moduleRemovalUses('lights', [], { parts: [] }, { single: { id: null, top: 'lights' } }), []);
});
