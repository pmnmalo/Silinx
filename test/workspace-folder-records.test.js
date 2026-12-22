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
    await assert.rejects(W.checkWorkspaceFolder(f, { platform: 'win32', assistant: true }), { status: 403, message: `'${f}' is a network folder: the user chooses it in the interface (Change Folder…)` });
  // (a drive's folder is no network name, nor is a Unix path of two slashes)
  await assert.rejects(W.checkWorkspaceFolder('C:\\none\\such', { platform: 'win32', assistant: true }), e => e.status !== 403);
  if (process.platform === 'win32') {
    const r = await tool('\\\\server\\share');
    assert.deepEqual([r.isError, r.content[0].text.includes('is a network folder')], [true, true]);
  } else assert.equal(await W.checkWorkspaceFolder(`/${dir('mine')}`, { assistant: true }), dir('mine'));
});

test('#9058 a hidden folder and an application\'s data are chosen in the interface only', async () => {
  const said = f => `'${f}' is a hidden folder, an application's or a network's: the user chooses it in the interface (Change Folder…)`;
  const app = dir('home', '.app', 'plugins'), mine = dir('home', 'mine');
  fs.symlinkSync(path.join(base, 'home', '.app'), path.join(base, 'home', 'plain'), 'junction');
  const before = P.workspaceDir();
  for (const f of ['~/.app', '~/.app/plugins', '~/plain', '~/plain/plugins', '~/mine/../.app']) {
    const r = await tool(f);
    assert.deepEqual([r.isError, r.content[0].text], [true, `workspace_folder: ${said(f)}`]);
  }
  assert.equal(P.workspaceDir(), before, 'nothing changed');
  // (another folder of the user's: as before; the interface's Change Folder… takes a hidden one)
  assert.equal((await tool('~/mine')).isError, false);
  assert.equal(P.workspaceDir(), mine);
  assert.equal((await W.setWorkspaceFolder(app)).folder, app);
  // (the applications' data of this system's home)
  const data = { darwin: 'Library', win32: 'AppData' }[process.platform];
  if (data) {
    dir('home', data, 'Thing');
    assert.equal((await tool(`~/${data}/Thing`)).content[0].text, `workspace_folder: ${said(`~/${data}/Thing`)}`);
  }
});

test('#9058 the folders of each system that are the interface\'s only', () => {
  const on = (platform, home, temp) => f => W.interfaceOnly(f, { platform, home, temp });
  const mac = on('darwin', '/Users/user', '/private/var/folders/x/T'), linux = on('linux', '/home/user', '/tmp'), win = on('win32', 'C:\\Users\\user', 'C:\\Users\\user\\AppData\\Local\\Temp');
  for (const f of ['/Users/user/.a', '/Users/user/x/.a/b', '/Users/user/Library', '/Users/user/Library/Thing', '/Users/user/library/Thing', '/Volumes/Disk/.a', '/Users/user/Library/Mobile Documents/.a'])
    assert.equal(mac(f), true, f);
  for (const f of ['/Users/user/x', '/Users/user/Library2', '/Users/user/a.b', '/Users/user/x/Library', '/Users/user/Library/Mobile Documents/com~apple~CloudDocs/x', '/Users/user/Library/CloudStorage/Drive/x', '/private/var/folders/x/T/w'])
    assert.equal(mac(f), false, f);
  for (const f of ['/home/user/.config', '/home/user/.config/x']) assert.equal(linux(f), true, f);
  for (const f of ['/home/user/x', '/home/user/Library/x', '/tmp/x']) assert.equal(linux(f), false, f);
  for (const f of ['C:\\Users\\user\\AppData\\Roaming\\x', 'c:\\users\\user\\appdata', 'D:\\x\\.a', '\\\\server\\share', '\\\\?\\UNC\\server\\share'])
    assert.equal(win(f), true, f);
  for (const f of ['C:\\Users\\user\\Documents\\x', 'D:\\x', 'C:\\Users\\user\\AppData\\Local\\Temp\\x']) assert.equal(win(f), false, f);
});
