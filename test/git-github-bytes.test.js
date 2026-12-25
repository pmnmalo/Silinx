// #10088 Git through GitHub's API on a server (SILINX_GIT=github, server/git-github.js) with files that are not UTF-8 text: a
// source saved in Latin-1 stays in the branch, committed as its bytes; a new picture committed; both the same after a clone and
// a pull; a file that cannot be read never taken as deleted, in the status or a commit, but named (the MCP's git tools too); a pull
// that has to turn a Latin-1 file into UTF-8 says so. Against the stand-in for GitHub (test/fake-github.mjs), no network.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { fakeGitHub } from './fake-github.mjs';
import { GIT_PT_PATTERNS } from '../web/js/i18n-git.js';
import './git-env.js';   // (git's own variables taken out, #10549)

const GH = await import('../server/git-github.js');
const P = await import('../server/projects.js');
const { handle } = await import('../server/mcp.js');
const PJ = `${JSON.stringify({ name: 'lab', top: 'm', files: [{ path: 'src/m.v', lang: 'verilog', role: 'design' }] }, null, 2)}\n`;
const REPO = 'pmalo/lab', URL_ = `https://github.com/${REPO}`, V = 'module m;\nwire a;\nendmodule\n// end\n';
const PNG = Buffer.of(0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 255, 254, 0x81), latin = t => Buffer.from(t, 'latin1');
const UNREADABLE = process.platform === 'win32' || process.getuid?.() === 0 ? 'no file mode refuses this user' : false;
const had = { token: process.env.GH_TOKEN, git: process.env.SILINX_GIT };
let tmp, gh, n = 0;
before(async () => {
  tmp = fs.realpathSync.native(await scratchEnv('silinx-gh-bytes-'));
  fs.writeFileSync(path.join(process.env.SILINX_CONFIG_DIR, 'config.json'), JSON.stringify({ mcp: { remotes: ['pmalo/*'] } }));
});
after(() => {
  GH.GITHUB_TESTING.fetch = null;
  for (const [k, v] of [['GH_TOKEN', had.token], ['SILINX_GIT', had.git]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  fs.rmSync(tmp, { recursive: true, force: true });
});
beforeEach(() => {
  gh = fakeGitHub();
  gh.seed(REPO, { 'silinx.json': PJ, 'src/m.v': V });
  GH.GITHUB_TESTING.fetch = gh.fetch;
  Object.assign(process.env, { SILINX_GIT: 'github', GH_TOKEN: gh.token });
});
const clone = async () => (await GH.gitClone({ url: URL_, name: `lab${++n}` })).project;
const at = (name, rel) => path.join(P.projectDir(name), rel);
const put = (name, rel, data) => { fs.mkdirSync(path.dirname(at(name, rel)), { recursive: true }); fs.writeFileSync(at(name, rel), data); };
const onGitHub = rel => { const r = gh.repos.get(REPO), f = r.trees.get(gh.commitOf(REPO, gh.head(REPO)).tree)[rel]; return f ? r.blobs.get(f.sha) : null; };
const changes = async name => (await GH.gitStatus(name)).files.map(f => `${f.state} ${f.path}`);
const mcp = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, data: r.structuredContent, isError: r.isError }; };

test('#10088 a source saved in Latin-1 stays in the branch, a new picture is committed: both as their bytes, the same after a clone and a pull', async () => {
  const a = await clone(), b = await clone(), L = latin('// sele\xe7\xe3o\nmodule m;\nendmodule\n');
  put(a, 'src/m.v', L); put(a, 'doc/p.png', PNG);
  assert.deepEqual(await changes(a), ['new doc/p.png', 'modified src/m.v']);
  const r = await GH.gitCommit(a, 'both');
  assert.equal(r.warnings, undefined);
  assert.deepEqual([onGitHub('src/m.v'), onGitHub('doc/p.png')], [L, PNG]);
  await GH.gitPull(b);
  const c = await clone();
  for (const x of [a, b, c]) assert.deepEqual([fs.readFileSync(at(x, 'src/m.v')), fs.readFileSync(at(x, 'doc/p.png')), await changes(x)], [L, PNG, []], x);
});

const SAID = 'src/m.v: could not be read (EACCES): its changes are not known nor committed; its version on GitHub stays as it is';
test('#10088 its warning in Portuguese', () => {
  const [re, pt] = GIT_PT_PATTERNS.find(([r]) => r.test(SAID));
  assert.equal(SAID.replace(re, pt), 'src/m.v: não foi possível ler (EACCES): as suas alterações não são conhecidas nem entram no commit; a sua versão no GitHub fica como está');
});

test('#10088 a file that cannot be read is never taken as deleted, in the status or a commit, but named; a pull changes nothing', { skip: UNREADABLE }, async () => {
  const a = await clone(), b = await clone();
  put(a, 'src/n.v', V);
  fs.chmodSync(at(a, 'src/m.v'), 0);
  try {
    const s = await GH.gitStatus(a);
    assert.deepEqual([s.files, s.warnings], [[{ path: 'src/n.v', state: 'new' }], [SAID]]);
    assert.ok((await mcp('git_status', { project: a })).text.endsWith(`\nWARNING: ${SAID}`));
    const c = await mcp('git_commit', { project: a, message: 'n' });
    assert.equal(c.isError, false, c.text);
    assert.ok(c.text.endsWith(`\nWARNING: ${SAID}`), c.text);
    assert.deepEqual([onGitHub('src/m.v')?.toString(), onGitHub('src/n.v')?.toString()], [V, V]);
    // (nothing else changed: said why)
    await assert.rejects(GH.gitCommit(a, 'none'), { message: 'nothing to commit: the project has no change since the last commit', hint: SAID });
    // (GitHub's new version of it: not written over the one that cannot be read)
    await GH.gitPull(b);
    put(b, 'src/m.v', `${V}// b\n`);
    await GH.gitCommit(b, 'b');
    await assert.rejects(GH.gitPull(a), { status: 500, message: 'src/m.v: could not be read (EACCES)' });
  } finally { fs.chmodSync(at(a, 'src/m.v'), 0o644); }
  assert.equal(fs.readFileSync(at(a, 'src/m.v'), 'utf8'), V);
  assert.deepEqual([(await GH.gitStatus(a)).warnings, await changes(a)], [undefined, []]);
});

test('#10088 a pull whose merge brings a character Latin-1 does not have: the file in UTF-8, its accents kept, said', async () => {
  const a = await clone(), b = await clone();
  put(a, 'src/m.v', latin(V.replace('module m;', 'module m; // sele\xe7\xe3o')));
  put(b, 'src/m.v', V.replace('// end', '// a → b'));
  await GH.gitCommit(b, 'arrow');
  const r = await GH.gitPull(a), line = 'src/m.v: saved in UTF-8 from now on: it was in Latin-1, which does not have \'→\'; its accents are kept.';
  assert.deepEqual([r.merged, r.warnings], [['src/m.v'], [line]]);
  assert.equal(fs.readFileSync(at(a, 'src/m.v'), 'utf8'), V.replace('module m;', 'module m; // seleção').replace('// end', '// a → b'));
});
