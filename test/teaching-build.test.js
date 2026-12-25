// The side panel's Teaching tab shown in the development build alone (#10119, core/teaching-tab.js,
// server/teaching-build.js): which folder is a development build's (a checkout, its tagged commit, the development zip, a
// release's zip, one unzipped inside another repository), the script the local server serves for each, and web/index.html
// hiding the tab until the script shows it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import './git-env.js';   // (git's own variables taken out, #10549)
import express from 'express';
import { markTeachingBuild, mountTeachingTab, teachingBuild } from '../server/teaching-build.js';
import { createApp } from '../server/server.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd, stdio: 'pipe' });
function scratch(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-teaching-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const install = dir => { for (const d of ['core', 'server']) fs.mkdirSync(path.join(dir, d), { recursive: true }); fs.copyFileSync(path.join(ROOT, 'core/teaching-tab.js'), path.join(dir, 'core/teaching-tab.js')); return dir; };
// what the page gets from `app`: the script, and what its module says
async function served(app) {
  const srv = await new Promise(ok => { const s = app.listen(0, '127.0.0.1', () => ok(s)); });
  try {
    const r = await fetch(`http://127.0.0.1:${srv.address().port}/core/teaching-tab.js`);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /^text\/javascript/);
    const text = await r.text();
    const code = text.replace("import { BUILD } from './version.js';", 'const BUILD = null;');
    assert.notEqual(code, text);
    return (await import(`data:text/javascript,${encodeURIComponent(code)}`)).teachingOn();
  } finally { srv.closeAllConnections(); srv.close(); }
}
const servedFrom = root => { const app = express(); mountTeachingTab(app, root); return served(app); };

test('#10119 a checkout shows the Teaching tab, the release\'s tagged commit does not', async t => {
  const dir = install(scratch(t));
  assert.equal(teachingBuild(dir, '1.2.3'), false, 'no git: a release\'s zip');
  git(dir, 'init', '-q');
  git(dir, 'commit', '-q', '--allow-empty', '-m', 'a');
  assert.equal(teachingBuild(dir, '1.2.3'), true);
  assert.equal(await servedFrom(dir), true);
  git(dir, 'tag', 'v1.2.2');
  assert.equal(teachingBuild(dir, '1.2.3'), true, 'another version\'s tag');
  git(dir, 'tag', 'v1.2.3');
  assert.equal(teachingBuild(dir, '1.2.3'), false, 'the release\'s commit');
});

test('#10119 a release\'s zip hides it, unzipped inside another repository too; the development zip shows it', async t => {
  const outer = scratch(t);
  git(outer, 'init', '-q');
  git(outer, 'commit', '-q', '--allow-empty', '-m', 'the user\'s own repository');
  const release = install(path.join(outer, 'silinx'));
  markTeachingBuild(release, '1.2.3');
  assert.deepEqual(fs.readdirSync(path.join(release, 'server')), [], 'a release: no mark');
  assert.equal(teachingBuild(release, '1.2.3'), false);
  assert.equal(await servedFrom(release), false);
  const dev = install(path.join(outer, 'dev'));
  markTeachingBuild(dev, 'dev');
  assert.equal(await servedFrom(dev), true);
  // the packaging script marks it with the version it packages
  assert.match(fs.readFileSync(path.join(ROOT, 'scripts/package-release.mjs'), 'utf8'), /^ {4}markTeachingBuild\(app, version\);/m);
  assert.equal(fs.existsSync(path.join(ROOT, 'server/teaching-tab.json')), false, 'no mark in the repository: every release would carry it');
});

test('#10119 the server serves the tab\'s script before core/\'s; the page hides the tab until the script shows it', async () => {
  assert.equal(await served(await createApp({ teachingTab: true })), true);
  assert.equal(await served(await createApp({ teachingTab: false })), false);
  // (with no word, the build's own)
  assert.equal(await served(await createApp()), teachingBuild(ROOT));
  assert.match(fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8'), /<div class="tab" data-page="teaching" hidden /);
  // no build at all (the module alone): hidden
  assert.equal((await import('../core/teaching-tab.js')).teachingOn(), false);
});
