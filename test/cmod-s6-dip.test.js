// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Cmod S6's 48 DIP pins (#10748), each figure written here from Digilent's schematic 500-282 (sheets 1 and 3): its `pio`
// resource, its bench part's pins, in a breadboard's holes; the examples' parts on them; a circuit saved before they were
// pins keeps each wire on its clock, LED or button.
import '../scripts/web-import-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PARTS, partPins, withPinout } from '../core/circuit-parts.js';
import { partInfo } from '../core/circuit-part-info.js';
import { BOARD_ART, CMOD_S6_PIO } from '../core/circuit-boards.js';
import { newCircuit, normalizeCircuit } from '../core/circuit.js';
import { circuitNets } from '../core/circuit-net.js';
import { checkCircuit } from '../core/circuit-check.js';
import { createCircuitSim } from '../core/circuit-sim.js';
import { resolveBoard } from '../core/devices.js';
import { boardAutoAssign } from '../packages/silinx-fpga/src/parts.js';
import { exampleBoardBench } from '../core/board-example-bench.js';
import { DESIGNS } from './bare-boards-lib.mjs';
import { EXAMPLES, example } from './examples-lib.mjs';
import { findBoard } from '../server/devices.js';

const { cmodS6Art } = await import('../web/js/emulator-cmod-s6.js');
const TYPE = 'fpga-cmod-s6', D = PARTS[TYPE];
// the schematic's: DIP pin and FPGA ball
const SHEET = { 1: 'P5', 2: 'N5', 3: 'N6', 4: 'P7', 5: 'P12', 6: 'N12', 7: 'L14', 8: 'L13', 9: 'K14', 10: 'K13', 11: 'J14', 12: 'J13', 13: 'H14', 14: 'H13', 15: 'F14', 16: 'F13',
  17: 'G14', 18: 'G13', 19: 'E14', 20: 'E13', 21: 'D14', 22: 'D13', 23: 'C13', 26: 'A3', 27: 'B3', 28: 'A2', 29: 'B1', 30: 'C1', 31: 'D1', 32: 'D2', 33: 'E1', 34: 'E2', 35: 'F1', 36: 'F2',
  37: 'H1', 38: 'H2', 39: 'G1', 40: 'G2', 41: 'J1', 42: 'J2', 43: 'K1', 44: 'K2', 45: 'L1', 46: 'L2', 47: 'M1', 48: 'M2' };
const DIP = D.pins.filter((p) => !p.onboard);

test('#10748 the DIP by the schematic: 46 I/O, each its ball at 3.3 V, 24 VU, a supply\'s input, 25 GND; no ball the clock\'s, an LED\'s or a button\'s', () => {
  assert.deepEqual([D.title, D.kind, D.board, D.dip, DIP.length], ['Digilent Cmod S6', 'board', 'cmod-s6', 48, 48]);
  assert.deepEqual(DIP.map((p) => p.n), Array.from({ length: 48 }, (_, i) => i + 1));
  const io = DIP.filter((p) => p.dir === 'board');
  assert.deepEqual(Object.fromEntries(io.map((p) => [p.n, p.loc])), SHEET);
  assert.ok(io.every((p) => p.name === `PIO${p.n}` && p.volts === 3.3));
  assert.deepEqual(DIP.filter((p) => p.dir !== 'board').map((p) => [p.n, p.name, p.dir, !!p.supply]), [[24, 'VU', 'nc', false], [25, 'GND', 'gnd', true]]);
  const b = findBoard('cmod-s6'), pio = b.resources.find((r) => r.name === 'pio');
  assert.deepEqual([pio.group, pio.dir, pio.iostandard, pio.pins], ['Headers', 'inout', 'LVCMOS33', CMOD_S6_PIO.map((n) => SHEET[n])]);
  assert.deepEqual([pio.pins[0], pio.pins[22], pio.pins[23], pio.pins[45]], ['P5', 'C13', 'A3', 'M2'], 'as its label says: pins 1, 23, 26, 48');
  const all = b.resources.flatMap((r) => r.pins);
  assert.equal(new Set(all).size, all.length);
  assert.match(partInfo(TYPE).about, /^Its DIP pins \(PIO1…PIO48/);
});

test('#10748 the DIP\'s places: with the USB at the left, pin 1 upper right, 24 upper left, 25 lower left, 48 lower right, 0.6 inch apart, each on the drawing\'s own', () => {
  assert.deepEqual([1, 24, 25, 48].map((n) => [DIP[n - 1].dx, DIP[n - 1].dy]), [[24, 0], [1, 0], [1, 6], [24, 6]]);
  assert.equal(new Set(DIP.map((p) => `${p.dx},${p.dy}`)).size, 48);
  const a = BOARD_ART['cmod-s6'], holes = new Set([...cmodS6Art(findBoard('cmod-s6')).matchAll(/<circle cx="(\d+)" cy="(\d+)" r="9"/g)].map((m) => `${m[1]},${m[2]}`));
  assert.equal(holes.size, 48);
  assert.deepEqual(DIP.filter((p) => !holes.has(`${a.pin1[0] + p.dx * a.pitch},${a.pin1[1] + p.dy * a.pitch}`)).map((p) => p.name), []);
});

test('#10748 on a breadboard: every DIP pin in a hole, its own I/O in none; its GND joins the − rail, its VU gives no supply', () => {
  const m = normalizeCircuit({ ...newCircuit('cmod'), parts: [...newCircuit('cmod').parts, { id: 'F1', type: TYPE, x: 0, y: 2 }] });
  const nets = circuitNets(m), part = m.parts.find((p) => p.id === 'F1'), pins = partPins(part);
  for (const q of pins.filter((p) => !p.onboard)) assert.equal(nets.at.get(`${q.x},${q.y}`).holes.length, 1, `${q.name} in a hole`);
  assert.deepEqual(pins.filter((p) => p.onboard && nets.at.get(`${p.x},${p.y}`)?.holes.length).map((p) => p.name), []);
  const gnd = pins.find((p) => p.name === 'GND'), w = normalizeCircuit({ ...m, wires: [...m.wires, { id: 'g', points: [[gnd.x, gnd.y + 1], [2, -3]], color: 'black' }] });
  assert.deepEqual(checkCircuit(w).map((d) => d.message), []);
  const sim = createCircuitSim(w);
  sim.run();
  assert.deepEqual([sim.pin('F1', 25), sim.pin('F1', 24), sim.pin('F1', 1), sim.shorts()], ['0', 'Z', 'Z', []]);
});

test('#10748 the examples: every port of each on a pin, those the board has no part for on the DIP, no pin twice', () => {
  const r = resolveBoard('cmod-s6'), b = { ...r.board, device: r.device, resources: r.resources }, own = new Set(b.resources.filter((x) => x.name !== 'pio').flatMap((x) => x.pins));
  const dip = {};
  for (const d of DESIGNS) {
    const { assignments } = boardAutoAssign(d.ports, b, { byDirection: true, generics: d.generics });
    const nets = d.ports.flatMap((p) => (p.msb === null ? [p.name] : Array.from({ length: p.width }, (_, k) => `${p.name}<${Math.min(p.msb, p.lsb) + k}>`)));
    const locs = nets.map((n) => assignments[n]?.loc);
    assert.deepEqual(nets.filter((n, i) => !locs[i]), [], d.name);
    assert.equal(new Set(locs).size, locs.length, d.name);
    dip[d.name.replace('-fpga', '')] = locs.filter((l) => !own.has(l)).length;
  }
  assert.deepEqual(dip, { gates: 2, traffic: 17, blinky: 20, pong: 20, stopwatch: 19, clock: 20, vga: 13, isqrt: 18, uart: 18, micro80: 22, lock: 21, selftest: 26 });
});

test('#10748 New Project\'s bench of each example on it: the switches, the display, buttons 2 and 3 and LEDs 4 to 7 it uses on the DIP, a supply of its own, no warning', async () => {
  const made = {};
  for (const name of EXAMPLES) {
    const { dir, project } = example(name), files = Object.fromEntries([...project.files.map((f) => f.path), project.constraints].filter((f) => f && fs.existsSync(path.join(dir, f))).map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));
    const text = await exampleBoardBench({ ...project, board: 'cmod-s6', device: resolveBoard('cmod-s6').device }, files), m = text && JSON.parse(text);
    if (!m) continue;
    made[name] = m;
    assert.deepEqual(checkCircuit(m).filter((d) => d.severity !== 'info').map((d) => d.message), [], name);
  }
  assert.deepEqual(Object.keys(made), EXAMPLES);
  const labels = (name) => made[name].parts.map((p) => p.label ?? '').filter((l) => /^(led|btn|sw|digit)/.test(l)).sort();
  // (blinky's light is on the board's own four LEDs, #10321)
  assert.deepEqual(labels('blinky-fpga'), ['digit0', 'digit1', 'digit2', 'digit3', 'sw[0]', 'sw[1]', 'sw[2]', 'sw[3]']);
  assert.deepEqual(labels('selftest-fpga'), ['btn2', 'btn3', 'digit0', 'digit1', 'digit2', 'digit3', 'led4', 'led5', 'led6', 'led7', ...Array.from({ length: 8 }, (_, k) => `sw[${k}]`)]);
  assert.ok(made['blinky-fpga'].parts.some((p) => p.type === 'supply'), 'its VU gives none');
});

// the own I/O's places in the drawing's pixels, 36 a step, from its corner, the part's place then: since #10827, and before it as
// v16.0.3 had them
const BEFORE = { CLK: [262, 149], LED0: [656, 157], LED1: [656, 128], LED2: [656, 99], LED3: [656, 70], BTN0: [752, 90], BTN1: [874, 90] };
const FIRST = { ...BEFORE, CLK: [334, 149], BTN1: [838, 90] };
const round = (v) => Math.round(v * 100) / 100 || 0;
const turned = ([x, y], rot) => { for (let k = 0; k < rot; k++) [x, y] = [-y, x]; return [x, y]; };
const bench = (points, rot) => ({ parts: [{ id: 'F1', type: TYPE, x: 100, y: 60, ...(rot ? { rot } : {}) }],
  wires: points.map((p, i) => { const [x, y] = turned(p, rot); return { id: `w${i}`, points: [[round(100 + x), round(60 + y)], [500 + i, 500]] }; }) });

test('#10748 a circuit saved before: a wire on each of the board\'s own I/O still on it, the board turned or not; read again, the same; one saved now, on every pin, left alone', () => {
  assert.equal(withPinout({ id: 'F1', type: TYPE, x: 0, y: 0 }).pinout, undefined, 'no mark: no pin\'s place now is where another was');
  for (const rot of [0, 1, 2, 3]) for (const [what, at] of [['since #10827', BEFORE], ['before it', FIRST], ['now', null]]) {
    const pins = D.pins.filter((p) => !at || p.onboard), m = normalizeCircuit(bench(pins.map((p) => (at ? at[p.name].map((v) => v / 36) : [p.dx, p.dy])), rot));
    assert.equal(pins.length, at ? 7 : 55);
    assert.deepEqual(m.wires.map((w) => w.points[0]), pins.map((p) => { const [x, y] = turned([p.dx, p.dy], rot); return [round(100 + x), round(60 + y)]; }), `turned ${rot}, ${what}`);
    const nets = circuitNets(m).nets;
    assert.deepEqual(m.wires.map((w) => nets.find((n) => n.wires.includes(w.id)).pins.map((p) => p.name).join()), pins.map((p) => p.name), `turned ${rot}, ${what}`);
    assert.deepEqual(normalizeCircuit(JSON.parse(JSON.stringify(m))), m, `turned ${rot}, ${what}: moved once`);
    assert.deepEqual(checkCircuit(m).map((d) => d.message), pins.map((_, i) => `The wire w${i}'s end (${500 + i},500) joins nothing`));
  }
});
