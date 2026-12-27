// The open projects watched (#2843, server/project-watch.js): a file written, created, renamed or deleted in the
// project, and the build's summary written by a run, are told; nothing outside the project (another project, the
// build's other outputs, hidden files); the server's own changes (a request of the page, a run of its own) are not.
// Then through the server: GET /api/projects/:p/events tells what another process (the MCP server) writes, and
// not what the page writes through the API.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createProjectWatcher, diffScans, BUILD_WATCHED } from '../server/project-watch.js';
import { scratchEnv, startApp, sleep } from './server-helpers.js';
import { gitEnv } from './git-env.js';

let tmp;
before(async () => { tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'silinx-watch-')); });
after(() => fs.rm(tmp, { recursive: true, force: true }));

// a project's folder with a source, and a watcher of it told into `seen` (looked at by check(), not by its timer)
async function setup(name) {
  const dirOf = n => path.join(tmp, n);
  for (const n of [name, `${name}-other`]) {
    await fs.mkdir(path.join(dirOf(n), 'src'), { recursive: true });
    await fs.mkdir(path.join(dirOf(n), 'build'), { recursive: true });
    await fs.writeFile(path.join(dirOf(n), 'silinx.json'), '{}\n');
    await fs.writeFile(path.join(dirOf(n), 'src', 'top.vhd'), 'entity top is end;\n');
  }
  const state = { busy: false };
  const w = createProjectWatcher({ dirOf, busy: () => state.busy, interval: 60_000 });
  const seen = [];
  const off = w.subscribe(name, ev => seen.push(ev));
  await w.check(name);
  const dir = dirOf(name);
  // the changes told by the next look
  const next = async () => { seen.length = 0; await w.check(name); return seen.flatMap(e => { assert.equal(e.project, name); return e.changes; }); };
  return { w, dir, other: dirOf(`${name}-other`), state, next, off };
}
// (another time stamp for the next write: a write within the same millisecond and of the same size would not show)
const tick = () => sleep(15);

test('diffScans: created, changed and deleted, by path', () => {
  const a = new Map([['a', '1:1'], ['b', '1:1'], ['c', '1:1']]);
  const b = new Map([['a', '1:1'], ['b', '2:2'], ['d', '1:1']]);
  assert.deepEqual(diffScans(a, b), [{ path: 'b', kind: 'changed' }, { path: 'c', kind: 'deleted' }, { path: 'd', kind: 'created' }]);
  assert.deepEqual(diffScans(a, a), []);
});

test('a file written, created, renamed and deleted in the project: each told', async () => {
  const { w, dir, next } = await setup('p1');
  assert.deepEqual(await next(), [], 'nothing changed: nothing told');
  await tick();
  await fs.writeFile(path.join(dir, 'src', 'top.vhd'), 'entity top is end entity;\n');
  assert.deepEqual(await next(), [{ path: 'src/top.vhd', kind: 'changed' }]);
  await fs.writeFile(path.join(dir, 'src', 'add.v'), 'module add; endmodule\n');
  assert.deepEqual(await next(), [{ path: 'src/add.v', kind: 'created' }]);
  await fs.rename(path.join(dir, 'src', 'add.v'), path.join(dir, 'src', 'adder.v'));
  assert.deepEqual(await next(), [{ path: 'src/add.v', kind: 'deleted' }, { path: 'src/adder.v', kind: 'created' }]);
  await fs.rm(path.join(dir, 'src', 'adder.v'));
  assert.deepEqual(await next(), [{ path: 'src/adder.v', kind: 'deleted' }]);
  await tick();
  await fs.writeFile(path.join(dir, 'silinx.json'), '{ "top": "top" }\n');
  assert.deepEqual(await next(), [{ path: 'silinx.json', kind: 'changed' }], 'the project file too');
  await fs.mkdir(path.join(dir, 'sim', 'deep'), { recursive: true });
  await fs.writeFile(path.join(dir, 'sim', 'deep', 'tb.vhd'), '--\n');
  assert.deepEqual(await next(), [{ path: 'sim/deep/tb.vhd', kind: 'created' }], 'in a new folder');
  w.close();
});

test('the build\'s summary written by a run: told; the build\'s other outputs, hidden files, another project: not', async () => {
  const { w, dir, other, next } = await setup('p2');
  assert.deepEqual(BUILD_WATCHED, ['build/reports.json', 'build/silinx-status.json', 'build/simulation.json']);   // (the simulations' marks, #11307)
  await fs.writeFile(path.join(dir, 'build', 'reports.json'), '{"top":"top"}\n');
  await fs.writeFile(path.join(dir, 'build', 'silinx-status.json'), '{}\n');
  assert.deepEqual(await next(), [{ path: 'build/reports.json', kind: 'created' }, { path: 'build/silinx-status.json', kind: 'created' }]);
  await fs.writeFile(path.join(dir, 'build', 'top.bit'), 'bits');
  await fs.mkdir(path.join(dir, 'build', 'open'), { recursive: true });
  await fs.writeFile(path.join(dir, 'build', 'open', 'report.json'), '{}');
  await fs.writeFile(path.join(dir, '.DS_Store'), 'x');
  await fs.writeFile(path.join(dir, '.silinx.json.1.tmp'), 'x');
  await fs.writeFile(path.join(other, 'src', 'top.vhd'), 'another project\n');
  await fs.writeFile(path.join(tmp, 'loose.txt'), 'the workspace itself');
  assert.deepEqual(await next(), [], 'none of these told');
  // (a link out of the project is not a project file: server/projects.js's walk)
  await fs.symlink(path.join(other, 'src', 'top.vhd'), path.join(dir, 'src', 'link.vhd')).catch(() => {});
  assert.deepEqual(await next(), []);
  w.close();
});

test('the server\'s own changes: held while a request runs, and during a run of its own, not told', async () => {
  const { w, dir, state, next } = await setup('p3');
  // a request of the page: held while it runs; what it wrote is known once it ends
  const release = w.hold('P3');   // (by any case of its name: one folder)
  await fs.writeFile(path.join(dir, 'src', 'own.vhd'), '--\n');
  assert.deepEqual(await next(), [], 'held: nothing told');
  release();
  release();   // (twice: once only)
  assert.deepEqual(await next(), [], 'released: the page\'s own file is known');
  await fs.writeFile(path.join(dir, 'src', 'mcp.vhd'), '--\n');
  assert.deepEqual(await next(), [{ path: 'src/mcp.vhd', kind: 'created' }], 'another process\'s file after it: told');
  // a run of its own (Implement Design from the page): its summary is not told, during the run nor once it ends
  state.busy = true;
  await fs.writeFile(path.join(dir, 'build', 'reports.json'), '{}');
  assert.deepEqual(await next(), []);
  await tick();
  await fs.writeFile(path.join(dir, 'build', 'reports.json'), '{"done":true}');
  state.busy = false;
  assert.deepEqual(await next(), [], 'the run ended: its last writes known');
  await tick();
  await fs.writeFile(path.join(dir, 'build', 'reports.json'), '{"mcp":true}');
  assert.deepEqual(await next(), [{ path: 'build/reports.json', kind: 'changed' }], 'a run of another process: told');
  // a project not watched: holding it does nothing
  assert.doesNotThrow(() => w.hold('nobody')());
  w.close();
});

test('#2913 a request ending while the folder is read: its writes not told, by that look nor the next', async () => {
  // the folder as a scan reads it, and the scans let finish one by one
  const files = new Map([['silinx.json', '1']]);
  const pending = [];
  const scanDir = () => { const read = new Map(files); return new Promise(resolve => pending.push(() => resolve(read))); };   // (read when the scan starts)
  const settle = async () => { await new Promise(r => setImmediate(r)); while (pending.length) { pending.shift()(); await new Promise(r => setImmediate(r)); } };
  const w = createProjectWatcher({ dirOf: n => n, scanDir, interval: 60_000 });
  const seen = [];
  w.subscribe('p', ev => seen.push(...ev.changes));
  await settle();
  // the timer's look reads the folder (before the request's write) ...
  const look = w.check('p');
  await new Promise(r => setImmediate(r));
  const read = pending.shift();
  // ... while the page's request writes silinx.json and ends
  const release = w.hold('p');
  files.set('silinx.json', '2');
  release();
  read();   // (that look's scan: the folder before the write)
  await settle();
  await look;
  await settle();
  assert.deepEqual(seen, [], 'the page\'s own write: known');
  // another process's write after it: told
  files.set('silinx.json', '3');
  const after = w.check('p');
  await settle();
  await after;
  assert.deepEqual(seen, [{ path: 'silinx.json', kind: 'changed' }]);
  w.close();
});

test('unsubscribed: the project no longer watched once its last page left', async () => {
  const { w, off } = await setup('p4');
  const off2 = w.subscribe('p4', () => {});
  off();
  assert.equal(w.watching('p4'), true, 'another page still listens');
  off2();
  assert.equal(w.watching('p4'), false);
  w.close();
});

test('the server: GET /api/projects/:p/events tells another process\'s changes, not the page\'s own', async () => {
  const scratch = await scratchEnv('silinx-watch-api-');
  const P = await import('../server/projects.js');
  const app = await startApp();
  try {
    assert.equal((await app.call('POST', '/projects', { name: 'Watched' })).status, 200);
    assert.equal((await app.call('GET', '/projects/Nope/events')).status, 404, 'a project that does not exist: its error');
    const ctl = new AbortController();
    const r = await fetch(`${app.base}/projects/Watched/events`, { signal: ctl.signal });
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /^text\/event-stream/);
    const events = [];
    const reader = r.body.getReader();
    (async () => {
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        let chunk;
        try { chunk = await reader.read(); } catch { return; }
        if (chunk.done) return;
        buf += dec.decode(chunk.value, { stream: true });
        let k;
        while ((k = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, k); buf = buf.slice(k + 2);
          const data = block.split('\n').filter(l => l.startsWith('data: ')).map(l => l.slice(6)).join('\n');
          if (data) events.push(JSON.parse(data));
        }
      }
    })();
    const watcher = app.app.locals.watcher;
    for (let k = 0; k < 50 && !watcher.watching('Watched'); k++) await sleep(10);
    await watcher.check('Watched');
    const settle = async () => { await watcher.check('Watched'); await sleep(50); };
    // the page writes a source, and the project: not told back to it
    assert.equal((await app.call('PUT', '/projects/Watched/file?path=src/page.vhd', 'entity page is end;\n')).status, 200);
    const pj = (await app.call('GET', '/projects/Watched')).body;
    assert.equal((await app.call('PUT', '/projects/Watched', { ...pj, fileTree: undefined, top: null })).status, 200);
    await settle();
    assert.deepEqual(events, [], 'the page\'s own writes are not told');
    // the MCP server (another process, the same functions) writes a source: told
    await P.writeFile('Watched', 'src/mcp.vhd', 'entity mcp is end;\n');
    await settle();
    // (the source, and the project that lists it now)
    assert.deepEqual(events, [{ project: 'Watched', changes: [{ path: 'silinx.json', kind: 'changed' }, { path: 'src/mcp.vhd', kind: 'created' }] }]);
    ctl.abort();
    for (let k = 0; k < 50 && watcher.watching('Watched'); k++) await sleep(10);
    assert.equal(watcher.watching('Watched'), false, 'the page gone: not watched');
  } finally {
    await app.close();
    await fs.rm(scratch, { recursive: true, force: true });
  }
});

// #3972 regression: a page's request was known to every page, so another tab on the same project was never told what
// it changed (and that tab's next save replaced it). It is known to the page that asked only.
test('#3972 a page\'s request: told to the project\'s other pages, not to it; a request of no page, and a run, to none', async () => {
  const { w, dir, state, off } = await setup('p5');
  off();
  const seen = { a: [], b: [], anon: [] };
  w.subscribe('p5', ev => seen.a.push(...ev.changes), { client: 'tab-a' });
  w.subscribe('p5', ev => seen.b.push(...ev.changes), { client: 'tab-b' });
  w.subscribe('p5', ev => seen.anon.push(...ev.changes));   // (a page that names none: as before)
  const look = async () => { for (const k of Object.keys(seen)) seen[k].length = 0; await w.check('p5'); return { ...seen }; };
  await w.check('p5');
  // tab A's save: told to B, while it runs and once it ended (by one look only)
  let release = w.hold('p5', 'tab-a');
  await fs.writeFile(path.join(dir, 'src', 'a.vhd'), '--\n');
  assert.deepEqual(await look(), { a: [], b: [{ path: 'src/a.vhd', kind: 'created' }], anon: [] }, 'held by A');
  await tick();
  await fs.writeFile(path.join(dir, 'src', 'a.vhd'), '-- more\n');
  release();
  assert.deepEqual(await look(), { a: [], b: [{ path: 'src/a.vhd', kind: 'changed' }], anon: [] }, 'released: its last write');
  // tab B's save right after (A's read and told: A no longer a writer): told to A
  release = w.hold('p5', 'tab-b');
  await fs.writeFile(path.join(dir, 'src', 'b.vhd'), '--\n');
  release();
  assert.deepEqual(await look(), { a: [{ path: 'src/b.vhd', kind: 'created' }], b: [], anon: [] }, 'B right after A');
  assert.deepEqual(await look(), { a: [], b: [], anon: [] }, 'told once');
  // the two tabs' holds overlapping (hold(), not acquire()): their changes not told apart, told to both (#4873)
  const ra = w.hold('p5', 'tab-a'), rb = w.hold('p5', 'tab-b');
  await fs.writeFile(path.join(dir, 'src', 'both.vhd'), '--\n');
  ra(); rb();
  assert.deepEqual(await look(), { a: [{ path: 'src/both.vhd', kind: 'created' }], b: [{ path: 'src/both.vhd', kind: 'created' }], anon: [] }, 'both held');
  // tab B's save after: told to A
  await w.check('p5');
  release = w.hold('p5', 'tab-b');
  await fs.rm(path.join(dir, 'src', 'a.vhd'));
  release();
  assert.deepEqual(await look(), { a: [{ path: 'src/a.vhd', kind: 'deleted' }], b: [], anon: [] });
  // a request that names no page: told to none, as before
  await w.check('p5');
  release = w.hold('p5');
  await fs.writeFile(path.join(dir, 'src', 'anon.vhd'), '--\n');
  release();
  assert.deepEqual(await look(), { a: [], b: [], anon: [] }, 'a request of no page');
  // tab A's request during a run: the run's files are its own, told to none
  await w.check('p5');
  state.busy = true;
  release = w.hold('p5', 'tab-a');
  await fs.writeFile(path.join(dir, 'build', 'reports.json'), '{}');
  release();
  assert.deepEqual(await look(), { a: [], b: [], anon: [] }, 'during a run');
  state.busy = false;
  assert.deepEqual(await look(), { a: [], b: [], anon: [] }, 'the run ended');
  // another process's change after all this: told to every page
  await fs.writeFile(path.join(dir, 'src', 'mcp.vhd'), '--\n');
  const told = [{ path: 'src/mcp.vhd', kind: 'created' }];
  assert.deepEqual(await look(), { a: told, b: told, anon: told });
  w.close();
});

// #3972: the two tabs' requests at once: the second waits for the first's end and its changes read, so each tab's
// changes are told to the other; a request of no page waits for none; one waited for longer than `wait`: held anyway.
test('#3972 acquire: another page\'s request on the project waited for, each one\'s changes told to the other', async () => {
  const { w, dir, off } = await setup('p6');
  off();
  w.close();
  const watcher = createProjectWatcher({ dirOf: n => path.join(tmp, n), interval: 60_000, wait: 300 });
  const seen = { a: [], b: [] };
  watcher.subscribe('p6', ev => seen.a.push(...ev.changes.map(c => c.path)), { client: 'tab-a' });
  watcher.subscribe('p6', ev => seen.b.push(...ev.changes.map(c => c.path)), { client: 'tab-b' });
  await watcher.check('p6');
  const relA = await watcher.acquire('p6', 'tab-a');
  let relB = null;
  const b = watcher.acquire('p6', 'tab-b').then(r => { relB = r; });
  await fs.writeFile(path.join(dir, 'src', 'a1.vhd'), '--\n');
  await sleep(30);
  assert.equal(relB, null, 'B waits while A\'s request runs');
  relA();
  await b;
  assert.deepEqual(seen, { a: [], b: ['src/a1.vhd'] }, 'A\'s change read and told to B before B\'s request');
  await fs.writeFile(path.join(dir, 'src', 'b1.vhd'), '--\n');
  // (and A's next request, while B's runs, waits in turn)
  let relA2 = null;
  const a2 = watcher.acquire('p6', 'tab-a').then(r => { relA2 = r; });
  await sleep(30);
  assert.equal(relA2, null);
  relB();
  await a2;
  assert.deepEqual(seen, { a: ['src/b1.vhd'], b: ['src/a1.vhd'] }, 'B\'s told to A');
  relA2();
  await watcher.check('p6');
  // a request of the same page, or of no page: not waited for
  const r1 = await watcher.acquire('p6', 'tab-a');
  // (held at once: before the next turn of the event loop, whatever the machine's load, #6286)
  const atOnce = (p) => Promise.race([p, new Promise((r) => setImmediate(() => r(null)))]);
  const same = await atOnce(watcher.acquire('p6', 'tab-a')), none = await atOnce(watcher.acquire('p6'));
  assert.deepEqual([typeof same, typeof none], ['function', 'function'], 'not waited for');
  same(); none();
  // waited for longer than `wait` (300 ms here): held anyway, both pages' changes then told to neither
  const t1 = Date.now();
  const r2 = await watcher.acquire('p6', 'tab-b');
  assert.ok(Date.now() - t1 >= 250, 'waited up to `wait`');
  await fs.writeFile(path.join(dir, 'src', 'late.vhd'), '--\n');
  r1(); r2();
  for (const k of Object.keys(seen)) seen[k].length = 0;
  await watcher.check('p6');
  await watcher.check('p6');
  assert.deepEqual(seen, { a: [], b: [] });
  watcher.close();
});

// #4873: A's request writes and runs past `wait`; B's, held anyway, writes the same file after it. Neither is told
// apart: both pages are told, so A, whose write is no longer on disk, reads it again (told to neither before: A stale)
test('#4873 two pages\' writes overlapping (one held after waiting `wait`): the file told to both pages', async () => {
  const { w, dir, off } = await setup('p8');
  off();
  w.close();
  const watcher = createProjectWatcher({ dirOf: n => path.join(tmp, n), interval: 60_000, wait: 200 });
  const seen = { a: [], b: [] };
  watcher.subscribe('p8', ev => seen.a.push(...ev.changes.map(c => `${c.path} ${c.kind}`)), { client: 'tab-a' });
  watcher.subscribe('p8', ev => seen.b.push(...ev.changes.map(c => `${c.path} ${c.kind}`)), { client: 'tab-b' });
  const file = path.join(dir, 'src', 'shared.vhd');
  await watcher.check('p8');
  await fs.writeFile(file, '-- before\n');
  await watcher.check('p8');
  assert.deepEqual(seen, { a: ['src/shared.vhd created'], b: ['src/shared.vhd created'] }, 'another process\'s: told to both');
  for (const k of Object.keys(seen)) seen[k].length = 0;
  const relA = await watcher.acquire('p8', 'tab-a');
  await fs.writeFile(file, '-- A\n');
  const t0 = Date.now();
  const relB = await watcher.acquire('p8', 'tab-b');   // (A still running: B held after `wait`)
  assert.ok(Date.now() - t0 >= 150, 'B waited up to `wait`');
  await fs.writeFile(file, '-- B, the later write\n');
  relB();
  relA();
  await watcher.check('p8');
  await watcher.check('p8');
  assert.deepEqual(seen, { a: ['src/shared.vhd changed'], b: ['src/shared.vhd changed'] });
  // the next request of one page, alone: told to the other page only, as before
  for (const k of Object.keys(seen)) seen[k].length = 0;
  const relA2 = await watcher.acquire('p8', 'tab-a');
  await fs.writeFile(file, '-- A again\n');
  relA2();
  await watcher.check('p8');
  await watcher.check('p8');
  assert.deepEqual(seen, { a: [], b: ['src/shared.vhd changed'] });
  watcher.close();
});

test('#3972 the server: a page\'s write (X-Silinx-Client) told to the project\'s other page, not to it', async () => {
  const scratch = await scratchEnv('silinx-watch-tabs-');
  const app = await startApp();
  const ctl = new AbortController();
  try {
    assert.equal((await app.call('POST', '/projects', { name: 'Tabs' })).status, 200);
    const listen = async (client) => {
      const r = await fetch(`${app.base}/projects/Tabs/events`, { signal: ctl.signal, headers: { 'X-Silinx-Client': client } });
      assert.equal(r.status, 200);
      const events = [];
      (async () => {
        const reader = r.body.getReader(), dec = new TextDecoder();
        let buf = '';
        for (;;) {
          let chunk;
          try { chunk = await reader.read(); } catch { return; }
          if (chunk.done) return;
          buf += dec.decode(chunk.value, { stream: true });
          let k;
          while ((k = buf.indexOf('\n\n')) >= 0) {
            const data = buf.slice(0, k).split('\n').filter(l => l.startsWith('data: ')).map(l => l.slice(6)).join('\n');
            buf = buf.slice(k + 2);
            if (data) events.push(JSON.parse(data));
          }
        }
      })();
      return events;
    };
    const watcher = app.app.locals.watcher;
    const a = await listen('tab-a'), b = await listen('tab-b');
    await sleep(50);
    await watcher.check('Tabs');
    const settle = async () => { await watcher.check('Tabs'); await watcher.check('Tabs'); await sleep(50); };
    const put = await fetch(`${app.base}/projects/Tabs/file?path=src/a.vhd`, { method: 'PUT', headers: { 'Content-Type': 'text/plain', 'X-Silinx-Client': 'tab-a' }, body: 'entity a is end;\n' });
    assert.equal(put.status, 200);
    await settle();
    assert.deepEqual(a, [], 'not told to the page that wrote it');
    // (the source, and the project that lists it now; by path: a look of the watcher's timer between the two writes tells
    // them in two events, the source first, #9209)
    assert.deepEqual(b.flatMap(e => e.changes).sort((x, y) => x.path.localeCompare(y.path)), [{ path: 'silinx.json', kind: 'changed' }, { path: 'src/a.vhd', kind: 'created' }]);
    assert.ok(b.every(e => e.tab === true), 'said to be another page\'s');
    // the two tabs' writes at once: each one's told to the other (the second request waited for the first)
    a.length = 0; b.length = 0;
    const write = (client, rel) => fetch(`${app.base}/projects/Tabs/file?path=${rel}`, { method: 'PUT', headers: { 'Content-Type': 'text/plain', 'X-Silinx-Client': client }, body: `-- ${rel}\n` });
    assert.deepEqual((await Promise.all([write('tab-a', 'src/x.vhd'), write('tab-b', 'src/y.vhd')])).map(r => r.status), [200, 200]);
    await settle();
    assert.deepEqual(a.flatMap(e => e.changes).filter(c => c.path.startsWith('src/')), [{ path: 'src/y.vhd', kind: 'created' }]);
    assert.deepEqual(b.flatMap(e => e.changes).filter(c => c.path.startsWith('src/')), [{ path: 'src/x.vhd', kind: 'created' }]);
  } finally {
    ctl.abort();
    await app.close();
    await fs.rm(scratch, { recursive: true, force: true });
  }
});

// #9468 regression: a branch switched to and one merged in write what the branches have, not what the page sent: told to
// the page that asked, as a pull's (its open documents kept the previous branch's text)
test('#9468 the server: git/switch and git/merge: the files they changed told to the page that asked', async () => {
  const scratch = await scratchEnv('silinx-watch-branch-');
  const app = await startApp();
  const ctl = new AbortController();
  const sh = (...args) => execFileSync('git', args, { cwd: path.join(process.env.SILINX_WORKSPACE, 'Branches'), stdio: 'pipe', env: gitEnv(scratch) });
  const commit = (msg) => { sh('add', '-A'); sh('-c', 'user.name=Ana', '-c', 'user.email=ana@example.com', 'commit', '--quiet', '-m', msg); };
  try {
    assert.equal((await app.call('POST', '/projects', { name: 'Branches' })).status, 200);
    const src = path.join(process.env.SILINX_WORKSPACE, 'Branches', 'src');
    await fs.mkdir(src, { recursive: true });
    await fs.writeFile(path.join(src, 'a.vhd'), '-- main\n');
    sh('init', '--quiet');
    sh('symbolic-ref', 'HEAD', 'refs/heads/main');
    commit('main');
    sh('branch', 'old');
    sh('switch', '--quiet', '-c', 'ana');
    await fs.writeFile(path.join(src, 'a.vhd'), '-- ana\n');
    await fs.writeFile(path.join(src, 'b.vhd'), '-- ana\n');
    commit('ana');
    const told = [];
    const r = await fetch(`${app.base}/projects/Branches/events`, { signal: ctl.signal, headers: { 'X-Silinx-Client': 'tab-a' } });
    (async () => {
      const reader = r.body.getReader(), dec = new TextDecoder();
      try { for (let c; !(c = await reader.read()).done;) told.push(dec.decode(c.value, { stream: true })); } catch { /* closed */ }
    })();
    await sleep(50);
    const { watcher } = app.app.locals;
    await watcher.check('Branches');
    const post = async (op, branch) => {
      told.length = 0;
      const x = await fetch(`${app.base}/projects/Branches/git/${op}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Silinx-Client': 'tab-a' }, body: JSON.stringify({ branch }) });
      assert.equal(x.status, 200, await x.text());
      await watcher.check('Branches'); await watcher.check('Branches'); await sleep(50);
      const events = told.join('').split('\n').filter(l => l.startsWith('data: ')).map(l => JSON.parse(l.slice(6)));
      assert.ok(events.every(e => !e.tab), 'not said to be another tab\'s');
      assert.deepEqual([...new Set(events.filter(e => e.changes.some(c => c.path.startsWith('src/'))).map(e => e.command))], [op], 'said to be the command\'s (#9544)');
      return events.flatMap(e => e.changes).filter(c => c.path.startsWith('src/')).map(c => `${c.kind} ${c.path}`).sort();
    };
    assert.deepEqual(await post('switch', 'main'), ['changed src/a.vhd', 'deleted src/b.vhd']);
    assert.deepEqual(await post('merge', 'ana'), ['changed src/a.vhd', 'created src/b.vhd']);
    // #9901 regression: a page that listens only once its command has started (Open and Pull): the watch began in the middle
    // of it, and the command's files were told as another program's
    ctl.abort();
    while (watcher.watching('Branches')) await sleep(10);
    const late = [], { watching, command } = watcher;
    let off = null;
    const listen = () => { off ??= watcher.subscribe('Branches', ev => late.push(ev), { client: 'tab-a' }); };
    watcher.watching = n => { const on = watching(n); listen(); return on; };
    watcher.command = async (...a) => { const end = await command(...a); listen(); await watcher.check('Branches'); return end; };
    const y = await fetch(`${app.base}/projects/Branches/git/switch`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Silinx-Client': 'tab-a' }, body: JSON.stringify({ branch: 'old' }) });
    assert.equal(y.status, 200, await y.text());
    assert.ok(off, 'the page listens since the command started');
    await watcher.check('Branches'); await watcher.check('Branches');
    assert.deepEqual(late.map(e => [e.command, e.changes.map(c => `${c.kind} ${c.path}`).sort()]), [['switch', ['changed src/a.vhd', 'deleted src/b.vhd']]]);
    off();
  } finally {
    ctl.abort();
    await app.close();
    await fs.rm(scratch, { recursive: true, force: true });
  }
});

// #5252 regression: Export Project (.zip)… of a Silinx project gives it its id the first time (a copy's origin, #4205),
// a write of silinx.json of the server's that no hold covered: told to the page that exported it as a change made
// outside Silinx. Held as the page's other requests: not told to it, told to its other tab
test('#5252 the server: a Silinx zip given out (export.zip?copy=1), its id written: not told to the page that asked', async () => {
  const scratch = await scratchEnv('silinx-watch-export-');
  const app = await startApp();
  const ctl = new AbortController();
  try {
    assert.equal((await app.call('POST', '/projects', { name: 'Given' })).status, 200);
    const file = path.join(process.env.SILINX_WORKSPACE, 'Given', 'silinx.json');
    const listen = async (client) => {
      const r = await fetch(`${app.base}/projects/Given/events`, { signal: ctl.signal, headers: { 'X-Silinx-Client': client } });
      const events = [];
      (async () => {
        const reader = r.body.getReader(), dec = new TextDecoder();
        let buf = '';
        for (;;) {
          let chunk;
          try { chunk = await reader.read(); } catch { return; }
          if (chunk.done) return;
          buf += dec.decode(chunk.value, { stream: true });
          let k;
          while ((k = buf.indexOf('\n\n')) >= 0) {
            const data = buf.slice(0, k).split('\n').filter(l => l.startsWith('data: ')).map(l => l.slice(6)).join('\n');
            buf = buf.slice(k + 2);
            if (data) events.push(JSON.parse(data));
          }
        }
      })();
      return events;
    };
    const watcher = app.app.locals.watcher;
    const a = await listen('tab-a'), b = await listen('tab-b');
    await sleep(50);
    await watcher.check('Given');
    const before = JSON.parse(await fs.readFile(file, 'utf8')).id;
    const x = await fetch(`${app.base}/projects/Given/export.zip?kind=silinx&copy=1&backup=1`, { headers: { 'X-Silinx-Client': 'tab-a' } });
    assert.equal(x.status, 200);
    await x.arrayBuffer();
    await watcher.check('Given'); await watcher.check('Given'); await sleep(50);
    // (the id written by the export: none before)
    assert.deepEqual([before, typeof JSON.parse(await fs.readFile(file, 'utf8')).id], [undefined, 'string']);
    assert.deepEqual(a, [], 'not told to the page that exported it');
    assert.deepEqual(b, [{ project: 'Given', changes: [{ path: 'silinx.json', kind: 'changed' }], tab: true }]);
  } finally {
    ctl.abort();
    await app.close();
    await fs.rm(scratch, { recursive: true, force: true });
  }
});
