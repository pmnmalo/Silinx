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
import { projectFromBench, benchFromProject, settingsPart, DEVICE_SETTINGS } from '../core/device-settings.js';
import { migrateProject, parseDescription } from '../core/project-json.js';
import { BENCH_PATH } from '../core/system-doc.js';
import { normalizeCircuit } from '../core/circuit.js';
import { missingBench } from '../core/project-bench.js';
import { setNodeProps } from '../core/bench-node.js';
import { PROJECT_VERSION } from '../core/doc-format.js';
import { scratchEnv } from './server-helpers.js';

const ROOT = path.join(import.meta.dirname, '..');
const KEYS = Object.keys(DEVICE_SETTINGS);
const read = (dir, f) => { try { return fs.readFileSync(path.join(dir, f), 'utf8'); } catch { return null; } };

test('#7191 every project of the repository: its settings moved onto its single device\'s part and read back, the same project; the others as they are', () => {
  const files = execFileSync('git', ['ls-files', '*silinx.json'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
  let moved = 0, kept = 0;
  for (const f of files) {
    const dir = path.join(ROOT, path.dirname(f));
    let pj;
    try { pj = migrateProject(parseDescription(read(dir, 'silinx.json'))); } catch { continue; }
    if (!pj || typeof pj !== 'object' || Array.isArray(pj)) continue;
    // (its bench, else the one it gets when it opens: core/project-bench.js missingBench)
    const bench = read(dir, BENCH_PATH) ?? missingBench(pj, pj.files.map((x) => x.path))?.text ?? null;
    const sp = benchFromProject(pj, bench);
    if (!sp) { kept++; assert.equal(projectFromBench(pj, bench), pj, f); continue; }
    moved++;
    for (const k of KEYS) assert.ok(!(k in sp.json), `${f}: ${k} out of its silinx.json`);
    const back = projectFromBench(sp.json, sp.bench ?? bench);
    // (its language and standard as read: absent, VHDL and VHDL-93)
    const norm = (p) => ({ ...p, preferredLanguage: p.preferredLanguage ?? 'vhdl', vhdlStandard: p.vhdlStandard ?? null, constraints: p.constraints ?? null });
    assert.deepEqual(norm(back), norm(pj), f);
    // (the bench's part through the circuit's normal form: its settings kept)
    const part = settingsPart(normalizeCircuit(JSON.parse(sp.bench ?? bench)));
    assert.equal(part.module ?? '', pj.top ?? '', f);
  }
  assert.ok(moved >= 12, `${moved} single devices`);
  assert.ok(kept >= 30, `${kept} others`);
});

test('#7191 benchFromProject: a description with no top leaves its part\'s; the same settings, no bench written; a change, its part\'s only', () => {
  const bench = `${JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', parts: [{ id: 'F1', type: 'fpga-basys2', x: 0, y: 0, label: 'basys2', module: 'top', constraints: 'c.ucf', lang: 'vhdl', vhdlStandard: '2008' }, { id: 'R1', type: 'resistor', x: 9, y: 9 }], wires: [] }, null, 2)}\n`;
  const pj = { version: 3, profile: 'fpga', board: 'basys2', files: [] };
  assert.deepEqual(projectFromBench(pj, bench), { ...pj, top: 'top', constraints: 'c.ucf', preferredLanguage: 'vhdl', vhdlStandard: '2008' });
  assert.deepEqual(benchFromProject(pj, bench), { json: pj, bench: null }, 'no top: the part\'s left');
  assert.deepEqual(benchFromProject({ ...pj, top: 'top', constraints: 'c.ucf', vhdlStandard: '2008' }, bench), { json: pj, bench: null }, 'the same: not written');
  const r = benchFromProject({ ...pj, top: 'other', constraints: 'c.ucf', preferredLanguage: 'verilog' }, bench);
  const m = JSON.parse(r.bench);
  assert.deepEqual(m.parts[0], { id: 'F1', type: 'fpga-basys2', x: 0, y: 0, label: 'basys2', module: 'other', constraints: 'c.ucf', lang: 'verilog' }, 'VHDL-93: no standard');
  assert.deepEqual(m.parts[1], { id: 'R1', type: 'resistor', x: 9, y: 9 });
  // (a System's, a processor board's, a bench with two boards, none: in silinx.json)
  assert.equal(benchFromProject({ ...pj, profile: 'system', top: 'x' }, bench), null);
  assert.equal(benchFromProject({ ...pj, board: 'arduino-uno', profile: 'embedded', top: '' }, bench), null);
  const two = JSON.stringify({ parts: [...JSON.parse(bench).parts, { id: 'F2', type: 'fpga-basys2', x: 30, y: 0 }], wires: [] });
  assert.equal(benchFromProject({ ...pj, top: 'x' }, two), null);
  assert.equal(benchFromProject({ ...pj, top: 'x' }, null), null);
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
  assert.equal((await call('project_info', { project: 'Old' })).text, info0.text);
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
