// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The design's signals at a bench's FPGA boards and chips (#8070, core/bench-signals.js): each board's or chip's part of an
// FPGA node with the port its constraints file puts on each package pin, gates-fpga's on a Basys2 and on its bare chip;
// a board's part (LD0, SW3…) named by its resource's pin; a part of no FPGA node, a microcontroller's, left out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { partSignals, resourceSignal, signalLines } from '../core/bench-signals.js';
import { benchSystem } from '../core/system-doc.js';
import { partDef } from '../core/circuit-parts.js';
import { normalizeCircuit } from '../core/circuit.js';
import { withNodePins } from '../core/system-constraints.js';
import { BOARDS } from '../core/boards.js';

const UCF = await fs.readFile(new URL('../examples/gates-fpga/constraints/gates.ucf', import.meta.url), 'utf8');
const GATES = { P11: 'sw<0>', L3: 'sw<1>', K3: 'sw<2>', B4: 'sw<3>', M5: 'led<0>', M11: 'led<1>' };
const bench = (parts) => normalizeCircuit({ format: 'silinx-circuit', version: 1, name: 'bench', parts, wires: [] });
const signalsOf = (m, texts) => partSignals(withNodePins(benchSystem(m, { defOf: partDef }), texts).system, m);
const basys2 = BOARDS.find((b) => b.id === 'basys2');

test('#8070 a Basys2 on the bench: the port gates.ucf puts on each package pin', () => {
  const m = bench([{ id: 'B1', type: 'fpga-basys2', x: 0, y: 0, label: 'fpga', module: 'gates', constraints: 'fpga/gates.ucf' },
    { id: 'B2', type: 'arduino-uno', x: 60, y: 0, label: 'uno' }]);
  const sig = signalsOf(m, { 'fpga/gates.ucf': UCF });
  assert.deepEqual(sig, { B1: GATES }, 'the Arduino\'s part left out');
  // (its parts as the Board Emulator labels them: LD1, LD0, SW3…SW0; a part no port is on, a dash)
  assert.deepEqual([['led', 1], ['led', 0], ['sw', 3], ['sw', 0], ['led', 7], ['btn', 0], ['an', 2]].map(([r, k]) => resourceSignal(basys2, sig.B1, r, k)),
    ['led<1>', 'led<0>', 'sw<3>', 'sw<0>', '—', '—', '—']);
  // (no signals known: none drawn; a resource the board does not have: a dash)
  assert.equal(resourceSignal(basys2, null, 'led', 0), null);
  assert.equal(resourceSignal(basys2, sig.B1, 'lcd_e', 0), '—');
});

test('#8070 the signals follow the constraints: none yet, a port moved, a lower-case pin', () => {
  const m = bench([{ id: 'B1', type: 'fpga-basys2', x: 0, y: 0, label: 'fpga', module: 'gates', constraints: 'fpga/gates.ucf' }]);
  assert.deepEqual(signalsOf(m, {}), { B1: {} }, 'no constraints file yet: no port on any pin (each part a dash)');
  const moved = UCF.replace('NET "led<0>" LOC = "M5"', 'NET "led<0>" LOC = "g1"');
  const sig = signalsOf(m, { 'fpga/gates.ucf': moved });
  assert.equal(sig.B1.G1, 'led<0>');
  assert.equal(sig.B1.M5, undefined);
  assert.equal(resourceSignal(basys2, sig.B1, 'led', 7), 'led<0>', 'LD7 is on G1');
  assert.equal(resourceSignal(basys2, sig.B1, 'led', 0), '—');
});

test('#8070 a bare chip (#8049): its package pins\' ports; a part labelled as no node, none', () => {
  const m = bench([{ id: 'U1', type: 'chip:xc3s250e-cp132', x: 0, y: 0, label: 'fpga', module: 'gates', constraints: 'fpga/gates.ucf' }]);
  assert.deepEqual(signalsOf(m, { 'fpga/gates.ucf': UCF }), { U1: GATES });
  // (a System whose nodes are not the bench's parts: nothing)
  assert.deepEqual(partSignals({ nodes: [{ id: 'other', kind: 'fpga', pins: { x: 'M5' } }] }, m), {});
  assert.deepEqual(partSignals(null, m), {});
  assert.deepEqual(partSignals({ nodes: [] }, null), {});
});

test('#8070 the signals said (the MCP\'s check_drawing of a bench): at the board\'s parts, at the chip\'s pins', () => {
  const m = bench([{ id: 'B1', type: 'fpga-basys2', x: 0, y: 0, label: 'fpga', module: 'gates', constraints: 'fpga/gates.ucf' },
    { id: 'U1', type: 'chip:xc3s250e-cp132', x: 0, y: 40, label: 'chip', module: 'gates', constraints: 'chip/gates.ucf' }]);
  const ucf = `${UCF}NET "x<10>" LOC = "B2" ;\nNET "x<2>" LOC = "A1" ;\n`;
  assert.deepEqual(signalLines(m, signalsOf(m, { 'fpga/gates.ucf': ucf, 'chip/gates.ucf': UCF })), [
    'Signals at fpga (Digilent Basys2): led<0> at LED0 (M5), led<1> at LED1 (M11), sw<0> at SW0 (P11), sw<1> at SW1 (L3), sw<2> at SW2 (K3), sw<3> at SW3 (B4), x<2> at A1, x<10> at JA1 (B2)',
    'Signals at chip (XC3S250E CP132): led<0> at M5, led<1> at M11, sw<0> at P11, sw<1> at L3, sw<2> at K3, sw<3> at B4',
  ]);
  assert.deepEqual(signalLines(m, {}), []);
});
