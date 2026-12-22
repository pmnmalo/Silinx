// The workspace folder's change and Silinx's records of the projects (#9057, #9058, server/workspace-folder.js,
// server/mcp-clones.js): the trust records, the clones' records by their real folders, a Windows network folder.
import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp, n = 0, base;
const saved = Object.fromEntries(['SILINX_WORKSPACE', 'HOME', 'USERPROFILE'].map(k => [k, process.env[k]]));
before(async () => { tmp = fs.realpathSync.native(await scratchEnv('silinx-workspace-records-')); });
after(() => {
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  fs.rmSync(tmp, { recursive: true, force: true });
});
// (each test: a home, a configuration folder and a workspace of its own, SILINX_WORKSPACE not set)
beforeEach(() => {
  base = path.join(tmp, `t${++n}`);
  process.env.HOME = process.env.USERPROFILE = dir('home');
  process.env.SILINX_CONFIG_DIR = dir('cfg');
  delete process.env.SILINX_WORKSPACE;
});
const dir = (...p) => { const d = path.join(base, ...p); fs.mkdirSync(d, { recursive: true }); return d; };
const project = (...p) => { const d = dir(...p); fs.writeFileSync(path.join(d, 'silinx.json'), JSON.stringify({ name: path.basename(d), version: 1, files: [] })); return d; };

const W = await import('../server/workspace-folder.js');
const P = await import('../server/projects.js');
const C = await import('../server/mcp-clones.js');
const { handle } = await import('../server/mcp.js');
const { isTrusted } = await import('../core/trust.js');
const tool = async folder => (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'workspace_folder', arguments: { folder } } })).result;

test('#9057 the folder changed: a project with no trust record waits for Trust Project', async () => {
  for (const change of [f => W.setWorkspaceFolder(f), async f => { const r = await tool(f); assert.equal(r.isError, false, r.content[0].text); }]) {
    base = path.join(tmp, `t${++n}`);
    process.env.HOME = process.env.USERPROFILE = dir('home');
    process.env.SILINX_CONFIG_DIR = dir('cfg');
    project('home', 'Silinx-projects', 'mine');
    project('other', 'theirs');
    await change(path.join(base, 'other'));
    assert.equal(isTrusted(await P.readProject('theirs')), false);
    await P.trustProject('theirs');
    assert.equal(isTrusted(await P.readProject('theirs')), true, 'the user\'s Trust Project');
    // (the user's own, trusted until then: still)
    await change(path.join(base, 'home', 'Silinx-projects'));
    assert.equal(isTrusted(await P.readProject('mine')), true);
  }
});

test('#9057 a clone\'s record is of its real folder', async () => {
  const disk = dir('disk');
  fs.symlinkSync(disk, path.join(dir('home'), 'Silinx-projects'), 'junction');
  await C.recordMcpClone('lab1', 'someone/lab1');
  await W.setWorkspaceFolder(disk);
  assert.equal(await C.mcpCloneOf('lab1'), 'someone/lab1');
  assert.equal(await C.mcpCloneOf('other'), null);
});

test('#9057 an earlier record is read, moved at the next change, gone once forgotten', async () => {
  const disk = dir('disk'), link = path.join(dir('home'), 'Silinx-projects');
  fs.symlinkSync(disk, link, 'junction');
  const old = path.join(dir('cfg', 'mcp-clones'), `${crypto.createHash('sha256').update(W.defaultWorkspace()).digest('hex').slice(0, 16)}.json`);
  fs.writeFileSync(old, JSON.stringify({ lab1: 'someone/lab1', lab2: 'someone/lab2' }));
  await W.setWorkspaceFolder(disk);
  assert.equal(await C.mcpCloneOf('lab1'), 'someone/lab1');
  await C.forgetMcpClone('lab1');
  assert.deepEqual([await C.mcpCloneOf('lab1'), await C.mcpCloneOf('lab2')], [null, 'someone/lab2']);
  assert.equal(fs.existsSync(old), false);
});

test('#9057 a clone\'s record covers its folder; another folder has none', async () => {
  const ws = dir('ws');
  await W.setWorkspaceFolder(ws);
  await C.recordMcpClone('labs', 'someone/labs');
  project('ws', 'labs', 'one');
  project('ws', 'own', 'two');
  await W.setWorkspaceFolder(path.join(ws, 'labs'));
  assert.equal(await C.mcpCloneOf('one'), 'someone/labs');
  await W.setWorkspaceFolder(path.join(ws, 'own'));
  assert.equal(await C.mcpCloneOf('two'), null, 'a folder of the user\'s');
});

test('#9058 a Windows network folder is chosen in the interface only', async () => {
  for (const f of ['\\\\server\\share', '//server/share', '\\/server\\share', '\\\\?\\UNC\\server\\share', ' \\\\server\\share'])
    await assert.rejects(W.checkWorkspaceFolder(f, { platform: 'win32', network: false }), { status: 403, message: `'${f}' is a network folder: the user chooses it in the interface (Change Folder…)` });
  // (a drive's folder is no network name, nor is a Unix path of two slashes)
  await assert.rejects(W.checkWorkspaceFolder('C:\\none\\such', { platform: 'win32', network: false }), e => e.status !== 403);
  if (process.platform === 'win32') {
    const r = await tool('\\\\server\\share');
    assert.deepEqual([r.isError, r.content[0].text.includes('is a network folder')], [true, true]);
  } else assert.equal(await W.checkWorkspaceFolder(`/${dir('mine')}`, { network: false }), dir('mine'));
});
