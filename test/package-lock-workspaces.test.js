// The root package-lock.json's entry for each workspace package (packages/*) as its package.json says (#8001): npm writes
// those fields from the package.json, so an entry behind it (a licence changed without the lock regenerated) is rewritten
// by the next npm install and lands in an unrelated pull request.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './examples-lib.mjs';

const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
// (the fields npm copies from a workspace's package.json into its lock entry, as npm writes them: absent when empty, its name
// absent when it is its folder's)
const FIELDS = ['name', 'version', 'license', 'dependencies', 'optionalDependencies', 'peerDependencies', 'bin', 'engines'];
const entry = (pkg, dir) => Object.fromEntries(FIELDS.filter((k) => pkg[k] !== undefined && !(typeof pkg[k] === 'object' && !Object.keys(pkg[k]).length))
  .filter((k) => !(k === 'name' && pkg.name === dir)).map((k) => [k, pkg[k]]));

test('#8001 every workspace package\'s lock entry as its package.json: name, version, licence, dependencies, bin, engines', () => {
  const lock = read('package-lock.json').packages;
  const workspaces = Object.keys(lock).filter((k) => /^packages\/[^/]+$/.test(k));
  assert.ok(workspaces.includes('packages/silinx-xc16') && workspaces.length >= 5, workspaces.join(' '));
  for (const ws of workspaces) {
    const pkg = read(`${ws}/package.json`);
    const want = entry(pkg, path.basename(ws));
    assert.deepEqual(Object.fromEntries(FIELDS.filter((k) => k in want || k in lock[ws]).map((k) => [k, lock[ws][k]])), want, ws);
  }
});

// The lock's root entry as the root package.json (#8930): its engines was missing, so every npm install (and npm version -w
// of a workspace) added it to an unrelated pull request.
test('#8930 the lock\'s root entry as package.json: name, version, engines', () => {
  const lock = read('package-lock.json');
  const pkg = read('package.json');
  for (const k of ['name', 'version']) assert.equal(lock[k], pkg[k], k);
  for (const k of ['name', 'version', 'engines']) assert.deepEqual(lock.packages[''][k], pkg[k], k);
  assert.ok(pkg.engines?.node, 'package.json has engines');
});
