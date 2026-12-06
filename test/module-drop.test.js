// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A module dropped from the Design pane's Modules (#7198, core/module-drop.js): a chip of it on the bench, under everything on
// it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeModule, belowAll } from '../core/module-drop.js';
import { modulePart } from '../core/circuit-modules.js';
import { setModuleParts, partPins } from '../core/circuit-parts.js';
import { normalizeCircuit, newCircuit } from '../core/circuit.js';

test('#7198 placeModule: a chip of the module under everything on the circuit, at its left edge; on an empty one at 0, 0', () => {
  setModuleParts([modulePart({ name: 'g', ports: [{ name: 'a', dir: 'in', width: 1 }, { name: 'y', dir: 'out', width: 1 }] }, 'src/g.vhd').def]);
  const m = newCircuit('bench');
  const ys = m.parts.flatMap((p) => partPins(p).map((q) => q.y));
  const r = placeModule(m, 'G');
  assert.ok(!r.error, r.error);
  const chip = r.model.parts.find((p) => p.type === 'module:g');
  assert.equal(chip.id, 'U1');
  assert.ok(chip.y > Math.max(...ys), 'under the breadboard');
  assert.deepEqual(belowAll(normalizeCircuit({ name: 'e', parts: [], wires: [] })), [0, 0]);
  assert.ok(placeModule(m, 'nothere').error);
});

test('#7197 #7413 listModule: the module in an FPGA\'s Modules, once; a microcontroller\'s a drawn module only; no such device', async () => {
  const fs = await import('node:fs');
  const { listModule } = await import('../core/module-drop.js');
  const m = normalizeCircuit(JSON.parse(fs.readFileSync(new URL('../examples/uart-avr/bench/bench.circ.json', import.meta.url), 'utf8')));
  const r = listModule(m, 'fpga', 'extra');
  assert.equal(r.line, 'extra placed in fpga: its Modules now extra');
  assert.deepEqual(r.model.parts.find((p) => p.label === 'fpga').modules, ['extra']);
  assert.deepEqual(listModule(r.model, 'fpga', 'EXTRA'), { model: null, line: 'EXTRA is in fpga\'s Modules already' });
  assert.equal(listModule(r.model, 'fpga', 'other').line, 'other placed in fpga: its Modules now extra, other');
  // (a microcontroller's: a drawn module only, its code made for its pins, #7193, #7413; an HDL module refused)
  assert.deepEqual(listModule(m, 'uno', 'extra'), { error: 'extra: uno lists drawn modules only (their code made for its pins): an HDL module goes in an FPGA' });
  const u = listModule(m, 'uno', 'traffic', { drawn: true });
  assert.equal(u.line, 'traffic placed in uno: its Modules now traffic');
  assert.deepEqual(u.model.parts.find((p) => p.label === 'uno').modules, ['traffic']);
  assert.deepEqual(listModule(m, 'zz', 'extra'), { error: 'no device \'zz\' on the bench' });
  // (a module that is no Library module refused, #7428: a device lists the Library's alone)
  assert.deepEqual(listModule(m, 'fpga', 'extra', { library: false }), { error: 'extra: no Library module: a device lists those of the Library (lib/) alone; move its file into lib/ first' });
  assert.deepEqual(listModule(m, 'uno', 'traffic', { drawn: true, library: false }).error, 'traffic: no Library module: a device lists those of the Library (lib/) alone; move its file into lib/ first');
});
