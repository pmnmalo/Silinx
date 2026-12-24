// A page that listens to a project only once its own request on it runs (#10226: a project opened, a file of it saved at
// once): what the request writes is that page's own, not told to it as changed outside Silinx (server/project-watch.js);
// told to the project's other tab as another tab's, and another program's change meanwhile told to both as before.
// The watcher alone, then the real server with a write whose text is still on its way.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { createProjectWatcher } from '../server/project-watch.js';
import { scratchEnv, sleep, startApp } from './server-helpers.js';

let tmp, P;
before(async () => { tmp = await scratchEnv('silinx-watch-late-'); P = await import('../server/projects.js'); });
after(() => fs.rm(tmp, { recursive: true, force: true }));
const tick = () => sleep(15);

// a project no page listens to yet; listen(client): what that page is told from then on
async function setup(name) {
  await P.createProject({ name });
  await P.writeFile(name, 'src/top.vhd', 'entity top is end;\n');
  const w = createProjectWatcher({ dirOf: P.projectDir, interval: 60_000 });
  const listen = client => {
    const told = [];
    const off = w.subscribe(name, ev => told.push(...ev.changes.map(c => `${c.kind} ${c.path}${ev.tab ? ' (tab)' : ''}`)), { client });
    return { told, off, take: () => told.splice(0).sort() };
  };
  const theirs = async (rel, text) => { await tick(); await fs.writeFile(path.join(P.projectDir(name), rel), text); };   // (another program)
  const mine = async (rel, text) => { await tick(); await P.writeFile(name, rel, text); };
  return { w, listen, mine, theirs, look: async () => { await w.check(name); await w.check(name); } };
}

test('#10226 a request begun before its page listens: its write not told to that page, told to the other tab as another tab\'s', async () => {
  const { w, listen, mine, theirs, look } = await setup('Late');
  const release = await w.acquire('Late', 'A', { known: true });
  const a = listen('A'), b = listen('B');
  await w.ready('Late');
  await mine('src/top.vhd', '-- mine\n');
  release();
  release();   // (finish and close, both)
  await look();
  assert.deepEqual([a.take(), b.take()], [[], ['changed src/top.vhd (tab)']]);
  // (ended: another program's change told to both)
  await theirs('src/top.vhd', '-- theirs, longer\n');
  await look();
  assert.deepEqual([a.take(), b.take()], [['changed src/top.vhd'], ['changed src/top.vhd']]);
  w.close();
});

test('#10226 another program\'s change while such a request runs: told to both pages; a request of git\'s, every change its own', async () => {
  const { w, listen, mine, theirs, look } = await setup('Meanwhile');
  const known = await w.acquire('Meanwhile', 'A', { known: true });
  const a = listen('A'), b = listen('B');
  await w.ready('Meanwhile');
  await mine('src/top.vhd', '-- mine\n');
  await theirs('src/other.vhd', '-- theirs\n');
  known();
  await look();
  assert.deepEqual([a.take(), b.take()], [['created src/other.vhd'], ['changed src/top.vhd (tab)', 'created src/other.vhd']]);
  a.off(); b.off();
  assert.equal(w.watching('Meanwhile'), false);
  const git = await w.acquire('Meanwhile', 'A');
  const again = listen('A');
  await w.ready('Meanwhile');
  await theirs('src/other.vhd', '-- git\'s, longer\n');
  git();
  await look();
  assert.deepEqual(again.take(), []);
  w.close();
});

test('#10226 a project left and opened again while a request runs: its write not told; one ended before the page listens leaves nothing held', async () => {
  const { w, listen, mine, theirs, look } = await setup('Again');
  const first = listen('A');
  await w.ready('Again');
  const release = await w.acquire('Again', 'A', { known: true });
  first.off();
  const a = listen('A');
  await w.ready('Again');
  await mine('src/top.vhd', '-- mine\n');
  release();
  await look();
  assert.deepEqual([first.take(), a.take()], [[], []]);
  a.off();
  (await w.acquire('Again', 'A'))();
  const b = listen('A');
  await w.ready('Again');
  await theirs('src/top.vhd', '-- theirs, longer\n');
  await look();
  assert.deepEqual(b.take(), ['changed src/top.vhd']);
  w.close();
});

test('#10226 the server: a file\'s write still on its way when its page listens: not told to it, told to the other tab', async () => {
  const app = await startApp(), ctl = new AbortController(), base = new URL(app.base);
  try {
    await P.createProject({ name: 'Held' });
    await P.writeFile('Held', 'src/top.vhd', 'entity top is end;\n');
    const listen = async client => {
      const r = await fetch(`${app.base}/projects/Held/events`, { headers: { 'X-Silinx-Client': client }, signal: ctl.signal });
      const said = { text: '' }, dec = new TextDecoder();
      (async () => { for await (const b of r.body) said.text += dec.decode(b, { stream: true }); })().catch(() => {});
      while (!said.text.includes(': watching')) await tick();
      return () => said.text.split('\n').filter(l => l.startsWith('data: ')).map(l => JSON.parse(l.slice(6)));
    };
    const text = '-- mine\n';
    const put = http.request({ host: base.hostname, port: base.port, method: 'PUT', path: `${base.pathname}/projects/Held/file?path=src/top.vhd`,
      headers: { 'Content-Type': 'text/plain', 'X-Silinx-Client': 'tab-a', 'Content-Length': text.length } });
    const status = new Promise((ok, no) => { put.on('error', no); put.on('response', r => { r.resume(); r.on('end', () => ok(r.statusCode)); }); });
    const asked = new Promise(r => { const { watcher } = app.app.locals, { acquire } = watcher; watcher.acquire = (...a) => { r(); return acquire(...a); }; });
    put.write(text.slice(0, 3));
    await asked;
    const a = await listen('tab-a'), b = await listen('tab-b');
    await tick();
    put.end(text.slice(3));
    assert.equal(await status, 200);
    for (let k = 0; k < 2; k++) await app.app.locals.watcher.check('Held');
    await sleep(50);
    assert.deepEqual([a(), b()], [[], [{ project: 'Held', changes: [{ path: 'src/top.vhd', kind: 'changed' }], tab: true }]]);
  } finally { ctl.abort(); await app.close(); }
});
