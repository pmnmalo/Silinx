// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A device's own chip on the bench (#6840, chip:<part>-<package>, a device with no board) is an FPGA's node (#7189: every
// device on the bench a node, its settings on its part, before #7191 moves a single device's there): its part keeps its
// node settings (its top module, constraints, language) through the circuit's normal form, edit_circuit's set sets them as
// a board's, the System made from the bench has its node (no board, its chip named), whose check says it is not implemented
// in a System, a warning, not the error of an FPGA node with no board. Its pins (#8049): read from its constraints in its
// chip's device's format, each wired on the bench its port's in a run (core/bench-circuit.js), a single device's bench its
// System (core/project-bench-model.js singleBenchSystem).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { partNodeKind, isNodePart, benchModelOf, BENCH_PATH } from '../core/bench-doc.js';
import { partDef } from '../core/circuit-parts.js';
import { normalizeCircuit } from '../core/circuit.js';
import { checkSystem } from '../core/bench-check.js';
import { nodeRefusal } from '../core/bench-fpga-project.js';
import { setNodeProps } from '../core/bench-node.js';
import { scratchEnv } from './server-helpers.js';

const CHIP = 'chip:xc3s250e-cp132';
const NOT_RUN = 'fpga: the device\'s own chip (XC3S250E-CP132): run with the circuit its pins are wired to, not implemented on the bench; a board on the bench is';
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
  const sys = benchModelOf(m, { defOf: partDef });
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
  // (the design's signals at the chip's pins first, #8070)
  assert.equal(check.text, 'Signals at xc3s250e (XC3S250E CP132): an<0> at F12, an<1> at J12, an<2> at M13, an<3> at K14, btn<0> at G12, btn<1> at C11, clk at B8, dp at N13, led<0> at M5, led<1> at M11, led<2> at P7, led<3> at P6, led<4> at N5, led<5> at N4, led<6> at P4, led<7> at G1, seg<0> at L14, seg<1> at H12, seg<2> at N14, seg<3> at N11, seg<4> at P12, seg<5> at L13, seg<6> at M12, sw<0> at P11, sw<1> at L3, sw<2> at K3, sw<3> at B4\nProcess "Check Circuit" of bench.circ.json completed successfully.');
  // (its project as it was: its top, its simulation)
  const sim = await call('simulate', { project: 'Chip' });
  assert.equal(sim.isError, false, sim.text);
  assert.match(sim.text, /^Simulation of <tb_top> stopped at 1000 ns\./);
});

test('#7657 a multi-device project\'s System read from its bench keeps a device\'s own chip: its node, no board, its chip; shown with it', async () => {
  const { benchPartDef, readBenchModel } = await import('../core/bench-doc.js');
  const { projectDeviceInfo } = await import('../core/project-device-info.js');
  assert.deepEqual(benchPartDef(CHIP), { kind: 'chip' });
  assert.equal(benchPartDef('chip:nonsense'), null);
  const text = JSON.stringify(bench([{ id: 'U1', type: CHIP, x: 0, y: 0, label: 'fpga', module: 'uart', lang: 'vhdl' }, { id: 'X1', type: 'explorer-1632', x: 30, y: 0, label: 'pic' }]));
  const sys = readBenchModel(text, { path: BENCH_PATH }).system;
  assert.deepEqual(sys.nodes.map((n) => [n.id, n.kind, n.board ?? null, n.chip ?? null]), [['fpga', 'fpga', null, 'xc3s250e-cp132'], ['pic', 'mcu', 'explorer-1632', null], ['bench', 'circuit', null, null]]);
  // (read with its bench's devices, as the stores read it, #7925: not its kind)
  const { withBenchDevices } = await import('../core/bench-shape.js');
  const pj = withBenchDevices({ name: 'p', board: null, device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }, files: [] }, text);
  const n = projectDeviceInfo(pj, { files: [BENCH_PATH, 'fpga/uart.vhd'], texts: { [BENCH_PATH]: text } }).nodes.find((x) => x.id === 'fpga');
  assert.deepEqual([n.kind, n.board, n.chip, n.module, n.folder], ['fpga', null, 'xc3s250e-cp132', 'uart', 'fpga']);
});

test('#8049 its device its chip\'s; its pins read from its constraints; the bench\'s wires on its package\'s pins its ports\'; a single device\'s bench its System', async () => {
  const { nodeDevice } = await import('../core/bench-fpga-project.js');
  const { withNodePins, nodeConstraintsPath } = await import('../core/bench-constraints.js');
  const { circuitNodePins } = await import('../core/bench-circuit.js');
  const { singleBenchSystem } = await import('../core/project-bench-model.js');
  // (its device: its chip's part and package, its family the part's; a board's its board's; none for neither)
  assert.deepEqual(nodeDevice({ id: 'fpga', kind: 'fpga', chip: 'xc3s250e-cp132', speed: '-4' }), { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' });
  assert.deepEqual(nodeDevice({ id: 'f', kind: 'fpga', chip: 'lfe5u-25f-cabga256' }), { family: 'ecp5', part: 'lfe5u-25f', package: 'cabga256' });
  assert.equal(nodeDevice({ id: 'basys', kind: 'fpga', board: 'basys2' }).part, 'xc3s250e');
  assert.equal(nodeDevice({ id: 'f', kind: 'fpga' }), null);
  // a bench: the chip, a switch on its P11 (sw<0>), an LED on its M5 (led<0>), a wire on its A4 where no port is
  const m = normalizeCircuit({ format: 'silinx-circuit', version: 1, name: 'bench', parts: [
    { id: 'U1', type: CHIP, x: 0, y: 0, label: 'fpga', module: 'gates', constraints: 'fpga/gates.ucf' },
    { id: 'S1', type: 'logic-switch', x: -9, y: 0, label: 'sw[0]' }, { id: 'D1', type: 'led', x: 20, y: 0, label: 'led[0]' }, { id: 'D2', type: 'led', x: 20, y: 3 }],
  wires: [] });
  const { partPins } = await import('../core/circuit-parts.js');
  const at = (id, name) => { const p = m.parts.find((x) => x.id === id); const q = partPins(p).find((x) => x.name === name); return [q.x, q.y]; };
  m.wires = [{ id: 'w1', points: [at('S1', 'out'), at('U1', 'P11')] }, { id: 'w2', points: [at('U1', 'M5'), at('D1', 'A')] }, { id: 'w3', points: [at('U1', 'A4'), at('D2', 'A')] }];
  const sys = benchModelOf(m, { defOf: partDef });
  assert.equal(nodeConstraintsPath(sys.nodes[0]), 'fpga/gates.ucf');
  const UCF = 'NET "sw<0>" LOC = "P11" ;\nNET "led<0>" LOC = "M5" ;\n';
  const pinned = withNodePins(sys, { 'fpga/gates.ucf': UCF });
  assert.deepEqual([pinned.system.nodes[0].pins, pinned.problems], [{ 'sw<0>': 'P11', 'led<0>': 'M5' }, []]);
  const r = circuitNodePins(pinned.system, pinned.system.nodes.find((n) => n.kind === 'circuit'), m, { ports: { gates: [{ name: 'sw', dir: 'in', width: 4 }, { name: 'led', dir: 'out', width: 2 }] } });
  assert.deepEqual(r.boards, [{ part: 'U1', title: 'XC3S250E CP132', node: 'fpga' }]);
  assert.deepEqual(r.pins.map((x) => [x.name, x.nodePin, x.port, x.loc, x.to]).sort(), [['U1:M5', 'led[0]', 'led<0>', 'M5', 'circuit'], ['U1:P11', 'sw[0]', 'sw<0>', 'P11', 'node']]);
  assert.deepEqual(r.problems, [{ severity: 'warning', message: 'bench: U1 A4 (pin A4) is wired in the circuit, but no port of fpga\'s module is on that pin' }]);
  // (a chip of another node's: said, as a board's)
  const other = circuitNodePins({ ...pinned.system, nodes: pinned.system.nodes.map((n) => (n.id === 'fpga' ? { ...n, chip: 'xc3s500e-fg320' } : n)) }, pinned.system.nodes.at(-1), m);
  assert.deepEqual([other.pins, other.problems.map((x) => x.message)], [[], ['bench: its circuit\'s U1 is a XC3S250E CP132, the node fpga is on its chip XC3S500E-FG320']]);
  // a single device's bench, its chip on it: its System, its chip's node the project's device; another chip's or none: null
  const pj = { name: 'g', top: 'gates', board: null, device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }, constraints: 'fpga/gates.ucf', files: [{ path: 'fpga/src/gates.vhd' }] };
  const one = singleBenchSystem(pj, m, BENCH_PATH);
  assert.deepEqual(one.nodes.map((n) => [n.id, n.kind, n.chip ?? null, n.module ?? null, n.constraints ?? null]), [['fpga', 'fpga', 'xc3s250e-cp132', 'gates', 'fpga/gates.ucf'], ['bench', 'circuit', null, null, null]]);
  assert.equal(singleBenchSystem({ ...pj, device: { ...pj.device, package: 'vq100' } }, m, BENCH_PATH), null);
  assert.equal(singleBenchSystem(pj, { ...m, parts: m.parts.filter((p) => p.id !== 'U1') }, BENCH_PATH), null);
});

test('#8174 #8365 the iCEstick\'s bench its board, since it has its part; one made before, of its chip, still its board\'s System; a board with one always had it needs it', async () => {
  const { singleBenchSystem } = await import('../core/project-bench-model.js');
  const { missingBench } = await import('../core/project-bench.js');
  const { resolveBoard } = await import('../core/devices.js');
  const pj = { name: 'Stick', board: 'icestick', device: resolveBoard('icestick').device, top: 'stick', constraints: 'icestick/constraints/top.pcf', files: [] };
  const m = JSON.parse(missingBench(pj).text);
  assert.deepEqual(m.parts.map((p) => p.type), ['fpga-icestick']);
  const own = singleBenchSystem(pj, m, BENCH_PATH).nodes.find((n) => n.kind === 'fpga');
  assert.deepEqual([own.board, own.chip ?? null, own.module, own.device], ['icestick', null, 'stick', pj.device]);
  // (a bench of before, #8174: its chip, tried on its board)
  const old = { ...m, parts: [{ id: 'U1', type: 'chip:ice40hx1k-tq144', x: 0, y: 0, label: 'fpga' }] };
  const node = singleBenchSystem(pj, old, BENCH_PATH).nodes.find((n) => n.kind === 'fpga');
  assert.deepEqual([node.board, 'chip' in node, node.module, node.device], ['icestick', false, 'stick', pj.device]);
  // (the Basys2 has had its bench part: a bench of its chip alone is not its bench)
  const b2 = { ...pj, board: 'basys2', device: resolveBoard('basys2').device };
  assert.equal(singleBenchSystem(b2, { ...old, parts: [{ ...old.parts[0], type: 'chip:xc3s100e-cp132' }] }, BENCH_PATH), null);
});
