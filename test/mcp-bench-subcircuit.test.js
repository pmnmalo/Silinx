// The MCP server and a bench's sub-circuits' devices (#7716, core/bench-flatten.js): uart-fpga-esp32's bench holding a
// Library circuit of an Arduino Uno and a Terminal twice, and one of the project's own once; project_info says their
// devices among the project's nodes, a Library placement's named after it (U1_uno, U2_uno), the other's as they are.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { setBuildChannel } from '../core/build-channel.js';

let tmp;
before(async () => {
  tmp = await scratchEnv('silinx-mcp-subcircuit-');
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
const circ = (name, parts, cables) => ({ format: 'silinx-circuit', version: 1, name, parts, wires: [], ...(cables ? { cables } : {}) });
const write = (project, f, m) => { const p = path.join(P.projectDir(project), f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(m, null, 2)); };

test('#7716 project_info: a bench\'s sub-circuits\' devices among the nodes, a Library one\'s per placement', async () => {
  await P.createProject({ name: 'sc', template: 'uart-fpga-esp32' });
  const before = (await ok('project_info', { project: 'sc' })).data.nodes.map((n) => n.id);
  write('sc', 'lib/station.circ.json', circ('station', [{ id: 'X1', type: 'arduino-uno', x: 0, y: 0, label: 'uno' }, { id: 'T1', type: 'terminal', x: 30, y: 0, label: 'term' }],
    [{ id: 'C1', a: 'uno.Serial', b: 'term.serial' }]));
  write('sc', 'probe.circ.json', circ('probe', [{ id: 'X1', type: 'pico', x: 0, y: 0, label: 'pi' }]));
  const bench = JSON.parse(fs.readFileSync(path.join(P.projectDir('sc'), 'bench.circ.json'), 'utf8'));
  bench.parts.push({ id: 'U1', type: 'module:station', x: 0, y: 60 }, { id: 'U2', type: 'module:station', x: 0, y: 90 }, { id: 'U3', type: 'module:probe', x: 0, y: 120 });
  write('sc', 'bench.circ.json', bench);
  const nodes = (await ok('project_info', { project: 'sc' })).data.nodes.map((n) => [n.id, n.kind]);
  const bench0 = before.filter((x) => x !== 'bench');
  assert.deepEqual(nodes.map(([n]) => n), [...bench0, 'U1_uno', 'U1_term', 'U2_uno', 'U2_term', 'pi', 'bench']);
  assert.deepEqual(nodes.filter(([n]) => !bench0.includes(n)).map(([, k]) => k), ['mcu', 'terminal', 'mcu', 'terminal', 'mcu', 'circuit']);
});

test('#7716 edit_circuit in the bench\'s circuits: devices named and cabled; a circuit holding devices placed by its rules; project_info', async () => {
  await P.createProject({ name: 'se', template: 'uart-fpga-esp32' });
  await ok('new_source', { project: 'se', type: 'circuit', name: 'kit', location: 'lib' });
  await ok('new_source', { project: 'se', type: 'circuit', name: 'probe', location: 'src' });
  // (a Library circuit's devices: named among its own; cabled among themselves)
  const kit = await ok('edit_circuit', { project: 'se', path: 'lib/kit.circ.json', operations: [{ op: 'add', type: 'arduino-uno', at: [0, 0] }, { op: 'add', type: 'terminal', at: [40, 0] }] });
  assert.deepEqual(kit.text.split('\n').slice(0, 4), ['A1 (arduino-uno) added', 'uno: in kit.circ.json, a circuit of the bench, its Arduino Uno (A1, labelled uno)', 'T1 (terminal) added',
    'term: in kit.circ.json, a circuit of the bench, its Terminal (T1, labelled term)']);
  assert.equal((await ok('edit_circuit', { project: 'se', path: 'lib/kit.circ.json', operations: [{ op: 'cable', a: 'uno.Serial', b: 'term.serial' }] })).text.split('\n')[0], 'c1: a cable from uno.Serial to term.serial');
  // (one of the project's own: named among the project's devices, esp taken)
  const probe = await ok('edit_circuit', { project: 'se', path: 'src/probe.circ.json', operations: [{ op: 'add', type: 'esp32-devkitc', at: [0, 0] }] });
  assert.equal(probe.text.split('\n')[1], 'esp32: in probe.circ.json, a circuit of the bench, its ESP32 DevKitC (E1, labelled esp32)');
  // (on the bench: the Library's twice, the project's own once, a second refused; a device's circuit holds none)
  await ok('edit_circuit', { project: 'se', path: 'bench.circ.json', operations: [{ op: 'add', type: 'module:kit', at: [0, 80] }, { op: 'add', type: 'module:kit', at: [0, 120] }, { op: 'add', type: 'module:probe', at: [0, 160] }] });
  const bench = fs.readFileSync(path.join(P.projectDir('se'), 'bench.circ.json'), 'utf8');
  const again = await call('edit_circuit', { project: 'se', path: 'bench.circ.json', operations: [{ op: 'add', type: 'module:probe', at: [0, 200] }] });
  assert.deepEqual([again.error, again.text], [true, 'edit_circuit: operation 0 (add): probe: it holds devices and is placed already (U3 in bench.circ.json): move it to the Library to place it again (nothing written)']);
  assert.equal(fs.readFileSync(path.join(P.projectDir('se'), 'bench.circ.json'), 'utf8'), bench);
  write('se', 'fpga/x.circ.json', circ('x', []));
  const dev = await call('edit_circuit', { project: 'se', path: 'fpga/x.circ.json', operations: [{ op: 'add', type: 'module:kit', at: [0, 0] }, { op: 'add', type: 'arduino-uno', at: [0, 0] }] });
  assert.deepEqual([dev.error, dev.text], [true, "edit_circuit: operation 0 (add): kit: it holds devices, which a device's circuit holds none of (x.circ.json) (nothing written)"]);
  const uno = await call('edit_circuit', { project: 'se', path: 'fpga/x.circ.json', operations: [{ op: 'add', type: 'arduino-uno', at: [0, 0] }] });
  assert.deepEqual([uno.error, uno.text], [true, "edit_circuit: operation 0 (add): Arduino Uno: only the project's bench (bench.circ.json) and its circuits hold boards, shields and instruments, not a device's circuit (x.circ.json) (nothing written)"]);
  // (the System: each placement's devices, the Library's named after it)
  const info = await ok('project_info', { project: 'se' });
  assert.deepEqual(info.data.nodes.map((n) => [n.id, n.within ?? null]), [['esp', null], ['fpga', null], ['U1_uno', 'U1'], ['U1_term', 'U1'], ['U2_uno', 'U2'], ['U2_term', 'U2'], ['esp32', 'U3'], ['bench', null]]);
  // (its text says where each is, as the Design pane's row's meta)
  assert.match(info.text, /U1_uno \(mcu, arduino-uno, in U1; U1_uno\/: 0 file\(s\)\)/);
  assert.match(info.text, /esp32 \(mcu, esp32-devkitc, in U3; esp32\/: 0 file\(s\)\)/);
});

test('#7716 #5202 a release: a circuit holding a device placed on a bench holding one already refused, the flattened bench counted', async () => {
  setBuildChannel('release');
  try {
    assert.equal((await call('new_project', { name: 'rel', start: 'circuit' })).error, false);
    await ok('new_source', { project: 'rel', type: 'circuit', name: 'probe', location: 'src' });
    // (its first device, in a circuit of the bench not placed yet; then the bench's own)
    await ok('edit_circuit', { project: 'rel', path: 'src/probe.circ.json', operations: [{ op: 'add', type: 'chip:atmega328p-pdip28', at: [0, 0] }] });
    await ok('edit_circuit', { project: 'rel', path: 'bench.circ.json', operations: [{ op: 'add', type: 'chip:xc3s250e-cp132', at: [0, 0] }] });
    const before = fs.readFileSync(path.join(P.projectDir('rel'), 'bench.circ.json'), 'utf8');
    const r = await call('edit_circuit', { project: 'rel', path: 'bench.circ.json', operations: [{ op: 'add', type: 'module:probe', at: [0, 60] }] });
    assert.deepEqual([r.error, r.text], [true, "edit_circuit: operation 0 (add): probe: a second device makes a multi-device project: A bench of several devices is not in this release yet: it is in the development build (the site's dev/) until it is stable. (nothing written)"]);
    assert.equal(fs.readFileSync(path.join(P.projectDir('rel'), 'bench.circ.json'), 'utf8'), before);
  } finally { setBuildChannel('dev'); }
});

test('#7852 the bench\'s run runs its sub-circuits\' devices: uart-fpga-pico\'s Pico in a circuit of the project, its line to the FPGA as on the bench', async () => {
  await P.createProject({ name: 'sp', template: 'uart-fpga-pico' });
  const dir = P.projectDir('sp'), bench = JSON.parse(fs.readFileSync(path.join(dir, 'bench.circ.json'), 'utf8'));
  const run = () => ok('try_it', { project: 'sp', bench: true, time_ns: 300e6 });
  const lines = (r) => r.text.split('\n').filter((l) => /^serial_/.test(l));
  const before = await run();
  // (its Pico moved into station.circ.json, placed on the bench as U1; the bench's cable kept)
  const pico = bench.parts.find((p) => p.type === 'pico');
  write('sp', 'station.circ.json', circ('station', [{ ...pico, x: 0, y: 0 }]));
  write('sp', 'bench.circ.json', { ...bench, parts: [...bench.parts.filter((p) => p !== pico), { id: 'U1', type: 'module:station', x: 0, y: 0 }] });
  const after = await run();
  assert.deepEqual(Object.keys(after.data.boards).sort(), ['bench', 'fpga', 'pico']);
  assert.deepEqual(lines(after), lines(before));
  assert.match(lines(after)[0], /^serial_pico \(pico\.GP0 → fpga\.rx, 9600 8N1\): 20 byte\(s\), .*: "Hello from the Pico!"$/);
  assert.deepEqual([after.data.warnings, after.data.errors], [[], []]);
});
