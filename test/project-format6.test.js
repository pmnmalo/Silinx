// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Format 6 of the project's description (#7925, the project what its bench holds): silinx.json without its top, profile,
// board and device, read from its bench (core/device-settings.js). A project of format 5 of every shape (no device, a lone
// FPGA, a lone processor board, a Zynq with its PS, several devices) opened (core/project-open.js): its version kept first,
// its bench written before its description, read back the same project; one whose description says otherwise than its bench,
// the bench's kept and said; a write that fails, its bench put back, an ERROR line. The local server: what the project is
// follows its bench both ways, a device taken off a multi-device project's bench making it a single device again (its
// folder as it was), the last one a circuit.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { openMigration } from '../core/project-open.js';
import { benchFromProject, projectFromBench } from '../core/device-settings.js';
import { migrateProject } from '../core/project-json.js';
import { BENCH_PATH } from '../core/bench-doc.js';
import { DEFAULT_DEVICE } from '../core/project-defaults.js';
import { devicesOnBench, noDevice, oneDevice, systemOnBench } from '../core/project-devices.js';
import { withBenchDevices } from '../core/bench-shape.js';
import { normalizeCircuit } from '../core/circuit.js';
import { scratchEnv } from './server-helpers.js';

// an in-memory project of format 5 (`stored` its silinx.json as stored, `bench` its bench's model): its io, as the stores'
// (the project read as they read it: migrated, its bench's), what was done in order (`log`)
function memIo(name, stored, bench, { failProject = false } = {}) {
  const log = [], files = { [BENCH_PATH]: `${JSON.stringify(bench, null, 2)}\n` };
  const io = {
    name, project: projectFromBench(migrateProject(stored), files[BENCH_PATH]), files: Object.keys(files),
    read: async (f) => files[f], older: async () => true, version: async () => stored.version,
    keepVersion: async () => { log.push('version'); },
    writeProject: async (j, o) => {
      if (failProject) throw new Error('silinx.json: no space left on the device');
      log.push(`silinx.json${o?.kept ? ' (kept)' : ''}`);
      const { onBench, ...d } = j;   // eslint-disable-line no-unused-vars (read, never written: core/project-defaults.js
      // projectJsonText; asked by its writer, as the stores')
      const sp = benchFromProject(j, files[BENCH_PATH]);
      if (sp?.bench) files[BENCH_PATH] = sp.bench;
      io.saved = JSON.parse(JSON.stringify(sp ? sp.json : d));
    },
    writeFile: async (f, t) => { log.push(`write ${f}`); files[f] = t; },
  };
  return { io, log, files };
}
const V5 = (more) => ({ name: 'P', version: 5, simTop: '', files: [], stimuli: {}, impl: { optMode: 'Speed', optLevel: 1 }, ...more });
const benchOf = (...parts) => ({ format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl', parts: [{ id: 'BB1', type: 'breadboard-half', x: 0, y: 0 }, ...parts], wires: [] });
const SIX = 'Project "P": its description in format 6, what it is (its top, profile, board and device) read from its bench, bench.circ.json, its version before kept.';
const N2 = { family: 'spartan3e', part: 'xc3s500e', package: 'fg320', speed: '-4' };
// (the project as it is read, without its bench's devices)
// what a project read is, its bench asked (#7925 A3, no mode): a circuit, a single device (a processor board's too) or
// several devices
const startOf = (pj) => (noDevice(pj) ? 'circuit' : oneDevice(pj) ? 'single' : 'multi');
const readBack = (json, bench) => { const { onBench, ...p } = projectFromBench(json, bench); return p; };
// a description of format 5 as format 6 reads it back: no profile (its bench says what it is)
const described = (stored) => { const { profile, ...p } = migrateProject(stored); return p; };   // eslint-disable-line no-unused-vars
// what it is, read with its bench's devices
const readStart = (json, bench) => startOf(projectFromBench(json, bench));

test('#7925 format 5 with no device on its bench: its top on its bench, its description without what it is; read back the same', async () => {
  const stored = V5({ profile: 'logic', device: { ...DEFAULT_DEVICE }, board: null, top: 'gates', constraints: null, preferredLanguage: 'verilog' });
  const { io, log, files } = memIo('P', stored, benchOf());
  assert.deepEqual(await openMigration(io), { migrated: [], removed: [], refused: null, moved: SIX });
  // (its version first, its bench before its description)
  assert.deepEqual(log, ['version', `write ${BENCH_PATH}`, 'silinx.json (kept)']);
  assert.deepEqual(Object.keys(io.saved).sort(), ['constraints', 'files', 'impl', 'name', 'preferredLanguage', 'simTop', 'stimuli', 'version']);
  const m = JSON.parse(files[BENCH_PATH]);
  assert.equal(m.module, 'gates');
  assert.equal(normalizeCircuit(m).module, 'gates', 'kept by the circuit\'s normal form');
  const back = readBack(io.saved, files[BENCH_PATH]);
  assert.deepEqual(back, described(stored));
  assert.equal(readStart(io.saved, files[BENCH_PATH]), 'circuit');
});

test('#7925 format 5 with one FPGA: its profile out of its description, its part as it was; read back the same', async () => {
  const part = { id: 'F1', type: 'fpga-nexys2', x: 0, y: 40, label: 'nexys2', variant: '500', module: 'top', constraints: 'nexys2/top.ucf', lang: 'vhdl' };
  const stored = V5({ profile: 'fpga' });
  const { io, log, files } = memIo('P', stored, benchOf(part));
  const was = files[BENCH_PATH];
  assert.deepEqual(await openMigration(io), { migrated: [], removed: [], refused: null, moved: SIX });
  assert.deepEqual(log, ['version', 'silinx.json (kept)']);
  assert.equal(files[BENCH_PATH], was, 'its bench as it was');
  assert.equal('profile' in io.saved, false);
  assert.deepEqual(readBack(io.saved, files[BENCH_PATH]), { ...described(stored), board: 'nexys2', device: N2, top: 'top', constraints: 'nexys2/top.ucf', preferredLanguage: 'vhdl' });
});

test('#7925 format 5 with one processor board: its board, device, profile and top out of its description; read back a single device of that board', async () => {
  const stored = V5({ profile: 'embedded', device: { ...DEFAULT_DEVICE }, board: 'arduino-uno', top: '', constraints: null, vhdlStandard: '2008' });
  const { io, log, files } = memIo('P', stored, benchOf({ id: 'A1', type: 'arduino-uno', x: 0, y: 40, label: 'uno', firmware: 'uno/build/main.hex' }));
  assert.deepEqual(await openMigration(io), { migrated: [], removed: [], refused: null, moved: SIX });
  assert.deepEqual(log, ['version', 'silinx.json (kept)']);
  assert.deepEqual(Object.keys(io.saved).sort(), ['constraints', 'files', 'impl', 'name', 'simTop', 'stimuli', 'version', 'vhdlStandard']);
  const back = readBack(io.saved, files[BENCH_PATH]);
  // (a single device of that board, its machinery a System's, #5874)
  assert.deepEqual(back, described(stored));
  assert.deepEqual([readStart(io.saved, files[BENCH_PATH]), systemOnBench(projectFromBench(io.saved, files[BENCH_PATH])), JSON.parse(files[BENCH_PATH]).parts[1].firmware], ['single', true, 'uno/build/main.hex']);
});

test('#7925 format 5 with a Zynq and its PS: its PS on its part as it was, its profile out; read back the same', async () => {
  const part = { id: 'F1', type: 'fpga-zybo-z7', x: 0, y: 40, label: 'zybo_z7', module: 'top', constraints: 'zybo_z7/top.xdc', ps: 'zybo_z7/ps/main.c', psClocks: { cpu: 2, fclk0: 10 } };
  const stored = V5({ profile: 'fpga', preferredLanguage: 'vhdl' });
  const { io, files } = memIo('P', stored, benchOf(part));
  assert.deepEqual((await openMigration(io)).moved, SIX);
  const back = readBack(io.saved, files[BENCH_PATH]);
  assert.deepEqual([back.profile, back.board, back.device.part, back.top, back.ps, back.psClocks], [undefined, 'zybo-z7', 'xc7z020', 'top', 'zybo_z7/ps/main.c', { cpu: 2, fclk0: 10 }]);
  // (its description's language on its part, as format 3 moves it)
  assert.deepEqual(JSON.parse(files[BENCH_PATH]).parts[1], { ...part, lang: 'vhdl' });
});

test('#7925 format 5 with several devices: what it is out of its description, its language and standard its own; read back a multi-device project', async () => {
  const stored = V5({ profile: 'system', device: { ...DEFAULT_DEVICE }, board: null, top: '', constraints: null, preferredLanguage: 'verilog' });
  const bench = benchOf({ id: 'F1', type: 'fpga-basys2', x: 0, y: 40, label: 'fpga', module: 'top' }, { id: 'A1', type: 'arduino-uno', x: 80, y: 40, label: 'uno' });
  const { io, log, files } = memIo('P', stored, bench);
  assert.deepEqual((await openMigration(io)).moved, SIX);
  assert.deepEqual(log, ['version', 'silinx.json (kept)']);
  assert.deepEqual(Object.keys(io.saved).sort(), ['constraints', 'files', 'impl', 'name', 'preferredLanguage', 'simTop', 'stimuli', 'version']);
  const back = readBack(io.saved, files[BENCH_PATH]);
  assert.deepEqual(back, described(stored));
  assert.equal(readStart(io.saved, files[BENCH_PATH]), 'multi');
});

test('#7925 a description that says otherwise than its bench: the bench\'s kept, what was dropped said', async () => {
  // (a System's description whose bench holds one Nexys2: a single device, its part's settings, its board and device)
  const nexys = { id: 'F1', type: 'fpga-nexys2', x: 0, y: 40, label: 'nexys2', variant: '500', module: 'top', constraints: 'nexys2/top.ucf' };
  const sys = memIo('P', V5({ profile: 'system', device: { ...DEFAULT_DEVICE }, board: 'basys2', top: '', constraints: null }), benchOf(nexys));
  assert.deepEqual((await openMigration(sys.io)).moved.split('\n'), [SIX,
    'WARNING: Project "P": its silinx.json said profile system, board basys2, device XC3S250E-CP132, which its bench, bench.circ.json, does not hold: what it holds kept (one FPGA, nexys2).']);
  const one = readBack(sys.io.saved, sys.files[BENCH_PATH]);
  assert.deepEqual([startOf(projectFromBench(sys.io.saved, sys.files[BENCH_PATH])), one.board, one.device, one.top, one.constraints], ['single', 'nexys2', N2, 'top', 'nexys2/top.ucf']);
  assert.deepEqual(JSON.parse(sys.files[BENCH_PATH]).parts[1], nexys, 'its part as it was');
  // (a single device's description whose device was taken off: a circuit, its top and constraints none)
  const off = memIo('P', V5({ profile: 'fpga', device: N2, board: 'nexys2', top: 'top', constraints: 'nexys2/top.ucf' }), benchOf());
  assert.deepEqual((await openMigration(off.io)).moved.split('\n'), [SIX,
    'WARNING: Project "P": its silinx.json said profile fpga, board nexys2, device XC3S500E-FG320, top top, constraints nexys2/top.ucf, which its bench, bench.circ.json, does not hold: what it holds kept (no device).']);
  const c = readBack(off.io.saved, off.files[BENCH_PATH]);
  assert.deepEqual([c.board, c.device, c.top, c.constraints, readStart(off.io.saved, off.files[BENCH_PATH])], [null, DEFAULT_DEVICE, '', null, 'circuit']);
  // (an FPGA's description whose bench holds two devices: a multi-device project)
  const two = memIo('P', V5({ profile: 'fpga', device: N2, board: 'nexys2', top: 'top', constraints: 'nexys2/top.ucf' }), benchOf(nexys, { id: 'A1', type: 'arduino-uno', x: 80, y: 40, label: 'uno' }));
  assert.deepEqual((await openMigration(two.io)).moved.split('\n'), [SIX,
    'WARNING: Project "P": its silinx.json said profile fpga, board nexys2, device XC3S500E-FG320, top top, constraints nexys2/top.ucf, which its bench, bench.circ.json, does not hold: what it holds kept (several devices).']);
  assert.equal(readStart(two.io.saved, two.files[BENCH_PATH]), 'multi');
});

test('#7925 a description that cannot be written: its bench put back as it was, an ERROR line, its version kept; opened again, written', async () => {
  const stored = V5({ profile: 'logic', device: { ...DEFAULT_DEVICE }, board: null, top: 'gates', constraints: null });
  const bench = benchOf();
  const run = memIo('P', stored, bench, { failProject: true });
  const was = run.files[BENCH_PATH];
  assert.deepEqual(await openMigration(run.io), { migrated: [], removed: [], refused: null,
    moved: 'ERROR: Project "P": its description not written in format 6 (silinx.json: no space left on the device): left as it was, its version before kept.' });
  assert.deepEqual(run.log, ['version', `write ${BENCH_PATH}`, `write ${BENCH_PATH}`]);
  assert.equal(run.files[BENCH_PATH], was, 'its bench put back');
  const again = memIo('P', stored, bench);
  assert.equal((await openMigration(again.io)).moved, SIX);
  // (of format 6: its description alone written in format 7, nothing said, #8302; of format 7: nothing)
  const six = memIo('P', { ...again.io.saved, version: 6 }, JSON.parse(again.files[BENCH_PATH]));
  assert.equal(await openMigration(six.io), null);
  assert.deepEqual(six.log, ['silinx.json (kept)']);
  const seven = memIo('P', { ...six.io.saved, version: 7 }, JSON.parse(six.files[BENCH_PATH]));
  assert.equal(await openMigration(seven.io), null);
  assert.deepEqual(seven.log, []);
});

test('#7925 #7716 a device in a circuit placed on the bench counts as the bench\'s: an FPGA on it and a Pico in its circuit read as a multi-device project, opened without a warning', async () => {
  const stored = V5({ profile: 'system', device: { ...DEFAULT_DEVICE }, board: null, top: '', constraints: null, preferredLanguage: 'vhdl' });
  const bench = benchOf({ id: 'F1', type: 'fpga-basys2', x: 0, y: 40, label: 'fpga', module: 'top' }, { id: 'U1', type: 'module:station', x: 80, y: 40 });
  const station = { format: 'silinx-circuit', version: 1, name: 'station', parts: [{ id: 'P1', type: 'pico', x: 0, y: 0, label: 'pico' }], wires: [] };
  const circuits = { 'station.circ.json': JSON.stringify(station) };
  // (its description in format 6, the bench alone: one FPGA; with its circuits: two devices)
  const { profile, board, device, top, ...six } = { ...stored, version: 6 };   // eslint-disable-line no-unused-vars
  assert.equal(startOf(projectFromBench(six, JSON.stringify(bench))), 'single');
  assert.equal(startOf(projectFromBench(six, JSON.stringify(bench), circuits)), 'multi');
  const { io, log, files } = memIo('P', stored, bench);
  io.project = projectFromBench(migrateProject(stored), files[BENCH_PATH], circuits);
  io.files.push('station.circ.json');
  const read = io.read;
  io.read = async (f) => (f === 'station.circ.json' ? circuits[f] : read(f));
  assert.deepEqual((await openMigration(io)).moved, SIX);
  assert.deepEqual(log, ['version', 'silinx.json (kept)']);
  assert.deepEqual(Object.keys(io.saved).sort(), ['constraints', 'files', 'impl', 'name', 'preferredLanguage', 'simTop', 'stimuli', 'version']);
});

test('#7925 what a bench makes of a project: no device a circuit, one FPGA, chip or processor board a single device (a processor board\'s a System\'s machinery), several or an instrument several; what does not read, its description\'s', () => {
  const on = (...parts) => withBenchDevices({}, JSON.stringify(benchOf(...parts)));
  const benches = [on(), on({ id: 'F1', type: 'fpga-basys2' }), on({ id: 'U1', type: 'chip:xc3s250e-cp132' }), on({ id: 'A1', type: 'arduino-uno' }), on({ id: 'F1', type: 'fpga-basys2' }, { id: 'F2', type: 'fpga-nexys2' }), on({ id: 'T1', type: 'terminal' })];
  assert.deepEqual(benches.map(startOf), ['circuit', 'single', 'single', 'single', 'multi', 'multi']);
  assert.deepEqual(benches.map(systemOnBench), [false, false, false, true, true, true]);
  for (const t of ['{ not json', null]) assert.equal(devicesOnBench(withBenchDevices({ profile: 'logic' }, t)), null, String(t));
});

let tmp, P, handle;
before(async () => { tmp = await scratchEnv('silinx-format6-'); P = await import('../server/projects.js'); ({ handle } = await import('../server/mcp.js')); });
after(() => tmp && fs.rm(tmp, { recursive: true, force: true }));
let rpc = 0;
const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++rpc, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, data: r.structuredContent, isError: r.isError }; };

// every file of a folder of the project (its paths and texts)
async function folder(name, dir) {
  const out = {};
  for (const f of (await P.fileTree(name)).filter((x) => x.startsWith(`${dir}/`))) out[f] = await P.readFile(name, f);
  return out;
}

test('#7925 what the project is follows its bench both ways: a second device makes it multi-device, taken off a single device again (its folder as it was), the last one off a circuit; a new project written in format 6', async () => {
  await P.createProject({ name: 'Both', template: 'traffic-fpga' });
  const file = path.join(P.projectDir('Both'), 'silinx.json');
  const disk = async () => JSON.parse(await fs.readFile(file, 'utf8'));
  const KEYS = ['top', 'profile', 'board', 'device'], d0 = await disk();
  assert.deepEqual([d0.version, ...KEYS.map((k) => k in d0)], [7, false, false, false, false]);   // (format 7, #8302)
  const one = await P.readProject('Both');
  assert.deepEqual([one.board, one.top, startOf(one)], ['basys2', 'top', 'single']);
  const info = await call('project_info', { project: 'Both' });
  assert.deepEqual([info.data.devices.length, info.data.board, info.data.top], [1, 'basys2', 'top']);
  const kept = await folder('Both', 'basys2');
  const bench = JSON.parse(await P.readFile('Both', BENCH_PATH));
  const f1 = bench.parts.find((p) => p.type === 'fpga-basys2');
  // (a second device placed: multi-device)
  await P.writeFile('Both', BENCH_PATH, JSON.stringify({ ...bench, parts: [...bench.parts, { id: 'A1', type: 'arduino-uno', x: 120, y: 0, label: 'uno' }] }, null, 2));
  const multi = await P.readProject('Both');
  assert.deepEqual([multi.board, multi.top, startOf(multi)], [null, '', 'multi']);
  const d1 = await disk();
  assert.deepEqual(KEYS.map((k) => k in d1), [false, false, false, false]);
  // (taken off: a single device again, its part's settings its own, its folder and files exactly as they were; no file moved)
  await P.writeFile('Both', BENCH_PATH, JSON.stringify(bench, null, 2));
  const back = await P.readProject('Both');
  assert.deepEqual([back.board, back.top, back.constraints, startOf(back)], ['basys2', 'top', f1.constraints, 'single']);
  assert.deepEqual(await folder('Both', 'basys2'), kept);
  assert.deepEqual(JSON.parse(await P.readFile('Both', BENCH_PATH)).parts.find((p) => p.id === f1.id), f1, 'its part as it was');
  // (the last one off: a circuit)
  await P.writeFile('Both', BENCH_PATH, JSON.stringify({ ...bench, parts: bench.parts.filter((p) => p !== f1 && p.id !== f1.id) }, null, 2));
  const none = await P.readProject('Both');
  assert.deepEqual([none.board, none.top, none.constraints, startOf(none)], [null, '', null, 'circuit']);
  assert.deepEqual(await folder('Both', 'basys2'), kept, 'its folder kept');
  const d = await disk();
  assert.deepEqual(KEYS.map((k) => k in d), [false, false, false, false]);
  assert.equal((await call('project_info', { project: 'Both' })).data.devices.length, 0);
});

test('#7925 regression: a description of before that differs from format 6\'s only by its version\'s form written in format 6 when it opens, its version as stored kept once; opened again, nothing', async () => {
  // (before, writeProject kept such a description's text as it was, #5907's: format 6's step then ran, and kept a version
  // of the project as read, at each opening, and its first save kept another)
  await P.createProject({ name: 'Old6', template: 'empty', start: 'circuit' });
  const dir = P.projectDir('Old6'), file = path.join(dir, 'silinx.json');
  const v1 = { ...JSON.parse(await fs.readFile(file, 'utf8')), version: 1, kind: 'design' };
  await fs.writeFile(file, `${JSON.stringify(v1, null, 2)}\n`);
  const { migrateOnOpen } = await import('../server/bench-migrate.js');
  const migrations = async () => {
    const ix = JSON.parse(await fs.readFile(path.join(dir, '.silinx', 'versions', 'index.json'), 'utf8').catch(() => '{"versions":[]}'));
    return Promise.all(ix.versions.filter((v) => v.reason === 'before-migrate').map(async (v) => JSON.parse(await fs.readFile(path.join(dir, '.silinx', 'versions', 'texts', v.json), 'utf8'))));
  };
  assert.equal((await migrateOnOpen(P, 'Old6'))?.moved, 'Project "Old6": its description in format 6, what it is (its top, profile, board and device) read from its bench, bench.circ.json, its version before kept.');
  const now = JSON.parse(await fs.readFile(file, 'utf8'));
  assert.deepEqual([now.version, 'kind' in now, 'profile' in now], [7, false, false]);   // (format 7 in the same opening, #8302)
  assert.deepEqual((await migrations()).map((j) => [j.version, j.kind]), [[1, 'design']], 'as stored');
  assert.equal(await migrateOnOpen(P, 'Old6'), null);
  await P.writeProject('Old6', { ...await P.readProject('Old6'), excluded: ['src/x.vhd'] });
  assert.equal((await migrations()).length, 1);
  assert.equal(startOf(await P.readProject('Old6')), 'circuit');
});

// #7892: no kind of project: a description in today's format that still says a profile or a kind (written by hand, or by
// a Silinx of before #7925) is read by its bench alone, the field ignored, and never written back
test('#7892 a description of today with a profile or a kind: ignored, what it is its bench\'s; written without it', async () => {
  const { DOCUMENTS } = await import('../core/doc-envelope.js');
  const V = DOCUMENTS.find((d) => d.type === 'project').version;
  const nexys = { id: 'F1', type: 'fpga-nexys2', x: 0, y: 40, label: 'nexys2', variant: '500', module: 'top', constraints: 'nexys2/top.ucf' };
  const uno = { id: 'A1', type: 'arduino-uno', x: 80, y: 40, label: 'uno' };
  for (const said of [{ profile: 'logic' }, { kind: 'design' }, { profile: 'system', kind: 'system' }, { profile: 'fpga' }, { kind: 'other' }]) {
    const stored = { ...V5(said), version: V };
    for (const [bench, start] of [[benchOf(), 'circuit'], [benchOf(nexys), 'single'], [benchOf(nexys, uno), 'multi']]) {
      const text = `${JSON.stringify(bench, null, 2)}\n`, pj = projectFromBench(migrateProject(stored), text);
      assert.equal(startOf(pj), start, `${JSON.stringify(said)} on ${start}`);
      const { onBench, ...j } = pj;   // eslint-disable-line no-unused-vars
      const out = benchFromProject(j, text)?.json ?? j;
      assert.deepEqual(['profile' in out, 'kind' in out], [false, false], `${JSON.stringify(said)} on ${start}: not written`);
    }
  }
});
