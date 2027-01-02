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

// (a server that is there and answers nothing: each request held from now on, until `free()`)
const silent = (run, only = () => true) => {
  const held = [], ops = run.world.ops, real = {};
  for (const k of ['project', 'readFile', 'writeFile', 'saveProject', 'sources']) {
    real[k] = ops[k];
    ops[k] = async (...a) => { if (only(k, a)) await new Promise(r => held.push(r)); return real[k].apply(ops, a); };
  }
  return { held, free: () => { Object.assign(ops, real); for (const f of held.splice(0)) f(); } };
};
const MAYBE = f => `WARNING: Sharing "lab": your editors' last changes of ${f} may not be in the project's folder: the Silinx server does not answer. Your editors have them while their pages are open (Keep a Copy).`;
/** Stop Sharing with nothing answered: it ends in about 30 s, the page asks no more before it is left. */
async function stopped(run, ana) {
  const at = clock(), { stopSharing, sharedLink } = ana.m['collab-share'];
  let over = false;
  stopSharing().then(() => { over = true; });
  await run.go(null, 25000);
  assert.equal(over, false, 'a slow server is waited for');
  await run.go(null, 15000);
  assert.ok(over, `ended after ${clock() - at} ms`);
  assert.equal(sharedLink(), null);
  assert.equal(leaves(ana), false);
}

test('Stop Sharing with a server that never answers, a text waiting: it ends, says it, and the project is shared again once the server answers; the answer that comes after is no fault', async () => {
  const run = new Run('silent-text', [], {});
  try {
    await run.start();
    const ana = run.people.get('Ana').page, rui = run.people.get('Rui').page, ed = (await run.go(() => run.editorOn({ page: rui }, 'src/a.vhd'))).editor;
    for (const d of [...ana.docs()]) await run.go(() => ana.m.documents.closeDoc(d));
    await run.go(null, 2000);
    const s = silent(run);
    ed.type(4, 4, 'TYPED');
    await run.go(null, 2000);
    ed.type(9, 9, 'AFTER');
    await run.go(null, 2000);
    assert.ok(docFile(ana.doc(), 'src/a.vhd').includes('TYPEDAFTER'));
    await stopped(run, ana);
    assert.equal(ana.said.filter(x => x.text === MAYBE('src/a.vhd')).length, 1, ana.said.map(x => x.text).join('\n'));
    assert.equal(ana.said.filter(x => x.text.startsWith('ERROR')).length, 0);
    s.free();
    await run.go(null, 5000);
    await run.go(() => ana.m['collab-share'].startSharing('Ana'), 60000, 'shared again');
    assert.ok(ana.m['collab-share'].sharedLink());
    await run.go(null, 5000);
    assert.equal(docFile(ana.doc(), 'src/a.vhd'), (await run.world.disk())['src/a.vhd'], 'what is shared is the folder\'s');
    assert.deepEqual(run.world.faults, []);
  } finally { run.world.close(); }
});

test('Stop Sharing with a server that never answers, a drawing waiting, open at the owner\'s: put back there, said once, not in the owner\'s next save', async () => {
  const run = new Run('silent-drawing', [], {});
  try {
    await run.start();
    const ana = run.people.get('Ana').page, rui = run.people.get('Rui').page;
    const own = await run.go(() => run.editorOn({ page: ana }, DRAWING)), d = await run.go(() => run.editorOn({ page: rui }, DRAWING));
    await run.go(null, 3000);
    const s = silent(run), e = rui.m['collab-editor'].editorOf(d), m = e.current(), mine = ana.m['collab-editor'].editorOf(own), name = m.states[0].name;
    m.states[0].name = 'DRAWN';
    e.commit(m);
    await run.go(null, 3000);
    assert.equal(mine.current().states[0].name, 'DRAWN', 'shown at the owner\'s');
    await stopped(run, ana);
    assert.equal(ana.said.filter(x => x.text.startsWith('WARNING') && x.text.includes(DRAWING)).map(x => x.text).join('\n'), MAYBE(DRAWING));
    assert.equal(mine.current().states[0].name, name, 'put back');
    s.free();
    await run.go(null, 10000);
    const now = mine.current();
    now.states[1].name = 'BYANA';
    mine.commit(now);
    await run.go(() => ana.saveAll());
    await run.go(null, 10000);
    const disk = JSON.parse((await run.world.disk())[DRAWING]);
    assert.deepEqual(disk.states.slice(0, 2).map(x => x.name), [name, 'BYANA']);
    assert.deepEqual(run.world.faults, []);
  } finally { run.world.close(); }
});

for (const at of ['project', 'writeFile']) test(`Stop Sharing with the owner's save of a drawing held at its ${at === 'project' ? 'check' : 'write'}: it ends, and the save answered after is of the drawing as it is then`, async () => {
  const run = new Run(`silent-save-${at}`, [], {});
  try {
    await run.start();
    const ana = run.people.get('Ana').page, rui = run.people.get('Rui').page;
    const own = await run.go(() => run.editorOn({ page: ana }, DRAWING)), d = await run.go(() => run.editorOn({ page: rui }, DRAWING));
    await run.go(null, 3000);
    const s = silent(run, k => k === at), e = rui.m['collab-editor'].editorOf(d), m = e.current(), mine = ana.m['collab-editor'].editorOf(own), name = m.states[0].name;
    if (at === 'project') { m.states[0].name = 'DRAWN'; e.commit(m); await run.go(null, 3000); assert.equal(mine.current().states[0].name, 'DRAWN'); }
    const now = mine.current();
    now.states[1].name = 'BYANA';
    mine.commit(now);
    const save = ana.saveAll();
    await run.go(null, 2000);
    if (at === 'writeFile') { m.states[0].name = 'DRAWN'; e.commit(m); await run.go(null, 3000); assert.equal(mine.current().states[0].name, 'DRAWN'); }
    assert.ok(s.held.length, 'the save is held');
    await stopped(run, ana);
    assert.deepEqual(mine.current().states.slice(0, 2).map(x => x.name), [name, 'BYANA']);
    s.free();
    await run.go(() => save, 30000, 'the save');
    await run.go(null, 10000);
    await run.go(() => ana.saveAll());
    const disk = JSON.parse((await run.world.disk())[DRAWING]);
    assert.deepEqual(disk.states.slice(0, 2).map(x => x.name), [name, 'BYANA']);
    assert.deepEqual(run.world.faults, []);
  } finally { run.world.close(); }
});
