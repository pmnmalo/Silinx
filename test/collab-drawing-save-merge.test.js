// An editor's change of a live drawing that comes as the owner draws in it or saves it (#3355), over the network or at each request the owner's
// page makes from that save on: it is on the disk once its own turn has checked it and marked the project untrusted, never before by a save of
// the owner's. A link of its HDL to a file of the owner's that is not shared is not written, and that file stays as it is; what the owner drew
// before is on the disk.
import './races/env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { Run } from './races/search.mjs';
import { PROJECT } from './races/world.mjs';
import { drawingModel, putDrawing } from '../core/collab-model.js';
import { FILE_MAX } from '../core/collab-doc.js';
import { renamePath } from '../core/file-rename.js';

const F = 'src/m.fsm.json', BIG = 'src/big.vhd', OWN = `-- the owner's\n${'-'.repeat(FILE_MAX)}`;   // (too large to share)

// (the folder behind for a while, a seed's server that takes seconds to answer: said, #12152, no matter of what is checked)
const LATE = 'WARNING: Sharing "lab": your editors\' last changes are not in the project\'s folder yet: keep this page open until this console says that they are.';

/** The owner draws BYANA and saves; the editor's BYRUI (`link`: its HDL's file too) comes as the owner's page makes its `at`-th request from that save on. */
async function saved(at, link) {
  const run = new Run(`save${at}${link ?? ''}`, [], {});
  try {
    await run.start();
    const ana = run.people.get('Ana').page, ops = run.world.ops, writes = [];
    await ops.writeFile(PROJECT, BIG, OWN);
    await run.go(null, 3000);
    const d = await run.go(() => run.editorOn({ page: ana }, F));
    await run.go(null, 2500);
    const e = ana.m['collab-editor'].editorOf(d), mine = e.current();
    mine.states[1].name = 'BYANA';
    await run.go(async () => e.commit(mine));
    await run.go(null, 20);
    const rui = new Y.Doc();
    Y.applyUpdate(rui, Y.encodeStateAsUpdate(ana.doc()));
    const had = Y.encodeStateVector(rui), model = structuredClone(drawingModel(rui, F).model);
    model.states[0].name = 'BYRUI';
    if (link) model.generatedFile = link;
    putDrawing(rui, F, model);
    const change = Y.encodeStateAsUpdate(rui, had);
    let n = -1, came = false;
    for (const k of ['readFile', 'writeFile', 'project', 'sources']) {
      const real = ops[k];
      ops[k] = async (...a) => {
        if (k === 'writeFile') { writes.push({ path: a[1], rui: /BYRUI/i.test(a[2]), trusted: ana.S.project.trusted !== false }); if (n < 0) n = 0; }
        if (n === at) { came = true; Y.applyUpdate(ana.doc(), change, 'remote'); }
        if (n >= 0) n++;
        return real.apply(ops, a);
      };
    }
    await run.go(() => ana.saveAll());
    await run.go(null, 15000);
    assert.ok(came, 'the change came');
    const disk = await run.world.disk();
    return { disk, writes, drawing: disk[F], trusted: (await ops.project(PROJECT, { asIs: true })).trusted !== false, warnings: ana.said.filter(s => /^(WARNING|ERROR)/.test(s.text) && s.text !== LATE).map(s => s.text) };
  } finally { run.world.close(); }
}

for (const at of [0, 1, 2, 3]) {
  test(`#3355 an editor's change at request ${at} of the owner's save: the project untrusted before any file has it`, async () => {
    const r = await saved(at);
    assert.match(r.drawing, /BYRUI/);
    assert.match(r.drawing, /BYANA/);
    assert.deepEqual(r.writes.filter(w => w.rui && w.trusted), []);
    assert.equal(r.trusted, false);
    assert.equal(r.warnings.length, 1);
    assert.match(r.warnings[0], /^WARNING: Project "lab" was changed by an editor of its shared link/);
  });
  test(`#3355 an editor's link to a file that is not shared, at request ${at} of the owner's save: not written, that file as it was`, async () => {
    const r = await saved(at, BIG);
    assert.ok(r.disk[BIG] === OWN, 'the owner\'s file as it was');
    assert.equal(JSON.parse(r.drawing).generatedFile, 'src/m.vhd');
    assert.match(r.drawing, /BYANA/);
    assert.deepEqual(r.writes.filter(w => w.rui || w.path === BIG), []);
    assert.deepEqual([r.trusted, r.warnings], [true, [`WARNING: ${F}: an editor's change not written: its HDL would be made in ${BIG}, which is not shared.`]]);
  });
}

/** The owner draws BYANA, not saved by hand; the editor's BYRUI (`link`: its HDL's file too) leaves its page `gap` ms after, over the network. */
async function drawn(gap, link) {
  const run = new Run(`drawn${gap}`, [], {});
  try {
    await run.start();
    const ana = run.people.get('Ana').page, rui = run.people.get('Rui').page, ops = run.world.ops, early = [];
    await ops.writeFile(PROJECT, BIG, OWN);
    await run.go(null, 3000);
    const d = await run.go(() => run.editorOn({ page: ana }, F));
    await run.go(null, 2500);
    const real = ops.writeFile;
    ops.writeFile = async (...a) => { if (a[1] === BIG || (/BYRUI/i.test(a[2]) && (link || ana.S.project.trusted !== false))) early.push(a[1]); return real.apply(ops, a); };
    const e = ana.m['collab-editor'].editorOf(d), mine = e.current();
    mine.states[1].name = 'BYANA';
    await run.go(async () => e.commit(mine));
    await run.go(null, gap);
    const model = structuredClone(drawingModel(rui.doc(), F).model);
    model.states[0].name = 'BYRUI';
    if (link) model.generatedFile = link;
    putDrawing(rui.doc(), F, model);
    await run.go(null, 20000);
    const disk = await run.world.disk();
    return { disk, early, drawing: disk[F], trusted: (await ops.project(PROJECT, { asIs: true })).trusted !== false, warnings: ana.said.filter(s => /^(WARNING|ERROR)/.test(s.text) && s.text !== LATE).map(s => s.text) };
  } finally { run.world.close(); }
}

for (const gap of [50, 150, 300, 400, 500, 700, 900, 1500]) {
  test(`#3355 an editor's change ${gap} ms after the owner draws: both on the disk, the project untrusted first`, async () => {
    const r = await drawn(gap);
    assert.match(r.drawing, /BYRUI/);
    assert.match(r.drawing, /BYANA/);
    assert.deepEqual([r.early, r.trusted, r.warnings.length], [[], false, 1]);
    assert.match(r.warnings[0], /^WARNING: Project "lab" was changed by an editor of its shared link/);
  });
  test(`#3355 an editor's link to a file that is not shared, ${gap} ms after the owner draws: not written, what the owner drew is`, async () => {
    const r = await drawn(gap, BIG);
    assert.ok(r.disk[BIG] === OWN, 'the owner\'s file as it was');
    assert.equal(JSON.parse(r.drawing).generatedFile, 'src/m.vhd');
    assert.match(r.drawing, /BYANA/);
    assert.deepEqual([r.early, r.trusted, r.warnings], [[], true, [`WARNING: ${F}: an editor's change not written: its HDL would be made in ${BIG}, which is not shared.`]]);
  });
}

/** The owner draws BYANA; the editor's BYRUI (`link`: its HDL's file too) comes at once, before the page saves by itself. Its check is `slow`: ended
 *  only once a save has made its text, before that save writes; or it fails: the first request `fails` of it is not answered. */
async function unchecked({ link = null, slow = false, fails = null }) {
  const run = new Run(`unchecked${slow}${fails}`, [], {});
  try {
    await run.start();
    const ana = run.people.get('Ana').page, ops = run.world.ops, early = [];
    await ops.writeFile(PROJECT, BIG, OWN);
    await run.go(null, 3000);
    const d = await run.go(() => run.editorOn({ page: ana }, F));
    await run.go(null, 2500);
    const { readFile, writeFile, project } = ops, till = async done => { for (let k = 0; k < 400 && !done(); k++) await new Promise(r => setTimeout(r, 50)); };
    const e = ana.m['collab-editor'].editorOf(d), mine = e.current();
    let came = false, made = false, ended = false;
    ops.writeFile = async (...a) => { if (a[1] === BIG || (/BYRUI/i.test(a[2]) && (link || ana.S.project.trusted !== false))) early.push(a[1]); return writeFile.apply(ops, a); };
    ops.project = async (...a) => {
      if (came && slow && !ended) await till(() => made);
      return project.apply(ops, a);
    };
    ops.readFile = async (...a) => {
      if (slow && a[1] === F && d._saving && !made) { made = true; await till(() => e.current().states[0].name !== 'BYRUI'); ended = true; }
      return readFile.apply(ops, a);
    };
    let down = fails;
    if (down) { const real = ops[down]; ops[fails] = async (...a) => { if (came && down) { down = null; throw new Error('the server does not answer'); } return real.apply(ops, a); }; }
    mine.states[1].name = 'BYANA';
    await run.go(async () => e.commit(mine));
    await run.go(null, 20);
    const rui = new Y.Doc();
    Y.applyUpdate(rui, Y.encodeStateAsUpdate(ana.doc()));
    const had = Y.encodeStateVector(rui), model = structuredClone(drawingModel(rui, F).model);
    model.states[0].name = 'BYRUI';
    if (link) model.generatedFile = link;
    putDrawing(rui, F, model);
    came = true;
    await run.go(async () => Y.applyUpdate(ana.doc(), Y.encodeStateAsUpdate(rui, had), 'remote'));
    await run.go(null, 40000);
    if (slow) assert.ok(made && ended, 'the save made its text first');
    assert.equal(down, null, 'the request that fails was made');
    const disk = await run.world.disk();
    return { disk, early, dirty: !!d.dirty, drawing: disk[F], trusted: (await project.call(ops, PROJECT, { asIs: true })).trusted !== false, said: ana.said.filter(s => /^(WARNING|ERROR)/.test(s.text)).map(s => s.text) };
  } finally { run.world.close(); }
}

const NOT = `WARNING: ${F}: an editor's change not written: its HDL would be made in ${BIG}, which is not shared.`;
for (const how of [{ slow: true }, { fails: 'readFile' }, { fails: 'project' }]) {
  test(`#3355 a check ${how.slow ? 'that ends after the save\'s text was made' : `whose request ${how.fails} fails`}: a link to a file that is not shared is not written, what the owner drew is`, async () => {
    const r = await unchecked({ ...how, link: BIG });
    assert.ok(r.disk[BIG] === OWN, 'the owner\'s file as it was');
    assert.equal(JSON.parse(r.drawing).generatedFile, 'src/m.vhd');
    assert.match(r.drawing, /BYANA/);
    assert.deepEqual([r.early, r.dirty, r.trusted], [[], false, true]);
    assert.ok(how.fails === 'project' || r.said.includes(NOT), r.said.join('\n'));
  });
}
for (const fails of ['readFile', 'saveProject', 'writeFile']) {
  test(`#3355 an editor's change whose request ${fails} fails is written with the owner's save, the project untrusted first`, async () => {
    const r = await unchecked({ fails });
    assert.match(r.drawing, /BYRUI/);
    assert.match(r.drawing, /BYANA/);
    assert.deepEqual([r.early, r.dirty, r.trusted], [[], false, false]);
  });
}

/** A shared project, the owner's drawing open: `fn` plays; the disk, and every write that had the link to BIG or was of it. */
async function shared(seed, fn) {
  const run = new Run(seed, [], {});
  try {
    await run.start();
    const ana = run.people.get('Ana').page, rui = run.people.get('Rui').page, ops = run.world.ops, wrong = [];
    await ops.writeFile(PROJECT, BIG, OWN);
    await run.go(null, 3000);
    await run.go(() => run.editorOn({ page: ana }, F));
    await run.go(null, 2500);
    const real = ops.writeFile;
    ops.writeFile = async (...a) => { if (a[1] === BIG || (/\.fsm\.json$/.test(a[1]) && a[2].includes(BIG))) wrong.push(a[1]); return real.apply(ops, a); };
    const draw = (path, what) => run.go(async () => { const e = ana.m['collab-editor'].editorOf(ana.docs().find(d => d.path === path)), m = e.current(); if (typeof what === 'function') what(m); else m.states[1].name = what; e.commit(m); });
    const edit = fn2 => { const m = structuredClone(drawingModel(rui.doc(), F).model); fn2(m); putDrawing(rui.doc(), F, m); };
    const came = (path, what) => JSON.stringify(drawingModel(ana.doc(), path)?.model ?? '').includes(what);
    await fn({ run, ana, rui, draw, edit, came, ops });
    await run.go(null, 20000);
    const disk = await run.world.disk();
    assert.ok(disk[BIG] === OWN, 'the owner\'s file as it was');
    assert.deepEqual(wrong, []);
    return disk;
  } finally { run.world.close(); }
}
const LINKED = m => { m.generatedFile = BIG; m.states[0].name = 'BYRUI'; };

for (const gap of [0, 100, 800]) test(`#3355 what the owner draws ${gap} ms after a change that is not written came stays`, async () => {
  const disk = await shared(`after${gap}`, async w => {
    w.edit(LINKED);
    for (let k = 0; k < 400 && !w.came(F, 'BYRUI'); k++) await w.run.go(null, 5);
    await w.run.go(null, gap);
    await w.draw(F, 'AFTER');
  });
  assert.deepEqual([JSON.parse(disk[F]).states.map(s => s.name), JSON.parse(disk[F]).generatedFile], [['IDLE', 'AFTER', 'DONE'], 'src/m.vhd']);
});

test('#3355 an editor\'s changes that keep coming, the last one not written: what the owner drew and saved meanwhile is not put back to what it was before', async () => {
  const disk = await shared('coming', async w => {
    const more = async ms => { for (let t = 0; t < ms; t += 60) { w.edit(m => { m.states[0].x += 1; }); await w.run.go(null, 60); } };
    await w.draw(F, 'FIRST');
    await more(1500);
    await w.draw(F, 'SECOND');
    await more(4000);
    assert.match((await w.run.world.disk())[F], /SECOND/, 'saved as the changes come');
    w.edit(LINKED);
    await more(300);
  });
  assert.deepEqual([JSON.parse(disk[F]).states[1].name, JSON.parse(disk[F]).generatedFile], ['SECOND', 'src/m.vhd']);
});

for (const gap of [0, 45, 105, 300, 450, 600]) test(`#3355 a change that comes late for a drawing the owner renamed, the owner drawing in it ${gap} ms after: its link to a file that is not shared is not written`, async () => {
  const T = 'src/n.fsm.json';
  const disk = await shared(`late${gap}`, async w => {
    const { closeTouched, reopenTouched } = w.ana.m.rename, { pageStore, serialDrawings } = w.ana.m['page-store'];
    w.run.world.offline(w.rui, 6000);
    await w.run.go(null, 200);
    w.edit(LINKED);
    await w.run.go(async () => {
      let keep = null;
      await serialDrawings(() => renamePath(pageStore(), PROJECT, F, T, { follow: true, before: async p => { keep = await closeTouched(new Set(p), new Map([[F, T]])); } }));
      await w.ana.m.project.reloadProject(false);
      await reopenTouched(keep);
    });
    for (let k = 0; k < 4000 && !w.came(T, 'BYRUI'); k++) await w.run.go(null, 5);
    await w.run.go(null, gap);
    await w.draw(T, 'AFTER');
    await w.run.go(() => w.ana.saveAll());
  });
  assert.notEqual(JSON.parse(disk[T]).generatedFile, BIG);
});

for (const gap of [0, 80, 150]) {
  test(`#3355 Stop Sharing ${gap} ms after an editor's link to a file that is not shared came, then the owner draws and saves: not written`, async () => {
    const disk = await shared(`stop${gap}`, async w => {
      w.edit(LINKED);
      for (let k = 0; k < 800 && !w.came(F, 'BYRUI'); k++) await w.run.go(null, 3);
      await w.run.go(null, gap);
      await w.run.go(() => w.ana.m['collab-share'].stopSharing());
      await w.draw(F, 'AFTER');
      await w.run.go(() => w.ana.saveAll());
    });
    assert.deepEqual([JSON.parse(disk[F]).states.map(s => s.name), JSON.parse(disk[F]).generatedFile], [['IDLE', 'AFTER', 'DONE'], 'src/m.vhd']);
  });
  test(`#3355 Stop Sharing ${gap} ms after an editor's change came: written, the project untrusted first`, async () => {
    const early = [];
    const disk = await shared(`stopgood${gap}`, async w => {
      const real = w.ops.writeFile;
      w.ops.writeFile = async (...a) => { if (/BYRUI/i.test(a[2]) && w.ana.S.project.trusted !== false) early.push(a[1]); return real.apply(w.ops, a); };
      w.edit(m => { m.states[0].name = 'BYRUI'; });
      for (let k = 0; k < 800 && !w.came(F, 'BYRUI'); k++) await w.run.go(null, 3);
      await w.run.go(null, gap);
      await w.run.go(() => w.ana.m['collab-share'].stopSharing());
      await w.draw(F, 'AFTER');
      await w.run.go(() => w.ana.saveAll());
    });
    assert.deepEqual([JSON.parse(disk[F]).states.map(s => s.name), early], [['BYRUI', 'AFTER', 'DONE'], []]);
  });
}

test('#3355 Stop Sharing as the server is long to answer: the change is waited for, checked, put back, said, and not in the owner\'s next save', async () => {
  const disk = await shared('stopheld', async w => {
    const { project } = w.ops;
    let held = true;
    w.ops.project = async (...a) => { for (let k = 0; held && k < 400; k++) await new Promise(r => setTimeout(r, 50)); return project.apply(w.ops, a); };
    w.edit(LINKED);
    for (let k = 0; k < 800 && !w.came(F, 'BYRUI'); k++) await w.run.go(null, 3);
    await w.run.go(() => w.ana.m['collab-share'].stopSharing());
    assert.deepEqual(w.ana.said.filter(s => s.text.startsWith(`WARNING: ${F}`)).map(s => s.text), [`WARNING: ${F}: an editor's change not written: its HDL would be made in ${BIG}, which is not shared.`]);
    held = false;
    await w.draw(F, 'AFTER');
    await w.run.go(() => w.ana.saveAll());
  });
  assert.deepEqual([JSON.parse(disk[F]).states.map(s => s.name), JSON.parse(disk[F]).generatedFile], [['IDLE', 'AFTER', 'DONE'], 'src/m.vhd']);
});

for (const link of [true, false]) test(`#3355 Stop Sharing with the server not running, ${link ? 'a change that is not allowed' : 'a good change'} not checked: at once put back, said once, and not in the owner's next save`, async () => {
  const disk = await shared(`stopdown${link}`, async w => {
    w.edit(link ? LINKED : m => { m.states[0].name = 'BYRUI'; });
    for (let k = 0; k < 800 && !w.came(F, 'BYRUI'); k++) await w.run.go(null, 3);
    w.run.world.down(w.ana, 20000);
    const from = Date.now();
    await w.run.go(() => w.ana.m['collab-share'].stopSharing());
    assert.ok(Date.now() - from < 5000, 'not waited for');
    assert.deepEqual(w.ana.said.filter(s => s.text.startsWith('WARNING') && s.text.includes(F)).map(s => s.text), [`WARNING: Sharing "lab": your editors' last changes of ${F} are not in the project's folder: the Silinx server is not running. Your editors have them while their pages are open (Keep a Copy).`]);
    await w.draw(F, 'AFTER');
    await w.run.go(null, 25000);
    await w.run.go(() => w.ana.saveAll());
  });
  assert.deepEqual([JSON.parse(disk[F]).states.map(s => s.name), JSON.parse(disk[F]).generatedFile], [['IDLE', 'AFTER', 'DONE'], 'src/m.vhd']);
});

test('#3355 an editor\'s drawing put for one that is not shared, open at the owner\'s: never in it, nor in its save', async () => {
  const X = 'src/x.fsm.json';
  const disk = await shared('unshared', async w => {
    const base = JSON.parse((await w.run.world.disk())[F]);
    Object.assign(base, { name: 'x' });
    delete base.generatedFile;
    await w.ops.writeFile(PROJECT, X, JSON.stringify(base, null, 1) + ' '.repeat(FILE_MAX + 10));   // (too large to share)
    await w.run.go(null, 5000);
    await w.run.go(() => w.ana.open(X));
    await w.run.go(null, 3000);
    base.states[0].name = 'BYRUI';
    putDrawing(w.rui.doc(), X, base);
    for (let k = 0; k < 800 && !w.came(X, 'BYRUI'); k++) await w.run.go(null, 3);
    await w.draw(X, 'AFTER');
    await w.run.go(() => w.ana.saveAll());
  });
  assert.deepEqual(JSON.parse(disk[X]).states.map(s => s.name), ['IDLE', 'AFTER', 'DONE']);
});

const undo = (w, redo = false) => w.run.go(async () => { const e = w.ana.m['collab-editor'].editorOf(w.ana.docs().find(x => x.path === F)); if (redo) e.redo(); else e.undo(); });
const arrives = async (w, what) => { for (let k = 0; k < 800 && !w.came(F, what); k++) await w.run.go(null, 3); };
for (const gap of [0, 100, 400, 1500]) {
  test(`#3355 an editor's link to a file that is not shared, the owner's over it, undone ${gap} ms after and saved: not written, the owner's stays`, async () => {
    const disk = await shared(`undolink${gap}`, async w => {
      w.edit(m => { m.generatedFile = BIG; });
      await arrives(w, 'big.vhd');
      await w.draw(F, m => { m.generatedFile = 'src/mine.vhd'; });
      await w.run.go(null, gap);
      await undo(w);
      await w.run.go(() => w.ana.saveAll());
    });
    assert.equal(JSON.parse(disk[F]).generatedFile, 'src/mine.vhd');
  });
  test(`#3355 a state an editor renamed in a change that is not allowed, deleted by the owner and undone ${gap} ms after: there again, the project untrusted`, async () => {
    let trusted = null;
    const disk = await shared(`undodelete${gap}`, async w => {
      w.edit(LINKED);
      await arrives(w, 'BYRUI');
      await w.draw(F, m => { m.states.splice(0, 1); });
      await w.run.go(null, gap);
      await undo(w);
      await w.run.go(() => w.ana.saveAll());
      await w.run.go(null, 20000);
      trusted = (await w.ops.project(PROJECT, { asIs: true })).trusted;
    });
    const m = JSON.parse(disk[F]);
    assert.deepEqual([m.states.length, m.generatedFile, trusted], [3, 'src/m.vhd', false]);
  });
}

test('#3355 an editor\'s link undone back by the owner, then the sharing stopped and the drawing undone and saved: not written', async () => {
  const disk = await shared('undostop', async w => {
    w.edit(m => { m.generatedFile = BIG; });
    await arrives(w, 'big.vhd');
    await w.draw(F, m => { m.generatedFile = 'src/mine.vhd'; });
    await undo(w);
    await w.run.go(() => w.ana.m['collab-share'].stopSharing());
    await undo(w);
    await w.draw(F, 'AFTER');
    await w.run.go(() => w.ana.saveAll());
  });
  assert.deepEqual([JSON.parse(disk[F]).generatedFile, JSON.parse(disk[F]).states[1].name], ['src/mine.vhd', 'AFTER']);
});

test('#3355 the owner undoes and redoes in a drawing no editor changed: theirs, the project still trusted', async () => {
  let trusted = null;
  const disk = await shared('undoown', async w => {
    await w.draw(F, 'FIRST');
    await w.run.go(null, 2000);
    await undo(w);
    await undo(w, true);
    await w.run.go(() => w.ana.saveAll());
    trusted = (await w.ops.project(PROJECT, { asIs: true })).trusted !== false;
  });
  assert.deepEqual([JSON.parse(disk[F]).states[1].name, trusted], ['FIRST', true]);
});
