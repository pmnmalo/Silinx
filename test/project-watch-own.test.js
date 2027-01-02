// The server's own writes known by what it wrote (#4726, server/own-writes.js, server/project-watch.js): while a page's
// request holds the project, or a run of the server's, what the server wrote itself is not told to the page that asked
// (told to its other tabs, #3972), and what another process wrote meanwhile (the MCP server, an editor) is told to every
// page; a run's build summary is the run's; a request whose writes are not all recorded (git's, a merge's) keeps the
// old rule (every change its own). Also: a real `silinx mcp`-like process writing during a run reaches the page.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createProjectWatcher } from '../server/project-watch.js';
import { noteWritten, noteInPlace, noteRemoved, noteGone, noteMoving, isOwnChange } from '../server/own-writes.js';
import { scratchEnv, sleep, startApp } from './server-helpers.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let tmp, P;
before(async () => { tmp = await scratchEnv('silinx-watch-own-'); P = await import('../server/projects.js'); });
after(() => fs.rm(tmp, { recursive: true, force: true }));
const tick = () => sleep(15);

async function setup(name, { busy = () => false } = {}) {
  assert.equal((await P.createProject({ name })).name, name);
  const dir = P.projectDir(name);
  await P.writeFile(name, 'src/top.vhd', 'entity top is end;\n');
  const w = createProjectWatcher({ dirOf: P.projectDir, busy, interval: 60_000 });
  const seen = { A: [], B: [] };
  for (const c of ['A', 'B']) w.subscribe(name, ev => seen[c].push(...ev.changes.map(x => `${x.kind} ${x.path}${ev.tab ? ' (tab)' : ''}`)), { client: c });
  await w.check(name);
  const look = async () => { seen.A.length = 0; seen.B.length = 0; await w.check(name); return { A: [...seen.A].sort(), B: [...seen.B].sort() }; };
  return { w, dir, look };
}

test('own-writes: a file written is its own while its text is the one written; a removed file or folder, its own deletion', async () => {
  const dir = path.join(tmp, 'ow');
  await fs.mkdir(path.join(dir, 'sub'), { recursive: true });
  const f = path.join(dir, 'a.txt');
  noteWritten(f, 'one');
  await fs.writeFile(f, 'one');
  assert.equal(await isOwnChange(f, 'created'), true);
  assert.equal(await isOwnChange(f, 'changed'), true);
  await fs.writeFile(f, 'two');   // (another process, after it)
  assert.equal(await isOwnChange(f, 'changed'), false);
  assert.equal(await isOwnChange(f, 'deleted'), false, 'a file written, not removed: its deletion is another\'s');
  assert.equal(await isOwnChange(path.join(dir, 'never.txt'), 'created'), false);
  noteRemoved(path.join(dir, 'sub'));
  assert.equal(await isOwnChange(path.join(dir, 'sub', 'deep', 'x.txt'), 'deleted'), true, 'below a removed folder');
  assert.equal(await isOwnChange(path.join(dir, 'other.txt'), 'deleted'), false);
  // a move: the new path written with the old one's text, the old one removed; its case only, the new one kept
  await fs.writeFile(path.join(dir, 'm.txt'), 'moved');
  await noteMoving(path.join(dir, 'm.txt'), path.join(dir, 'n.txt'));
  await fs.rename(path.join(dir, 'm.txt'), path.join(dir, 'n.txt'));
  assert.equal(await isOwnChange(path.join(dir, 'n.txt'), 'created'), true);
  assert.equal(await isOwnChange(path.join(dir, 'm.txt'), 'deleted'), true);
  await noteMoving(path.join(dir, 'n.txt'), path.join(dir, 'N.txt'));
  await fs.rename(path.join(dir, 'n.txt'), path.join(dir, 'N.txt'));
  assert.equal(await isOwnChange(path.join(dir, 'N.txt'), 'created'), true);
  assert.equal(await isOwnChange(path.join(dir, 'N.txt'), 'changed'), true);
  if (process.platform === 'linux') assert.equal(await isOwnChange(path.join(dir, 'n.txt'), 'deleted'), true, 'a case-sensitive file system: two paths');
});

test('#11937 own-writes: a file written, once another text was seen in its place, is no longer its own, that text put back; not yet in place, still', async () => {
  const f = path.join(tmp, 'back.txt'), own = async (text, kind = 'changed') => { await (text === null ? fs.rm(f) : fs.writeFile(f, text)); return isOwnChange(f, kind); };
  // (recorded before it is renamed in: what is there meanwhile is the text before it)
  await fs.writeFile(f, 'zero');
  noteWritten(f, 'one');
  assert.equal(await isOwnChange(f, 'changed'), false);
  assert.equal(await own('one'), true, 'its own, looked at before it was in place');
  assert.deepEqual([await own('two'), await own('one')], [false, false], 'seen in place, another text over it, put back');
  noteInPlace(noteWritten(f, 'three'));
  assert.deepEqual([await own('two'), await own('three')], [false, false], 'in place, never looked at, another text over it, put back');
  noteInPlace(noteWritten(f, 'four'));
  assert.deepEqual([await own('four'), await own(null, 'deleted'), await own('four', 'created')], [true, false, false], 'deleted by another, put back');
  // (a later write recorded while the one before it is said in place: not in place itself)
  const five = noteWritten(f, 'five');
  noteWritten(f, 'six');
  noteInPlace(five);
  assert.deepEqual([await own('five'), await own('six')], [false, true]);
});

for (const [how, held] of [['no request of the page running', false], ['a request of the page running', true]]) test(`#11937 a file the page wrote, changed by another process with ${how}, then put back during a request: told both times`, async () => {
  const N = `Back${held}`, { w, dir, look } = await setup(N), f = path.join(dir, 'src', 'top.vhd'), mine = 'entity top is end entity;\n';
  const during = async (yes, fn) => { const release = yes ? w.hold(N, 'A', { known: true }) : () => {}; await tick(); await fn(); const got = await look(); release(); const after = await look(); return [...got.A, ...after.A]; };
  assert.deepEqual(await during(true, () => P.writeFile(N, 'src/top.vhd', mine)), [], 'its own');
  assert.deepEqual(await during(held, () => fs.writeFile(f, 'entity top is end ENTITY;\n')), ['changed src/top.vhd']);   // (as long as its own)
  assert.deepEqual(await during(true, () => fs.writeFile(f, mine)), ['changed src/top.vhd'], 'put back');
  assert.deepEqual(await during(true, () => P.writeFile(N, 'src/top.vhd', `${mine}--\n`)), [], 'its own again');
  w.close();
});

test('#12158 own-writes: a file removed, once another process made it again, its deletion is that process\'s; below a removed folder too; not while the removal is under way', async () => {
  const dir = path.join(tmp, 'again'), f = path.join(dir, 'sub', 'a.txt'), g = path.join(dir, 'sub', 'b.txt');
  const put = async (x, text) => { await fs.mkdir(path.dirname(x), { recursive: true }); await fs.writeFile(x, text); return isOwnChange(x, 'created'); };
  const del = async (x) => { await fs.rm(x); return isOwnChange(x, 'deleted'); };
  await put(f, 'one');
  // (recorded before it is removed: a change of it seen meanwhile is the one before)
  const r = noteRemoved(f);
  assert.equal(await isOwnChange(f, 'changed'), false);
  assert.equal(await del(f), true, 'its own');
  noteGone(r);
  assert.deepEqual([await put(f, 'two'), await del(f)], [false, false], 'made again and deleted by another');
  noteGone(noteRemoved(f));
  assert.equal(await isOwnChange(f, 'deleted'), true, 'removed again: its own again');
  // a folder: each file made again below it, the others still its own
  await put(f, 'three');
  const s = noteRemoved(path.join(dir, 'sub'));
  await fs.rm(path.join(dir, 'sub'), { recursive: true });
  noteGone(s);
  assert.deepEqual([await put(f, 'four'), await del(f), await isOwnChange(g, 'deleted')], [false, false, true]);
  // one this process wrote in the folder it had removed, changed then deleted by another
  const w = noteWritten(g, 'mine');
  assert.equal(await put(g, 'mine'), true);
  noteInPlace(w);
  await fs.writeFile(g, 'theirs');
  assert.deepEqual([await isOwnChange(g, 'changed'), await del(g)], [false, false]);
  // a file moved away, its old path
  await put(f, 'five');
  const done = await noteMoving(f, path.join(dir, 'c.txt'));
  await fs.rename(f, path.join(dir, 'c.txt'));
  done();
  assert.equal(await isOwnChange(f, 'deleted'), true);
  assert.deepEqual([await put(f, 'six'), await del(f)], [false, false], 'its old path made again and deleted by another');
  await fs.writeFile(path.join(dir, 'c.txt'), 'other');
  assert.equal(await isOwnChange(path.join(dir, 'c.txt'), 'changed'), false);
  assert.equal(await put(path.join(dir, 'c.txt'), 'five'), false, 'the moved one changed by another, then put back');
});

for (const [what, op] of [
  ['deleted', (N) => P.deleteFile(N, 'src/top.vhd')],
  ['deleted with its folder', (N) => P.deleteFile(N, 'src')],
  ['renamed', (N) => P.renameFile(N, 'src/top.vhd', 'src/toplevel.vhd')],
]) for (const held of [false, true]) test(`#12158 a file the page ${what}, made again by another process with ${held ? 'a' : 'no'} request of the page running, then deleted by it during a request: told both times`, async () => {
  const N = `Again${what.replace(/\W/g, '')}${held}`, { w, dir, look } = await setup(N), f = path.join(dir, 'src', 'top.vhd');
  const during = async (yes, fn) => { const release = yes ? w.hold(N, 'A', { known: true }) : () => {}; await tick(); await fn(); const got = await look(); release(); const after = await look(); return [...got.A, ...after.A]; };
  assert.deepEqual(await during(true, () => op(N)), [], 'its own');
  assert.deepEqual(await during(held, async () => { await fs.mkdir(path.dirname(f), { recursive: true }); await fs.writeFile(f, '-- another\'s\n'); }), ['created src/top.vhd']);
  assert.deepEqual(await during(true, () => fs.rm(f)), ['deleted src/top.vhd'], 'deleted by another');
  w.close();
});

test('a page\'s request held (known): its own writes not told to it, told to its other tab; another process\'s told to both', async () => {
  const { w, dir, look } = await setup('Known');
  const release = w.hold('Known', 'A', { known: true });
  await P.writeFile('Known', 'src/own.vhd', 'entity own is end;\n');   // (the request's: recorded)
  await fs.writeFile(path.join(dir, 'src', 'mcp.vhd'), 'entity mcp is end;\n');   // (another process's)
  const got = await look();
  release();
  const after = await look();
  const all = { A: [...got.A, ...after.A].sort(), B: [...got.B, ...after.B].sort() };
  assert.deepEqual(all.A, ['created src/mcp.vhd']);
  assert.ok(all.B.includes('created src/mcp.vhd') && all.B.includes('created src/own.vhd (tab)'));
  assert.ok(all.B.some(x => /silinx\.json \(tab\)/.test(x)), 'the description the request changed: told to the other tab');
  // a file the request wrote, written again by another process before the look: told to the page that asked too
  const r2 = w.hold('Known', 'A', { known: true });
  await tick();
  await P.writeFile('Known', 'src/own.vhd', 'entity own is end entity;\n');
  await fs.writeFile(path.join(dir, 'src', 'own.vhd'), '-- the MCP server\'s\nentity own is end;\n');
  const g2 = await look(); r2(); const a2 = await look();
  assert.ok([...g2.A, ...a2.A].includes('changed src/own.vhd'));
  // deleted by the request (Delete File): not told to it; deleted by another process meanwhile: told
  const r3 = w.hold('Known', 'A', { known: true });
  await P.deleteFile('Known', 'src/own.vhd');
  await fs.rm(path.join(dir, 'src', 'mcp.vhd'));
  const g3 = await look(); r3(); const a3 = await look();
  assert.deepEqual([...g3.A, ...a3.A].filter(x => !/silinx\.json/.test(x)).sort(), ['deleted src/mcp.vhd']);
  // a rename of the request's: not told to it
  const r4 = w.hold('Known', 'A', { known: true });
  await P.renameFile('Known', 'src/top.vhd', 'src/toplevel.vhd');
  const g4 = await look(); r4(); const a4 = await look();
  assert.deepEqual([...g4.A, ...a4.A], []);
  w.close();
});

test('a request whose writes are not all recorded (git\'s, a merge\'s): every change while it holds the project its own, as before', async () => {
  const { w, dir, look } = await setup('Opaque');
  const release = w.hold('Opaque', 'A');
  await fs.writeFile(path.join(dir, 'src', 'pulled.vhd'), '--\n');
  const got = await look();
  release();
  const after = await look();
  assert.deepEqual([...got.A, ...after.A], []);
  w.close();
});

test('a run of the server\'s: its build summary its own; another process\'s source told to every page, the server\'s own not', async () => {
  const state = { busy: false };
  const { w, dir, look } = await setup('Running', { busy: () => state.busy });
  state.busy = true;
  await fs.mkdir(path.join(dir, 'build'), { recursive: true });
  await fs.writeFile(path.join(dir, 'build', 'reports.json'), '{}');
  await P.writeFile('Running', 'constraints/top.ucf', '# pins\n');   // (a run's update of the constraints: recorded)
  await fs.writeFile(path.join(dir, 'src', 'editor.vhd'), '-- an editor\'s\n');
  const got = await look();
  assert.deepEqual(got.A, ['created src/editor.vhd']);
  assert.deepEqual(got.B, ['created src/editor.vhd']);
  state.busy = false;
  assert.deepEqual((await look()).A, []);
  w.close();
});

test('#4726 another process (as `silinx mcp`) writing a source during a run: told to the page', async () => {
  const { w, look } = await setup('McpRun', { busy: () => true });
  const code = `const P = await import(${JSON.stringify(pathToFileURL(path.join(ROOT, 'server/projects.js')).href)});
    await P.writeFile('McpRun', 'src/mcp.vhd', 'entity mcp is end;\\n');`;
  await new Promise((resolve, reject) => {
    const c = spawn(process.execPath, ['--input-type=module', '-e', code], { env: process.env, stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    c.stderr.on('data', d => { err += d; });
    c.on('exit', k => (k === 0 ? resolve() : reject(new Error(err))));
  });
  const got = await look();
  assert.deepEqual(got.A, ['changed silinx.json', 'created src/mcp.vhd']);
  w.close();
});

// #10113 regression: a change made while such a request was answered was taken for the server's own, never told
test('#10113 the server: another process\'s source written while a version is kept, or a run asked for: told to the page that asked', async () => {
  const app = await startApp();
  const w = app.app.locals.watcher;
  try {
    await P.createProject({ name: 'Asked' });
    const seen = [];
    const off = w.subscribe('Asked', ev => seen.push(...ev.changes.map(c => c.path)), { client: 'A' });
    await w.check('Asked');
    const ask = (method, url, body) => fetch(`${app.base}${url}`, { method, headers: { 'Content-Type': 'application/json', 'X-Silinx-Client': 'A' }, body: JSON.stringify(body) });
    // (written once the request holds the project: its hold taken, before it is answered)
    const acquire = w.acquire;
    let n = 0;
    w.acquire = async (...a) => { const r = await acquire(...a); await fs.writeFile(path.join(P.projectDir('Asked'), `vscode${++n}.txt`), 'x'); await w.check('Asked'); return r; };
    assert.equal((await ask('POST', '/projects/Asked/versions', { label: 'one' })).status, 200);
    await w.check('Asked');
    assert.deepEqual(seen, ['vscode1.txt']);
    for (const run of ['implement', 'firmware', 'build', 'ps', 'ps-run', 'program', 'program-system', 'prom', 'identify', 'capture']) {
      seen.length = 0;
      await (await ask('POST', `/projects/Asked/${run}`, { board: 'none' })).text();   // (refused, or not: its hold is what counts)
      await w.check('Asked');
      assert.deepEqual(seen.filter(x => /^vscode/.test(x)), [`vscode${n}.txt`], run);
    }
    off();
  } finally { await app.close(); }
});

// #10113: the stream says that it listens once its first look is done, never before (what the page reads from then on
// has no change it is not told of)
test('#10113 the server: the events say they are listened to once the first look is done; a change after it told', async () => {
  let done;
  const w = createProjectWatcher({ dirOf: () => tmp, interval: 60_000, scanDir: () => new Promise(r => { done = r; }) });
  const seen = [];
  w.subscribe('Slow', ev => seen.push(...ev.changes));
  let ready = false;
  const p = w.ready('Slow').then(() => { ready = true; });
  await tick();
  assert.equal(ready, false);
  done(new Map([['a.vhd', '1:1']]));
  await p;
  const look = w.check('Slow');
  await tick();
  done(new Map([['a.vhd', '2:2']]));
  await look;
  assert.deepEqual(seen, [{ path: 'a.vhd', kind: 'changed' }]);
  await w.ready('Nobody');   // (one not watched: nothing to wait for)
  w.close();
  const app = await startApp(), ctl = new AbortController();
  try {
    await P.createProject({ name: 'Says' });
    const r = await fetch(`${app.base}/projects/Says/events`, { signal: ctl.signal });
    assert.equal(new TextDecoder().decode((await r.body.getReader().read()).value), ': watching\n\n');
  } finally { ctl.abort(); await app.close(); }
});
