// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// A device's build follows it when it is renamed and goes with it when it is removed (#11296): what a bench written does to
// the devices' names (core/bench-device-moves.js), the builds in the local server (server/device-builds.js, by the MCP's
// tools) and in the browser edition (web/js/api-local-moves.js). Before, build/nodes/<name>/ stayed under the old name: the
// renamed device was not built, and another one that took the name had its reports and its bitstream.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mcpTools } from './mcp-tools.js';
import { scratchEnv } from './server-helpers.js';
import { memStorage } from './fixtures/mem-storage.js';
import { fakeDirectory } from './fixtures/fs-access-fake.js';
import { busyProblem, deviceMoves, movedByName, notMoved } from '../core/bench-device-moves.js';
import { linkedFolderMessage } from '../core/build-folder.js';

const tmp = await scratchEnv('silinx-build-follows-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const { ok, call } = mcpTools(handle);
const P = await import('../server/projects.js');
const { readBuildPlan } = await import('../server/bench-plan.js');
const { nodeReports } = await import('../server/bench-implement.js');
const BENCH = 'bench.circ.json', BOARD = 'fpga-icebreaker';
const part = (id, label, type = BOARD) => ({ id, type, x: 0, y: 0, label });
const bench = (...parts) => JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', lang: 'verilog', parts, wires: [] });

test('what a bench written does to its devices\' names: renamed, swapped, removed, placed, made again', () => {
  const moves = (a, b) => deviceMoves(bench(...a), bench(...b)), d1 = part('A', 'd1'), d2 = part('B', 'd2');
  assert.equal(moves([d1, d2], [d2, d1]), null);
  assert.equal(moves([d1], [{ ...d1, x: 40, module: 'top' }]), null);
  assert.deepEqual(moves([d1, d2], [part('A', 'x'), d2]), { renames: [{ from: 'd1', to: 'x' }], removed: [], drop: [] });
  assert.deepEqual(moves([d1, d2], [part('A', 'x'), part('B', 'd1')]), { renames: [{ from: 'd1', to: 'x' }, { from: 'd2', to: 'd1' }], removed: [], drop: [] });
  assert.deepEqual(moves([d1, d2], [part('A', 'd2'), part('B', 'd1')]), { renames: [{ from: 'd1', to: 'd2' }, { from: 'd2', to: 'd1' }], removed: [], drop: [] });
  assert.deepEqual(moves([d1, d2], [d2]), { renames: [], removed: ['d1'], drop: ['d1'] });
  assert.deepEqual(moves([d1, d2], [part('B', 'd1')]), { renames: [{ from: 'd2', to: 'd1' }], removed: ['d1'], drop: ['d1'] });
  // (placed: what one of before left under its name goes)
  assert.deepEqual(moves([d1], [d1, part('C', 'd3')]), { renames: [], removed: [], drop: ['d3'] });
  // (the same device made again with another part id; another board of its name is another device)
  assert.deepEqual(moves([d1], [part('Z', 'd1')]), { renames: [], removed: [], drop: [], remade: [{ name: 'd1', from: 'A', to: 'Z' }] });
  assert.deepEqual(moves([d1], [part('Z', 'd1', 'fpga-basys2')]), { renames: [], removed: ['d1'], drop: ['d1'] });
  // (a part that is no device; no bench of before; one that cannot be read)
  assert.equal(moves([d1, part('L', 'led', 'led')], [d1, part('L', 'lamp', 'led')]), null);
  for (const [a, b] of [[null, bench(d1)], ['{', bench(d1)], [bench(d1), '{'], ['{}', bench(d1)]]) assert.equal(deviceMoves(a, b), null);
  assert.deepEqual(movedByName({ d1: 1, d2: 2, k: 3 }, { renames: [{ from: 'd1', to: 'd2' }, { from: 'd2', to: 'd1' }], drop: [] }), { k: 3, d2: 1, d1: 2 });
  assert.deepEqual(movedByName({ d1: 1, d2: 2 }, { renames: [{ from: 'd2', to: 'd1' }], drop: ['d1'] }), { d1: 2 });
});

const states = async project => Object.fromEntries((await readBuildPlan(project)).nodes.map(n => [n.id, n.state]));
const dir = (project, ...p) => path.join(process.env.SILINX_WORKSPACE, project, 'build', 'nodes', ...p);
const edit = (project, ...operations) => ok('edit_circuit', { project, path: BENCH, operations });
const bit = (project, id) => fs.readFileSync(dir(project, id, 'build', 'top.bin'));

test('two boards built, renamed so that one takes the other\'s name, undone by a version, removed: each build its own device\'s', { timeout: 600000 }, async () => {
  const project = 'pair';
  await ok('new_project', { name: project, start: 'multi' });
  await edit(project, ...['d1', 'd2'].map((label, i) => ({ op: 'add', type: BOARD, at: [i * 300, 0], label })));
  for (const [node, op] of [['d1', '&'], ['d2', '|']]) {
    await ok('write_file', { project, path: `${node}/src/top.v`, text: `module top(input a, input b, output y);\n  assign y = a ${op} b;\nendmodule\n` });
    await ok('set_top', { project, node, top: 'top' });
    await ok('pin_planning', { project, node, pins: { a: '20', b: '19', y: '11' } });
  }
  const built = await ok('run_process', { project, process: 'build', log_lines: 1000 });
  assert.deepEqual(built.text.match(/(WARNING|ERROR).*/g), null);
  assert.deepEqual(await states(project), { d1: 'up to date', d2: 'up to date' });
  const and = bit(project, 'd1'), or = bit(project, 'd2');
  assert.notDeepEqual(and, or);
  const kept = await ok('versions', { project, action: 'save', name: 'both' });

  const parts = JSON.parse(await P.readFile(project, BENCH)).parts, id = label => parts.find(p => p.label === label).id;
  await edit(project, { op: 'set', id: id('d1'), label: 'x' });
  await edit(project, { op: 'set', id: id('d2'), label: 'd1' });
  assert.deepEqual(fs.readdirSync(dir(project)).sort(), ['d1', 'x']);
  assert.deepEqual([bit(project, 'x'), bit(project, 'd1')], [and, or]);
  assert.deepEqual(await states(project), { x: 'up to date', d1: 'up to date' });
  for (const n of ['x', 'd1']) assert.equal((await nodeReports(project, n)).summary.bitstream, true, n);

  const version = kept.data.version.id;
  await ok('versions', { project, action: 'restore', version });
  assert.deepEqual([bit(project, 'd1'), bit(project, 'd2')], [and, or]);
  assert.deepEqual(await states(project), { d1: 'up to date', d2: 'up to date' });

  // (removed: its build gone, not back with an Undo, nor for the device that takes its name: to be built again)
  await edit(project, { op: 'delete', id: id('d1') });
  assert.deepEqual(fs.readdirSync(dir(project)), ['d2']);
  await edit(project, { op: 'add', type: BOARD, at: [0, 0], label: 'd1' });
  assert.notEqual((await states(project)).d1, 'up to date');
  await ok('versions', { project, action: 'restore', version });
  assert.match((await states(project)).d1, /^not built/);
  assert.equal((await states(project)).d2, 'up to date');
});

// a project with the devices d1 (part A) and d2 (part B), each with a build that says whose it is
async function two(project) {
  await P.createProject({ name: project });
  await P.writeFile(project, BENCH, bench(part('A', 'd1'), part('B', 'd2')));
  for (const n of ['d1', 'd2']) { fs.mkdirSync(dir(project, n), { recursive: true }); fs.writeFileSync(dir(project, n, 'who'), n); }
  return P.readFile(project, BENCH);
}
const whose = project => Object.fromEntries(fs.readdirSync(dir(project)).sort().map(n => [n, fs.readFileSync(dir(project, n, 'who'), 'utf8')]));
const SWAPPED = bench(part('A', 'd2'), part('B', 'd1'));
const TAKEN_BACK = '\nNothing was changed: what was done before the error was taken back.';

test('a build that cannot be moved, at each of its steps: the bench as it was, every build where it was, what to do said', async t => {
  const { default: fsp } = await import('node:fs/promises'), rename = fsp.rename;
  for (const [k, to, id] of [[1, 'd1-moving', 'd1'], [2, 'd2-moving', 'd2'], [3, path.join('nodes', 'd2'), 'd1'], [4, path.join('nodes', 'd1'), 'd2']]) {
    const project = `stuck${k}`, was = await two(project);
    let failed = false;
    t.mock.method(fsp, 'rename', async (a, b) => { if (!failed && String(b).endsWith(to)) { failed = true; throw Object.assign(new Error('busy'), { code: 'EBUSY' }); } return rename(a, b); });
    await assert.rejects(P.writeFile(project, BENCH, SWAPPED), { status: 409, message: `${notMoved(id, 'EBUSY')}${TAKEN_BACK}` });
    t.mock.restoreAll();
    assert.equal(await P.readFile(project, BENCH), was);
    assert.deepEqual(whose(project), { d1: 'd1', d2: 'd2' }, to);
  }
});

test('#10853 a build that can be neither moved nor put back is named, with where it is, never "Nothing was changed"', async t => {
  const { default: fsp } = await import('node:fs/promises'), rename = fsp.rename, was = await two('lost');
  // (d2 not moved aside, then d1 not moved back)
  t.mock.method(fsp, 'rename', async (a, b) => { if (/d2-moving$/.test(b) || /d1-moving$/.test(a)) throw Object.assign(new Error('EBUSY: busy'), { code: 'EBUSY' }); return rename(a, b); });
  const left = why => `\nWhat was done before the error could not all be taken back: build/nodes/d1-moving → build/nodes/d1 (${why}).`;
  await assert.rejects(P.writeFile('lost', BENCH, SWAPPED), { status: 409, message: `${notMoved('d2', 'EBUSY')}${left('EBUSY: busy')}` });
  t.mock.restoreAll();
  assert.deepEqual([await P.readFile('lost', BENCH), whose('lost')], [was, { 'd1-moving': 'd1', d2: 'd2' }]);
  // (the browser edition's)
  const { browserStore } = await import('../web/js/project-store.js');
  const { moveLocalBuilds } = await import('../web/js/api-local-moves.js');
  const store = browserStore(memStorage()), { renamePath } = store;
  await store.create('B', { name: 'B', files: [] }, { 'build/nodes/d1/memory.txt': '1', 'build/nodes/d2/memory.txt': '2' });
  store.renamePath = async (n, a, b) => { if (/d2-moving$/.test(b) || /d1-moving$/.test(a)) throw new Error('full'); return renamePath(n, a, b); };
  await assert.rejects(moveLocalBuilds('B', { renames: [{ from: 'd1', to: 'd2' }, { from: 'd2', to: 'd1' }], drop: [] }, { store }), { status: 409, message: `${notMoved('d2', 'full')}${left('full')}` });
});

test('a bench that cannot be written, or changed meanwhile: the builds under the names the bench on the disk has', async t => {
  const project = 'full', was = await two(project);
  const { default: fsp } = await import('node:fs/promises'), rename = fsp.rename;
  t.mock.method(fsp, 'rename', async (a, b) => { if (String(b).endsWith(BENCH)) throw Object.assign(new Error('no space left'), { code: 'ENOSPC' }); return rename(a, b); });
  await assert.rejects(P.writeFile(project, BENCH, SWAPPED));
  t.mock.restoreAll();
  assert.deepEqual([await P.readFile(project, BENCH), whose(project)], [was, { d1: 'd1', d2: 'd2' }]);
  await assert.rejects(P.writeFile(project, BENCH, SWAPPED, { ifMatch: '"another"' }), { status: 412 });
  assert.deepEqual([await P.readFile(project, BENCH), whose(project)], [was, { d1: 'd1', d2: 'd2' }]);
  await P.writeFile(project, BENCH, SWAPPED);
  assert.deepEqual(whose(project), { d1: 'd2', d2: 'd1' });
});

test('a build folder that is a link: a device renamed or removed is refused, nothing behind the link touched', { skip: process.platform === 'win32' && 'symbolic links need a privilege on Windows' }, async () => {
  for (const [project, link] of [['linkn', 'build/nodes'], ['linkb', 'build']]) {
    const was = await two(project), out = path.join(tmp, `out-${project}`), at = path.join(P.projectDir(project), link);
    fs.renameSync(at, out);
    fs.symlinkSync(out, at);
    for (const text of [SWAPPED, bench(part('B', 'd2'))]) {
      await assert.rejects(P.writeFile(project, BENCH, text), { status: 400, message: `${linkedFolderMessage(link)}${TAKEN_BACK}` });
      assert.deepEqual([await P.readFile(project, BENCH), whose(project)], [was, { d1: 'd1', d2: 'd2' }]);
    }
    // (no build of the device behind it: nothing to refuse)
    await P.writeFile(project, BENCH, bench(part('A', 'd1'), part('B', 'd2'), part('C', 'd3')));
    await P.writeFile(project, BENCH, bench(part('A', 'd1'), part('B', 'd2')));
    assert.deepEqual(whose(project), { d1: 'd1', d2: 'd2' });
  }
  // (a device's own build that is a link: the link moved or removed, never what it names)
  const project = 'linkd', out = path.join(tmp, 'out-own'), record = '{"sources":{"d1/src/top.v":"h"}}';
  await two(project);
  fs.renameSync(dir(project, 'd1'), out);
  fs.writeFileSync(path.join(out, 'built-from.json'), record);
  fs.symlinkSync(out, dir(project, 'd1'));
  await P.writeFile(project, BENCH, bench(part('A', 'x'), part('B', 'd2')));
  assert.equal(fs.lstatSync(dir(project, 'x')).isSymbolicLink(), true);
  await P.writeFile(project, BENCH, bench(part('B', 'd2')));
  assert.deepEqual([fs.readdirSync(dir(project)), fs.readdirSync(out).sort(), fs.readFileSync(path.join(out, 'built-from.json'), 'utf8')], [['d2'], ['built-from.json', 'who'], record]);
});

test('while a process of the project runs: a device is neither renamed nor removed, its folder as it was; one is placed', async () => {
  const { createJob, getJob } = await import('../server/jobs.js');
  const project = 'busy', was = await two(project);
  await P.writeFile(project, 'd1/src/top.v', 'module top; endmodule\n');
  let end;
  const job = createJob('implement', () => new Promise(r => { end = r; }), { meta: { project: 'BUSY' } });
  while (!end) await new Promise(r => setImmediate(r));
  const say = what => `${what} while a process of 'busy' runs: stop it (or wait for it to finish) first`;
  await assert.rejects(P.writeFile(project, BENCH, SWAPPED), { status: 409, message: say("'d1' is not renamed") });
  await assert.rejects(P.writeFile(project, BENCH, bench(part('A', 'd1'))), { status: 409, message: say("'d2' is not removed") });
  const r = await call('edit_circuit', { project, path: BENCH, operations: [{ op: 'set', id: 'A', label: 'x' }] });
  assert.equal(r.isError, true);
  assert.ok(r.text.includes(say("'d1' is not renamed")), r.text);
  assert.equal(await P.readFile(project, 'd1/src/top.v'), 'module top; endmodule\n');
  assert.deepEqual([await P.readFile(project, BENCH), whose(project)], [was, { d1: 'd1', d2: 'd2' }]);
  await P.writeFile(project, BENCH, bench(part('A', 'd1'), part('B', 'd2'), part('C', 'd3')));
  end();
  while (getJob(job.id).status === 'running') await new Promise(r => setImmediate(r));
  await P.writeFile(project, BENCH, SWAPPED);
  assert.deepEqual(whose(project), { d1: 'd2', d2: 'd1' });
});

test('the refusals in Portuguese', async () => {
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: k => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
  const { lateDictionaries, t } = await import('../web/js/i18n.js');
  await lateDictionaries;
  const moves = { renames: [{ from: 'd1', to: 'x' }], removed: [] };
  assert.equal(busyProblem('p', moves, false), null);
  assert.equal(t(busyProblem('p', moves, true)), "'d1' não é renomeado enquanto um processo de 'p' corre: pare-o (ou espere que termine) primeiro");
  assert.equal(t(busyProblem('p', { renames: [], removed: ['d1'] }, true)), "'d1' não é removido enquanto um processo de 'p' corre: pare-o (ou espere que termine) primeiro");
  assert.equal(t(notMoved('d1', 'EBUSY')), "a compilação de 'd1' (build/nodes/d1) não pôde ser movida (EBUSY): feche o que tem os seus ficheiros abertos e tente de novo");
});

test('the browser edition: a renamed device\'s build and its records under its new name, a removed one\'s gone', async () => {
  const { browserStore, folderStore, projectOps } = await import('../web/js/project-store.js');
  const { moveLocalBuilds, movable } = await import('../web/js/api-local-moves.js');
  const record = n => `${JSON.stringify({ node: { id: n, constraints: `${n}/constraints/top.pcf` }, sources: { [`${n}/src/top.v`]: 'h', 'lib/a.v': 'l' } }, null, 2)}\n`;
  for (const make of [() => browserStore(memStorage()), () => folderStore(fakeDirectory('ws'))]) {
    const store = make(), build = { files: {} }, jobs = [];
    const ops = projectOps(() => store, {}, { devicesMovable: (name, moves) => movable(name, moves, jobs), devicesMoved: (name, moves) => moveLocalBuilds(name, moves, { store, build }) });
    await ops.create({ name: 'B' });
    await ops.writeFile('B', BENCH, bench(part('A', 'd1'), part('B', 'd2')));
    for (const n of ['d1', 'd2']) {
      await ops.writeFile('B', `build/nodes/${n}/built-from.json`, record(n));
      await ops.writeFile('B', `build/nodes/${n}/memory.txt`, `Memory of ${n} (ATmega328P, Arduino Uno):\n`);
      build.files[`build/nodes/${n}/build/top.bin`] = Uint8Array.of(n === 'd1' ? 1 : 2);
      build.files[`build/nodes/${n}/ps/out/${n}.elf`] = Uint8Array.of(3);
    }
    Object.assign(build, { nodeReports: { d1: 'R1', d2: 'R2' }, nodeViews: { d1: 'V1', d2: 'V2' } }).files['build/top.bin'] = 'own';
    const read = f => ops.readFile('B', `build/nodes/${f}`);
    // (swapped)
    await ops.writeFile('B', BENCH, bench(part('A', 'd2'), part('B', 'd1')));
    assert.deepEqual(build.nodeReports, { d2: 'R1', d1: 'R2' }, store.kind);
    assert.deepEqual(build.nodeViews, { d2: 'V1', d1: 'V2' }, store.kind);   // (its implemented design, #11281)
    assert.deepEqual([...build.files['build/nodes/d2/build/top.bin'], ...build.files['build/nodes/d1/build/top.bin']], [1, 2]);
    assert.ok(build.files['build/nodes/d2/ps/out/d2.elf'] && !build.files['build/nodes/d2/ps/out/d1.elf']);
    assert.equal(build.files['build/top.bin'], 'own');
    for (const n of ['d1', 'd2']) {
      const r = JSON.parse(await read(`${n}/built-from.json`));
      assert.deepEqual([r.node.constraints, Object.keys(r.sources)], [`${n}/constraints/top.pcf`, [`${n}/src/top.v`, 'lib/a.v']]);
      assert.equal(await read(`${n}/memory.txt`), `Memory of ${n} (ATmega328P, Arduino Uno):\n`);
    }
    // (a process of the project running; a build not moved: everything as it was)
    const swap = bench(part('A', 'd1'), part('B', 'd2')), was = [await ops.readFile('B', BENCH), await read('d1/built-from.json'), { ...build.files }];
    const same = async () => assert.deepEqual([await ops.readFile('B', BENCH), await read('d1/built-from.json'), build.files], was);
    jobs.push({ status: 'running', project: 'b' });
    await assert.rejects(ops.writeFile('B', BENCH, swap), { message: busyProblem('B', { renames: [{ from: 'd2' }], removed: [] }, true) });
    jobs.pop();
    await same();
    const { renamePath } = store;
    for (const at of ['build/nodes/d1-moving', 'build/nodes/d1', 'build/nodes/d2']) {
      let failed = false;
      store.renamePath = async (n, a, b) => { if (!failed && b === at) { failed = true; throw new Error('full'); } return renamePath(n, a, b); };
      await assert.rejects(ops.writeFile('B', BENCH, swap), /could not be moved \(full\): close what holds its files open, then try again/);
      store.renamePath = renamePath;
      await same();
    }
    // (one renamed, the other removed)
    await ops.writeFile('B', BENCH, bench(part('A', 'x')));
    assert.deepEqual([build.nodeReports, build.nodeViews], [{ x: 'R1' }, { x: 'V1' }]);
    assert.deepEqual(Object.keys(build.files).sort(), ['build/nodes/x/build/top.bin', 'build/nodes/x/ps/out/x.elf', 'build/top.bin']);
    assert.match(await read('x/built-from.json'), /"x\/src\/top\.v"/);
    for (const n of ['d1', 'd2']) await assert.rejects(read(`${n}/built-from.json`));
  }
});
