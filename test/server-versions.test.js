// A server's projects' versions (#5740: server/versions.js on core/versions.js): kept in the project's hidden folder
// (never among its files, nor in its export); the MCP's save_version, list_versions and restore_version (the whole
// project, one file, a restore undone by restoring the version before it; a file's versions, #6529); a version kept before a tool that replaces
// or removes files (delete_file, remove_from_project…), none before the others; the routes the page uses (a version by
// hand, the reasons it may give, a restore); the automatic versions, a save once the project is quiet. On the traffic
// example, in a scratch workspace; the exact texts of the tools.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, startApp, sleep } from './server-helpers.js';


let tmp;
before(async () => { tmp = fs.realpathSync(await scratchEnv('silinx-versions-')); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const P = await import('../server/projects.js');
const { handle } = await import('../server/mcp.js');
const { serverVersions, startAutoVersions, folderBackend } = await import('../server/versions.js');
const T = 'basys2/src/timer.vhd';
const file = (name, rel) => fs.readFileSync(path.join(P.projectDir(name), rel), 'utf8');
let rpc = 0;
const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++rpc, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, data: r.structuredContent, isError: r.isError }; };
// (the tools' texts with the times of their versions out, and the untrusted content's closing line)
const plain = t => t.replace(/\d{4}-\d\d-\d\d \d\d:\d\d/g, 'TIME').replace(/\n\[End of untrusted content[^\n]*\]$/, '').replace(/^\[Untrusted[^\n]*\]\n/, '');

test('save_version, list_versions, restore_version: the whole project, one file; a restore undone by the version before it', async () => {
  await P.createProject({ name: 'tv', template: 'traffic-fpga' });
  const orig = file('tv', T);
  const s = await call('versions', { action: 'save', project: 'tv', name: 'before the lab' });
  assert.equal(s.isError, false);
  assert.equal(plain(s.text), "Version 1 of 'tv' saved: 1  TIME  MCP  saved by hand: before the lab  (+10)");
  // in the hidden folder only: not a file of the project
  assert.ok(fs.existsSync(path.join(P.projectDir('tv'), '.silinx', 'versions', 'index.json')));
  assert.ok(!(await P.fileTree('tv')).some(f => f.includes('.silinx')));
  await P.writeFile('tv', T, '-- broken\n');
  await P.writeFile('tv', 'basys2/src/extra.vhd', '-- extra\n');
  const r = await call('versions', { action: 'restore', project: 'tv', version: '1' });
  assert.equal(plain(r.text), "Restored 'tv' as version 1 had it: 1 file(s) written, 1 removed, silinx.json written; the project before it kept as version 2.\n  written basys2/src/timer.vhd\n  removed basys2/src/extra.vhd");
  assert.equal(file('tv', T), orig);
  assert.equal(fs.existsSync(path.join(P.projectDir('tv'), 'basys2/src/extra.vhd')), false);
  assert.equal((await P.readProject('tv')).files.some(f => f.path === 'basys2/src/extra.vhd'), false);
  const l = await call('versions', { action: 'list', project: 'tv' });
  assert.equal(plain(l.text), [
    "3 version(s) of 'tv', newest first:",
    '  3  TIME  MCP  restored version 1  (~1 -1)',
    '  2  TIME  MCP  before a restore  (+1 ~1)',
    '  1  TIME  MCP  saved by hand: before the lab  (+10)',
  ].join('\n'));
  assert.deepEqual(l.data.versions.map(v => v.reason), ['restore', 'before-restore', 'manual']);
  // (#6529) a file's versions: those that changed it, each with what it did to it; none for a file no version has
  const fx = await call('versions', { action: 'list', project: 'tv', path: 'basys2/src/extra.vhd' });
  assert.equal(plain(fx.text), [
    "2 version(s) of 'tv' changed basys2/src/extra.vhd, newest first:",
    '  3  TIME  MCP  restored version 1  (~1 -1)  [basys2/src/extra.vhd removed]',
    '  2  TIME  MCP  before a restore  (+1 ~1)  [basys2/src/extra.vhd added]',
  ].join('\n'));
  assert.deepEqual([fx.data.path, fx.data.versions.map(v => [v.id, v.state])], ['basys2/src/extra.vhd', [['3', 'removed'], ['2', 'added']]]);
  assert.equal(plain((await call('versions', { action: 'list', project: 'tv', path: 'basys2/src/none.vhd' })).text), "No version of 'tv' changed basys2/src/none.vhd.");
  // undone: version 2 restored, one file of it
  const one = await call('versions', { action: 'restore', project: 'tv', version: '2', path: T });
  assert.equal(plain(one.text), "Restored basys2/src/timer.vhd of 'tv' as version 2 had it: 1 file(s) written, 0 removed; the project before it kept as version 3.\n  written basys2/src/timer.vhd");
  assert.equal(file('tv', T), '-- broken\n');
  assert.equal(fs.existsSync(path.join(P.projectDir('tv'), 'basys2/src/extra.vhd')), false);
  // already so: nothing
  assert.equal(plain((await call('versions', { action: 'restore', project: 'tv', version: '2', path: T })).text), "Basys2/src/timer.vhd of 'tv' is as version 2 has it already: nothing restored.");
  // errors
  const no = await call('versions', { action: 'restore', project: 'tv', version: '99' });
  assert.deepEqual([no.isError, no.text], [true, "versions: no version 99 of 'tv' (versions list: the versions kept)"]);
  const none = await call('versions', { action: 'restore', project: 'tv', version: '1', path: 'basys2/src/none.vhd' });
  assert.deepEqual([none.isError, none.text], [true, "versions: 'basys2/src/none.vhd' is in neither the version nor the project"]);
  // (the project as the latest version has it: none saved; changed, one with no name)
  assert.equal(plain((await call('versions', { action: 'save', project: 'tv' })).text), "Version 4 of 'tv' has it already: no version saved.");
  await P.writeFile('tv', T, '-- c\n');
  assert.equal(plain((await call('versions', { action: 'save', project: 'tv' })).text), "Version 5 of 'tv' saved (no name): 5  TIME  MCP  saved by hand  (~1)");
});

test('a version before a tool that replaces or removes files (none before the others), with its reason', async () => {
  await P.createProject({ name: 'tr', template: 'traffic-fpga' });
  assert.equal(plain((await call('versions', { action: 'list', project: 'tr' })).text), "No versions of 'tr' yet (versions save keeps one).");
  await call('read_file', { project: 'tr', path: T });
  await call('write_file', { project: 'tr', path: T, text: '-- a\n' });
  assert.deepEqual(await serverVersions(P).list('tr'), []);
  const d = await call('delete_file', { project: 'tr', path: 'basys2/src/sevenseg.v' });
  assert.equal(d.isError, false);
  const l = await serverVersions(P).list('tr');
  assert.deepEqual(l.map(v => [v.id, v.reason, v.author]), [['1', 'before-delete', 'MCP']]);
  assert.equal((await serverVersions(P).read('tr', '1')).files['basys2/src/sevenseg.v'], fs.readFileSync(path.join(import.meta.dirname, '..', 'examples', 'traffic-fpga', 'src', 'sevenseg.v'), 'utf8'));
  assert.equal((await serverVersions(P).read('tr', '1')).files[T], '-- a\n');
  // the tool's own error on a project that is not there: no version, no warning
  const x = await call('delete_file', { project: 'none', path: 'a' });
  assert.equal(x.isError, true);
  assert.doesNotMatch(x.text, /version/);
});

test('the routes: listed, one by hand (the page\'s reasons only), read, restored', async () => {
  const app = await startApp();
  try {
    await P.createProject({ name: 'rt', template: 'traffic-fpga' });
    assert.deepEqual((await app.call('GET', '/projects/rt/versions')).body, { versions: [] });
    const s = await app.call('POST', '/projects/rt/versions', { label: 'one', author: 'Ana' });
    assert.equal(s.status, 200);
    assert.deepEqual([s.body.saved, s.body.version.id, s.body.version.reason, s.body.version.author], [true, '1', 'manual', 'Ana']);
    const bad = await app.call('POST', '/projects/rt/versions', { reason: 'restore' });
    assert.deepEqual([bad.status, bad.body.error], [400, 'reason: manual, or before-remove, before-delete, before-convert, before-import, before-merge, before-git, before-mode, before-change, before-regenerate, before-rename']);
    assert.equal((await app.call('POST', '/projects/rt/versions', { label: 3 })).status, 400);
    await P.writeFile('rt', T, '-- b\n');
    assert.equal((await app.call('POST', '/projects/rt/versions', { reason: 'before-remove' })).body.version.reason, 'before-remove');
    const r1 = await app.call('GET', '/projects/rt/versions/1');
    assert.equal(r1.body.files[T], fs.readFileSync(path.join(import.meta.dirname, '..', 'examples', 'traffic-fpga', 'src/timer.vhd'), 'utf8'));
    assert.equal((await app.call('GET', '/projects/rt/versions/7')).status, 404);
    // (#6529) a file's versions
    assert.deepEqual((await app.call('GET', `/projects/rt/versions?path=${encodeURIComponent(T)}`)).body.versions.map(v => [v.id, v.state]), [['2', 'changed'], ['1', 'added']]);
    assert.deepEqual((await app.call('GET', '/projects/rt/versions?path=src%2Fnone.vhd')).body, { versions: [] });
    // (#5741) what differs from now
    assert.deepEqual((await app.call('GET', '/projects/rt/versions/1/diff')).body.files, [{ path: T, state: 'changed' }]);
    assert.equal((await app.call('GET', '/projects/rt/versions/7/diff')).status, 404);
    // (path null: the whole project, as the page sends it)
    const r = await app.call('POST', '/projects/rt/versions/1/restore', { path: null, author: 'Ana' });
    assert.deepEqual([r.status, r.body.written, r.body.removed, r.body.before.id, r.body.version.of], [200, [T], [], '2', '1']);
    assert.equal(file('rt', T), r1.body.files[T]);
    assert.equal((await app.call('GET', '/projects/none/versions')).status, 404);
  } finally { await app.close(); }
});

test('automatic versions: one once the project is quiet, after the server\'s writes; none again before saveGap', async () => {
  await P.createProject({ name: 'au', template: 'traffic-fpga' });
  // (#5768: no timing a loaded machine breaks: the writes well inside the quiet time, the version awaited, not slept for)
  const QUIET = 400;
  const until = async (fn, what, ms = 10000) => { for (let t = Date.now(); Date.now() - t < ms; await sleep(25)) if (await fn()) return; assert.fail(`timed out: ${what}`); };
  const stop = startAutoVersions(P, { quiet: QUIET });
  try {
    await P.writeFile('au', T, '-- 1\n');
    await P.writeFile('au', T, '-- 2\n');
    // (build/'s files are not the project's changes)
    await P.writeFile('au', 'build/x.txt', 'x');
    await until(async () => (await serverVersions(P).list('au')).length > 0, 'the automatic version');
    await sleep(2 * QUIET);
    const l = await serverVersions(P).list('au');
    assert.deepEqual(l.map(v => [v.id, v.reason]), [['1', 'save']]);
    assert.equal((await serverVersions(P).read('au', '1')).files[T], '-- 2\n');
    await P.writeFile('au', T, '-- 3\n');
    await sleep(3 * QUIET);
    assert.equal((await serverVersions(P).list('au')).length, 1);
  } finally { stop(); }
  // stopped: no more
  await P.writeFile('au', T, '-- 4\n');
  await sleep(3 * QUIET);
  assert.equal((await serverVersions(P).list('au')).length, 1);
});

test('the folder\'s texts by their hash only: a name that is no hash refused', async () => {
  const b = folderBackend(P);
  await P.createProject({ name: 'fb', template: 'traffic-fpga' });
  await assert.rejects(b.putText('fb', '../../x', 't'), /not a text's hash/);
  assert.equal(await b.getText('fb', 'a'.repeat(64)), null);
  assert.equal(await b.readIndex('fb'), null);
});

test('#5741 version_diff: the files that differ from now; one file\'s change, a text file\'s lines, a drawing\'s objects', async () => {
  await P.createProject({ name: 'vd', template: 'traffic-fpga' });
  const F = 'basys2/src/traffic.fsm.json';
  await call('versions', { action: 'save', project: 'vd', name: 'v1' });
  assert.equal(plain((await call('versions', { action: 'diff', project: 'vd', version: '1' })).text), "'vd' is as version 1 has it.");
  await P.writeFile('vd', T, file('vd', T).replace(/^/, '-- a line\n'));
  const m = JSON.parse(file('vd', F));
  m.states[0].x += 40;
  await P.writeFile('vd', F, `${JSON.stringify(m, null, 2)}\n`);
  await P.writeFile('vd', 'basys2/src/extra.vhd', '-- extra\n');
  const all = await call('versions', { action: 'diff', project: 'vd', version: '1' });
  assert.equal(plain(all.text), [
    "'vd' against version 1: 4 file(s) differ.",
    '  basys2/src/extra.vhd: added since',
    `  ${T}: changed since`,
    `  ${F}: changed since`,
    '  silinx.json: changed since',
  ].join('\n'));
  assert.deepEqual(all.data.files.map(f => f.state), ['added', 'changed', 'changed']);
  const text = await call('versions', { action: 'diff', project: 'vd', version: '1', path: T });
  assert.match(plain(text.text), /^--- basys2\/src\/timer\.vhd \(version 1\)\n\+\+\+ basys2\/src\/timer\.vhd \(now\)\n@@ [^\n]+\n\+-- a line\n/);
  const id = JSON.parse(file('vd', F)).states[0].id;
  assert.equal(plain((await call('versions', { action: 'diff', project: 'vd', version: '1', path: F })).text), `${F}, version 1 to now: 1 change(s).\n  moved states/${id} (${m.states[0].name})`);
  assert.equal(plain((await call('versions', { action: 'diff', project: 'vd', version: '1', path: 'basys2/src/sevenseg.v' })).text), 'basys2/src/sevenseg.v, version 1 to now: no change.');
  const no = await call('versions', { action: 'diff', project: 'vd', version: '1', path: 'basys2/src/none.vhd' });
  assert.deepEqual([no.isError, no.text], [true, "versions: 'basys2/src/none.vhd' is in neither version 1 nor the project"]);
  const bad = await call('versions', { action: 'diff', project: 'vd', version: '9' });
  assert.deepEqual([bad.isError, bad.text], [true, "versions: no version 9 of 'vd' (versions list: the versions kept)"]);
});

test('#6933 the route: a version an editor asked for (`editor` true, the owner\'s shared page) marked so in the index, any other not', async () => {
  const app = await startApp();
  try {
    await P.createProject({ name: 'red', template: 'traffic-fpga' });
    assert.equal((await app.call('POST', '/projects/red/versions', { label: 'theirs', author: 'Rui', editor: true })).body.version.id, '1');
    await P.writeFile('red', T, '-- c\n');
    assert.equal((await app.call('POST', '/projects/red/versions', { label: 'not', editor: 'yes' })).body.version.id, '2');
    const ix = JSON.parse(fs.readFileSync(path.join(P.projectDir('red'), '.silinx', 'versions', 'index.json'), 'utf8'));
    assert.deepEqual(ix.versions.map(v => [v.id, v.editor ?? false]), [['1', true], ['2', false]]);
  } finally { await app.close(); }
});

// #7691: a reason the page asks for (web/js/versions-risky.js, Rename Signal in HDL's before-rename) refused by the route: its
// version not kept, a WARNING on every rename; every one of the page's reasons accepted
test('#7691 the route takes every reason the page\'s commands ask a version for', async () => {
  const app = await startApp();
  try {
    await P.createProject({ name: 'reasons', template: 'traffic-fpga' });
    const page = fs.readFileSync(path.join(import.meta.dirname, '..', 'web', 'js', 'versions-risky.js'), 'utf8');
    const reasons = [...new Set(page.match(/'before-[a-z]+'/g).map((r) => r.slice(1, -1)))];
    assert.ok(reasons.includes('before-rename') && reasons.length >= 9, reasons.join(', '));
    for (const reason of reasons) {
      const r = await app.call('POST', '/projects/reasons/versions', { reason });
      assert.equal(r.status, 200, `${reason}: ${r.body.error}`);   // (nothing changed since the last one: kept once, the others not again)
    }
  } finally { await app.close(); }
});
