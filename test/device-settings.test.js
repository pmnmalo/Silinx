// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A single device's settings on its bench part (#7191, core/device-settings.js; the project's format 3): its top,
// constraints, language and VHDL standard moved from silinx.json onto its part by a write, read back into the project as
// they were. Every project of the repository (the examples, the test designs) moved and read back is the same project;
// a System's, a processor board's and a circuit's are left as they are. The local server: a project of before (format 2)
// read as before, its first save writing format 3 (its version kept first), every later read the same project; the MCP's
// project_info and simulate the same before and after; set_top writing the part; a description written with no top (a
// pull, an import) leaving the part's; the device's VHDL standard set by edit_circuit, a wrong one refused.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { projectFromBench, benchFromProject, settingsPart, leftSettings, DEVICE_SETTINGS, DEVICE_FIELDS, BENCH_FIELDS } from '../core/device-settings.js';
import { describedShape } from '../core/project-migrations.js';
import { benchDevices, benchShape } from '../core/bench-shape.js';
import { mcuBoard } from '../core/bench-doc.js';
import { migrateProject, parseDescription } from '../core/project-json.js';
import { BENCH_PATH } from '../core/bench-doc.js';
import { normalizeCircuit } from '../core/circuit.js';
import { missingBench } from '../core/project-bench.js';
import { setNodeProps } from '../core/bench-node.js';
import { PROJECT_VERSION } from '../core/doc-format.js';
import { scratchEnv } from './server-helpers.js';

const ROOT = path.join(import.meta.dirname, '..');
const KEYS = Object.keys(DEVICE_SETTINGS);
const read = (dir, f) => { try { return fs.readFileSync(path.join(dir, f), 'utf8'); } catch { return null; } };
// what a bench (its text or model) makes of a project (#7925): circuit, single (one FPGA or chip), mcu (one processor
// board), multi (several, or an instrument); null when it does not read
function shapeOfBench(b) {
  let m = b;
  if (typeof b === 'string') try { m = JSON.parse(b); } catch { return null; }
  if (!m || !Array.isArray(m.parts)) return null;
  const shape = benchShape(m), devs = benchDevices(m);
  return shape === 'single' && mcuBoard(devs[0].board) ? 'mcu' : shape;
}
// a processor board's and several devices' the same: a System's machinery (one class of project since #6906)
const sameClass = (s) => (s === 'mcu' ? 'multi' : s);

test('#7191 #7925 every project of the repository: its settings moved onto its single device\'s part, what it is out of its silinx.json (format 6), read back the same project; one whose bench holds otherwise, the bench\'s', () => {
  const files = execFileSync('git', ['ls-files', '*silinx.json'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
  let moved = 0, kept = 0, others = 0;
  const differ = [];
  for (const f of files) {
    const dir = path.join(ROOT, path.dirname(f));
    let pj;
    try { pj = migrateProject(parseDescription(read(dir, 'silinx.json'))); } catch { continue; }
    if (!pj || typeof pj !== 'object' || Array.isArray(pj)) continue;
    // (its bench, else the one it gets when it opens: core/project-bench.js missingBench)
    // (an example's of format 3 in bench/ too, moved to the root as it is copied, #7426)
    const bench = read(dir, BENCH_PATH) ?? read(dir, 'bench/bench.circ.json') ?? missingBench(pj, pj.files.map((x) => x.path))?.text ?? null;
    const sp = benchFromProject(pj, bench);
    // (its bench's devices with it, #7892: core/project-devices.js)
    if (!sp) { kept++; assert.equal(bench, null, f); const { onBench, ...read } = projectFromBench(pj, bench); assert.equal(onBench, undefined, f); assert.deepEqual(read, pj, f); continue; }
    // (what it is, its bench's: format 6, #7925)
    for (const k of BENCH_FIELDS) assert.ok(!(k in sp.json), `${f}: ${k} out of its silinx.json`);
    const back = projectFromBench(sp.json, sp.bench ?? bench);
    // (what its description says it is against its bench: a processor board's a System's, one class since #6906)
    const was = describedShape(pj), is = shapeOfBench(bench);
    if (sameClass(was) !== sameClass(is)) { differ.push(`${f.split('/').at(-2)} ${was}→${is}`); continue; }
    const single = settingsPart(JSON.parse(sp.bench ?? bench));
    if (single) { moved++; for (const k of KEYS) assert.ok(!(k in sp.json), `${f}: ${k} out of its silinx.json`); } else others++;
    // (its language and standard as read: absent, VHDL and VHDL-93)
    // (a multi-device project's or a processor board's device none of its own: the default, #7925)
    // (no profile read back: its bench says it, compared above)
    const norm = ({ onBench, profile, ...p }) => ({ ...p, ...(sameClass(was) === 'multi' ? { device: null } : {}), preferredLanguage: p.preferredLanguage ?? 'vhdl', vhdlStandard: p.vhdlStandard ?? null, constraints: p.constraints ?? null, board: p.board ?? null });   // (no board: none, #7892)
    assert.deepEqual(norm(back), norm(pj), f);
    // (the bench's part through the circuit's normal form: its settings kept; a circuit's top its bench's)
    const m = normalizeCircuit(JSON.parse(sp.bench ?? bench));
    if (single) assert.equal(settingsPart(m).module ?? '', pj.top ?? '', f);
    else if (shapeOfBench(m) === 'circuit') assert.equal(m.module ?? '', pj.top ?? '', f);
  }
  assert.ok(moved >= 12, `${moved} single devices`);
  assert.ok(others >= 60, `${others} others`);
  assert.equal(kept, 0, 'every one has a bench, or gets one as it opens');
  // (a System example whose bench holds one FPGA: a single device, its bench's)
  assert.deepEqual(differ, ['adc-pmod multi→single', 'adc-xadc multi→single', 'gpio-zynq multi→single']);
});

test('#7191 benchFromProject: a description with no top leaves its part\'s; the same settings, no bench written; a change, its part\'s only', () => {
  const bench = `${JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', parts: [{ id: 'F1', type: 'fpga-basys2', x: 0, y: 0, label: 'basys2', module: 'top', constraints: 'c.ucf', lang: 'vhdl', vhdlStandard: '2008' }, { id: 'R1', type: 'resistor', x: 9, y: 9 }], wires: [] }, null, 2)}\n`;
  const pj = { version: 3, profile: 'fpga', board: 'basys2', files: [] };
  assert.deepEqual(projectFromBench(pj, bench), { ...pj, top: 'top', constraints: 'c.ucf', preferredLanguage: 'vhdl', vhdlStandard: '2008', device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }, onBench: [{ id: 'F1', kind: 'fpga', board: 'basys2', type: 'fpga-basys2' }] });   // (its device its board's, format 5, #7892)
  // (its board the part's: out of silinx.json too, format 5, #7892; its profile its bench's, format 6, #7925)
  const { board, profile, ...json } = pj;
  assert.equal(profile, 'fpga');
  assert.equal(board, 'basys2');
  assert.deepEqual(benchFromProject(pj, bench), { json, bench: null }, 'no top: the part\'s left');
  assert.deepEqual(benchFromProject({ ...pj, top: 'top', constraints: 'c.ucf', vhdlStandard: '2008' }, bench), { json, bench: null }, 'the same: not written');
  const r = benchFromProject({ ...pj, top: 'other', constraints: 'c.ucf', preferredLanguage: 'verilog' }, bench);
  const m = JSON.parse(r.bench);
  assert.deepEqual(m.parts[0], { id: 'F1', type: 'fpga-basys2', x: 0, y: 0, label: 'basys2', module: 'other', constraints: 'c.ucf', lang: 'verilog' }, 'VHDL-93: no standard');
  assert.deepEqual(m.parts[1], { id: 'R1', type: 'resistor', x: 9, y: 9 });
  // (a System's or a processor board's description whose bench holds one FPGA itself (its other devices in its circuits,
  // #7716): a multi-device project's, its board, device and top none, the rest kept, format 6, #7925; a bench with two
  // boards the same; no bench: as it is)
  assert.deepEqual(benchFromProject({ ...pj, profile: 'system', top: 'x', constraints: null }, bench), { json: { version: 3, files: [], constraints: null }, bench: null });
  assert.deepEqual(benchFromProject({ ...pj, board: 'arduino-uno', profile: 'embedded', top: '' }, bench), { json: { version: 3, files: [] }, bench: null });
  const two = JSON.stringify({ parts: [...JSON.parse(bench).parts, { id: 'F2', type: 'fpga-basys2', x: 30, y: 0 }], wires: [] });
  assert.deepEqual(benchFromProject({ ...pj, top: 'x' }, two), { json: { version: 3, files: [] }, bench: null });
  assert.deepEqual(benchFromProject({ ...pj, profile: 'system', top: '' }, two), { json: { version: 3, files: [] }, bench: null });
  assert.equal(benchFromProject({ ...pj, top: 'x' }, null), null);
});

test('#7892 format 5: a single device\'s board and device on its part (its speed grade when not its first), its PS\'s too; read back the same', () => {
  assert.deepEqual(DEVICE_FIELDS, ['board', 'device', 'ps', 'psClocks', 'capture']);
  const benchOf = (part) => JSON.stringify({ name: 'bench', parts: [part], wires: [] });
  const N2 = { family: 'spartan3e', part: 'xc3s500e', package: 'fg320', speed: '-4' };
  const pj = { version: 4, profile: 'fpga', board: 'nexys2', device: N2, top: 'top', constraints: 'c.ucf', files: [] };
  const bench = benchOf({ id: 'F1', type: 'fpga-nexys2', x: 0, y: 0, label: 'nexys2', variant: '500' });
  const r = benchFromProject(pj, bench);
  assert.deepEqual(Object.keys(r.json).sort(), ['files', 'version']);
  const part = JSON.parse(r.bench).parts[0];
  assert.equal('speed' in part, false, 'its first speed grade: none written');
  const { onBench, ...back } = projectFromBench(r.json, r.bench);
  // (its profile out of its silinx.json, format 6: none read back, its bench says it, #7925 A3)
  const { profile, ...described } = pj;
  assert.equal(profile, 'fpga');
  assert.deepEqual([back, onBench], [{ ...described, preferredLanguage: 'vhdl' }, [{ id: 'F1', kind: 'fpga', board: 'nexys2', type: 'fpga-nexys2' }]]);
  // (another speed grade: its part's `speed`)
  const fast = benchFromProject({ ...pj, device: { ...N2, speed: '-5' } }, bench);
  assert.equal(JSON.parse(fast.bench).parts[0].speed, '-5');
  assert.deepEqual(projectFromBench(fast.json, fast.bench).device, { ...N2, speed: '-5' });
  // (a board or a device not its part's yet, Design Properties' save before its bench's: kept in silinx.json, read first)
  const other = benchFromProject({ ...pj, board: 'basys2', device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' } }, bench);
  assert.deepEqual([other.json.board, other.json.device.part], ['basys2', 'xc3s250e']);
  assert.deepEqual([projectFromBench(other.json, other.bench ?? bench).board, projectFromBench(other.json, other.bench ?? bench).device.part], ['basys2', 'xc3s250e']);
  // (a device's own chip: no board)
  const chip = benchOf({ id: 'U1', type: 'chip:xc3s250e-cp132', x: 0, y: 0, label: 'fpga' });
  const c = benchFromProject({ ...pj, board: null, device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' } }, chip);
  assert.deepEqual([('board' in c.json), ('device' in c.json)], [false, false]);
  assert.deepEqual([projectFromBench(c.json, c.bench ?? chip).board, projectFromBench(c.json, c.bench ?? chip).device], [null, { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }]);
  // (a Zynq board's PS: its program and clocks on its part)
  const z = benchOf({ id: 'F1', type: 'fpga-zybo-z7', x: 0, y: 0, label: 'zybo' });
  const zpj = projectFromBench({ version: 4, profile: 'fpga', top: 'top', files: [] }, z);
  const zr = benchFromProject({ ...zpj, ps: 'zybo/ps/main.c', psClocks: { cpu: 2, fclk0: 10 } }, z);
  assert.deepEqual([JSON.parse(zr.bench).parts[0].ps, JSON.parse(zr.bench).parts[0].psClocks, 'ps' in zr.json, 'psClocks' in zr.json], ['zybo/ps/main.c', { cpu: 2, fclk0: 10 }, false, false]);
  assert.deepEqual([projectFromBench(zr.json, zr.bench).ps, projectFromBench(zr.json, zr.bench).psClocks], ['zybo/ps/main.c', { cpu: 2, fclk0: 10 }]);
  // (its part gone: its language and standard its silinx.json's again; its top and constraints none, its board and device
  // its bench's, format 6, #7925)
  const read = projectFromBench(r.json, r.bench);
  assert.deepEqual(leftSettings(r.bench, JSON.stringify({ name: 'bench', parts: [], wires: [] }), read), { top: '', constraints: null, preferredLanguage: 'vhdl' });
});

test('#9757 a bench\'s last instrument taken off: its FPGA\'s settings its part\'s still, whatever leftSettings leaves out', () => {
  const part = { id: 'F1', type: 'fpga-zybo-z7', x: 0, y: 0, label: 'zybo', module: 'counter', constraints: 'zybo/counter.xdc', lang: 'vhdl', vhdlStandard: '2008', ps: 'zybo/ps/main.c' };
  const benchOf = (...parts) => JSON.stringify({ name: 'bench', parts, wires: [] });
  const several = benchOf(part, { id: 'T1', type: 'terminal', x: 0, y: 0, label: 'term' }), one = benchOf(part);
  const { onBench, ...pj } = projectFromBench({ version: 7, files: [] }, several), left = leftSettings(several, one, pj);
  assert.ok('top' in left && left.top === undefined);
  const r = benchFromProject({ ...pj, ...left }, one);
  assert.deepEqual(JSON.parse(r.bench ?? one).parts, [part]);
  assert.deepEqual([projectFromBench(r.json, r.bench ?? one).top, projectFromBench(r.json, r.bench ?? one).constraints], ['counter', 'zybo/counter.xdc']);
});

test('#7191 the device\'s VHDL standard: its part\'s setting (setNodeProps, edit_circuit\'s), 93 none, another refused', () => {
  const m = normalizeCircuit({ parts: [{ id: 'F1', type: 'fpga-basys2', x: 0, y: 0, label: 'basys2', vhdlStandard: '2008' }], wires: [] });
  assert.equal(m.parts[0].vhdlStandard, '2008', 'kept by the normal form');
  assert.equal(setNodeProps(m, 'F1', { vhdlStandard: '93' }).model.parts[0].vhdlStandard, undefined);
  assert.equal(setNodeProps(m, 'F1', { vhdlStandard: '2008' }).model.parts[0].vhdlStandard, '2008');
  assert.equal(setNodeProps(m, 'F1', { vhdlStandard: '2009' }).error, "basys2: vhdlStandard: '93' or '2008', not '2009'");
});

let tmp, P, V, handle;
before(async () => { tmp = await scratchEnv('silinx-device-settings-'); P = await import('../server/projects.js'); V = await import('../server/versions.js'); ({ handle } = await import('../server/mcp.js')); });
after(() => tmp && fsp.rm(tmp, { recursive: true, force: true }));
let rpc = 0;
const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++rpc, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, data: r.structuredContent, isError: r.isError }; };

test('#7191 the local server: a project of before read as before; its first save format 3, its version kept first; the MCP\'s view and simulation the same; set_top on its part', async () => {
  await P.createProject({ name: 'Old', template: 'traffic-fpga' });
  await P.trustProject('Old');
  // (a project of before: its silinx.json format 2, its settings in it)
  const file = path.join(P.projectDir('Old'), 'silinx.json');
  const was = await P.readProject('Old');
  const v2 = { ...JSON.parse(await fsp.readFile(file, 'utf8')), version: 2, top: was.top, constraints: was.constraints, preferredLanguage: was.preferredLanguage ?? 'vhdl' };
  await fsp.writeFile(file, `${JSON.stringify(v2, null, 2)}\n`);
  const info0 = await call('project_info', { project: 'Old' }), sim0 = await call('simulate', { project: 'Old' });
  assert.equal(info0.isError, false, info0.text);
  // (its first save)
  await P.updateProject('Old', (p) => ({ ...p, excluded: ['x.txt'] }));
  const disk = JSON.parse(await fsp.readFile(file, 'utf8'));
  assert.equal(disk.version, PROJECT_VERSION);
  for (const k of KEYS) assert.ok(!(k in disk), `${k} out of its silinx.json`);
  const part = JSON.parse(await P.readFile('Old', BENCH_PATH)).parts.find((p) => p.type === 'fpga-basys2');
  assert.deepEqual([part.module, part.constraints, part.lang], [was.top, was.constraints, was.preferredLanguage ?? 'vhdl']);
  assert.deepEqual((await V.serverVersions(P).list('Old')).map((v) => v.reason), ['before-migrate']);
  // (read back: the same project; the MCP's view and simulation the same)
  const now = await P.readProject('Old');
  for (const k of ['top', 'constraints', 'simTop', 'board', 'device', 'files']) assert.deepEqual(now[k], was[k], k);
  await P.updateProject('Old', (p) => ({ ...p, excluded: [] }));
  // (its test bench simulated above: its row says how it ended, #11307)
  assert.equal((await call('project_info', { project: 'Old' })).text, info0.text.replace('tb_traffic : top (test bench)', '$& [done]'));
  assert.equal((await call('simulate', { project: 'Old' })).text, sim0.text);
  assert.equal((await P.listProjects()).find((p) => p.name === 'Old').top, was.top);
  // (set_top: on its part; a description written with no top, a pull's: its part's left)
  const r = await call('set_top', { project: 'Old', top: 'timer' });
  assert.equal(r.isError, false, r.text);
  assert.equal(JSON.parse(await P.readFile('Old', BENCH_PATH)).parts.find((p) => p.type === 'fpga-basys2').module, 'timer');
  assert.ok(!('top' in JSON.parse(await fsp.readFile(file, 'utf8'))));
  await P.writeProject('Old', { ...JSON.parse(await fsp.readFile(file, 'utf8')), simTop: '' });
  assert.equal((await P.readProject('Old')).top, 'timer', 'a description with no top: its part\'s kept');
});

test('#7191 the MCP: edit_circuit sets the device\'s VHDL standard; project_info reads it', async () => {
  await P.createProject({ name: 'Std', board: 'basys2' });
  await P.trustProject('Std');
  const id = JSON.parse(await P.readFile('Std', BENCH_PATH)).parts.find((p) => p.type === 'fpga-basys2').id;
  const ok = await call('edit_circuit', { project: 'Std', path: BENCH_PATH, operations: [{ op: 'set', id, vhdlStandard: '2008' }] });
  assert.equal(ok.isError, false, ok.text);
  assert.equal((await P.readProject('Std')).vhdlStandard, '2008');
  const bad = await call('edit_circuit', { project: 'Std', path: BENCH_PATH, operations: [{ op: 'set', id, vhdlStandard: '2009' }] });
  assert.equal(bad.isError, true);
  assert.match(bad.text, /vhdlStandard: '93' or '2008', not '2009'/);
});

test('#7925 A3 #7716 a device in a circuit placed on the bench counts: its lone top-level FPGA no single device, its top not read from its part (fails on a bench read unflattened)', () => {
  const circ = (name, parts) => JSON.stringify({ format: 'silinx-circuit', version: 1, name, parts, wires: [] });
  const bench = circ('bench', [{ id: 'F1', type: 'fpga-basys2', x: 0, y: 0, label: 'fpga', module: 'uart', constraints: 'fpga/uart.ucf' }, { id: 'U1', type: 'module:station', x: 0, y: 0 }]);
  const pj = projectFromBench({ name: 'sp', version: 6 }, bench, { 'station.circ.json': circ('station', [{ id: 'M1', type: 'pico', x: 0, y: 0, label: 'pico' }]) });
  assert.deepEqual([pj.top, pj.board, pj.constraints, pj.onBench.map((d) => d.kind)], ['', null, undefined, ['fpga', 'mcu']]);
});
