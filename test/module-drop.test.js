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
