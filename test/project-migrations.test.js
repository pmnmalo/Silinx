// silinx.json's version 2 (#5907, core/project-migrations.js, core/project-json.js migrateProject): what a project is
// written once, as its profile, never as the old kind beside it. Version 1's shapes (no kind, kind design, kind system,
// a profile, a processor board's System, no files) each migrated, the description given
// unchanged; every project of the repository (the examples, the test designs, the fixtures) the same project after its
// migration as before (what its description says it is: describedShape, #7925 A3); the writers never write a kind nor a
// profile; read through the migration in memory, written in version 2 on its next save, a version of the project kept
// before that save (the local server and the browser edition's stores), once; Rename Project leaves it as it was; the
// MCP's project_info says the same.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { projectV1toV2, projectV5toV6, projectV6toV7, describedShape } from '../core/project-migrations.js';
import { migrateProject, olderProject, parseDescription } from '../core/project-json.js';
import { newProjectJson, projectJsonText } from '../core/project-defaults.js';
import { PROJECT_VERSION } from '../core/doc-format.js';
import { isSystemProject } from '../core/project-kind.js';
import { noDevice, oneDevice } from '../core/project-devices.js';
import { browserStore, folderStore, projectOps } from '../web/js/project-store.js';
import { fakeDirectory } from './fixtures/fs-access-fake.js';
import { memStorage } from './fixtures/mem-storage.js';
import { scratchEnv, ROOT } from './server-helpers.js';

test('version 1 → 2: each shape of before its profile, no kind, its files a list; the description given unchanged', () => {
  const cases = [
    [{ version: 1, name: 'f' }, 'fpga'],
    [{ version: 1, name: 'd', kind: 'design', board: null }, 'logic'],
    [{ version: 1, name: 's', kind: 'system', board: null }, 'system'],
    [{ version: 1, name: 'e', profile: 'embedded' }, 'embedded'],
    [{ version: 1, name: 'p', profile: 'system', board: 'arduino-uno' }, 'system'],   // (a processor board's single device project, #5756)
    [{ version: 1, name: 'c', profile: 'codesign', kind: 'design' }, 'logic'],   // (an id of before #5440: not read)
    [{ version: 1, name: 'k', profile: 'fpga', kind: 'design' }, 'fpga'],   // (its profile first, as describedShape reads it)
  ];
  for (const [pj, profile] of cases) {
    const before = structuredClone(pj);
    const v2 = projectV1toV2(pj);
    assert.deepEqual(pj, before, `${pj.name}: unchanged`);
    assert.deepEqual([v2.profile, 'kind' in v2, Array.isArray(v2.files)], [profile, false, true], pj.name);
    assert.equal(describedShape(v2), describedShape(pj), `${pj.name}: the same project`);
  }
  const pb = projectV1toV2(cases[4][0]);
  assert.deepEqual([describedShape(pb), oneDevice(pb)], ['mcu', true], 'a processor board\'s: a single device still');
  assert.deepEqual(projectV1toV2({ version: 1, files: [{ path: 'a.vhd' }] }), { version: 1, files: [{ path: 'a.vhd' }], profile: 'fpga' });
});

test('#7925 A3 describedShape: what a description of before says its project is, its profile first, else its kind', () => {
  const cases = [
    [{ profile: 'logic' }, 'circuit'], [{ kind: 'design' }, 'circuit'], [{ profile: 'fpga' }, 'single'], [{}, 'single'], [{ kind: 'fpga' }, 'single'],
    [null, 'single'], [undefined, 'single'], [{ profile: 'codesign' }, 'single'], [{ profile: 'codesign', kind: 'design' }, 'circuit'],
    [{ profile: 'fpga', kind: 'system' }, 'single'], [{ profile: 'logic', board: 'basys2' }, 'circuit'], [{ profile: 'fpga', board: 'arduino-uno' }, 'single'],
    [{ profile: 'system', board: null }, 'multi'], [{ kind: 'system' }, 'multi'], [{ profile: 'embedded' }, 'multi'],
    [{ profile: 'system', board: 'arduino-uno' }, 'mcu'], [{ profile: 'embedded', board: 'pico' }, 'mcu'], [{ kind: 'system', board: 'pico' }, 'mcu'],
  ];
  for (const [pj, shape] of cases) assert.equal(describedShape(pj), shape, JSON.stringify(pj));
  // (the bench's devices not read: a description's alone)
  assert.equal(describedShape({ profile: 'logic', onBench: [{ id: 'basys2', kind: 'fpga' }] }), 'circuit');
});

test('migrateProject: version 1 or none to 7 (#8302: 6 to 7 as it is, its constraints files renamed as it opens; #7191: 2 to 3 as it is; #7426: 3 to 4 as it is, its files moved as it opens; #7892: 4 to 5 as it is, its device\'s settings moved as it opens; #7925: 5 to 6 as it is, what it is out of it as it opens); the current, a newer one, what is no description: as they are', () => {
  assert.equal(PROJECT_VERSION, 7);
  assert.deepEqual(migrateProject({ version: 1, name: 'd', kind: 'design' }), { version: 7, name: 'd', profile: 'logic', files: [] });
  assert.deepEqual(migrateProject({ name: 'n' }), { name: 'n', profile: 'fpga', files: [], version: 7 });
  assert.deepEqual(migrateProject({ version: 2, profile: 'logic', files: [], top: 't' }), { version: 7, profile: 'logic', files: [], top: 't' }, '2 to 7: as it is');
  assert.deepEqual(migrateProject({ version: 3, profile: 'logic', files: [], top: 't' }), { version: 7, profile: 'logic', files: [], top: 't' }, '3 to 7: as it is');
  assert.deepEqual(migrateProject({ version: 4, profile: 'fpga', files: [], board: 'basys2' }), { version: 7, profile: 'fpga', files: [], board: 'basys2' }, '4 to 7: as it is');
  const v5 = { version: 5, profile: 'system', files: [], board: null, top: '', device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' } };
  assert.deepEqual(projectV5toV6(v5), v5, '5 to 6: as it is');
  assert.notEqual(projectV5toV6(v5), v5, 'a new object');
  assert.deepEqual(migrateProject(v5), { ...v5, version: 7 });
  const v6 = { version: 6, files: [], name: 'p' };
  assert.deepEqual(projectV6toV7(v6), v6, '6 to 7: as it is');
  assert.notEqual(projectV6toV7(v6), v6, 'a new object');
  assert.deepEqual(migrateProject(v6), { ...v6, version: 7 });
  for (const same of [{ version: 7, files: [] }, { version: 8, kind: 'design' }]) assert.equal(migrateProject(same), same);
  for (const x of [null, 'x', [1]]) assert.equal(migrateProject(x), x);
  assert.deepEqual([olderProject({ version: 1 }), olderProject({}), olderProject({ version: 2 }), olderProject({ version: 3 }), olderProject({ version: 4 }), olderProject({ version: 5 }), olderProject({ version: 6 }), olderProject({ version: 7 }), olderProject(null)], [true, true, true, true, true, true, true, false, false]);
  // (read migrated, or as stored)
  const text = '\ufeff{"version":1,"kind":"design"}';
  assert.deepEqual(parseDescription(text), { version: 7, profile: 'logic', files: [] });
  assert.deepEqual(parseDescription(text, { migrate: false }), { version: 1, kind: 'design' });
});

test('every project of the repository: the same project after its migration; the current version, no kind', () => {
  const files = execFileSync('git', ['ls-files', '*silinx.json'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
  assert.ok(files.length > 80, `${files.length} projects`);
  let kinds = 0;
  for (const f of files) {
    let pj;
    try { pj = parseDescription(execFileSync('git', ['show', `HEAD:${f}`], { cwd: ROOT, encoding: 'utf8' }), { migrate: false }); } catch { continue; }
    if (!pj || typeof pj !== 'object' || Array.isArray(pj)) continue;
    if ('kind' in pj) kinds++;
    const v2 = migrateProject(pj);
    assert.deepEqual([describedShape(v2), noDevice(v2), oneDevice(v2), isSystemProject(v2)], [describedShape(pj), noDevice(pj), oneDevice(pj), isSystemProject(pj)], f);
    if ((pj.version ?? 1) <= 2) assert.deepEqual([v2.version, 'kind' in v2, typeof v2.profile], [PROJECT_VERSION, false, 'string'], f);
  }
  assert.ok(kinds >= 12, `${kinds} with a kind`);
});

test('the writers: never a kind; New Project\'s no profile (#7925 A3: its bench says what it is), the current version', () => {
  for (const k of [null, 'fpga', 'design', 'logic', 'system', 'embedded']) {
    const j = newProjectJson('n', { kind: k });
    assert.deepEqual([j.version, 'kind' in j, 'profile' in j], [PROJECT_VERSION, false, false], String(k));
  }
  const text = projectJsonText('d', { version: 1, name: 'd', kind: 'design', board: null, files: [] });
  assert.deepEqual(JSON.parse(text), { version: PROJECT_VERSION, name: 'd', board: null, files: [], profile: 'logic' });
});

let tmp, P, V, handle;
before(async () => {
  tmp = await scratchEnv('silinx-project-migrations-');
  P = await import('../server/projects.js');
  V = await import('../server/versions.js');
  ({ handle } = await import('../server/mcp.js'));
});
after(() => fs.rm(tmp, { recursive: true, force: true }));

const V1 = { name: 'Old', version: 1, kind: 'design', device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }, board: null, top: '', simTop: '', files: [], constraints: null, stimuli: {}, impl: { optMode: 'Speed', optLevel: 1 } };
const V1_TEXT = `${JSON.stringify(V1, null, 2)}\n`;
let rpc = 0;
const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++rpc, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, data: r.structuredContent, isError: r.isError }; };

test('#5907 the local server: read migrated, the file as it was; its next save the current version, a version kept first, once; Rename leaves it', async () => {
  await P.createProject({ name: 'Old', kind: 'design' });
  const file = path.join(P.projectDir('Old'), 'silinx.json');
  await fs.writeFile(file, V1_TEXT);
  const pj = await P.readProject('Old');
  assert.deepEqual([pj.version, pj.profile, 'kind' in pj, noDevice(pj)], [PROJECT_VERSION, 'logic', false, true]);
  assert.equal(await fs.readFile(file, 'utf8'), V1_TEXT, 'not written on read');
  // (a save that changes nothing but its version's form: its text kept, no version; a clone's not made modified)
  await P.updateProject('Old', p => ({ ...p, simTop: '' }));
  assert.equal(await fs.readFile(file, 'utf8'), V1_TEXT, 'nothing changed: kept as it was');
  assert.deepEqual(await V.serverVersions(P).list('Old'), []);
  await P.updateProject('Old', p => ({ ...p, excluded: ['src/x.vhd'] }));
  const now = JSON.parse(await fs.readFile(file, 'utf8'));
  // (what it is its bench's, format 6, #7925: read so, no device on it, no profile)
  const read = await P.readProject('Old');
  assert.deepEqual([now.version, 'profile' in now, 'kind' in now, read.profile, noDevice(read)], [PROJECT_VERSION, false, false, undefined, true]);
  const versions = await V.serverVersions(P).list('Old');
  assert.deepEqual(versions.map(v => v.reason), ['before-migrate']);
  assert.equal((await V.serverVersions(P).read('Old', versions[0].id)).json.kind, 'design', 'the old form kept');
  await P.updateProject('Old', p => ({ ...p, excluded: [] }));
  assert.equal((await V.serverVersions(P).list('Old')).length, 1, 'once');
  // (the MCP's opening: the same mode; written already, nothing more kept, #7925)
  assert.equal((await call('project_info', { project: 'Old' })).data.devices.length, 0, 'the MCP: no device on its bench');
  assert.equal((await V.serverVersions(P).list('Old')).length, 1, 'once still');
  // (Rename Project: its name only, a description of before left as it was, migrated on its next save)
  await P.createProject({ name: 'Old2' });
  await fs.writeFile(path.join(P.projectDir('Old2'), 'silinx.json'), V1_TEXT.replace('"Old"', '"Old2"'));
  await P.renameProject('Old2', 'Old3');
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(P.projectDir('Old3'), 'silinx.json'), 'utf8')), { ...V1, name: 'Old3' });
  // (a System's of before whose bench holds one device: the MCP's opening writes it in format 6, the bench's kept, #7925)
  await fs.writeFile(path.join(P.projectDir('Old3'), 'silinx.json'), V1_TEXT.replace('"Old"', '"Old3"').replace('"kind": "design"', '"kind": "system"'));
  assert.equal((await call('project_info', { project: 'Old3' })).data.devices.length, 1);
  assert.equal(JSON.parse(await fs.readFile(path.join(P.projectDir('Old3'), 'silinx.json'), 'utf8')).version, PROJECT_VERSION);
});

test('#5907 the browser edition\'s stores: read migrated; the next save the current version, beforeMigrate first, once', async () => {
  // (a description of before, as stored: the browser's storage keeps the object; a folder, its file's text)
  const raw = async (dir, name) => { const f = await (await dir.getDirectoryHandle(name)).getFileHandle('silinx.json', { create: true }); const w = await f.createWritable(); await w.write(V1_TEXT); await w.close(); };
  for (const make of [() => { const s = browserStore(memStorage()); return [s, () => s.saveJson('Old', V1)]; }, () => { const d = fakeDirectory('Silinx-projects'); return [folderStore(d), () => raw(d, 'Old')]; }]) {
    const [store, writeOld] = make();
    const calls = [];
    const ops = projectOps(() => store, {}, { beforeMigrate: async (name, { json }) => { calls.push([name, (await store.load(name)).json.kind, json.kind]); } });
    // (made a design and simulation project, as the description of before is: no device on its bench, #7932; an FPGA's
    // bench under it would be a device of its own, its settings the bench's, read from its part)
    await ops.create({ name: 'Old', template: 'empty', kind: 'design' });
    await writeOld();
    // (read, not opened: the opening writes it in format 6, #7925, below)
    const p = migrateProject((await store.load('Old', { fresh: true })).json);
    // (its profile kept for its migration, never read as what it is: read without its bench, one FPGA's, #7925; read with it,
    // below, no device)
    assert.deepEqual([p.version, p.profile, 'kind' in p, noDevice(p)], [PROJECT_VERSION, 'logic', false, false], store.kind);
    assert.equal((await store.load('Old', { fresh: true })).json.kind, 'design', `${store.kind}: not written on read`);
    assert.deepEqual(calls, []);
    await ops.saveProject('Old', { ...p, simTop: '' });   // (nothing changed but its version's form: kept)
    assert.equal((await store.load('Old', { fresh: true })).json.kind, 'design', `${store.kind}: a save that changes nothing`);
    await ops.writeFile('Old', 'src/a.vhd', '-- a\n');   // (registered: its description saved)
    const saved = (await store.load('Old')).json;
    const loaded = (await ops.load('Old')).json;
    assert.deepEqual([saved.version, 'profile' in saved, 'kind' in saved, loaded.profile, noDevice(loaded)], [PROJECT_VERSION, false, false, undefined, true], store.kind);
    assert.deepEqual(calls, [['Old', 'design', 'design']], `${store.kind}: before, as it was`);
    await ops.writeFile('Old', 'src/b.vhd', '-- b\n');
    assert.equal(calls.length, 1, `${store.kind}: once`);
    // (opened: in format 6 already, nothing more kept, #7925)
    assert.deepEqual([noDevice(await ops.project('Old')), calls.length], [true, 1], store.kind);
  }
});

test('#5914 the browser edition\'s folder store: a silinx.json with a byte order mark opens, as the local server\'s (#4755)', async () => {
  const d = fakeDirectory('Silinx-projects'), store = folderStore(d), ops = projectOps(() => store, {});
  await ops.create({ name: 'Bom', template: 'empty', kind: 'design' });   // (a design project, as its description: no device on its bench)
  const f = await (await d.getDirectoryHandle('Bom')).getFileHandle('silinx.json');
  const w = await f.createWritable();
  await w.write(`﻿${V1_TEXT.replace('"Old"', '"Bom"')}`);
  await w.close();
  const p = await ops.project('Bom');
  assert.deepEqual([p.name, noDevice(p)], ['Bom', true]);
  assert.ok((await ops.list()).some(x => x.name === 'Bom'), 'listed');
});
