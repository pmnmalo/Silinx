// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project of a newer Silinx version (#7190, core/doc-format.js newerProject / newerProjectRefusal): read, never written.
// The local server's writes (its description, a file written, renamed, deleted: server/projects.js) refused with the
// message, its reads answering, build/'s outputs written; the browser edition's store alike (web/js/project-store.js);
// not migrated when it opens (core/project-open.js); the MCP's tools reading it, their writes refused, project_info saying
// it is read-only. A project of this Silinx's version written as before (a regression test: main wrote over a newer one).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { PROJECT_VERSION } from '../core/doc-format.js';
import { openMigration } from '../core/project-open.js';
import { browserStore, projectOps } from '../web/js/project-store.js';
import { memStorage } from './fixtures/mem-storage.js';
import { scratchEnv } from './server-helpers.js';

const NEWER = PROJECT_VERSION + 1;
const refusal = (name) => `'${name}' is a project of a newer Silinx version (its format ${NEWER}; this one writes ${PROJECT_VERSION}): not written, which would lose what that Silinx added: update Silinx to change it`;

let tmp, P, handle;
before(async () => {
  tmp = await scratchEnv('silinx-newer-project-');
  P = await import('../server/projects.js');
  ({ handle } = await import('../server/mcp.js'));
});
after(() => tmp && fs.rm(tmp, { recursive: true, force: true }));
let rpc = 0;
const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++rpc, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, data: r.structuredContent, isError: r.isError }; };

// a project made by this Silinx, then its silinx.json given a newer version with a field this one does not know
async function newerProject(name) {
  await P.createProject({ name, board: 'basys2' });
  await P.writeFile(name, 'basys2/src/a.vhd', 'entity a is end;\n');
  await P.trustProject(name);
  const file = path.join(P.projectDir(name), 'silinx.json');
  const text = `${JSON.stringify({ ...JSON.parse(await fs.readFile(file, 'utf8')), version: NEWER, future: { kept: true } }, null, 2)}\n`;
  await fs.writeFile(file, text);
  return { file, text };
}

test('#7190 the local server: a newer project read, its description and files never written; build/ written; this version\'s as before', async () => {
  const { file, text } = await newerProject('Nw');
  const vhd = path.join(P.projectDir('Nw'), 'basys2/src/a.vhd');
  assert.equal((await P.readProject('Nw')).future.kept, true, 'read as it is');
  assert.equal(await P.readFile('Nw', 'basys2/src/a.vhd'), 'entity a is end;\n');
  const refused = async (what, fn) => {
    await assert.rejects(fn, (e) => e.status === 409 && e.message === refusal('Nw'), what);
  };
  await refused('writeProject', () => P.writeProject('Nw', { ...JSON.parse(text), top: 'a' }));
  await refused('updateProject', () => P.updateProject('Nw', (pj) => ({ ...pj, top: 'a' })));
  await refused('writeFile', () => P.writeFile('Nw', 'basys2/src/a.vhd', '-- lost\n'));
  await refused('writeFile (a new one)', () => P.writeFile('Nw', 'basys2/src/b.vhd', ''));
  await refused('renameFile', () => P.renameFile('Nw', 'basys2/src/a.vhd', 'basys2/src/c.vhd'));
  await refused('deleteFile', () => P.deleteFile('Nw', 'basys2/src/a.vhd'));
  assert.equal(await fs.readFile(file, 'utf8'), text, 'its description as it was');
  assert.equal(await fs.readFile(vhd, 'utf8'), 'entity a is end;\n', 'its file as it was');
  // (a run's outputs, build/: written)
  await P.writeFile('Nw', 'build/open/a.json', '{}');
  assert.equal(await P.readFile('Nw', 'build/open/a.json'), '{}');
  // (this Silinx's own version: written as before)
  await P.createProject({ name: 'Ok', board: 'basys2' });
  await P.writeFile('Ok', 'basys2/src/a.vhd', '');
  await P.updateProject('Ok', (pj) => ({ ...pj, top: '' }));
  await P.deleteFile('Ok', 'basys2/src/a.vhd');
});

test('#7190 not migrated when it opens: no bench made, no version kept', async () => {
  const pj = { name: 'M', version: NEWER, profile: 'logic', files: [] };
  const log = [];
  const io = { name: 'M', project: pj, files: [], deviceFolders: true, read: async () => '', older: async () => false,
    keepVersion: async () => log.push('version'), writeProject: async () => log.push('json'), writeFile: async () => log.push('write'),
    renameFile: async () => log.push('rename'), deleteFile: async () => log.push('delete') };
  assert.equal(await openMigration(io), null);
  assert.deepEqual(log, []);
  // (this version's, as before: its bench)
  assert.ok(await openMigration({ ...io, project: { ...pj, version: PROJECT_VERSION } }));
});

test('#7190 the browser edition\'s store: a newer project read, never written; build/ written', async () => {
  const store = browserStore(memStorage()), ops = projectOps(() => store, {}, { deviceFolders: () => true });
  await store.create('Br', { name: 'Br', version: NEWER, profile: 'logic', files: [{ path: 'a.vhd', lang: 'vhdl' }], future: 1 }, { 'a.vhd': 'x\n' });
  const p = await ops.project('Br');
  assert.equal(p.future, 1);
  assert.ok(!p.fileTree.includes('bench/bench.circ.json'), 'not migrated');
  assert.equal(await ops.readFile('Br', 'a.vhd'), 'x\n');
  for (const [what, fn] of [
    ['saveProject', () => ops.saveProject('Br', { ...p, top: 'a' })],
    ['writeFile', () => ops.writeFile('Br', 'a.vhd', 'lost\n')],
    ['renameFile', () => ops.renameFile('Br', 'a.vhd', 'b.vhd')],
    ['deleteFile', () => ops.deleteFile('Br', 'a.vhd')],
  ]) await assert.rejects(fn, (e) => e.status === 409 && e.message === refusal('Br'), what);
  const kept = await store.load('Br', { fresh: true });
  assert.deepEqual([kept.json.version, kept.json.future, kept.files['a.vhd']], [NEWER, 1, 'x\n']);
  await ops.writeFile('Br', 'build/open/n.json', '{}');
  assert.equal(await ops.readFile('Br', 'build/open/n.json'), '{}');
});

test('#7190 the MCP: project_info says it is read-only, read_file answers, write_file / rename_file / delete_file refused', async () => {
  await newerProject('Mc');
  const info = await call('project_info', { project: 'Mc' });
  assert.equal(info.isError, false, info.text);
  assert.ok(info.text.includes(`  a project of a newer Silinx version (its format ${NEWER}; this one reads up to ${PROJECT_VERSION}): opened read-only, nothing of it written here: update Silinx to change it`), info.text);
  assert.deepEqual(info.data.documents.map((d) => [d.path, d.state]), [['silinx.json', 'newer']]);
  const read = await call('read_file', { project: 'Mc', path: 'basys2/src/a.vhd' });
  assert.equal(read.isError, false, read.text);
  assert.ok(read.text.includes('entity a is end;'), read.text);
  for (const [tool, args] of [
    ['write_file', { project: 'Mc', path: 'basys2/src/a.vhd', text: '-- lost\n' }],
    ['rename_file', { project: 'Mc', from: 'basys2/src/a.vhd', to: 'basys2/src/c.vhd' }],
    ['delete_file', { project: 'Mc', path: 'basys2/src/a.vhd' }],
  ]) {
    const r = await call(tool, args);
    assert.equal(r.isError, true, `${tool}: ${r.text}`);
    assert.ok(r.text.includes(refusal('Mc')), `${tool}: ${r.text}`);
  }
  assert.equal(await P.readFile('Mc', 'basys2/src/a.vhd'), 'entity a is end;\n');
});
