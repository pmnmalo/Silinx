// A multi-device project starts on a bench (#6328's third step, core/bench-doc.js newSystemFiles, core/circuit-cables.js
// placeBoard): its files, its bench alone (#6477: no System document, its System its bench's, its one node the bench), the
// bench empty; a board placed on it, its node added to the
// System (a microcontroller's with its UART, an FPGA's), the part labelled with it; a board already a node's, nothing; a
// label of the part's own its node's id when free; the ids not taken twice; a part that is no board, nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newSystemFiles, readBenchModel, BENCH_PATH } from '../core/bench-doc.js';
import { placeBoard } from '../core/circuit-cables.js';
import { addNode, freeId } from '../core/bench-edit.js';
import { partDef } from '../core/circuit-parts.js';
import { normalizeCircuit } from '../core/circuit.js';
import { checkSystem } from '../core/bench-check.js';
import { checkCircuit } from '../core/circuit-check.js';

const ctx = { defOf: partDef, addNode, freeId };
const start = () => { const [b] = newSystemFiles('lab'); return { sys: readBenchModel(b.text, { path: b.path }).system, m: normalizeCircuit(JSON.parse(b.text)) }; };

test('#6328 #6477 a new multi-device project\'s files: its bench alone, its System\'s one node; the bench empty; no problem', () => {
  const f = newSystemFiles('lab', 'verilog');
  assert.deepEqual(f.map((x) => x.path), [BENCH_PATH]);
  const { system, error } = readBenchModel(f[0].text, { path: f[0].path });
  assert.equal(error, undefined);
  assert.deepEqual(system.nodes.map((n) => [n.id, n.kind, n.circuit, n.bench]), [['bench', 'circuit', 'bench.circ.json', true]]);
  assert.deepEqual(system.links, []);
  // (no System document alone any more, #7735: the `bench: false` of before, a processor board's project's first step, ignored)
  assert.deepEqual(newSystemFiles('lab', 'vhdl', { bench: false }).map((x) => x.path), [BENCH_PATH]);
  const m = normalizeCircuit(JSON.parse(f[0].text));
  assert.deepEqual([m.name, m.lang, m.parts, m.wires], ['bench', 'verilog', [], []]);
  assert.deepEqual(checkSystem(system, { circuits: { [BENCH_PATH]: m } }), []);
  assert.deepEqual(checkCircuit(m), []);
});

test('#6328 a board placed on the bench: its node added, the part labelled; twice, a free id; an FPGA board\'s', () => {
  let { sys, m } = start();
  m = { ...m, parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0 }, { id: 'A2', type: 'arduino-uno', x: 40, y: 0 }, { id: 'B1', type: 'fpga-basys2', x: 0, y: 40 }, { id: 'L1', type: 'led', x: 0, y: 80 }] };
  const r1 = placeBoard(m, sys, 'A1', ctx);
  assert.equal(r1.id, 'uno');
  assert.deepEqual(r1.model.parts.find((p) => p.id === 'A1').label, 'uno');
  const n = r1.system.nodes.find((x) => x.id === 'uno');
  assert.deepEqual([n.kind, n.board, n.interfaces.map((i) => `${i.name} ${i.kind} ${i.baud} ${i.frame}`)], ['mcu', 'arduino-uno', ['Serial uart 9600 8N1']]);
  // (again: nothing, the part its node's)
  assert.equal(placeBoard(r1.model, r1.system, 'A1', ctx), null);
  const r2 = placeBoard(r1.model, r1.system, 'A2', ctx);
  assert.equal(r2.id, 'uno2');
  const r3 = placeBoard(r2.model, r2.system, 'B1', ctx);
  assert.deepEqual([r3.id, r3.system.nodes.find((x) => x.id === 'fpga').board], ['fpga', 'basys2']);
  assert.deepEqual(r3.system.nodes.map((x) => [x.id, x.x]), [['bench', 0], ['uno', 300], ['uno2', 600], ['fpga', 900]]);
  // (no board: nothing; no part: nothing)
  assert.equal(placeBoard(r3.model, r3.system, 'L1', ctx), null);
  assert.equal(placeBoard(r3.model, r3.system, 'X9', ctx), null);
  // (its label its id when free; a label of a node on another board: a new node)
  const own = placeBoard({ ...m, parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'left' }] }, sys, 'A1', ctx);
  assert.equal(own.id, 'left');
  const other = placeBoard({ ...m, parts: [{ id: 'B9', type: 'fpga-basys2', x: 0, y: 0, label: 'uno' }] }, r1.system, 'B9', ctx);
  assert.deepEqual([other.id, other.model.parts[0].label], ['fpga', 'fpga']);
});
