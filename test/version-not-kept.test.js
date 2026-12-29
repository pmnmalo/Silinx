// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A document's, or the project's own, first save in a newer format whose version before cannot be kept (#10853,
// core/project-write.js versionNotKept): the save made all the same, and said why with its answer, once: the local server's
// (X-Silinx-Said, server/said.js), the MCP's tool, the browser edition's; an opening says its own line alone; in Portuguese.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { versionNotKept, writeDescription, writeOver } from '../core/project-write.js';
import { PROJECT_VERSION } from '../core/doc-format.js';
import { DOC_VERSION, normalizeDoc } from '../core/schdoc.js';
import { browserStore, folderStore, projectOps } from '../web/js/project-store.js';
import { fakeDirectory } from './fixtures/fs-access-fake.js';
import { memStorage } from './fixtures/mem-storage.js';
import { scratchEnv, startApp } from './server-helpers.js';

await scratchEnv('silinx-not-kept-');
const P = await import('../server/projects.js');
const V = await import('../server/versions.js');
const { takeSaid } = await import('../server/said.js');
const { migrateOnOpen } = await import('../server/bench-migrate.js');
const { handle } = await import('../server/mcp.js');
let app;
before(async () => { app = await startApp(); });
after(() => app.close());

const OLD = JSON.stringify({ version: 4, name: 'old', lang: 'vhdl', sheet: { w: 1700, h: 1100 }, symbols: [], wires: [], labels: [], ports: [] });
const NEW = JSON.stringify(normalizeDoc(JSON.parse(OLD)));
const SCH = 'xc3s250e/src/old.sch.json';
// a project with a schematic of before, no version of which can be kept: a file where the versions' texts go
async function project(name, { blocked = true } = {}) {
  await P.createProject({ name });
  const dir = P.projectDir(name);
  fs.writeFileSync(path.join(dir, SCH), OLD);
  if (blocked) { fs.mkdirSync(path.join(dir, '.silinx', 'versions'), { recursive: true }); fs.writeFileSync(path.join(dir, '.silinx', 'versions', 'texts'), ''); }
  return dir;
}
const older = dir => { const f = path.join(dir, 'silinx.json'); fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), version: PROJECT_VERSION - 1 })); };
const saidIn = r => (r.headers.get('X-Silinx-Said') ? JSON.parse(decodeURIComponent(r.headers.get('X-Silinx-Said'))) : null);
// (the reason, the system's: its code first)
const is = (line, name, file) => { const why = /\((E[A-Z]+: .+)\)\.$/.exec(line)?.[1]; assert.equal(line, versionNotKept(name, file, why)); };

test('#10853 the writing itself: the version not kept told, by its { error } or its rejection, and the write made; one kept, nothing', async () => {
  for (const [keepVersion, why] of [[async () => ({ error: 'no room' }), 'no room'], [async () => { throw new Error('no room'); }, 'no room'], [async () => ({ id: '1' }), null], [() => null, null]]) {
    const told = [], did = [];
    const at = { fail: (s, m) => { throw new Error(m); }, keepVersion, notKept: (...a) => told.push(a), kind: () => 'file', tagged: () => OLD, stored: () => OLD, write: async () => { did.push('file'); },
      after: () => ({ files: [{ path: 'a.sch.json' }] }), save: async () => {}, writeBench: async () => {}, writeJson: async () => { did.push('silinx.json'); } };
    await writeOver(at, 'a.sch.json', NEW, NEW);
    await writeDescription(at, 'P', { name: 'P', top: 'new', files: [] }, { was: { version: 1, name: 'P', top: 'old', files: [] } });
    assert.deepEqual([told, did], [why ? [['a.sch.json', why], ['silinx.json', why]] : [], ['file', 'silinx.json']]);
  }
});

test('#10853 the local server: said with the answer of the save, once, to the page that writes; a read takes nothing', async () => {
  const dir = await project('Srv');
  let r = await app.call('PUT', `/projects/Srv/file?path=${encodeURIComponent(SCH)}`, NEW);
  assert.equal(r.status, 200);
  const [line, ...more] = saidIn(r);
  is(line, 'Srv', SCH);
  assert.deepEqual(more, []);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, SCH), 'utf8')).version, DOC_VERSION, 'saved all the same');
  assert.deepEqual(await V.serverVersions(P).list('Srv'), []);
  r = await app.call('PUT', `/projects/Srv/file?path=${encodeURIComponent(SCH)}`, NEW);
  assert.deepEqual([r.status, saidIn(r)], [200, null], 'its later saves: nothing');
  // (another way's write: said by the next answer to a write, no read's)
  fs.writeFileSync(path.join(dir, SCH), OLD);
  await P.writeFile('Srv', SCH, NEW);
  assert.equal(saidIn(await app.call('GET', `/projects/Srv/file?path=${encodeURIComponent(SCH)}`)), null);
  is(saidIn(await app.call('PUT', '/projects/Srv/file?path=notes.txt', 'a'))[0], 'Srv', SCH);
  // (the project's own description)
  older(dir);
  const pj = (await app.call('GET', '/projects/Srv?asis=1')).body;
  r = await app.call('PUT', '/projects/Srv', { ...pj, notes: 'x' });
  assert.equal(r.status, 200);
  is(saidIn(r)[0], 'Srv', 'silinx.json');
  assert.deepEqual(takeSaid('Srv'), []);
});

test('#10853 a version that is kept: nothing said', async () => {
  await project('Ok', { blocked: false });
  const r = await app.call('PUT', `/projects/Ok/file?path=${encodeURIComponent(SCH)}`, NEW);
  assert.deepEqual([r.status, saidIn(r), (await V.serverVersions(P).list('Ok')).map(v => v.reason)], [200, null, ['before-migrate']]);
});

test('#10853 the MCP\'s tool: the warning in its result, once', async () => {
  await project('Mcp');
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { project: 'Mcp', path: SCH, ...args } } })).result.content[0].text;
  const write = () => call('write_file', { text: NEW });
  assert.doesNotMatch(await call('read_file'), /WARNING: Project/);
  const text = await write();
  assert.match(text, new RegExp(`^WARNING: Project "Mcp": its version before ${SCH.replaceAll('.', '\\.')}'s first save in the newer format could not be kept \\(E[A-Z]+: .+\\)\\.$`, 'm'));
  assert.ok(!text.includes(P.projectDir('Mcp')), 'no path of the computer');
  assert.doesNotMatch(await write(), /WARNING: Project/);
});

test('#10853 an opening says its own line, not the saves\' again', async () => {
  const dir = await project('Opn');
  // (of version 1, with no bench: its opening makes it)
  const f = path.join(dir, 'silinx.json'), { version, ...json } = JSON.parse(fs.readFileSync(f, 'utf8'));   // eslint-disable-line no-unused-vars
  fs.writeFileSync(f, JSON.stringify({ ...json, board: 'basys2', device: 'xc3s250e' }));
  fs.rmSync(path.join(dir, 'bench.circ.json'));
  const m = await migrateOnOpen(P, 'Opn');
  assert.match(m.moved, /^WARNING: Project "Opn": its version before this opening's changes could not be kept \(/);
  assert.doesNotMatch(m.moved, /first save/);
  assert.deepEqual(takeSaid('Opn'), []);
});

test('#10853 the browser edition: the same line, said as the file is saved, in its storage and in a workspace folder', async () => {
  const root = fakeDirectory('ws'), text = json => JSON.stringify({ ...json, version: PROJECT_VERSION - 1 });
  const inFolder = async json => { const w = await (await (await root.getDirectoryHandle('Br')).getFileHandle('silinx.json')).createWritable(); await w.write(text(json)); await w.close(); };
  const kept = browserStore(memStorage());
  for (const [store, putOld] of [[kept, json => kept.saveJson('Br', JSON.parse(text(json)))], [folderStore(root), inFolder]]) {
    const said = [], ops = projectOps(() => store, {}, { beforeMigrate: async () => { throw new Error('full'); }, say: l => said.push(l) });
    await ops.create({ name: 'Br', template: 'empty', start: 'circuit' });
    await ops.writeFile('Br', 'src/a.sch.json', OLD);
    assert.deepEqual(said, []);
    await ops.writeFile('Br', 'src/a.sch.json', NEW);
    assert.deepEqual(said.splice(0), [versionNotKept('Br', 'src/a.sch.json', 'full')], store.kind);
    const { json } = await store.load('Br');
    await putOld(json);
    // (its opening says its own)
    await ops.project('Br');
    assert.deepEqual(said, [], `${store.kind}: opened`);
    await putOld(json);
    await ops.saveProject('Br', { ...json, top: 'other' });
    assert.deepEqual(said, [versionNotKept('Br', 'silinx.json', 'full')], store.kind);
  }
});

test('#10853 the page: the answer\'s lines told to its console (a \'silinx-said\' event); in Portuguese', async () => {
  const { saidCheck } = await import('../web/js/api.js'), seen = [], line = versionNotKept('Aula 1', 'src/é.sch.json', 'sem espaço');
  globalThis.dispatchEvent = e => { seen.push([e.type, e.detail]); return true; };
  try {
    saidCheck({ headers: new Headers() });
    saidCheck({ headers: new Headers({ 'X-Silinx-Said': encodeURIComponent(JSON.stringify([line])) }) });
  } finally { delete globalThis.dispatchEvent; }
  assert.deepEqual(seen, [['silinx-said', [line]]]);
  globalThis.localStorage ??= memStorage();
  localStorage.setItem('silinx.lang', 'pt');
  const { t, lateDictionaries } = await import('../web/js/i18n.js');
  await lateDictionaries;
  assert.equal(t(line.replace('WARNING: ', '')), 'Projeto "Aula 1": a sua versão anterior à primeira gravação de src/é.sch.json no formato mais recente não pôde ser guardada (sem espaço).');
});
