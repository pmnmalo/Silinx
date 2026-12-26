// The boards as a circuit's parts (#5215, core/circuit-boards.js): the Arduino Uno and Nano and the FPGA boards, their
// pins against the boards' own descriptions (the System's MCU_BOARDS, core/boards.js's Pmod connectors), a Nano on a
// breadboard, a board powering the breadboard (Try it, the check, the HDL in VHDL and in Verilog, compiled, elaborated and
// simulated with no warnings), its other pins driving nothing; the library, the part's details, its id.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PARTS as ALL_PARTS, PART_ORDER, partDef, partPins, partsList, partCorners } from '../core/circuit-parts.js';
import { BOARD_PARTS as ALL_BOARDS, BOARD_ART, PMOD_W, VGA_OVER, RD_PMODS, terasicGpio40, CMOD_A7_PIO } from '../core/circuit-boards.js';
import { MCU_BOARDS } from '../core/bench-doc.js';
import { BOARDS } from '../core/boards.js';
import { ORANGECRAB_J1, ORANGECRAB_J2, I5_HEADER_PADS, I5_PMODS } from '../core/boards-ulx3s.js';
import { PRIMER20K_PMODS, PRIMER20K_PMOD_COLS, PRIMER25K_PMODS, PRIMER25K_J3, PRIMER25K_PMOD_AT } from '../core/boards-tangnano9k.js';
import { normalizeCircuit, newCircuit, newId } from '../core/circuit.js';
import { circuitNets } from '../core/circuit-net.js';
import { checkCircuit } from '../core/circuit-check.js';
import { createCircuitSim } from '../core/circuit-sim.js';
import { generateCircuit } from '../core/circuit-hdl.js';
import { partInfo } from '../core/circuit-part-info.js';
import { EXPORTED_PARTS } from '../core/kicad-export.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { addPart } from '../core/circuit-edit.js';
import { designChecks } from '../core/lint.js';
import { PIM_PINS } from '../packages/silinx-pic24/src/index.js';

// (the development build's channel: the boards are the Systems', #5202; a release's set where it is tested)

// (the boards' connectors: an FPGA board's own I/O's pins after them left out, #8931: test/board-io-pins.test.js's)
const connectors = (d) => (d.kind === 'board' ? { ...d, pins: d.pins.filter((q) => !q.onboard) } : d);
const PARTS = Object.fromEntries(Object.entries(ALL_PARTS).map(([k, d]) => [k, connectors(d)])), BOARD_PARTS = ALL_BOARDS.map(connectors);
const pinOf = (type, name) => PARTS[type].pins.find((p) => p.name === name);
const lines = (ds) => ds.map((d) => `${d.severity}: ${d.message}`);

test('#10917 a header\'s SCL and SDA are the board\'s own I²C\'s pins, joined to them on the board: a program\'s pin on them is that one', () => {
  const at = {};
  for (const b of MCU_BOARDS) {
    const d = PARTS[b.id], own = d?.pins.filter((p) => ['SCL', 'SDA'].includes(p.name)) ?? [];
    if (!own.length) continue;
    at[b.id] = own.map((p) => p.as);
    const joined = own.map((p) => d.bridges.filter((g) => g.includes(p.n)).flatMap((g) => g.map((n) => d.pins.find((q) => q.n === n).name)).filter((n) => n !== p.name));
    assert.deepEqual(joined, own.map((p) => [p.as]), `${b.id}: its bridges`);
    const row = b.i2cs?.Wire ?? b.headerI2c;   // (its row's: none is the Uno's by default)
    assert.deepEqual([at[b.id], own.map((p) => p.dir)], [[row.scl, row.sda], ['board', 'board']], b.id);
  }
  // (Arduino's pinouts)
  assert.deepEqual(at, { 'arduino-uno': ['A5', 'A4'], 'arduino-mega': ['D21', 'D20'], 'arduino-leonardo': ['D3', 'D2'], 'uno-r4-minima': ['A5', 'A4'], 'uno-r4-wifi': ['A5', 'A4'] });
});

test('#5215 the Arduinos\' pins are their boards\' (the System\'s): every digital and analog pin, its level, SDA and SCL', () => {
  for (const b of MCU_BOARDS.filter((x) => x.arch === 'avr')) {
    const d = ALL_PARTS[b.id];   // (a Pro Mini's A4 to A7 too, inside it, #10121)
    assert.equal(d.kind, 'board');
    assert.equal(d.board, b.id);
    const io = d.pins.filter((p) => p.dir === 'board' && !['SCL', 'SDA'].includes(p.name));
    assert.deepEqual(io.map((p) => p.name).sort(), b.pins.filter((p) => p !== b.led).sort(), `${b.id}: its board's pins, each once`);   // (a Pro Micro's RX LED's on no header)
    for (const p of io) assert.equal(p.volts, b.vio, `${b.id} ${p.name}: at the board's ${b.vio} V`);
    assert.deepEqual(io.filter((p) => p.inputOnly).map((p) => p.name), b.inputOnly ?? [], `${b.id}: its inputs only`);
    // its supply's terminals: 5V, 3V3, GND (a Pro Mini's and a Pro Micro's VCC alone, their own voltage)
    assert.deepEqual([...new Set(d.pins.filter((p) => p.supply).map((p) => `${p.name} ${p.dir}`))].sort(), /^(arduino-pro-mini(-3v3)?|pro-micro(-3v3)?)$/.test(b.id) ? ['GND gnd', 'VCC vcc'] : ['3V3 vcc', '5V vcc', 'GND gnd']);
    // its numbers 1…n, no two pins on one point
    assert.deepEqual(d.pins.map((p) => p.n), d.pins.map((_, i) => i + 1));
    assert.equal(new Set(d.pins.map((p) => `${p.dx},${p.dy}`)).size, d.pins.length);
  }
  // the Uno's SDA and SCL are its Wire's A4 and A5, joined inside it
  const uno = PARTS['arduino-uno'], wire = MCU_BOARDS[0].i2cs.Wire;
  for (const [s, a] of [['SDA', wire.sda], ['SCL', wire.scl]]) assert.ok(uno.bridges.some((x) => x.includes(pinOf('arduino-uno', s).n) && x.includes(pinOf('arduino-uno', a).n)), `${s} joined to ${a}`);
  // (its headers 1.9 inch apart; a Nano a DIP-30 0.6 inch wide: pin 1 D1 across from pin 30 VIN)
  assert.deepEqual([...new Set(uno.pins.map((p) => p.dy))], [0, 19]);
  assert.deepEqual([pinOf('arduino-nano', 'D1'), PARTS['arduino-nano'].pins[29]].map((p) => [p.n, p.name, p.dx, p.dy]), [[1, 'D1', 0, 0], [30, 'VIN', 0, -6]]);
});

test('#5215 the FPGA boards\' Pmod pins are their package pins in the board\'s description, at 3.3 V', () => {
  // (the S3A Starter's accessory headers and the Papilio One's wings: their own test; the S3E Starter, the S3 Starter and
  // the Elbert V2 no pins, #6610)
  const OWN = ['s3a-starter', 'papilio-one', 's3e-starter', 's3-starter', 'elbert-v2', 'mimas-v2', 'cmod-s6', 'cmod-a7', 'icebreaker', 'ulx3s', 'step-mxo2', 'machxo3-sk', 'crosslink-nx-evn', 'certus-nx-versa', 'tangnano9k', 'tangnano20k', 'tangnano4k', 'tangnano1k', 'tangprimer20k', 'tangprimer25k', 'de1-soc', 'de10-nano', 'de2-115', 'de10-lite', 'de0-cv', 'de0-nano', 'gatemate-evb', 'edge-spartan6', 'upduino', 'orangecrab', 'colorlight-i5', 'boolean', 'urbana', 'icestick', 'icestick-vga', ...Object.keys(VGA_OVER)];   // (the Mimas V2 and the Cmod S6 no pins either, #6612; the EDGE's J5, #6750; the UPduino v3, #6638; the OrangeCrab, #6893)
  for (const d of BOARD_PARTS.filter((x) => x.type.startsWith('fpga-') && !OWN.includes(x.board))) {
    const b = BOARDS.find((x) => x.id === d.board);
    const io = d.pins.filter((p) => p.dir === 'board');
    for (const p of io) assert.equal(p.volts, 3.3, `${d.type} ${p.name}`);
    assert.equal(new Set(io.map((p) => p.loc)).size, io.length, `${d.type}: each package pin once`);
    const conns = [...new Set(io.map((p) => p.name.replace(/\d+$/, '').toLowerCase()))];
    // (in the board's order on it: the Zybo Z7's along its bottom edge, then its right edge's JA, #6433; its Pmods its
    // description's "Headers")
    assert.deepEqual([...conns].sort(), b.resources.filter((r) => r.group === 'Pmod' || /^Pmod /.test(r.label ?? '')).map((r) => r.name).sort(), `${d.type}: every Pmod of the board`);
    for (const id of conns) {
      const res = b.resources.find((r) => r.name === id), J = id.toUpperCase();
      const mine = io.filter((p) => p.name.startsWith(J)).map((p) => p.loc);
      if (d.board === 'basys2' && id === 'ja') {
        // (the Basys2's JA1 and JA4 its JA resource's, JA2 and JA3 its UART's: tx and rx, a PmodUSBUART's)
        const one = (name) => b.resources.find((r) => r.name === name).pins[0];
        assert.deepEqual(mine, [res.pins[0], one('tx'), one('rx'), res.pins[1]]);
        assert.match(b.resources.find((r) => r.name === 'tx').label, /JA2/);
        assert.match(b.resources.find((r) => r.name === 'rx').label, /JA3/);
      } else assert.deepEqual(mine, res.pins, `${d.type} ${J}: its resource's pins, in order`);
    }
  }
  // a 12-pin Pmod's names (the Nexys2's): 1–4 and 7–10, GND and 3V3 in each row
  assert.deepEqual(PARTS['fpga-nexys2'].pins.slice(0, 12).map((p) => p.name), ['JA1', 'JA2', 'JA3', 'JA4', 'GND', '3V3', 'JA7', 'JA8', 'JA9', 'JA10', 'GND', '3V3']);
  assert.deepEqual(PARTS['fpga-basys2'].pins.slice(0, 6).map((p) => p.name), ['JA1', 'JA2', 'JA3', 'JA4', 'GND', '3V3']);
});

test('#6610 the Spartan-3 boards: the S3A Starter\'s accessory headers, the Papilio One\'s wings (their package pins, their supplies); the others no pins', () => {
  const b = (id) => BOARDS.find((x) => x.id === id), res = (id, r) => b(id).resources.find((x) => x.name === r).pins;
  const at = (t) => PARTS[t].pins.map((p) => [p.name, p.dx, p.dy, p.loc ?? p.dir]);
  // (J18, J20 and J19 upright on its right edge, top to bottom IO1..IO4, GND, VCCO at 3.3 V; J19 left of J20)
  const s3a = PARTS['fpga-s3a-starter'];
  assert.deepEqual(at('fpga-s3a-starter').slice(0, 6), [['J18_1', 0, 0, 'AA21'], ['J18_2', 0, 1, 'AB21'], ['J18_3', 0, 2, 'AA19'], ['J18_4', 0, 3, 'AB19'], ['GND', 0, 4, 'gnd'], ['3V3', 0, 5, 'vcc']]);
  for (const [r, J, dx, dy] of [['j18_io', 'J18_', 0, 0], ['j20_io', 'J20_', 0, -8], ['j19_io', 'J19_', -1, -8]]) {
    assert.deepEqual(s3a.pins.filter((p) => p.name.startsWith(J)).map((p) => p.loc), res('s3a-starter', r), J);
    assert.deepEqual(s3a.pins.filter((p) => p.name.startsWith(J)).map((p) => [p.dx, p.dy]), [0, 1, 2, 3].map((i) => [dx, dy + i]), J);
  }
  assert.ok(s3a.pins.filter((p) => p.dir === 'board').every((p) => p.volts === 3.3));
  // (each wing's signals a column of 16, C's and B's pin 0 at its top, A's at its bottom; B beside A, C (Wing2) 21 pitches
  // left of B; each one's supplies a column beside it, #10720: test/wrong-pin-boards.test.js)
  const pap = PARTS['fpga-papilio-one'];
  assert.deepEqual(pap.pins.length, 72);
  assert.deepEqual(pap.pins.slice(0, 24).map((p) => p.name), ['GND', '2V5', '3V3', '5V', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', '5V', '3V3', '2V5', 'GND', 'A8', 'A9', 'A10', 'A11', 'A12', 'A13', 'A14', 'A15']);
  for (const [r, L, dx] of [['wing_a', 'A', 0], ['wing_b', 'B', -1], ['wing_c', 'C', -22]]) {
    const io = pap.pins.filter((p) => p.dir === 'board' && p.name[0] === L);
    assert.deepEqual(io.map((p) => p.loc), res('papilio-one', r), L);
    assert.ok(io.every((p) => p.dx === dx && p.volts === 3.3), L);
  }
  assert.deepEqual(pap.pins.filter((p) => p.supply && p.conn === 'A').map((p) => `${p.name} ${p.dir} ${p.volts ?? ''}`), ['GND gnd ', '2V5 vcc 2.5', '3V3 vcc 3.3', '5V vcc 5', '5V vcc 5', '3V3 vcc 3.3', '2V5 vcc 2.5', 'GND gnd ']);
  // (the supplies of one name joined: 6 of each, 5 bridges each)
  assert.equal(pap.bridges.length, 20);
  // (their headers drawn, not in their descriptions)
  assert.deepEqual(['s3-starter', 'elbert-v2'].map((id) => [PARTS[`fpga-${id}`].pins.length, PARTS[`fpga-${id}`].title]), [[0, 'Digilent Spartan-3 Starter Board'], [0, 'Numato Elbert V2']]);
  // (#8997: the S3E Starter's J1 over J2 on its right edge, J4 left of J1, by UG230's figures 15-8 to 15-10; its place its top
  // left corner as before, so a bench saved with it keeps its drawing and its wires)
  assert.equal(PARTS['fpga-s3e-starter'].title, 'Xilinx Spartan-3E Starter Kit');
  assert.deepEqual(at('fpga-s3e-starter').slice(0, 6), [['J1_1', 80, 48, 'B4'], ['J1_2', 80, 49, 'A4'], ['J1_3', 80, 50, 'D5'], ['J1_4', 80, 51, 'C5'], ['GND', 80, 52, 'gnd'], ['3V3', 80, 53, 'vcc']]);
  for (const [r, J, dx, dy] of [['j1_io', 'J1_', 80, 48], ['j2_io', 'J2_', 80, 58], ['j4_io', 'J4_', 75, 48]]) {
    const pins = PARTS['fpga-s3e-starter'].pins.filter((p) => p.name.startsWith(J));
    assert.deepEqual(pins.map((p) => p.loc), res('s3e-starter', r), J);
    assert.deepEqual([pins[0].dx, pins[0].dy], [dx, dy], J);
  }
  assert.deepEqual(['s3a-starter', 'papilio-one', 's3e-starter'].map((id) => PARTS[`fpga-${id}`].size), [{ x0: -74.57, y0: -70.76, x1: 3.52, y1: 14 }, { x0: -24.99, y0: -9.9, x1: 2.98, y1: 17.45 }, { x0: 0, y0: 0, x1: 81.9, y1: 70.1 }]);
  assert.match(partInfo('fpga-elbert-v2').about, /not pins of the part/);
});

test('#6612 the Mimas V2 and the Cmod S6: no pins (their headers\' and DIP pins not placed by their descriptions), their bodies their drawings\'', () => {
  assert.deepEqual(['mimas-v2', 'cmod-s6'].map((id) => { const d = PARTS[`fpga-${id}`]; return [d.title, d.pins.length, d.bridges.length, d.size]; }),
    [['Numato Mimas V2', 0, 0, { x0: 0, y0: 0, x1: 47.24, y1: 28.77 }], ['Digilent Cmod S6', 0, 0, { x0: 0, y0: 0, x1: 26, y1: 7 }]]);
  assert.match(partInfo('fpga-mimas-v2').about, /^Its headers \(P6…P9\) drawn, not pins of the part/);
  assert.match(partInfo('fpga-cmod-s6').about, /^Its DIP pins drawn, not pins of the part/);
});

test('#6617 the Lattice and Gowin boards alone: their headers\' pins from core/circuit-boards.js\'s tables, each its FPGA pin; their kits\' resources on them', () => {
  const at = (t, ...names) => names.map((n) => { const p = PARTS[t].pins.find((q) => q.name === n); return [p.dx, p.dy, p.loc ?? p.dir]; });
  // (the Tang Nano 9K's J7 along its top edge, J6 9 pitches under it, left to right; its 5V, GND and 3V3 on J7)
  assert.deepEqual(at('fpga-tangnano9k', 'J7_1', 'J7_17', '5V', 'GND', '3V3', 'J6_1', 'J6_24'), [[0, 0, '63'], [16, 0, '70'], [17, 0, 'vcc'], [22, 0, 'gnd'], [23, 0, 'vcc'], [0, 9, '38'], [23, 9, '69']]);
  // (#6641: the Tang Nano 20K's J5 along its top edge, J6 8 pitches under it, pin 1 of each at its USB-C's end; its 5V, GND
  // and 3V3 on both, as its pinout diagram has them)
  assert.deepEqual(at('fpga-tangnano20k', 'J5_3', 'J5_14', 'J5_20', 'J6_1', 'J6_6', 'J6_18'), [[2, 0, '76'], [13, 0, '79'], [19, 0, '52'], [0, 8, '73'], [5, 8, '15'], [17, 8, '18']]);
  assert.deepEqual(PARTS['fpga-tangnano20k'].pins.filter((p) => p.supply).map((p) => [p.name, p.dx, p.dy]),
    [['5V', 0, 0], ['GND', 1, 0], ['GND', 14, 0], ['3V3', 15, 0], ['3V3', 18, 8], ['GND', 19, 8]]);
  assert.equal(PARTS['fpga-tangnano20k'].pins.length, 40);
  // (#6961: the Tang Nano 4K's P7 along its top edge, P6 8 pitches under it, pin 1 of each at its HDMI's end, the right, as
  // LiteX's board numbers them; its 5V, GND and 3V3 as its pinout diagram has them, its 1V8 and 2V5 drawn, not pins; each pin at
  // its bank's volts)
  const volts = (t, ...names) => names.map((n) => PARTS[t].pins.find((q) => q.name === n).volts);
  assert.deepEqual(at('fpga-tangnano4k', 'P7_1', 'P7_5', 'P7_15', 'P7_22', 'P6_1', 'P6_12', 'P6_16', 'P6_22'),
    [[0, 0, '31'], [-4, 0, '10'], [-14, 0, '44'], [-21, 0, '14'], [0, 8, '30'], [-11, 8, '13'], [-15, 8, '33'], [-21, 8, '15']]);
  assert.deepEqual(volts('fpga-tangnano4k', 'P7_1', 'P7_5', 'P6_8', 'P6_16', 'P7_22'), [2.5, 3.3, 1.8, 2.5, 1.8]);
  assert.deepEqual(PARTS['fpga-tangnano4k'].pins.filter((p) => p.supply).map((p) => [p.name, p.dx, p.dy, p.volts ?? null]),
    [['3V3', -16, 0, 3.3], ['GND', -18, 8, null], ['GND', -19, 8, null], ['5V', -20, 8, 5]]);
  assert.equal(PARTS['fpga-tangnano4k'].pins.length, 42);
  assert.deepEqual(PARTS['fpga-tangnano4k'].bridges, [[41, 42]]);   // (its two GND, P6_19 and P6_20)
  assert.equal(PARTS['fpga-tangnano4k'].pins.some((p) => /^(1V8|2V5)$/.test(p.name) || /^(1V8|2V5)$/.test(p.loc ?? '')), false);
  // (#6984: the Tang Nano 1K's P5 along its top edge, P4 7 pitches under it, pin 1 of each at its LCD connector's end, the right;
  // its 5V, GND and 3V3 as its schematic has them, its BL702's BL_IO23, 26 and 27 drawn, not pins)
  assert.deepEqual(at('fpga-tangnano1k', 'P5_1', 'P5_12', 'P5_20', 'P4_1', 'P4_10', 'P4_15', 'P4_20'),
    [[0, 0, '31'], [-11, 0, '40'], [-19, 0, '44'], [0, 7, '28'], [-9, 7, '10'], [-14, 7, '47'], [-19, 7, '13']]);
  assert.deepEqual(PARTS['fpga-tangnano1k'].pins.filter((p) => p.supply).map((p) => [p.name, p.dx, p.dy, p.volts ?? null]),
    [['3V3', -15, 0, 3.3], ['3V3', -16, 0, 3.3], ['GND', -17, 0, null], ['GND', -18, 0, null], ['GND', -15, 7, null], ['GND', -16, 7, null], ['5V', -17, 7, 5], ['5V', -18, 7, 5]]);
  assert.equal(PARTS['fpga-tangnano1k'].pins.length, 37);
  assert.equal(PARTS['fpga-tangnano1k'].pins.some((p) => /^BL_IO/.test(p.name) || /^BL_IO/.test(p.loc ?? '')), false);
  // (the STEP-MXO2's P1 left to right along its top, P2 right to left along its bottom: its pin 1, GND, bottom right)
  assert.deepEqual(at('fpga-step-mxo2', 'P1_2', 'P1_19', 'P2_2', 'P2_19'), [[1, 0, 'P13'], [18, 0, 'B2'], [18, 6, 'B8'], [1, 6, 'P12']]);
  assert.deepEqual(PARTS['fpga-step-mxo2'].pins.filter((p) => p.supply).map((p) => [p.name, p.dx, p.dy]), [['GND', 0, 0], ['3V3', 19, 0], ['GND', 19, 6], ['3V3', 0, 6]]);
  // (the MachXO3LF Starter Kit's J6 and J8 pins whose balls its user guide gives: pin n (n - 1) / 2 columns left of pin
  // 1, the odd ones on the upper row; J8 four rows under J6)
  assert.deepEqual(at('fpga-machxo3-sk', 'J6_3', 'J6_4', 'J6_28', 'J8_3', 'J8_16'), [[-1, 0, 'T12'], [-1, 1, 'T14'], [-13, 1, 'R8'], [-1, 4, 'H6'], [-7, 5, 'J2']]);   // (J8 four rows under J6, #10763)
  assert.equal(PARTS['fpga-machxo3-sk'].pins.length, 44);   // (its 3V3 and GND, #10771)
  // (the CrossLink-NX Evaluation Board's JP5 upright on its left edge, its odd pins in its outer column; its Pmods upright on
  // its right edge, 53 pitches right, pins 1–6 in their inner column, 9 pitches from one to the next, #9212, #10762)
  assert.deepEqual(at('fpga-crosslink-nx-evn', 'JP5_3', 'JP5_8', 'JP5_40', 'J17_1', 'J17_7', 'J18_1', 'J18_10', 'J19_4'),
    [[0, 1, 'L6'], [1, 3, 'M2'], [1, 19, 'R4'], [53, -7, 'D10'], [54, -7, 'D6'], [53, 2, 'E10'], [54, 5, 'F1'], [53, 14, 'K1']]);
  assert.deepEqual(PARTS['fpga-crosslink-nx-evn'].pins.filter((p) => p.supply).length, 24);
  assert.equal(PARTS['fpga-crosslink-nx-evn'].pins.length, 76);
  // (the Certus-NX Versa's three Pmods along its top edge, 9 pitches apart: PMOD2 (J8), PMOD0 (J5), PMOD1 (J6), pins 1–6 on
  // the inner row, 7–12 over them, #9212)
  assert.deepEqual(at('fpga-certus-nx-versa', 'J8_1', 'J8_10', 'J5_1', 'J5_7', 'J6_4', 'J6_10'), [[0, 0, 'H1'], [3, -1, 'L5'], [9, 0, 'J11'], [9, -1, 'C8'], [21, 0, 'A5'], [21, -1, 'C5']]);
  assert.deepEqual([PARTS['fpga-certus-nx-versa'].pins.filter((p) => p.supply).length, PARTS['fpga-certus-nx-versa'].pins.filter((p) => /^J\d_/.test(p.name)).length], [12, 24]);
  // (the ULX3S's J1: GP n outer, GN n inner, the two supply rows between GP6 and GP7)
  assert.deepEqual(at('fpga-ulx3s', 'GP0', 'GN0', 'GP6', 'GP7', 'GN13'), [[0, 0, 'B11'], [1, 0, 'C11'], [0, 6, 'C6'], [0, 9, 'A6'], [1, 15, 'G5']]);
  // (the iCEBreaker's PMOD1A and PMOD1B along its top edge, pins 1–6 on the inner row, 7–12 on the outer one over it)
  assert.deepEqual(at('fpga-icebreaker', 'P1A1', 'P1A4', 'P1A7', 'P1B1', 'P1B10'), [[0, 0, '4'], [3, 0, '45'], [0, -1, '3'], [10, 0, '43'], [13, -1, '28']]);
  // each of a board's pins once, at 3.3 V; its kit's header resources (the breadboard's LEDs, switches, buttons, display) on its pins
  const KIT = { tangnano9k: ['led', 'sw', 'btn', 'seg', 'dp', 'an'], tangnano20k: ['led', 'sw', 'seg', 'dp', 'an', 'led_n', 'rgb_led'], 'step-mxo2': ['led', 'sw', 'btn', 'seg', 'dp', 'an'], 'machxo3-sk': ['led', 'sw', 'btn', 'seg', 'dp', 'an', 'rx', 'tx'], 'crosslink-nx-evn': ['led', 'sw', 'btn', 'seg', 'dp', 'an', 'rx', 'tx'], 'certus-nx-versa': ['led', 'seg', 'dp', 'an'],
    ulx3s: ['seg', 'dp', 'an'], icebreaker: ['seg', 'dp', 'sw', 'an'], upduino: ['led', 'sw', 'btn', 'rgb_n', 'clk'], orangecrab: ['led', 'sw', 'btn', 'seg', 'dp', 'an'],
    'colorlight-i5': ['led', 'led_n', 'rx', 'tx', 'pmodc', 'pmodd', 'pmode', 'pmodf', 'pmodg', 'pmodh', 'pmodj', 'pmodk', 'pmodl'],
    tangnano4k: ['led', 'sw', 'btn', 'seg', 'dp', 'an'], tangnano1k: ['led', 'sw', 'seg', 'dp'] };
  for (const [id, kit] of Object.entries(KIT)) {
    const d = PARTS[`fpga-${id}`], io = d.pins.filter((p) => p.dir === 'board'), locs = new Set(io.map((p) => p.loc));
    assert.equal(locs.size, io.length, `${id}: each FPGA pin once`);
    // (the Tang Nano 4K's and 9K's at their banks' 1.8, 2.5 and 3.3 V, their pins' I/O standards in the board's description, #6961, #9709)
    const b0 = BOARDS.find((x) => x.id === id), std = (loc) => b0.resources.map((r) => r.pinIostandards?.[loc] ?? (r.pins.includes(loc) ? r.iostandard : null)).find(Boolean);
    if (id === 'tangnano4k' || id === 'tangnano9k') assert.ok(io.every((p) => p.volts === { LVCMOS18: 1.8, LVCMOS25: 2.5, LVCMOS33: 3.3 }[std(p.loc) ?? 'LVCMOS33']), id);
    else assert.ok(io.every((p) => p.volts === 3.3), id);
    const b = BOARDS.find((x) => x.id === id);
    for (const r of kit) for (const loc of b.resources.find((x) => x.name === r).pins) assert.ok(locs.has(loc), `${id} ${r} ${loc}: on a header pin`);
  }
});

test('#6748 the GateMate Evaluation Board alone: its Pmods J17A and J17B its pins, each its FPGA\'s GPIO of bank NB, as DS1003 gives them; its kit\'s display on them', () => {
  const d = PARTS['fpga-gatemate-evb'];
  assert.deepEqual([d.title, d.board, d.kind, d.vio, d.pins.length], ['Cologne Chip GateMate FPGA Evaluation Board', 'gatemate-evb', 'board', 3.3, 24]);
  const at = (...names) => names.map((n) => { const p = d.pins.find((q) => q.name === n); return [p.dx, p.dy, p.loc ?? p.dir]; });
  // (along its top edge, J17B 0.9 inch right of J17A: pins 1–6 on the inner row, 7–12 on the row over it; DS1003 Table 3.9:
  // IO1..IO4 its bank NB's A0..A3 (J17B's A4..A7), IO5..IO8 its B0..B3 (B4..B7))
  assert.deepEqual(at('J17A_1', 'J17A_4', 'J17A_7', 'J17A_10', 'J17B_1', 'J17B_10'), [[0, 0, 'IO_NB_A0'], [3, 0, 'IO_NB_A3'], [0, -1, 'IO_NB_B0'], [3, -1, 'IO_NB_B3'], [9, 0, 'IO_NB_A4'], [12, -1, 'IO_NB_B7']]);
  // (each Pmod row's GND and VPMOD, at 3.3 V: joined inside the board)
  assert.deepEqual(d.pins.filter((p) => p.supply).map((p) => [p.name, p.dx, p.dy, p.volts ?? null]),
    [['GND', 4, 0, null], ['3V3', 5, 0, 3.3], ['GND', 4, -1, null], ['3V3', 5, -1, 3.3], ['GND', 13, 0, null], ['3V3', 14, 0, 3.3], ['GND', 13, -1, null], ['3V3', 14, -1, 3.3]]);
  assert.deepEqual(d.bridges, [[5, 11], [5, 17], [5, 23], [6, 12], [6, 18], [6, 24]]);
  const io = d.pins.filter((p) => p.dir === 'board');
  assert.equal(new Set(io.map((p) => p.loc)).size, 16);
  assert.ok(io.every((p) => p.volts === 3.3));
  // (its kit's display on the Pmods' pins; its LEDs, switches and buttons on bank NA's and SA's connectors, off the grid: not)
  const b = BOARDS.find((x) => x.id === 'gatemate-evb'), locs = new Set(io.map((p) => p.loc)), on = (r) => b.resources.find((x) => x.name === r).pins.every((l) => locs.has(l));
  assert.deepEqual(['seg', 'dp', 'an', 'led', 'sw', 'btn', 'led_n', 'btn_n'].map(on), [true, true, true, false, false, false, false, false]);
  assert.equal(PARTS['fpga-gatemate-evb-vga'].art, 'gatemate-evb');   // (its + VGA board, its own part, #6760)
  assert.match(partInfo('fpga-gatemate-evb').about, /^Its Pmods' pins \(J17A_1…J17A_12, J17B_1…J17B_12/);
  // (its drawing: 160 x 100 mm, 7 pixels a millimetre; its Pmods 0.1 inch apart)
  assert.deepEqual(BOARD_ART['gatemate-evb'], { w: 160 * 7, h: 100 * 7, pitch: 17.78, pin1: [641.2, 89.6] });
});

test('#6755 the Terasic boards: their GPIO headers\' pins (and the DE10-Lite\'s Arduino header\'s), each its FPGA pin, as their user manuals give them', () => {
  const at = (t, ...names) => names.map((n) => { const p = PARTS[t].pins.find((q) => q.name === n); return [p.dx, p.dy, p.loc ?? p.dir]; });
  const B = (id) => BOARDS.find((x) => x.id === id), pins = (id, r) => B(id).resources.find((x) => x.name === r).pins;
  assert.deepEqual(['de10-lite', 'de0-cv', 'de0-nano'].map((id) => { const d = PARTS[`fpga-${id}`]; return [d.title, d.board, d.kind, d.vio, d.pins.length]; }),
    [['Terasic DE10-Lite', 'de10-lite', 'board', 3.3, 64], ['Terasic DE0-CV', 'de0-cv', 'board', 3.3, 80], ['Terasic DE0-Nano', 'de0-nano', 'board', 3.3, 98]]);
  // (a 2 x 20 header: GPIO[0..9] on pins 1–10, 5V at 11, GND at 12, GPIO[10..25] on 13–28, 3V3 at 29, GND at 30, GPIO[26..35]
  // on 31–40; the DE10-Lite's Figure 3-18 and Table 3-7: GPIO_0 PIN_V10, GPIO_35 PIN_AA2)
  assert.deepEqual(terasicGpio40(range36()).map((s) => (typeof s === 'number' ? '.' : s)).join(' '), [...Array(10).fill('.'), '5V', 'GND', ...Array(16).fill('.'), '3V3', 'GND', ...Array(10).fill('.')].join(' '));
  // (the DE10-Lite's JP1 along its top edge, pin 1 left, its odd pins on the inner row)
  assert.deepEqual(at('fpga-de10-lite', 'JP1_1', 'JP1_2', 'JP1_10', 'JP1_13', 'JP1_28', 'JP1_31', 'JP1_40'), [[0, 0, 'PIN_V10'], [0, -1, 'PIN_W10'], [4, -1, 'PIN_V5'], [6, 0, 'PIN_W5'], [13, -1, 'PIN_Y7'], [15, 0, 'PIN_AA7'], [19, -1, 'PIN_AA2']]);
  // (its Arduino header as the Uno's (Figure 3-19, Table 3-8): SCL and SDA its IO15 and IO14, D13…D8, D7…D0, 0.2 inch under
  // JP1; RESET its ARDUINO_RESET_N, its supplies 1.9 inch under them)
  assert.deepEqual(at('fpga-de10-lite', 'SCL', 'SDA', 'D13', 'D8', 'D7', 'D0', 'RESET'), [[1, 2, 'PIN_AA20'], [2, 2, 'PIN_AB21'], [5, 2, 'PIN_AB20'], [10, 2, 'PIN_AB17'], [12, 2, 'PIN_AA12'], [19, 2, 'PIN_AB5'], [7, 21, 'PIN_F16']]);
  assert.deepEqual(PARTS['fpga-de10-lite'].pins.filter((p) => p.supply).map((p) => [p.name, p.dx, p.dy, p.volts ?? null]),
    [['5V', 5, 0, 5], ['GND', 5, -1, null], ['3V3', 14, 0, 3.3], ['GND', 14, -1, null], ['GND', 4, 2, null], ['3V3', 6, 21, 3.3], ['3V3', 8, 21, 3.3], ['5V', 9, 21, 5], ['GND', 10, 21, null], ['GND', 11, 21, null], ['5V', 12, 21, 5]]);
  // (the DE0-CV's GPIO 0 (JP1) and GPIO 1 (JP2) upright, pin 1 at the top, their odd pins on the left, JP2 0.8 inch right of
  // JP1; Figure 3-12: GPIO_0_D0 PIN_N16, GPIO_1_D35 PIN_K16)
  assert.deepEqual(at('fpga-de0-cv', 'JP1_1', 'JP1_2', 'JP1_40', 'JP2_1', 'JP2_40'), [[0, 0, 'PIN_N16'], [1, 0, 'PIN_B16'], [1, 19, 'PIN_T15'], [8, 0, 'PIN_H16'], [9, 19, 'PIN_K16']]);
  // (a header's pins 11, 12, 29 and 30 its supplies; those of one name joined inside the board)
  assert.deepEqual(PARTS['fpga-de0-cv'].pins.filter((p) => p.supply).map((p) => [p.name, p.dx, p.dy]), [['5V', 0, 5], ['GND', 1, 5], ['3V3', 0, 14], ['GND', 1, 14], ['5V', 8, 5], ['GND', 9, 5], ['3V3', 8, 14], ['GND', 9, 14]]);
  assert.equal(PARTS['fpga-de0-cv'].bridges.length, 5);
  // (the DE0-Nano's JP1 along its top edge, JP2 along its bottom edge, its pin 1 at the right (#10730), their GPIO_x_IN0 and IN1 on pins 1 and 3 (Figure
  // 3-8); JP3 upright on its right edge, 3V3 at 1, GPIO_2_IN0..2 at 2–4, GPIO_20..212 at 5–17, the ADC's inputs at 18–25
  // (not pins), GND at 26 (Figure 3-9))
  assert.deepEqual(at('fpga-de0-nano', 'JP1_1', 'JP1_2', 'JP1_3', 'JP1_40', 'JP2_1', 'JP2_40', 'JP3_2', 'JP3_5', 'JP3_17'),
    [[0, 0, 'PIN_A8'], [0, -1, 'PIN_D3'], [1, 0, 'PIN_B8'], [19, -1, 'PIN_B12'], [19, 16, 'PIN_T9'], [0, 17, 'PIN_J14'], [22, 2, 'PIN_E15'], [21, 4, 'PIN_A14'], [21, 10, 'PIN_G15']]);
  assert.deepEqual(PARTS['fpga-de0-nano'].pins.filter((p) => p.supply && p.dx > 20).map((p) => [p.name, p.dx, p.dy]), [['3V3', 21, 2], ['GND', 22, 14]]);
  assert.equal(PARTS['fpga-de0-nano'].pins.some((p) => /^JP3_(1[89]|2[0-5])$/.test(p.name)), false);
  // each FPGA pin once, at 3.3 V; every pin of the headers' resources on a pin
  const ALL = { 'de10-lite': ['gpio', 'arduino_io', 'arduino_reset_n'], 'de0-cv': ['gpio_0', 'gpio_1'], 'de0-nano': ['gpio_0', 'gpio_0_in', 'gpio_1', 'gpio_1_in', 'gpio_2', 'gpio_2_in'] };
  for (const [id, res] of Object.entries(ALL)) {
    const io = PARTS[`fpga-${id}`].pins.filter((p) => p.dir === 'board'), locs = io.map((p) => p.loc);
    assert.equal(new Set(locs).size, io.length, id);
    assert.ok(io.every((p) => p.volts === 3.3), id);
    assert.deepEqual([...locs].sort(), res.flatMap((r) => pins(id, r)).sort(), id);
  }
  assert.deepEqual(['de10-lite', 'de0-cv', 'de0-nano'].map((id) => partInfo(`fpga-${id}`).about.slice(0, 22)), ["Its GPIO header's pins", "Its GPIO headers' pins", "Its GPIO headers' pins"]);
  // (their drawings: 9, 7.5 and 12 pixels a millimetre, their headers 0.1 inch apart)
  assert.deepEqual(['de10-lite', 'de0-cv', 'de0-nano'].map((id) => BOARD_ART[id]), [{ w: 878, h: 720, pitch: 22.86, pin1: [190, 64] }, { w: 908, h: 705, pitch: 19.05, pin1: [718, 210] },
    { w: 902, h: 588, pitch: 30.48, pin1: [196, 56] }]);
});
const range36 = () => Array.from({ length: 36 }, (_, i) => i);

test('#6758 the Terasic boards\' 2 x 20 GPIO headers (the DE10-Nano\'s Arduino header too): each pin its FPGA pin, their supplies; their bodies their drawings\'', () => {
  const at = (t, ...names) => names.map((n) => { const p = PARTS[t].pins.find((q) => q.name === n); return [p.dx, p.dy, p.loc ?? p.dir]; });
  // (a header's pin 1 GPIO[0] … 10 GPIO[9], 11 5V, 12 GND, 13 GPIO[10] … 28 GPIO[25], 29 3V3, 30 GND, 31 GPIO[26] … 40
  // GPIO[35], as the manuals' tables: the DE1-SoC's JP1 and JP2 upright, 0.8 inch apart, their odd pins in their left
  // column; the DE2-115's JP5 the same)
  assert.deepEqual(at('fpga-de1-soc', 'JP1_1', 'JP1_2', 'JP1_10', 'JP1_13', 'JP1_28', 'JP1_31', 'JP1_40', 'JP2_1', 'JP2_40'),
    [[0, 0, 'PIN_AC18'], [1, 0, 'PIN_Y17'], [1, 4, 'PIN_AJ16'], [0, 6, 'PIN_AH18'], [1, 13, 'PIN_AD20'], [0, 15, 'PIN_AE18'], [1, 19, 'PIN_AJ21'], [8, 0, 'PIN_AB17'], [9, 19, 'PIN_AC22']]);
  assert.deepEqual(at('fpga-de2-115', 'JP5_1', 'JP5_2', 'JP5_13', 'JP5_38', 'JP5_39', 'JP5_40'), [[0, 0, 'PIN_AB22'], [1, 0, 'PIN_AC15'], [0, 6, 'PIN_AC19'], [1, 18, 'PIN_AH26'], [0, 19, 'PIN_AH23'], [1, 19, 'PIN_AG26']]);
  // (the DE10-Nano's JP1 along its top edge, its odd pins in its inner row, left to right; JP7 along its bottom edge, its
  // pin 1 at its right end, 24 rows under (#10731); the Arduino header two rows under JP1 (D7..D0 0.2 inch right of D8, as the Uno
  // part's) and three rows over JP7, its A5 under its D0)
  assert.deepEqual(at('fpga-de10-nano', 'JP1_1', 'JP1_2', 'JP1_40', 'JP7_1', 'JP7_2', 'JP7_40', 'IO15', 'IO14', 'IO8', 'IO7', 'IO0', 'RESET'),
    [[0, 0, 'PIN_V12'], [0, -1, 'PIN_E8'], [19, -1, 'PIN_AA11'], [19, 24, 'PIN_Y15'], [19, 25, 'PIN_AC24'], [0, 25, 'PIN_AE17'], [0, 2, 'PIN_AG11'], [1, 2, 'PIN_AH9'], [9, 2, 'PIN_AF17'], [11, 2, 'PIN_AH8'], [18, 2, 'PIN_AG13'], [6, 21, 'PIN_AH7']]);
  for (const [id, n, res] of [['de1-soc', 80, ['gpio_0', 'gpio_1']], ['de10-nano', 102, ['gpio_0', 'gpio_1', 'arduino_io', 'arduino_reset_n']], ['de2-115', 40, ['gpio']]]) {
    const d = PARTS[`fpga-${id}`], io = d.pins.filter((p) => p.dir === 'board'), b = BOARDS.find((x) => x.id === id);
    assert.equal(d.pins.length, n, id);
    // (every pin of its headers' resources once, at 3.3 V)
    assert.deepEqual(io.map((p) => p.loc).sort(), res.flatMap((r) => b.resources.find((x) => x.name === r).pins).sort(), id);
    assert.ok(io.every((p) => p.volts === 3.3), id);
  }
  // (each header's supplies: 5V and GND, 3V3 and GND; the DE10-Nano's Arduino 3V3, 5V, GND, GND and its J2's GND too; one
  // name's pins joined)
  assert.deepEqual(PARTS['fpga-de2-115'].pins.filter((p) => p.supply).map((p) => [p.n, p.name, p.volts ?? null]), [[11, '5V', 5], [12, 'GND', null], [29, '3V3', 3.3], [30, 'GND', null]]);
  assert.deepEqual(PARTS['fpga-de2-115'].bridges, [[12, 30]]);
  assert.deepEqual(PARTS['fpga-de10-nano'].pins.filter((p) => p.supply && p.dy > 1 && p.dy < 22).map((p) => [p.name, p.dx, p.dy]), [['GND', 3, 2], ['3V3', 7, 21], ['5V', 8, 21], ['GND', 9, 21], ['GND', 10, 21]]);
  assert.deepEqual(['de1-soc', 'de10-nano', 'de2-115'].map((id) => [PARTS[`fpga-${id}`].title, PARTS[`fpga-${id}`].size]), [['Terasic DE1-SoC', { x0: -54.86, y0: -16, x1: 10.5, y1: 35.21 }],
    ['Terasic DE10-Nano', { x0: -9.14, y0: -1.59, x1: 32.95, y1: 25.41 }], ['Terasic DE2-115', { x0: -72.17, y0: -19.5, x1: 10.83, y1: 41.92 }]]);
  assert.match(partInfo('fpga-de2-115').about, /its HSMC connector drawn, not pins/);
  assert.deepEqual(partInfo('fpga-de1-soc').pins[10], { n: 11, name: '5V', role: 'supply +5 V' });
  assert.deepEqual(partInfo('fpga-de10-nano').pins.find((p) => p.name === 'RESET'), { n: 98, name: 'RESET', role: "the board's pin", loc: 'PIN_AH7' });
});

test('#6638 the UPduino v3: a DIP-48 0.7 inch wide (as the Pico), J2 along its top, J3 along its bottom, pin 1 J2\'s GND at the USB end', () => {
  const d = PARTS['fpga-upduino'], at = (...names) => names.map((n) => { const p = d.pins.find((q) => q.name === n); return [p.n, p.dx, p.dy, p.loc ?? p.dir]; });
  assert.equal(d.title, 'tinyVision.ai UPduino v3');
  assert.equal(d.dip, 48);
  // (its pins numbered as its pinout: J2's 1..24, then J3's 24..1 as 25..48; the place its J3's pin 24, bottom left)
  assert.deepEqual(at('J2_5', 'J2_11', 'J2_24', 'J3_24', 'J3_17', 'J3_5'), [[5, 19, -7, '41'], [11, 13, -7, '23'], [24, 0, -7, '28'], [25, 0, 0, '2'], [32, 7, 0, '44'], [44, 19, 0, '20']]);
  assert.deepEqual(d.pins.filter((p) => p.supply).map((p) => [p.n, p.name, p.dx, p.dy]), [[1, 'GND', 23, -7], [8, '5V', 16, -7], [9, '3V3', 15, -7], [10, 'GND', 14, -7], [42, 'GND', 17, 0]]);
  assert.deepEqual(d.bridges, [[1, 10], [1, 42]]);
  // (VIO, RST, DONE, the flash's 4 and the oscillator's 12M not pins: 48 less 8)
  assert.equal(d.pins.length, 40);
  assert.deepEqual([BOARD_ART.upduino, d.size], [{ w: 930, h: 334, pitch: 38.1, pin1: [28.5, 300] }, { x0: -0.75, y0: -7.87, x1: 23.66, y1: 0.89 }]);
  assert.match(partInfo('fpga-upduino').about, /^A DIP-48 that straddles a breadboard's channel/);
  assert.equal(partInfo('fpga-upduino').package, undefined);
});

test('#5366 the boards\' bodies are their drawings\' (the emulators\'): their size from their pin 1 at their pitch; the Pmods 0.9 inch apart, the Uno\'s A5 under its D0', () => {
  for (const d of BOARD_PARTS) {
    const a = BOARD_ART[d.art ?? d.board], [x, y] = a.pin1;   // (a + VGA board its base's drawing, #6753)
    // (the drawing's corners on the grid, its pin 1 the part's place; every pin on it)
    assert.deepEqual(d.size, { x0: Math.round(-x / a.pitch * 100) / 100 || 0, y0: Math.round(-y / a.pitch * 100) / 100 || 0, x1: Math.round((a.w - x) / a.pitch * 100) / 100, y1: Math.round((a.h - y) / a.pitch * 100) / 100 }, d.type);
    for (const p of d.pins) assert.ok(p.dx > d.size.x0 && p.dx < d.size.x1 && p.dy > d.size.y0 && p.dy < d.size.y1, `${d.type} ${p.name}: on the board`);
    assert.deepEqual(partCorners({ type: d.type, x: 10, y: 20 })[0], [10 + d.size.x0, 20 + d.size.y0]);
  }
  // (the Board Emulator's Pmods: JA1, JB1… 0.9 inch apart, a 12-pin one's two rows 0.1 inch apart)
  assert.equal(PMOD_W, 9);
  const first = (t) => PARTS[t].pins.filter((p) => /^J[A-D](1|7)$/.test(p.name)).map((p) => [p.name, p.dx, p.dy]);
  assert.deepEqual(first('fpga-basys2'), [['JA1', 0, 0], ['JB1', 9, 0], ['JC1', 18, 0], ['JD1', 27, 0]]);
  assert.deepEqual(first('fpga-nexys2'), [['JA1', 0, 1], ['JA7', 0, 0], ['JB1', 9, 1], ['JB7', 9, 0], ['JC1', 18, 1], ['JC7', 18, 0]]);   // (pins 1–6 the row away from the edge, #10497)
  // (#6602: the Basys 3's Pmods on its left edge (JA, JXADC 1.1 inch under it: their second column right of the first)
  // and its right edge (JB, JC: left of it), the Nexys A7's JA on its right edge, JB 1 inch under it, JC and JD on its
  // left edge; as Digilent's photos show, #9710: the pins 1–6 the column away from the edge, the left edge's pin 1 at the
  // bottom, its 3V3 at the top; the Arty Z7's along its top edge, 1 inch apart, pins 1–6 the row away from the edge, #10440)
  const pins = (t, ...names) => names.map((n) => { const p = PARTS[t].pins.find((q) => q.name === n); return [p.dx, p.dy]; });
  assert.deepEqual(pins('fpga-basys3', 'JA1', 'JA4', 'JA7', 'JXADC1', 'JXADC7', 'JB1', 'JB7', 'JC1', 'JC4'), [[1, 5], [1, 2], [0, 5], [1, 16], [0, 16], [42, 0], [43, 0], [42, 11], [42, 14]]);
  assert.deepEqual(pins('fpga-nexys-a7', 'JA1', 'JA7', 'JB1', 'JC1', 'JC7', 'JD1', 'JD10'), [[-1, 0], [0, 0], [-1, 10], [-42, 15], [-43, 15], [-42, 5], [-43, 2]]);
  // (their supplies: 3V3 at the top of the left edge's, at the bottom of the right edge's)
  const rows = (t, name, dx) => PARTS[t].pins.filter((p) => p.name === name && p.dx === dx).map((p) => p.dy).sort((x, y) => x - y);
  assert.deepEqual([rows('fpga-basys3', '3V3', 1), rows('fpga-basys3', 'GND', 0), rows('fpga-basys3', '3V3', 42)], [[0, 11], [1, 12], [5, 16]]);
  assert.deepEqual([rows('fpga-nexys-a7', '3V3', -42), rows('fpga-nexys-a7', '3V3', 0)], [[0, 10], [5, 15]]);
  assert.deepEqual(pins('fpga-arty-z7', 'JA1', 'JA4', 'JA7', 'JB1', 'JB10'), [[0, 1], [3, 1], [0, 0], [10, 1], [13, 0]]);
  // (#4692: the PYNQ-Z1's along its top edge, 0.9 inch apart)
  assert.deepEqual(pins('fpga-pynq-z1', 'JA1', 'JA4', 'JA7', 'JB1', 'JB10'), [[0, 1], [3, 1], [0, 0], [9, 1], [12, 0]]);
  // (and the PYNQ-Z2's down its right edge, pins 7–12 right of pins 1–6)
  assert.deepEqual(pins('fpga-pynq-z2', 'JA1', 'JA4', 'JA7', 'JB1', 'JB10'), [[-1, 0], [-1, 3], [0, 0], [-1, 9], [0, 12]]);
  // (and the Cora Z7's down its right edge, pins 7–12 right of pins 1–6)
  assert.deepEqual(pins('fpga-cora-z7', 'JA1', 'JA4', 'JA7', 'JB1', 'JB10'), [[-1, 0], [-1, 3], [0, 0], [-1, 9], [0, 12]]);
  // (#6635: the Arty A7's JA..JD along its top edge, 0.9 inch apart, pins 1–6 the lower row, #10440; each pin its Pmod's
  // package pin, Digilent's XDC's)
  assert.deepEqual(pins('fpga-arty-a7', 'JA1', 'JA4', 'JA7', 'JB1', 'JC1', 'JD10'), [[0, 1], [3, 1], [0, 0], [9, 1], [18, 1], [30, 0]]);
  assert.deepEqual(['JA1', 'JA10', 'JB1', 'JC1', 'JD1', 'JD10'].map((n) => PARTS['fpga-arty-a7'].pins.find((p) => p.name === n).loc), ['G13', 'K16', 'E15', 'U12', 'D4', 'G2']);
  assert.deepEqual(['basys3', 'nexys-a7', 'arty-z7'].map((id) => PARTS[`fpga-${id}`].size), [{ x0: -3.56, y0: -5.22, x1: 46.44, y1: 28.11 }, { x0: -46.56, y0: -20.61, x1: 3.44, y1: 24.94 }, { x0: -29, y0: -5.11, x1: 21, y1: 32.39 }]);
  // (#6607: the Nexys3's Pmods along its top edge, 1 inch apart, pins 1–6 the lower row; the Atlys's one along
  // its bottom edge, pins 1–6 the upper row, pin 1 at its right end, #10440)
  assert.deepEqual(pins('fpga-nexys3', 'JA1', 'JA7', 'JB1', 'JC4', 'JD10'), [[0, 1], [0, 0], [10, 1], [23, 1], [33, 0]]);
  assert.deepEqual(pins('fpga-atlys', 'JA1', 'JA4', 'JA7', 'JA10'), [[5, -1], [2, -1], [5, 0], [2, 0]]);
  // (the Zybo Z7's JE..JC along its bottom edge as the Atlys's, its JA upright on its right one, pin 1 at the top, #10440)
  assert.deepEqual(pins('fpga-zybo-z7', 'JE1', 'JE4', 'JE7', 'JD1', 'JC10', 'JA1', 'JA4', 'JA7'), [[5, -1], [2, -1], [5, 0], [14, -1], [20, 0], [37, -7], [37, -4], [38, -7]]);
  assert.deepEqual(['nexys3', 'atlys'].map((id) => PARTS[`fpga-${id}`].size), [{ x0: -12.24, y0: -4.24, x1: 40.71, y1: 50.47 }, { x0: -17.89, y0: -38.67, x1: 43.22, y1: 4.67 }]);
  // (an Uno's real headers: D0 over A5, VIN 0.2 inch left of A0, IOREF 0.5 inch right of SCL; a Nano's D1 its pin 1)
  const at = (t, n) => { const p = PARTS[t].pins.find((q) => q.name === n); return [p.dx, p.dy]; };
  assert.deepEqual(['SCL', 'D8', 'D7', 'D0', 'IOREF', 'VIN', 'A0', 'A5'].map((n) => at('arduino-uno', n)), [[0, 0], [9, 0], [11, 0], [18, 0], [5, 19], [11, 19], [13, 19], [18, 19]]);
  assert.deepEqual([BOARD_ART['arduino-uno'].w / BOARD_ART['arduino-uno'].pitch, BOARD_ART['arduino-uno'].h / BOARD_ART['arduino-uno'].pitch], [27, 21], 'an Uno: 2.7 x 2.1 inch');
});

test('#5495 the ESP32 DevKitC\'s pins: its board\'s GPIOs (the System\'s), each once, at 3.3 V, 34 to 39 inputs only; J2 and J3 1 inch apart; the flash\'s and EN not connected; its supplies joined', () => {
  const b = MCU_BOARDS.find((x) => x.id === 'esp32-devkitc'), d = PARTS['esp32-devkitc'];
  assert.deepEqual([d.kind, d.board, d.title, d.prefix, d.vio, d.pins.length], ['board', 'esp32-devkitc', 'ESP32 DevKitC', 'E', 3.3, 38]);
  const io = d.pins.filter((p) => p.dir === 'board');
  assert.deepEqual(io.map((p) => p.name).sort(), [...b.pins].sort(), 'its board\'s pins, each once');
  for (const p of io) assert.equal(p.volts, 3.3, p.name);
  assert.deepEqual(io.filter((p) => p.inputOnly).map((p) => p.name), ['GPIO36', 'GPIO39', 'GPIO34', 'GPIO35']);
  assert.deepEqual(d.pins.filter((p) => p.dir === 'nc').map((p) => p.name), ['EN', 'SD2', 'SD3', 'CMD', 'SD1', 'SD0', 'CLK']);
  // (J2 from its 3V3 at the antenna's end along dy 0, J3 from its GND 10 pitches above; its 3V3, 5V and GND supplies, its
  // three GND joined)
  assert.deepEqual([1, 19, 20, 38].map((n) => { const p = d.pins[n - 1]; return [p.n, p.name, p.dx, p.dy]; }), [[1, '3V3', 0, 0], [19, '5V', 18, 0], [20, 'GND', 0, -10], [38, 'CLK', 18, -10]]);
  assert.deepEqual(d.pins.filter((p) => p.supply).map((p) => `${p.name} ${p.dir}`), ['3V3 vcc', 'GND gnd', '5V vcc', 'GND gnd', 'GND gnd']);
  assert.deepEqual(d.bridges, [[14, 20], [14, 26]]);
  // (its body: the drawing's 525 × 264 pixels at 24 a pitch, its pin 1 67 pixels from its left edge, its module's antenna past its
  // PCB's end there (#9767), 12 from its bottom)
  assert.deepEqual([BOARD_ART['esp32-devkitc'], d.size], [{ w: 525, h: 264, pitch: 24, pin1: [67, 252] }, { x0: -2.79, y0: -10.5, x1: 19.08, y1: 0.5 }]);
  assert.equal(partInfo('esp32-devkitc').pins.find((p) => p.name === 'GPIO34').role, "the board's pin");
});

test('#6750 the Arty S7\'s Pmods along its top edge, the EDGE Spartan 6\'s J5 upright on its right edge: each pin its FPGA pin, their bodies their drawings\'', () => {
  const at = (t, ...names) => names.map((n) => { const p = PARTS[t].pins.find((q) => q.name === n); return [p.dx, p.dy, p.loc ?? p.dir]; });
  // (the Arty S7's JA..JD 0.9 inch apart, pins 1–6 the lower row, as the Arty Z7's; its Pmod table's pins)
  assert.deepEqual(at('fpga-arty-s7', 'JA1', 'JA4', 'JA7', 'JB1', 'JC10', 'JD1', 'JD10'), [[0, 1, 'L17'], [3, 1, 'N14'], [0, 0, 'M16'], [9, 1, 'P17'], [21, 0, 'V14'], [27, 1, 'V15'], [30, 0, 'U11']]);
  assert.deepEqual([PARTS['fpga-arty-s7'].pins.length, PARTS['fpga-arty-s7'].bridges.length], [48, 14]);
  // (the EDGE's J5: its odd pins in its left column, its even ones in its right, top to bottom; 5V, GND, 3V3, GND, then
  // its GPIO0..15 as its description's gpio, J5 pin 5 + n)
  assert.deepEqual(at('fpga-edge-spartan6', '5V', '3V3', 'J5_5', 'J5_6', 'J5_19', 'J5_20'), [[0, 0, 'vcc'], [0, 1, 'vcc'], [0, 2, 'P75'], [1, 2, 'P74'], [0, 9, 'P47'], [1, 9, 'P46']]);
  const edge = PARTS['fpga-edge-spartan6'], io = edge.pins.filter((p) => p.dir === 'board');
  assert.deepEqual(io.map((p) => p.loc), BOARDS.find((b) => b.id === 'edge-spartan6').resources.find((r) => r.name === 'gpio').pins);
  assert.ok(io.every((p) => p.volts === 3.3));
  assert.deepEqual(edge.pins.filter((p) => p.supply).map((p) => [p.n, p.name, p.volts ?? null]), [[1, '5V', 5], [2, 'GND', null], [3, '3V3', 3.3], [4, 'GND', null]]);
  assert.deepEqual(edge.bridges, [[2, 4]]);
  assert.deepEqual(['arty-s7', 'edge-spartan6'].map((id) => [PARTS[`fpga-${id}`].title, PARTS[`fpga-${id}`].size]), [['Digilent Arty S7', { x0: -5.4, y0: -3.85, x1: 37.6, y1: 30.75 }],
    ['EDGE Spartan 6', { x0: -48.44, y0: -20.67, x1: 3.11, y1: 18.78 }]]);
  assert.match(partInfo('fpga-arty-s7').about, /its shield headers drawn, not pins/);
  assert.deepEqual(partInfo('fpga-edge-spartan6').pins[4], { n: 5, name: 'J5_5', role: "the board's pin", loc: 'P75' });
});

test('#6893 the OrangeCrab: a Feather board 0.9 inch wide, J2 along its bottom (pin 1 RST at the USB end), J1 0.8 inch over it and 0.4 inch right, its pins named as its silkscreen', () => {
  const d = PARTS['fpga-orangecrab'], at = (...names) => names.map((n) => { const p = d.pins.find((q) => q.name === n); return [p.n, p.dx, p.dy, p.loc ?? p.dir]; });
  assert.deepEqual([d.title, d.board, d.vio, d.dip], ['GsD OrangeCrab', 'orangecrab', 3.3, undefined]);
  // (its pins as its headers' (core/boards-ulx3s.js ORANGECRAB_J1, _J2): J2's 1..16, then J1's 1..12 as 17..28)
  assert.deepEqual(at('A0', 'MISO', '1', '13', 'SDA'), [[5, 4, 0, 'L4'], [13, 12, 0, 'N15'], [15, 14, 0, 'M18'], [20, 7, -8, 'J2'], [28, 15, -8, 'C10']]);
  assert.deepEqual(d.pins.filter((p) => p.supply).map((p) => [p.n, p.name, p.dir, p.dx, p.dy, p.volts]), [[2, '3V3', 'vcc', 1, 0, 3.3], [4, 'GND', 'gnd', 3, 0, undefined], [16, 'GND', 'gnd', 15, 0, undefined], [19, 'VUSB', 'vcc', 6, -8, 5]]);
  assert.deepEqual(d.bridges, [[4, 16]]);
  // (RST, AREF, VBAT and EN not pins: 28 less 4; its 20 I/O pins each its FPGA's ball at 3.3 V)
  assert.equal(d.pins.length, 24);
  const io = d.pins.filter((p) => p.dir === 'board');
  assert.deepEqual(io.map((p) => p.loc).sort(), [...ORANGECRAB_J1, ...ORANGECRAB_J2].map(([, b]) => b).filter(Boolean).sort());
  assert.ok(io.every((p) => p.volts === 3.3));
  // (its drawing the Board Emulator's, web/js/emulator-orangecrab.js: 18 pixels a millimetre, J2's pin 1 at x 140.86 mm, y 113.11 mm)
  assert.deepEqual([BOARD_ART.orangecrab, d.size], [{ w: 1000, h: 414, pitch: 45.72, pin1: [178.3, 389.62] }, { x0: -3.9, y0: -8.52, x1: 17.97, y1: 0.53 }]);
  assert.match(partInfo('fpga-orangecrab').about, /^A Feather board that straddles a breadboard's channel/);
  assert.deepEqual(partInfo('fpga-orangecrab').pins[2], { n: 5, name: 'A0', role: "the board's pin", loc: 'L4' });
});

test('#6899 the Colorlight i5: its extension board\'s headers P2..P6 pad by pad, pin 1 their square pad on the outer row, odd pins on it, P2 and P3 along the top, P5 and P6 25 rows under, P4 down the left', () => {
  const d = PARTS['fpga-colorlight-i5'], at = (...names) => names.map((n) => { const p = d.pins.find((q) => q.name === n); return [p.n, p.dx, p.dy, p.loc]; });
  assert.deepEqual([d.title, d.board, d.vio, d.dip], ['Colorlight i5', 'colorlight-i5', 3.3, undefined]);
  // (its pin 1, P2's, the right end of its outer row: 3V3; P2_2 under it; the Pmods' pins as LiteX's, pmodc's on P2_5..P2_12)
  assert.deepEqual(d.pins.slice(0, 4).map((p) => [p.n, p.name, p.dir, p.dx, p.dy]), [[1, '3V3', 'vcc', 0, 0], [2, '3V3', 'vcc', 0, 1], [3, 'GND', 'gnd', -1, 0], [4, 'GND', 'gnd', -1, 1]]);
  assert.deepEqual(at('P2_5', 'P2_6', 'P2_29', 'P2_30', 'P3_29', 'P3_30'), [[5, -2, 0, 'K18'], [6, -2, 1, 'U16'], [29, -14, 0, 'G20'], [30, -14, 1, 'J20'], [59, -37, 0, 'E2'], [60, -37, 1, 'D1']]);
  // (P4 down the left edge: its outer column 37 columns left of pin 1, from row 6; P5's and P6's pin 1 at their left end, 26 rows down)
  assert.deepEqual(at('P4_5', 'P4_6', 'P4_28', 'P5_5', 'P5_6', 'P6_29', 'P6_30'), [[65, -37, 8, 'E1'], [66, -36, 8, 'F2'], [88, -36, 19, 'E19'], [93, -35, 26, 'F4'], [94, -35, 25, 'E5'], [147, 0, 26, 'T1'], [148, 0, 25, 'R1']]);
  // (P4's NC, its pins 29 and 30, not pins: 150 less 2; each FPGA ball once at 3.3 V, all its headers' balls, LiteX's Pmods' among them)
  assert.equal(d.pins.length, 148);
  const io = d.pins.filter((p) => p.dir === 'board'), balls = Object.values(I5_HEADER_PADS).flat(2).filter((x) => /^[A-Y]\d+$/.test(x));
  assert.deepEqual(io.map((p) => p.loc).sort(), balls.sort());
  assert.equal(io.length, 98);
  assert.ok(I5_PMODS.flatMap(([, , pins]) => pins).filter(Boolean).every((b) => balls.includes(b)));
  assert.deepEqual(d.pins.filter((p) => p.supply && p.name === '5V').map((p) => [p.name, p.volts]), [['5V', 5], ['5V', 5], ['5V', 5], ['5V', 5], ['5V', 5]]);
  // (its drawing the Board Emulator's, web/js/emulator-colorlight-i5.js: 13 pixels a millimetre, P2's pin 1 at x 97.58 mm, y 4.5 mm)
  assert.deepEqual([BOARD_ART['colorlight-i5'], d.size], [{ w: 1313, h: 988, pitch: 33.02, pin1: [1268.54, 58.5] }, { x0: -38.42, y0: -1.77, x1: 1.35, y1: 28.15 }]);
  assert.match(partInfo('fpga-colorlight-i5').about, /^Its extension board's headers P2…P6 \(2 x 15/);
  assert.deepEqual(partInfo('fpga-colorlight-i5').pins[4], { n: 5, name: 'P2_5', role: "the board's pin", loc: 'K18' });
});

test('#6902 the Tang Primer 20K\'s Dock: its four Pmods along its top edge, Pmod 3 at the left, each its 3V3 at its left end, on its drawing\'s pads', () => {
  const d = PARTS['fpga-tangprimer20k'], at = (...names) => names.map((n) => { const p = d.pins.find((q) => q.name === n); return [p.n, p.dir, p.dx, p.dy, p.loc ?? null]; });
  assert.deepEqual([d.title, d.board, d.vio, d.pins.length], ['Sipeed Tang Primer 20K', 'tangprimer20k', 3.3, 48]);
  // (pins 1..4 from the right end, 5 GND, 6 3V3; the row of pins 1..6 the upper one of Pmods 0 and 1, the lower one of 2 and
  // 3; 7.5 columns apart on the board, PRIMER20K_PMOD_COLS, #10727: test/wrong-pin-boards.test.js)
  assert.deepEqual(at('PMOD0_1', 'PMOD0_4', 'PMOD0_7', 'PMOD1_1', 'PMOD2_1', 'PMOD3_1', 'PMOD3_10'),
    [[1, 'board', 28, 0, 'P6'], [4, 'board', 25, 0, 'T9'], [7, 'board', 28, 1, 'T6'], [13, 'board', 20, 0, 'P11'], [25, 'board', 13, 1, 'D14'], [37, 'board', 5, 1, 'A11'], [46, 'board', 2, 0, 'N8']]);
  const n = (...ns) => ns.map((k) => { const p = d.pins[k - 1]; return [p.name, p.dir, p.dx, p.dy]; });
  assert.deepEqual(n(5, 6, 11, 12), [['GND', 'gnd', 24, 0], ['3V3', 'vcc', 23, 0], ['GND', 'gnd', 24, 1], ['3V3', 'vcc', 23, 1]]);
  assert.deepEqual(PRIMER20K_PMOD_COLS, [23, 15, 8, 0]);
  // (each FPGA pin of its Pmods once, at 3.3 V; its 3V3 and GND the breadboard's power)
  const io = d.pins.filter((p) => p.dir === 'board');
  assert.deepEqual(io.map((p) => p.loc), PRIMER20K_PMODS.flat());
  assert.ok(io.every((p) => p.volts === 3.3));
  assert.deepEqual([...new Set(d.pins.filter((p) => p.supply).map((p) => `${p.name}:${p.dir}:${p.volts ?? ''}`))], ['GND:gnd:', '3V3:vcc:3.3']);
  // (its drawing the Board Emulator's, web/js/emulator-tangprimer20k.js: its Pmods' pads 26 apart, Pmod g's 3V3 at x 160 + 26
  // times its column, its rows at y 114 and 140)
  assert.deepEqual([BOARD_ART.tangprimer20k, d.size], [{ w: 1000, h: 746, pitch: 26, pin1: [160, 114] }, { x0: -6.15, y0: -4.38, x1: 32.31, y1: 24.31 }]);
  assert.match(partInfo('fpga-tangprimer20k').about, /^Its Dock's four Pmods \(PMOD0_1…PMOD3_12/);
  assert.deepEqual(partInfo('fpga-tangprimer20k').pins[0], { n: 1, name: 'PMOD0_1', role: "the board's pin", loc: 'P6' });
});

test('#6902 the Tang Primer 25K\'s Dock: its header J3 along its top edge (odd pins its inner row), its Pmods J4..J6 9 rows down, on its drawing\'s pads', () => {
  const d = PARTS['fpga-tangprimer25k'], at = (...names) => names.map((n) => { const p = d.pins.find((q) => q.name === n); return [p.n, p.dir, p.dx, p.dy, p.loc ?? null]; });
  assert.deepEqual([d.title, d.board, d.vio, d.pins.length], ['Sipeed Tang Primer 25K', 'tangprimer25k', 3.3, 74]);
  // (J3's pin 1 the part's, pin 2 over it; its 11 and 12 not pins; J4 2 columns left of J3's pin 1, J5 at 7, J6 at 16)
  assert.deepEqual(at('J3_1', 'J3_2', 'J3_10', 'J3_13', 'J3_40', 'J4_1', 'J4_7', 'J5_1', 'J6_10'),
    [[1, 'board', 0, 0, 'K2'], [2, 'board', 0, -1, 'K1'], [10, 'board', 4, -1, 'L4'], [11, 'board', 6, 0, 'C2'], [38, 'board', 19, -1, 'J11'],
      [39, 'board', -2, 9, 'G11'], [45, 'board', -2, 10, 'G10'], [51, 'board', 7, 9, 'A11'], [72, 'board', 19, 10, 'J5']]);
  const n = (...ns) => ns.map((k) => { const p = d.pins[k - 1]; return [p.name, p.dir, p.dx, p.dy]; });
  assert.deepEqual(n(43, 44, 74), [['GND', 'gnd', 2, 9], ['3V3', 'vcc', 3, 9], ['3V3', 'vcc', 21, 10]]);
  assert.deepEqual([d.pins.some((p) => /^J3_1[12]$/.test(p.name)), PRIMER25K_PMOD_AT], [false, { cols: [-2, 7, 16], row: 9 }]);
  const io = d.pins.filter((p) => p.dir === 'board');
  assert.deepEqual(io.map((p) => p.loc), [...PRIMER25K_J3.filter(Boolean), ...PRIMER25K_PMODS.flat()]);
  assert.equal(new Set(io.map((p) => p.loc)).size, 62);
  assert.ok(io.every((p) => p.volts === 3.3));
  // (its drawing the Board Emulator's, web/js/emulator-tangprimer25k.js: a 0.1 inch 39.7 pixels, J3's pin 1 at x 118, y 64)
  assert.deepEqual([BOARD_ART.tangprimer25k, d.size], [{ w: 1000, h: 627, pitch: 39.7, pin1: [118, 64] }, { x0: -2.97, y0: -1.61, x1: 22.22, y1: 14.18 }]);
  assert.match(partInfo('fpga-tangprimer25k').about, /^Its Dock's 40-pin header J3 \(J3_1…J3_40/);
  assert.deepEqual(partInfo('fpga-tangprimer25k').pins[0], { n: 1, name: 'J3_1', role: "the board's pin", loc: 'K2' });
});

test('#6883 the Boolean Board: its Pmod+ headers\' Pmods JA, JB on its left edge and JC, JD on its right, on its drawing\'s pads', () => {
  const d = PARTS['fpga-boolean'], at = (...names) => names.map((n) => { const p = d.pins.find((q) => q.name === n); return [p.n, p.dir, p.dx, p.dy, p.loc ?? null]; });
  assert.deepEqual([d.title, d.board, d.vio, d.pins.length], ['RealDigital Boolean Board', 'boolean', 3.3, 48]);
  // (JA1 the part's pin 1, JA2..JA4 under it, GND and 3V3 at the header's bottom end; JB's pin 1 farthest from its 3V3 at the
  // top end, 3 rows over JA1; JC and JD the same on the right edge, 45 and 46 columns over, their outer column the right one)
  assert.deepEqual(at('JA1', 'JA4', 'JA7', 'JB1', 'JB4', 'JC1', 'JC10', 'JD1', 'JD7'),
    [[1, 'board', 0, 0, 'B13'], [4, 'board', 0, 3, 'A14'], [7, 'board', 1, 0, 'E12'], [13, 'board', 0, -4, 'B15'], [16, 'board', 0, -7, 'A17'],
      [25, 'board', 46, -4, 'T6'], [34, 'board', 45, -7, 'P5'], [37, 'board', 46, 0, 'R4'], [43, 'board', 45, 0, 'L5']]);
  const n = (...ns) => ns.map((k) => { const p = d.pins[k - 1]; return [p.name, p.dir, p.dx, p.dy]; });
  assert.deepEqual(n(5, 6, 17, 18, 47, 48), [['GND', 'gnd', 0, 4], ['3V3', 'vcc', 0, 5], ['GND', 'gnd', 0, -8], ['3V3', 'vcc', 0, -9], ['GND', 'gnd', 45, 4], ['3V3', 'vcc', 45, 5]]);
  const io = d.pins.filter((p) => p.dir === 'board'), b = BOARDS.find((x) => x.id === 'boolean');
  assert.deepEqual(io.map((p) => p.loc), ['ja', 'jb', 'jc', 'jd'].flatMap((j) => b.resources.find((r) => r.name === j).pins));
  assert.ok(io.every((p) => p.volts === 3.3));
  assert.deepEqual([...new Set(d.pins.filter((p) => p.supply).map((p) => `${p.name}:${p.dir}:${p.volts ?? ''}`))], ['GND:gnd:', '3V3:vcc:3.3']);
  // (no two pins in one place)
  assert.equal(new Set(d.pins.map((p) => `${p.dx},${p.dy}`)).size, 48);
  // (its drawing the Board Emulator's, web/js/emulator-boolean.js: its headers' pins 20.6 apart, JA1 at x 26, 9 rows under y 368)
  assert.deepEqual([BOARD_ART.boolean, d.size, Object.keys(RD_PMODS.boolean)], [{ w: 1000, h: 700, pitch: 20.6, pin1: [26, 553.4] }, { x0: -1.26, y0: -26.86, x1: 47.28, y1: 7.12 }, ['ja', 'jb', 'jc', 'jd']]);
  assert.match(partInfo('fpga-boolean').about, /^Its Pmod\+ headers' Pmods JA, JB \(its left edge\) and JC, JD/);
  assert.deepEqual(partInfo('fpga-boolean').pins[0], { n: 1, name: 'JA1', role: "the board's pin", loc: 'B13' });
});

test('#6883 the Urbana: its Pmod+ header\'s Pmods JA under JB on its left edge, JAB\'s 6 pins between them, on its drawing\'s pads', () => {
  const d = PARTS['fpga-urbana'], at = (...names) => names.map((n) => { const p = d.pins.find((q) => q.name === n); return [p.n, p.dir, p.dx, p.dy, p.loc ?? null]; });
  assert.deepEqual([d.title, d.board, d.vio, d.pins.length], ['RealDigital Urbana', 'urbana', 3.3, 30]);
  // (JA1 the part's pin 1, the header's bottom row, JA2..JA4 over it, its GND and 3V3 over them; JB at the top, its 3V3 the
  // top row; JAB_0..2 the outer column top to bottom, 3..5 the inner)
  assert.deepEqual(at('JA1', 'JA4', 'JA10', 'JB1', 'JB4', 'JB7', 'JAB_0', 'JAB_2', 'JAB_3', 'JAB_5'),
    [[1, 'board', 0, 0, 'F14'], [4, 'board', 0, -3, 'H14'], [10, 'board', 1, -3, 'E15'], [13, 'board', 0, -9, 'H18'], [16, 'board', 0, -12, 'J15'], [19, 'board', 1, -9, 'H16'],
      [25, 'board', 0, -8, 'D11'], [27, 'board', 0, -6, 'E16'], [28, 'board', 1, -8, 'G16'], [30, 'board', 1, -6, 'D10']]);
  const n = (...ns) => ns.map((k) => { const p = d.pins[k - 1]; return [p.name, p.dir, p.dx, p.dy]; });
  assert.deepEqual(n(5, 6, 17, 18), [['GND', 'gnd', 0, -4], ['3V3', 'vcc', 0, -5], ['GND', 'gnd', 0, -13], ['3V3', 'vcc', 0, -14]]);
  const io = d.pins.filter((p) => p.dir === 'board'), b = BOARDS.find((x) => x.id === 'urbana');
  assert.deepEqual(io.map((p) => p.loc), ['ja', 'jb', 'jab'].flatMap((j) => b.resources.find((r) => r.name === j).pins));
  assert.ok(io.every((p) => p.volts === 3.3));
  assert.equal(new Set(d.pins.map((p) => `${p.dx},${p.dy}`)).size, 30);
  // (its drawing the Board Emulator's, web/js/emulator-urbana.js: its header's pins 21 apart, JA1 at x 68, y 864)
  assert.deepEqual([BOARD_ART.urbana, d.size], [{ w: 1100, h: 1120, pitch: 21, pin1: [68, 864] }, { x0: -3.24, y0: -41.14, x1: 49.14, y1: 12.19 }]);
  assert.match(partInfo('fpga-urbana').about, /^Its Pmod\+ header's Pmods JA and JB \(JA1…JB12/);
  assert.deepEqual(partInfo('fpga-urbana').pins[0], { n: 1, name: 'JA1', role: "the board's pin", loc: 'F14' });
});

test('#5215 the boards in the library: after the parts, before the ICs; their details, their ids; not exported to KiCad', () => {
  assert.deepEqual(PART_ORDER.filter((t) => PARTS[t].kind === 'board'), ['arduino-uno', 'arduino-nano', 'arduino-pro-mini', 'arduino-pro-mini-3v3', 'arduino-mega', 'arduino-leonardo', 'pro-micro', 'pro-micro-3v3', 'nano-33-ble', 'uno-r4-minima', 'uno-r4-wifi', 'esp32-devkitc', 'esp32-devkit-v1', 'esp32-c3-devkitm', 'esp32-s3-devkitc', 'xiao-esp32c3', 'xiao-esp32s3', 'esp32c3-supermini', 'nano-esp32', 'd1-mini', 'nodemcu-v1', 'pico', 'pico-w', 'pico2', 'pico2-w', 'microbit-v2', 'bluepill', 'blackpill', 'nucleo-f401re', 'nucleo-f446re', 'msp-exp430g2et', 'msp-exp430fr2433', 'explorer-1632', 'explorer-1632-dspic33', 'explorer-1632-pic32', 'picdem2plus', 'picdem4', 'fpga-basys2', 'fpga-nexys2', 'fpga-zybo-z7', 'fpga-basys3', 'fpga-nexys-a7', 'fpga-arty-z7', 'fpga-pynq-z1', 'fpga-pynq-z2', 'fpga-cora-z7', 'fpga-arty-a7', 'fpga-nexys3', 'fpga-atlys', 'fpga-s3a-starter',
    'fpga-s3e-starter', 'fpga-s3-starter', 'fpga-elbert-v2', 'fpga-mimas-v2', 'fpga-cmod-s6', 'fpga-cmod-a7', 'fpga-papilio-one',
    'fpga-icebreaker', 'fpga-ulx3s', 'fpga-step-mxo2', 'fpga-machxo3-sk', 'fpga-crosslink-nx-evn', 'fpga-certus-nx-versa', 'fpga-tangnano9k', 'fpga-tangnano20k', 'fpga-tangnano4k', 'fpga-tangnano1k', 'fpga-gatemate-evb', 'fpga-de10-lite', 'fpga-de0-cv', 'fpga-de0-nano', 'fpga-upduino', 'fpga-orangecrab', 'fpga-colorlight-i5', 'fpga-tangprimer20k', 'fpga-tangprimer25k', 'fpga-de1-soc', 'fpga-de10-nano', 'fpga-de2-115', 'fpga-arty-s7', 'fpga-edge-spartan6', 'fpga-boolean', 'fpga-urbana', 'fpga-icestick',
    'fpga-icebreaker-vga', 'fpga-ulx3s-vga', 'fpga-step-mxo2-vga', 'fpga-machxo3-sk-vga', 'fpga-tangnano9k-vga', 'fpga-crosslink-nx-evn-vga', 'fpga-certus-nx-versa-vga', 'fpga-gatemate-evb-vga', 'fpga-orangecrab-vga', 'fpga-tangprimer20k-vga', 'fpga-tangprimer25k-vga', 'fpga-tangnano4k-vga', 'fpga-tangnano1k-vga', 'fpga-upduino-vga', 'fpga-tangnano20k-vga', 'fpga-papilio-one-vga', 'fpga-icestick-vga']);   // (the OrangeCrab and its + VGA, #6893)   // (the UPduino v3, #6638)   // (the + VGA boards, #6753; the GateMate + VGA, #6760)   // (the GateMate Evaluation Board, #6748; the Arty S7 and the EDGE Spartan 6, #6750; the Picos, #5898; the Explorer 16/32, #5484; the Zybo Z7, #6433; the Digilent 7-series, #6602; the Nexys3 and the Atlys, #6607; the Spartan-3 boards, #6610; the Mimas V2 and the Cmod S6, #6612)
  assert.ok(PART_ORDER.indexOf('arduino-uno') > PART_ORDER.indexOf('probe') && PART_ORDER.indexOf('fpga-urbana') < PART_ORDER.indexOf('7400'));
  const listed = partsList().find((x) => x.type === 'fpga-basys2');
  assert.deepEqual([listed.title, listed.kind, listed.board, listed.pins[0]], ['Digilent Basys2', 'board', 'basys2', { n: 1, name: 'JA1', dir: 'board', dx: 0, dy: 0, loc: 'B2', volts: 3.3 }]);
  const info = partInfo('arduino-nano');
  assert.match(info.about, /^A DIP-30 that straddles a breadboard's channel/);
  assert.deepEqual(info.pins.slice(0, 4), [{ n: 1, name: 'D1', role: "the board's pin" }, { n: 2, name: 'D0', role: "the board's pin" }, { n: 3, name: 'RST', role: 'not connected' }, { n: 4, name: 'GND', role: 'supply GND' }]);
  assert.deepEqual(partInfo('arduino-nano').pins.find((p) => p.name === '3V3').role, 'supply 3.3 V');
  assert.deepEqual(partInfo('fpga-nexys2').pins[0], { n: 1, name: 'JA1', role: "the board's pin", loc: 'L15' });
  const m = normalizeCircuit({ parts: [{ id: 'A1', type: 'arduino-uno' }] });
  assert.deepEqual([newId(m, 'arduino-nano'), newId(m, 'fpga-basys2')], ['A2', 'F1']);
  assert.ok(EXPORTED_PARTS.every((t) => PARTS[t].kind !== 'board'));
});

// a half breadboard (its supply taken away) with a Nano across its channel, pin 1 in g1: its 5V on the top + rail, its
// GND on the − rail, an LED from + to −, another from D2 to −, a 7400's gate from the rails' levels
function nanoBoard() {
  const base = newCircuit('nanoled');
  const nano = { id: 'A1', type: 'arduino-nano', x: 0, y: 8 };
  const at = (name) => { const q = partPins(nano).find((p) => p.name === name); return [q.x, q.y]; };
  // (the LEDs on row a: D1 from the + rail to the − rail, D2's anode on D2's column)
  return normalizeCircuit({ ...base, parts: [...base.parts.filter((p) => p.type !== 'supply'), nano, { id: 'D1', type: 'led', x: 20, y: 0 }, { id: 'D2', type: 'led', x: 25, y: 0 }],
    wires: [...base.wires.filter((w) => !['w1', 'w2'].includes(w.id)),
      { id: 'p1', points: [at('5V'), [at('5V')[0], -4]], color: 'red' }, { id: 'p2', points: [[3, 9], [3, -3]], color: 'black' },
      { id: 'l1', points: [[20, -4], [20, 0]], color: 'red' }, { id: 'l2', points: [[21, 0], [21, -3]], color: 'black' },
      { id: 'l3', points: [[at('D2')[0], 11], [25, 1]], color: 'green' }, { id: 'l4', points: [[26, 0], [26, -3]], color: 'black' }] });
}

test('#6636 the Cmod A7\'s DIP-48: pins 1–24 along its top row right to left, 25–48 back along its bottom one, 0.6 inch apart; each pio its package pin', () => {
  const d = PARTS['fpga-cmod-a7'], b = BOARDS.find((x) => x.id === 'cmod-a7');
  assert.deepEqual([d.title, d.kind, d.board, d.vio, d.prefix, d.dip], ['Digilent Cmod A7', 'board', 'cmod-a7', 3.3, 'F', 48]);
  assert.deepEqual(d.pins.map((p) => p.n), Array.from({ length: 48 }, (_, i) => i + 1));
  assert.deepEqual([1, 24, 25, 48].map((n) => [d.pins[n - 1].dx, d.pins[n - 1].dy]), [[0, 0], [-23, 0], [-23, 6], [0, 6]]);
  assert.equal(new Set(d.pins.map((p) => `${p.dx},${p.dy}`)).size, 48);
  // (Digilent's pio<n>: the description's pio, in its order; 15 and 16 analog, 24 VU, 25 GND)
  const io = d.pins.filter((p) => p.dir === 'board');
  assert.deepEqual(io.map((p) => p.n), CMOD_A7_PIO);
  assert.deepEqual(io.map((p) => p.loc), b.resources.find((r) => r.name === 'pio').pins);
  assert.ok(io.every((p) => p.volts === 3.3 && p.name === `PIO${p.n}`));
  assert.deepEqual([pinOf('fpga-cmod-a7', 'PIO1').loc, pinOf('fpga-cmod-a7', 'PIO17').loc, pinOf('fpga-cmod-a7', 'PIO48').loc], ['M3', 'M1', 'V8']);
  assert.deepEqual(d.pins.filter((p) => p.dir !== 'board').map((p) => `${p.n} ${p.name} ${p.dir}${p.volts ? ` ${p.volts}` : ''}`), ['15 AIN15 nc', '16 AIN16 nc', '24 VU vcc 5', '25 GND gnd']);
  assert.deepEqual(d.bridges, []);
  // (its body: 1016 × 252 pixels at 36 a pitch, its pin 1 at the right of its top row, 18 pixels from its top; its Pmod on
  // its right end, drawn)
  assert.deepEqual([BOARD_ART['cmod-a7'], d.size], [{ w: 1016, h: 252, pitch: 36, pin1: [888, 18] }, { x0: -24.67, y0: -0.5, x1: 3.56, y1: 6.5 }]);
  assert.match(partInfo('fpga-cmod-a7').about, /^Its DIP pins \(PIO1…PIO48/);
  assert.deepEqual(partInfo('fpga-cmod-a7').pins[0], { n: 1, name: 'PIO1', role: "the board's pin", loc: 'M3' });
});

// a half breadboard (its supply taken away) with a Cmod A7 across its channel, its USB on the left: pin 1 in c24, its VU (c1)
// on the top + rail, its GND (g1) on the − rail, an LED from + to −; its pio pins drive nothing alone
test('#6636 a Cmod A7 on a breadboard: every DIP pin in a hole, its VU and GND drive the rails, an LED lit; its pio drives nothing', () => {
  const base = newCircuit('cmodled');
  const cmod = { id: 'F1', type: 'fpga-cmod-a7', x: 23, y: 2 };
  const at = (name) => { const q = partPins(cmod).find((p) => p.name === name); return [q.x, q.y]; };
  const m = normalizeCircuit({ ...base, parts: [...base.parts.filter((p) => p.type !== 'supply'), cmod, { id: 'D1', type: 'led', x: 28, y: 0 }],
    wires: [...base.wires.filter((w) => !['w1', 'w2'].includes(w.id)),
      { id: 'p1', points: [at('VU'), [1, -4]], color: 'red' }, { id: 'p2', points: [at('GND'), [2, -3]], color: 'black' },
      { id: 'l1', points: [[28, -4], [28, 0]], color: 'red' }, { id: 'l2', points: [[29, 0], [29, -3]], color: 'black' }] });
  const nets = circuitNets(m);
  for (const q of partPins(cmod).filter((p) => !p.onboard)) assert.equal([...nets.at.get(`${q.x},${q.y}`).holes].length, 1, `${q.name} in a hole`);
  // (its own LEDs', buttons' and clock's pins, #8931: on the board, in no hole)
  assert.deepEqual(partPins(cmod).filter((p) => p.onboard && nets.at.get(`${p.x},${p.y}`)?.holes.length).map((p) => p.name), []);
  const holes = new Set(nets.nets.flatMap((n) => n.holes.map((h) => h.name)));
  assert.ok(holes.has('g1') && holes.has('c1') && holes.has('g24') && holes.has('c24'));
  assert.deepEqual(lines(checkCircuit(m)), [], 'no errors, no warnings');
  const sim = createCircuitSim(m);
  sim.run();
  assert.deepEqual(sim.leds(), { D1: 'on' });
  assert.equal(sim.pin('F1', 24), '1', 'VU');
  assert.equal(sim.pin('F1', 25), '0', 'GND');
  assert.equal(sim.pin('F1', 1), 'Z', 'PIO1: its design is a System\'s');
  assert.deepEqual(sim.shorts(), []);
});

test('#5215 a Nano on a breadboard powers it: its 5V and GND drive the rails, an LED lit; its D2 drives nothing', () => {
  const m = nanoBoard();
  const nets = circuitNets(m);
  // (every pin of the Nano in a hole: rows g and c)
  const holes = new Set(nets.nets.flatMap((n) => n.holes.map((h) => h.name)));
  for (const q of partPins(m.parts.find((p) => p.id === 'A1'))) assert.ok([...nets.at.get(`${q.x},${q.y}`).holes].length === 1, `${q.name} in a hole`);
  assert.ok(holes.has('g1') && holes.has('c1'));
  assert.deepEqual(lines(checkCircuit(m)), [], 'no errors, no warnings');
  const sim = createCircuitSim(m);
  sim.run();
  assert.deepEqual(sim.leds(), { D1: 'on', D2: 'off' });
  assert.equal(sim.pin('A1', 27), '1', '5V');
  assert.equal(sim.pin('A1', 4), '0', 'GND');
  assert.equal(sim.pin('A1', 29), '0', 'its other GND, joined inside it');
  assert.equal(sim.pin('A1', pinOf('arduino-nano', 'D2').n), 'Z', 'D2: its program is a System\'s');
  assert.equal(sim.pin('A1', pinOf('arduino-nano', '3V3').n), '1', '3V3');
  assert.deepEqual(sim.shorts(), []);
});

test('#5215 a board\'s supply in the HDL: in VHDL and in Verilog, compiled, elaborated and simulated with no warnings', () => {
  const m = nanoBoard();
  for (const lang of ['vhdl', 'verilog']) {
    const g = generateCircuit(m, lang), path = lang === 'vhdl' ? 'dut.vhd' : 'dut.v';
    assert.match(g.code, lang === 'vhdl' ? /n\d+ <= '1';   -- A1 5V/ : /assign n\d+ = 1'b1;   \/\/ A1 5V/);
    assert.match(g.code, lang === 'vhdl' ? /n\d+ <= '0';   -- A1 GND/ : /assign n\d+ = 1'b0;   \/\/ A1 GND/);
    const lib = compile([{ path, text: g.code }]);
    const d = elaborate(lib, 'nanoled');
    assert.deepEqual([...lib.errors, ...d.diags, ...designChecks(lib, d, { lint: true })].map((e) => `${e.severity}: ${e.message}`), [], `${lang}: no warnings`);
    const tb = ['`timescale 1ns / 1ps', 'module tb;', '  wire D1, D2;', '  nanoled dut (.D1(D1), .D2(D2));', '  initial begin', '    #100 $display("%b%b", D1, D2);', '    $finish;', '  end', 'endmodule'].join('\n');
    const r = simulate([{ path, text: g.code }, { path: 'tb.v', text: tb }], 'tb', { until: 1e9 });
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.sim.log.map((e) => String(e.text).trim()).filter((x) => /^[01xz]+$/.test(x)), ['10'], `${lang}: D1 lit, D2 not`);
  }
});

test('#5215 #6834 a board alone on its bench: nothing said (it works on its own); two joined to nothing: each said; a board\'s 3V3 and the supply\'s − joined: a short', () => {
  const m = normalizeCircuit({ name: 'c', parts: [{ id: 'F1', type: 'fpga-basys2', x: 0, y: 0 }] });
  assert.deepEqual(lines(checkCircuit(m)), []);
  const two = normalizeCircuit({ ...m, parts: [...m.parts, { id: 'F2', type: 'fpga-basys2', x: 60, y: 0 }] });
  assert.deepEqual(lines(checkCircuit(two)), ['warning: F1 (Digilent Basys2) joins nothing', 'warning: F2 (Digilent Basys2) joins nothing']);
  const v = pinOf('fpga-basys2', '3V3'), g = pinOf('fpga-basys2', 'GND');
  const s = normalizeCircuit({ ...m, wires: [{ id: 'w1', points: [[v.dx, v.dy], [v.dx, 3], [g.dx, 3], [g.dx, g.dy]] }] });
  assert.deepEqual(lines(checkCircuit(s)), ["error: Short circuit: the supply's + and − are joined (F1 pin 5 (GND), F1 pin 6 (3V3), F1 pin 11 (GND), F1 pin 12 (3V3), …)"]);
  assert.equal(partDef('fpga-basys2').pins.filter((p) => p.supply && p.dir === 'vcc').length, 4);
});

test('#5215 #8938 the boards listed and added (A1), in every build (#9159)', () => {
  const m = newCircuit('c');
  assert.equal(partsList().filter((x) => x.kind === 'board').length, 101);   // (the Papilio One, the UPduino and the Tang Nano 20K + VGA, #10936)   // (the Explorer 16/32 with its dsPIC33, and with its PIC32, #5506)   // (the ESP32 DevKit V1, #10123)   // (the Arduino Uno R4 Minima and WiFi, #10124)   // (the PICDEM 4, #10068)   // (the PICDEM 2 Plus, #5506)   // (the ESP32-C3 SuperMini, #10123; the Arduino Nano ESP32, #10123; the Nucleo-F446RE and the Black Pill, #10122; the Nano 33 BLE Rev2, #10124; the XIAO ESP32C3 and ESP32S3, the D1 mini and the NodeMCU, #10123)   // (the Arduino Mega 2560, the Leonardo, the Pro Mini and the Pro Micro, #10121; the Pro Mini and the Pro Micro at 3.3 V, #10430)   // (the PYNQ-Z1, the PYNQ-Z2 and the Cora Z7, #4692)   // (the Certus-NX Versa and its + VGA, #9212)   // (the CrossLink-NX Evaluation Board and its + VGA, #9212)   // (the iCEstick and its + VGA, #8365)   // (the MSP430 LaunchPads, #6648)   // (the Pico 2 W, #7038)   // (the Blue Pill and the Nucleo-F401RE, #6647)   // (the BBC micro:bit v2, #6646)   // (the Pico 2, #6644)   // (the ESP32-C3's and ESP32-S3's DevKits, #6645)   // (the Tang Nano 1K and its + VGA, #6984)   // (the Tang Nano 4K and its + VGA, #6961)   // (RealDigital's Boolean Board and Urbana, #6883)   // (the Tang Primer Docks and their + VGA, #6902)   // (the Colorlight i5, #6899)   // (the Tang Nano 20K, #6641)   // (the OrangeCrab and its + VGA, #6893)   // (the GateMate + VGA, #6760)   // (the Arty A7, #6635)   // (the Cmod A7, #6636)   // (the UPduino v3, #6638)   // (the Terasic boards, #6755)   // (the + VGA boards, #6753)   // (the GateMate Evaluation Board, #6748; the Arty S7 and the EDGE Spartan 6, #6750; the Picos, #5898; the Explorer 16/32, #5484; the Zybo Z7, #6433; the Digilent 7-series, #6602; the Nexys3 and the Atlys, #6607; the Spartan-3 boards, #6610; the Mimas V2 and the Cmod S6, #6612; the Lattice and Gowin boards, #6617)
  const r = addPart(m, { type: 'arduino-uno', at: [0, 30] });
  assert.deepEqual([r.id, r.model.parts.at(-1)], ['A1', { id: 'A1', type: 'arduino-uno', x: 0, y: 30 }]);
});

// the Explorer 16/32's I/O pin access headers as its schematic draws them (revision 6.3, sheet 2): J46's and J48's pins
// 1 to 50, each its net (P<the PIM's pin>, a supply, or one the PIM leaves); the device's pin of each PIM pin from the
// PIM's information sheet (silinx-pic24's PIM_PINS)
const SCH_J46 = ['P77', 'P76', 'P79', 'P78', 'P81', 'P80', 'P83', 'P82', 'P85', 'P84', 'P87', 'P86', 'P89', 'P88', 'P91', 'P90', 'P93', 'P92', 'P95', 'P94',
  'P97', 'P96', 'P99', 'P98', 'P1', 'P100', 'P3', '+3.3V', 'P5', 'P4', 'P7', 'P6', 'P9', 'P8', 'P11', 'P10', 'P13', 'P12', 'GND', 'P14',
  'P17', '+3.3V', 'P19', 'P18', 'P21', 'P20', 'P23', 'P22', 'P25', 'P24'];
const SCH_J48 = ['P26', 'P27', 'P28', 'P29', 'VDD_PIM', 'GND', 'P32', 'P33', 'P34', 'P35', 'GND', '+9V', 'P38', 'P39', 'P40', 'P41', 'P42', 'P43', 'P44', 'GND',
  '+9V', 'P47', 'P48', 'P49', 'P50', 'P51', 'P52', 'P53', 'P54', 'P55', 'P56', 'P57', 'P58', 'P59', 'P60', 'P61', '+3.3V', 'X2OSC', '+5V', 'GND',
  'P66', 'P67', 'P68', 'P69', 'P70', 'P71', 'P72', 'P73', 'P74', 'GND'];

test('#5484 the Explorer 16/32\'s pins: J46 and J48 as its schematic has them, each P<n> the PIM\'s pin n\'s device pin; supplies, unconnected holes, RB10\'s two holes joined; on the grid as drawn', () => {
  const d = PARTS['explorer-1632'], b = MCU_BOARDS.find((x) => x.id === 'explorer-1632');
  assert.deepEqual([d.kind, d.board, d.title, d.vio, d.pins.length], ['board', 'explorer-1632', 'Explorer 16/32', 3.3, 100]);
  // (its names: the schematic's, its supplies as the parts name them)
  const SUPPLY = { '+3.3V': '3V3', '+5V': '5V', '+9V': '9V' };
  assert.deepEqual(d.pins.map((p) => p.name), [...SCH_J46, ...SCH_J48].map((s) => SUPPLY[s] ?? s));
  // (each P<n> a board pin, the device's PIM_PINS[n], but the PIM's unmapped ones and the four the board's DNP resistors cut)
  const cut = ['P26', 'P27', 'P73', 'P74'];
  for (const p of d.pins.filter((x) => /^P\d+$/.test(x.name))) {
    const dev = cut.includes(p.name) ? undefined : PIM_PINS[p.name.slice(1)];
    assert.deepEqual([p.dir, p.as], dev ? ['board', dev] : ['nc', undefined], p.name);
    if (dev) assert.ok(b.pins.includes(dev) && p.volts === 3.3, p.name);
  }
  assert.deepEqual(d.pins.filter((p) => p.dir === 'nc').map((p) => p.name), ['P85', 'P86', 'P13', 'P26', 'P27', 'VDD_PIM', '9V', '9V', 'X2OSC', 'P73', 'P74']);
  assert.deepEqual(d.pins.filter((p) => p.supply).map((p) => `${p.name}:${p.dir}:${p.volts ?? ''}`), ['3V3:vcc:3.3', 'GND:gnd:', '3V3:vcc:3.3', 'GND:gnd:', 'GND:gnd:', 'GND:gnd:', '3V3:vcc:3.3', '5V:vcc:5', 'GND:gnd:', 'GND:gnd:']);
  const n = (s) => d.pins.find((p) => p.name === s).n;
  assert.ok(d.bridges.some(([a, c]) => a === n('P25') && c === n('P34')), 'P25 and P34, RB10');
  assert.equal(PIM_PINS[25], PIM_PINS[34]);
  // (on the 0.1 inch grid: J46's pin 1 the part's place, its odd pins the right row, J48 8 to the right; 25 rows up)
  const at = (s) => { const p = d.pins.find((x) => x.name === s); return [p.dx, p.dy]; };
  assert.deepEqual([at('P77'), at('P76'), at('P25'), at('P24'), at('P26'), at('P27'), at('P74')], [[0, 0], [-1, 0], [0, -24], [-1, -24], [8, 0], [7, 0], [8, -24]]);
  // (its drawing's pin 1 where J46's pin 1 is drawn: web/js/emulator-explorer.js, J46 at x 484, y 179, 11.4 a pin)
  const a = BOARD_ART['explorer-1632'];
  assert.deepEqual([a.w, a.h, a.pitch, a.pin1], [708, 510, 11.4, [484 + 1.5 * 11.4, Math.round((179 + 24.5 * 11.4) * 10) / 10]]);
});

test('#6753 the + VGA boards: their base board\'s drawing, its pins but those their VGA module covers, the VGA\'s pins all among those', () => {
  const part = (b) => BOARD_PARTS.find((d) => d.board === b);
  const want = { 'icebreaker-vga': 0, 'ulx3s-vga': 20, 'step-mxo2-vga': 30, 'machxo3-sk-vga': 32, 'tangnano9k-vga': 38, 'crosslink-nx-evn-vga': 52, 'certus-nx-versa-vga': 18, 'gatemate-evb-vga': 0, 'orangecrab-vga': 14, 'tangprimer20k-vga': 32, 'tangprimer25k-vga': 64, 'tangnano4k-vga': 32, 'tangnano1k-vga': 27, 'upduino-vga': 30, 'tangnano20k-vga': 28, 'papilio-one-vga': 56 };
  assert.deepEqual(Object.keys(VGA_OVER), Object.keys(want));
  for (const [id, { over, module }] of Object.entries(VGA_OVER)) {
    const d = part(id), base = part(d.art), b = BOARDS.find((x) => x.id === id);
    assert.deepEqual([d.type, d.title, d.size, d.pins.length, module], [`fpga-${id}`, b.name, base.size, want[id], id === 'icebreaker-vga' ? 'PmodVGA' : 'VGA'], id);
    // (the pins under its module: under its rectangle, or one of them on headers apart, #6902)
    const under = (q) => [over].flat().some((o) => q.dx >= o.x0 && q.dx <= o.x1 && q.dy >= o.y0 && q.dy <= o.y1);
    // (its pins its base's not under the module, in order, numbered again)
    assert.deepEqual(d.pins.map((q) => [q.n, q.name, q.dx, q.dy, q.loc ?? null]), base.pins.filter((q) => !under(q)).map((q, i) => [i + 1, q.name, q.dx, q.dy, q.loc ?? null]), id);
    // (every pin of its VGA a pin of its base under the module, none of its own)
    const vga = b.resources.filter((r) => /^vga_/.test(r.name)).flatMap((r) => r.pins).map(String);
    assert.equal(vga.length, 10, id);
    for (const loc of vga) {
      assert.ok(base.pins.some((q) => String(q.loc) === loc && under(q)), `${id}: ${loc} under its module`);
      assert.ok(!d.pins.some((q) => String(q.loc) === loc), `${id}: ${loc} not its part's`);
    }
  }
});

test('#7027 regression: an IC\'s input on a board\'s pin is driven (its node\'s, in the System): the Uno\'s shield\'s 74HC595 not warned floating; one on nothing still is', () => {
  const read = (f) => normalizeCircuit(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', f), 'utf8')));
  const said = (m) => checkCircuit(m).map((x) => `${x.severity}: ${x.message}`);
  const uno = read('examples/blinky-arduino/bench/bench.circ.json');
  assert.deepEqual(said(uno), []);
  // (its SER's wire from D11 taken away: SER on nothing, warned as before)
  const u1 = partPins(uno.parts.find((p) => p.id === 'U1')).find((q) => q.name === 'SER');
  const off = { ...uno, wires: uno.wires.filter((w) => !w.points.some(([x, y]) => x === u1.x && y === u1.y)) };
  assert.deepEqual(said(off), ['warning: U1 pin 14 (SER) is floating: a 74LS input reads high']);
});

test('#8365 the iCEstick a part of the bench: J1, J3 and the Pmod J2 its pins, each over its pad on its drawing; its + VGA the same board', async () => {
  const { ICESTICK_J1, ICESTICK_J3, ICESTICK_PMOD } = await import('../core/boards.js');
  const d = PARTS['fpga-icestick'], a = BOARD_ART.icestick;
  const by = (name) => d.pins.find((p) => p.name === name || (p.supply && name === p.name));
  const loc = (J, n) => d.pins.find((p) => p.name === `${J}_${n}`)?.loc;
  // (J1's and J3's pins 3..10 its FPGA pins, as the board's description lists them; 1 and 2 its 3V3 and GND)
  assert.deepEqual([3, 4, 5, 6, 7, 8, 9, 10].map((n) => loc('J1', n)), ICESTICK_J1);
  assert.deepEqual([3, 4, 5, 6, 7, 8, 9, 10].map((n) => loc('J3', n)), ICESTICK_J3);
  assert.deepEqual([1, 2, 3, 4, 7, 8, 9, 10].map((n) => loc('J2', n)), ICESTICK_PMOD);
  assert.deepEqual(d.pins.filter((p) => p.supply).map((p) => [p.name, p.dx, p.dy]),
    [['3V3', 0, 0], ['GND', -1, 0], ['3V3', 0, 9], ['GND', -1, 9], ['GND', -2, 3], ['3V3', -2, 2], ['GND', -3, 3], ['3V3', -3, 2]]);
  assert.equal(d.pins.length, 32);
  assert.equal(by('J1_3').volts, 3.3);
  // (each pin within 0.4 pitch of its pad on the drawing: J1's and J3's rows, 10 pads each from pin 1's at the right end,
  // J3 8.65 pitches under J1; the Pmod's two columns, its pin 1 at the bottom right)
  const px = (p) => [a.pin1[0] + p.dx * a.pitch, a.pin1[1] + p.dy * a.pitch];
  const pad = (p) => {
    const [J, n] = p.name.split('_').map((s, i) => (i ? +s : s));
    if (p.supply) return null;
    if (J === 'J2') { const c = n > 6 ? 0 : 1, r = 5 - ((n - 1) % 6); return [[891, 914][c], 57 + r * 23.7]; }
    return [965 - (n - 1) * 23.7, J === 'J1' ? 15 : 220];
  };
  for (const p of d.pins.filter((q) => !q.supply)) {
    const [x, y] = px(p), [X, Y] = pad(p);
    assert.ok(Math.hypot(x - X, y - Y) < 0.4 * a.pitch, `${p.name}: ${x},${y} by its pad ${X},${Y}`);
  }
  // (on the drawing, every pin apart)
  for (const p of d.pins) { const [x, y] = px(p); assert.ok(x >= 0 && x <= a.w && y >= 0 && y <= a.h, p.name); }
  assert.equal(new Set(d.pins.map((p) => `${p.dx},${p.dy}`)).size, d.pins.length);
  // (its + VGA: its VGA on a breadboard, wired to its pins: the same pins, drawn as the iCEstick)
  const v = PARTS['fpga-icestick-vga'];
  assert.deepEqual([v.board, v.art, v.title], ['icestick-vga', 'icestick', 'Lattice iCEstick + VGA']);
  assert.deepEqual(v.pins, d.pins);
  assert.match(partInfo('fpga-icestick').about, /^A USB stick, its pins its headers'/);
});
