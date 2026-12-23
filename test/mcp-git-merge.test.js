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

// (as History…'s Compare of two commits, core/git-compare.js; #2674)
test('#9240 git diff between two commits: the files that differ (no path), a drawing renamed by its objects, either order, the same in both, a binary file', async () => {
  // (a project of its own: the others' commits pushed and pulled)
  const { data: { project } } = await ok('git', { action: 'clone', url: bare, name: 'weeks' });
  const dir = path.join(ws, project), first = sh(dir, 'rev-parse', 'HEAD').trim();
  const one = async (args, message) => { const r = await call('git', { action: 'diff', project, ...args }); assert.deepEqual([r.isError, r.text], [true, `git: ${message}`]); };
  fs.writeFileSync(path.join(dir, 'logo.png'), Buffer.from([0x89, 0, 1]));
  edit(dir, (m) => { m.states[0].x += 20; });
  await ok('git', { action: 'commit', project, message: 'Monday' });
  sh(dir, 'mv', FSM, 'src/lights.fsm.json');
  sh(dir, 'commit', '--quiet', '-m', 'Friday');
  const last = sh(dir, 'rev-parse', 'HEAD').trim(), [f, l] = [first.slice(0, 7), last.slice(0, 7)];
  const was = sh(dir, 'diff', '--name-status', '-M', first, last).trim().split('\n').filter((x) => !/\s\./.test(x));
  const list = await ok('git', { action: 'diff', project, from: first, to: last });
  assert.equal(list.data.files.length, was.length, 'as many as git\'s own');
  assert.equal(list.text.split('\n')[0], `${was.length} file(s) differ from ${f} to ${l}:`);
  assert.ok(list.text.includes(`\n  src/lights.fsm.json (renamed from ${FSM})`), list.text);
  assert.ok(list.text.includes('\n  logo.png (new)'), list.text);
  assert.equal(list.data.untrusted.content, 'the files\' names, the repository\'s');
  // the drawing renamed: by its objects, whichever name is given, and back
  for (const p of ['src/lights.fsm.json', FSM]) {
    const d = await ok('git', { action: 'diff', project, path: p, from: first, to: last });
    assert.equal(d.text, `src/lights.fsm.json, ${FSM} in ${f} to ${l}: 1 change(s).\n  moved states/s1 (CARS)`);
    assert.deepEqual([d.data.path, d.data.renamedFrom], ['src/lights.fsm.json', FSM]);
  }
  assert.equal((await ok('git', { action: 'diff', project, path: FSM, from: last, to: first })).text, `${FSM}, src/lights.fsm.json in ${l} to ${f}: 1 change(s).\n  moved states/s1 (CARS)`);
  assert.equal((await ok('git', { action: 'diff', project, path: 'src/lamps.vhd', from: first, to: last })).text, `src/lamps.vhd, ${f} to ${l}: no change.`);
  // (from none: the last commit)
  assert.equal((await ok('git', { action: 'diff', project, to: last })).text, `No file differs between ${l} and ${l}.`);
  await one({ path: 'logo.png', from: first, to: last }, `'logo.png' in the commit ${l} is not a text file: it is neither shown nor compared`);
  await one({ path: 'src/none.vhd', from: first, to: last }, `no file 'src/none.vhd' in ${f} nor ${l}`);
  await one({ from: '0123456789', to: last }, 'no commit 0123456 in the project\'s repository\nHint: Give a commit\'s hash, as the history lists it.');
  await one({ from: first }, 'give path (a file\'s changes), or to (the files that differ between two commits); git status lists the changes since the last commit');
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
