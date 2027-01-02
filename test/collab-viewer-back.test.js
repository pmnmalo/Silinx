// #12208: an editor made a viewer while its network was away, and later an editor again: what it typed meanwhile is not taken, its page
// takes the project as the owner has it and says so, and what it types once an editor again reaches everyone. A deletion made meanwhile
// too; and a change the owner had already is no reason to take anything again. The pages' own modules in the world of test/races/.
import './races/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { Run } from './races/search.mjs';
import { docFile } from '../core/collab-doc.js';
import { takenAnew } from '../core/collab-leaving.js';

const P = 'src/a.vhd', AWAY = '\u4e00\u4e8c\u4e09', AFTER = '\u5927\u5c0f';
async function played(seed, change) {
  const run = new Run(seed, [{ id: 1, t: 0, who: 'Eva', op: 'none' }], {});
  try {
    await run.start();
    const session = run.people.get('Ana').page.session(), rui = run.people.get('Rui'), client = () => session.peers().find(x => x.name === 'Rui').client;
    const editor = () => rui.page.docs().find(d => d.path === P)?.editor;
    await run.go(() => rui.page.open(P), 20000); await run.go(null, 5000);
    const before = docFile(run.people.get('Ana').page.doc(), P), said = rui.page.said.length;
    run.world.offline(rui.page, 8000); await run.go(null, 1500);
    change(editor());
    await run.go(() => session.demote(client()), 10000); await run.go(null, 90000);
    const viewer = { text: docFile(rui.page.doc(), P), editor: rui.page.m['collab-state'].collab.editor };
    await run.go(() => session.promote(client()), 10000); await run.go(null, 30000);
    if (!editor()) { await run.go(() => rui.page.open(P), 20000); await run.go(null, 5000); }
    editor().type(0, 0, AFTER); await run.go(null, 30000);
    return { before, viewer, disk: (await run.world.disk())[P], docs: [...run.people.values()].map(p => docFile(p.page.doc(), P)), said: rui.page.said.slice(said).map(x => x.text) };
  } finally { run.world.close(); }
}

for (const [what, change] of [['typed', ed => ed.type(3, 3, AWAY)], ['deleted', ed => ed.type(3, 9, '')]]) {
  test(`an editor ${what} with no network as it was made a viewer: the owner's project again, then an editor as any other`, async () => {
    for (const seed of ['away1', 'away2', 'away3']) {
      const r = await played(seed, change);
      assert.deepEqual(r.viewer, { text: r.before, editor: false }, `as the owner has it, ${seed}`);
      assert.equal(r.disk, AFTER + r.before, `on the disk, ${seed}`);
      for (const d of r.docs) assert.equal(d, AFTER + r.before, `in every page, ${seed}`);
      assert.equal(r.said.filter(t => /not taken|not sent/.test(t)).length, 1, r.said.join('\n'));
    }
  });
}

test('made a viewer: only a change that the owner\'s whole document lacks is one not taken', () => {
  const owner = new Y.Doc(), mine = new Y.Doc(), ups = [];
  owner.getText('t').insert(0, 'abcdef');
  Y.applyUpdate(mine, Y.encodeStateAsUpdate(owner));
  mine.on('update', u => ups.push(u));
  const scene = () => { const events = [], doc = new Y.Doc(); Y.applyUpdate(doc, Y.encodeStateAsUpdate(mine), 'remote'); return { events, side: takenAnew({ doc, onEvent: e => events.push(e) }) }; };
  const whole = () => Y.encodeStateAsUpdate(owner);
  mine.getText('t').delete(1, 2);
  // a deletion the owner lacks
  let s = scene(); assert.equal(s.side.viewer(false, ups), false); s.side.whole(true, whole());
  assert.deepEqual(s.events, [{ type: 'role', role: 'viewer', refused: true }]);
  s.side.whole(true, whole()); assert.equal(s.events.length, 1, 'said once');
  // an editor again before the owner's document came: the project anew, no word of a viewer
  s = scene(); s.side.viewer(false, ups); s.side.editor(); s.side.whole(true, whole());
  assert.deepEqual(s.events, [{ type: 'anew' }]);
  // the owner has it: nothing
  for (const u of ups) Y.applyUpdate(owner, u);
  s = scene(); s.side.viewer(false, ups); s.side.whole(true, whole());
  assert.deepEqual(s.events, []);
});
