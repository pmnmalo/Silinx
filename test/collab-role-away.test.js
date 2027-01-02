// #12193: an editor whose network is away, or whose page is being loaded again, as the owner makes another a viewer: they come back an
// editor, and what they typed meanwhile is everyone's. The one made a viewer, away too, comes back a viewer, their change not taken.
// The pages' own modules in the world of test/races/.
import './races/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Run } from './races/search.mjs';
import * as Y from 'yjs';
import { docFile, projectDoc, publishProject, editFile } from '../core/collab-doc.js';
import { shareRoom, followRoom } from '../core/collab-client.js';
import { hostedRooms, socketPair } from '../core/collab-loop.js';

const P = 'src/a.vhd', WORD = '\u4e00\u4e8c\u4e09';
// (who loses the network for 8 s and types then; meanwhile the owner makes Rui a viewer)
async function played(who, seed) {
  const run = new Run(seed, [{ id: 1, t: 0, who: 'Eva', op: 'none' }], {});
  try {
    await run.start();
    const ana = run.people.get('Ana'), p = run.people.get(who);
    await run.go(() => p.page.open(P), 20000); await run.go(null, 5000);
    const before = new Map([...run.people].map(([n, x]) => [n, x.page.said.length]));
    run.world.offline(p.page, 8000);
    await run.go(null, 1500);
    p.page.docs().find(d => d.path === P).editor.type(3, 3, WORD);
    const session = ana.page.session();
    await run.go(() => session.demote(session.peers().find(x => x.name === 'Rui').client), 10000);
    await run.go(null, 90000);   // (back: the page tries again at growing intervals)
    const said = n => run.people.get(n).page.said.slice(before.get(n)).map(s => s.text);
    return { disk: (await run.world.disk())[P].includes(WORD), docs: [...run.people.values()].filter(x => docFile(x.page.doc(), P).includes(WORD)).map(x => x.name).sort(), all: [...run.people.keys()].sort(), said, editor: n => run.people.get(n).page.m['collab-state'].collab.editor };
  } finally { run.world.close(); }
}

test('an editor away as another is made a viewer comes back an editor: what they typed is everyone\'s and on the disk', async () => {
  for (const seed of ['away1', 'away2', 'away3']) {
    const r = await played('Eva', seed);
    assert.equal(r.disk, true, 'on the disk');
    assert.deepEqual(r.docs, r.all, 'in every page');
    assert.equal(r.editor('Eva'), true);
    assert.equal(r.editor('Rui'), false);
    assert.deepEqual(r.said('Eva').filter(t => /viewer|read only/.test(t)), []);
    assert.equal(r.said('Rui').filter(t => t === 'Ana made you a viewer: you follow the project, read only.').length, 1);
  }
});

test('the one made a viewer while away comes back a viewer: nothing of theirs is taken after it', async () => {
  const r = await played('Rui', 'away1');
  assert.equal(r.disk, false);
  assert.equal(r.editor('Rui'), false);
  assert.ok(!r.docs.includes('Ana') && !r.docs.includes('Eva'), r.docs.join());
});

test('an editor whose page was loaded again as another was made a viewer: made a viewer then, they are one, for the owner too', async () => {
  for (const seed of ['away1', 'away2', 'away3']) {
    const run = new Run(seed, [{ id: 1, t: 0, who: 'Eva', op: 'none' }], {});
    try {
      await run.start();
      const session = run.people.get('Ana').page.session(), eva = run.people.get('Eva'), peer = n => session.peers().filter(x => x.name === n);
      const loaded = run.go(() => run._reload({}, () => 0.5, eva, () => {}), 90000);
      await run.go(null, 700);
      await run.go(() => session.demote(peer('Rui')[0].client), 10000);
      await loaded; await run.go(null, 60000);
      assert.deepEqual(peer('Eva').map(x => x.role), ['editor'], 'an editor, once, for the owner');
      assert.equal(eva.page.m['collab-state'].collab.editor, true);
      await run.go(() => session.demote(peer('Eva')[0].client), 10000); await run.go(null, 10000);   // (the network's delays, as with any other)
      assert.deepEqual(peer('Eva').map(x => x.role), ['viewer'], 'a viewer for the owner');
      assert.equal(eva.page.m['collab-state'].collab.editor, false);
      assert.equal(session.snapshot().editors.length, 0, 'no key listed');
      assert.equal(eva.page.said.filter(x => x.text === 'Ana made you a viewer: you follow the project, read only.').length, 1);
    } finally { run.world.close(); }
  }
});

test('the same with another client id: its key goes off the owner\'s list, and nothing it changes is taken', async () => {
  const F = 'src/top.vhd', wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (fn, what) => { for (const t0 = Date.now(); !fn(); await wait(10)) if (Date.now() - t0 > 4000) throw new Error(`timed out: ${what}`); };
  const doc = projectDoc();
  publishProject(doc, { project: { name: 't', top: 'top', files: [{ path: F, lang: 'vhdl' }], device: { part: 'xc3s250e' }, fileTree: [F] }, files: { [F]: 'entity top is end;\n' }, owner: 'Ana' });
  const h = hostedRooms(), follower = function S() { const { client, room } = socketPair(); h.follower(room); return client; };
  const ana = await shareRoom({ url: 'silinx-host:', WebSocket: h.owner, doc, user: { name: 'Ana' }, editors: true });
  const link = { url: 'silinx-host:', WebSocket: follower, room: ana.room, key: ana.key, sign: ana.editKey, owner: ana.ownerKey };
  const live = [ana], client = n => ana.peers().find(x => x.name === n)?.client;
  try {
    const first = await followRoom({ ...link, user: { name: 'Eva' } }), rui = await followRoom({ ...link, user: { name: 'Rui' } });
    live.push(rui);
    await Promise.all([first.ready, rui.ready]);
    await until(() => first.listed && rui.listed && client('Rui') !== undefined, 'both listed');
    const snap = first.snapshot(), again = new Y.Doc();
    Y.applyUpdate(again, snap.doc); again.clientID = (snap.client + 7) >>> 0;
    await first.close();
    await until(() => client('Eva') === undefined, 'Eva out');
    await ana.demote(client('Rui'));
    const eva = await followRoom({ ...link, user: { name: 'Eva' }, resumed: { ...snap, client: again.clientID, doc: again } });
    live.push(eva);
    await eva.ready; await until(() => client('Eva') === again.clientID, 'Eva in, with another client id');
    editFile(eva.doc, F, '-- an editor\n');
    await until(() => docFile(doc, F) === '-- an editor\n', 'her change taken');
    await ana.demote(client('Eva'));
    await until(() => !eva.editor && ana.peers().find(x => x.name === 'Eva').role !== 'editor', 'a viewer, for her and for the owner');
    assert.deepEqual(ana.snapshot().editors, []);
    editFile(eva.doc, F, '-- a viewer\n');
    await wait(200);
    assert.equal(docFile(doc, F), '-- an editor\n');
  } finally { for (const p of live.reverse()) await p.close().catch(() => {}); }
});
