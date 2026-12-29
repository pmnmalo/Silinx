// The MCP server and a bench's communication cables (#6328, core/circuit-cables.js): uart-fpga-esp32 with its UART a
// cable of a bench (its stored link removed, a bench node with the ESP32 DevKitC and the Basys2 as parts): edit_circuit's
// cable added (its line), refused (an interface on it already, a project with no System: nothing written); check_system
// says its wires as the System's, TX crossed with RX on their pins, no error; edit_system gone (#6590); deleted, its wires
// gone; its route moved by reshape's bend (#7818); a cable to a board with no interface, one of the kind add given it (#7790);
// try_it's notes: a connector on a cable's or the circuit's wire is emulated (#10218).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { benchLines } from './mcp-fidelity.js';

let tmp;
before(async () => {
  tmp = await scratchEnv('silinx-mcp-cables-');
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { error: r.isError, text: r.content[0].text, data: r.structuredContent };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.error, false, r.text); return r; };
const SYS = 'uart_fpga_esp32.sys.json', BENCH = 'bench.circ.json';
// a project's nodes as project_info says them (a bench-only project's, its bench's parts then the bench, #6477)
const nodesOf = async (project) => (await ok('project_info', { project })).data.deviceDetails.map((n) => [n.id, n.kind, n.board ?? null]);

test('#6328 edit_circuit\'s cable on a System\'s bench; check_system says its wires; refused; deleted', async () => {
  // (the example on its bench, #6328: its cable serial deleted, the bench its two boards alone)
  await P.createProject({ name: 'cb', template: 'uart-fpga-esp32' });
  await ok('edit_circuit', { project: 'cb', path: BENCH, operations: [{ op: 'delete', id: 'serial' }] });
  assert.equal('cables' in JSON.parse(fs.readFileSync(path.join(P.projectDir('cb'), BENCH), 'utf8')), false);
  const r = await ok('edit_circuit', { project: 'cb', path: BENCH, operations: [{ op: 'cable', a: 'esp.UART2', b: 'fpga.uart' }] });
  assert.equal(r.text.split('\n')[0], 'c1: a cable from esp.UART2 to fpga.uart');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(P.projectDir('cb'), BENCH), 'utf8')).cables, [{ id: 'c1', a: 'esp.UART2', b: 'fpga.uart' }]);
  assert.equal(r.data.cables, 1);
  // (its route moved, #7818: reshape's bend, as the editor's drag; [0, 0] its own; refused, nothing written)
  const bend = await ok('edit_circuit', { project: 'cb', path: BENCH, operations: [{ op: 'reshape', id: 'c1', bend: [4, -3] }] });
  assert.equal(bend.text.split('\n')[0], 'c1: its route\'s middle moved by [4, -3]');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(P.projectDir('cb'), BENCH), 'utf8')).cables, [{ id: 'c1', a: 'esp.UART2', b: 'fpga.uart', bend: [4, -3] }]);
  assert.deepEqual([bend.data.errors, bend.data.warnings], [[], []]);
  const bad = await call('edit_circuit', { project: 'cb', path: BENCH, operations: [{ op: 'reshape', id: 'c1', bend: [401, 1] }] });
  assert.deepEqual([bad.error, bad.text], [true, 'edit_circuit: operation 0 (reshape): bend: [dx, dy], two whole numbers of grid steps (at most 400 each way), the cable\'s middle moved by (nothing written)']);
  assert.equal((await ok('edit_circuit', { project: 'cb', path: BENCH, operations: [{ op: 'reshape', id: 'c1', bend: [0, 0] }] })).text.split('\n')[0], 'c1: its own route');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(P.projectDir('cb'), BENCH), 'utf8')).cables, [{ id: 'c1', a: 'esp.UART2', b: 'fpga.uart' }]);
  // (through a level shifter, #5498: set's shifter, as its Properties'; refused, nothing written)
  const on = await ok('edit_circuit', { project: 'cb', path: BENCH, operations: [{ op: 'set', id: 'c1', shifter: true }] });
  assert.equal(on.text.split('\n')[0], 'c1: through a level shifter, its levels not compared');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(P.projectDir('cb'), BENCH), 'utf8')).cables, [{ id: 'c1', a: 'esp.UART2', b: 'fpga.uart', shifter: true }]);
  assert.ok((await ok('check_drawing', { project: 'cb', file: BENCH })).text.includes('link c1: UART esp.UART2 ↔ fpga.uart, through a level shifter'));
  const none = await call('edit_circuit', { project: 'cb', path: BENCH, operations: [{ op: 'set', id: 'c9', shifter: true }] });
  assert.deepEqual([none.error, none.text], [true, 'edit_circuit: operation 0 (set): no cable c9 in the circuit (nothing written)']);
  assert.equal((await ok('edit_circuit', { project: 'cb', path: BENCH, operations: [{ op: 'set', id: 'c1', shifter: false }] })).text.split('\n')[0], 'c1: through no level shifter');
  // (the example bench-only, #6477: its System its bench's)
  const c = await ok('check_drawing', { project: 'cb', file: BENCH });
  assert.deepEqual(c.data.errors, []);
  const mine = c.data.wires.filter((w) => w.link === 'c1').map((w) => `${w.from.node}.${w.from.pin} -> ${w.to.node}.${w.to.pin}`);
  assert.deepEqual(mine, ['esp.GPIO17 -> fpga.rx', 'fpga.tx -> esp.GPIO16']);
  assert.equal(fs.existsSync(path.join(P.projectDir('cb'), SYS)), false);
  // (refused, nothing written: an interface on it already)
  const again = await call('edit_circuit', { project: 'cb', path: BENCH, operations: [{ op: 'cable', a: 'fpga.uart', b: 'esp.UART2' }] });
  assert.deepEqual([again.error, again.text], [true, 'edit_circuit: operation 0 (cable): fpga.uart is on c1 already: an interface joins one cable or link (nothing written)']);
  // (deleted: no wires of it)
  await ok('edit_circuit', { project: 'cb', path: BENCH, operations: [{ op: 'delete', id: 'c1' }] });
  assert.deepEqual((await ok('check_drawing', { project: 'cb', file: BENCH })).data.wires.filter((w) => w.link === 'c1'), []);
  // (a project with no System)
  await P.createProject({ name: 'nosys', template: 'gates-fpga' });
  fs.writeFileSync(path.join(P.projectDir('nosys'), 'basys2/c.circ.json'), JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'c', parts: [], wires: [] }));
  const no = await call('edit_circuit', { project: 'nosys', path: 'basys2/c.circ.json', operations: [{ op: 'cable', a: 'a.b', b: 'c.d' }] });
  assert.deepEqual([no.error, no.text], [true, 'edit_circuit: operation 0 (cable): a cable joins two boards of the project\'s bench: this circuit is none of its bench (nothing written)']);
});

test('#11685 a device deleted takes its cable, said; the other device\'s interface free, Check Bench without the cable\'s error', async () => {
  await P.createProject({ name: 'dc', template: 'uart-avr' });
  const file = () => JSON.parse(fs.readFileSync(path.join(P.projectDir('dc'), BENCH), 'utf8'));
  assert.deepEqual((file().cables ?? []).map((c) => [c.a, c.b]), [['uno.Serial', 'fpga.uart']]);
  const r = await ok('edit_circuit', { project: 'dc', path: BENCH, operations: [{ op: 'delete', id: 'F1' }] });
  assert.deepEqual(r.text.split('\n').slice(0, 2), ['F1 deleted', 'fpga: its cables deleted with it: serial']);
  assert.equal('cables' in file(), false);
  const c = await ok('check_drawing', { project: 'dc', file: BENCH });
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  // (the cable named among the items deleted: not said again)
  await P.createProject({ name: 'dc2', template: 'uart-avr' });
  const both = await ok('edit_circuit', { project: 'dc2', path: BENCH, operations: [{ op: 'delete', id: 'serial' }, { op: 'delete', id: 'F1' }] });
  assert.doesNotMatch(both.text, /its cables deleted/);
});

test('#6328 simulate runs a bench\'s cable as the System\'s link: two Unos\' UART through it, its bytes decoded', async () => {
  const { echoProgram, intelHex } = await import('./avr-asm.mjs');
  await P.createProject({ name: 'two', start: 'multi' });
  const dir = P.projectDir('two');
  for (const id of ['u1', 'u2']) { fs.mkdirSync(path.join(dir, id), { recursive: true }); fs.writeFileSync(path.join(dir, id, 'echo.hex'), intelHex(echoProgram())); }
  // (a bench-only project, #6477: each Uno's firmware its part's)
  fs.writeFileSync(path.join(dir, BENCH), JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'u1', firmware: 'u1/echo.hex' },
    { id: 'A2', type: 'arduino-uno', x: 40, y: 0, label: 'u2', firmware: 'u2/echo.hex' }], wires: [], cables: [{ id: 'c1', a: 'u1.Serial', b: 'u2.Serial' }] }, null, 2));
  const s = await ok('simulate', { project: 'two', top: BENCH, time_ns: 30e6 });
  assert.deepEqual(s.data.traffic.map((t) => [t.link, t.from, t.to, String.fromCharCode(...t.bytes.slice(0, 2).map((b) => b.byte))]), [['c1', 'u1.D1', 'u2.D0', 'Hi'], ['c1', 'u2.D1', 'u1.D0', 'Hi']]);
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
});

test('#6328 new_project of a System starts on a bench; edit_circuit places two Unos on it (their nodes added) and a cable between them', async () => {
  await ok('new_project', { name: 'fresh', start: 'multi' });
  const dir = P.projectDir('fresh');
  // (its bench alone, #6477; no device on it yet: a circuit, what it is its bench's, format 6, #7925)
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.sys.json')), []);
  assert.deepEqual(await nodesOf('fresh'), [['design', 'design', null]]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, BENCH), 'utf8')).parts, []);
  const r = await ok('edit_circuit', { project: 'fresh', path: BENCH, operations: [{ op: 'add', type: 'arduino-uno', at: [0, 0] }, { op: 'add', type: 'arduino-uno', at: [40, 0] }, { op: 'cable', a: 'uno.Serial', b: 'uno2.Serial' }] });
  assert.deepEqual(r.text.split('\n').slice(0, 5), ['A1 (arduino-uno) added', 'uno: on the bench, its Arduino Uno (A1, labelled uno)', 'A2 (arduino-uno) added', 'uno2: on the bench, its Arduino Uno (A2, labelled uno2)', 'c1: a cable from uno.Serial to uno2.Serial']);
  assert.deepEqual(await nodesOf('fresh'), [['uno', 'mcu', 'arduino-uno'], ['uno2', 'mcu', 'arduino-uno'], ['bench', 'circuit', null]]);
  const m = JSON.parse(fs.readFileSync(path.join(dir, BENCH), 'utf8'));
  assert.deepEqual([m.parts.map((p) => [p.id, p.label]), m.cables], [[['A1', 'uno'], ['A2', 'uno2']], [{ id: 'c1', a: 'uno.Serial', b: 'uno2.Serial' }]]);
  // (the System checked: the cable a link; the nodes' firmware not given yet, said)
  const c = await ok('check_drawing', { project: 'fresh', file: BENCH });
  assert.deepEqual(c.data.wires.filter((w) => w.link === 'c1').map((w) => `${w.from.node}.${w.from.pin} -> ${w.to.node}.${w.to.pin}`), ['uno.D1 -> uno2.D0', 'uno2.D1 -> uno.D0']);
  // (a board placed again where its node is: nothing more)
  const again = await ok('edit_circuit', { project: 'fresh', path: BENCH, operations: [{ op: 'move', id: 'A1', at: [0, 30] }] });
  assert.doesNotMatch(again.text, /on the bench, its/);
  assert.equal((await nodesOf('fresh')).length, 3);
});

test('#6433 edit_circuit places a Zybo Z7 on a System\'s bench: an FPGA of its board, its Pmods\' pins the part\'s', async () => {
  // (a Terminal with it: two devices, a multi-device project, #7925; one alone is a single device)
  await ok('new_project', { name: 'zybench', start: 'multi' });
  const r = await ok('edit_circuit', { project: 'zybench', path: BENCH, operations: [{ op: 'add', type: 'fpga-zybo-z7', at: [10, 30] }, { op: 'add', type: 'terminal', at: [120, 30] }] });
  assert.deepEqual(r.text.split('\n').slice(0, 4), ['F1 (fpga-zybo-z7) added', 'fpga: on the bench, its Digilent Zybo Z7 (F1, labelled fpga)', 'T1 (terminal) added', 'term: on the bench, its Terminal (T1, labelled term)']);
  assert.deepEqual(await nodesOf('zybench'), [['fpga', 'fpga', 'zybo-z7'], ['term', 'terminal', null], ['bench', 'circuit', null]]);
  const parts = await ok('circuit_parts', { type: 'fpga-zybo-z7' });
  assert.match(parts.text, /Digilent Zybo Z7/);
});

test('#6602 edit_circuit places a Basys 3, a Nexys A7 and an Arty Z7 on a System\'s bench: each an FPGA of its board', async () => {
  await ok('new_project', { name: 'x7bench', start: 'multi' });
  const r = await ok('edit_circuit', { project: 'x7bench', path: BENCH, operations: [{ op: 'add', type: 'fpga-basys3', at: [10, 30] },
    { op: 'add', type: 'fpga-nexys-a7', at: [120, 30] }, { op: 'add', type: 'fpga-arty-z7', at: [200, 30] }] });
  assert.deepEqual(r.text.split('\n').slice(0, 6), ['F1 (fpga-basys3) added', 'fpga: on the bench, its Digilent Basys 3 (F1, labelled fpga)',
    'F2 (fpga-nexys-a7) added', 'fpga2: on the bench, its Digilent Nexys A7 (F2, labelled fpga2)', 'F3 (fpga-arty-z7) added', 'fpga3: on the bench, its Digilent Arty Z7 (F3, labelled fpga3)']);
  assert.deepEqual(await nodesOf('x7bench'), [['fpga', 'fpga', 'basys3'], ['fpga2', 'fpga', 'nexys-a7'], ['fpga3', 'fpga', 'arty-z7'], ['bench', 'circuit', null]]);
  const parts = await ok('circuit_parts', { type: 'fpga-basys3' });
  assert.match(parts.text, /Digilent Basys 3/);
  assert.match(parts.text, /JXADC1/);
});

test('#6607 edit_circuit places a Nexys3 and an Atlys on a System\'s bench: each an FPGA of its board', async () => {
  await ok('new_project', { name: 's6bench', start: 'multi' });
  const r = await ok('edit_circuit', { project: 's6bench', path: BENCH, operations: [{ op: 'add', type: 'fpga-nexys3', at: [20, 10] }, { op: 'add', type: 'fpga-atlys', at: [100, 50] }] });
  assert.deepEqual(r.text.split('\n').slice(0, 4), ['F1 (fpga-nexys3) added', 'fpga: on the bench, its Digilent Nexys3 (F1, labelled fpga)',
    'F2 (fpga-atlys) added', 'fpga2: on the bench, its Digilent Atlys (F2, labelled fpga2)']);
  assert.deepEqual(await nodesOf('s6bench'), [['fpga', 'fpga', 'nexys3'], ['fpga2', 'fpga', 'atlys'], ['bench', 'circuit', null]]);
  assert.match((await ok('circuit_parts', { type: 'fpga-atlys' })).text, /its silkscreen's JB/);
});

test('#6610 edit_circuit places the Spartan-3 boards on a System\'s bench: each an FPGA of its board, the S3E Starter\'s with no pins too', async () => {
  await ok('new_project', { name: 's3bench', start: 'multi' });
  const r = await ok('edit_circuit', { project: 's3bench', path: BENCH, operations: [{ op: 'add', type: 'fpga-s3e-starter', at: [0, 0] }, { op: 'add', type: 'fpga-papilio-one', at: [140, 20] }] });
  assert.deepEqual(r.text.split('\n').slice(0, 4), ['F1 (fpga-s3e-starter) added', 'fpga: on the bench, its Xilinx Spartan-3E Starter Kit (F1, labelled fpga)',
    'F2 (fpga-papilio-one) added', 'fpga2: on the bench, its Gadget Factory Papilio One (F2, labelled fpga2)']);
  assert.deepEqual(await nodesOf('s3bench'), [['fpga', 'fpga', 's3e-starter'], ['fpga2', 'fpga', 'papilio-one'], ['bench', 'circuit', null]]);
  assert.match((await ok('circuit_parts', { type: 'fpga-papilio-one' })).text, /A0…A15/);
});

test('#6612 edit_circuit places a Mimas V2 and a Cmod S6 on a System\'s bench: FPGA nodes of their boards, the Cmod S6\'s DIP pins listed (#10748)', async () => {
  await ok('new_project', { name: 'nopins', start: 'multi' });
  const r = await ok('edit_circuit', { project: 'nopins', path: BENCH, operations: [{ op: 'add', type: 'fpga-mimas-v2', at: [0, 0] }, { op: 'add', type: 'fpga-cmod-s6', at: [60, 0] }] });
  assert.deepEqual(r.text.split('\n').slice(0, 4), ['F1 (fpga-mimas-v2) added', 'fpga: on the bench, its Numato Mimas V2 (F1, labelled fpga)',
    'F2 (fpga-cmod-s6) added', 'fpga2: on the bench, its Digilent Cmod S6 (F2, labelled fpga2)']);
  assert.deepEqual(await nodesOf('nopins'), [['fpga', 'fpga', 'mimas-v2'], ['fpga2', 'fpga', 'cmod-s6'], ['bench', 'circuit', null]]);
  assert.match((await ok('circuit_parts', { type: 'fpga-cmod-s6' })).text, /PIO1…PIO48/);
});

test('#6753 edit_circuit places a Tang Nano 9K + VGA and an iCEBreaker + PmodVGA on a System\'s bench: FPGA nodes of their boards, the pins their VGA leaves', async () => {
  await ok('new_project', { name: 'vgas', start: 'multi' });
  const r = await ok('edit_circuit', { project: 'vgas', path: BENCH, operations: [{ op: 'add', type: 'fpga-tangnano9k-vga', at: [2, 2] }, { op: 'add', type: 'fpga-icebreaker-vga', at: [10, 30] }] });
  assert.deepEqual(r.text.split('\n').slice(0, 4), ['F1 (fpga-tangnano9k-vga) added', 'fpga: on the bench, its Sipeed Tang Nano 9K + VGA (F1, labelled fpga)',
    'F2 (fpga-icebreaker-vga) added', 'fpga2: on the bench, its 1BitSquared iCEBreaker + PmodVGA (F2, labelled fpga2)']);
  assert.deepEqual(await nodesOf('vgas'), [['fpga', 'fpga', 'tangnano9k-vga'], ['fpga2', 'fpga', 'icebreaker-vga'], ['bench', 'circuit', null]]);
  assert.match((await ok('circuit_parts', { type: 'fpga-tangnano9k-vga' })).text, /VGA board over J7_1…J7_10/);
});

test('#6617 edit_circuit places a Tang Nano 9K and an iCEBreaker on a System\'s bench: FPGA nodes of their boards, their headers\' pins', async () => {
  await ok('new_project', { name: 'kits', start: 'multi' });
  const r = await ok('edit_circuit', { project: 'kits', path: BENCH, operations: [{ op: 'add', type: 'fpga-tangnano9k', at: [2, 2] }, { op: 'add', type: 'fpga-icebreaker', at: [10, 30] }] });
  assert.deepEqual(r.text.split('\n').slice(0, 4), ['F1 (fpga-tangnano9k) added', 'fpga: on the bench, its Sipeed Tang Nano 9K (F1, labelled fpga)',
    'F2 (fpga-icebreaker) added', 'fpga2: on the bench, its 1BitSquared iCEBreaker (F2, labelled fpga2)']);
  assert.deepEqual(await nodesOf('kits'), [['fpga', 'fpga', 'tangnano9k'], ['fpga2', 'fpga', 'icebreaker'], ['bench', 'circuit', null]]);
  assert.match((await ok('circuit_parts', { type: 'fpga-tangnano9k' })).text, /J7_1…J7_24/);
});

test('#6748 edit_circuit places a GateMate Evaluation Board on a System\'s bench: an FPGA of its board, its Pmods\' pins', async () => {
  await ok('new_project', { name: 'gm', start: 'multi' });
  // (a Terminal with it: two devices, a multi-device project, #7925)
  const r = await ok('edit_circuit', { project: 'gm', path: BENCH, operations: [{ op: 'add', type: 'fpga-gatemate-evb', at: [40, 10] }, { op: 'add', type: 'terminal', at: [160, 10] }] });
  assert.deepEqual(r.text.split('\n').slice(0, 4), ['F1 (fpga-gatemate-evb) added', 'fpga: on the bench, its Cologne Chip GateMate FPGA Evaluation Board (F1, labelled fpga)',
    'T1 (terminal) added', 'term: on the bench, its Terminal (T1, labelled term)']);
  assert.deepEqual(await nodesOf('gm'), [['fpga', 'fpga', 'gatemate-evb'], ['term', 'terminal', null], ['bench', 'circuit', null]]);
  assert.match((await ok('circuit_parts', { type: 'fpga-gatemate-evb' })).text, /J17A_1…J17A_12, J17B_1…J17B_12/);
});

test('#6750 edit_circuit places an Arty S7 and an EDGE Spartan 6 on a System\'s bench: FPGA nodes of their boards, their Pmods\' and J5\'s pins', async () => {
  await ok('new_project', { name: 'xlbench', start: 'multi' });
  const r = await ok('edit_circuit', { project: 'xlbench', path: BENCH, operations: [{ op: 'add', type: 'fpga-arty-s7', at: [10, 10] }, { op: 'add', type: 'fpga-edge-spartan6', at: [120, 30] }] });
  assert.deepEqual(r.text.split('\n').slice(0, 4), ['F1 (fpga-arty-s7) added', 'fpga: on the bench, its Digilent Arty S7 (F1, labelled fpga)',
    'F2 (fpga-edge-spartan6) added', 'fpga2: on the bench, its EDGE Spartan 6 (F2, labelled fpga2)']);
  assert.deepEqual(await nodesOf('xlbench'), [['fpga', 'fpga', 'arty-s7'], ['fpga2', 'fpga', 'edge-spartan6'], ['bench', 'circuit', null]]);
  assert.match((await ok('circuit_parts', { type: 'fpga-arty-s7' })).text, /its shield headers drawn, not pins/);
  assert.match((await ok('circuit_parts', { type: 'fpga-edge-spartan6' })).text, /J5_5…J5_20/);
});

test('#6755 edit_circuit places a DE10-Lite, a DE0-CV and a DE0-Nano on a System\'s bench: FPGA nodes of their boards, their headers\' pins', async () => {
  await ok('new_project', { name: 'terasic', start: 'multi' });
  const r = await ok('edit_circuit', { project: 'terasic', path: BENCH, operations: [{ op: 'add', type: 'fpga-de10-lite', at: [10, 5] },
    { op: 'add', type: 'fpga-de0-cv', at: [90, 13] }, { op: 'add', type: 'fpga-de0-nano', at: [10, 45] }] });
  assert.deepEqual(r.text.split('\n').slice(0, 6), ['F1 (fpga-de10-lite) added', 'fpga: on the bench, its Terasic DE10-Lite (F1, labelled fpga)',
    'F2 (fpga-de0-cv) added', 'fpga2: on the bench, its Terasic DE0-CV (F2, labelled fpga2)', 'F3 (fpga-de0-nano) added', 'fpga3: on the bench, its Terasic DE0-Nano (F3, labelled fpga3)']);
  assert.deepEqual(await nodesOf('terasic'), [['fpga', 'fpga', 'de10-lite'], ['fpga2', 'fpga', 'de0-cv'], ['fpga3', 'fpga', 'de0-nano'], ['bench', 'circuit', null]]);
  assert.match((await ok('circuit_parts', { type: 'fpga-de10-lite' })).text, /JP1_1…JP1_40\) and its Arduino header's \(D0…D13/);
  assert.match((await ok('circuit_parts', { type: 'fpga-de0-nano' })).text, /JP3_1…JP3_26/);
});

test('#6758 edit_circuit places a DE1-SoC, a DE10-Nano and a DE2-115 on a System\'s bench: FPGA nodes of their boards, their GPIO headers\' pins', async () => {
  await ok('new_project', { name: 'terasic2', start: 'multi' });
  const r = await ok('edit_circuit', { project: 'terasic2', path: BENCH, operations: [{ op: 'add', type: 'fpga-de1-soc', at: [60, 20] }, { op: 'add', type: 'fpga-de10-nano', at: [85, 10] },
    { op: 'add', type: 'fpga-de2-115', at: [200, 25] }] });
  assert.deepEqual(r.text.split('\n').slice(0, 6), ['F1 (fpga-de1-soc) added', 'fpga: on the bench, its Terasic DE1-SoC (F1, labelled fpga)',
    'F2 (fpga-de10-nano) added', 'fpga2: on the bench, its Terasic DE10-Nano (F2, labelled fpga2)', 'F3 (fpga-de2-115) added', 'fpga3: on the bench, its Terasic DE2-115 (F3, labelled fpga3)']);
  assert.deepEqual(await nodesOf('terasic2'), [['fpga', 'fpga', 'de1-soc'], ['fpga2', 'fpga', 'de10-nano'], ['fpga3', 'fpga', 'de2-115'], ['bench', 'circuit', null]]);
  assert.match((await ok('circuit_parts', { type: 'fpga-de1-soc' })).text, /JP1_1…JP1_40, JP2_1…JP2_40/);
  assert.match((await ok('circuit_parts', { type: 'fpga-de10-nano' })).text, /its Arduino header's \(IO0…IO15, RESET/);
  assert.match((await ok('circuit_parts', { type: 'fpga-de2-115' })).text, /JP5_1…JP5_40/);
});

test('#6658 edit_circuit sets a System bench\'s SPI clock (set with no id): written, said; null its default; a refusal said', async () => {
  await ok('new_project', { name: 'spiclk', start: 'multi' });
  const r = await ok('edit_circuit', { project: 'spiclk', path: BENCH, operations: [{ op: 'set', spiHz: 1000000 }] });
  assert.equal(r.text.split('\n')[0], 'its SPI clock 1000000 Hz');
  assert.equal(JSON.parse(fs.readFileSync(path.join(P.projectDir('spiclk'), BENCH), 'utf8')).spiHz, 1e6);
  assert.equal((await ok('edit_circuit', { project: 'spiclk', path: BENCH, operations: [{ op: 'set', spiHz: null }] })).text.split('\n')[0], 'its SPI clock the default, 3.125 MHz');
  assert.equal('spiHz' in JSON.parse(fs.readFileSync(path.join(P.projectDir('spiclk'), BENCH), 'utf8')), false);
  const bad = await call('edit_circuit', { project: 'spiclk', path: BENCH, operations: [{ op: 'set', spiHz: 0 }] });
  assert.equal(bad.error, true);
  assert.match(bad.text, /its SPI clock is a frequency from 1 Hz to 100 MHz, not '0'/);
});

test('#6433 edit_circuit places a Terminal and an MQTT broker on a System\'s bench (their nodes added) and a cable from an Uno to the Terminal', async () => {
  await ok('new_project', { name: 'instr', start: 'multi' });
  const r = await ok('edit_circuit', { project: 'instr', path: BENCH, operations: [{ op: 'add', type: 'arduino-uno', at: [0, 0] }, { op: 'add', type: 'terminal', at: [40, 10] },
    { op: 'add', type: 'mqtt-broker', at: [55, 0] }, { op: 'cable', a: 'uno.Serial', b: 'term.serial' }] });
  assert.deepEqual(r.text.split('\n').slice(0, 7), ['A1 (arduino-uno) added', 'uno: on the bench, its Arduino Uno (A1, labelled uno)', 'T1 (terminal) added', 'term: on the bench, its Terminal (T1, labelled term)',
    'MB1 (mqtt-broker) added', 'broker: on the bench, its MQTT broker (MB1, labelled broker)', 'c1: a cable from uno.Serial to term.serial']);
  assert.deepEqual((await nodesOf('instr')).map(([id, kind]) => [id, kind]), [['uno', 'mcu'], ['term', 'terminal'], ['broker', 'broker'], ['bench', 'circuit']]);
  // (the cable a link: the Uno's TX to the Terminal's UART and back)
  const c = await ok('check_drawing', { project: 'instr', file: BENCH });
  assert.deepEqual(c.data.wires.filter((w) => w.link === 'c1').map((w) => `${w.from.node}.${w.from.pin} -> ${w.to.node}.${w.to.pin}`), ['uno.D1 -> term.serial.rx', 'term.serial.tx -> uno.D0']);
  // (no cable to a broker: a network)
  const no = await call('edit_circuit', { project: 'instr', path: BENCH, operations: [{ op: 'cable', a: 'uno.Serial', b: 'broker.mqtt' }] });
  assert.equal(no.error, true);
  assert.match(no.text, /a cable joins two interfaces of one kind/);
});

test('#7790 edit_circuit\'s cable to a board with no interface: its node alone, add the kind to give it (as the Cable tool\'s menu); refused, the kinds listed', async () => {
  await P.createProject({ name: 'cb7790', template: 'uart-fpga-esp32' });
  await ok('edit_circuit', { project: 'cb7790', path: BENCH, operations: [{ op: 'delete', id: 'serial' }, { op: 'interface', id: 'F1', remove: 'uart' }] });
  const read = () => JSON.parse(fs.readFileSync(path.join(P.projectDir('cb7790'), BENCH), 'utf8'));
  const before = fs.readFileSync(path.join(P.projectDir('cb7790'), BENCH), 'utf8');
  assert.equal(read().parts.find((p) => p.label === 'fpga').interfaces, undefined);
  // (no kind, a kind its board does not take, one not the cable's: refused with the kinds, nothing written)
  for (const [op, why] of [[{ a: 'esp.UART2', b: 'fpga' }, 'fpga has no interface to join: add one of the kinds its board takes for this cable (uart)'],
    [{ a: 'fpga', b: 'esp.UART2', add: 'mqtt' }, 'fpga has no interface to join: add one of the kinds its board takes for this cable (uart), not \'mqtt\''],
    [{ a: 'fpga', b: 'esp', add: 'uart' }, '\'esp\' is not a cable\'s end: device.interface']]) {
    const r = await call('edit_circuit', { project: 'cb7790', path: BENCH, operations: [{ op: 'cable', ...op }] });
    assert.deepEqual([r.error, r.text], [true, `edit_circuit: operation 0 (cable): ${why} (nothing written)`]);
  }
  assert.equal(fs.readFileSync(path.join(P.projectDir('cb7790'), BENCH), 'utf8'), before);
  // (its UART added, as its Properties add it, then the cable; the interface op's { kind } taken too)
  const r = await ok('edit_circuit', { project: 'cb7790', path: BENCH, operations: [{ op: 'cable', a: 'esp.UART2', b: 'fpga', add: 'uart' }] });
  assert.deepEqual(r.text.split('\n').slice(0, 2), ['fpga.uart1: a UART interface added to fpga, for the cable', 'c1: a cable from esp.UART2 to fpga.uart1']);
  assert.deepEqual(read().cables, [{ id: 'c1', a: 'esp.UART2', b: 'fpga.uart1' }]);
  assert.deepEqual(read().parts.find((p) => p.label === 'fpga').interfaces, [{ name: 'uart1', kind: 'uart', baud: 9600, frame: '8N1' }]);
  assert.equal(r.data.cables, 1);
  await ok('edit_circuit', { project: 'cb7790', path: BENCH, operations: [{ op: 'delete', id: 'c1' }, { op: 'interface', id: 'F1', remove: 'uart1' }] });
  const o = await ok('edit_circuit', { project: 'cb7790', path: BENCH, operations: [{ op: 'cable', a: 'fpga', b: 'esp.UART2', add: { kind: 'uart' } }] });
  assert.deepEqual(o.text.split('\n').slice(0, 2), ['fpga.uart1: a UART interface added to fpga, for the cable', 'c1: a cable from fpga.uart1 to esp.UART2']);
  // (no error nor warning: its signals set later in its Properties)
  assert.deepEqual([r.data.errors, r.data.warnings, o.data.errors, o.data.warnings], [[], [], [], []]);
});

// #7834: a project started as Circuit (no device) with two Arduino Unos placed on its bench is what its bench holds (#6906,
// #7925): its System made from them, Check Bench saying each joins nothing (#9258; no FPGA's error, no "first node" one),
// the cable between them added and checked clean as the multi-device start's
test('#7834 a Circuit-start project with two Unos on its bench: a System of them, each joining nothing (#9258); a cable between them, checked clean', async () => {
  await ok('new_project', { name: 'circ2', start: 'circuit' });
  const r = await ok('edit_circuit', { project: 'circ2', path: BENCH, operations: [{ op: 'add', type: 'arduino-uno', at: [0, 0] }, { op: 'add', type: 'arduino-uno', at: [60, 0] }] });
  assert.deepEqual(r.text.split('\n'), ['A1 (arduino-uno) added', 'uno: on the bench, its Arduino Uno (A1, labelled uno)', 'A2 (arduino-uno) added', 'uno2: on the bench, its Arduino Uno (A2, labelled uno2)',
    'circ2: on its bench now: Arduino Uno (uno), Arduino Uno (uno2).', 'WARNING: uno (Arduino Uno) joins nothing', 'WARNING: uno2 (Arduino Uno) joins nothing',
    'Process "Check Circuit" of bench.circ.json completed successfully with 2 warning(s).']);
  assert.deepEqual(await nodesOf('circ2'), [['uno', 'mcu', 'arduino-uno'], ['uno2', 'mcu', 'arduino-uno'], ['bench', 'circuit', null]]);
  const c = await ok('check_drawing', { project: 'circ2', file: BENCH });
  assert.deepEqual(benchLines(c.text), ['Bench circ2: 2 devices, 0 cables', 'device uno: Arduino Uno, firmware (none), in C', '  Serial: UART 9600 baud 8N1, TX D1, RX D0',
    'device uno2: Arduino Uno, firmware (none), in C', '  Serial: UART 9600 baud 8N1, TX D1, RX D0', 'bench: the bench, circuit bench.circ.json',
    'No wires: no link joins two resolved interfaces.', 'WARNING: uno joins nothing: no link reaches it', 'WARNING: uno2 joins nothing: no link reaches it',
    'Process "Check Bench" of bench.circ.json completed successfully with 2 warning(s).']);
  assert.deepEqual([c.data.errors, c.data.warnings], [[], ['uno', 'uno2'].map((item) => ({ message: `${item} joins nothing: no link reaches it`, item }))]);
  await ok('edit_circuit', { project: 'circ2', path: BENCH, operations: [{ op: 'cable', a: 'uno.Serial', b: 'uno2.Serial' }] });
  const w = await ok('check_drawing', { project: 'circ2', file: BENCH });
  assert.deepEqual(w.data.wires.filter((x) => x.link === 'c1').map((x) => `${x.from.node}.${x.from.pin} -> ${x.to.node}.${x.to.pin}`), ['uno.D1 -> uno2.D0', 'uno2.D1 -> uno.D0']);
  assert.deepEqual([w.data.errors, w.data.warnings], [[], []]);
});

test('#10218 try_it: a connector a cable of the bench runs through is emulated; its cable deleted, it is not', async () => {
  await P.createProject({ name: 'ja', template: 'uart-two-fpga' });
  const notes = async () => (await ok('try_it', { project: 'ja', bench: true, time_ns: 1000 })).data.notes;
  const clock = (id) => `${id}: Clock clk: 50 MHz on the board`;
  assert.deepEqual(await notes(), [clock('sender'), clock('receiver')]);
  await ok('edit_circuit', { project: 'ja', path: BENCH, operations: [{ op: 'delete', id: 'serial' }] });
  assert.deepEqual(await notes(), [clock('sender'), `${clock('receiver')} · not emulated: ja`]);
});

test('#10218 try_it: a connector wired to a part of the bench\'s circuit is emulated (adc-pmod\'s Pmod AD1 on JA)', async () => {
  await P.createProject({ name: 'adc', template: 'adc-pmod' });
  const r = await ok('try_it', { project: 'adc', bench: true, time_ns: 1000 });
  assert.deepEqual(r.data.notes, ['fpga: Clock clk: 50 MHz on the board']);
});
