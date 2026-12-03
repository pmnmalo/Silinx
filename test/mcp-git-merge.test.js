// The MCP server's drawings' diffs and conflicts (#3197, server/mcp-git.js) through the system's git, against a local
// bare repository: git_diff of a state diagram by its objects (the last commit to now, a commit to a commit) and of an
// HDL file by its lines; git_pull's conflict of a drawing named with each object's id, then resolved with `resolve`;
// a choice that is neither mine nor theirs refused. A text file's conflict (#4214): each hunk named with its id, its line
// and both sides' lines, then resolved per hunk (both, a text), merged by its lines; a bad choice refused.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { scratchEnv, ROOT } from './server-helpers.js';

let tmp, ws, bare;
const G = await import('../server/git.js');
const { handle } = await import('../server/mcp.js');
const FSM = 'src/traffic.fsm.json';
const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const edit = (dir, fn) => { const f = path.join(dir, FSM); const m = JSON.parse(fs.readFileSync(f, 'utf8')); fn(m); fs.writeFileSync(f, `${JSON.stringify(m, null, 2)}\n`); };
const t1 = (m) => m.transitions.find((x) => x.id === 't1');

before(async () => {
  tmp = fs.realpathSync(await scratchEnv('silinx-mcp-git-merge-'));
  // (the projects the MCP clones here pushed by it: their owner in mcp.remotes, #6982)
  fs.writeFileSync(path.join(process.env.SILINX_CONFIG_DIR, 'config.json'), JSON.stringify({ mcp: { remotes: ['local/*'] } }));
  ws = process.env.SILINX_WORKSPACE;
  fs.writeFileSync(path.join(tmp, 'gitconfig'), '[user]\n\tname = Ana Aluna\n\temail = ana@example.com\n[init]\n\tdefaultBranch = main\n');
  Object.assign(process.env, { GIT_CONFIG_GLOBAL: path.join(tmp, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1', HOME: tmp });
  G.GIT_TESTING.localRemotes = true;
  bare = path.join(tmp, 'traffic.git');
  fs.mkdirSync(bare);
  sh(bare, 'init', '--quiet', '--bare');
  sh(bare, 'symbolic-ref', 'HEAD', 'refs/heads/main');
  const seed = path.join(tmp, 'seed');
  fs.cpSync(path.join(ROOT, 'examples', 'traffic-fpga'), seed, { recursive: true });
  sh(seed, 'init', '--quiet');
  sh(seed, 'add', '-A');
  sh(seed, 'commit', '--quiet', '-m', 'Starter');
  sh(seed, 'push', '--quiet', bare, 'HEAD:main');
  await ok('git', { action: 'clone', url: bare, name: 'traffic' });
});
after(() => { G.GIT_TESTING.localRemotes = false; fs.rmSync(tmp, { recursive: true, force: true }); });

test('git: a state diagram by its objects (the last commit to now, a commit to a commit), an HDL file by its lines', async () => {
  const dir = path.join(ws, 'traffic');
  assert.equal((await ok('git', { action: 'diff', project: 'traffic', path: FSM })).text, `${FSM}, the last commit to now: no change.`);
  edit(dir, (m) => { m.states[0].x += 20; m.transitions.find((x) => x.id === 't2').cond = 'night and req'; m.transitions = m.transitions.filter((x) => x.id !== 't8'); });
  const d = await ok('git', { action: 'diff', project: 'traffic', path: FSM });
  const lines = d.text.split('\n');
  assert.deepEqual(lines, [`${FSM}, the last commit to now: 3 change(s).`, '  removed transitions/t8', '  moved states/s1 (CARS)', '  changed transitions/t2: cond']);
  assert.deepEqual(d.data.diff.moved, [{ coll: 'states', key: 's1', fields: ['x'] }]);
  await ok('git', { action: 'commit', project: 'traffic', message: 'Night' });
  const log = (await ok('git', { action: 'log', project: 'traffic' })).data.commits;
  const [now, first] = [log[0].commit, log.at(-1).commit];
  assert.equal((await ok('git', { action: 'diff', project: 'traffic', path: FSM, from: first, to: now })).text.split('\n').slice(1).join('\n'), lines.slice(1).join('\n'));
  // an HDL file: a unified diff
  fs.appendFileSync(path.join(dir, 'src', 'lamps.vhd'), '-- a note\n');
  const u = await ok('git', { action: 'diff', project: 'traffic', path: 'src/lamps.vhd' });
  assert.match(u.text, /^--- src\/lamps\.vhd \(the last commit\)\n\+\+\+ src\/lamps\.vhd \(now\)\n@@ -\d+,\d+ \+\d+,\d+ @@\n/);
  assert.ok(u.text.endsWith('+-- a note\n'));
  fs.writeFileSync(path.join(dir, 'src', 'lamps.vhd'), sh(dir, 'show', 'HEAD:src/lamps.vhd'));
  const none = await call('git', { action: 'diff', project: 'traffic', path: 'src/none.vhd' });
  assert.equal(none.text, 'git: no file \'src/none.vhd\' in the last commit nor now');
  await ok('git', { action: 'push', project: 'traffic' });
});

test('git: a drawing\'s conflict named with each object\'s id; resolved with resolve; a choice neither mine nor theirs refused', async () => {
  const dir = path.join(ws, 'traffic');
  const other = path.join(tmp, 'other');
  sh(tmp, 'clone', '--quiet', bare, other);
  edit(other, (m) => { t1(m).cond = 'night or req'; });
  sh(other, 'commit', '--quiet', '-am', 'Theirs');
  sh(other, 'push', '--quiet');
  edit(dir, (m) => { t1(m).cond = 'not night'; });
  await ok('git', { action: 'commit', project: 'traffic', message: 'Mine' });
  const r = await call('git', { action: 'pull', project: 'traffic' });
  assert.equal(r.isError, true);
  assert.equal(r.text, [`git: git pull: a conflict in ${FSM}: nothing was pulled, the project's files are as they were`,
    `  ${FSM}: transitions/t1 (transitions t1): mine changed (cond), theirs changed (cond)`,
    'Hint: The same objects of a drawing changed here and on GitHub: choose mine or theirs for each, then Pull again.'].join('\n'));
  const bad = await call('git', { action: 'pull', project: 'traffic', resolve: { [FSM]: { 'transitions/t1': 'both' } } });
  assert.equal(bad.isError, true);
  const p = await ok('git', { action: 'pull', project: 'traffic', resolve: { [FSM]: { 'transitions/t1': 'theirs' } } });
  assert.match(p.text, new RegExp(`\\n${FSM.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: merged by its objects, its HDL made again\\.$`));
  assert.equal(t1(JSON.parse(fs.readFileSync(path.join(dir, FSM), 'utf8'))).cond, 'night or req');
  assert.equal((await ok('git', { action: 'status', project: 'traffic' })).text, 'traffic: main, 2 commit(s) ahead of and 0 behind origin/main (GitHub: local/traffic); no change since the last commit.');
});

test('#4214 git_pull: a text file\'s conflict named per hunk; resolved with resolve (both, a text); a bad choice refused', async () => {
  const dir = path.join(ws, 'traffic');
  const other = path.join(tmp, 'other');
  const LAMPS = 'src/lamps.vhd';
  sh(other, 'pull', '--quiet', '--no-rebase');
  // (the clone and the bare repository in step first)
  await ok('git', { action: 'pull', project: 'traffic' });
  await ok('git', { action: 'push', project: 'traffic' });
  sh(other, 'pull', '--quiet', '--no-rebase');
  const base = fs.readFileSync(path.join(other, LAMPS), 'utf8');
  fs.writeFileSync(path.join(other, LAMPS), `-- theirs\n${base}`);
  sh(other, 'commit', '--quiet', '-am', 'Theirs');
  sh(other, 'push', '--quiet');
  fs.writeFileSync(path.join(dir, LAMPS), `-- mine\n${base}`);
  await ok('git', { action: 'commit', project: 'traffic', message: 'Mine' });
  const r = await call('git', { action: 'pull', project: 'traffic' });
  assert.equal(r.isError, true);
  assert.equal(r.text, [`git: git pull: a conflict in ${LAMPS}: nothing was pulled, the project's files are as they were`,
    `  ${LAMPS}: h1 (line 1): mine "-- mine", theirs "-- theirs"`,
    'Hint: The same lines of a file changed here and on GitHub: choose mine, theirs or both for each conflict, or write its lines, then Pull again.'].join('\n'));
  for (const bad of [{ h1: 'base' }, { h1: { text: 1 } }, { h1: { text: 'x', more: 1 } }]) {
    const b = await call('git', { action: 'pull', project: 'traffic', resolve: { [LAMPS]: bad } });
    assert.equal(b.isError, true, JSON.stringify(bad));
  }
  const p = await ok('git', { action: 'pull', project: 'traffic', resolve: { [LAMPS]: { h1: 'both' } } });
  assert.match(p.text, /\nsrc\/lamps\.vhd: merged by its lines\.$/);
  assert.deepEqual(p.data.merged, [LAMPS]);
  assert.equal(fs.readFileSync(path.join(dir, LAMPS), 'utf8'), `-- mine\n-- theirs\n${base}`);
  await ok('git', { action: 'push', project: 'traffic' });
  // a text of the user's
  sh(other, 'pull', '--quiet', '--no-rebase');
  const now = fs.readFileSync(path.join(other, LAMPS), 'utf8');
  fs.writeFileSync(path.join(other, LAMPS), now.replace('-- theirs\n', '-- theirs, again\n'));
  sh(other, 'commit', '--quiet', '-am', 'Theirs 2');
  sh(other, 'push', '--quiet');
  fs.writeFileSync(path.join(dir, LAMPS), now.replace('-- theirs\n', '-- mine, again\n'));
  await ok('git', { action: 'commit', project: 'traffic', message: 'Mine 2' });
  await ok('git', { action: 'pull', project: 'traffic', resolve: { [LAMPS]: { h1: { text: '-- ours\n' } } } });
  assert.equal(fs.readFileSync(path.join(dir, LAMPS), 'utf8'), now.replace('-- theirs\n', '-- ours\n'));
});
