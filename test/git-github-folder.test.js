// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project's record with SILINX_GIT=github (server/git-github.js) when its workspace is reached two ways, by a link to it
// and by its real folder (#9546): cloned by one, its status, commit and push by the other; a record of before, named
// from the link, read still; of two, the last written; against a stand-in for GitHub (test/fake-github.mjs), no network.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { fakeGitHub } from './fake-github.mjs';
import './git-env.js';   // (git's own variables taken out, #10549)

const GH = await import('../server/git-github.js');
const P = await import('../server/projects.js');
const PJ = `${JSON.stringify({ name: 'lab', top: 'm', files: [{ path: 'src/m.v', lang: 'verilog', role: 'design' }] }, null, 2)}\n`;
const V = 'module m(input a, output y);\nassign y = a;\nendmodule\n';
const had = { token: process.env.GH_TOKEN, git: process.env.SILINX_GIT };
let tmp, real, link, records, gh, n = 0;
before(async () => { tmp = fs.realpathSync.native(await scratchEnv('silinx-gh-folder-')); });
after(() => {
  GH.GITHUB_TESTING.fetch = null;
  for (const [k, v] of [['GH_TOKEN', had.token], ['SILINX_GIT', had.git]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  fs.rmSync(tmp, { recursive: true, force: true });
});
beforeEach(() => {
  const at = path.join(tmp, `t${++n}`);
  [real, link] = [path.join(at, 'real'), path.join(at, 'link')];
  fs.mkdirSync(real, { recursive: true });
  fs.symlinkSync(real, link, 'junction');   // (a junction on Windows, which asks for no privilege)
  process.env.SILINX_CONFIG_DIR = path.join(at, 'cfg');
  records = path.join(at, 'cfg', 'github-git');
  gh = fakeGitHub();
  gh.seed('pmalo/lab', { 'silinx.json': PJ, 'src/m.v': V });
  GH.GITHUB_TESTING.fetch = gh.fetch;
  Object.assign(process.env, { SILINX_GIT: 'github', GH_TOKEN: gh.token });
});
const use = (folder) => { process.env.SILINX_WORKSPACE = folder; };
const recordOf = (folder) => path.join(records, crypto.createHash('sha256').update(folder).digest('hex').slice(0, 16), 'lab.json');
const kept = () => fs.readdirSync(records, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath ?? e.path, e.name));
// the project changed, committed and pushed: GitHub's repository has it
async function commits(text) {
  await P.writeFile('lab', 'src/m.v', text);
  await GH.gitCommit('lab', 'a change');
  await GH.gitPush('lab');
  const s = await GH.gitStatus('lab');
  assert.deepEqual([s.repository, s.ahead, s.files.length], [true, 0, 0]);
}

for (const [first, then] of [['link', 'real'], ['real', 'link']]) {
  test(`#9546 cloned with the workspace's ${first} folder, then its ${then} one: in its repository still, committed and pushed`, async () => {
    const folders = { link, real };
    use(folders[first]);
    await GH.gitClone({ url: 'https://github.com/pmalo/lab' });
    use(folders[then]);
    assert.equal((await GH.gitStatus('lab')).repository, true);
    const head = gh.head('pmalo/lab');
    await commits(`${V}// by the ${then}\n`);
    assert.notEqual(gh.head('pmalo/lab'), head);
    assert.deepEqual(kept(), [recordOf(real)]);
  });
}

test('#9546 a record of before, named from the link: read, committed on, then found by the real folder; a rename takes it along', async () => {
  use(link);
  await GH.gitClone({ url: 'https://github.com/pmalo/lab' });
  const before = () => { fs.mkdirSync(path.dirname(recordOf(link)), { recursive: true }); fs.renameSync(recordOf(real), recordOf(link)); };
  before();
  assert.equal((await GH.gitStatus('lab')).repository, true);
  await commits(`${V}// after the update\n`);
  use(real);
  assert.equal((await GH.gitStatus('lab')).repository, true);
  assert.deepEqual(kept(), [recordOf(real)]);
  before();
  use(link);
  await GH.moveGithubMeta('lab', 'lab2');
  assert.deepEqual(kept(), [path.join(path.dirname(recordOf(real)), 'lab2.json')]);
});

test('#9546 two records of before, the link\'s and the real folder\'s: the last written', async () => {
  use(link);
  await GH.gitClone({ url: 'https://github.com/pmalo/lab' });
  const good = fs.readFileSync(recordOf(real), 'utf8'), other = JSON.stringify({ ...JSON.parse(good), marked: true });
  for (const last of [link, real]) {
    for (const [f, text] of [[link, last === link ? good : other], [real, last === real ? good : other]]) {
      fs.mkdirSync(path.dirname(recordOf(f)), { recursive: true });
      fs.writeFileSync(recordOf(f), text);
      const t = f === last ? 2000 : 1000;
      fs.utimesSync(recordOf(f), t, t);
    }
    assert.equal((await GH.gitStatus('lab')).repository, true);
    assert.deepEqual(kept(), [recordOf(real)]);
    assert.equal(fs.readFileSync(recordOf(real), 'utf8'), good);
  }
});

test('#9546 a record of before, named from the default folder, a link: found when its real folder is the one chosen', async () => {
  const home = Object.fromEntries(['HOME', 'USERPROFILE'].map((k) => [k, process.env[k]]));
  process.env.HOME = process.env.USERPROFILE = path.dirname(real);
  try {
    const { defaultWorkspace } = await import('../server/workspace-folder.js');
    fs.symlinkSync(real, defaultWorkspace(), 'junction');
    use(real);
    await GH.gitClone({ url: 'https://github.com/pmalo/lab' });
    const old = recordOf(defaultWorkspace());
    fs.mkdirSync(path.dirname(old), { recursive: true });
    fs.renameSync(recordOf(real), old);
    assert.equal((await GH.gitStatus('lab')).repository, true);
    assert.deepEqual(kept(), [recordOf(real)]);
  } finally { for (const [k, v] of Object.entries(home)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } }
});
