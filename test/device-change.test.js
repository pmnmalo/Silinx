// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Change… a device (#7604, core/device-change.js): an FPGA of the bench made another, its adaptations. Its target, as New
// Project chooses it (a board, its variant; or a device on its own chip), and its language; its interfaces on the same connector of the new board, else its
// first free Pmod, else removed with their cables; its wires' ends on the new board's pins of the same names, else the
// wire removed; a name that is its old board's default following the new one; its constraints remapped by its pins'
// names, then Auto-assign; the refusals. The pins compared with the boards' own descriptions (core/circuit-boards.js,
// core/boards.js), an independent reference.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as C from '../core/device-change.js';
import { BOARD_PARTS } from '../core/circuit-boards.js';
import { partPins } from '../core/circuit-parts.js';
import { normalizeCircuit } from '../core/circuit.js';
import { compile, elaborate } from '../core/compile.js';
import { readPins } from '../core/constraints-format.js';
import { boardConstraintsFile, boardOfProject } from '../core/board-constraints.js';
import { BOARDS, resolveBoard } from '../core/devices.js';
import { boardAutoAssign } from '../packages/silinx-fpga/src/parts.js';

const EX = new URL('../examples/uart-fpga-pico/', import.meta.url);
const bench = () => normalizeCircuit(JSON.parse(fs.readFileSync(new URL('bench/bench.circ.json', EX), 'utf8')));
// a board's connector pin's package pin, from its bench part (the reference)
const locOf = (board, name) => BOARD_PARTS.find((d) => d.board === board).pins.find((q) => q.name === name).loc.toUpperCase();
const pinAt = (p, name) => { const q = partPins(p).find((x) => x.name === name); return [q.x, q.y]; };

test('#7604 its target as New Project chooses it: a board (its variant, or its device\'s part), or a device on its own chip; no processor', () => {
  const p = bench().parts.find((x) => x.label === 'fpga');
  assert.equal(C.isFpgaDevice(p), true);
  assert.equal(C.isFpgaDevice(bench().parts.find((x) => x.label === 'pico')), false);
  assert.equal(C.isFpgaDevice({ id: 'U1', type: 'chip:xc3s250e-cp132' }), true, 'a device\'s own chip');
  const n = C.resolveTarget({ board: 'nexys2', part: 'xc3s1200e' });
  assert.deepEqual([n.board.id, n.variant, n.device.part, n.part.type], ['nexys2', '1200', 'xc3s1200e', 'fpga-nexys2']);
  assert.equal(C.resolveTarget({ board: 'nexys2' }).variant, '500', 'its default');
  assert.equal(C.resolveTarget({ board: 'basys3' }).variant, null, 'a board of one device');
  const c = C.resolveTarget({ device: { part: 'xc3s500e', package: 'fg320', speed: '-4' } });
  assert.deepEqual([c.board, c.device.part, c.part.type], [null, 'xc3s500e', 'chip:xc3s500e-fg320']);
  assert.deepEqual(C.ownTarget(p), { board: 'basys2', variant: '250' });
  assert.deepEqual(C.ownTarget({ id: 'U1', type: 'chip:xc3s250e-cp132' }).device.part, 'xc3s250e');
  assert.deepEqual(C.resolveTarget({ board: 'pico' }), { error: '\'pico\' is no FPGA board (list_devices)' });
  assert.deepEqual(C.resolveTarget({ board: 'nexys2', part: 'xc3s250e' }), { error: 'the Digilent Nexys2 has no XC3S250E (XC3S500E, XC3S1200E)' });
  assert.deepEqual(C.resolveTarget({ device: { part: 'xc3s500e', package: 'zz99' } }), { error: 'no FPGA XC3S500E in a ZZ99 package to place on the bench (list_devices)' });
});

test('#7604 its language: its part\'s, VHDL-93, VHDL-2008 or Verilog; alone, on the same board; a single device\'s its project\'s', () => {
  const m = bench(), old = m.parts.find((p) => p.label === 'fpga');
  const r = C.changedBenchPart(m, old.id, C.ownTarget(old), { lang: 'verilog' });
  assert.deepEqual(r.lines, ['fpga: its language Verilog now']);
  assert.equal(r.same, true);
  assert.equal(r.lang, 'verilog');
  const p = r.model.parts.find((x) => x.id === old.id);
  assert.deepEqual([p.type, p.variant, p.lang, p.vhdlStandard, p.interfaces], [old.type, old.variant, 'verilog', undefined, old.interfaces]);
  // (another board and VHDL-2008)
  const b = C.changedBenchPart(m, old.id, { board: 'nexys2' }, { lang: 'vhdl-2008' }).model.parts.find((x) => x.id === old.id);
  assert.deepEqual([b.type, b.lang, b.vhdlStandard], ['fpga-nexys2', 'vhdl', '2008']);
  // (a single device's part with no language of its own: its project's, `wasLang`; withOldLanguage leaves it so)
  const single = normalizeCircuit({ name: 'bench', lang: 'vhdl', parts: [{ id: 'F1', type: 'fpga-basys2', x: 0, y: 0, label: 'basys2', variant: '250' }], wires: [] });
  const s = C.changedBenchPart(single, 'F1', { board: 'basys2', variant: '250' }, { lang: 'verilog', wasLang: 'vhdl-93' });
  assert.equal(s.lang, 'verilog');
  assert.equal(C.withOldLanguage(s).parts[0].lang, undefined);
  assert.deepEqual(C.changedBenchPart(single, 'F1', { board: 'basys2', variant: '250' }, { lang: 'vhdl-93', wasLang: 'vhdl-93' }), { error: 'basys2 is a Digilent Basys2 (250) in VHDL-93 already' });
});

test('#7604 the connectors and the Pmods of a board', () => {
  assert.deepEqual([...C.connectorsOf('basys2')].map(([k, v]) => `${k}:${v.join(',')}`), ['JA:1,2,3,4', 'JB:1,2,3,4', 'JC:1,2,3,4', 'JD:1,2,3,4']);
  assert.equal(C.isPmod(C.connectorsOf('nexys2').get('JA')), true);
  assert.equal(C.isPmod(C.connectorsOf('icebreaker').get('P1A')), true);
  assert.equal([...C.connectorsOf('ulx3s').values()].some(C.isPmod), false, 'the ULX3S: no Pmod');
});

test('#7604 an interface on the same connector, else the first free Pmod, else removed', () => {
  const uart = { name: 'uart', kind: 'uart', tx: 'JA2', rx: 'JA3', baud: 9600, frame: '8N1' };
  // (the same connector: as it was)
  let r = C.remapInterfaces([uart], 'basys2', 'nexys2');
  assert.deepEqual(r, { interfaces: [uart], moved: [], removed: [], connectors: new Map([['JA', 'JA']]) });
  // (the iCEBreaker has no JA: its first Pmod, P1A)
  r = C.remapInterfaces([uart], 'basys2', 'icebreaker');
  assert.deepEqual(r.interfaces, [{ ...uart, tx: 'P1A2', rx: 'P1A3' }]);
  assert.deepEqual(r.moved, [{ name: 'uart', from: 'JA', to: 'P1A' }]);
  // (two on the Atlys, which has JA alone: the one on JA keeps it, the one on JB has no free Pmod left)
  const spi = { name: 'spi', kind: 'spi', sck: 'JB1', mosi: 'JB2', miso: 'JB3', ss: 'JB4' };
  r = C.remapInterfaces([uart, spi], 'basys2', 'atlys');
  assert.deepEqual(r.interfaces.map((f) => f.name), ['uart']);
  assert.deepEqual(r.removed, ['spi']);
  // (a GPIO's pins; a signal that names a port, kept)
  const gpio = { name: 'g', kind: 'gpio', pins: ['JC1', 'JC2'] }, byPort = { name: 'u2', kind: 'uart', tx: 'tx2', rx: 'rx2' };
  r = C.remapInterfaces([gpio, byPort], 'basys2', 'icebreaker');
  assert.deepEqual(r.interfaces, [{ ...gpio, pins: ['P1A1', 'P1A2'] }, byPort]);
  // (no Pmod at all: removed)
  assert.deepEqual(C.remapInterfaces([uart], 'basys2', 'ulx3s').removed, ['uart']);
});

test('#7604 the bench\'s part changed: in place, its settings kept, its interfaces remapped, its constraints in the new format; said', () => {
  const m = bench(), old = m.parts.find((p) => p.label === 'fpga');
  const r = C.changedBenchPart(m, old.id, { board: 'basys3' });
  const p = r.model.parts.find((x) => x.id === old.id);
  const { variant, ...rest } = old;
  assert.equal(variant, '250');
  assert.deepEqual({ ...p }, { ...rest, type: 'fpga-basys3', constraints: 'fpga/uart.xdc', pinout: 2 });
  assert.equal(p.module, 'uart');
  assert.deepEqual(r.model.cables, m.cables, 'its cable kept');
  assert.deepEqual(r.lines, ['fpga: its Digilent Basys2 the Digilent Basys 3 now, where it was']);
  // (a board with no Pmod: its interface and its cable removed, a warning)
  const u = C.changedBenchPart(m, old.id, { board: 'ulx3s' });
  assert.deepEqual(u.model.parts.find((x) => x.id === old.id).interfaces, []);
  assert.deepEqual(u.model.cables, []);
  assert.deepEqual(u.cables, ['serial']);
  assert.deepEqual(u.lines, ['fpga: its Digilent Basys2 the Radiona ULX3S (85f) now, where it was', 'WARNING: fpga: its uart removed, no connector of the Radiona ULX3S has its pins, and its cable serial']);
  // (its other variant)
  assert.equal(C.changedBenchPart(m, old.id, { board: 'basys2', variant: '100' }).model.parts.find((x) => x.id === old.id).variant, '100');
});

test('#7604 its wires: an end on a pin of the old board on the new board\'s pin of that name, else the wire removed', () => {
  const old = { id: 'F1', type: 'fpga-basys2', x: 0, y: 0, label: 'fpga', variant: '250' };
  const ja2 = pinAt(old, 'JA2'), jb2 = pinAt(old, 'JB2');
  const m = normalizeCircuit({ name: 'bench', lang: 'vhdl', parts: [old], wires: [
    { id: 'w1', points: [ja2, [ja2[0], ja2[1] - 3], [ja2[0] + 4, ja2[1] - 3]] },
    { id: 'w2', points: [jb2, [jb2[0], jb2[1] - 3]] },
    { id: 'w3', points: [[50, 50], [60, 50]] }] });
  const r = C.changedBenchPart(m, 'F1', { board: 'atlys' });
  const now = r.model.parts[0], to = pinAt(now, 'JA2');
  assert.deepEqual(r.model.wires.map((w) => w.id), ['w1', 'w3'], 'the wire on JB2 removed: the Atlys has no JB');
  const w1 = r.model.wires[0].points;
  assert.deepEqual(w1[0], to, 'on the Atlys\'s JA2');
  for (let i = 1; i < w1.length; i++) assert.ok(w1[i][0] === w1[i - 1][0] || w1[i][1] === w1[i - 1][1], `a square wire: ${JSON.stringify(w1)}`);
  assert.deepEqual(r.wires, { wires: r.model.wires, moved: to[0] === ja2[0] && to[1] === ja2[1] ? 0 : 1, removed: 1 });
  assert.ok(r.lines.includes('WARNING: fpga: 1 wire(s) removed, the Digilent Atlys has no pin of their names'), r.lines.join('\n'));
});

test('#7604 its name: its own, but its old board\'s default, which follows the new board', () => {
  assert.equal(C.followName('fpga', 'basys2', 'nexys2'), 'fpga');
  assert.equal(C.followName('basys2', 'basys2', 'nexys2'), 'nexys2');
  assert.equal(C.followName('basys2', 'basys2', 'nexys2', ['nexys2', 'lib']), 'nexys2_2');
  assert.equal(C.followName('basys2', null, 'nexys2'), 'basys2', 'a chip\'s');
  assert.equal(C.movedPath('basys2/constraints/top.ucf', 'basys2', 'nexys2'), 'nexys2/constraints/top.ucf');
  assert.equal(C.constraintsFor('fpga/uart.ucf', { family: 'artix7', part: 'xc7a35t', package: 'cpg236', speed: '-1' }), 'fpga/uart.xdc');
});

test('#7604 its constraints remapped: each port on the pin of the same name (a connector\'s, a resource\'s), the others by Auto-assign', () => {
  const dir = new URL('fpga/', EX);
  const src = fs.readdirSync(dir).filter((f) => f.endsWith('.vhd')).map((f) => ({ path: f, text: fs.readFileSync(new URL(f, dir), 'utf8') }));
  const top = elaborate(compile(src), 'uart').top;
  const ports = top.ports.map((p) => { const t = p.sig.t, bus = t.w > 1 || (t.kind === 'logic' && !t.scalar); return { name: p.name, dir: p.dir, width: t.w, msb: bus ? t.left : null, lsb: bus ? t.right : null, bus }; });
  const from = C.resolveTarget({ board: 'basys2', variant: '250' }).board, text = fs.readFileSync(new URL('uart.ucf', dir), 'utf8');
  const remap = (board, connectors = new Map()) => { const to = C.resolveTarget({ board }).board; return { to, r: C.remapConstraints({ text, fromDevice: from.device, from, to, connectors, top: 'uart', ports }) }; };
  // (the Nexys2: tx and rx on its JA2 and JA3, its LEDs, its display, its button where its own are)
  let { to, r } = remap('nexys2');
  const a = readPins(to.device, r.text).assignments;
  assert.equal(a.tx.loc, locOf('nexys2', 'JA2'));
  assert.equal(a.rx.loc, locOf('nexys2', 'JA3'));
  const res = (b, name, i) => b.resources.find((x) => x.name === name).pins[i].toUpperCase();
  assert.equal(a['led<0>'].loc, res(to, 'led', 0));
  assert.equal(a['an<3>'].loc, res(to, 'an', 3));
  assert.deepEqual(r.unassigned, []);
  assert.deepEqual(C.constraintsLines('fpga', 'fpga/uart.ucf', r, to.name), ['fpga: fpga/uart.ucf written for the Digilent Nexys2: 23 I/O(s) on the pins of the same names, 1 by Auto-assign from Board']);
  // (the iCEBreaker: its uart moved to P1A, its pins there; the bits it has no pin for listed; LEDs 5 to 7 on the pins of the switches it does not use, #10934)
  ({ to, r } = remap('icebreaker', new Map([['JA', 'P1A']])));
  const b = readPins(to.device, r.text).assignments;
  assert.equal(b.tx.loc, locOf('icebreaker', 'P1A2'));
  assert.deepEqual(r.unassigned, ['seg<2>', 'seg<1>']);
  assert.deepEqual([5, 6, 7].map((k) => b[`led<${k}>`].loc), ['38', '34', '31']);
  assert.deepEqual(new Set(Object.values(b).map((x) => x.loc)).size, Object.keys(b).length, 'no pin given twice');
  assert.equal(C.constraintsLines('fpga', 'fpga/uart.pcf', r, to.name)[1], 'WARNING: fpga: no pin of the 1BitSquared iCEBreaker for seg<2>, seg<1> (I/O Pin Planning)');
  // (no constraints before: Auto-assign alone)
  const n = C.remapConstraints({ text: null, from, to: C.resolveTarget({ board: 'nexys2' }).board, top: 'uart', ports });
  assert.equal(n.kept.length, 0);
  assert.ok(n.auto.includes('led<0>'));
});

// (#8770) the Tang Nano 20K's display and a breadboard's LD2..LD5 on the same pins of J5: a design with both, Auto-assign's
// there; from a project made when its anodes were on LED2..LED5's lines, each digit on the new board's own
test('#8770 to the Tang Nano 20K, a design with LEDs and a display: every port on a pin of its own; from it, its anodes of before the new board\'s', () => {
  const vec = (name, n) => ({ name, dir: 'out', width: n, msb: n - 1, lsb: 0, bus: true });
  const ports = [vec('led', 8), vec('an', 4)], T = C.resolveTarget({ board: 'tangnano20k' }).board, B = C.resolveTarget({ board: 'basys2', variant: '250' }).board;
  const res = (b, name) => b.resources.find((x) => x.name === name), ucf = ['led', 'an'].flatMap((n) => res(B, n).pins.map((p, i) => `NET "${n}<${i}>" LOC = "${p}";\n`)).join('');
  const locs = (r, b, n) => { const a = readPins(b.device, r.text).assignments; return ports.find((p) => p.name === n) && Array.from({ length: ports.find((p) => p.name === n).width }, (_, i) => a[`${n}<${i}>`]?.loc); };
  for (const [generics, led, an] of [[['LED_LOW'], ['15', '16', '17', '18', '19', '20', '51', '48'], ['42', '41', '56', '54']], [[], res(T, 'led').pins, ['18', '19', '20', '17']]]) {
    const r = C.remapConstraints({ text: ucf, fromDevice: B.device, from: B, to: T, top: 'top', ports, generics });
    assert.deepEqual([locs(r, T, 'led'), locs(r, T, 'an'), r.unassigned], [led, an, []], String(generics));
  }
  const cst = ['18', '19', '20', '17'].map((p, i) => `IO_LOC "an[${i}]" ${p};\n`).join('') + ['15', '16', '42', '41', '56', '54', '51', '48'].map((p, i) => `IO_LOC "led[${i}]" ${p};\n`).join('');
  const back = C.remapConstraints({ text: cst, fromDevice: T.device, from: T, to: B, top: 'top', ports });
  assert.deepEqual([locs(back, B, 'an'), back.unassigned], [res(B, 'an').pins.map((p) => p.toUpperCase()), []]);
});

test('#7604 its refusals: no such part, no FPGA, the board it is, no FPGA board, no such variant', () => {
  const m = bench();
  assert.deepEqual(C.changedBenchPart(m, 'Z9', { board: 'nexys2' }), { error: 'no part Z9 on the bench' });
  assert.deepEqual(C.changedBenchPart(m, 'M1', { board: 'nexys2' }), { error: 'pico (Raspberry Pi Pico) is no FPGA device: Change… changes an FPGA board for another' });
  assert.match(C.changedBenchPart(m, 'F1', { board: 'basys2' }).error, /^fpga is a Digilent Basys2 \(250\) in VHDL-(93|2008) already$/);
  assert.deepEqual(C.changedBenchPart(m, 'F1', { board: 'pico' }), { error: '\'pico\' is no FPGA board (list_devices)' });
  assert.deepEqual(C.changedBenchPart(m, 'F1', { board: 'nexys2', variant: '9' }), { error: 'the Digilent Nexys2 has no variant \'9\' (500, 1200)' });
});

// #8078: a device made its own chip's pins chosen by Silinx, said: its file written, the bits on no pin a warning, its file
// of before kept when the new one is another's
test('#8078 chipPinsLines: its pins chosen by Silinx, said; the bits left on no pin a warning; its old file kept', () => {
  const device = { part: 'xc6slx9', package: 'tqg144' }, c = { constraints: { assignments: { a: { loc: 'P1' }, b: { loc: 'P2' } } }, missing: [] };
  assert.deepEqual(C.chipPinsLines('fpga', 'fpga/top.ucf', c, device), ['fpga: fpga/top.ucf written for the XC6SLX9 TQG144: 2 I/O(s) on pins chosen by Silinx among its free I/O pins (its pins of before another package\'s); change them in I/O Pin Planning']);
  assert.deepEqual(C.chipPinsLines('fpga', 'fpga/top.pcf', { ...c, missing: ['q<0>', 'q<1>'] }, device, 'fpga/top.ucf').slice(1), [
    'WARNING: fpga: no pin Silinx knows of the XC6SLX9 TQG144 for q<0>, q<1> (I/O Pin Planning)', 'fpga: fpga/top.ucf kept, no longer its constraints file']);
});

test('#10451 led<0..7> on the new board\'s own LEDs first, as a new project\'s, for a top with LED_LOW, and for one without, on its header\'s: the pins Auto-assign gives', () => {
  const boardOf = (id) => boardOfProject({ board: id, device: resolveBoard(id).device }), from = boardOf('basys2');
  const ports = [{ name: 'led', dir: 'out', width: 8, msb: 7, lsb: 0 }], locs = (a) => Object.entries(a).filter(([, x]) => x.loc).map(([net, x]) => `${net} ${x.loc.toUpperCase()}`).sort();
  const text = boardConstraintsFile('top', ports, from).text;
  for (const id of ['colorlight-i5', 'machxo3-sk', 'step-mxo2', 'tangprimer20k', 'gatemate-evb']) for (const generics of [['LED_LOW'], []]) {
    const to = boardOf(id), r = C.remapConstraints({ text, fromDevice: from.device, from, to, top: 'top', ports, generics });
    assert.deepEqual(locs(readPins(to.device, r.text, { ports }).assignments), locs(boardAutoAssign(ports, to, { byDirection: true, generics }).assignments), `${id} ${generics}`);
    assert.deepEqual([r.kept.length, r.unassigned], [8, []], id);
  }
});

test('#11829 from its own chip, and from a pin that no part of the old board has: to every board, and back, the pins Auto-assign gives', () => {
  const boardOf = (id) => boardOfProject({ board: id, device: resolveBoard(id).device }), lone = C.resolveTarget({ device: { family: 'spartan3e', part: 'xc3s500e', package: 'fg320', speed: '-4' } }).device;
  const ports = [{ name: 'clk', dir: 'in', width: 1, msb: null, lsb: null, bus: false }, { name: 'led', dir: 'out', width: 2, msb: 1, lsb: 0, bus: true }];
  const locs = (a) => Object.entries(a).filter(([, x]) => x.loc).map(([net, x]) => `${net} ${x.loc.toUpperCase()}`).sort(), ucf = (clk, a, b) => `NET "clk" LOC = "${clk}";\nNET "led<0>" LOC = "${a}";\nNET "led<1>" LOC = "${b}";\n`;
  const ids = BOARDS.filter((b) => !b.arch && b.device?.part && b.resources?.length).map((b) => b.id), basys2 = boardOf('basys2'), led = basys2.resources.find((r) => r.name === 'led').pins;
  assert.ok(ids.length > 40 && ids.includes('basys2') && ids.includes('icestick'), `${ids.length} boards`);
  for (const id of ids) {
    const to = boardOf(id), auto = locs(boardAutoAssign(ports, to, { byDirection: true }).assignments);
    const chip = C.remapConstraints({ text: ucf('C9', 'A4', 'A6'), fromDevice: lone, from: null, to, top: 'top', ports });
    assert.deepEqual([chip.kept, locs(readPins(to.device, chip.text, { ports }).assignments)], [[], auto], `${id}: from a chip`);
    // (led<1> on a pin of the Basys2's package that its board names nowhere)
    const free = C.remapConstraints({ text: ucf('B8', led[0], 'A1'), fromDevice: basys2.device, from: basys2, to, top: 'top', ports });
    assert.ok(!free.kept.includes('led<1>'), `${id}: ${free.kept}`);
    assert.deepEqual([free.unassigned, free.kept.length + free.auto.length], [chip.unassigned, chip.auto.length], id);
    // (and back to the Basys2, from this board's own file with a pin that is on no board)
    const text = chip.text.replaceAll(readPins(to.device, chip.text, { ports }).assignments['led<1>']?.loc ?? '\0', 'ZZ9');
    assert.deepEqual(C.remapConstraints({ text, fromDevice: to.device, from: to, to: basys2, top: 'top', ports }).unassigned, [], `${id}: back`);
  }
});
