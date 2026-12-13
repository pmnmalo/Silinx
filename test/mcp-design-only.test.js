// The MCP server in a design and simulation project (#3780, server/mcp-design-only.js, core/project-kind.js): new_project
// start circuit (no board, no device, no constraints), project_info without HDL, the flow's and the HDL's tools refused
// with the interface's messages, the drawings, the Test Bench Wizard and the simulation as in any project, and
// set_design_properties' board makes it an FPGA project, its board taken off the bench a circuit again (no type, #7925).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, ROOT } from './server-helpers.js';

let tmp;
before(async () => {
  tmp = await scratchEnv('silinx-mcp-design-only-');
  fs.mkdirSync(path.join(tmp, 'exchange'));
  process.env.SILINX_MCP_FOLDER = path.join(tmp, 'exchange');
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${message}`); };
const FSM = fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8');
const FLOW = name => `the project '${name}' has no device on its bench: place a board or a device on it to implement, try or program it`;

/** A design project with the traffic example's state diagram as its top. */
async function designProject(name) {
  await ok('new_project', { name, start: 'circuit' });
  await ok('write_file', { project: name, path: 'src/traffic.fsm.json', text: FSM });
  await ok('set_top', { project: name, top: 'traffic' });
}

test('new_project start circuit: no board, no device, no constraints; refused with a board', async () => {
  const r = await ok('new_project', { name: 'd0', start: 'circuit' });
  // (no type in its text nor its data, #7925 A2c: what its bench holds)
  assert.equal(r.text, 'Empty project \'d0\' made: no device on its bench. Add its drawings with new_source, then set_top.');
  assert.deepEqual(r.data, { project: 'd0', board: null, device: null, bench: 'bench.circ.json', devices: [], trusted: false });
  const pj = await P.readProject('d0');
  assert.deepEqual([pj.kind, pj.profile, pj.board, pj.constraints, pj.onBench], [undefined, undefined, null, null, []]);
  assert.equal(fs.existsSync(path.join(P.projectDir('d0'), 'constraints')), false, 'no constraints folder');
  await fails('new_project', { name: 'd00', start: 'circuit', board: 'basys2' }, 'start circuit: a new project begins with no device; give start circuit or a board, not both');
  // (an FPGA project as before)
  const f = await ok('new_project', { name: 'f0' });
  assert.deepEqual((await P.readProject('f0')).onBench.map((d) => d.kind), ['chip']);
  assert.equal(f.data.board, null);
});

test('a design project: its drawings, Check Syntax, the Test Bench Wizard and the simulation; project_info with its HDL (#7892)', async () => {
  await designProject('d1');
  const tb = await ok('test_bench_wizard', { project: 'd1', module: 'traffic' });
  assert.match(tb.text, /^Test Bench Wizard: created sim\/tb_traffic\.vhd \(VHDL\), the test bench tb_traffic of traffic\.\n/);   // (its HDL file named, #7892)
  await ok('set_top', { project: 'd1', sim_top: 'tb_traffic' });
  const chk = await ok('check_syntax', { project: 'd1' });
  assert.equal(chk.text, 'Process "Check Syntax" of <traffic> completed successfully (8 signals, 3 processes).');   // (#7892)
  const sim = await ok('simulate', { project: 'd1', time_ns: 400 });
  // (the core simulates the drawing's HDL, as in any project)
  assert.match(sim.text, /^\[200\.000 ns\] NOTE: TEST PASSED: 8 vector\(s\) \(no expected values\)\nSimulation of <tb_traffic> stopped at 400 ns\.\n/);
  assert.doesNotMatch(sim.text, /ERROR|WARNING/);
  const info = await ok('project_info', { project: 'd1' });
  // (where it is stored and its last back-up, #4971)
  assert.equal(info.text, 'd1: no device on its bench, top traffic, test bench tb_traffic\n  bench.circ.json\n  sim/tb_traffic.vhd\n  src/traffic.fsm.json\n  src/traffic.vhd\n  tree (the rows of the Design pane: its bench its top, #6834):\n    d1 (bench.circ.json)\n  instances (the Design pane\'s Hierarchy):\n    d1 (bench.circ.json)\n      traffic\n  stored in the folder <workspace>/d1 on the disk; last back-up: none recorded');
  // (its old keys, nodes and system, the same values for one release, #7926)
  const { nodes: oldNodes, system: oldSystem, ...data } = info.data;
  assert.deepEqual([oldNodes, oldSystem], [data.deviceDetails, data.benchModel]);
  assert.deepEqual(data, { project: 'd1', top: 'traffic', simTop: 'tb_traffic', device: null, board: null, constraints: null, files: ['bench.circ.json', 'sim/tb_traffic.vhd', 'src/traffic.fsm.json', 'src/traffic.vhd'], untrusted: info.data.untrusted, devices: [],   // (its mode, #5754; the devices on its bench, #7892)
    deviceDetails: [{ id: 'design', kind: 'design', board: null, module: 'traffic', lang: 'vhdl', files: [] }],   // (its one node, #5414: no implicit one, its files at its root no folder, #7200's step 3)
    benchModel: { format: 'silinx-system', version: 2, name: 'd1', links: [], nodes: [{ id: 'design', kind: 'design', module: 'traffic', board: null, device: null, constraints: null, lang: 'vhdl', pins: {}, interfaces: [], x: 0, y: 0 }] },   // (its System, derived, #5416)
    benches: [],   // (none: no circuit holding boards, #6314, #6466)
    tree: { kind: 'bench', node: 'bench', circuit: 'bench.circ.json', children: [] },   // (its bench its top, #6834)
    // (its instances, the Design pane's rows, #8223: its module no chip uses, its name alone)
    instances: { kind: 'bench', node: 'bench', circuit: 'bench.circ.json', children: [{ kind: 'module', instance: null, module: 'traffic', children: [] }] },
    stored: { kind: 'folder', folder: '<workspace>/d1' }, lastBackup: null });
});

test('a design project: the flow\'s tools refused', async () => {
  await designProject('d2');
  for (const [tool, args] of [['run_process', { process: 'synthesize' }], ['get_report', {}], ['timing_paths', {}], ['check_constraints', {}],
    ['pin_planning', {}], ['constraints_wizard', {}], ['set_process_properties', { optimization: 'fast' }], ['capture_settings', {}], ['clock_manager', { name: 'clk0' }]]) {
    const r = await call(tool, { project: 'd2', ...args });
    assert.equal(r.isError, true, tool);
    assert.match(r.text, new RegExp(`^${tool}: `), tool);
    assert.equal(r.text, `${tool}: ${FLOW('d2')}`);
  }
  await fails('run_process', { project: 'd2', process: 'implement' }, FLOW('d2'));
  await fails('set_design_properties', { project: 'd2', preferred_language: 'verilog' }, FLOW('d2'));
  await fails('set_design_properties', { project: 'd2', board: 'none' }, FLOW('d2'));
  // (design_only false: kind fpga's deprecated alias, an FPGA project with no board then: test/mcp-project-kind.test.js, #4103)
});

test('#7892 a project with no device: its HDL taken, read, written and translated as the bench\'s; IP and a constraints file refused', async () => {
  await designProject('d3');
  await ok('new_source', { project: 'd3', type: 'module', name: 'm' });
  await ok('new_source', { project: 'd3', type: 'test_bench', name: 'tb' });
  assert.equal((await call('new_source', { project: 'd3', type: 'ps', name: 'f' })).text, 'new_source: PS Program (Zynq): not a source of the bench');   // (a Zynq's PS program a device's; C the bench's since #8132)
  await ok('new_source', { project: 'd3', type: 'schematic', name: 'sheet' });
  await ok('write_file', { project: 'd3', path: 'src/x.vhd', text: 'entity x is end;\narchitecture a of x is begin end;\n' });
  assert.equal((await call('write_file', { project: 'd3', path: 'constraints/top.ucf', text: '' })).text, 'write_file: constraints/top.ucf: a .ucf file is not a source of the bench: it takes .v, .sv, .vh, .vhd, .vhdl, .mem, .hex, .c, .cpp, .h, .hpp, schematics, state diagrams, ASM charts, Petri nets, truth tables, circuits, register maps and guided labs');
  assert.match((await ok('read_file', { project: 'd3', path: 'src/traffic.vhd' })).text, /entity traffic is/i);
  await ok('set_source_properties', { project: 'd3', path: 'src/traffic.fsm.json', language: 'verilog' });
  assert.match((await ok('related_view', { project: 'd3', path: 'src/x.vhd', view: 'translation' })).text, /module x/);
  await ok('related_view', { project: 'd3', path: 'src/traffic.fsm.json', view: 'asm' });
  const exch = process.env.SILINX_MCP_FOLDER;
  fs.writeFileSync(path.join(exch, 'extra.vhd'), 'entity extra is end;\narchitecture a of extra is begin end;\n');
  await ok('import_source', { project: 'd3', files: ['extra.vhd'] });
});

test('set_design_properties: a board placed on a circuit\'s bench (#7925 A3: its folder, its constraints file named, no top, its drawings the bench\'s); its board taken off the reverse', async () => {
  await designProject('d4');
  const r = await ok('set_design_properties', { project: 'd4', board: 'basys2', update_constraints: true });
  // (the bench's change, as edit_circuit's: nothing moved, its drawing the bench's own module, its top the bench's)
  assert.equal(r.text, 'd4: on its bench now: Digilent Basys2 (basys2).\n  its folder basys2/, its constraints file basys2/constraints/top.ucf; no top module yet: the bench\'s own modules stay where they are (a module\'s Move to moves one into it)');
  assert.deepEqual([r.data.project, r.data.board, r.data.device], ['d4', 'basys2', 'basys2']);
  let pj = await P.readProject('d4');
  assert.deepEqual([pj.board, pj.constraints, pj.top, pj.onBench.map((d) => d.kind)], ['basys2', 'basys2/constraints/top.ucf', '', ['fpga']]);
  assert.ok(fs.existsSync(path.join(P.projectDir('d4'), 'src/traffic.fsm.json')), 'its drawing where it was');
  assert.equal(JSON.parse(await P.readFile('d4', 'bench.circ.json')).module, 'traffic', 'the bench\'s own top');
  // (and back: its board taken off its bench, edit_circuit delete, as the interface does; nothing deleted)
  await ok('edit_circuit', { project: 'd4', path: 'bench.circ.json', operations: [{ op: 'delete', id: pj.onBench[0].id }] });
  pj = await P.readProject('d4');
  assert.deepEqual([pj.board ?? null, pj.constraints ?? null, pj.onBench], [null, null, []]);
  assert.deepEqual((await ok('project_info', { project: 'd4' })).data.devices, []);
  await fails('run_process', { project: 'd4', process: 'synthesize' }, 'the project \'d4\' has no device on its bench: place a board or a device on it to implement, try or program it');
  // (a device with no board: refused with no device on the bench, its board first, as the interface does)
  await fails('set_design_properties', { project: 'd4', part: 'xc3s500e', package: 'fg320', speed: '-4' }, 'part, package, speed: the project \'d4\' is a circuit: give its board first (or place it on its bench, edit_circuit), then these');
  await fails('set_design_properties', { project: 'd4', board: 'none' }, FLOW('d4'));
  // (its device's chip placed on its bench makes it one)
  await ok('edit_circuit', { project: 'd4', path: 'bench.circ.json', operations: [{ op: 'add', type: 'chip:xc3s500e-fg320', at: [0, 0] }] });
  const d = await P.readProject('d4');
  assert.deepEqual([d.onBench.map((x) => x.kind), d.device.part, d.device.package], [['chip'], 'xc3s500e', 'fg320']);
});

// #7925 A3 regression: the folder a board placed on a circuit names holds nothing yet: its board taken off (board none)
// renamed its folder on the disk, which failed (file 'basys2' not found)
test('#7925 A3 set_design_properties board none after a board placed on a circuit: its device the board\'s chip, its folder only named renamed with it', async () => {
  await designProject('dn');
  await ok('set_design_properties', { project: 'dn', board: 'basys2' });
  const r = await ok('set_design_properties', { project: 'dn', board: 'none' });
  assert.equal(r.text, 'Its device\'s folder basys2/ renamed xc3s250e/ with its device.\nits bench bench.circ.json: its Digilent Basys2 the XC3S250E CP132 now, where it was\nDevice set to xc3s250e-4-cp132; synthesis tool of Toolchain Settings.');
  const pj = await P.readProject('dn');
  assert.deepEqual([pj.board, pj.device.part, pj.constraints, pj.onBench.map((d) => d.type)], [null, 'xc3s250e', 'xc3s250e/constraints/top.ucf', ['chip:xc3s250e-cp132']]);
  assert.deepEqual(await P.fileTree('dn'), ['bench.circ.json', 'src/traffic.fsm.json', 'src/traffic.vhd'], 'nothing moved');
});

test('the local server\'s implementation refuses a design project with the same message (POST /projects/:p/implement)', async () => {
  await designProject('d5');
  const { startImplementation } = await import('../server/impl-routes.js');
  await assert.rejects(startImplementation('d5', { steps: ['synth'] }), { status: 400, message: FLOW('d5') });
});

test('#7536 edit_circuit placing a board on a circuit\'s bench: a version of the project kept first (before Change Mode), versions restore puts the circuit back', async () => {
  await designProject('d7536');
  const before = (await P.readProject('d7536')).onBench;
  const r = await ok('edit_circuit', { project: 'd7536', path: 'bench.circ.json', operations: [{ op: 'add', type: 'fpga-basys2', at: [0, 40] }] });
  assert.match(r.text, /^basys2: on the bench, its Digilent Basys2 \(F1, labelled basys2\)\nd7536: on its bench now: Digilent Basys2 \(basys2\)\.$/m);
  assert.ok(!/WARNING: no version/.test(r.text), r.text);
  assert.equal((await P.readProject('d7536')).board, 'basys2');
  const list = await ok('versions', { action: 'list', project: 'd7536' });
  const v = list.data.versions.find((x) => x.reason === 'before-mode');
  assert.ok(v, list.text);
  await ok('versions', { action: 'restore', project: 'd7536', version: String(v.id) });
  const pj = await P.readProject('d7536');
  assert.deepEqual([pj.onBench, pj.board ?? null], [before, null]);
  assert.ok(fs.existsSync(path.join(P.projectDir('d7536'), 'src/traffic.fsm.json')), 'its drawing back in src/');
});

test('#7892 regression: a single device whose board is taken off its bench has no device: its flow refused, project_info and list_projects say it; placed again, its flow back', async () => {
  await ok('new_project', { name: 'b7892', board: 'basys2' });
  await ok('project_info', { project: 'b7892' });   // (its bench made as it opens)
  const bench = JSON.parse(await P.readFile('b7892', 'bench.circ.json'));
  const board = bench.parts.find(p => p.type === 'fpga-basys2');
  assert.deepEqual((await ok('project_info', { project: 'b7892' })).data.devices, [{ id: board.id, kind: 'fpga', board: 'basys2', type: 'fpga-basys2' }]);
  await ok('edit_circuit', { project: 'b7892', path: 'bench.circ.json', operations: [{ op: 'delete', id: board.id }] });
  // (no device on its bench: a circuit, what it is its bench's, format 6, #7925)
  assert.deepEqual((await P.readProject('b7892')).onBench, []);
  assert.deepEqual((await ok('project_info', { project: 'b7892' })).data.devices, []);
  assert.deepEqual((await ok('list_projects', {})).data.projects.find(p => p.name === 'b7892').devices, []);
  await fails('run_process', { project: 'b7892', process: 'synthesize' }, FLOW('b7892'));
  await fails('toolchain_info', { project: 'b7892' }, 'the project \'b7892\' has no FPGA of its own: no toolchain');
  await P.writeFile('b7892', 'bench.circ.json', JSON.stringify(bench, null, 2));
  assert.deepEqual((await ok('project_info', { project: 'b7892' })).data.devices.map(d => d.kind), ['fpga']);
  assert.equal(await call('run_process', { project: 'b7892', process: 'synthesize' }).then(r => r.text.includes('has no device on its bench')), false);
});

test('#8129 regression: try_it bench on a bench with no device steps its circuit, as the interface\'s Try it runs it (before: "has no device to try")', async () => {
  await ok('new_project', { name: 'd8129', start: 'circuit' });
  const r = await ok('try_it', { project: 'd8129', bench: true, cycles: [{}] });
  assert.equal(r.text, 'bench.circ.json from time 0, 1 step(s):\nstart: t = 0 ns; LEDs none\nstep 0: inputs none; t = 0 ns; LEDs none');
  await fails('try_it', { project: 'd8129', bench: true }, 'cycles: the bench\'s inputs, one object per step (its bench holds no device: its circuit is stepped)');
  await fails('try_it', { project: 'd8129', bench: true, cycles: [{}], time_ns: 10 }, 'time_ns: not a bench with no device\'s (its circuit is stepped: cycles)');
});

test('#8132 regression: the bench takes Silinx HLS\'s C and C++, register maps and memory files, simulated there', async () => {
  await ok('new_project', { name: 'd8132', start: 'circuit' });
  const made = {};
  for (const type of ['c', 'cpp', 'regmap', 'mem']) made[type] = (await ok('new_source', { project: 'd8132', type, name: `${type}_x` })).data;
  assert.deepEqual(Object.values(made).map((d) => d.path), ['src/c_x.c', 'src/cpp_x.cpp', 'src/regmap_x.regs.json', 'src/mem_x.mem']);
  // (Silinx HLS on it: its C simulated, its HDL generated and co-simulated; the old tools' names no longer refused)
  assert.equal((await ok('hls', { project: 'd8132', path: 'src/c_x.c', action: 'simulation' })).text,
    '9 + 8 = 17 (carry 1)\nmain() returned 0; 1 call(s) of \'c_x\'.\nProcess "C Simulation" completed successfully');
  assert.equal((await ok('hls', { project: 'd8132', path: 'src/c_x.c', action: 'cosimulation' })).text,
    'C simulation: 1 call(s) of \'c_x\' replayed on its VHDL.\nC/RTL co-simulation PASS: 1 call(s), the same results\nProcess "C/RTL Co-simulation" completed successfully');
  assert.match((await ok('hls', { project: 'd8132', path: 'src/c_x.c', action: 'generated' })).text, /^-- Generated by Silinx from c_x\.c \(Silinx HLS[^\n]*\nlibrary ieee;/);
  for (const tool of ['c_simulation', 'c_cosimulation', 'c_synthesis_report', 'c_generated']) {
    const r = await call(tool, { project: 'd8132', path: 'src/c_x.c' });
    assert.equal(r.isError, false, r.text);
    assert.match(r.text, new RegExp(`^WARNING: ${tool} is deprecated: hls with action `));   // (its only warning)
  }
});
