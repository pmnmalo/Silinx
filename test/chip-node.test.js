// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A device's own chip on the bench (#6840, chip:<part>-<package>, a device with no board) is an FPGA's node (#7189: every
// device on the bench a node, its settings on its part, before #7191 moves a single device's there): its part keeps its
// node settings (its top module, constraints, language) through the circuit's normal form, edit_circuit's set sets them as
// a board's, the System made from the bench has its node (no board, its chip named), whose check and run say it is not
// run yet (its pins are not simulated), a warning, not the error of an FPGA node with no board.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { partNodeKind, isNodePart, benchSystem, BENCH_PATH } from '../core/system-doc.js';
import { partDef } from '../core/circuit-parts.js';
import { normalizeCircuit } from '../core/circuit.js';
import { checkSystem } from '../core/system-check.js';
import { nodeRefusal } from '../core/system-node.js';
import { setNodeProps } from '../core/bench-node.js';
import { scratchEnv } from './server-helpers.js';

const CHIP = 'chip:xc3s250e-cp132';
const NOT_RUN = 'fpga: the device\'s own chip (XC3S250E-CP132), not run in the System: its pins are not simulated yet; a board on the bench is';
const bench = (parts) => normalizeCircuit({ format: 'silinx-circuit', version: 1, name: 'bench', parts, wires: [] });

test('#7189 a device\'s own chip is an FPGA\'s node; a breadboard\'s IC is none', () => {
  assert.equal(partNodeKind({ type: CHIP }, partDef(CHIP)), 'fpga');
  assert.equal(isNodePart(partDef(CHIP)), true);
  assert.equal(partNodeKind({ type: '7400' }, partDef('7400')), null);
  assert.equal(isNodePart(partDef('7400')), false);
});

test('#7189 its part keeps its node settings through the normal form; the System of its bench has its node, its chip named, no board', () => {
  const m = bench([{ id: 'U1', type: CHIP, x: 0, y: 0, label: 'fpga', module: 'top', constraints: 'fpga/top.ucf', lang: 'verilog', firmware: 'x.hex' },
    { id: 'B1', type: 'arduino-uno', x: 30, y: 0, label: 'uno' }]);
  assert.deepEqual(m.parts[0], { id: 'U1', type: CHIP, x: 0, y: 0, label: 'fpga', module: 'top', constraints: 'fpga/top.ucf', lang: 'verilog' }, 'an FPGA\'s settings, not a microcontroller\'s');
  const sys = benchSystem(m, { defOf: partDef });
  assert.deepEqual(sys.nodes.map((n) => [n.id, n.kind, n.board ?? null, n.chip ?? null, n.module ?? null, n.lang ?? null]),
    [['fpga', 'fpga', null, 'xc3s250e-cp132', 'top', 'verilog'], ['uno', 'mcu', 'arduino-uno', null, null, 'c'], ['bench', 'circuit', null, null, null, null]]);
  // (its check: not run, a warning; no error; its run refused with the same words)
  const r = checkSystem(sys, {});
  assert.deepEqual(r.filter((x) => x.ref?.id === 'fpga').map((x) => [x.severity, x.message]), [['warning', NOT_RUN], ['warning', 'fpga joins nothing: no link reaches it']]);
  assert.ok(!r.some((x) => x.severity === 'error'), JSON.stringify(r));
  assert.equal(nodeRefusal(sys.nodes[0]), NOT_RUN);
  // (an FPGA node with no board and no chip: the error, as before)
  assert.ok(checkSystem({ ...sys, nodes: sys.nodes.map((n) => (n.id === 'fpga' ? { ...n, chip: undefined } : n)) }, {}).some((x) => x.severity === 'error' && x.message === 'fpga: an FPGA node with no board'));
});

test('#7189 its node settings set as a board\'s (core/bench-node.js setNodeProps): its top, its language; a microcontroller\'s refused', () => {
  const m = bench([{ id: 'U1', type: CHIP, x: 0, y: 0, label: 'fpga' }]);
  const r = setNodeProps(m, 'U1', { module: 'top', lang: 'verilog' });
  assert.equal(r.error, undefined, r.error);
  assert.deepEqual([r.model.parts[0].module, r.model.parts[0].lang, r.node.chip], ['top', 'verilog', 'xc3s250e-cp132']);
  assert.match(setNodeProps(m, 'U1', { firmware: 'a.hex' }).error, /^U1 \(fpga\) has no node setting 'firmware'/);
});

let tmp, P, handle;
before(async () => { tmp = await scratchEnv('silinx-chip-node-'); P = await import('../server/projects.js'); ({ handle } = await import('../server/mcp.js')); });
after(() => tmp && fs.rm(tmp, { recursive: true, force: true }));
let rpc = 0;
const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++rpc, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, isError: r.isError }; };

test('#7189 the MCP: an FPGA example with no board, its chip\'s settings set by edit_circuit (refused before: no node); its bench checked clean', async () => {
  await P.createProject({ name: 'Chip', template: 'blinky-fpga', board: null });
  await P.trustProject('Chip');
  assert.equal(JSON.parse(await P.readFile('Chip', BENCH_PATH)).parts[0].type, CHIP);
  const set = await call('edit_circuit', { project: 'Chip', path: BENCH_PATH, operations: [{ op: 'set', id: 'U1', module: 'top', lang: 'vhdl' }] });
  assert.equal(set.isError, false, set.text);
  assert.equal(set.text, 'U1 (node xc3s250e): module "top", lang "vhdl"\nProcess "Check Circuit" of bench.circ.json completed successfully.');
  const part = JSON.parse(await P.readFile('Chip', BENCH_PATH)).parts[0];
  assert.deepEqual([part.module, part.lang], ['top', 'vhdl']);
  const check = await call('check_drawing', { project: 'Chip', file: BENCH_PATH });
  assert.equal(check.text, 'Process "Check Circuit" of bench.circ.json completed successfully.');
  // (its project as it was: its top, its simulation)
  const sim = await call('simulate', { project: 'Chip' });
  assert.equal(sim.isError, false, sim.text);
  assert.match(sim.text, /^Simulation of <tb_top> stopped at 1000 ns\./);
});

test('#7657 a multi-device project\'s System read from its bench keeps a device\'s own chip: its node, no board, its chip; shown with it', async () => {
  const { benchPartDef, readSystem } = await import('../core/system-doc.js');
  const { projectNodes } = await import('../core/project-nodes.js');
  assert.deepEqual(benchPartDef(CHIP), { kind: 'chip' });
  assert.equal(benchPartDef('chip:nonsense'), null);
  const text = JSON.stringify(bench([{ id: 'U1', type: CHIP, x: 0, y: 0, label: 'fpga', module: 'uart', lang: 'vhdl' }, { id: 'X1', type: 'explorer-1632', x: 30, y: 0, label: 'pic' }]));
  const sys = readSystem(text, { path: BENCH_PATH }).system;
  assert.deepEqual(sys.nodes.map((n) => [n.id, n.kind, n.board ?? null, n.chip ?? null]), [['fpga', 'fpga', null, 'xc3s250e-cp132'], ['pic', 'mcu', 'explorer-1632', null], ['bench', 'circuit', null, null]]);
  const pj = { name: 'p', kind: 'system', board: null, device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }, files: [] };
  const n = projectNodes(pj, { files: [BENCH_PATH, 'fpga/uart.vhd'], texts: { [BENCH_PATH]: text } }).nodes.find((x) => x.id === 'fpga');
  assert.deepEqual([n.kind, n.board, n.chip, n.module, n.folder], ['fpga', null, 'xc3s250e-cp132', 'uart', 'fpga']);
});
