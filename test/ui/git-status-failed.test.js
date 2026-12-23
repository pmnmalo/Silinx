// UI: the project's git status read by the page, a read that fails (web/js/git.js readStatus): the Git commands (File ▸
// Commit…, History…) are enabled again by themselves, with nothing done by the user, whether the read that failed was
// the first of a project being opened, each one of its opening, or the one after a file's write. The server editions, a
// repository of its own, the status request alone refused in the page. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const warnings = (page) => page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text);
// a project in a repository with one commit
async function repository(name) {
  await makeProject(env, { name, template: 'gates-fpga' });
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Ana Aluna', '-c', 'user.email=ana@example.com', ...args], { cwd: path.join(env.server.workspace, name), stdio: 'pipe' });
  git('init', '--quiet'); git('add', '-A'); git('commit', '--quiet', '-m', 'Starter');
}
// the next `n` status requests refused (Infinity: each, until heal)
const refuse = (page, n) => page.eval((k) => {
  const orig = window.__fetch ??= window.fetch;
  window.__left = k ?? Infinity; window.__refused = 0;
  window.fetch = (u, o) => {
    if (!/\/git\/status$/.test(String(u)) || window.__left <= 0) return orig(u, o);
    window.__left--; window.__refused++;
    return Promise.resolve(new Response('{"error":"status refused by the test"}', { status: 500, headers: { 'Content-Type': 'application/json' } }));
  };
}, n === Infinity ? null : n);
const heal = (page) => page.eval(() => { window.__left = 0; });
const refused = (page, what) => page.waitFor(() => window.__refused > 0, [], { what });
// the File menu's Commit… and History… enabled, with no other action of the user
const comesBack = (page, what) => page.waitFor(() => {
  const items = window.SilinxApp.S.menus.find((m) => m.label === 'File').items();
  return ['Commit…', 'History…'].every((l) => items.some((x) => x?.label === l && !x.disabled));
}, [], { what, timeout: 15000 });

uiTest('git status: the first read of a project being opened fails, the Git commands enabled all the same', E, async (page) => {
  await repository('first');
  await refuse(page, 1);
  await page.openProject('first');
  await refused(page, 'the refused read');
  await comesBack(page, 'the Git commands after the first read failed');
  assert.deepEqual(warnings(page), []);
}, { timeout: 60000 });

uiTest('git status: every read of a project\'s opening fails, the Git commands enabled once the reads answer', E, async (page) => {
  await repository('opening');
  await refuse(page, Infinity);
  await page.openProject('opening');
  await refused(page, 'the refused read');
  await page.eval(() => new Promise((r) => setTimeout(r, 1500)));   // (the opening's own reads over: 400 ms after its requests)
  await heal(page);
  await comesBack(page, 'the Git commands after the opening\'s reads failed');
  assert.deepEqual(warnings(page), []);
}, { timeout: 60000 });

uiTest('git status: the read after a file\'s write fails, the Git commands enabled again', E, async (page) => {
  await repository('written');
  await page.openProject('written');
  await comesBack(page, 'the Git commands of the project opened');
  await page.eval(() => new Promise((r) => setTimeout(r, 1500)));   // (no read of the opening still to come)
  await refuse(page, 1);
  await page.eval(async () => { const { api } = await import('/js/api.js'); await api.writeFile(window.Silinx.project.name, 'notes.txt', 'one\n'); });
  await refused(page, 'the refused read');
  await comesBack(page, 'the Git commands after a write\'s read failed');
  assert.deepEqual(warnings(page), []);
}, { timeout: 60000 });
