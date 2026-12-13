// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project's System document migrated onto its bench (#6477, core/bench-migrate.js): every example with a System
// document, migrated, read from its bench alone (core/project-bench-model.js), has the System its document had (the reference),
// its FPGA nodes' interfaces on their board's pins giving back their ports through their constraints, its links its
// document's and its bench's cables; a board with no bench part refused, the project kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrateToBench, interfacePins, benchOnly } from '../core/bench-migrate.js';
import { projectBenchModel } from '../core/project-bench-model.js';
import { withNodePins } from '../core/bench-constraints.js';
import { withCableLinks } from '../core/circuit-cables.js';
import { isNodePart, NODE_PROPS, writeSystem } from '../core/bench-doc.js';
import { partDef } from '../core/circuit-parts.js';
import { normalizeCircuit } from '../core/circuit.js';
import { isSystemProject } from '../core/project-kind.js';
import { withBenchDevices } from '../core/bench-shape.js';

const EX = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'examples');
const read = (name) => {
  const dir = path.join(EX, name), pj = JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8'));
  const files = fs.readdirSync(dir, { recursive: true }).map((f) => String(f).split(path.sep).join('/')).filter((f) => fs.statSync(path.join(dir, f)).isFile());
  const texts = Object.fromEntries(files.filter((f) => /\.(json|ucf|xdc|pcf|lpf|cst)$/.test(f)).map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));
  // (its silinx.json read with its bench's devices, as the stores read it, #7925)
  return { pj: withBenchDevices(pj, texts['bench.circ.json'] ?? texts['bench/bench.circ.json'] ?? null), files, texts };
};
// a System as its run takes it: each FPGA node's pins and interfaces' ports from its constraints, its bench's cables
// among its links; but its nodes' places and their order
const asRun = (model, texts) => {
  const s = withNodePins(model, texts).system;
  const circuits = Object.fromEntries(s.nodes.filter((n) => n.circuit && texts[n.circuit]).map((n) => [n.id, normalizeCircuit(JSON.parse(texts[n.circuit]))]));
  const run = withCableLinks(s, circuits, { isBoard: (t) => isNodePart(partDef(t)) });
  return { nodes: run.nodes.map(({ x, y, ...n }) => n).sort((a, b) => (a.id < b.id ? -1 : 1)), links: run.links.map((l) => JSON.stringify(l)).sort() };
};

// an example's System as a System document of before #6477: its FPGA nodes' interfaces on their ports, no pins; its board
// parts without their node settings, its bench without its System's name
function asDocument(pj, files, texts) {
  const sys = projectBenchModel(pj, { files, texts });
  const ported = withNodePins(sys.model, texts).system;
  const nodes = ported.nodes.map(({ pins, bench, ...n }) => n);   // (its bench a circuit node, as the documents had it)
  const doc = `${pj.name ?? 'example'}.sys.json`.replace(/\W(?=.*\.sys\.json$)/g, '_');
  const bench = JSON.parse(texts[sys.system]);
  const keys = new Set(Object.values(NODE_PROPS).flat());
  bench.parts = bench.parts.map((p) => Object.fromEntries(Object.entries(p).filter(([k]) => !keys.has(k))));
  delete bench.system;
  return { doc, files: [...files, doc], texts: { ...texts, [doc]: writeSystem({ ...sys.model, nodes, links: sys.model.links }), [sys.system]: JSON.stringify(bench) }, was: sys };
}

test('#6477 every System example bench-only; its System made a document of before and migrated again: the System its run takes', () => {
  let n = 0;
  for (const name of fs.readdirSync(EX).sort()) {
    const { pj, files, texts } = read(name);
    if (!benchOnly(files)) { assert.ok(!files.some((f) => f.endsWith('.sys.json')), `${name}: a System document left`); continue; }
    if (!isSystemProject(pj)) continue;   // (a Circuit example's bench, #7044: a circuit, no System; one FPGA's, adc-pmod's, #7925)
    const old = asDocument(pj, files, texts);
    const r = migrateToBench(old.files, old.texts);
    assert.ok(r && !r.error, `${name}: ${r?.error}`);
    const texts2 = { ...old.texts, ...Object.fromEntries(r.writes.map((w) => [w.path, w.text])) };
    for (const f of r.removes) delete texts2[f];
    const now = projectBenchModel(pj, { files, texts: texts2 });
    assert.ok(now.model, `${name}: ${now.error}`);
    assert.deepEqual(asRun(now.model, texts2), asRun(old.was.model, texts), name);
    n++;
  }
  assert.ok(n >= 33, `${n} examples`);
});

test('#6477 an FPGA node\'s interfaces on its board\'s pins: each port on a connector\'s pin named by it; any other kept', () => {
  const n = { id: 'fpga', board: 'basys2', interfaces: [{ name: 'uart', kind: 'uart', tx: 'tx', rx: 'rx' }, { name: 'bus', kind: 'i2c', scl: 'scl', sda: 'sda' }, { name: 'leds', kind: 'gpio', pins: ['led<0>'], dir: 'out' }] };
  assert.deepEqual(interfacePins(n, { tx: 'A3', rx: 'J3', scl: 'B2', 'led<0>': 'M5' }), [{ name: 'uart', kind: 'uart', tx: 'JA2', rx: 'JA3' }, { name: 'bus', kind: 'i2c', scl: 'JA1', sda: 'sda' },
    { name: 'leds', kind: 'gpio', pins: ['led<0>'], dir: 'out' }]);
});

test('#6477 refused and kept: a board with no bench part, a bench elsewhere, a circuit of no board, a document that cannot be read; nothing to do with no document', () => {
  const doc = (nodes) => ({ 'a.sys.json': JSON.stringify({ format: 'silinx-system', version: 2, name: 'a', nodes, links: [] }) });
  assert.deepEqual(migrateToBench(['a.sys.json'], doc([{ id: 'f', kind: 'fpga', board: 'old-board', module: 'top', interfaces: [] }])),
    { error: 'a.sys.json: f: its board old-board has no part to place on the bench: kept as it is' });
  assert.deepEqual(migrateToBench(['a.sys.json'], { 'a.sys.json': 'nope' }).error.startsWith('a.sys.json: not a System document'), true);
  // (a bench elsewhere, src/bench.circ.json: its System not found there once written, kept as it is)
  const at = { ...doc([{ id: 'uno', kind: 'mcu', board: 'arduino-uno', interfaces: [] }, { id: 'bench', kind: 'circuit', circuit: 'src/bench.circ.json', interfaces: [] }]),
    'src/bench.circ.json': JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'uno' }], wires: [] }) };
  assert.deepEqual(migrateToBench(['a.sys.json', 'src/bench.circ.json'], at), { error: 'a.sys.json: its bench src/bench.circ.json is not a multi-device project\'s (bench.circ.json): kept as it is' });
  // (a circuit of no board, left out of a bench: its System would lose it, kept as it is)
  const lone = { ...doc([{ id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud: 9600, frame: '8N1' }] }, { id: 'bench', kind: 'circuit', circuit: 'src/temp.circ.json', interfaces: [] }]),
    'src/temp.circ.json': JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'temp', parts: [{ id: 'U1', type: 'lm75', x: 0, y: 0 }], wires: [] }) };
  assert.deepEqual(migrateToBench(['a.sys.json', 'src/temp.circ.json'], lone), { error: 'a.sys.json: bench: a circuit of no board, not on the bench (src/temp.circ.json): kept as it is' });
  assert.equal(migrateToBench(['bench.circ.json'], {}), null);
  assert.deepEqual([benchOnly(['bench.circ.json']), benchOnly(['a.sys.json', 'bench.circ.json']), benchOnly(['shield/shield.circ.json']), benchOnly(['x.vhd'])], [true, false, true, false]);
});

// #6767..#6780 (the nightly's #6052): the migration on opening reads every constraints format, the GateMate's .ccf too
// (its FPGA node's pins, through which its interfaces are found again on its board's)
test('a multi-device project migrated on opening: its nodes\' constraints read in every format, the GateMate\'s .ccf among them', async () => {
  const { migrateOnOpen } = await import('../server/bench-migrate.js');
  const { asSystemProject } = await import('../core/project-kind.js');
  const files = ['g.sys.json', 'a/top.ucf', 'b/top.xdc', 'c/top.pcf', 'd/top.lpf', 'e/top.cst', 'f/top.qsf', 'h/top.ccf', 'h/top.vhd'], read = [];
  const P = {
    readProject: async () => ({ ...asSystemProject({ name: 'g' }), profile: 'system' }),   // (a System of before: its description says what it is, #7925 A3)
    fileTree: async () => files,
    readFile: async (name, f) => { read.push(f); return ''; },
  };
  const r = await migrateOnOpen(P, 'g');
  assert.ok(r?.refused, 'a document that cannot be read: refused, nothing written');
  assert.deepEqual(read.sort(), files.filter((f) => !f.endsWith('.vhd')).sort());
});
