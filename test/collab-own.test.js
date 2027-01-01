// What an editor typed inside a change that the owner never had (#12003, core/collab-own.js): Rui, made a viewer, had a line on its way that
// Bo has and Ana does not take; Bo typed inside it. Bo's page, loaded again to take the project as Ana has it, puts Bo's words in a file
// beside, without Rui's line, and says so; what Bo types from then on reaches everyone, one who joins later too.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { roomOf, until, sleep, F, TEXT } from './collab-leaving-room.js';
import { docFile, editFile, putFile } from '../core/collab-doc.js';
import { drawingModel, putDrawing } from '../core/collab-model.js';
import { ownKept } from '../core/collab-own.js';
import { readRecord, restoredDoc, followerRecord } from '../core/collab-resume.js';

const live = [];
after(async () => { for (const p of live) await p.close().catch(() => {}); });
const LATE = 'src/top.late.vhd';
const texts = doc => Object.fromEntries([...doc.getMap('files')].map(([p, t]) => [p, String(t)]));

/** Rui's line not taken, which Bo has; `edit(doc)`: Bo's change in it; Bo's page loaded again: { r, bo, told }. */
async function anew(edit, { before = '' } = {}) {
  const r = await roomOf(live, { older: true, leaveWait: 60 });
  if (before) { editFile(r.bo.doc, F, before + TEXT); await until(() => docFile(r.doc, F).startsWith(before), 'Bo\'s first at Ana\'s'); }
  r.gates.Ana.hold('in');
  editFile(r.rui.doc, F, `${docFile(r.rui.doc, F)}-- rui\n`);
  await until(() => docFile(r.bo.doc, F).includes('rui'), 'at Bo\'s');
  await r.owner.demote(r.client('Rui'));
  await sleep(120);
  r.gates.Ana.free('in');
  edit(r.bo.doc);
  await until(() => r.events.Bo.includes('anew'), 'told to take it anew');
  const kept = readRecord(followerRecord({ hash: '#x', name: 'Bo', session: r.bo.snapshot(), anew: 'all' }));
  await r.bo.close();
  r.events.Ana.length = 0;   // (Rui's line refused, and Bo's that builds on it)
  const told = [], on = e => { if (e.type === 'own') told.push({ kept: e.kept, left: e.left }); };
  const bo = await r.join('Bo', r.owner.editKey, { resumed: { ...kept.session, doc: restoredDoc(kept.session) }, onEvent: on });
  return { r, bo, told };
}

test('#12003 words typed inside a line not taken: in a file beside, without that line, at everyone\'s; what is typed since arrives', async () => {
  const { r, bo, told } = await anew(doc => editFile(doc, F, docFile(doc, F).replace('rui', 'rui and bo')));
  assert.deepEqual(told, [{ kept: [[F, LATE]], left: [] }]);
  const want = { [F]: TEXT, [LATE]: `${TEXT} and bo` };
  assert.deepEqual(texts(bo.doc), want);
  await until(() => docFile(r.doc, LATE) !== null, 'at Ana\'s');
  assert.deepEqual(texts(r.doc), want);
  for (const line of ['-- typed since\n', '-- and again\n']) {
    editFile(bo.doc, F, docFile(bo.doc, F) + line);
    await until(() => docFile(r.doc, F).endsWith(line), line);
  }
  assert.deepEqual(r.events.Ana, []);   // (nothing of Bo's refused)
  const eva = await r.join('Eva2', null);
  for (const d of [r.doc, bo.doc, eva.doc]) { assert.deepEqual(texts(d), { ...want, [F]: `${TEXT}-- typed since\n-- and again\n` }); assert.equal(d.store.pendingStructs, null); }
});

test('#12003 words of theirs that found their place: nothing beside, nothing said', async () => {
  const { r, bo, told } = await anew(doc => editFile(doc, F, `-- bo\n${docFile(doc, F)}`));
  await until(() => docFile(r.doc, F) === `-- bo\n${TEXT}`, 'at Ana\'s');
  assert.deepEqual([told, texts(bo.doc), texts(r.doc)], [[], { [F]: `-- bo\n${TEXT}` }, { [F]: `-- bo\n${TEXT}` }]);
});

test('#12003 what Bo changed before, which Ana has, stays where it is; the words without a place with it beside', async () => {
  // (and a word of the owner's taken off by Bo: that goes to Ana)
  const { r, told } = await anew(doc => { editFile(doc, F, docFile(doc, F).replace(' is end', ' end')); editFile(doc, F, docFile(doc, F).replace('rui', 'rui and bo')); }, { before: '-- bo first\n' });
  const own = TEXT.replace(' is end', ' end');
  await until(() => docFile(r.doc, LATE) !== null, 'at Ana\'s');
  assert.deepEqual([told.length, texts(r.doc)], [1, { [F]: `-- bo first\n${own}`, [LATE]: `-- bo first\n${own} and bo` }]);
  assert.deepEqual(r.events.Ana, []);
});

test('#12003 a drawing\'s change of a part that is not there: said, and a name taken already is not written over', () => {
  const M = 'src/m.fsm.json', model = states => ({ type: 'fsm', name: 'm', inputs: [], outputs: [], states, transitions: [] });
  const ana = new Y.Doc(), s1 = { id: 's1', name: 'IDLE', x: 1, y: 1 };
  putFile(ana, M, JSON.stringify(model([s1]))); putDrawing(ana, M, model([s1]));
  putFile(ana, F, TEXT); putFile(ana, LATE, 'taken\n');
  const copy = from => { const d = new Y.Doc(); Y.applyUpdate(d, Y.encodeStateAsUpdate(from)); return d; };
  const rui = copy(ana);
  putDrawing(rui, M, model([s1, { id: 's2', name: 'RUI', x: 2, y: 2 }])); editFile(rui, F, `${TEXT}-- rui\n`);
  const bo = copy(rui), mine = [];
  bo.on('update', u => mine.push(u));
  const m = structuredClone(drawingModel(bo, M).model);
  m.states.find(s => s.id === 's2').name = 'BO';
  putDrawing(bo, M, m);
  editFile(bo, F, `${TEXT}-- rui and bo\n`);
  const doc = copy(ana), own = Y.mergeUpdates(mine);
  Y.applyUpdate(doc, own); doc.clientID = bo.clientID;
  const k = ownKept(doc, { mine: own, before: Y.encodeStateAsUpdate(bo) });
  assert.deepEqual([k.kept, k.left], [[[F, 'src/top.late-2.vhd']], [M]]);
  assert.deepEqual([docFile(doc, LATE), docFile(doc, 'src/top.late-2.vhd')], ['taken\n', `${TEXT} and bo`]);
  Y.applyUpdate(ana, k.mine);
  assert.deepEqual([texts(ana), ana.store.pendingStructs], [texts(doc), null]);
  assert.equal(ownKept(doc, { mine: k.mine, before: Y.encodeStateAsUpdate(doc) }), null);
});
