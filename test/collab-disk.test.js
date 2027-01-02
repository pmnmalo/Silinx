// An editor's change over another program's of the same file (core/collab-disk.js, #9516; a drawing's, #9532), through applyEdits and a disk
// that a Git pull changed when the shared document had not read it yet: both kept, or the disk's and the other apart.
import { mergedDrawing } from '../core/collab-late.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { projectDoc, publishProject, watchDoc, docFile, editFile, diskText, noteDisk } from '../core/collab-doc.js';
import { applyEdits, renameFile, ownSaves } from '../core/collab-files.js';
import { withDisk, overDisk, drawingFromDisk, overRead, wroteLast } from '../core/collab-disk.js';
import { drawingModel, putDrawing, drawingText, syncDrawing } from '../core/collab-model.js';
import { textTag } from '../core/text-tag.js';

const F = 'src/timer.vhd', T = 'entity timer is\n  constant CARS_S : integer := 5;\n  signal a : bit;\n  signal b : bit;\nend timer;\n';
const PULLED = T.replace(':= 5', ':= 6');
const LINE = t => t.replace('end timer;', '-- an editor\'s\nend timer;');

// the owner's document and disk, an editor's copy; edit(fn): its change, received by the owner and applied
function setup({ files = { [F]: T }, held } = {}) {
  const owner = projectDoc(), ed = new Y.Doc(), disk = { ...files }, log = [], warns = [];
  const publish = () => publishProject(owner, { project: { id: 'p', name: 'p', files: [] }, files: disk, owner: 'Ana' });
  publish();
  Y.applyUpdate(ed, Y.encodeStateAsUpdate(owner), 'remote');
  ed.on('update', (u, o) => { if (o !== 'remote') Y.applyUpdate(owner, u, 'remote'); });
  owner.on('update', (u, o) => { if (o !== 'remote') Y.applyUpdate(ed, u, 'remote'); });
  const hooks = {};
  const store = {
    read: async () => ({ json: { id: 'p', name: 'p', files: [] }, fileTree: Object.keys(disk) }),
    text: async p => { if (!(p in disk)) throw Object.assign(new Error('not found'), { status: 404 }); const t = disk[p]; hooks.read?.(p); return t; },
    write: async (p, t, { ifMatch } = {}) => {
      if (ifMatch && textTag(disk[p]) !== ifMatch) throw Object.assign(new Error('changed meanwhile'), { status: 412 });
      log.push(`write ${p}`); disk[p] = t;
    },
    rename: async (a, b) => { log.push(`rename ${a} ${b}`); disk[b] = disk[a]; delete disk[a]; },
    remove: async p => { delete disk[p]; }, saveJson: async () => {}, untrust: async () => { log.push('untrust'); }, alone: fn => fn(),
    ...(held ? { held } : {}),
  };
  const edit = async fn => {
    const got = new Promise(r => { const off = watchDoc(owner, ev => { off(); r(ev); }); });
    fn(ed);
    return applyEdits(owner, await got, store, { warn: t => warns.push(t) });
  };
  const same = p => { assert.equal(docFile(owner, p), disk[p]); assert.equal(docFile(ed, p), disk[p]); };
  return { owner, ed, disk, log, warns, hooks, edit, publish, same };
}
const add = t => d => editFile(d, F, t);

test('#9516 a file pulled and not read yet, an editor\'s line elsewhere in it: both on the disk and in every document, nothing said; the next change too', async () => {
  const s = setup();
  s.disk[F] = PULLED;
  assert.deepEqual((await s.edit(add(LINE(T)))).written, [F]);
  assert.equal(s.disk[F], LINE(PULLED));
  s.same(F);
  await s.edit(add(`-- first\n${LINE(PULLED)}`));
  assert.equal(s.disk[F], `-- first\n${LINE(PULLED)}`);
  s.same(F);
  assert.deepEqual([s.warns, s.log], [[], ['untrust', `write ${F}`, 'untrust', `write ${F}`]]);
});

test('#9516 the file changed between the read and the write: read again, all three kept; changed at every read: given up, said', async () => {
  const s = setup();
  s.hooks.read = () => { s.hooks.read = null; s.disk[F] = PULLED; };
  await s.edit(add(LINE(T)));
  assert.equal(s.disk[F], LINE(PULLED));
  s.same(F);
  assert.deepEqual(s.warns, []);
  let n = 0;
  s.hooks.read = () => { s.disk[F] = `-- ${++n}\n${PULLED}`; };
  const r = await s.edit(add(`${LINE(PULLED)}-- last\n`));
  assert.deepEqual([r.refused, r.written, n, s.disk[F]], [true, [], 5, `-- 5\n${PULLED}`]);
  assert.deepEqual(s.warns, [`${F}: an editor's change not written: changed meanwhile`]);
});

test('#9516 both in the same line: the disk\'s stays, the editor\'s text whole in a file of its own, said', async () => {
  const s = setup({ files: { [F]: T, 'src/timer.late.vhd': 'taken\n' } });
  s.disk[F] = PULLED;
  const mine = T.replace(':= 5', ':= 7'), r = await s.edit(add(mine)), L = 'src/timer.late-2.vhd';
  assert.deepEqual([r.apart, r.written, r.refused], [[L], [L], false]);
  assert.deepEqual([s.disk[F], s.disk[L], s.disk['src/timer.late.vhd']], [PULLED, mine, 'taken\n']);
  s.same(F); s.same(L);
  assert.deepEqual(s.warns, [`${F}: an editor's change, in the same lines as another program's, is kept in ${L}`]);
});

test('#9516 the owner asked which version to keep: nothing written nor changed in the document, the project untrusted; the gate first', async () => {
  const asked = [], s = setup({ held: (p, clash) => { asked.push([p, clash]); return true; } });
  s.disk[F] = PULLED;
  const r = await s.edit(add(LINE(T)));
  assert.deepEqual([r.held, r.written, r.refused], [[F], [], false]);
  assert.deepEqual([s.disk[F], docFile(s.owner, F), s.log, asked], [PULLED, LINE(T), ['untrust'], [[F, false]]]);
  const bad = await s.edit(add(`${LINE(T)}\0`));
  assert.deepEqual([bad.held, bad.refused, s.disk[F]], [undefined, true, PULLED]);
  assert.match(s.warns.join('\n'), /^src\/timer\.vhd: an editor's change not written: .*NUL/);
});

test('#9516 the disk\'s text the same but for its line ends or its byte order mark is no other program\'s change; a file gone meanwhile is told so', async () => {
  const s = setup();
  s.disk[F] = `\uFEFF${T.replaceAll('\n', '\r\n')}`;
  await s.edit(add(LINE(T)));
  assert.deepEqual([s.disk[F], s.warns], [LINE(T), []]);
  s.hooks.read = null;
  const read = s.disk[F];
  delete s.disk[F];
  const r = await s.edit(add(`${read}-- x\n`));
  assert.deepEqual([r.gone, r.written], [[F], []]);
});

test('#9516 an editor\'s rename, then a change of its text before it is written: the pulled one kept in the renamed file; in the same line, not renamed, the editor\'s kept beside it, said', async () => {
  const s = setup(), G = 'src/tick.vhd';
  s.disk[F] = PULLED;
  await s.edit(d => { renameFile(d, F, G); editFile(d, G, LINE(T)); });
  assert.deepEqual(s.disk, { [G]: LINE(PULLED) });
  s.same(G);
  assert.deepEqual(s.warns, []);
  const c = setup();
  c.disk[F] = PULLED;
  const r = await c.edit(d => { renameFile(d, F, G); editFile(d, G, T.replace(':= 5', ':= 7')); });
  const LATE = F.replace('.vhd', '.late.vhd'), theirs = T.replace(':= 5', ':= 7');
  assert.deepEqual([r.refused, c.disk, r.apart], [true, { [F]: PULLED, [LATE]: theirs }, [LATE]]);
  assert.deepEqual(c.warns, [`${G}: an editor's change not written: another program changed the same lines of ${F}`, `${F}: an editor's change, in the same lines as another program's, is kept in ${LATE}`]);
  // (renamed only: nothing of theirs to keep, and nothing refused)
  const o = setup();
  o.disk[F] = PULLED;
  await o.edit(d => renameFile(d, F, G));
  assert.deepEqual([o.disk, o.warns], [{ [G]: PULLED }, []]);
});

test('#12287 a drawing an editor renamed, another program\'s change of other objects of it merged, the same part kept beside', async () => {
  const text = m => JSON.stringify(m, null, 2), model = { name: 'm', generatedFile: 'src/m.vhd', inputs: [], outputs: [], states: [{ id: 's1', name: 'A', x: 0, y: 0 }, { id: 's2', name: 'B', x: 9, y: 0 }], transitions: [] };
  const as = (...names) => text({ ...model, states: model.states.map((s, i) => ({ ...s, name: names[i] })) });
  assert.deepEqual(JSON.parse(mergedDrawing('src/m.fsm.json', as('A', 'B'), as('MINE', 'B'), as('A', 'PULLED'))).states.map(s => s.name), ['MINE', 'PULLED']);
  assert.equal(mergedDrawing('src/m.fsm.json', as('A', 'B'), as('MINE', 'B'), as('PULLED', 'B')), null, 'one part both changed');
  assert.equal(mergedDrawing('src/m.fsm.json', as('A', 'B'), as('MINE', 'B'), 'no drawing'), null);
});

test('#9516 diskText: the text published, not that of a file kept for the owner\'s typing', () => {
  const s = setup();
  s.disk[F] = PULLED;
  publishProject(s.owner, { project: { id: 'p', name: 'p' }, files: s.disk, unsaved: new Set([F]) });
  assert.equal(diskText(s.owner, F), T);
  s.publish();
  assert.equal(diskText(s.owner, F), PULLED);
  s.same(F);
});

test('#9516 a bench\'s boards\' serial numbers on the disk are no other program\'s change, and never go into the document', async () => {
  const B = 'bench.circ.json', json = (serial, x = 0) => JSON.stringify({ version: 1, name: 'bench', parts: [{ id: 'S1', type: 'switch', x, y: 0, usb: { ...(serial ? { serial } : {}), product: 'p' } }], wires: [] }, null, 2);
  const s = setup({ files: { [B]: json('S-1234') } });
  assert.equal(withDisk(s.owner, B, 'mine', json('S-1234')), 'mine');
  assert.equal(withDisk(s.owner, B, 'mine', json('S-1234', 5)), null);
  assert.ok(![s.owner, s.ed].some(d => docFile(d, B).includes('S-1234')));
});

// a drawing shared, its file changed on the disk by `theirs`, its structure by `mine`: drawingFromDisk's answer and what is left
async function drawn(path, model, theirs, mine, raw = null) {
  const text = m => JSON.stringify(m, null, 2), change = fn => { const m = structuredClone(model); fn(m); return m; };
  const doc = projectDoc(), bases = new Map(), warns = [];
  publishProject(doc, { project: { id: 'p', name: 'p' }, files: { [path]: text(model) }, bases });
  const m0 = drawingModel(doc, path).model, m1 = structuredClone(m0);
  mine(m1);
  putDrawing(doc, path, m1, { base: m0 });
  const now = raw ?? text(change(theirs));
  const r = await drawingFromDisk(doc, path, { text: async () => now }, bases, { warn: t => warns.push(t), has: p => docFile(doc, p) !== null });
  return { doc, r, warns, base: bases.get(path), now, model: drawingModel(doc, path)?.model ?? null };
}
const FSM = 'src/m.fsm.json', FM = { name: 'm', generatedFile: 'src/m.vhd', inputs: [], outputs: [], states: [{ id: 's1', name: 'A', x: 0, y: 0 }, { id: 's2', name: 'B', x: 100, y: 0 }], transitions: [] };
const CIRC = 'bench.circ.json', CM = { version: 1, name: 'bench', parts: [{ id: 'S1', type: 'switch', x: 0, y: 0, usb: { serial: 'S-1234', product: 'p' } }, { id: 'S2', type: 'switch', x: 50, y: 0 }], wires: [] };

test('#9532 drawingFromDisk: another program\'s change of other objects, or other fields of one, put into the structure; the text read tagged; nothing said', async () => {
  const a = await drawn(FSM, FM, m => { m.states[0].name = 'PULLED'; }, m => { m.states[1].name = 'MINE'; m.states[0].x = 40; });
  assert.deepEqual(a.model.states.map(s => [s.name, s.x]), [['PULLED', 40], ['MINE', 100]]);
  assert.deepEqual([a.r.ifMatch, a.r.apart, a.warns, a.base], [textTag(a.now), undefined, [], a.now]);
  assert.deepEqual(JSON.parse(a.r.without).states.map(s => s.name), ['A', 'MINE'], 'the shared one without it');
  const b = await drawn(CIRC, CM, m => { m.parts[0].x = 9; }, m => { m.parts.push({ id: 'S3', type: 'switch', x: 1, y: 1 }); });
  assert.deepEqual([b.model.parts.map(p => [p.id, p.x]), b.r.apart, b.warns], [[['S1', 9], ['S2', 50], ['S3', 1]], undefined, []]);
  assert.ok(!docFile(b.doc, CIRC).includes('S-1234') && !JSON.stringify(b.model).includes('S-1234'), 'no serial number shared');
  // (the file as it was, its serial number and spacing aside)
  const c = await drawn(CIRC, CM, () => {}, m => { m.parts[1].x = 7; }, JSON.stringify(CM));
  assert.deepEqual([c.model.parts[1].x, c.r.apart, c.warns], [7, undefined, []]);
});

test('#9532 drawingFromDisk: the same field, one deleted by one and changed by the other, new parts of one id, a file that is no drawing now: the disk\'s, the editor\'s apart, its HDL file the other\'s, said', async () => {
  const said = p => [`${p}: an editor's change, of what another program changed too, is kept in ${p.replace(/(\.\w+\.json)$/, '.late$1')}`];
  const a = await drawn(FSM, FM, m => { m.states[1].name = 'PULLED'; }, m => { m.states[1].name = 'MINE'; });
  const late = JSON.parse(docFile(a.doc, a.r.apart));
  assert.deepEqual([a.r.apart, a.model.states[1].name, late.states[1].name, late.generatedFile, a.model.generatedFile, a.warns], ['src/m.late.fsm.json', 'PULLED', 'MINE', undefined, 'src/m.vhd', said(FSM)]);
  const b = await drawn(FSM, FM, m => { m.states.pop(); }, m => { m.states[1].name = 'MINE'; });
  assert.deepEqual([b.model.states.length, JSON.parse(docFile(b.doc, b.r.apart)).states[1].name, b.warns], [1, 'MINE', said(FSM)]);
  const c = await drawn(CIRC, CM, m => { m.parts.push({ id: 'S3', type: 'switch', x: 1, y: 1 }); }, m => { m.parts.push({ id: 'S3', type: 'led', x: 2, y: 2 }); });
  assert.deepEqual([c.model.parts[2].type, JSON.parse(docFile(c.doc, c.r.apart)).parts[2].type, c.warns], ['switch', 'led', said(CIRC)]);
  assert.ok(!docFile(c.doc, CIRC).includes('S-1234'), 'no serial number shared');
  const RAW = '<<<<<<< HEAD\n{', d = await drawn(FSM, FM, null, m => { m.states[1].name = 'MINE'; }, RAW);
  assert.deepEqual([d.model, docFile(d.doc, FSM), JSON.parse(docFile(d.doc, d.r.apart)).states[1].name, d.warns], [null, RAW, 'MINE', said(FSM)]);
});

test('#9532 drawingFromDisk: a file gone is told so, another error thrown; overRead: written over the text read only, read again when changed, given up in the end', async () => {
  const doc = projectDoc(), fails = status => ({ text: async () => { throw Object.assign(new Error('no'), { status }); } });
  assert.deepEqual(await drawingFromDisk(doc, FSM, fails(404), new Map()), { gone: true });
  await assert.rejects(drawingFromDisk(doc, FSM, fails(500), new Map()), /^Error: no$/);
  let n = 0;
  const changed = Object.assign(new Error('changed'), { status: 412 }), read = async () => ({ ifMatch: `t${++n}` });
  assert.equal(await overRead(read, async t => { if (n < 3) throw changed; return t; }), 't3');
  n = 0;
  await assert.rejects(overRead(read, async () => { throw changed; }), changed);
  assert.equal(n, 5);
  assert.deepEqual(await overRead(async () => ({ apart: 'x' }), async () => assert.fail('not written')), { apart: 'x' });
});

// the owner's save of the file open in their editor (web/js/collab-share.js, its write hooked): the text written, then the
// document's when an editor's line came meanwhile, and noted as the disk's
for (const [what, second] of [['one save', false], ['another save ended before the change is written', true]]) {
  test(`#11389 an editor's line received during the owner's save, the file read before it and answered after it, ${what}: both lines on the disk and in the document, which never goes back`, async () => {
    const doc = projectDoc(), OWN = `-- the owner's\n${T}`, BOTH = LINE(OWN), disk = { [F]: T }, texts = [], wrote = [];
    publishProject(doc, { project: { id: 'p', name: 'p', files: [] }, files: disk, owner: 'Ana' });
    editFile(doc, F, OWN);
    editFile(doc, F, BOTH);
    doc.on('update', () => texts.push(docFile(doc, F)));
    const save = text => { disk[F] = text; const now = docFile(doc, F); if (now !== text) disk[F] = now; noteDisk(doc, F, now); };
    let reads = 0;
    const r = await overDisk(doc, F, {
      text: async () => { const raw = disk[F]; if (++reads === 1) save(OWN); return raw; },
      untrust: async () => {},
      write: async (p, t, { ifMatch }) => {
        if (second && !wrote.length) save(BOTH);
        wrote.push(t);
        if (ifMatch !== textTag(disk[p])) throw Object.assign(new Error('changed meanwhile'), { status: 412 });
        disk[p] = t;
      },
    }, { warn: assert.fail });
    assert.deepEqual([disk[F], docFile(doc, F), diskText(doc, F), r], [BOTH, BOTH, BOTH, { text: BOTH }]);
    assert.deepEqual([texts, wrote, reads], [[], [BOTH], 2]);
  });
}

test('#11389 drawingFromDisk: the file read before the owner\'s save of the drawing and answered after it: read again, the drawing as it was', async () => {
  const doc = projectDoc(), text = m => drawingText(FSM, m), bases = new Map(), was = text(FM);
  publishProject(doc, { project: { id: 'p', name: 'p', files: [] }, files: { [FSM]: was }, owner: 'Ana', bases });
  const mine = structuredClone(FM); mine.states[0].name = 'OWN';
  putDrawing(doc, FSM, mine);
  let disk = bases.get(FSM), reads = 0;
  const r = await drawingFromDisk(doc, FSM, { text: async () => { const raw = disk; if (++reads === 1) { disk = text(mine); syncDrawing(doc, FSM, disk, bases); } return raw; } }, bases, { warn: assert.fail });
  assert.deepEqual([r, reads, drawingModel(doc, FSM).model.states[0].name], [{ ifMatch: textTag(disk) }, 2, 'OWN']);
});

// an editor's change written on the owner's disk, its answer late: `meanwhile(o)` between the write and it, o.save(text, { fails })
// the owner's save as web/js/collab-share.js hooks it (its text written and noted, then the document's, which `fails` refuses)
function late(before = T) {
  const doc = projectDoc(), disk = { [F]: before }, saves = ownSaves(), warns = [];
  publishProject(doc, { project: { id: 'p', name: 'p', files: [] }, files: disk, owner: 'Ana' });
  const save = (text, { fails = false } = {}) => saves.save(F, async () => {
    disk[F] = text; noteDisk(doc, F, text);
    const now = docFile(doc, F);
    if (now !== text && fails) throw new Error('the disk is full');
    disk[F] = now; noteDisk(doc, F, now);
  });
  let reads = 0;
  const change = (text, meanwhile = async () => {}) => {
    editFile(doc, F, text);
    return overDisk(doc, F, {
      saves: saves.begun, text: p => saves.read(p, async () => { reads++; return disk[p]; }), untrust: async () => {},
      write: async (p, t, { ifMatch }) => { assert.equal(ifMatch, textTag(disk[p])); disk[p] = t; await meanwhile(); },
    }, { warn: t => warns.push(t) });
  };
  return { doc, disk, save, change, warns, get reads() { return reads; } };
}

test('#11391 an editor\'s change answered after a save of the owner\'s written over it, whose second write fails: the note is the save\'s, and the next change writes the line back', async () => {
  for (const own of [`-- the owner's\n${T}`, T]) {   // (T: the save's text the one the change was written over)
    const s = late();
    await s.change(LINE(T), () => assert.rejects(s.save(own, { fails: true }), /full/));
    assert.deepEqual([s.disk[F], diskText(s.doc, F), docFile(s.doc, F)], [own, own, LINE(T)]);
    await s.change(`-- next\n${LINE(T)}`);
    assert.equal(s.disk[F], `-- next\n${LINE(T)}`, 'the editor\'s line on the disk again');
    assert.deepEqual([docFile(s.doc, F), diskText(s.doc, F), s.warns], [s.disk[F], s.disk[F], []]);
  }
});

test('#11391 a line that the owner\'s save added while an editor\'s change was answered, then deleted: it does not come back at the next change', async () => {
  const s = late(), OWN = `-- the owner's\n${LINE(T)}`;
  await s.change(LINE(T), async () => { editFile(s.doc, F, OWN); await s.save(OWN); });
  assert.deepEqual([s.disk[F], diskText(s.doc, F)], [OWN, OWN]);
  editFile(s.doc, F, LINE(T));
  const next = LINE(T).replace(':= 5', ':= 7');
  await s.change(next);
  assert.deepEqual([s.disk[F], docFile(s.doc, F), s.warns], [next, next, []]);
});

test('#11391 a save begun meanwhile that wrote nothing: the change is noted; with no save the file is read once; wroteLast: a file that cannot be read is not taken for written', async () => {
  const s = late(), saves = ownSaves(), doc = s.doc;
  await s.change(LINE(T));
  assert.deepEqual([s.reads, diskText(doc, F)], [1, LINE(T)]);
  const store = { saves: saves.begun, text: async () => LINE(T) };
  await saves.save(F, async () => { throw new Error('refused'); }).catch(() => {});
  assert.deepEqual([await wroteLast(F, LINE(T), 0, store), await wroteLast(F, T, 0, store), await wroteLast(F, T, 1, store), await wroteLast(F, T, 0, {})], [true, false, true, true]);
  assert.equal(await wroteLast(F, T, 0, { ...store, text: async () => { throw new Error('gone'); } }), false);
});
