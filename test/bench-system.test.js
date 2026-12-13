// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The System made from its bench alone (#6431, core/bench-system.js): a board part's node settings as its properties,
// the circuit's normal form keeping them, the System derived from the bench, and a System document migrated onto it:
// every example's System as a document (its bench's, #6477), migrated then derived, gives back its System (the reference), but its diagram's
// places and the bench a System with none gets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBenchModel } from '../core/bench-doc.js';
import { benchOnly } from '../core/bench-migrate.js';
import { exampleFiles, exampleSystemText } from './example-system.mjs';
import { normalizeCircuit } from '../core/circuit.js';
import { partDef } from '../core/circuit-parts.js';
import { BOARD_PARTS } from '../core/circuit-boards.js';
import { withCableLinks } from '../core/circuit-cables.js';
import { benchModelOf, benchFromSystem, partNodeKind, partNodeProps, benchNodeId, isNodePart, INSTRUMENT_PARTS, NODE_PROPS } from '../core/bench-system.js';
import { isSystemProject } from '../core/project-kind.js';

const EXAMPLES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'examples');
const boardType = (b) => BOARD_PARTS.find((d) => d.board === b)?.type ?? null;
const opts = { defOf: partDef, boardType };
const circuit = (parts, more = {}) => normalizeCircuit({ name: 'bench', parts, wires: [], ...more });
// a System's nodes but their places, by id
const nodesOf = (s) => [...s.nodes].map(({ x, y, ...n }) => n).sort((a, b) => (a.id < b.id ? -1 : 1));

test('a board part is a node of its board\'s kind; an instrument part its own; any other part none', () => {
  assert.equal(partNodeKind({ type: 'arduino-uno' }, partDef('arduino-uno')), 'mcu');
  assert.equal(partNodeKind({ type: 'fpga-basys2' }, partDef('fpga-basys2')), 'fpga');
  assert.equal(partNodeKind({ type: INSTRUMENT_PARTS.terminal }, partDef(INSTRUMENT_PARTS.terminal)), 'terminal');
  assert.equal(partNodeKind({ type: INSTRUMENT_PARTS.broker }, partDef(INSTRUMENT_PARTS.broker)), 'broker');
  assert.deepEqual(['arduino-uno', 'fpga-basys2', 'terminal', 'mqtt-broker', 'led'].map((t) => isNodePart(partDef(t))), [true, true, true, true, false]);
  assert.equal(partNodeKind({ type: 'led' }, partDef('led')), null);
  assert.deepEqual(Object.keys(NODE_PROPS), ['fpga', 'mcu', 'terminal', 'broker']);
});

test('the circuit\'s normal form keeps a board part\'s node settings, normalized, and drops those of another kind', () => {
  const m = circuit([
    { id: 'F1', type: 'fpga-basys2', label: 'fpga', module: 'top', variant: 250, constraints: 'fpga/top.ucf', firmware: 'x.hex', psClocks: { cpu: '666666687', bogus: 1 },
      interfaces: [{ name: 'uart', kind: 'uart', tx: 'tx', rx: 'rx', baud: 9600, frame: '8N1', extra: 1 }] },
    { id: 'A1', type: 'arduino-uno', label: 'uno', firmware: 'uno/a.hex', module: 'no' },
    { id: 'D1', type: 'led', module: 'no', firmware: 'no' },
  ]);
  assert.deepEqual(m.parts[0], { id: 'F1', type: 'fpga-basys2', x: 0, y: 0, label: 'fpga', module: 'top', variant: '250', constraints: 'fpga/top.ucf',
    psClocks: { cpu: 666666687 }, interfaces: [{ name: 'uart', kind: 'uart', tx: 'tx', rx: 'rx', baud: 9600, frame: '8N1' }] });
  assert.deepEqual(m.parts[1], { id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'uno', firmware: 'uno/a.hex' });
  assert.deepEqual(m.parts[2], { id: 'D1', type: 'led', x: 0, y: 0, color: 'red' });
  // (a board part with no settings: none written)
  assert.deepEqual(partNodeProps({ id: 'A2', type: 'arduino-uno' }, partDef('arduino-uno')), {});
  // (a broker's MQTT links, an entry with no id or ends dropped)
  assert.deepEqual(partNodeProps({ type: 'mqtt-broker', links: [{ id: 'l1', a: 'p.mqtt', b: 'mb.mqtt' }, { id: 'l2', a: 'p' }, { a: 'p.mqtt', b: 'mb.mqtt' }] }, partDef('mqtt-broker')),
    { links: [{ id: 'l1', a: 'p.mqtt', b: 'mb.mqtt' }] });
  // (a bench's SPI clock kept; none or not positive, not written)
  assert.equal(circuit([], { spiHz: 250000 }).spiHz, 250000);
  assert.equal('spiHz' in circuit([], { spiHz: -1 }), false);
});

test('a bench\'s System: its boards and instruments, its own circuit node, its brokers\' links; its cables the run\'s links', () => {
  const m = circuit([
    { id: 'A1', type: 'arduino-uno', x: 2, y: 3, label: 'uno', firmware: 'uno/a.hex' },
    { id: 'P1', type: 'pico-w', x: 40, label: 'pico' },
    { id: 'D1', type: 'led', x: 1, y: 30 },
    { id: 'T1', type: 'terminal', label: 'term' },
    { id: 'MB1', type: 'mqtt-broker', label: 'mb', links: [{ id: 'net', a: 'pico.mqtt', b: 'mb.mqtt' }] },
  ], { cables: [{ id: 'c1', a: 'uno.Serial', b: 'term.serial' }, { id: 'c2', a: 'pico.UART0', b: 'nobody.serial' }] });
  const s = benchModelOf(m, { path: 'bench.circ.json', name: 'lab', defOf: partDef });
  assert.equal(s.name, 'lab');
  assert.deepEqual(s.nodes.map((n) => `${n.id}:${n.kind}`), ['uno:mcu', 'pico:mcu', 'term:terminal', 'mb:broker', 'bench:circuit']);
  const [uno, pico, term, mb, bench] = s.nodes;
  // (a part's settings its node's; the interfaces it does not say its board's or its kind's)
  assert.deepEqual(uno, { id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'uno/a.hex', lang: 'c', interfaces: [{ name: 'Serial', kind: 'uart', baud: 9600, frame: '8N1' }], x: 40, y: 60 });
  assert.deepEqual(pico.interfaces.map((i) => i.name), ['UART0', 'UART1', 'mqtt']);
  assert.equal(pico.lang, 'micropython');
  assert.deepEqual(term.interfaces, [{ name: 'serial', kind: 'uart', baud: 9600, frame: '8N1' }]);
  assert.deepEqual(mb.interfaces, [{ name: 'mqtt', kind: 'mqtt' }]);
  assert.deepEqual(bench, { id: 'bench', kind: 'circuit', circuit: 'bench.circ.json', bench: true, interfaces: [], x: 0, y: 260 });   // (below its parts' nodes in the block view)
  // (a cable to an interface of no node left out, as the run does)
  assert.deepEqual(s.links, [{ id: 'net', kind: 'mqtt', a: 'pico.mqtt', b: 'mb.mqtt' }]);
  // (its cables the bench's, links as the run takes them: one to an interface of no node left out)
  assert.deepEqual(withCableLinks(s, { bench: m }, { isBoard: (t) => isNodePart(partDef(t)) }).links.map((l) => l.id), ['net', 'c1']);
  // (a single device project's bench: its folder's name its node's id; its SPI clock its node's)
  const shield = benchModelOf(circuit([], { spiHz: 1e6 }), { path: 'shield/shield.circ.json', defOf: partDef });
  assert.deepEqual(shield.nodes, [{ id: 'shield', kind: 'circuit', circuit: 'shield/shield.circ.json', spiHz: 1e6, interfaces: [], x: 0, y: 0 }]);
  assert.equal(benchNodeId('x.circ.json'), 'bench');
});

test('every example\'s System as a document, migrated onto its bench then derived from it, is its System', () => {
  let n = 0;
  for (const ex of fs.readdirSync(EXAMPLES).sort()) {
    const dir = path.join(EXAMPLES, ex);
    if (!fs.statSync(dir).isDirectory() || !benchOnly(exampleFiles(ex).files)) continue;
    // (a Circuit example's bench, #7044: a circuit, no System; one FPGA's, adc-pmod's, #7925: its bench's devices say it)
    if (!isSystemProject(exampleFiles(ex).pj)) continue;
    // (its System as the document it had, #6477: the examples bench-only)
    const sys = readBenchModel(exampleSystemText(ex)).system;
    const circuits = Object.fromEntries(sys.nodes.filter((x) => x.circuit).map((x) => [x.id, normalizeCircuit(JSON.parse(exampleFiles(ex).texts[x.circuit]))]));   // (its copy's: its bench at the root, #7426)
    const r = benchFromSystem(sys, circuits, opts);
    assert.ok(!r.error, `${ex}: ${r.error}`);
    assert.deepEqual(r.warnings, [], ex);
    const had = sys.nodes.find((x) => x.kind === 'circuit');
    assert.equal(r.path, had?.circuit ?? 'bench.circ.json', ex);
    const m = normalizeCircuit(JSON.parse(JSON.stringify(r.model)));
    const back = benchModelOf(m, { path: r.path, name: sys.name, defOf: partDef });
    // (a System with no bench gets one: its circuit node, the rest as it was)
    const want = had ? sys : { ...sys, nodes: [...sys.nodes, { id: 'bench', kind: 'circuit', circuit: 'bench.circ.json', bench: true, interfaces: [], x: 0, y: 0 }] };
    assert.deepEqual(nodesOf(back), nodesOf(want), ex);
    // (its links and its bench's cables, as the run takes them: core/circuit-cables.js withCableLinks, #6328)
    const runLinks = (s, c) => withCableLinks(s, c, { isBoard: (t) => isNodePart(partDef(t)) }).links.map((l) => JSON.stringify(l)).sort();
    assert.deepEqual(runLinks(back, { [benchNodeId(r.path)]: m }), runLinks(sys, circuits), ex);
    // (migrating the migrated bench again changes nothing)
    const again = benchFromSystem(back, { [benchNodeId(r.path)]: m }, opts);
    assert.deepEqual(normalizeCircuit(again.model), m, ex);
    n++;
  }
  // (the Zynq examples' too: the Zybo Z7 a bench part, its Terminal one, #6433)
  assert.ok(n >= 33, `${n} examples`);
});

test('a migration: a board on the bench given its settings, the others placed beside it, the instruments\' parts, the links as cables', () => {
  const sys = readBenchModel(JSON.stringify({ format: 'silinx-system', version: 2, name: 's', nodes: [
    { id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'uno/a.hex', interfaces: [{ name: 'Serial', kind: 'uart', baud: 115200, frame: '8N1' }] },
    { id: 'pw', kind: 'mcu', board: 'pico-w', firmware: 'pw/main.py', interfaces: [{ name: 'mqtt', kind: 'mqtt' }] },
    { id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud: 115200, frame: '8N1' }] },
    { id: 'mb', kind: 'broker', interfaces: [{ name: 'mqtt', kind: 'mqtt' }] },
    { id: 'bench', kind: 'circuit', circuit: 'bench.circ.json', bench: true, interfaces: [] },
    { id: 'leds', kind: 'circuit', circuit: 'leds/leds.circ.json', interfaces: [] },
  ], links: [{ id: 's1', kind: 'uart', a: 'uno.Serial', b: 'term.serial' }, { id: 'n1', kind: 'mqtt', a: 'pw.mqtt', b: 'mb.mqtt' }] })).system;
  const bench = circuit([{ id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'uno' }, { id: 'D1', type: 'led', x: 30, y: 2 }]);
  const r = benchFromSystem(sys, { bench, leds: circuit([]) }, opts);
  assert.deepEqual(r.warnings, ['leds: a circuit of no board, not on the bench (leds/leds.circ.json)']);
  assert.equal(r.path, 'bench.circ.json');
  const m = normalizeCircuit(r.model);
  assert.deepEqual(m.parts.map((p) => `${p.id}:${p.type}:${p.label ?? ''}`), ['A1:arduino-uno:uno', 'D1:led:', 'RP1:pico-w:pw', 'T1:terminal:term', 'MB1:mqtt-broker:mb']);
  assert.deepEqual(m.parts[0], { id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'uno', firmware: 'uno/a.hex', lang: 'c', interfaces: [{ name: 'Serial', kind: 'uart', baud: 115200, frame: '8N1' }] });
  // (each new part to the right of the others, its top on the bench's first row)
  const pw = m.parts[2], d = partDef('pico-w');
  assert.ok(pw.x + d.size.x0 >= 30 + 4, `${pw.x}`);
  assert.equal(pw.y, Math.round(-d.size.y0));
  assert.ok(m.parts[3].x > pw.x && m.parts[4].x > m.parts[3].x);
  assert.deepEqual(m.parts[4].links, [{ id: 'n1', a: 'pw.mqtt', b: 'mb.mqtt' }]);
  assert.deepEqual(m.cables, [{ id: 's1', a: 'uno.Serial', b: 'term.serial' }]);
  const back = benchModelOf(m, { path: r.path, name: 's', defOf: partDef });
  assert.deepEqual(withCableLinks(back, { bench: m }, { isBoard: (t) => isNodePart(partDef(t)) }).links.map((l) => l.id).sort(), sys.links.map((l) => l.id).sort());
  assert.deepEqual(nodesOf(back), nodesOf({ nodes: sys.nodes.filter((n) => n.id !== 'leds') }));
});

test('a migration refuses a board that has no bench part', () => {
  const sys = readBenchModel(JSON.stringify({ format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'f', kind: 'fpga', board: 'old-board', module: 'top', interfaces: [] }], links: [] })).system;
  assert.deepEqual(benchFromSystem(sys, {}, opts), { error: 'f: its board old-board has no part to place on the bench' });
  const none = readBenchModel(JSON.stringify({ format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'f', kind: 'fpga', board: null, interfaces: [] }], links: [] })).system;
  assert.deepEqual(benchFromSystem(none, {}, opts), { error: 'f: its board (none) has no part to place on the bench' });
  // (#6602: the Basys 3, the Nexys A7 and the Arty Z7 have theirs; #6607: the Nexys3 and the Atlys; #6610: the Spartan-3
  // boards; #6612: the Mimas V2 and the Cmod S6; #6617: the
  // Lattice and Gowin boards; #6748: the GateMate Evaluation Board; #6750: the Arty S7 and the EDGE Spartan 6; #6753: their + VGA boards; #6755: the DE10-Lite, the DE0-CV and the DE0-Nano; #6758: the DE1-SoC, the DE10-Nano and the DE2-115)
  for (const board of ['basys3', 'nexys-a7', 'arty-z7', 'nexys3', 'atlys', 's3e-starter', 's3a-starter', 's3-starter', 'papilio-one', 'elbert-v2', 'mimas-v2', 'cmod-s6', 'icebreaker', 'ulx3s', 'step-mxo2', 'machxo3-sk', 'tangnano9k', 'gatemate-evb', 'arty-s7', 'edge-spartan6',
    'icebreaker-vga', 'ulx3s-vga', 'step-mxo2-vga', 'machxo3-sk-vga', 'tangnano9k-vga', 'de10-lite', 'de0-cv', 'de0-nano', 'de1-soc', 'de10-nano', 'de2-115', 'gatemate-evb-vga']) {
    const x7 = readBenchModel(JSON.stringify({ format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'f', kind: 'fpga', board, module: 'top', interfaces: [] }], links: [] })).system;
    assert.deepEqual(benchFromSystem(x7, {}, opts).model?.parts.map((p) => [p.type, p.label]), [[`fpga-${board}`, 'f']], board);
  }
  // (an empty System: an empty bench, its language the one asked)
  const empty = benchFromSystem(readBenchModel(JSON.stringify({ format: 'silinx-system', version: 2, name: 's', nodes: [], links: [] })).system, {}, { ...opts, lang: 'verilog' });
  assert.deepEqual(normalizeCircuit(empty.model), { format: 'silinx-circuit', version: 1, name: 'bench', lang: 'verilog', parts: [], wires: [] });
});
