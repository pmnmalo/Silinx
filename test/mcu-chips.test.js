// The bare microcontroller chips (#7662, core/mcu-chips.js): each in its real package, its pins its datasheet's, each its
// board's pin (an ATmega328P's PD0 the Uno's D0, its PB5 D13, its PC0 A0; an RP2040's GPIO0 the Pico's GP0, its GPIO23 not
// on the Pico: not simulated; an MSP430G2553's P1.6 the G2ET's P1_6), its supply's and crystal's pins not simulated; its node
// its board's, a microcontroller's (partNodeKind, the bench's reader); its pin wired on a bench its node's pin (an LED on
// PB5: the node's D13); the Chips group lists them after the FPGAs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mcuChipPart } from '../core/mcu-chips.js';
import { MCU_CHIP_TYPES } from '../core/mcu-chip-index.js';
import { partDef } from '../core/circuit-parts.js';
import { partNodeKind, benchPartDef, benchSystem } from '../core/system-doc.js';
import { benchDevices } from '../core/bench-shape.js';
import { normalizeCircuit } from '../core/circuit.js';
import { circuitNodePins } from '../core/system-circuit.js';
import { CHIP_TYPES } from '../core/chip-parts.js';

const as = (type) => Object.fromEntries(partDef(type).pins.map((q) => [q.name, q.as ?? null]));

test('#7662 the microcontroller chips: their types, packages, pins and their boards\' pins', () => {
  assert.deepEqual(MCU_CHIP_TYPES, ['chip:atmega328p-pdip28', 'chip:rp2040-qfn56', 'chip:msp430g2553-pdip20']);
  assert.deepEqual(MCU_CHIP_TYPES.map((t) => { const d = partDef(t); return [d.title, d.kind, d.board, d.form, d.pins.length]; }),
    [['ATMEGA328P PDIP28', 'chip', 'arduino-uno', 'dip', 28], ['RP2040 QFN56', 'chip', 'pico', 'qfp', 56], ['MSP430G2553 PDIP20', 'chip', 'msp-exp430g2et', 'dip', 20]]);
  const m = as('chip:atmega328p-pdip28');
  assert.deepEqual([m.PD0, m.PD7, m.PB0, m.PB5, m.PC0, m.PC5, m.PC6, m.VCC, m.PB6], ['D0', 'D7', 'D8', 'D13', 'A0', 'A5', null, null, null]);
  const r = as('chip:rp2040-qfn56');
  assert.deepEqual([r.GPIO0, r.GPIO22, r.GPIO23, r.GPIO25, r.GPIO26_ADC0, r.GPIO29_ADC3, r.QSPI_SS], ['GP0', 'GP22', null, 'GP25', 'GP26', null, null]);
  const t = as('chip:msp430g2553-pdip20');
  assert.deepEqual([t['P1.0'], t['P1.6'], t['P2.6'], t.DVCC, t.RST], ['P1_0', 'P1_6', 'P2_6', null, null]);
  // (a DIP's pin 1 at its bottom row's left, its last above it; its pins numbered 1…n)
  const d = mcuChipPart('chip:atmega328p-pdip28');
  assert.deepEqual([d.pins[0], d.pins[13], d.pins[14], d.pins[27]].map((q) => [q.n, q.name, q.dx, q.dy]), [[1, 'PC6', 0, 0], [14, 'PB0', 13, 0], [15, 'PB1', 13, -3], [28, 'PC5', 0, -3]]);
  assert.equal(mcuChipPart('chip:xc3s250e-cp132'), null);
  assert.deepEqual(CHIP_TYPES.slice(-3), MCU_CHIP_TYPES);
});

test('#7662 a microcontroller chip\'s node: its board\'s, a microcontroller\'s; an FPGA chip\'s still an FPGA\'s', () => {
  assert.equal(partNodeKind({ type: 'chip:atmega328p-pdip28' }, partDef('chip:atmega328p-pdip28')), 'mcu');
  assert.equal(partNodeKind({ type: 'chip:xc3s250e-cp132' }, partDef('chip:xc3s250e-cp132')), 'fpga');
  assert.deepEqual(benchPartDef('chip:rp2040-qfn56'), { kind: 'chip', board: 'pico' });
  assert.deepEqual(benchPartDef('chip:xc3s250e-cp132'), { kind: 'chip' });
  const m = { parts: [{ id: 'X1', type: 'chip:atmega328p-pdip28', x: 0, y: 0, label: 'atmega328p' }] };
  assert.deepEqual(benchDevices(m).map((d) => [d.id, d.kind, d.board]), [['X1', 'mcu', 'arduino-uno']]);
  const n = benchSystem(m, { defOf: partDef }).nodes[0];
  assert.deepEqual([n.id, n.kind, n.board, n.chip], ['atmega328p', 'mcu', 'arduino-uno', 'atmega328p-pdip28']);
});

test('#7662 a microcontroller chip\'s pin wired on a bench: its board\'s pin of its node (an LED on PB5, the node\'s D13)', () => {
  // (PB5 its pin 19, on its top row: x 27 − 18 = 9, y −3)
  const m = normalizeCircuit({ format: 'silinx-circuit', version: 1, name: 'b', parts: [{ id: 'X1', type: 'chip:atmega328p-pdip28', x: 0, y: 0, label: 'atmega328p' }, { id: 'D1', type: 'led', x: 9, y: -7 }],
    wires: [{ id: 'w', points: [[9, -3], [9, -7]] }] });
  const sys = benchSystem(m, { defOf: partDef }), bench = sys.nodes.find((x) => x.kind === 'circuit');
  const r = circuitNodePins(sys, bench, m);
  assert.deepEqual([r.boards, r.pins.map((p) => [p.name, p.nodePin, p.node]), r.problems], [[{ part: 'X1', title: 'ATMEGA328P PDIP28', node: 'atmega328p' }], [['X1:PB5', 'D13', 'atmega328p']], []]);
});
