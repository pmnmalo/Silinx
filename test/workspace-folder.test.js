// The application's workspace folder changed (#8876, server/workspace-folder.js): its checks (missing, not a folder, not
// the user's, a link followed to its real folder, a system folder, the home and configuration folders, a project's
// folder), kept in config.json across restarts with SILINX_WORKSPACE winning over it, the folder browser, and the
// routes refused to a request without the token, with a relay's key (a follower's or a collaborator's), from another
// origin or site, or from another computer.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, writeConfig, startApp } from './server-helpers.js';

let tmp, envWs;
// (native: Windows's long names, as the server's fs.realpath gives them, never os.tmpdir()'s 8.3 ones, RUNNER~1, #9148)
// (a home of the file's own: the default workspace is in it, never the user's, #10624)
before(async () => {
  tmp = fs.realpathSync.native(await scratchEnv('silinx-workspace-folder-')); envWs = process.env.SILINX_WORKSPACE;
  process.env.HOME = process.env.USERPROFILE = path.join(tmp, 'home'); fs.mkdirSync(process.env.HOME);
});
after(() => { process.env.SILINX_WORKSPACE = envWs; fs.rmSync(tmp, { recursive: true, force: true }); });

const W = await import('../server/workspace-folder.js');
const P = await import('../server/projects.js');
const T = await import('../server/toolchain.js');
const dir = (...p) => { const d = path.join(tmp, ...p); fs.mkdirSync(d, { recursive: true }); return d; };
const refusal = async (given, status, message, opts) => assert.rejects(W.checkWorkspaceFolder(given, opts), e => {
  assert.deepEqual([e.status, e.message], [status, message]); return true;
});

test('#8876 the folder checked: an existing folder of the user\'s, kept as its real path', async () => {
  const d = dir('mine');
  assert.equal(await W.checkWorkspaceFolder(d), d);
  assert.equal(await W.checkWorkspaceFolder(`${d}/`), d);
  await refusal('', 400, 'give the folder');
  await refusal(42, 400, 'give the folder');
  await refusal('rel/folder', 400, '\'rel/folder\' is not an absolute path');
  await refusal(`${d}\nx`, 400, 'the folder\'s name has a control character');
  await refusal(path.join(tmp, 'none'), 404, `the folder '${path.join(tmp, 'none')}' does not exist`);
  fs.writeFileSync(path.join(tmp, 'a-file'), 'x');
  await refusal(path.join(tmp, 'a-file'), 400, `'${path.join(tmp, 'a-file')}' is not a folder`);
  // (not the user's: another user's uid; Windows has none)
  if (process.platform !== 'win32') await refusal(d, 403, `the folder '${d}' is not yours`, { uid: process.getuid() + 1 });
  // (a project's folder is not a workspace)
  const pj = dir('a-project');
  fs.writeFileSync(path.join(pj, 'silinx.json'), '{}');
  await refusal(pj, 400, `'${pj}' is a project's folder: choose the folder that holds the projects`);
  // (the home folder itself; a folder inside it is fine)
  await refusal(tmp, 403, `'${tmp}' is the home folder itself: choose a folder inside it`, { home: tmp });
  assert.equal(await W.checkWorkspaceFolder('~/mine', { home: tmp }), d);
  // (Silinx's configuration folder)
  await refusal(process.env.SILINX_CONFIG_DIR, 403, `'${fs.realpathSync.native(process.env.SILINX_CONFIG_DIR)}' is Silinx's configuration folder`);
});

test('#8876 a link: followed to its real folder, the real one checked and kept', async () => {
  const d = dir('real-ws');
  fs.symlinkSync(d, path.join(tmp, 'link-ws'));
  assert.equal(await W.checkWorkspaceFolder(path.join(tmp, 'link-ws')), d, 'the link\'s real folder');
  if (process.platform === 'win32') return;   // (no /usr nor / of the Unix's)
  // (a link to a system folder: the system folder refused, whatever the link's name)
  fs.symlinkSync('/usr', path.join(tmp, 'link-usr'));
  await refusal(path.join(tmp, 'link-usr'), 403, '\'/usr\' is a system folder');
  // (a link to a folder that is not the user's: refused as that folder)
  fs.symlinkSync('/', path.join(tmp, 'link-root'));
  await refusal(path.join(tmp, 'link-root'), 403, '\'/\' is a system folder');
});

test('#8876 never a system folder', () => {
  for (const f of ['/', '/usr', '/usr/local/x', '/etc', '/System/Library', '/private/etc', '/var/log', '/opt/homebrew'])
    assert.equal(W.systemFolderError(f, { platform: 'linux', home: '/home/user' }), `'${f}' is a system folder`, f);
  for (const f of ['C:\\', 'c:', 'C:\\Windows\\System32', 'D:\\Program Files (x86)\\x', 'C:\\ProgramData'])
    assert.equal(W.systemFolderError(f, { platform: 'win32', home: 'C:\\Users\\user' }), `'${f}' is a system folder`, f);
  assert.equal(W.systemFolderError('/home/user/Silinx-projects', { platform: 'linux', home: '/home/user' }), null);
  assert.equal(W.systemFolderError('C:\\Users\\user\\Silinx', { platform: 'win32', home: 'C:\\Users\\user' }), null);
  assert.equal(W.systemFolderError('/usrx', { platform: 'linux', home: '/home/user' }), null, 'a name that starts as a system folder\'s');
});

test('#8876 changed: kept in config.json (across restarts), SILINX_WORKSPACE winning over it', async () => {
  delete process.env.SILINX_WORKSPACE;
  try {
    assert.deepEqual(W.workspaceInfo(), { folder: W.defaultWorkspace(), source: 'default', changeable: true });
    const d = dir('chosen');
    const r = await W.setWorkspaceFolder(d);
    assert.deepEqual(r, { folder: d, source: 'chosen', changeable: true, was: W.defaultWorkspace() });
    assert.equal(P.workspaceDir(), d);
    assert.equal(JSON.parse(fs.readFileSync(T.configPath(), 'utf8')).workspace, d, 'in config.json');
    assert.equal(T.workspaceSetting(), d);
    // (Toolchain Settings sends it back unchanged, never another: its own route's)
    await assert.rejects(T.saveConfig({ workspace: '/elsewhere' }, { fromApi: true }), { status: 403 });
    // (a refused folder changes nothing)
    await assert.rejects(W.setWorkspaceFolder(path.join(tmp, 'none')), { status: 404 });
    assert.equal(P.workspaceDir(), d);
    // (SILINX_WORKSPACE wins, and the folder is not changed from the page then)
    process.env.SILINX_WORKSPACE = envWs;
    assert.deepEqual(W.workspaceInfo(), { folder: envWs, source: 'environment', changeable: false });
    assert.equal(P.workspaceDir(), envWs);
    await assert.rejects(W.setWorkspaceFolder(dir('other')), e => e.status === 409
      && e.message === `the workspace folder is set by SILINX_WORKSPACE (${envWs}): it is changed where Silinx is started`);
  } finally {
    process.env.SILINX_WORKSPACE = envWs;
    await writeConfig({});
  }
});

test('#8876 the folder browser: a folder\'s folders, no file, no hidden folder, no link', async () => {
  const b = dir('browse');
  dir('browse', 'beta'); dir('browse', 'Alpha'); dir('browse', '.hidden');
  fs.writeFileSync(path.join(b, 'file.txt'), 'x');
  fs.symlinkSync(path.join(b, 'beta'), path.join(b, 'link'));
  const r = await W.browseFolders(b);
  assert.deepEqual([r.path, r.parent, r.folders], [b, tmp, ['Alpha', 'beta']]);
  assert.equal((await W.browseFolders('/')).parent, null);
  await assert.rejects(W.browseFolders(path.join(tmp, 'none')), { status: 404, message: `the folder '${path.join(tmp, 'none')}' does not exist` });
  await assert.rejects(W.browseFolders('rel'), { status: 400, message: '\'rel\' is not an absolute path' });
  // (no folder given: the workspace's, else the home when it is not made yet)
  assert.equal((await W.browseFolders('', { env: { SILINX_WORKSPACE: b } })).path, b);
  assert.equal((await W.browseFolders('', { env: { SILINX_WORKSPACE: path.join(tmp, 'none') }, home: b })).path, b);
});

test('#8876 from this computer only', () => {
  for (const a of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) assert.equal(W.fromThisComputer({ socket: { remoteAddress: a } }), true, a);
  for (const a of ['203.0.113.20', '::ffff:198.51.100.2', '', undefined]) assert.equal(W.fromThisComputer({ socket: { remoteAddress: a } }), false, String(a));
});

test('#8876 the routes: the token\'s holder only; a relay\'s key (a follower\'s, a collaborator\'s), another origin or site refused', async () => {
  const key = 'k'.repeat(24), token = 'the-token-8876';
  await writeConfig({ relay: { key } });
  delete process.env.SILINX_WORKSPACE;
  const app = await startApp({ token });
  try {
    const d = dir('routed');
    const tok = { 'X-Silinx-Token': token };
    const refusedWith = async (headers, error) => {
      const r = await app.call('PUT', '/workspace', { folder: d }, headers);
      assert.deepEqual([r.status, r.body.error], [403, error], JSON.stringify(headers));
      const g = await app.call('GET', `/workspace/folders?path=${encodeURIComponent(tmp)}`, undefined, headers);
      assert.deepEqual([g.status, g.body.error], [403, error], JSON.stringify(headers));
    };
    const needsToken = 'this Silinx server needs its token: open the URL it printed at start-up';
    await refusedWith({}, needsToken);
    await refusedWith({ 'X-Silinx-Token': key }, needsToken);   // (the relay's key opens a room, never the API)
    await refusedWith({ ...tok, 'Sec-Fetch-Site': 'cross-site' }, 'cross-site request refused');
    await refusedWith({ ...tok, 'Sec-Fetch-Site': 'same-site' }, 'cross-site request refused');
    const o = await app.call('PUT', '/workspace', { folder: d }, { ...tok, Origin: 'http://evil.example' });
    assert.deepEqual([o.status, o.body.error], [403, 'cross-origin request refused']);
    assert.notEqual(P.workspaceDir(), d, 'nothing changed');
    // (the owner's page)
    let r = await app.call('GET', `/workspace/folders?path=${encodeURIComponent(path.join(tmp, 'browse'))}`, undefined, tok);
    assert.deepEqual([r.status, r.body.folders], [200, ['Alpha', 'beta']]);
    r = await app.call('PUT', '/workspace', { folder: path.join(tmp, 'none') }, tok);
    assert.deepEqual([r.status, r.body.error], [404, `the folder '${path.join(tmp, 'none')}' does not exist`]);
    r = await app.call('PUT', '/workspace', { folder: d }, tok);
    assert.equal(r.status, 200);
    assert.deepEqual([r.body.folder, r.body.source, r.body.changeable], [d, 'chosen', true]);
    assert.deepEqual((await app.call('GET', '/workspace', undefined, tok)).body, { folder: d, source: 'chosen', changeable: true });
    assert.equal(P.workspaceDir(), d);
  } finally {
    await app.close();
    process.env.SILINX_WORKSPACE = envWs;
    await writeConfig({});
  }
});
