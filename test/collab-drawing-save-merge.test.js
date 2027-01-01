// An editor's change of a live drawing that comes just after a save of the owner's (#3355), at each request the owner's page then makes: it is
// written by its own turn alone, which checks it and marks the project untrusted first, never by the merge written after that save. A link of
// its HDL to a file of the owner's that is not shared is not written, and that file stays as it is; what the owner drew is on the disk.
import './races/env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { Run } from './races/search.mjs';
import { PROJECT } from './races/world.mjs';
import { drawingModel, putDrawing } from '../core/collab-model.js';
import { FILE_MAX } from '../core/collab-doc.js';

const F = 'src/m.fsm.json', BIG = 'src/big.vhd', OWN = `-- the owner's\n${'-'.repeat(FILE_MAX)}`;   // (too large to share)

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
    return { disk, writes, drawing: disk[F], trusted: (await ops.project(PROJECT, { asIs: true })).trusted !== false, warnings: ana.said.filter(s => /^(WARNING|ERROR)/.test(s.text)).map(s => s.text) };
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
