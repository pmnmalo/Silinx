// A System's FPGA node's constraints file (#5581's part 2, core/bench-constraints.js): its path (its `constraints`, else
// <id>/<module> in its board's format: UCF, a 7-series' XDC, an iCE40's PCF); its pins read from it; the System with its
// nodes' pins filled (a file missing: a warning, no pin; one that cannot be read: an error; a document of before keeps
// its own); a file made or changed with pins (a new one as Implement wrote a node's: its board's attributes, its clock's
// period; an old one's other lines kept); a System's pins moved into the files, each said.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { constraintsNodeOf, nodeConstraintsIn, nodeConstraintsTarget, nodeConstraintsPath, nodePinsOf, withNodePins, constraintsPaths, pinsText, pinsMovedOut, pinsToConstraints } from '../core/bench-constraints.js';
import { readBenchModel } from '../core/bench-doc.js';
import { nodeConstraints } from '../core/bench-fpga-project.js';
import { ROOT } from './examples-lib.mjs';
import { exampleSystemText } from './example-system.mjs';

const EX = path.join(ROOT, 'examples/uart-avr');
const SYS = readBenchModel(exampleSystemText('uart-avr')).system;
const UCF = fs.readFileSync(path.join(EX, 'fpga/uart.ucf'), 'utf8');
const FPGA = { id: 'f', kind: 'fpga', module: 'top', board: 'basys2', variant: '250', lang: 'vhdl', interfaces: [], x: 0, y: 0 };
const PORTS = [{ name: 'clk', dir: 'in', width: 1, msb: null }, { name: 'tx', dir: 'out', width: 1, msb: null }, { name: 'led', dir: 'out', width: 2, msb: 1, lsb: 0 }];

test('#5581 a node\'s constraints file: its own, else <id>/constraints/<module> in its board\'s format', () => {
  assert.equal(nodeConstraintsPath({ ...FPGA, constraints: 'f/pins.ucf' }), 'f/pins.ucf');
  assert.equal(nodeConstraintsPath(FPGA), 'f/constraints/top.ucf');
  assert.equal(nodeConstraintsPath({ ...FPGA, board: 'basys3', variant: undefined }), 'f/constraints/top.xdc');
  assert.equal(nodeConstraintsPath({ ...FPGA, board: 'icebreaker', variant: undefined }), 'f/constraints/top.pcf');
  assert.equal(nodeConstraintsPath({ ...FPGA, module: null }), 'f/constraints/f.ucf');
  assert.equal(nodeConstraintsPath({ ...FPGA, board: 'nope' }), 'f/constraints/top.ucf');
  assert.deepEqual(constraintsPaths(SYS), ['fpga/uart.ucf']);
});

test('#8301 a device naming no constraints file: the one of its folder its own (its node, its target, the file Pin Planning edits); another device\'s not', () => {
  // (blinky-fpga's two Basys2: basys2 names its file, fpga (a second device placed on the bench) names none)
  const basys2 = { ...FPGA, id: 'basys2', constraints: 'basys2/constraints/top.ucf' }, fpga = { ...FPGA, id: 'fpga' };
  const sys = { nodes: [basys2, fpga, { id: 'uno', kind: 'mcu', board: 'arduino-uno' }] };
  assert.equal(constraintsNodeOf(sys, 'basys2/constraints/top.ucf'), basys2);
  assert.equal(constraintsNodeOf(sys, 'fpga/constraints/top.ucf'), fpga);   // (before: null, the project's I/O Pin Planning opened)
  assert.equal(constraintsNodeOf(sys, 'fpga/top.ucf'), fpga);
  assert.equal(constraintsNodeOf(sys, 'basys2/other.ucf'), null);   // (basys2 names its own)
  assert.equal(constraintsNodeOf(sys, 'uno/x.ucf'), null);
  assert.equal(constraintsNodeOf(sys, 'top.ucf'), null);
  assert.equal(constraintsNodeOf(null, 'fpga/top.ucf'), null);
  assert.deepEqual(nodeConstraintsTarget(sys, 'fpga/constraints/top.ucf'), { top: 'top', node: 'fpga', board: 'basys2', device: nodeConstraintsTarget(sys, 'basys2/constraints/top.ucf').device });
  // (the file its Pin Planning edits: its own; naming none, its top's there, else its folder's, constraints/top first, else to be made in constraints/)
  const tree = ['basys2/constraints/top.ucf', 'fpga/a.ucf', 'fpga/constraints/top.ucf', 'build/fpga/x.ucf', 'fpga/src/x.vhd'];
  assert.equal(nodeConstraintsIn(basys2, tree), 'basys2/constraints/top.ucf');
  assert.equal(nodeConstraintsIn(fpga, tree), 'fpga/constraints/top.ucf');
  assert.equal(nodeConstraintsIn(fpga, [...tree, 'fpga/top.ucf']), 'fpga/top.ucf');
  assert.equal(nodeConstraintsIn(fpga, ['fpga/a.ucf']), 'fpga/a.ucf');
  assert.equal(nodeConstraintsIn(fpga, ['basys2/constraints/top.ucf']), 'fpga/constraints/top.ucf');
  assert.equal(nodeConstraintsIn(fpga), 'fpga/constraints/top.ucf');
});

test('#5581 the uart-avr example\'s FPGA node: its pins its file\'s, the ones its System document had', () => {
  const n = SYS.nodes.find(x => x.kind === 'fpga');
  assert.deepEqual([n.constraints, n.pins], ['fpga/uart.ucf', undefined]);
  const { pins } = nodePinsOf(n, UCF);
  assert.deepEqual(Object.keys(pins).length, 24);
  assert.deepEqual([pins.clk, pins.rx, pins.tx, pins['btn<0>'], pins['led<7>'], pins['an<3>']], ['B8', 'J3', 'A3', 'G12', 'G1', 'K14']);
  // (a 7-series' XDC, a bus's bit as its model writes it)
  const xdc = '# x\nset_property PACKAGE_PIN W5 [get_ports clk]\nset_property PACKAGE_PIN U16 [get_ports {led[0]}]\n';
  assert.deepEqual(nodePinsOf({ ...FPGA, board: 'basys3', variant: undefined }, xdc).pins, { clk: 'W5', 'led<0>': 'U16' });
});

test('#5581 the System with its nodes\' pins: from their files; a file missing a warning, one unreadable an error; a document of before keeps its own', () => {
  const r = withNodePins(SYS, { 'fpga/uart.ucf': UCF });
  assert.deepEqual(r.problems, []);
  assert.equal(r.system.nodes[1].pins.rx, 'J3');
  assert.equal(SYS.nodes[1].pins, undefined, 'the System given unchanged');
  assert.equal(r.system.nodes[0], SYS.nodes[0], 'a microcontroller as it is');
  const none = withNodePins(SYS, {});
  assert.deepEqual([none.system.nodes[1].pins, none.problems], [{}, [{ node: 'fpga', severity: 'warning', message: 'fpga: no constraints file fpga/uart.ucf yet: its module\'s ports are on no pin of its board (its I/O Pin Planning)' }]]);
  const bad = withNodePins({ ...SYS, nodes: [{ ...FPGA, board: 'basys3', variant: undefined, constraints: 'f/x.xdc' }] }, { 'f/x.xdc': 'set_property PACKAGE_PIN W5 [get_ports\n' });
  assert.equal(bad.problems.length, 1);
  assert.equal(bad.problems[0].severity, 'error');
  assert.match(bad.problems[0].message, /^f: its constraints file f\/x\.xdc cannot be read: /);
  const old = withNodePins({ ...SYS, nodes: [{ ...FPGA, pins: { clk: 'B8', tx: '' } }] }, {});
  assert.deepEqual([old.system.nodes[0].pins, old.problems], [{ clk: 'B8' }, []]);
  assert.deepEqual(withNodePins(null, {}), { system: null, problems: [] });
});

test('#5581 a constraints file made from pins as Implement wrote a node\'s; an old one\'s pins set and removed, its other lines kept', () => {
  const made = pinsText(FPGA, null, { clk: 'B8', tx: 'a3', 'led<0>': 'M5', 'led<1>': '' }, PORTS);
  assert.equal(made, nodeConstraints({ ...FPGA, pins: { clk: 'B8', tx: 'a3', 'led<0>': 'M5' } }, PORTS).text);
  assert.match(made, /^TIMESPEC "TS_clk" = PERIOD "clk" 20 ns HIGH 50% ;$/m);
  assert.deepEqual(nodePinsOf(FPGA, made).pins, { clk: 'B8', tx: 'A3', 'led<0>': 'M5' });
  const changed = pinsText(FPGA, made, { tx: 'B4', 'led<0>': null, 'led<1>': 'm11' });
  assert.deepEqual(nodePinsOf(FPGA, changed).pins, { clk: 'B8', tx: 'B4', 'led<1>': 'M11' });
  assert.match(changed, /PERIOD "clk" 20 ns/, 'its clock kept');
  // (a 7-series': its own format)
  const x7 = { ...FPGA, board: 'basys3', variant: undefined };
  const xdc = pinsText(x7, null, { clk: 'W5' }, PORTS);
  assert.match(xdc, /^set_property -dict { PACKAGE_PIN W5 IOSTANDARD LVCMOS33 } \[get_ports {clk}\]$/m);
  assert.deepEqual(nodePinsOf(x7, pinsText(x7, xdc, { tx: 'U16' })).pins, { clk: 'W5', tx: 'U16' });
  assert.throws(() => pinsText({ ...FPGA, board: 'nope' }, null, {}), { message: 'f: no FPGA board \'nope\'' });
});

test('#5581 a System\'s pins moved into its nodes\' constraints files: written, or set in a file there that it does not name, each said; a node with no pin, or no board, as it is', () => {
  const sys = { ...SYS, nodes: [SYS.nodes[0], { ...FPGA, pins: { clk: 'B8', tx: 'A3' } }, { ...FPGA, id: 'g', pins: { tx: 'P4' } },
    { ...FPGA, id: 'h' }, { ...FPGA, id: 'k', board: 'nope', pins: { tx: 'A1' } }] };
  const r = pinsToConstraints(sys, { texts: { 'g/top.ucf': 'NET "clk" LOC = "B8" ;\n' }, portsOf: m => (m === 'top' ? PORTS : null) });
  assert.deepEqual(r.lines, ['f: its pins written to its constraints file f/constraints/top.ucf', 'g: its pins set in its constraints file g/top.ucf']);
  assert.deepEqual(r.writes.map(w => w.path), ['f/constraints/top.ucf', 'g/top.ucf']);
  assert.deepEqual(nodePinsOf(FPGA, r.writes[1].text).pins, { clk: 'B8', tx: 'P4' });
  assert.deepEqual(r.system.nodes.map(n => [n.id, n.constraints ?? null, n.pins ?? null]),
    [['uno', null, null], ['f', 'f/constraints/top.ucf', null], ['g', 'g/top.ucf', null], ['h', null, null], ['k', null, { tx: 'A1' }]]);
  const same = pinsToConstraints(SYS);   // (the example's: no pin in its document)
  assert.deepEqual([same.writes, same.lines, same.left, same.changed, same.system.nodes], [[], [], [], false, SYS.nodes]);
  assert.deepEqual([r.left, r.changed], [[], true]);
});

test('#10178 pins left on a node that names its constraints file: the file\'s are its own, the node\'s taken off, the others said; no file there: written; one that cannot be read: kept', () => {
  const N = { ...FPGA, constraints: 'f/own.ucf' }, text = 'NET "clk" LOC = "B8" ;\nNET "tx" LOC = "P4" ;\n';
  const move = (pins, texts) => pinsToConstraints({ ...SYS, nodes: [{ ...N, pins }] }, { texts, portsOf: () => PORTS });
  const same = move({ clk: 'b8', tx: 'P4' }, { 'f/own.ucf': text });
  assert.deepEqual([same.writes, same.lines, same.left, same.changed, same.system.nodes], [[], [], [], true, [N]]);
  // (tx changed in the file since; led<0> with no pin in it, led<1> with none on the part either)
  const other = move({ clk: 'B8', tx: 'A3', 'led<0>': 'M5', 'led<1>': '' }, { 'f/own.ucf': text });
  assert.deepEqual([other.writes, other.lines, other.left, other.system.nodes], [[], [],
    ['f: its pins are its constraints file f/own.ucf\'s; the older ones left on its part taken off (tx A3, the file\'s P4; led<0> M5, none in the file)'], [N]]);
  const none = move({ clk: 'B8' }, {});
  assert.deepEqual([none.writes.map(w => w.path), none.lines, none.left, none.system.nodes], [['f/own.ucf'], ['f: its pins written to its constraints file f/own.ucf'], [], [N]]);
  const bad = { ...N, board: 'basys3', variant: undefined, constraints: 'f/x.xdc', pins: { clk: 'W5' } };
  const kept = pinsToConstraints({ ...SYS, nodes: [bad] }, { texts: { 'f/x.xdc': 'set_property PACKAGE_PIN W5 [get_ports\n' } });
  assert.deepEqual([kept.writes, kept.left, kept.changed, kept.system.nodes], [[], [], false, [bad]]);
});

test('#10178 the examples\' benches hold no pins on their FPGAs\' parts: they are in their constraints files', () => {
  const benches = fs.readdirSync(path.join(ROOT, 'examples')).map(e => path.join(ROOT, 'examples', e, 'bench/bench.circ.json')).filter(f => fs.existsSync(f));
  assert.ok(benches.length > 5);
  assert.deepEqual(benches.filter(f => JSON.parse(fs.readFileSync(f, 'utf8')).parts?.some(p => /^fpga-/.test(p.type) && p.pins)), []);
});

test('#10155 the pins moved out of a bench as a change of an editor\'s model: its edits kept; pins changed there meanwhile, a part taken off or placed as they are', () => {
  const F = { id: 'F1', type: 'fpga-basys2', x: 0, y: 0, label: 'f', module: 'top', pins: { clk: 'B8', tx: 'A3' } }, G = { ...F, id: 'F2', label: 'g', pins: { clk: 'B8' } };
  const T = { id: 'T1', type: 'terminal', x: 9, y: 0 }, moved = (p) => { const { pins, ...r } = p; return { ...r, constraints: `${p.label}/top.ucf` }; };
  const was = JSON.stringify({ parts: [F, G, T] }), now = JSON.stringify({ parts: [moved(F), moved(G), T] }), change = pinsMovedOut(was, now);
  assert.deepEqual(change({ name: 'bench', parts: [F, G, T] }), { name: 'bench', parts: [moved(F), moved(G), T] });
  // (F1 moved on the canvas, its pins in another order; F2 taken off; a part placed with pins of its own)
  const N = { id: 'F3', type: 'fpga-basys2', x: 5, y: 5, label: 'n', pins: { a: 'B8' } };
  assert.deepEqual(change({ parts: [{ ...F, x: 4, pins: { tx: 'A3', clk: 'B8' } }, N] }).parts, [{ ...moved(F), x: 4 }, N]);
  // (F1's pins changed meanwhile: its own kept)
  const E = { ...F, pins: { clk: 'C8', tx: 'A3' } };
  assert.deepEqual(change({ parts: [E, G] }).parts, [E, moved(G)]);
  // (done twice, or no pin moved: nothing changed)
  assert.deepEqual(change({ parts: [moved(F), moved(G)] }).parts, [moved(F), moved(G)]);
  assert.deepEqual(pinsMovedOut(was, was)({ parts: [F, G] }).parts, [F, G]);
});

test('#6433 an FPGA board\'s pins on its connectors (its bench part\'s), and an interface\'s signals on them named by the ports its constraints put there', async () => {
  const { boardPinLocs, interfacePorts } = await import('../core/bench-constraints.js');
  const basys2 = boardPinLocs('basys2');
  // (the Basys2's JA: JA1 and JA4 its JA resource's, JA2 and JA3 its UART's, core/boards.js)
  assert.deepEqual(['JA1', 'JA2', 'JA3', 'JA4'].map((p) => basys2.get(p)), ['B2', 'A3', 'J3', 'B5']);
  assert.equal(boardPinLocs('old-board').size, 0);   // (a board with no bench part: none, every real board has one since #6760)
  // (#6750: the Arty S7's Pmods, the EDGE Spartan 6's J5)
  assert.deepEqual([boardPinLocs('arty-s7').get('JA1'), boardPinLocs('edge-spartan6').get('J5_5'), boardPinLocs('edge-spartan6').size], ['L17', 'P75', 16]);
  const n = { id: 'fpga', kind: 'fpga', board: 'basys2', interfaces: [{ name: 'uart', kind: 'uart', tx: 'JA2', rx: 'ja3' }, { name: 'bus', kind: 'spi', sck: 'JA1', mosi: 'mosi', miso: 'JB1', ss: 'JA4' },
    { name: 'leds', kind: 'gpio', pins: ['JA1', 'led<0>'], dir: 'out' }] };
  const r = interfacePorts(n, { tx: 'A3', rx: 'J3', sck: 'B2', ss: 'B5', 'led<0>': 'M5' });
  assert.deepEqual(r.interfaces, [{ name: 'uart', kind: 'uart', tx: 'tx', rx: 'rx' }, { name: 'bus', kind: 'spi', sck: 'sck', mosi: 'mosi', miso: 'JB1', ss: 'ss' },
    { name: 'leds', kind: 'gpio', pins: ['sck', 'led<0>'], dir: 'out' }]);
  assert.deepEqual(r.problems, [{ node: 'fpga', severity: 'warning', message: "fpga: its bus's miso on JB1 (C6): no port of its module is there (its constraints file)" }]);
  // (a board with no bench part, an FPGA with no interface: as they are)
  assert.deepEqual(interfacePorts({ ...n, board: 'old-board' }, {}), { interfaces: n.interfaces, problems: [] });
});
