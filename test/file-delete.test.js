// #11753 a device's program set as its top deleted in Silinx (core/file-delete.js, core/bench-paths.js benchWithout): none set from
// then on, whichever way it went (a file, its folder, with local copies, an editor's of a shared project); what is not its program,
// or stays, leaves the bench as it is; the files first, then the bench.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { benchWithout } from '../core/bench-paths.js';
import { deletingFiles } from '../core/file-delete.js';
import { applyEdits, deleteFile } from '../core/collab-files.js';
import { projectDoc, publishProject, watchDoc } from '../core/collab-doc.js';

const bench = (...parts) => JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'b', parts, wires: [] }, null, 2);
const UNO = { id: 'A1', type: 'arduino-uno', label: 'uno', x: 0, y: 0, firmware: 'uno/build/blink.hex' };
const PICO = { id: 'P1', type: 'pico', label: 'pico', x: 9, y: 0, firmware: 'pico/main.py' };
const FILES = ['bench.circ.json', 'uno/blink.asm', 'uno/lamp.ino', 'uno/build/blink.hex', 'pico/main.py', 'pico/more.py'];
const firmwares = (text) => JSON.parse(text).parts.map((p) => p.firmware ?? null);

test('#11753 benchWithout: the device whose program is deleted has none set, the others as they are', () => {
  const text = bench(UNO, PICO);
  const r = benchWithout(text, FILES, ['uno/blink.asm']);
  assert.deepEqual([firmwares(r.text), r.unset], [[null, 'pico/main.py'], [{ id: 'uno', file: 'uno/blink.asm' }]]);
  assert.equal('firmware' in JSON.parse(r.text).parts[0], false);
  assert.deepEqual(benchWithout(text, FILES, ['pico/main.py']).unset, [{ id: 'pico', file: 'pico/main.py' }]);
  assert.deepEqual(benchWithout(text, FILES, FILES.filter((f) => f !== 'bench.circ.json')).unset.map((u) => u.id), ['uno', 'pico']);
});

test('#11753 benchWithout: another file, its .hex, a .hex kept elsewhere, a program with another of its name: nothing changed', () => {
  const none = (part, files, gone) => assert.equal(benchWithout(bench(part), files, gone), null, gone.join());
  none(UNO, FILES, ['uno/lamp.ino']);
  none(UNO, FILES, ['uno/build/blink.hex']);
  none(PICO, FILES, ['pico/more.py']);
  none({ ...UNO, firmware: 'uno/given.hex' }, [...FILES, 'uno/given.asm'], ['uno/given.asm']);
  none(UNO, [...FILES, 'uno/src/blink.ino'], ['uno/blink.asm']);
  none({ ...UNO, firmware: undefined }, FILES, ['uno/blink.asm']);
  none(UNO, FILES.filter((f) => f !== 'uno/blink.asm'), ['uno/lamp.ino']);   // (gone before, outside Silinx: still refused by its build)
  assert.equal(benchWithout('{ not JSON', FILES, ['uno/blink.asm']), null);
});

// a store of files in memory, its calls
function store(files) {
  const calls = [];
  return { calls, files, fileTree: async () => Object.keys(files), readFile: async (n, f) => files[f], writeFile: async (n, f, t) => { calls.push(`write ${f}`); files[f] = t; }, deleteFile: async (n, f) => { calls.push(`delete ${f}`); delete files[f]; } };
}
const project = () => Object.fromEntries(FILES.map((f) => [f, f === 'bench.circ.json' ? bench(UNO, PICO) : 'x']));

test('#11753 deletingFiles: the file first, then the bench, its line; nothing of a deletion that fails, nor of another file', async () => {
  const P = store(project());
  assert.deepEqual(await deletingFiles(P, 'p', async () => { await P.deleteFile('p', 'uno/blink.asm'); return 'done'; }), { result: 'done', lines: ['uno: its program uno/blink.asm is deleted: no program is set as its top now.'] });
  assert.deepEqual(P.calls, ['delete uno/blink.asm', 'write bench.circ.json']);
  assert.deepEqual(await deletingFiles(P, 'p', () => P.deleteFile('p', 'uno/lamp.ino')), { result: undefined, lines: [] });
  assert.deepEqual(P.calls.slice(2), ['delete uno/lamp.ino']);
  await assert.rejects(deletingFiles(P, 'p', async () => { throw new Error('no'); }), { message: 'no' });
  assert.deepEqual(firmwares(P.files['bench.circ.json']), [null, 'pico/main.py']);
  // (two files, the second not deleted: the bench without the first, then the error)
  const R = store(project());
  await assert.rejects(deletingFiles(R, 'p', async () => { await R.deleteFile('p', 'uno/blink.asm'); throw new Error('uno/lamp.ino: busy'); }), { message: 'uno/lamp.ino: busy' });
  assert.deepEqual(firmwares(R.files['bench.circ.json']), [null, 'pico/main.py']);
  // (the bench not written: said, the deletion made)
  const Q = { ...store(project()), writeFile: async () => { throw new Error('the disk is full'); } };
  assert.deepEqual((await deletingFiles(Q, 'p', () => Q.deleteFile('p', 'uno/blink.asm'))).lines, ["ERROR: bench.circ.json is not written, a program deleted is still set as its device's top: the disk is full"]);
});

test('#11753 a shared project: an editor deletes a device\'s program, the owner\'s page writes its bench', async () => {
  const files = project(), pj = { name: 'p', version: 1, files: [] }, doc = projectDoc(), warned = [], calls = [];
  publishProject(doc, { project: { ...pj, fileTree: Object.keys(files) }, files, owner: 'Ana' });
  const ev = new Promise((r) => { const off = watchDoc(doc, (e) => { off(); r(e); }); });
  const editor = new Y.Doc();
  Y.applyUpdate(editor, Y.encodeStateAsUpdate(doc), 'remote');
  editor.on('update', (u) => Y.applyUpdate(doc, u, 'remote'));
  deleteFile(editor, 'uno/blink.asm');
  const S = {
    read: async () => ({ json: pj, fileTree: Object.keys(files) }), text: async (p) => files[p], write: async (p, t) => { calls.push(`write ${p}`); files[p] = t; }, remove: async (p) => { calls.push(`delete ${p}`); delete files[p]; },
    drawing: async (p) => { calls.push(`write ${p}`); const { drawingModel } = await import('../core/collab-model.js'); files[p] = JSON.stringify(drawingModel(doc, p).model); }, saveJson: async () => {}, untrust: async () => {}, alone: (fn) => fn(),
  };
  const r = await applyEdits(doc, await ev, S, { warn: (m) => warned.push(m) });
  assert.deepEqual([r.removed, r.written, calls, warned], [['uno/blink.asm'], ['bench.circ.json'], ['delete uno/blink.asm', 'write bench.circ.json'], []]);
  assert.deepEqual(firmwares(files['bench.circ.json']), [null, 'pico/main.py']);
});
