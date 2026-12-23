// A commit's own Compare in Git ▸ History… (#9812): the commit before is its first parent, as git (server/git.js gitLog)
// or GitHub's API (core/git-rest.js log, against test/fake-github.mjs) says, not the next one of the list: after a merge
// the list mixes both sides' commits by date, and the oldest listed has none after it in a longer history. A real
// repository, checked against git's own `commit^1`; the first commit of all has none before.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { scratchEnv } from './server-helpers.js';
import { fakeGitHub } from './fake-github.mjs';
import { githubClient } from '../core/github-api.js';
import { restGit } from '../core/git-rest.js';
import { compareCommits } from '../core/git-compare.js';

const G = await import('../server/git.js');
const PJ = `${JSON.stringify({ name: 'merged', device: { family: 'spartan3e', part: 'xc3s100e' }, top: 'a', files: [] }, null, 2)}\n`;
let tmp;
const git = (dir, args, input, day) => execFileSync('git', args, { cwd: dir, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, ...(day ? { GIT_AUTHOR_DATE: `2026-01-0${day}T10:00:00Z`, GIT_COMMITTER_DATE: `2026-01-0${day}T10:00:00Z` } : {}) } }).trim();
const back = (name) => ({ between: (a, b) => G.gitBetween(name, a, b), show: (c, p) => G.gitShow(name, c, p) });
const project = (name) => { const dir = path.join(process.env.SILINX_WORKSPACE, name); fs.mkdirSync(dir, { recursive: true }); git(dir, ['init', '--quiet']); return dir; };
before(async () => {
  tmp = fs.realpathSync(await scratchEnv('silinx-git-parent-'));
  fs.writeFileSync(path.join(tmp, 'gitconfig'), '[user]\n\tname = Ana Aluna\n\temail = ana@example.com\n[init]\n\tdefaultBranch = main\n');
  Object.assign(process.env, { GIT_CONFIG_GLOBAL: path.join(tmp, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1', HOME: tmp });
});
after(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

// what History…'s Compare shows of a commit's file: as it was in the commit before, then in it
const own = (b, c, p) => compareCommits(b, c.parent, c.commit, p);

test('#9812 git: after a merge, a commit is compared with its first parent, not with the other side\'s commit listed next', async () => {
  const dir = project('merged');
  const put = (f, t) => fs.writeFileSync(path.join(dir, f), t);
  const commit = (m, day) => { git(dir, ['add', '-A']); git(dir, ['commit', '--quiet', '-m', m], '', day); return git(dir, ['rev-parse', 'HEAD']); };
  put('silinx.json', PJ); put('a.vhd', 'a\n'); put('b.vhd', 'b\n'); const first = commit('first', 1);
  put('a.vhd', 'a\nana 1\n'); const ana1 = commit('ana 1', 2);
  git(dir, ['switch', '--quiet', '-c', 'rui', first]); put('b.vhd', 'b\nrui\n'); const rui = commit('rui', 3);
  git(dir, ['switch', '--quiet', 'main']); put('a.vhd', 'a\nana 1\nana 2\n'); const ana2 = commit('ana 2', 4);
  git(dir, ['merge', '--quiet', '--no-ff', '-m', 'merge', 'rui'], '', 5);
  const log = await G.gitLog('merged', { limit: 200 });
  // (the list by date: Rui's between Ana's two)
  assert.deepEqual(log.map((c) => [c.message, c.parent]), [['merge', ana2], ['ana 2', ana1], ['rui', first], ['ana 1', first], ['first', null]]);
  for (const c of log.slice(0, -1)) assert.equal(c.parent, git(dir, ['rev-parse', `${c.commit}^1`]), `${c.message}: git's own first parent`);
  const b = back('merged'), of = (h) => log.find((c) => c.commit === h);
  assert.deepEqual(await own(b, of(ana2), 'a.vhd'), { path: 'a.vhd', from: 'a.vhd', a: 'a\nana 1\n', b: 'a\nana 1\nana 2\n' });
  assert.deepEqual(await own(b, of(rui), 'b.vhd'), { path: 'b.vhd', from: 'b.vhd', a: 'b\n', b: 'b\nrui\n' });
  // the merge: what it brought from Rui's side; the first commit of all: nothing before
  assert.deepEqual(await own(b, log[0], 'b.vhd'), { path: 'b.vhd', from: 'b.vhd', a: 'b\n', b: 'b\nrui\n' });
  assert.deepEqual(await own(b, of(first), 'a.vhd'), { path: 'a.vhd', from: 'a.vhd', a: null, b: 'a\n' });
});

test('#9812 git: the oldest commit listed of a longer history has its own parent, not listed', async () => {
  const dir = project('long');
  const no = (i) => String(i).padStart(3, '0');
  let s = '';
  for (let i = 1; i <= 205; i++) s += `commit refs/heads/main\ncommitter Ana Aluna <ana@example.com> ${1767225600 + i} +0000\ndata 3\n${no(i)}\n${i === 1 ? `M 100644 inline silinx.json\ndata ${PJ.length}\n${PJ}\n` : ''}M 100644 inline a.vhd\ndata 4\n${no(i)}\n\n`;
  git(dir, ['fast-import', '--quiet'], s); git(dir, ['reset', '--quiet', '--hard', 'main']);
  const log = await G.gitLog('long', { limit: 200 });
  assert.equal(log.length, 200);
  const last = log.at(-1);
  assert.deepEqual([last.message, last.parent], ['006', git(dir, ['rev-parse', `${last.commit}^1`])]);
  assert.deepEqual(await own(back('long'), last, 'a.vhd'), { path: 'a.vhd', from: 'a.vhd', a: '005\n', b: '006\n' });
});

test('#9812 GitHub\'s API: the first parent, after a merge and at the end of a shorter list', async () => {
  const gh = fakeGitHub(), REPO = 'ana/merged';
  gh.seed(REPO, { 'silinx.json': PJ, 'a.vhd': 'a\n', 'b.vhd': 'b\n' });
  const first = gh.head(REPO);
  const ana1 = gh.commitFiles(REPO, { 'a.vhd': 'a\nana 1\n' }, { message: 'ana 1' });
  gh.repos.get(REPO).refs.set('rui', first);
  const rui = gh.commitFiles(REPO, { 'b.vhd': 'b\nrui\n' }, { message: 'rui', branch: 'rui' });
  const ana2 = gh.commitFiles(REPO, { 'a.vhd': 'a\nana 1\nana 2\n' }, { message: 'ana 2' });
  gh.commitFiles(REPO, { 'b.vhd': 'b\nrui\n' }, { message: 'merge', merge: rui });
  const files = new Map(), meta = new Map();
  const rest = restGit({ client: githubClient({ fetch: gh.fetch, token: () => gh.token }),
    projects: { exists: async (n) => files.has(n), files: async (n) => ({ ...files.get(n) }), create: async (n, f) => { files.set(n, f); } },
    meta: { get: async (n) => meta.get(n) ?? null, set: async (n, m) => { meta.set(n, m); } } });
  await rest.clone({ url: `https://github.com/${REPO}` });
  const b = { between: (x, y) => rest.between('merged', x, y), show: (c, p) => rest.show('merged', c, p) };
  const log = await rest.log('merged', { limit: 200 });
  assert.deepEqual(log.map((c) => [c.message, c.parent]), [['merge', ana2], ['ana 2', ana1], ['rui', first], ['ana 1', first], ['Initial commit', null]]);
  assert.deepEqual(await own(b, log[1], 'a.vhd'), { path: 'a.vhd', from: 'a.vhd', a: 'a\nana 1\n', b: 'a\nana 1\nana 2\n' });
  assert.deepEqual(await own(b, log[4], 'a.vhd'), { path: 'a.vhd', from: 'a.vhd', a: null, b: 'a\n' });
  const short = await rest.log('merged', { limit: 2 });
  assert.deepEqual(short.map((c) => c.parent), [ana2, ana1]);
  assert.equal((await own(b, short[1], 'a.vhd')).a, 'a\nana 1\n');
});
