// UI (#9863): the project's git status read by the page, a read that fails (web/js/git.js readStatus): the Git commands (File ▸
// Commit…, History…) are enabled again by themselves, with nothing done by the user, whether the read that failed was
// the first of a project being opened, each one of its opening, or the one after a file's write. The server editions, a
// repository of its own, the status request alone refused in the page. A failure that lasts: one ERROR in the console, its
// hint, gone from the Errors tab once a read answers; a short one says nothing. In Portuguese too. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import '../git-env.js';   // (git's own variables taken out, #10549)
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

// the ERROR lines of the status in the console, in either language; the Errors tab's entries of it
const said = (page) => page.eval(() => (window.__console().match(/git status could not be read|ler o estado git/g) || []).length);
const listed = (page) => page.eval(async () => (await import('/js/state-proc.js')).procState.diags.filter((d) => /git status could not be read/.test(d.message)).length);

uiTest('#9863 git status: the first read of a project being opened fails, the Git commands enabled all the same', E, async (page) => {
  await repository('first');
  await refuse(page, 1);
  await page.openProject('first');
  await refused(page, 'the refused read');
  await comesBack(page, 'the Git commands after the first read failed');
  assert.equal(await said(page), 0);
  assert.deepEqual(warnings(page), []);
}, { timeout: 60000 });

uiTest('#9863 git status: every read of a project\'s opening fails, the Git commands enabled once the reads answer', E, async (page) => {
  await repository('opening');
  await refuse(page, Infinity);
  await page.openProject('opening');
  await refused(page, 'the refused read');
  await page.eval(() => new Promise((r) => setTimeout(r, 1500)));   // (the opening's own reads over: 400 ms after its requests)
  await heal(page);
  await comesBack(page, 'the Git commands after the opening\'s reads failed');
  assert.equal(await said(page), 0);
  assert.deepEqual(warnings(page), []);
}, { timeout: 60000 });

uiTest('#9863 git status: the read after a file\'s write fails, the Git commands enabled again', E, async (page) => {
  await repository('written');
  await page.openProject('written');
  await comesBack(page, 'the Git commands of the project opened');
  await page.eval(() => new Promise((r) => setTimeout(r, 1500)));   // (no read of the opening still to come)
  await refuse(page, 1);
  await page.eval(async () => { const { api } = await import('/js/api.js'); await api.writeFile(window.Silinx.project.name, 'notes.txt', 'one\n'); });
  await refused(page, 'the refused read');
  await comesBack(page, 'the Git commands after a write\'s read failed');
  assert.equal(await said(page), 0);
  assert.deepEqual(warnings(page), []);
}, { timeout: 60000 });

uiTest('#9863 git status: a failure that lasts, said once with its hint; the commands enabled and the error dropped when it answers; in Portuguese', E, async (page) => {
  await repository('lasting');
  await refuse(page, Infinity);
  await page.openProject('lasting');
  await page.waitConsole(/ERROR: the project's git status could not be read: status refused by the test\nHint: The Git commands are enabled once it is read: Silinx tries again by itself\./);
  assert.equal(await listed(page), 1);
  // read again, refused again: not said again
  const n = await page.eval(() => window.__refused);
  await page.eval(async () => { const { api } = await import('/js/api.js'); await api.writeFile(window.Silinx.project.name, 'notes.txt', 'one\n'); });
  await page.waitFor((k) => window.__refused >= k + 4, [n], { what: 'three reads more, and the next', timeout: 20000 });
  assert.equal(await said(page), 1);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  assert.equal(await page.eval(async () => (await import('/js/i18n.js')).t("the project's git status could not be read: x")), 'não foi possível ler o estado git do projeto: x');
  await heal(page);
  await comesBack(page, 'the Git commands once the status answers');
  assert.equal(await listed(page), 0);
  assert.deepEqual(warnings(page), []);
}, { timeout: 90000 });

uiTest('#9863 git status: a project in no repository: answered, no failure, nothing said', E, async (page) => {
  await makeProject(env, { name: 'plain', template: 'gates-fpga' });
  await page.openProject('plain');
  assert.equal(await page.eval(async () => (await import('/js/git.js')).refreshGitStatus()), null);
  assert.equal(await said(page), 0);
  assert.deepEqual(warnings(page), []);
}, { timeout: 60000 });

uiTest('#9863 git status: the project closed while its reads fail, or another opened: none of its reads after that, its error dropped', E, async (page) => {
  await repository('closed'); await repository('next');
  await refuse(page, Infinity);
  await page.openProject('closed');
  await page.waitConsole(/ERROR: the project's git status could not be read/);
  // closed with a read in flight: whoever waits for it gets no status
  const inFlight = await page.eval(async () => {
    const waited = (await import('/js/git.js')).refreshGitStatus();
    await (await import('/js/project.js')).closeProject();
    return { status: await waited, project: window.SilinxApp.S.project };
  });
  assert.deepEqual(inFlight, { status: null, project: null });
  assert.equal(await listed(page), 0);
  const n = await page.eval(() => window.__refused);
  await page.eval(() => new Promise((r) => setTimeout(r, 12000)));   // (longer than the reads' interval, 10 s)
  assert.equal(await page.eval(() => window.__refused), n);
  // another project opened, its own failure said; then a third over it, its status read
  await page.openProject('next');
  await page.waitFor(() => (window.__console().match(/git status could not be read/g) || []).length === 2, [], { what: 'the other project\'s own error' });
  await heal(page);
  await page.openProject('written');
  await comesBack(page, 'the Git commands of the project opened over it');
  assert.equal(await listed(page), 0);
  assert.deepEqual(warnings(page), []);
}, { timeout: 90000 });
