// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A bench's chips of the project's modules run in Emulate Bench too (#7194; before, a module chip on a multi-device bench
// drove nothing there): systemInputs carries the project's HDL and drawings to the run when a circuit holds one (chips()
// not asked otherwise), the circuit node runs them (core/circuit-live-model.js chipRunner: their HDL compiled, their
// drawings by their engines): a buffer module between a switch and an LED lights it while the switch is on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chipRunner } from '../core/circuit-live-model.js';
import { CircuitNode } from '../core/system-sim-circuit.js';
import { modulePart } from '../core/circuit-modules.js';
import { setModuleParts, partPins } from '../core/circuit-parts.js';
import { normalizeCircuit } from '../core/circuit.js';
import { systemInputs } from '../core/system-run.js';

const INV = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity inv is\n  port (a : in std_logic; y : out std_logic);\nend inv;\narchitecture r of inv is\nbegin\n  y <= not a;\nend r;\n';
const BUF = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity inv is\n  port (a : in std_logic; y : out std_logic);\nend inv;\narchitecture r of inv is\nbegin\n  y <= a;\nend r;\n';
const FSM = { name: 'blink', clock: 'clk', reset: 'rst', inputs: [], outputs: [{ name: 'q', width: 1, default: '0' }],
  states: [{ id: 's1', name: 'A', x: 0, y: 0, outputs: {} }, { id: 's2', name: 'B', x: 9, y: 0, outputs: { q: '1' } }],
  transitions: [{ id: 't1', from: 's1', to: 's2', cond: '1' }, { id: 't2', from: 's2', to: 's1', cond: '1' }], initial: 's1' };

test('#7194 chipRunner: the HDL compiled, the drawings by their engines; HDL that does not compile: none runs', () => {
  const r = chipRunner({ hdl: [{ path: 'src/inv.vhd', text: INV }], drawings: { 'src/blink.fsm.json': JSON.stringify(FSM) } });
  assert.equal(typeof r('inv').make, 'function');
  assert.equal(r('inv').engine, undefined);
  assert.equal(r('blink').engine, 'fsm');
  assert.deepEqual(r('inv').make().run({ a: '0' }), { y: '1' });
  assert.match(chipRunner({ hdl: [{ path: 'x.vhd', text: 'entity' }] })('inv').reason, /./);
});

test('#8219 chipRunner: a drawing\'s HDL made in memory (its path the drawing\'s, its lang said) compiled with the rest', () => {
  const r = chipRunner({ hdl: [{ path: 'src/inv.sch.json', text: INV, lang: 'vhdl' }] });
  assert.deepEqual(r('inv').make().run({ a: '1' }), { y: '0' });
  // (one with no lang nor an HDL file's end: not compiled, as before)
  assert.match(chipRunner({ hdl: [{ path: 'src/inv.sch.json', text: INV }] })('inv').reason, /./);
});

// the bench: a switch, the module's chip, an LED to the supply's ground, wired pin to pin
function bench() {
  setModuleParts([modulePart({ name: 'inv', ports: [{ name: 'a', dir: 'in', width: 1 }, { name: 'y', dir: 'out', width: 1 }] }, 'src/inv.vhd').def]);
  const parts = [{ id: 'S1', type: 'logic-switch', x: 0, y: 0 }, { id: 'U1', type: 'module:inv', x: 10, y: 10 }, { id: 'D1', type: 'led', x: 30, y: 0 }, { id: 'G1', type: 'supply', x: 40, y: 0 }];
  const pin = (id, name) => partPins(parts.find((p) => p.id === id)).find((p) => p.name === name || String(p.n) === String(name));
  const S = partPins(parts[0])[0], A = pin('U1', 'a'), Y = pin('U1', 'y'), [L, K] = partPins(parts[2]), G = pin('G1', '-');
  return normalizeCircuit({ name: 'bench', parts, wires: [{ id: 'w1', points: [[S.x, S.y], [A.x, A.y]] }, { id: 'w2', points: [[Y.x, Y.y], [L.x, L.y]] }, { id: 'w3', points: [[K.x, K.y], [G.x, G.y]] }] });
}

test('#7194 a circuit node with its chips\' runner: a buffer\'s chip lights the LED while the switch is on; without one, nothing', () => {
  const m = bench();
  const lit = (n) => n.sim.outputs().D1;
  const run = new CircuitNode({ model: m, pins: [], runner: chipRunner({ hdl: [{ path: 'src/inv.vhd', text: BUF }] }) });
  run.setInput('S1', true);
  run.advanceTo(1e9);
  assert.equal(lit(run), '1', 'switch on: its LED on');
  run.setInput('S1', false);
  run.advanceTo(2e9);
  assert.notEqual(lit(run), '1', 'switch off: its LED off');
  const none = new CircuitNode({ model: m, pins: [] });
  none.setInput('S1', true);
  none.advanceTo(1e9);
  assert.notEqual(lit(none), '1', 'no runner: the chip drives nothing (as before)');
});

test('#7194 systemInputs: the chips\' sources asked for a circuit holding a module\'s chip only, carried by its plan', async () => {
  const m = bench();
  const sys = { name: 's', nodes: [{ id: 'bench', kind: 'circuit', circuit: 'bench.circ.json', bench: true, interfaces: [] }], links: [] };
  let asked = 0;
  const chips = async () => { asked++; return { hdl: [{ path: 'src/inv.vhd', text: INV }], drawings: {} }; };
  const r = await systemInputs(sys, { netlist: async () => null, firmware: async () => '', circuit: async () => JSON.stringify(m), chips });
  assert.equal(r.error, undefined, r.error);
  assert.equal(asked, 1);
  assert.deepEqual(r.plan.circuits.find((c) => c.id === 'bench').chips.hdl.map((h) => h.path), ['src/inv.vhd']);
  const plain = normalizeCircuit({ ...m, parts: m.parts.filter((p) => p.id !== 'U1'), wires: [] });
  const r2 = await systemInputs(sys, { netlist: async () => null, firmware: async () => '', circuit: async () => JSON.stringify(plain), chips });
  assert.equal(asked, 1, 'no module chip: not asked');
  assert.equal(r2.plan?.circuits?.[0]?.chips, undefined);
});
