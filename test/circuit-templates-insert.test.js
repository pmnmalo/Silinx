// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Circuit editor's Templates (#7056, core/circuit-templates.js insertTemplate): every template inserted into a new
// circuit (a breadboard and its supply) and into one holding an assembly already: its parts and wires below what the
// circuit holds, each a new id, a label taken left out, its parameters followed; checked with no errors nor warnings (but
// io's own: its switches and LEDs wait for the chips); an
// empty circuit's where the template draws it; a template not known refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { insertTemplate, circuitTemplate, CIRCUIT_TEMPLATES } from '../core/circuit-templates.js';
import { newCircuit, normalizeCircuit } from '../core/circuit.js';
import { checkCircuit } from '../core/circuit-check.js';
import { partPins, partHoles } from '../core/circuit-parts.js';

// a circuit's lowest and highest rows (its parts' pins and holes, its wires' points)
const rows = (m, ids = null) => {
  const ps = m.parts.filter((p) => !ids || ids.includes(p.id));
  const ys = [...ps.flatMap((p) => [...partPins(p), ...partHoles(p), { y: p.y }]).map((q) => q.y), ...(ids ? [] : m.wires.flatMap((w) => w.points.map((q) => q[1])))];
  return [Math.min(...ys), Math.max(...ys)];
};

test('#7056 every template inserted into a new circuit and into one with an assembly: below it, new ids, no warnings', () => {
  assert.deepEqual(CIRCUIT_TEMPLATES.map((t) => t.id), ['boards', 'io', 'seg7', 'counter', 'adder', 'gates', 'comparator', 'decoder', 'shift', 'flipflop']);
  for (const t of CIRCUIT_TEMPLATES) {
    for (const start of [newCircuit('c', 'vhdl'), circuitTemplate('adder', {}, { name: 'c' })]) {
      const was = normalizeCircuit(start), r = insertTemplate(was, t.id, {});
      assert.equal(r.error, undefined, t.id);
      const made = circuitTemplate(t.id, Object.fromEntries((t.params ?? []).map((x) => [x.key, x.def])));
      assert.equal(r.ids.length, made.parts.length, t.id);
      assert.equal(r.model.parts.length, was.parts.length + made.parts.length, t.id);
      assert.equal(r.model.wires.length, was.wires.length + made.wires.length, t.id);
      assert.equal(new Set(r.model.parts.map((p) => p.id)).size, r.model.parts.length, `${t.id}: every id its own`);
      assert.ok(rows(r.model, r.ids)[0] > rows(was)[1], `${t.id}: below what the circuit holds`);
      // (no warning of its own: the template's alone, those of what it holds (io's switches and LEDs wait for the chips))
      const said = (m) => checkCircuit(m).map((d) => `${d.severity}: ${d.message.replace(/^\S+ /, '')}`).sort();
      assert.deepEqual(said(r.model), [...said(was), ...said(made)].sort(), t.id);
      assert.ok(t.id === 'io' || !said(r.model).length, t.id);
      assert.equal(r.line, `${t.label}: ${made.parts.length} part(s) and ${made.wires.length} wire(s) added (${r.ids.join(', ')})`);
    }
  }
});

test('#7056 its parameters, its labels, an empty circuit, a template not known', () => {
  const r = insertTemplate(newCircuit('c', 'vhdl'), 'boards', { n: 2, size: 'full' });
  assert.deepEqual(r.model.parts.filter((p) => /^breadboard/.test(p.type)).map((p) => p.type), ['breadboard-half', 'breadboard-full', 'breadboard-full']);
  // (a label another part has: left out, the ports named by its id)
  const io = insertTemplate(circuitTemplate('io', { n: 2, m: 1 }, { name: 'c' }), 'io', { n: 2, m: 1 });
  assert.deepEqual(io.model.parts.filter((p) => p.type === 'logic-switch').map((p) => p.label ?? null), ['sw[0]', 'sw[1]', null, null]);
  // (an empty circuit: where the template draws it)
  const e = insertTemplate(normalizeCircuit({ name: 'c', lang: 'vhdl', parts: [], wires: [] }), 'seg7', {});
  assert.deepEqual(e.model.parts.map((p) => [p.type, p.x, p.y]), circuitTemplate('seg7', {}).parts.map((p) => [p.type, p.x, p.y]));
  assert.deepEqual(insertTemplate(newCircuit('c', 'vhdl'), 'nope', {}), { error: 'template: one of boards, io, seg7, counter, adder, gates, comparator, decoder, shift, flipflop' });
});
