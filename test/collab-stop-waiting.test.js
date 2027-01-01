// #12152: Stop Sharing with the editors' changes still waiting to be written on the owner's disk: written first, by the owner's page (its
// own modules, in the world of test/races/, its server slow). The MCP's: test/mcp-collab-stop.test.js.
import './races/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Run } from './races/search.mjs';
import { clock } from './races/env.mjs';
import { PROJECT } from './races/world.mjs';
import { docFile } from '../core/collab-doc.js';
import { drawingModel } from '../core/collab-model.js';

const WORD = 'the editor types these words, a key at a time';

/** An owner and an editor on src/a.vhd; the editor types WORD at the end of its first line: once the owner's page has it, `then(run, owner)`. */
async function typing(seed, then, { had = true } = {}) {
  const run = new Run(seed, [], {});
  try {
    await run.start();
    const ana = run.people.get('Ana').page, rui = run.people.get('Rui').page, ed = (await run.go(() => run.editorOn({ page: rui }, 'src/a.vhd'))).editor;
    await run.go(null, 2000);
    // (not open at the owner's, whose own editor would save it later; its server stopped before the first key)
    if (!had) { for (const d of [...ana.docs()]) await run.go(() => ana.m.documents.closeDoc(d)); run.world.down(ana, 60000); }
    let writes = 0;
    const write = run.world.ops.writeFile.bind(run.world.ops);
    run.world.ops.writeFile = (name, p, ...a) => { if (p === 'src/a.vhd') writes++; return write(name, p, ...a); };
    for (const [i, c] of [...WORD].entries()) { ed.type(4 + i, 4 + i, c); await run.go(null, 60); }
    const doc = ana.doc();
    while (!docFile(doc, 'src/a.vhd').includes(WORD)) await run.go(null, 50);
    await then(run, ana);
    await run.go(null, 60000);
    assert.equal((await run.world.disk())['src/a.vhd'].includes(WORD), had, 'the whole of it on the disk');
    assert.deepEqual(run.world.faults, []);
    return { writes, said: ana.said.filter(s => /^(WARNING|ERROR)/.test(s.text)).map(s => s.text.slice(0, 60)), all: ana.said.map(s => s.text) };
  } finally { run.world.close(); }
}
// (the folder behind for a while)
const LATE = 'WARNING: Sharing "lab": your editors\' last changes are not in the project\'s folder yet: keep this page open until this console says that they are.';
// (one warning: the project is no longer trusted, an editor changed it)
const UNTRUSTED = ['WARNING: Project "lab" was changed by an editor of its share'];

test('Stop Sharing: what an editor typed and the disk had not yet is written, the page asks before it is left; asked twice, ended once', async () => {
  const asks = page => { const e = new Event('beforeunload', { cancelable: true }); page.window.dispatchEvent(e); return e.defaultPrevented; };
  const r = await typing('stop', async (run, ana) => {
    const at = clock(), share = ana.m['collab-share'];
    assert.ok(!(await run.world.disk())['src/a.vhd'].includes(WORD), 'the disk is behind');
    assert.ok(asks(ana), 'left now, the browser asks');
    const one = share.stopSharing(), two = share.stopSharing();
    assert.equal(one, two);
    await run.go(() => one, 60000, 'Stop Sharing');
    assert.ok(clock() > at);
    assert.ok(!asks(ana), 'nothing waits');
    assert.equal(share.sharedLink(), null);
    assert.ok((await run.world.disk())['src/a.vhd'].includes(WORD), 'on the disk as it ends');
    assert.equal(ana.said.filter(s => /^Stopped sharing/.test(s.text)).length, 1);
  });
  assert.deepEqual(r.said, [...UNTRUSTED, LATE.slice(0, 60)]);   // (this seed's server takes seconds to answer)
});

test('shared on: the same, the keys that wait together written as one, the folder never behind for long', async () => {
  const r = await typing('on', async () => {});
  assert.deepEqual(r.said, UNTRUSTED);
  assert.ok(r.writes < WORD.length / 2, `${r.writes} writes for ${WORD.length} keys`);
});

test('the server not running for a while: said, the change written once it is back, and that said', async () => {
  const r = await typing('down', async (run, ana) => {
    run.world.down(ana, 12000);
    await run.go(null, 10000);
    assert.ok(ana.said.some(s => s.text === LATE), 'said');
    assert.ok(!(await run.world.disk())['src/a.vhd'].includes(WORD));
  });
  assert.deepEqual(r.said, [...UNTRUSTED, LATE.slice(0, 60)]);
  assert.equal(r.all.filter(x => x === LATE).length, 1);
  assert.equal(r.all.at(-1), 'Sharing "lab": all your editors\' changes are in the project\'s folder.');
});

test('Stop Sharing with the server not running: it ends, and what is not in the folder is said', async () => {
  const r = await typing('off', async (run, ana) => {
    await run.go(() => ana.m['collab-share'].stopSharing(), 20000, 'Stop Sharing');
    assert.equal(ana.m['collab-share'].sharedLink(), null);
  }, { had: false });
  assert.ok(r.all.includes('WARNING: Sharing "lab": your editors\' last changes of src/a.vhd are not in the project\'s folder: the Silinx server is not running. Your editors have them while their pages are open (Keep a Copy).'), r.all.slice(-4).join('\n'));
});

const DRAWING = 'src/m.fsm.json';
/** An editor's drawing changed while the owner's server is down for `ms`: `then(run, owner, said, shared)`, `shared(page)` whether that page's project has it. */
async function drawn(seed, ms, then) {
  const run = new Run(seed, [], {});
  try {
    await run.start();
    const ana = run.people.get('Ana').page, rui = run.people.get('Rui').page;
    for (const d of [...ana.docs()]) await run.go(() => ana.m.documents.closeDoc(d));
    const d = await run.go(() => run.editorOn({ page: rui }, DRAWING));
    await run.go(null, 2000);
    const from = ana.said.length;
    run.world.down(ana, ms);
    const e = rui.m['collab-editor'].editorOf(d), m = e.current();
    m.states[0].name = 'DRAWN';
    e.commit(m);
    await run.go(null, 4000);
    const shared = page => JSON.stringify(drawingModel(page.doc(), DRAWING)?.model).includes('DRAWN');
    assert.ok(shared(ana), 'the owner\'s page has it');
    assert.equal(leaves(ana), true, 'the page asks before it is left');
    await then(run, ana, () => ana.said.slice(from).map(s => s.text), () => shared(ana) && shared(rui));
    assert.deepEqual(run.world.faults, []);
  } finally { run.world.close(); }
}
const leaves = page => { const ev = new Event('beforeunload', { cancelable: true }); page.window.dispatchEvent(ev); return ev.defaultPrevented; };
const BY_EDITOR = /^WARNING: Project "lab" was changed by an editor of its shared link/;

test('a drawing changed with the server not running: waited for as a text is, written once it is back, nothing said undone or not written', async () => {
  await drawn('draw-back', 12000, async (run, ana, said, shared) => {
    await run.go(null, 20000);
    assert.ok((await run.world.disk())[DRAWING].includes('DRAWN'));
    assert.ok(shared());
    assert.equal(leaves(ana), false);
    assert.deepEqual(said().filter(t => !BY_EDITOR.test(t)), [
      'WARNING: Sharing "lab": your editors\' last changes are not in the project\'s folder yet: keep this page open until this console says that they are.',
      'Sharing "lab": all your editors\' changes are in the project\'s folder.']);
  });
});

test('Stop Sharing with the server not running: a drawing that is not in the folder is said too', async () => {
  await drawn('draw-stop', 60000, async (run, ana, said) => {
    await run.go(() => ana.m['collab-share'].stopSharing(), 20000);
    assert.deepEqual(said().slice(-3), [
      'Sharing "lab": writing your editors\' last changes in the project\'s folder…',
      `WARNING: Sharing "lab": your editors' last changes of ${DRAWING} are not in the project's folder: the Silinx server is not running. Your editors have them while their pages are open (Keep a Copy).`,
      'Stopped sharing "lab": its followers no longer see it.']);
  });
});

test('an editor\'s rename, the server gone in the middle of it or before an answer: it goes on where it stopped, the drawing linked to the new name, nothing said undone', async () => {
  for (const lost of [false, true]) for (const at of [1, 2]) {
    const run = new Run(`rename${at}${lost}`, [], {}), how = `${lost ? 'the answer lost of' : 'down after'} write ${at}`;
    try {
      await run.start();
      const ana = run.people.get('Ana').page, rui = run.people.get('Rui').page;
      for (const d of [...ana.docs()]) await run.go(() => ana.m.documents.closeDoc(d));
      await run.go(null, 1500);
      const ops = run.world.ops, from = ana.said.length;
      let n = 0;
      for (const k of ['writeFile', 'renameFile']) {
        const was = ops[k].bind(ops);
        ops[k] = async (...a) => {
          const r = await was(...a);
          if (++n !== at) return r;
          run.world.down(ana, 6000);
          if (lost) throw Object.assign(new Error('the Silinx server is not running'), { offline: true });
          return r;
        };
      }
      await run.go(() => rui.api.renameFile(PROJECT, 'src/m.vhd', 'src/k.vhd'));
      await run.go(null, 30000);
      const disk = await run.world.disk();
      assert.ok(n >= 2, how);
      assert.deepEqual(Object.keys(disk).filter(f => /\.vhd$/.test(f)).sort(), ['src/a.vhd', 'src/k.vhd'], how);
      assert.equal(JSON.parse(disk[DRAWING]).generatedFile, 'src/k.vhd', how);
      const said = ana.said.slice(from).map(s => s.text);
      // (an answer lost: the page is told of the change as another program's, and says that it cannot read it yet)
      const told = lost ? 'ERROR: cannot reload what changed on disk: the Silinx server is not running' : null;
      assert.deepEqual(said.filter(t => t !== told && /^(WARNING|ERROR)/.test(t) && !BY_EDITOR.test(t) && !/not in the project's folder yet/.test(t)), [], how);
      assert.equal(said.filter(t => t === 'Changed by an editor: src/k.vhd (created), src/m.vhd (deleted).').length, 1, how);
      assert.deepEqual(run.world.faults, [], how);
    } finally { run.world.close(); }
  }
});
