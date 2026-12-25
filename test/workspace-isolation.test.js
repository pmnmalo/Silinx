// #10624 A test run never has the user's own workspace: a test that forgot its scratch set-up, or did not await it, made its
// projects in it. server/workspace-folder.js refuseUserWorkspaceInTests, asked by every use of the workspace (server/projects.js
// workspaceDir): under node --test (or a *.test.js file run alone) the account's ~/Silinx-projects and the folder chosen in the
// account's own configuration are refused, as its configuration is (#3420, test/config-isolation.test.js).
// The user's own folders are never read nor written here: their paths are compared, and the child's account is a stand-in.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { refuseUserWorkspaceInTests } from '../server/workspace-folder.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const message = (dir) => `a test run does not use the user's own workspace (${dir}): set SILINX_WORKSPACE to a temporary folder (test/server-helpers.js scratchEnv, awaited)`;
let tmp;
before(() => { tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-workspace-isolation-'))); });
after(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

test('#10624 the account\'s own workspace is refused to a test run, SILINX_WORKSPACE naming it too; a folder of the test\'s, Silinx itself or SILINX_TEST_REAL_CONFIG=1: allowed', () => {
  const own = path.join(os.userInfo().homedir, 'Silinx-projects'), config = path.join(tmp, 'cfg'), T = { NODE_TEST_CONTEXT: 'child-v8' };
  for (const ctx of [{ env: T, execArgv: [] }, { env: { ...T, SILINX_WORKSPACE: own }, execArgv: [] }, { env: {}, execArgv: ['--test'] }, { env: {}, execArgv: [], script: path.join(ROOT, 'test', 'x.test.js') }])
    assert.throws(() => refuseUserWorkspaceInTests({ script: '', config, ...ctx, dir: own }), { message: message(own) });
  const allowed = (o) => assert.equal(refuseUserWorkspaceInTests({ execArgv: [], script: '', config, ...o }), undefined);
  allowed({ env: { ...T, SILINX_WORKSPACE: tmp }, dir: path.join(tmp, 'ws') });
  allowed({ env: { ...T, SILINX_WORKSPACE: tmp }, dir: path.join(tmp, 'home', 'Silinx-projects') });
  allowed({ env: {}, script: path.join(ROOT, 'bin', 'silinx.js'), dir: own });
  allowed({ env: { ...T, SILINX_TEST_REAL_CONFIG: '1' }, dir: own });
});

// a child whose account's home is a temporary folder: a project's folder asked for, and a project made
test('#10624 end to end: a test with no set-up gets no project\'s folder and makes no project, in the default workspace or the one chosen; with its own, or no test, it does', () => {
  const home = path.join(tmp, 'account'), chosen = path.join(tmp, 'chosen'), stub = path.join(tmp, 'stub-home.mjs');
  for (const d of [path.join(home, '.silinx'), chosen]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(stub, `import os from 'node:os';\nconst u = os.userInfo;\nos.userInfo = (...a) => ({ ...u(...a), homedir: ${JSON.stringify(home)} });\n`);
  const script = `const P = await import(${JSON.stringify(pathToFileURL(path.join(ROOT, 'server', 'projects.js')).href)});
    const said = async (f) => { try { return await f(); } catch (e) { return e.message; } };
    const { createProject } = await import(${JSON.stringify(pathToFileURL(path.join(ROOT, 'server', 'project-create.js')).href)});
    console.log(JSON.stringify([await said(() => P.projectDir('Left')), await said(async () => { await createProject({ name: 'Left' }); return 'made'; })]));`;
  const run = (extra) => {
    const r = spawnSync(process.execPath, ['--import', pathToFileURL(stub).href, '--input-type=module', '-e', script],
      { encoding: 'utf8', env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, TMPDIR: process.env.TMPDIR, HOME: home, USERPROFILE: home, ...extra } });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  const T = { NODE_TEST_CONTEXT: 'child-v8' }, own = path.join(home, 'Silinx-projects');
  assert.deepEqual(run(T), [message(own), message(own)]);
  assert.equal(fs.existsSync(own), false, 'nothing made');
  // (one chosen in the account's own configuration)
  fs.writeFileSync(path.join(home, '.silinx', 'config.json'), JSON.stringify({ workspace: chosen }));
  assert.deepEqual(run(T), [message(chosen), message(chosen)]);
  assert.deepEqual(fs.readdirSync(chosen), []);
  // (the test's own folder; Silinx itself, no test)
  const ws = path.join(tmp, 'ws');
  assert.deepEqual(run({ ...T, SILINX_WORKSPACE: ws, SILINX_CONFIG_DIR: path.join(tmp, 'cfg') }), [path.join(ws, 'Left'), 'made']);
  assert.deepEqual(run({}), [path.join(chosen, 'Left'), 'made']);
});
