// Every package of the repository names it as npm's provenance check expects (#8921): npm publishes a workspace package
// with --provenance, and the registry refuses it (E422) unless package.json's repository.url, without its "git+" and
// ".git", is the repository the workflow ran in, https://github.com/pmnmalo/Silinx. @silinx/msp430-gcc 0.2.0 was refused
// so: its url named a mirror's host instead of github.com.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT } from './examples-lib.mjs';

// (the host built from its parts: a tool that writes text may put a mirror's host in place of a literal one)
const REPOSITORY = `https://${['github', 'com'].join('.')}/pmnmalo/Silinx`;
const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const packages = fs.readdirSync(path.join(ROOT, 'packages')).filter((d) => fs.existsSync(path.join(ROOT, 'packages', d, 'package.json')));
// (the url as the registry compares it: npm's normalisation of a GitHub https url)
const normalised = (url) => url.replace(/^git\+/, '').replace(/\.git$/, '');

test('#8921 the url as the registry compares it: git+ and .git dropped, nothing else', () => {
  assert.equal(normalised('git+https://github.com/pmnmalo/Silinx.git'), REPOSITORY);
  assert.equal(normalised('https://github.com/pmnmalo/Silinx'), REPOSITORY);
  assert.notEqual(normalised('git+https://mirror.example/pmnmalo/Silinx.git'), REPOSITORY);
  assert.notEqual(normalised('git+https://github.com/pmnmalo/Silinx.git#main'), REPOSITORY);
});

test('#8921 every published package\'s repository: Silinx on github.com, its own folder', () => {
  const published = packages.filter((d) => !read(`packages/${d}/package.json`).private);
  for (const d of ['silinx-fpga', 'silinx-pic24', 'silinx-avr-gcc', 'silinx-msp430-gcc', 'silinx-xc16', 'silinx-mips-gcc']) assert.ok(published.includes(d), d);
  for (const d of packages) {
    const pkg = read(`packages/${d}/package.json`);
    // (a private package with a repository field is one to be published: checked the same)
    if (pkg.private && !pkg.repository) continue;
    assert.equal(pkg.repository?.type, 'git', `${pkg.name}: repository.type`);
    assert.equal(normalised(pkg.repository.url), REPOSITORY, `${pkg.name}: repository.url ${pkg.repository.url}`);
    assert.equal(pkg.repository.directory, `packages/${d}`, `${pkg.name}: repository.directory`);
  }
  assert.equal(normalised(read('package.json').repository.url), REPOSITORY, 'the root package');
});

test('#8921 no tracked file names the mirror\'s host that took github.com\'s place', () => {
  const host = ['gh', 'ali360', 'cloudns', 'ch'].join('.');
  let out = '';
  try { out = execFileSync('git', ['grep', '-l', '-F', host], { cwd: ROOT, encoding: 'utf8' }); } catch (e) { if (e.status !== 1) throw e; }
  assert.equal(out, '');
});
