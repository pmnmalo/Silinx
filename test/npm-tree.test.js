// The third-party notices' dependency tree (scripts/npm-tree.mjs, #7039): npm ls run in the checkout itself, or in the one
// its node_modules links to (an agent's worktree sharing the main checkout's) when the two lock files install the same
// dependencies; another lock file, or a link elsewhere, said as an error; npm ls's own problems said when it fails.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lockDependencies, npmLsDir, npmTree } from '../scripts/npm-tree.mjs';

const LOCK = {
  name: 'silinx', version: '1.0.0', lockfileVersion: 3,
  packages: {
    '': { name: 'silinx', version: '1.0.0', workspaces: ['packages/*'], dependencies: { elkjs: '^0.9.0' } },
    'packages/silinx-fpga': { name: 'silinx-fpga', version: '0.6.2', dependencies: { ws: '^8' } },
    'node_modules/elkjs': { version: '0.9.3', license: 'EPL-2.0' },
    'node_modules/silinx-fpga': { resolved: 'packages/silinx-fpga', link: true },
    'node_modules/ws': { version: '8.18.0', license: 'MIT' },
  },
};

function checkouts(t, mineLock = LOCK, theirsLock = LOCK) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-npm-tree-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const main = path.join(tmp, 'main'), wt = path.join(tmp, 'worktree');
  for (const [d, lock] of [[main, theirsLock], [wt, mineLock]]) {
    fs.mkdirSync(d);
    fs.writeFileSync(path.join(d, 'package-lock.json'), JSON.stringify(lock));
  }
  fs.mkdirSync(path.join(main, 'node_modules'));
  fs.symlinkSync(path.join(main, 'node_modules'), path.join(wt, 'node_modules'), 'junction');
  return { tmp, main, wt };
}

test('#7039 npm ls runs in the checkout itself when its node_modules is its own (or there is none)', (t) => {
  const { tmp, main } = checkouts(t);
  assert.equal(npmLsDir(main), main);
  fs.mkdirSync(path.join(tmp, 'bare'));
  assert.equal(npmLsDir(path.join(tmp, 'bare')), path.join(tmp, 'bare'));
});

test('#7039 a worktree whose node_modules links to the main checkout\'s: npm ls runs there, the lock files\' dependencies the same', (t) => {
  const { main, wt } = checkouts(t);
  assert.equal(fs.realpathSync(npmLsDir(wt)), fs.realpathSync(main));
  // (a release's versions of the repository and its workspaces apart: the same dependencies)
  const released = structuredClone(LOCK);
  released.version = '1.1.0'; released.packages[''].version = '1.1.0'; released.packages['packages/silinx-fpga'].version = '0.7.0';
  assert.equal(lockDependencies(released), lockDependencies(LOCK));
  const r = checkouts(t, released);
  assert.equal(fs.realpathSync(npmLsDir(r.wt)), fs.realpathSync(r.main));
  // npm ls is run there, its tree returned
  let cwd;
  const tree = npmTree(r.wt, (cmd, args, o) => { cwd = o.cwd; assert.deepEqual([cmd, args], ['npm', ['ls', '--omit=dev', '--all', '--json']]); return '{"dependencies":{"elkjs":{"version":"0.9.3"}}}'; });
  assert.equal(fs.realpathSync(cwd), fs.realpathSync(r.main));
  assert.deepEqual(tree, { dependencies: { elkjs: { version: '0.9.3' } } });
});

test('#7039 another lock file in the checkout node_modules links to (a dependency added, updated or removed): said, npm ls not run', (t) => {
  const changes = [
    (l) => { l.packages['node_modules/ws'].version = '8.19.0'; },
    (l) => { l.packages['node_modules/left-pad'] = { version: '1.3.0', license: 'WTFPL' }; },
    (l) => { delete l.packages['node_modules/elkjs']; },
    (l) => { l.packages['packages/silinx-fpga'].dependencies.ws = '^9'; },
  ];
  for (const change of changes) {
    const mine = structuredClone(LOCK);
    change(mine);
    const { wt } = checkouts(t, mine);
    assert.throws(() => npmTree(wt, () => assert.fail('npm ls run')), /node_modules is .*'s, whose package-lock\.json installs other dependencies than .*: run npm ci/);
  }
  // no lock file of its own
  const { wt } = checkouts(t);
  fs.rmSync(path.join(wt, 'package-lock.json'));
  assert.throws(() => npmLsDir(wt), /installs other dependencies/);
});

test('#7039 a node_modules linking to a folder that is not a checkout\'s node_modules: said', (t) => {
  const { tmp, wt } = checkouts(t);
  fs.mkdirSync(path.join(tmp, 'elsewhere'));
  fs.rmSync(path.join(wt, 'node_modules'));
  fs.symlinkSync(path.join(tmp, 'elsewhere'), path.join(wt, 'node_modules'), 'junction');
  assert.throws(() => npmLsDir(wt), /links to .*elsewhere, not a checkout's node_modules: run npm ci/);
});

test('#7039 npm ls failing: its problems said (the first five, then how many more), not only "Command failed"', (t) => {
  const { main } = checkouts(t);
  const problems = Array.from({ length: 7 }, (_, i) => `missing: dep${i}@^1.0.0, required by silinx@1.0.0`);
  const fail = (stdout) => () => { const e = new Error('Command failed: npm ls --omit=dev --all --json'); e.stdout = stdout; throw e; };
  assert.throws(() => npmTree(main, fail(JSON.stringify({ problems }))),
    (e) => e.message === `npm ls --omit=dev --all failed in ${main}:\n  ${problems.slice(0, 5).join('\n  ')}\n  … and 2 more`);
  assert.throws(() => npmTree(main, fail('')), /failed in .*: Command failed: npm ls/);
});
