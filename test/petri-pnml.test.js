// A PNML file made a Petri net (#8613: core/petri-pnml.js, out of web/js/petri-toolbar.js's Import PNML): lock-fpga's alarm
// net round-tripped through PNML keeps its places, transitions, arcs and tokens, the current net's name, language and
// generated file; a file of another kind and a DTD refused, said as the editor says them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { normalizePetri, toPnml } from '../core/petri.js';
import { pnmlNet } from '../core/petri-pnml.js';

const alarm = normalizePetri(JSON.parse(fs.readFileSync(new URL('../examples/lock-fpga/src/alarm.pn.json', import.meta.url), 'utf8')));
const bytes = (s) => new TextEncoder().encode(s);
const shape = (n) => ({ places: n.places.map((p) => [p.name, p.tokens, p.capacity]), transitions: n.transitions.map((t) => t.name), arcs: n.arcs.length });

test('#8613 PNML in: the net of the file, the current one\'s name, language and generated file kept', () => {
  const current = { ...normalizePetri({ name: 'other' }), lang: 'verilog', generatedFile: 'src/other.v' };
  const n = pnmlNet('alarm.pnml', bytes(toPnml(alarm)), current);
  assert.deepEqual(shape(n), shape(alarm));
  assert.equal(n.name, 'other');
  assert.equal(n.lang, 'verilog');
  assert.equal(n.generatedFile, 'src/other.v');
  // (an .xml too; a name with spaces only said)
  assert.deepEqual(shape(pnmlNet('my net.xml', bytes(toPnml(alarm)), current)), shape(alarm));
});

test('#8613 PNML in refused: another kind of file, a DTD, said with PNML:', () => {
  const current = normalizePetri({ name: 'n' });
  assert.throws(() => pnmlNet('net.txt', bytes(toPnml(alarm)), current), { message: 'PNML: net.txt: not a PNML file (.pnml or .xml)' });
  assert.throws(() => pnmlNet('evil.pnml', bytes('<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "b">]><pnml/>'), current),
    { message: 'PNML: evil.pnml: XML with a DTD (<!DOCTYPE>): external entities and entity expansion are not accepted' });
  // (XML with no net in it: an empty net, as fromPnml reads it)
  assert.deepEqual(shape(pnmlNet('empty.pnml', bytes('<pnml/>'), current)), { places: [], transitions: [], arcs: 0 });
});
