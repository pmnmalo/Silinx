// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Change… a device (#7604, core/device-change.js): an FPGA board of the bench replaced by another, its adaptations. The
// boards it can become (any family's, its own left out); its interfaces on the same connector of the new board, else its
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

const EX = new URL('../examples/uart-fpga-pico/', import.meta.url);
const bench = () => normalizeCircuit(JSON.parse(fs.readFileSync(new URL('bench/bench.circ.json', EX), 'utf8')));
// a board's connector pin's package pin, from its bench part (the reference)
const locOf = (board, name) => BOARD_PARTS.find((d) => d.board === board).pins.find((q) => q.name === name).loc.toUpperCase();
const pinAt = (p, name) => { const q = partPins(p).find((x) => x.name === name); return [q.x, q.y]; };

test('#7604 the boards an FPGA device can become: every FPGA board of the bench and its variants, its own left out; none of a processor', () => {
  const p = bench().parts.find((x) => x.label === 'fpga'), t = C.fpgaTargets(p);
  assert.ok(t.some((x) => x.board === 'basys2' && x.variant === '100'), 'its other variant');
  assert.ok(!t.some((x) => x.board === 'basys2' && x.variant === '250'), 'not itself');
  for (const b of ['nexys2', 'basys3', 'arty-a7', 'icebreaker', 'ulx3s', 'tangnano9k', 'de10-lite']) assert.ok(t.some((x) => x.board === b), b);
  assert.ok(!t.some((x) => ['pico', 'arduino-uno', 'esp32-devkitc'].includes(x.board)), 'no processor board');
  assert.deepEqual(t.filter((x) => x.board === 'nexys2').map((x) => [x.variant, x.label]), [['500', 'Nexys2-500 (XC3S500E)'], ['1200', 'Nexys2-1200 (XC3S1200E)']]);
  assert.equal(C.isFpgaDevice(bench().parts.find((x) => x.label === 'pico')), false);
  assert.equal(C.isFpgaDevice({ id: 'U1', type: 'chip:xc3s250e-cp132' }), true, 'a device\'s own chip');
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
  assert.deepEqual({ ...p }, { ...rest, type: 'fpga-basys3', constraints: 'fpga/uart.xdc' });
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
  // (the iCEBreaker: its uart moved to P1A, its pins there; the bits it has no pin for listed)
  ({ to, r } = remap('icebreaker', new Map([['JA', 'P1A']])));
  const b = readPins(to.device, r.text).assignments;
  assert.equal(b.tx.loc, locOf('icebreaker', 'P1A2'));
  assert.deepEqual(r.unassigned, ['led<7>', 'led<6>', 'led<5>', 'seg<2>', 'seg<1>']);
  assert.deepEqual(new Set(Object.values(b).map((x) => x.loc)).size, Object.keys(b).length, 'no pin given twice');
  assert.equal(C.constraintsLines('fpga', 'fpga/uart.pcf', r, to.name)[1], 'WARNING: fpga: no pin of the 1BitSquared iCEBreaker for led<7>, led<6>, led<5>, seg<2>, seg<1> (I/O Pin Planning)');
  // (no constraints before: Auto-assign alone)
  const n = C.remapConstraints({ text: null, from, to: C.resolveTarget({ board: 'nexys2' }).board, top: 'uart', ports });
  assert.equal(n.kept.length, 0);
  assert.ok(n.auto.includes('led<0>'));
});

test('#7604 its refusals: no such part, no FPGA, the board it is, no FPGA board, no such variant', () => {
  const m = bench();
  assert.deepEqual(C.changedBenchPart(m, 'Z9', { board: 'nexys2' }), { error: 'no part Z9 on the bench' });
  assert.deepEqual(C.changedBenchPart(m, 'M1', { board: 'nexys2' }), { error: 'pico (Raspberry Pi Pico) is no FPGA device: Change… changes an FPGA board for another' });
  assert.deepEqual(C.changedBenchPart(m, 'F1', { board: 'basys2' }), { error: 'fpga is a Digilent Basys2 (250) already' });
  assert.deepEqual(C.changedBenchPart(m, 'F1', { board: 'pico' }), { error: '\'pico\' is no FPGA board of the bench (list_devices: an FPGA board)' });
  assert.deepEqual(C.changedBenchPart(m, 'F1', { board: 'nexys2', variant: '9' }), { error: 'the Digilent Nexys2 has no variant \'9\' (500, 1200)' });
});
