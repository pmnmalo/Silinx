// Two commits compared (#9240, core/git-compare.js): the files that differ between them and a file's text in each,
// through the system's git (server/git.js gitBetween) and GitHub's API (core/git-rest.js between, against
// test/fake-github.mjs), the same commits in both and the same answers, checked against git's own diff: a file changed,
// added, deleted, renamed (as it was, or changed too), the same in both, a binary one; the commits in either order, a
// commit and itself, a project with one commit; hidden files and the tools' outputs left out; no such commit.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { scratchEnv, startApp } from './server-helpers.js';
import { fakeGitHub } from './fake-github.mjs';
import { githubClient } from '../core/github-api.js';
import { restGit } from '../core/git-rest.js';
import { compareCommits, treeChanges } from '../core/git-compare.js';
import { betweenText, betweenWord } from '../core/git-messages.js';

const G = await import('../server/git.js');
const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const lines = (n, t = 'x') => Array.from({ length: n }, (_, i) => `-- ${t} ${i}\n`).join('');
const PJ = `${JSON.stringify({ name: 'two', device: { family: 'spartan3e', part: 'xc3s100e' }, top: 'a', files: [] }, null, 2)}\n`;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 0xff]), PNG2 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 9, 9, 0xff]);
// the commits: null, a file deleted
const COMMITS = [
  { 'silinx.json': PJ, 'src/a.vhd': lines(3), 'src/same.vhd': lines(4, 'same'), 'src/gone.vhd': 'gone\n', 'src/old.vhd': lines(10, 'old'), 'src/moved.v': lines(6, 'moved'), 'logo.png': PNG, '.hidden': 'a\n' },
  { 'src/a.vhd': `${lines(3)}-- week\n`, 'src/gone.vhd': null, 'src/later.vhd': 'later\n' },
  { 'src/old.vhd': null, 'src/new.vhd': `${lines(10, 'old')}-- renamed\n`, 'src/moved.v': null, 'lib/moved.v': lines(6, 'moved'), 'logo.png': PNG2, '.hidden': 'b\n', 'build/top.txt': 'made\n' },
];
const EXPECTED = [
  { path: 'lib/moved.v', state: 'renamed', from: 'src/moved.v' }, { path: 'logo.png', state: 'modified' }, { path: 'src/a.vhd', state: 'modified' },
  { path: 'src/gone.vhd', state: 'deleted' }, { path: 'src/later.vhd', state: 'new' }, { path: 'src/new.vhd', state: 'renamed', from: 'src/old.vhd' },
];
const BACK = [
  { path: 'logo.png', state: 'modified' }, { path: 'src/a.vhd', state: 'modified' }, { path: 'src/gone.vhd', state: 'new' }, { path: 'src/later.vhd', state: 'deleted' },
  { path: 'src/moved.v', state: 'renamed', from: 'lib/moved.v' }, { path: 'src/old.vhd', state: 'renamed', from: 'src/new.vhd' },
];

let tmp, dir;
const backs = {};   // each back end: { commits (their hashes, the oldest first), between(a, b), show(commit, path) }
before(async () => {
  tmp = fs.realpathSync(await scratchEnv('silinx-git-compare-'));
  fs.writeFileSync(path.join(tmp, 'gitconfig'), '[user]\n\tname = Ana Aluna\n\temail = ana@example.com\n[init]\n\tdefaultBranch = main\n');
  Object.assign(process.env, { GIT_CONFIG_GLOBAL: path.join(tmp, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1', HOME: tmp });
  dir = path.join(process.env.SILINX_WORKSPACE, 'two');
  fs.mkdirSync(dir, { recursive: true });
  sh(dir, 'init', '--quiet');
  const gh = fakeGitHub(), local = [], remote = [];
  gh.seed('ana/two');
  for (const [i, files] of COMMITS.entries()) {
    for (const [p, t] of Object.entries(files)) {
      const f = path.join(dir, p);
      if (t === null) { fs.rmSync(f); continue; }
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, t);
    }
    sh(dir, 'add', '-A', '-f'); sh(dir, 'commit', '--quiet', '-m', `c${i}`);
    local.push(sh(dir, 'rev-parse', 'HEAD').trim());
    remote.push(gh.commitFiles('ana/two', files, { message: `c${i}` }));
  }
  backs.git = { commits: local, between: (a, b) => G.gitBetween('two', a, b), show: (c, p) => G.gitShow('two', c, p) };
  const files = new Map(), meta = new Map();
  const rest = restGit({ client: githubClient({ fetch: gh.fetch, token: () => gh.token }),
    projects: { exists: async n => files.has(n), files: async n => ({ ...files.get(n) }), create: async (n, f) => { files.set(n, f); } },
    meta: { get: async n => meta.get(n) ?? null, set: async (n, m) => { meta.set(n, m); } } });
  await rest.clone({ url: 'https://github.com/ana/two' });
  backs.github = { commits: remote, between: (a, b) => rest.between('two', a, b), show: (c, p) => rest.show('two', c, p) };
});
after(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

for (const kind of ['git', 'github']) {
  test(`#9240 ${kind}: the files that differ between two commits, in either order, a renamed one with its name before`, async () => {
    const { commits: [first, week, last], between } = backs[kind];
    const r = await between(first, last);
    assert.deepEqual(r, { project: 'two', from: first, to: last, files: EXPECTED });
    assert.deepEqual((await between(last, first)).files, BACK);
    assert.deepEqual((await between(first, week)).files, [{ path: 'src/a.vhd', state: 'modified' }, { path: 'src/gone.vhd', state: 'deleted' }, { path: 'src/later.vhd', state: 'new' }]);
    // (a commit and itself; a short hash, the whole ones given back)
    assert.deepEqual(await between(first.slice(0, 7), first), { project: 'two', from: first, to: first, files: [] });
    await assert.rejects(between('HEAD~1', last), { message: 'not a commit: HEAD~1', hint: 'Give a commit\'s hash, as the history lists it.' });
    await assert.rejects(between(first, '--output=x'), { message: 'not a commit: --output=x' });
    await assert.rejects(between('0123456789', last), { message: 'no commit 0123456 in the project\'s repository', status: 404 });
  });

  test(`#9240 ${kind}: a file in two commits: changed, added, deleted, renamed (by either name), the same, in neither, binary`, async () => {
    const { commits: [first, , last], ...back } = backs[kind];
    const at = (p, a = first, b = last) => compareCommits(back, a, b, p);
    assert.deepEqual(await at('src/a.vhd'), { path: 'src/a.vhd', from: 'src/a.vhd', a: lines(3), b: `${lines(3)}-- week\n` });
    assert.deepEqual(await at('src/a.vhd', last, first), { path: 'src/a.vhd', from: 'src/a.vhd', a: `${lines(3)}-- week\n`, b: lines(3) });
    assert.deepEqual(await at('src/later.vhd'), { path: 'src/later.vhd', from: 'src/later.vhd', a: null, b: 'later\n' });
    assert.deepEqual(await at('src/gone.vhd'), { path: 'src/gone.vhd', from: 'src/gone.vhd', a: 'gone\n', b: null });
    const renamed = { path: 'src/new.vhd', from: 'src/old.vhd', a: lines(10, 'old'), b: `${lines(10, 'old')}-- renamed\n` };
    assert.deepEqual(await at('src/new.vhd'), renamed);
    assert.deepEqual(await at('src/old.vhd'), renamed);
    assert.deepEqual(await at('src/same.vhd'), { path: 'src/same.vhd', from: 'src/same.vhd', a: lines(4, 'same'), b: lines(4, 'same') });
    assert.deepEqual(await at('src/none.vhd'), { path: 'src/none.vhd', from: 'src/none.vhd', a: null, b: null });
    // (the project's first commit: nothing before)
    assert.deepEqual(await at('src/a.vhd', null, first), { path: 'src/a.vhd', from: 'src/a.vhd', a: null, b: lines(3) });
    await assert.rejects(at('logo.png'), e => /^'logo\.png' in the commit [0-9a-f]{7} is not a text file: it is neither shown nor compared$/.test(e.message) && e.status === 415);
    await assert.rejects(at('src/a.vhd', '0123456789'), { message: 'no commit 0123456 in the project\'s repository' });
  });
}

test('#9240 a project in a folder of a repository: its own files, by their paths in it; a file moved in from outside is new', async () => {
  const top = path.join(tmp, 'course'), own = path.join(top, 'lab');
  fs.mkdirSync(own, { recursive: true });
  sh(top, 'init', '--quiet');
  const put = (f, t) => fs.writeFileSync(path.join(top, f), t);
  put('lab/silinx.json', PJ); put('lab/a.vhd', 'a\n'); put('outside.vhd', lines(9)); put('notes.txt', 'n\n');
  sh(top, 'add', '-A'); sh(top, 'commit', '--quiet', '-m', '1');
  put('lab/a.vhd', 'b\n'); put('notes.txt', 'm\n'); fs.renameSync(path.join(top, 'outside.vhd'), path.join(own, 'in.vhd'));
  sh(top, 'add', '-A'); sh(top, 'commit', '--quiet', '-m', '2');
  const out = sh(own, 'diff', '-M', '--relative', '--name-only', 'HEAD~1', 'HEAD').trim().split('\n');
  assert.deepEqual(out, ['a.vhd', 'in.vhd'], 'git\'s own list');
  // (the workspace the repository: a project of it)
  const was = process.env.SILINX_WORKSPACE;
  process.env.SILINX_WORKSPACE = top;
  try {
    const [a, b] = ['HEAD~1', 'HEAD'].map(r => sh(top, 'rev-parse', r).trim());
    assert.deepEqual((await G.gitBetween('lab', a, b)).files, [{ path: 'a.vhd', state: 'modified' }, { path: 'in.vhd', state: 'new' }]);
  } finally { process.env.SILINX_WORKSPACE = was; }
});

test('#9240 treeChanges: files too unlike, of another extension or binary are no rename; one name per rename', async () => {
  const blobs = { a: lines(8, 'a'), a2: `${lines(8, 'a')}more\n`, z: 'other\n', bin: 'x\0y', bin2: 'x\0z' };
  const of = (x, y) => treeChanges(x, y, async sha => blobs[sha]);
  assert.deepEqual(await of({ 'a.vhd': 'a' }, { 'b.vhd': 'z' }), [{ path: 'a.vhd', state: 'deleted' }, { path: 'b.vhd', state: 'new' }]);
  assert.deepEqual(await of({ 'a.vhd': 'a' }, { 'b.v': 'a2' }), [{ path: 'a.vhd', state: 'deleted' }, { path: 'b.v', state: 'new' }]);
  assert.deepEqual(await of({ 'a.bin': 'bin' }, { 'b.bin': 'bin2' }), [{ path: 'a.bin', state: 'deleted' }, { path: 'b.bin', state: 'new' }]);
  assert.deepEqual(await of({ 'a.vhd': 'a' }, { 'b.vhd': 'a2', 'c.vhd': 'a' }), [{ path: 'b.vhd', state: 'new' }, { path: 'c.vhd', state: 'renamed', from: 'a.vhd' }]);
  assert.deepEqual(await of({}, {}), []);
});

test('#9240 the messages, and the server\'s route', async () => {
  const { commits: [first, , last] } = backs.git;
  const files = [{ path: 'a.vhd', state: 'modified' }, { path: 'c.vhd', state: 'renamed', from: 'b.vhd' }];
  assert.deepEqual(files.map(betweenWord), ['changed', 'renamed from b.vhd']);
  assert.equal(betweenText({ from: 'aaaaaaaaa', to: 'bbbbbbbbb', files }), '2 file(s) differ from aaaaaaa to bbbbbbb:\n  a.vhd (changed)\n  c.vhd (renamed from b.vhd)');
  assert.equal(betweenText({ from: 'aaaaaaaaa', to: 'bbbbbbbbb', files: [] }), 'No file differs between aaaaaaa and bbbbbbb.');
  const app = await startApp();
  try {
    const r = await app.call('GET', `/projects/two/git/between?from=${first}&to=${last}`);
    assert.deepEqual([r.status, r.body.files], [200, EXPECTED]);
  } finally { await app.close(); }
});
