// The MCP's workspace_folder (#8876): the workspace folder said, and changed as the Start page's Change Folder… changes it
// (server/workspace-folder.js setWorkspaceFolder), with the route's checks and messages; SILINX_WORKSPACE winning.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, writeConfig } from './server-helpers.js';

let tmp, envWs;
// (native: Windows's long names, as the server's fs.realpath gives them, never os.tmpdir()'s 8.3 ones, RUNNER~1, #9148)
before(async () => { tmp = fs.realpathSync.native(await scratchEnv('silinx-mcp-workspace-')); envWs = process.env.SILINX_WORKSPACE; });
after(() => { process.env.SILINX_WORKSPACE = envWs; fs.rmSync(tmp, { recursive: true, force: true }); });

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${message}`); };

test('#8876 workspace_folder: said, with where it comes from', async () => {
  const r = await ok('workspace_folder');
  // (the workspace's path named as every tool names it, #3418)
  assert.equal(r.text, 'The workspace folder is <workspace> (SILINX_WORKSPACE).');
  assert.deepEqual(r.data, { folder: '<workspace>', source: 'environment', changeable: false });
});

test('#8876 workspace_folder: SILINX_WORKSPACE\'s is not changed', async () => {
  const d = path.join(tmp, 'other'); fs.mkdirSync(d);
  await fails('workspace_folder', { folder: d }, `the workspace folder is set by SILINX_WORKSPACE (${envWs}): it is changed where Silinx is started`.replace(envWs, '<workspace>'));
});

test('#8876 workspace_folder: changed as Change Folder… changes it, its refusals the route\'s', async () => {
  delete process.env.SILINX_WORKSPACE;
  // (a home of the test's own, outside its folders: Windows's temporary folder is in the user's home, #9148)
  const homes = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  process.env.HOME = process.env.USERPROFILE = path.join(tmp, 'home'); fs.mkdirSync(process.env.HOME);
  try {
    // (a folder in the home said from it: never the user's name, #3418)
    assert.equal((await ok('workspace_folder')).text, 'The workspace folder is ~/Silinx-projects (the default).');
    const d = path.join(tmp, 'chosen'); fs.mkdirSync(d);
    fs.symlinkSync(d, path.join(tmp, 'link'));
    const r = await ok('workspace_folder', { folder: path.join(tmp, 'link') });
    assert.equal(r.text, `The workspace folder is now ${d} (was ~/Silinx-projects).`);
    assert.deepEqual(r.data, { folder: d, source: 'chosen', changeable: true, was: '~/Silinx-projects' });
    assert.equal(P.workspaceDir(), d);
    // (now the workspace: named so)
    assert.equal((await ok('workspace_folder')).text, 'The workspace folder is <workspace> (chosen in Open Project or by workspace_folder).');
    assert.equal((await ok('workspace_folder', { folder: d })).text, 'The workspace folder is <workspace>: unchanged.');
    // (the projects listed are the new folder's)
    await ok('new_project', { name: 'inchosen', start: 'circuit' });
    assert.ok(fs.existsSync(path.join(d, 'inchosen', 'silinx.json')));
    assert.equal((await ok('list_projects')).data.workspace, '<workspace>');
    // (the route's refusals)
    await fails('workspace_folder', { folder: path.join(tmp, 'none') }, `the folder '${path.join(tmp, 'none')}' does not exist`);
    await fails('workspace_folder', { folder: 'relative' }, '\'relative\' is not an absolute path');
    await fails('workspace_folder', { folder: path.join(d, 'inchosen') }, '\'<workspace>/inchosen\' is a project\'s folder: choose the folder that holds the projects');
    const sys = process.platform === 'win32' ? 'C:\\Windows' : '/usr';
    await fails('workspace_folder', { folder: sys }, `'${sys}' is a system folder`);
    await fails('workspace_folder', { folder: '' }, 'give the folder');
    assert.equal(P.workspaceDir(), d, 'nothing changed by a refusal');
  } finally {
    for (const [k, v] of Object.entries(homes)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    process.env.SILINX_WORKSPACE = envWs;
    await writeConfig({});
  }
});

test('#8876 #8918 new_project and new_project_from_example make the project in the folder workspace_folder chose (the Start page\'s Change Folder…)', async () => {
  delete process.env.SILINX_WORKSPACE;
  // (a home of the test's own: the default workspace is in it, never the user's, #10624)
  const homes = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  process.env.HOME = process.env.USERPROFILE = path.join(tmp, 'home-located'); fs.mkdirSync(process.env.HOME);
  try {
    const d = path.join(tmp, 'location'); fs.mkdirSync(d);
    await ok('workspace_folder', { folder: d });
    await ok('new_project', { name: 'located', start: 'single', board: 'basys2' });
    await ok('new_project_from_example', { example: 'gates-fpga', name: 'locatedgates' });
    assert.deepEqual(['located', 'locatedgates'].map((n) => fs.existsSync(path.join(d, n, 'silinx.json'))), [true, true]);
    assert.deepEqual((await ok('list_projects')).data.projects.map((p) => p.name).sort(), ['located', 'locatedgates']);
  } finally {
    for (const [n, v] of Object.entries(homes)) if (v === undefined) delete process.env[n]; else process.env[n] = v;
    process.env.SILINX_WORKSPACE = envWs;
    await writeConfig({});
  }
});
