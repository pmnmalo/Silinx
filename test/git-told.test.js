// #9544 regression: what a page's own Git command (Pull from GitHub, Switch Branch…, Merge Branch…) changed was told as
// another program's ("Changed outside Silinx"). The watcher's command (server/project-watch.js) with a real repository's
// files told apart (server/git-told.js gitWrites): the command's to the page that asked with its name; a file another
// program wrote meanwhile (tracked, new, deleted, ignored by git) as another program's; the project's other tab told them
// all as before; a merge stopped by a conflict, its files put back; what changed before and after the command; a request of
// another page's waiting for the command's end; a project in no repository.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createProjectWatcher } from '../server/project-watch.js';
import { gitWrites } from '../server/git-told.js';
import { scratchEnv, sleep } from './server-helpers.js';

let scratch;
before(async () => { scratch = await scratchEnv('silinx-git-told-'); });
after(() => fs.rm(scratch, { recursive: true, force: true }));

// a project on main (a, b, keep, gone) and its branch ana (a changed, b deleted, c new), watched by two tabs
async function setup(name, { repository = true } = {}) {
  const dir = path.join(process.env.SILINX_WORKSPACE, name), src = f => path.join(dir, 'src', f);
  const sh = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'pipe', env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: os.devNull } });
  const commit = msg => { sh('add', '-A'); sh('-c', 'user.name=Ana', '-c', 'user.email=ana@example.com', 'commit', '--quiet', '-m', msg); };
  await fs.mkdir(path.join(dir, 'src'), { recursive: true });
  await fs.writeFile(path.join(dir, 'silinx.json'), JSON.stringify({ name }));
  await fs.writeFile(path.join(dir, '.gitignore'), '*.log\n');
  for (const f of ['a.vhd', 'b.vhd', 'keep.vhd', 'gone.vhd']) await fs.writeFile(src(f), `-- ${f} on main\n`);
  if (repository) {
    sh('init', '--quiet');
    sh('symbolic-ref', 'HEAD', 'refs/heads/main');
    commit('main');
    sh('switch', '--quiet', '-c', 'ana');
    await fs.writeFile(src('a.vhd'), '-- a.vhd on the branch ana\n');
    await fs.writeFile(src('c.vhd'), '-- c.vhd\n');
    await fs.rm(src('b.vhd'));
    commit('ana');
    sh('switch', '--quiet', 'main');
  }
  const w = createProjectWatcher({ dirOf: () => dir, interval: 60_000 });
  const seen = { mine: [], other: [] };
  w.subscribe(name, ev => seen.mine.push(ev), { client: 'tab-a' });
  w.subscribe(name, ev => seen.other.push(ev), { client: 'tab-b' });
  await w.check(name);
  // what each tab was told since: [command, 'kind path'…] of each event
  const told = who => seen[who].splice(0).map(e => { assert.equal(e.tab, undefined); return [e.command || null, ...e.changes.map(c => `${c.kind} ${path.posix.basename(c.path)}`).sort()]; });
  return { w, name, dir, src, sh, commit, told };
}
const start = async ({ w, name }, command) => w.command(name, 'tab-a', { command, mine: await gitWrites(name) });

test('#9544 a branch switched to: its files told with the command, another program\'s of the same moment without', async () => {
  const p = await setup('Switched');
  const end = await start(p, 'switch');
  p.sh('switch', '--quiet', 'ana');
  await fs.writeFile(p.src('keep.vhd'), '-- another program\'s text\n');
  await fs.writeFile(p.src('new.vhd'), '-- another program\'s\n');
  await fs.writeFile(p.src('run.log'), 'ignored by git\n');
  await fs.rm(p.src('gone.vhd'));
  await p.w.check(p.name);
  assert.deepEqual([p.told('mine'), p.told('other')], [[], []], 'nothing told while the command runs');
  end(); end();
  await p.w.check(p.name);
  const gits = ['changed a.vhd', 'created c.vhd', 'deleted b.vhd'], theirs = ['changed keep.vhd', 'created new.vhd', 'created run.log', 'deleted gone.vhd'];
  assert.deepEqual(p.told('mine'), [['switch', ...gits], [null, ...theirs]]);
  assert.deepEqual(p.told('other'), [[null, ...gits], [null, ...theirs]]);
  // after it: another program's, though of the same file
  await fs.writeFile(p.src('a.vhd'), '-- another program, later\n');
  await p.w.check(p.name);
  assert.deepEqual(p.told('mine'), [[null, 'changed a.vhd']]);
  p.w.close();
});

test('#9544 a merge: a file it brought and another program wrote over since is that program\'s; one changed before it too', async () => {
  const p = await setup('Merged');
  await fs.writeFile(p.src('new.vhd'), '-- before the command\n');
  const end = await start(p, 'merge');
  assert.deepEqual(p.told('mine'), [[null, 'created new.vhd']], 'told before the command starts');
  p.sh('merge', '--quiet', '--ff', 'ana');
  await fs.writeFile(p.src('c.vhd'), '-- another program over the merge\'s\n');
  end();
  await p.w.check(p.name);
  assert.deepEqual(p.told('mine'), [['merge', 'changed a.vhd', 'deleted b.vhd'], [null, 'created c.vhd']]);
  p.w.close();
});

test('#9544 a merge stopped by a conflict: the files put back are the command\'s', async () => {
  const p = await setup('Conflict');
  await fs.writeFile(p.src('a.vhd'), '-- a.vhd changed on main too\n');
  p.commit('main again');
  await p.w.check(p.name);
  p.told('mine');
  const end = await start(p, 'pull');
  assert.throws(() => p.sh('-c', 'user.name=Ana', '-c', 'user.email=ana@example.com', 'merge', '--quiet', 'ana'));
  await sleep(15);
  p.sh('merge', '--abort');
  end();
  await p.w.check(p.name);
  const told = p.told('mine');
  assert.deepEqual(told.map(e => e[0]), ['pull']);
  assert.ok(told[0].includes('changed a.vhd'), told[0].join());
  p.w.close();
});

test('#9544 another page\'s request on the project waits for the command\'s end', async () => {
  const p = await setup('Waited');
  const end = await start(p, 'switch');
  const release = p.w.acquire(p.name, 'tab-b');
  end();
  (await release)();
  await p.w.check(p.name);
  assert.deepEqual([p.told('mine'), p.told('other')], [[], []]);
  p.w.close();
});

test('#9544 a project in no repository: nothing to tell apart; one not watched: nothing to end', async () => {
  const p = await setup('Plain', { repository: false });
  assert.equal(await gitWrites('Plain'), null);
  assert.equal(await gitWrites('Nowhere'), null);
  const end = await p.w.command('Nowhere', 'tab-a', { command: 'pull', mine: async () => [] });
  end();
  p.w.close();
});

// the project's page listening only from `listen()` on, a tab of its own with it
const late = async (name) => {
  const p = await setup(name);
  p.w.close();
  const seen = { mine: [], other: [] }, w = createProjectWatcher({ dirOf: () => p.dir, interval: 60_000 });
  const listen = async () => {
    const off = [w.subscribe(name, ev => seen.mine.push(ev), { client: 'tab-a' }), w.subscribe(name, ev => seen.other.push(ev), { client: 'tab-b' })];
    await w.check(name);
    return () => off.forEach(f => f());
  };
  const told = who => seen[who].splice(0).map(e => [e.command || null, ...e.changes.map(c => `${c.kind} ${path.posix.basename(c.path)}`).sort()]);
  return { ...p, w, listen, told };
};
const GITS = ['changed a.vhd', 'created c.vhd', 'deleted b.vhd'];

test('#9901 a command started before the page listens (Open and Pull): its files told as the command\'s, another program\'s without', async () => {
  const p = await late('Late');
  const end = await start(p, 'pull');
  await p.listen();
  p.sh('switch', '--quiet', 'ana');
  await fs.writeFile(p.src('keep.vhd'), '-- another program\'s text\n');
  await p.w.check(p.name);
  assert.deepEqual([p.told('mine'), p.told('other')], [[], []], 'nothing told while the command runs');
  end(); end();
  await p.w.check(p.name);
  assert.deepEqual(p.told('mine'), [['pull', ...GITS], [null, 'changed keep.vhd']]);
  assert.deepEqual(p.told('other'), [[null, ...GITS], [null, 'changed keep.vhd']]);
  // (ended: what comes later is another program's)
  await fs.writeFile(p.src('a.vhd'), '-- another program, later\n');
  await p.w.check(p.name);
  assert.deepEqual(p.told('mine'), [[null, 'changed a.vhd']]);
  p.w.close();
});

test('#9901 the project left and opened again while its command runs: still the command\'s; left for good, or opened once it ended: nothing', async () => {
  const p = await late('Again');
  const off = await p.listen();
  const end = await start(p, 'switch');
  off();
  await p.listen();
  p.sh('switch', '--quiet', 'ana');
  end();
  await p.w.check(p.name);
  assert.deepEqual(p.told('mine'), [['switch', ...GITS]]);
  p.w.close();
  const q = await late('Left');
  const stop = await start(q, 'switch');
  q.sh('switch', '--quiet', 'ana');
  stop();
  await q.listen();
  await q.w.check(q.name);
  assert.deepEqual([q.told('mine'), q.told('other')], [[], []]);
  q.w.close();
});
