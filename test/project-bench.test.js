// Every project mode has a bench (#6834, core/project-bench.js): a Circuit project's, bench.circ.json, its top (a
// breadboard and its supply), an FPGA single device project's holding its board's part; a multi-device project's and a processor
// board's as before. Made with the project (the local server, the browser edition, the MCP's new_project), written when
// a project of before opens (not an untrusted one), given a board as the device placed (no Change Mode since #7925 A3);
// never a module nor made into HDL; its
// Check says nothing of a board alone on it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { missingBench, benchedProject, fpgaBoardPart, benchText, benchWithBoard } from '../core/project-bench.js';
import { ownBench } from '../core/project-devices.js';
import { BENCH_PATH } from '../core/bench-doc.js';
import { newProjectJson } from '../core/project-defaults.js';
import { projectFromBench } from '../core/device-settings.js';
import { normalizeCircuit } from '../core/circuit.js';
import { checkCircuit } from '../core/circuit-check.js';
import { addWire } from '../core/circuit-edit.js';
import { circuitNets, netSupply } from '../core/circuit-net.js';
import { browserStore, projectOps } from '../web/js/project-store.js';
import { memStorage } from './fixtures/mem-storage.js';
import { scratchEnv } from './server-helpers.js';

let tmp, P, V, handle;
before(async () => {
  tmp = await scratchEnv('silinx-project-bench-');
  P = await import('../server/projects.js');
  V = await import('../server/versions.js');
  ({ handle } = await import('../server/mcp.js'));
});
after(() => tmp && fs.rm(tmp, { recursive: true, force: true }));
let rpc = 0;
const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++rpc, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, data: r.structuredContent, isError: r.isError }; };

const S3E = { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' };
const CIRCUIT = newProjectJson('c', { start: 'circuit' });
const FPGA = { ...newProjectJson('f', { board: 'basys2', device: S3E }), top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }], constraints: 'top.ucf' };
// a multi-device project as it is read: its bench's devices (#7925 A3: what it is, no profile)
const SYSTEM = { ...newProjectJson('s', { start: 'multi' }), onBench: [{ id: 'basys2', kind: 'fpga', board: 'basys2', type: 'fpga-basys2' }, { id: 'uno', kind: 'mcu', board: 'arduino-uno', type: 'arduino-uno' }] };
const parts = (text) => JSON.parse(text).parts.map((p) => `${p.id} ${p.type}${p.label ? ` ${p.label}` : ''}`);
const warnings = (text) => checkCircuit(normalizeCircuit(JSON.parse(text)), undefined, { path: BENCH_PATH }).map((d) => `${d.severity}: ${d.message}`);

test('a Circuit project\'s bench: a breadboard and its supply; an FPGA single device project\'s: its board, its variant the device\'s; none for a multi-device project, a processor board\'s, or one there already', () => {
  const c = missingBench(CIRCUIT, ['src/a.sch.json']);
  assert.equal(c.path, BENCH_PATH);
  assert.deepEqual(parts(c.text), ['P1 supply', 'BB1 breadboard-full']);
  assert.equal(JSON.parse(c.text).name, 'bench');
  const f = missingBench(FPGA, ['src/top.vhd']);
  assert.deepEqual(parts(f.text), ['F1 fpga-basys2 fpga']);
  assert.equal(JSON.parse(f.text).parts[0].variant, '250');
  assert.equal(fpgaBoardPart('basys2', { ...S3E, part: 'xc3s100e' }).variant, '100');
  assert.equal(JSON.parse(missingBench({ ...FPGA, preferredLanguage: 'verilog' }, []).text).lang, 'verilog');
  // (none: a bench there already, a multi-device project, a processor board's single device project, a board with no bench part)
  assert.equal(missingBench(FPGA, [BENCH_PATH]), null);
  assert.equal(missingBench(SYSTEM, []), null);
  // (a new multi-device project's bench made with it, empty, core/bench-doc.js newSystemFiles: none other)
  assert.equal(missingBench(newProjectJson('s', { start: 'multi' }), [BENCH_PATH]), null);
  assert.equal(missingBench({ ...newProjectJson('u', { start: 'multi' }), board: 'arduino-uno' }, []), null);
  assert.equal(fpgaBoardPart('no-such-board'), null);
  assert.deepEqual([benchedProject(CIRCUIT), benchedProject(FPGA), benchedProject(null)], [true, true, false]);
  assert.equal(benchText(FPGA), `its bench ${BENCH_PATH}: its Digilent Basys2 on it, the parts around it placed and wired there`);
  assert.equal(benchText(CIRCUIT), `its bench ${BENCH_PATH}, its top: a breadboard and its supply, where its circuit is assembled and tested`);
});

test('#7745 a new Circuit project\'s bench: a full breadboard and its supply, every rail on it (both halves, + and −), no warning', () => {
  const m = JSON.parse(missingBench(CIRCUIT, []).text);
  assert.deepEqual([m.name, m.parts.map((p) => [p.id, p.type, p.x, p.y]), m.wires.length], ['bench', [['P1', 'supply', -4, -4], ['BB1', 'breadboard-full', 0, 0]], 8]);
  assert.deepEqual(checkCircuit(normalizeCircuit(m)), []);
  // (each rail, left of its split and right of it: its net the supply's + (tp, bp) or − (tn, bn))
  for (const rail of ['tp', 'tn', 'bn', 'bp']) for (const col of [5, 40]) {
    const net = circuitNets(addWire(normalizeCircuit(m), { from: `BB1.${rail}${col}`, to: [100, 100], id: 'probe' }).model).nets.find((x) => x.wires.includes('probe'));
    assert.deepEqual(netSupply(net), { vcc: rail.endsWith('p'), gnd: rail.endsWith('n') }, `BB1.${rail}${col}`);
  }
});

test('a new bench checks with no warning; a board alone on a bench neither (it works on its own); two boards unwired each said', () => {
  assert.deepEqual(warnings(missingBench(CIRCUIT, []).text), []);
  for (const board of ['basys2', 'nexys2', 'icebreaker']) assert.deepEqual(warnings(missingBench({ ...FPGA, board }, []).text), [], board);
  const two = { format: 'silinx-circuit', version: 1, name: 'bench', parts: [{ id: 'F1', type: 'fpga-basys2', x: 0, y: 0 }, { id: 'F2', type: 'fpga-nexys2', x: 60, y: 0 }], wires: [] };
  assert.deepEqual(warnings(JSON.stringify(two)), ['warning: F1 (Digilent Basys2) joins nothing', 'warning: F2 (Digilent Nexys2) joins nothing']);
});

test('the bench is no module of a Circuit or an FPGA project (a multi-device project\'s is its System\'s)', () => {
  assert.equal(ownBench(CIRCUIT, BENCH_PATH), true);
  assert.equal(ownBench(FPGA, BENCH_PATH), true);
  assert.equal(ownBench(FPGA, 'src/bench.circ.json'), false);
  assert.equal(ownBench(SYSTEM, BENCH_PATH), false);
  assert.equal(ownBench(null, BENCH_PATH), false);
});

test('#7925 A3 a board given to a circuit\'s bench: placed below the breadboard, its variant the device\'s; none with a board on it already; the old Change Mode\'s helpers gone', async () => {
  const cb = missingBench(CIRCUIT, []).text;
  const up = benchWithBoard(cb, 'basys2', S3E);
  assert.deepEqual(parts(up), ['P1 supply', 'BB1 breadboard-full', 'F1 fpga-basys2 fpga']);
  const f1 = JSON.parse(up).parts[2];
  assert.deepEqual([f1.y, f1.variant], [20, '250']);
  // (a bench with a board already: nothing written)
  assert.equal(benchWithBoard(up, 'nexys2'), null);
  const B = await import('../core/project-bench.js');
  for (const n of ['benchWithoutBoards', 'benchIntoSystem']) assert.equal(n in B, false, n);
});

test('the local server: a new Circuit and FPGA project made with their bench, an example\'s copy too; a project of before given it when it opens (its version kept first), an untrusted one not; the MCP opening one', async () => {
  await P.createProject({ name: 'NewC', start: 'circuit' });
  await P.createProject({ name: 'NewF', board: 'basys2' });
  await P.createProject({ name: 'Lock', template: 'lock-circuit', start: 'circuit' });
  await P.createProject({ name: 'Blinky', template: 'blinky-fpga' });
  for (const n of ['NewC', 'NewF', 'Lock', 'Blinky']) assert.ok((await P.fileTree(n)).includes(BENCH_PATH), n);
  assert.deepEqual(parts(await P.readFile('Blinky', BENCH_PATH)), ['F1 fpga-basys2 basys2']);   // (its part named by its device's folder, #7013)
  // (a Circuit example's: its top module a chip on a full breadboard, its ports' parts around it, #7044)
  assert.deepEqual(parts(await P.readFile('Lock', BENCH_PATH)).filter((p) => /breadboard|supply|module:/.test(p)), ['P1 supply', 'BB1 breadboard-full', 'U1 module:safe safe']);
  // (a project of before: no bench till it opens, then its bench, its version 'before-migrate' kept first, holding no bench)
  await fs.rm(path.join(P.projectDir('Blinky'), BENCH_PATH));
  const { migrateOnOpen } = await import('../server/bench-migrate.js');
  assert.deepEqual(await migrateOnOpen(P, 'Blinky'), { migrated: [BENCH_PATH], removed: [], refused: null });
  assert.ok((await P.fileTree('Blinky')).includes(BENCH_PATH));
  const [v, ...more] = await V.serverVersions(P).list('Blinky');
  assert.deepEqual([v.reason, more], ['before-migrate', []]);
  const kept = (await V.serverVersions(P).read('Blinky', v.id)).files;
  assert.ok(!(BENCH_PATH in kept) && 'basys2/src/top.vhd' in kept, Object.keys(kept).join(', '));
  assert.equal(await migrateOnOpen(P, 'Blinky'), null);
  assert.equal((await V.serverVersions(P).list('Blinky')).length, 1);   // (opened again: nothing more)
  // (the MCP's tools open it the same way: its versions said by its versions tool)
  await fs.rm(path.join(P.projectDir('Lock'), BENCH_PATH));
  const opened = await call('project_info', { project: 'Lock' });
  assert.equal(opened.isError, false, opened.text);
  assert.ok((await P.fileTree('Lock')).includes(BENCH_PATH));
  const vs = await call('versions', { project: 'Lock', action: 'list' });
  assert.match(vs.text, /^1 version\(s\) of 'Lock', newest first:\n {2}1 {2}.+ {2}before a document's new format {2}\(\+\d+\)$/);   // (before-migrate, said)
  assert.deepEqual((await V.serverVersions(P).list('Lock')).map((x) => x.reason), ['before-migrate']);
  // (an imported one, untrusted: its files are its own, left as they are)
  await P.createProject({ name: 'Outside', board: 'basys2', fromOutside: true });
  assert.ok(!(await P.fileTree('Outside')).includes(BENCH_PATH));
  assert.equal(await migrateOnOpen(P, 'Outside'), null);
  // (its bench no module, no HDL made from it: the MCP's check of the project)
  const info = await call('project_info', { project: 'Lock' });
  assert.ok(!(await P.fileTree('Lock')).some((f) => /^bench\/.*\.(vhd|v)$/.test(f)));
  assert.deepEqual(info.data.tree, { kind: 'bench', node: 'bench', circuit: BENCH_PATH, children: [] });
});

test('the MCP: new_project gives its bench (data.bench); project_info its tree, the bench the top row, an FPGA project\'s board under it', async () => {
  const c = await call('new_project', { name: 'McpC', start: 'circuit' });
  assert.equal(c.isError, false, c.text);
  assert.equal(c.text, 'Empty project \'McpC\' made: no device on its bench. Add its drawings with new_source, then set_top.');
  assert.equal(c.data.bench, BENCH_PATH);
  // (its bench a full breadboard and its supply wired to its rails, #7745, checked with no warning)
  const cb = JSON.parse((await call('read_file', { project: 'McpC', path: BENCH_PATH })).text.replace(/^[^{]*/, '').replace(/[^}]*$/, ''));
  assert.deepEqual([cb.parts.map((p) => p.type), cb.wires.length], [['supply', 'breadboard-full'], 8]);
  const kc = await call('check_drawing', { project: 'McpC', file: BENCH_PATH });
  assert.deepEqual([kc.isError, /WARNING/.test(kc.text)], [false, false], kc.text);
  const f = await call('new_project', { name: 'McpF', board: 'basys2' });
  assert.match(f.text, /^Empty project 'McpF' made: basys2 \(.*\)\. Write its sources/);
  assert.equal(f.data.bench, BENCH_PATH);
  const i = await call('project_info', { project: 'McpF' });
  assert.deepEqual(i.data.tree, { kind: 'bench', node: 'bench', circuit: BENCH_PATH, children: [{ kind: 'node', node: 'basys2', label: 'Basys2 (xc3s250e-4-cp132)', children: [] }] });
  assert.match(i.text, /\n {2}tree \(the rows of the Design pane and of Simulate and Implement\):\n {4}McpF \(bench\.circ\.json\)\n {6}Basys2 \(xc3s250e-4-cp132\)\n/);
  const ic = await call('project_info', { project: 'McpC' });
  assert.match(ic.text, /\n {2}tree \(the rows of the Design pane: its bench its top, #6834\):\n {4}McpC \(bench\.circ\.json\)\n/);
  // (its Check: no warning)
  const k = await call('check_drawing', { project: 'McpF', file: BENCH_PATH });
  assert.equal(k.isError, false, k.text);
  assert.doesNotMatch(k.text, /WARNING/);
});

test('the browser edition: a new project made with its bench; one of before given it when it opens, beforeMigrate first', async () => {
  const store = browserStore(memStorage()), calls = [];
  const ops = projectOps(() => store, {}, { beforeMigrate: async (name) => { calls.push([name, Object.keys((await store.load(name)).files).includes(BENCH_PATH)]); } });
  await ops.create({ name: 'BC', template: 'empty', start: 'circuit' });
  await ops.create({ name: 'BF', template: 'empty', board: 'basys2' });
  await ops.create({ name: 'BS', template: 'empty', start: 'multi' });
  assert.ok(Object.keys((await store.load('BC')).files).includes(BENCH_PATH));
  assert.deepEqual(parts((await store.load('BF')).files[BENCH_PATH]), ['F1 fpga-basys2 basys2']);
  // (one of before the bench, format 3: its settings all its silinx.json's)
  const bf = await store.load('BF');
  await store.saveJson('BF', { ...projectFromBench(bf.json, bf.files[BENCH_PATH]), version: 3 });
  await store.removePath('BF', BENCH_PATH);
  const p = await ops.project('BF');
  assert.ok(p.fileTree.includes(BENCH_PATH), p.fileTree.join(', '));
  assert.deepEqual(calls, [['BF', false]]);   // (its version kept before, holding no bench)
  assert.deepEqual(parts((await store.load('BF', { fresh: true })).files[BENCH_PATH]), ['F1 fpga-basys2 basys2']);
  // (opened again: its device's settings then on its bench's part, format 5, #7892, that version kept too; then nothing more)
  await ops.project('BF');
  assert.equal(calls.length, 2);
  const after = await store.load('BF', { fresh: true });
  assert.ok(!('board' in after.json) && !('device' in after.json), JSON.stringify(after.json));
  assert.equal(projectFromBench(after.json, after.files[BENCH_PATH]).board, 'basys2');
  await ops.project('BF');
  assert.equal(calls.length, 2);
});

test('#6838 the bench\'s board follows the project\'s: the new one\'s part where the old one was, its label and id kept; the wires\' ends left off its pins said; none to change; a board with no part its device\'s chip, a package not known the old one taken off', async () => {
  const { benchForTarget } = await import('../core/project-bench.js');
  const NEXYS2 = { family: 'spartan3e', part: 'xc3s500e', package: 'fg320', speed: '-4' };
  const m = JSON.parse(missingBench(FPGA, []).text);
  m.parts[0] = { ...m.parts[0], x: 5, y: 2, rot: 1 };
  m.parts.push({ id: 'D1', type: 'led', x: 60, y: 5 });
  const r = benchForTarget(JSON.stringify(m), { ...FPGA, board: 'nexys2', device: NEXYS2 });
  assert.equal(r.line, `its bench ${BENCH_PATH}: its Digilent Basys2 the Digilent Nexys2 now, where it was`);
  assert.deepEqual(JSON.parse(r.text).parts.map((p) => [p.id, p.type, p.label ?? null, p.x, p.y, p.rot ?? 0]), [['F1', 'fpga-nexys2', 'fpga', 5, 2, 1], ['D1', 'led', null, 60, 5, 0]]);
  // (a wire's end on a Basys2's pin that is no Nexys2's: said)
  const { partPins } = await import('../core/circuit-parts.js');
  const theirs = new Set(partPins({ id: 'F1', type: 'fpga-nexys2', x: 0, y: 0 }).map((x) => `${x.x},${x.y}`));
  const [q] = partPins({ id: 'F1', type: 'fpga-basys2', x: 0, y: 0 }).filter((p) => !theirs.has(`${p.x},${p.y}`));
  const wired = { ...JSON.parse(missingBench(FPGA, []).text), wires: [{ id: 'w1', points: [[q.x, q.y], [q.x, q.y + 3]] }] };
  assert.equal(benchForTarget(JSON.stringify(wired), { ...FPGA, board: 'nexys2', device: NEXYS2 }).line, `WARNING: its bench ${BENCH_PATH}: its Digilent Basys2 the Digilent Nexys2 now, where it was; 1 wire end(s) no longer on one of its pins`);
  // (nothing to change: the same board; a bench that does not read)
  assert.equal(benchForTarget(missingBench(FPGA, []).text, FPGA), null);
  assert.equal(benchForTarget('x', FPGA), null);
  // (a board with no part: its device's chip in its place, #6840; a package not known either: the old one taken off, said)
  const chip = benchForTarget(missingBench(FPGA, []).text, { ...FPGA, board: 'no-such-board' });
  assert.equal(chip.line, `its bench ${BENCH_PATH}: its Digilent Basys2 the XC3S250E CP132 now, where it was`);
  assert.deepEqual(JSON.parse(chip.text).parts.map((p) => [p.id, p.type, p.label]), [['U1', 'chip:xc3s250e-cp132', 'fpga']]);
  const off = benchForTarget(missingBench(FPGA, []).text, { ...FPGA, board: null, device: { ...FPGA.device, package: 'zz9' } });
  assert.equal(off.line, `its bench ${BENCH_PATH}: its Digilent Basys2 taken off, the device XC3S250E having no part of its own`);
  assert.deepEqual(JSON.parse(off.text).parts, []);
  const bare = { format: 'silinx-circuit', version: 1, name: 'bench', parts: [{ id: 'D1', type: 'led', x: 60, y: 5 }], wires: [] };
  const placed = benchForTarget(JSON.stringify(bare), FPGA);
  assert.equal(placed.line, `its bench ${BENCH_PATH}: the Digilent Basys2 placed on it`);
  assert.deepEqual(JSON.parse(placed.text).parts.map((p) => p.id), ['D1', 'F1']);
});

test('#6838 the MCP\'s set_design_properties on another board: the bench\'s board the new one, said', async () => {
  await P.createProject({ name: 'ToNexys', board: 'basys2' });
  const r = await call('set_design_properties', { project: 'ToNexys', board: 'nexys2' });
  assert.equal(r.isError, false, r.text);
  assert.ok(r.text.split('\n').includes(`its bench ${BENCH_PATH}: its Digilent Basys2 the Digilent Nexys2 now, where it was`), r.text);
  // (its part named by its device's folder, #7013, which follows its board, #7410, #7438: nexys2/)
  assert.ok(r.text.split('\n').includes('Its device\'s folder basys2/ renamed nexys2/ with its board.'), r.text);
  assert.deepEqual(parts(await P.readFile('ToNexys', BENCH_PATH)), ['F1 fpga-nexys2 nexys2']);
  // (the same board again: nothing said, nothing written)
  const again = await call('set_design_properties', { project: 'ToNexys', board: 'nexys2' });
  assert.doesNotMatch(again.text, /its bench/);
});

test('#7925 regression: the bench a project of before gets, read without its bench, as its description said (the migration\'s reading): a Circuit example\'s a breadboard, a System\'s or a processor board\'s none', async () => {
  const { benchDevices } = await import('../core/bench-shape.js');
  const { benchOfNone } = await import('../core/project-bench.js');
  const ROOT = path.join(import.meta.dirname, '..');
  const ex = async (n) => JSON.parse(await fs.readFile(path.join(ROOT, 'examples', n, 'silinx.json'), 'utf8'));
  // (a Circuit example with no bench of its own, kind design and a device in its silinx.json: no chip, a breadboard; the
  // change read its description as one FPGA's, a chip on its bench)
  for (const n of ['lock-circuit', 'traffic-circuit']) {
    const pj = await ex(n);
    assert.deepEqual([pj.kind, !!pj.device, benchOfNone(pj)], ['design', true, true], n);
    assert.deepEqual(benchDevices(missingBench(pj, []).text), [], n);
    assert.match(benchText(pj), /a breadboard and its supply/, n);
  }
  // (a System of before, its kind's or its profile's, and a processor board's: no bench made here, theirs made otherwise)
  for (const pj of [await ex('uart-avr'), { name: 's', version: 4, profile: 'system', board: null }, await ex('blinky-arduino')]) {
    assert.deepEqual([benchedProject(pj), missingBench(pj, [])], [false, null], pj.name);
  }
  // (read with its bench's devices: the bench's, whatever its description said)
  assert.deepEqual([benchOfNone({ kind: 'design', onBench: [{ id: 'F1', kind: 'fpga', board: 'basys2', type: 'fpga-basys2' }] }), benchOfNone({ onBench: [] }), benchedProject({ kind: 'system', onBench: [] })], [false, true, true]);
  // (an FPGA project's, the default: its board's part)
  assert.deepEqual(benchDevices(missingBench(FPGA, []).text).map((d) => d.type), ['fpga-basys2']);
});
