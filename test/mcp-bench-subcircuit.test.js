// The MCP server and a bench's sub-circuits' devices (#7716, core/bench-flatten.js): uart-fpga-esp32's bench holding a
// Library circuit of an Arduino Uno and a Terminal twice, and one of the project's own once; project_info says their
// devices among the project's nodes, a Library placement's named after it (U1_uno, U2_uno), the other's as they are.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => {
  tmp = await scratchEnv('silinx-mcp-subcircuit-');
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
  const before = (await ok('project_info', { project: 'sc' })).data.deviceDetails.map((n) => n.id);
  write('sc', 'lib/station.circ.json', circ('station', [{ id: 'X1', type: 'arduino-uno', x: 0, y: 0, label: 'uno' }, { id: 'T1', type: 'terminal', x: 30, y: 0, label: 'term' }],
    [{ id: 'C1', a: 'uno.Serial', b: 'term.serial' }]));
  write('sc', 'probe.circ.json', circ('probe', [{ id: 'X1', type: 'pico', x: 0, y: 0, label: 'pi' }]));
  const bench = JSON.parse(fs.readFileSync(path.join(P.projectDir('sc'), 'bench.circ.json'), 'utf8'));
  bench.parts.push({ id: 'U1', type: 'module:station', x: 0, y: 60 }, { id: 'U2', type: 'module:station', x: 0, y: 90 }, { id: 'U3', type: 'module:probe', x: 0, y: 120 });
  write('sc', 'bench.circ.json', bench);
  const nodes = (await ok('project_info', { project: 'sc' })).data.deviceDetails.map((n) => [n.id, n.kind]);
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
  assert.deepEqual(info.data.deviceDetails.map((n) => [n.id, n.within ?? null]), [['esp', null], ['fpga', null], ['U1_uno', 'U1'], ['U1_term', 'U1'], ['U2_uno', 'U2'], ['U2_term', 'U2'], ['esp32', 'U3'], ['bench', null]]);
  // (its text says where each is, as the Design pane's row's meta)
  assert.match(info.text, /U1_uno \(mcu, arduino-uno, in U1; U1_uno\/: 0 file\(s\)\)/);
  assert.match(info.text, /esp32 \(mcu, esp32-devkitc, in U3; esp32\/: 0 file\(s\)\)/);
});

test('#7852 the bench\'s run runs its sub-circuits\' devices: uart-fpga-pico\'s Pico in a circuit of the project, its line to the FPGA as on the bench', async () => {
  await P.createProject({ name: 'sp', template: 'uart-fpga-pico' });
  const dir = P.projectDir('sp'), bench = JSON.parse(fs.readFileSync(path.join(dir, 'bench.circ.json'), 'utf8'));
  // (400 ms: its CircuitPython's first byte leaves at 282 ms and the line's 22 take 23 ms, #11525)
  const run = () => ok('try_it', { project: 'sp', bench: true, time_ns: 400e6 });
  const lines = (r) => r.text.split('\n').filter((l) => /^serial_/.test(l));
  const before = await run();
  // (its Pico moved into station.circ.json, placed on the bench as U1; the bench's cable kept)
  const pico = bench.parts.find((p) => p.type === 'pico');
  write('sp', 'station.circ.json', circ('station', [{ ...pico, x: 0, y: 0 }]));
  write('sp', 'bench.circ.json', { ...bench, parts: [...bench.parts.filter((p) => p !== pico), { id: 'U1', type: 'module:station', x: 0, y: 0 }] });
  const after = await run();
  assert.deepEqual(Object.keys(after.data.boards).sort(), ['bench', 'fpga', 'pico']);
  assert.deepEqual(lines(after), lines(before));
  assert.match(lines(after)[0], /^serial_pico \(pico\.GP0 → fpga\.rx, 9600 8N1\): 22 byte\(s\), .*: "Hello from the Pico!\\r\\n"$/);
  assert.deepEqual([after.data.warnings, after.data.errors], [[], []]);
});

test('#7772 a circuit whose devices are all in its sub-circuits: placed by edit_circuit, listed by circuit_parts, its devices run on the bench; one with no device at any level refused', async () => {
  await P.createProject({ name: 'rk', template: 'uart-fpga-pico' });
  const dir = P.projectDir('rk'), read = (f) => fs.readFileSync(path.join(dir, f), 'utf8'), bench = JSON.parse(read('bench.circ.json'));
  const pico = bench.parts.find((p) => p.type === 'pico');
  for (const name of ['station', 'rack', 'plain', 'hollow']) await ok('new_source', { project: 'rk', type: 'circuit', name, location: 'lib' });
  await ok('write_file', { project: 'rk', path: 'lib/station.circ.json', text: JSON.stringify({ ...JSON.parse(read('lib/station.circ.json')), parts: [{ ...pico, x: 0, y: 0 }] }, null, 2) });
  const two = (type) => [{ op: 'add', type, at: [0, 0] }, { op: 'add', type, at: [0, 40] }];
  await ok('edit_circuit', { project: 'rk', path: 'lib/rack.circ.json', operations: two('module:station') });
  // (the rack's HDL names no device of its own; the bench's circuit crate, of a rack, has no HDL file)
  assert.doesNotMatch(read('lib/rack.vhd'), /Devices/);
  write('rk', 'src/crate.circ.json', circ('crate', [{ id: 'U1', type: 'module:rack', x: 0, y: 0 }]));
  const has = async (type) => !(await call('circuit_parts', { project: 'rk', type })).error;
  assert.deepEqual([await has('module:station'), await has('module:rack'), await has('module:crate'), await has('module:plain'), await has('module:hollow')], [true, true, true, false, false]);
  // (the bench: its own Pico in the rack's second station, its cable to the FPGA kept)
  write('rk', 'bench.circ.json', { ...bench, parts: bench.parts.filter((p) => p !== pico), cables: [] });
  const placed = await ok('edit_circuit', { project: 'rk', path: 'bench.circ.json', operations: [{ op: 'add', type: 'module:rack', at: [0, 100] }] });
  assert.equal(placed.text, 'U1 (module:rack) added\nProcess "Check Circuit" of bench.circ.json completed successfully.');
  const now = JSON.parse(read('bench.circ.json'));
  write('rk', 'bench.circ.json', { ...now, cables: bench.cables.map((k) => ({ ...k, a: k.a.replace(/^pico\./, 'U1_U2_pico.') })) });
  const nodes = (await ok('project_info', { project: 'rk' })).data.deviceDetails.map((n) => [n.id, n.within ?? null]);
  assert.deepEqual(nodes, [['fpga', null], ['U1_U1_pico', 'U1/U1'], ['U1_U2_pico', 'U1/U2'], ['bench', null]]);
  const run = await ok('try_it', { project: 'rk', bench: true, time_ns: 400e6 });
  assert.deepEqual(Object.keys(run.data.boards).sort(), ['U1_U1_pico', 'U1_U2_pico', 'bench', 'fpga']);
  assert.match(run.text, /^serial_U1_U2_pico \(U1_U2_pico\.GP0 → fpga\.rx, 9600 8N1\): 22 byte\(s\), .*: "Hello from the Pico!\\r\\n"$/m);
  assert.deepEqual([run.data.warnings, run.data.errors], [[], []]);
  // (a circuit with no device at any level: no part, nothing written)
  const was = read('bench.circ.json'), none = await call('edit_circuit', { project: 'rk', path: 'bench.circ.json', operations: [{ op: 'add', type: 'module:hollow', at: [0, 200] }] });
  assert.deepEqual([none.error, none.text, read('bench.circ.json') === was], [true, "edit_circuit: operation 0 (add): no part 'module:hollow' in the library (nothing written)", true]);
});

test('#9695 a chain of six circuits with no HDL file, a Pico in the first: each a part, the sixth placed on the bench; two holding each other none', async () => {
  await P.createProject({ name: 'dp', template: 'uart-fpga-pico' });
  write('dp', 'src/c1.circ.json', circ('c1', [{ id: 'A1', type: 'pico', x: 0, y: 0, label: 'deep' }]));
  for (const [n, of] of [['c2', 'c1'], ['c3', 'c2'], ['c4', 'c3'], ['c5', 'c4'], ['c6', 'c5'], ['p', 'q'], ['q', 'p']]) write('dp', `src/${n}.circ.json`, circ(n, [{ id: 'U1', type: `module:${of}`, x: 0, y: 0 }]));
  const listed = [];
  for (const n of ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'p', 'q']) if (!(await call('circuit_parts', { project: 'dp', type: `module:${n}` })).error) listed.push(n);
  assert.deepEqual(listed, ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']);
  const placed = await ok('edit_circuit', { project: 'dp', path: 'bench.circ.json', operations: [{ op: 'add', type: 'module:c6', at: [0, 100] }] });
  assert.equal(placed.text, 'U1 (module:c6) added\nProcess "Check Circuit" of bench.circ.json completed successfully.');
  const deep = (await ok('project_info', { project: 'dp' })).data.deviceDetails.find((n) => n.id === 'deep');
  assert.deepEqual([deep?.kind, deep?.within], ['mcu', 'U1/U1/U1/U1/U1/U1']);
});
