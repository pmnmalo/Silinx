// The MCP server and a bench's communication cables (#6328, core/circuit-cables.js): uart-fpga-esp32 with its UART a
// cable of a bench (its stored link removed, a bench node with the ESP32 DevKitC and the Basys2 as parts): edit_circuit's
// cable added (its line), refused (an interface on it already, a project with no System: nothing written); check_system
// says its wires as the System's, TX crossed with RX on their pins, no error; edit_system's remove_node of a board of the
// bench refused, its bench's; deleted, its wires gone.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { setBuildChannel } from '../core/build-channel.js';

let tmp;
before(async () => {
  tmp = await scratchEnv('silinx-mcp-cables-');
  setBuildChannel('dev');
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
const SYS = 'uart_fpga_esp32.sys.json', BENCH = 'bench/bench.circ.json';

test('#6328 edit_circuit\'s cable on a System\'s bench; check_system says its wires; refused; deleted', async () => {
  // (the example on its bench, #6328: its cable serial deleted, the bench its two boards alone)
  await P.createProject({ name: 'cb', template: 'uart-fpga-esp32' });
  await ok('edit_circuit', { project: 'cb', path: BENCH, operations: [{ op: 'delete', id: 'serial' }] });
  assert.equal('cables' in JSON.parse(fs.readFileSync(path.join(P.projectDir('cb'), BENCH), 'utf8')), false);
  const r = await ok('edit_circuit', { project: 'cb', path: BENCH, operations: [{ op: 'cable', a: 'esp.UART2', b: 'fpga.uart' }] });
  assert.equal(r.text.split('\n')[0], 'c1: a cable from esp.UART2 to fpga.uart');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(P.projectDir('cb'), BENCH), 'utf8')).cables, [{ id: 'c1', a: 'esp.UART2', b: 'fpga.uart' }]);
  assert.equal(r.data.cables, 1);
  const c = await ok('check_system', { project: 'cb', file: SYS });
  assert.deepEqual(c.data.errors, []);
  const mine = c.data.wires.filter((w) => w.link === 'c1').map((w) => `${w.from.node}.${w.from.pin} -> ${w.to.node}.${w.to.pin}`);
  assert.deepEqual(mine, ['esp.GPIO17 -> fpga.rx', 'fpga.tx -> esp.GPIO16']);
  // (its node not removed in the System, its bench's: nothing written)
  const rm = await call('edit_system', { project: 'cb', file: SYS, edits: [{ action: 'remove_node', node: 'esp' }] });
  assert.deepEqual([rm.error, rm.text], [true, 'edit_system: edit 0 (remove_node): esp is a board of the bench bench/bench.circ.json: delete it there (nothing written)']);
  assert.ok(JSON.parse(fs.readFileSync(path.join(P.projectDir('cb'), SYS), 'utf8')).nodes.some((n) => n.id === 'esp'));
  // (refused, nothing written: an interface on it already)
  const again = await call('edit_circuit', { project: 'cb', path: BENCH, operations: [{ op: 'cable', a: 'fpga.uart', b: 'esp.UART2' }] });
  assert.deepEqual([again.error, again.text], [true, 'edit_circuit: operation 0 (cable): fpga.uart is on c1 already: an interface joins one cable or link (nothing written)']);
  // (deleted: no wires of it)
  await ok('edit_circuit', { project: 'cb', path: BENCH, operations: [{ op: 'delete', id: 'c1' }] });
  assert.deepEqual((await ok('check_system', { project: 'cb', file: SYS })).data.wires.filter((w) => w.link === 'c1'), []);
  // (a project with no System)
  await P.createProject({ name: 'nosys', template: 'gates-fpga' });
  fs.writeFileSync(path.join(P.projectDir('nosys'), 'c.circ.json'), JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'c', parts: [], wires: [] }));
  const no = await call('edit_circuit', { project: 'nosys', path: 'c.circ.json', operations: [{ op: 'cable', a: 'a.b', b: 'c.d' }] });
  assert.deepEqual([no.error, no.text], [true, 'edit_circuit: operation 0 (cable): a cable joins two boards of a System project\'s bench: this project has no System (nothing written)']);
});

test('#6328 simulate runs a bench\'s cable as the System\'s link: two Unos\' UART through it, its bytes decoded', async () => {
  const { echoProgram, intelHex } = await import('./avr-asm.mjs');
  await P.createProject({ name: 'two', kind: 'system' });
  const dir = P.projectDir('two'), sysFile = fs.readdirSync(dir).find((f) => f.endsWith('.sys.json'));
  const uno = (id, x) => ({ id, kind: 'mcu', board: 'arduino-uno', firmware: `${id}/echo.hex`, lang: 'c', interfaces: [{ name: 'Serial', kind: 'uart', baud: 9600, frame: '8N1' }], x, y: 0 });
  for (const id of ['u1', 'u2', 'bench']) fs.mkdirSync(path.join(dir, id), { recursive: true });
  for (const id of ['u1', 'u2']) fs.writeFileSync(path.join(dir, id, 'echo.hex'), intelHex(echoProgram()));
  fs.writeFileSync(path.join(dir, sysFile), JSON.stringify({ format: 'silinx-system', version: 2, name: 'two', nodes: [uno('u1', 0), uno('u2', 300), { id: 'bench', kind: 'circuit', circuit: BENCH, interfaces: [], x: 0, y: 300 }], links: [] }, null, 2));
  fs.writeFileSync(path.join(dir, BENCH), JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'u1' }, { id: 'A2', type: 'arduino-uno', x: 40, y: 0, label: 'u2' }], wires: [], cables: [{ id: 'c1', a: 'u1.Serial', b: 'u2.Serial' }] }, null, 2));
  const s = await ok('simulate', { project: 'two', top: sysFile, time_ns: 30e6 });
  assert.deepEqual(s.data.traffic.map((t) => [t.link, t.from, t.to, String.fromCharCode(...t.bytes.slice(0, 2).map((b) => b.byte))]), [['c1', 'u1.D1', 'u2.D0', 'Hi'], ['c1', 'u2.D1', 'u1.D0', 'Hi']]);
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
});

test('#6328 new_project of a System starts on a bench; edit_circuit places two Unos on it (their nodes added) and a cable between them', async () => {
  await ok('new_project', { name: 'fresh', mode: 'system' });
  const dir = P.projectDir('fresh');
  const sysFile = fs.readdirSync(dir).find((f) => f.endsWith('.sys.json'));
  const sys = () => JSON.parse(fs.readFileSync(path.join(dir, sysFile), 'utf8'));
  assert.deepEqual(sys().nodes.map((n) => [n.id, n.kind, n.circuit]), [['bench', 'circuit', BENCH]]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, BENCH), 'utf8')).parts, []);
  const r = await ok('edit_circuit', { project: 'fresh', path: BENCH, operations: [{ op: 'add', type: 'arduino-uno', at: [0, 0] }, { op: 'add', type: 'arduino-uno', at: [40, 0] }, { op: 'cable', a: 'uno.Serial', b: 'uno2.Serial' }] });
  assert.deepEqual(r.text.split('\n').slice(0, 5), ['A1 (arduino-uno) added', 'uno: a node of the System, its Arduino Uno (A1, labelled uno)', 'A2 (arduino-uno) added', 'uno2: a node of the System, its Arduino Uno (A2, labelled uno2)', 'c1: a cable from uno.Serial to uno2.Serial']);
  assert.deepEqual(sys().nodes.map((n) => [n.id, n.kind, n.board ?? null]), [['bench', 'circuit', null], ['uno', 'mcu', 'arduino-uno'], ['uno2', 'mcu', 'arduino-uno']]);
  const m = JSON.parse(fs.readFileSync(path.join(dir, BENCH), 'utf8'));
  assert.deepEqual([m.parts.map((p) => [p.id, p.label]), m.cables], [[['A1', 'uno'], ['A2', 'uno2']], [{ id: 'c1', a: 'uno.Serial', b: 'uno2.Serial' }]]);
  // (the System checked: the cable a link; the nodes' firmware not given yet, said)
  const c = await ok('check_system', { project: 'fresh', file: sysFile });
  assert.deepEqual(c.data.wires.filter((w) => w.link === 'c1').map((w) => `${w.from.node}.${w.from.pin} -> ${w.to.node}.${w.to.pin}`), ['uno.D1 -> uno2.D0', 'uno2.D1 -> uno.D0']);
  // (a board placed again where its node is: nothing more)
  const again = await ok('edit_circuit', { project: 'fresh', path: BENCH, operations: [{ op: 'move', id: 'A1', at: [0, 30] }] });
  assert.doesNotMatch(again.text, /a node of the System/);
  assert.equal(sys().nodes.length, 3);
});

test('#6433 edit_circuit places a Zybo Z7 on a System\'s bench: an FPGA node of its board, its Pmods\' pins the part\'s', async () => {
  await ok('new_project', { name: 'zybench', mode: 'system' });
  const dir = P.projectDir('zybench');
  const sysFile = fs.readdirSync(dir).find((f) => f.endsWith('.sys.json'));
  const r = await ok('edit_circuit', { project: 'zybench', path: BENCH, operations: [{ op: 'add', type: 'fpga-zybo-z7', at: [10, 30] }] });
  assert.deepEqual(r.text.split('\n').slice(0, 2), ['F1 (fpga-zybo-z7) added', 'fpga: a node of the System, its Digilent Zybo Z7 (F1, labelled fpga)']);
  const sys = JSON.parse(fs.readFileSync(path.join(dir, sysFile), 'utf8'));
  assert.deepEqual(sys.nodes.map((n) => [n.id, n.kind, n.board ?? null]), [['bench', 'circuit', null], ['fpga', 'fpga', 'zybo-z7']]);
  const parts = await ok('circuit_parts', { type: 'fpga-zybo-z7' });
  assert.match(parts.text, /Digilent Zybo Z7/);
});

test('#6433 edit_circuit places a Terminal and an MQTT broker on a System\'s bench (their nodes added) and a cable from an Uno to the Terminal', async () => {
  await ok('new_project', { name: 'instr', mode: 'system' });
  const dir = P.projectDir('instr');
  const sysFile = fs.readdirSync(dir).find((f) => f.endsWith('.sys.json'));
  const r = await ok('edit_circuit', { project: 'instr', path: BENCH, operations: [{ op: 'add', type: 'arduino-uno', at: [0, 0] }, { op: 'add', type: 'terminal', at: [40, 10] },
    { op: 'add', type: 'mqtt-broker', at: [55, 0] }, { op: 'cable', a: 'uno.Serial', b: 'term.serial' }] });
  assert.deepEqual(r.text.split('\n').slice(0, 7), ['A1 (arduino-uno) added', 'uno: a node of the System, its Arduino Uno (A1, labelled uno)', 'T1 (terminal) added', 'term: a node of the System, its Terminal (T1, labelled term)',
    'MB1 (mqtt-broker) added', 'broker: a node of the System, its MQTT broker (MB1, labelled broker)', 'c1: a cable from uno.Serial to term.serial']);
  const sys = JSON.parse(fs.readFileSync(path.join(dir, sysFile), 'utf8'));
  assert.deepEqual(sys.nodes.map((n) => [n.id, n.kind]), [['bench', 'circuit'], ['uno', 'mcu'], ['term', 'terminal'], ['broker', 'broker']]);
  // (the cable a link: the Uno's TX to the Terminal's UART and back)
  const c = await ok('check_system', { project: 'instr', file: sysFile });
  assert.deepEqual(c.data.wires.filter((w) => w.link === 'c1').map((w) => `${w.from.node}.${w.from.pin} -> ${w.to.node}.${w.to.pin}`), ['uno.D1 -> term.serial.rx', 'term.serial.tx -> uno.D0']);
  // (no cable to a broker: a network)
  const no = await call('edit_circuit', { project: 'instr', path: BENCH, operations: [{ op: 'cable', a: 'uno.Serial', b: 'broker.mqtt' }] });
  assert.equal(no.error, true);
  assert.match(no.text, /a cable joins two interfaces of one kind/);
});
