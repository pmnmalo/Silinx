// What an editor of a shared project does to its files and its description (#4418, core/collab-files.js): a file
// created, deleted, renamed, the description set, the MCP's source changes, at the editor's; at the owner's, each change
// the document received written through a store (applyEdits): through the import gate, the project untrusted before
// the first write, a file of the folder that is not shared never overwritten, a change of a generated HDL file undone,
// a deletion after the writes, the description's owner fields kept (editorDescription).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { projectDoc, publishProject, putFile, docFile, docProject, watchDoc, FILE_MAX } from '../core/collab-doc.js';
import { createFile, deleteFile, renameFile, setDescription, sourceChange, editorDescription, applyEdits, textEditable, editQueue, ownSaves, OWNER_FIELDS } from '../core/collab-files.js';

const PROJECT = { name: 'traffic', version: 1, id: 'p-1', top: 'top', trusted: false, madeBy: 'editor', files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }], constraints: 'src/top.ucf', device: { part: 'xc3s250e' } };
const FILES = { 'src/top.vhd': 'entity top is end;\n', 'src/top.ucf': 'NET "clk" LOC = "B8";\n', 'src/top.fsm.json': '{"states":[],"generatedFile":"src/top_fsm.vhd"}\n', 'src/top_fsm.vhd': '-- generated\n' };
const owned = () => { const doc = projectDoc(); publishProject(doc, { project: { ...PROJECT, fileTree: Object.keys(FILES) }, files: FILES, owner: 'Ana' }); return doc; };
// an editor's copy of the owner's document, its changes sent to the owner's as a room does
function pair() {
  const owner = owned(), editor = new Y.Doc();
  Y.applyUpdate(editor, Y.encodeStateAsUpdate(owner), 'remote');
  editor.on('update', (u, origin) => { if (origin !== 'remote') Y.applyUpdate(owner, u, 'remote'); });
  return { owner, editor };
}
// the owner's disk, as a store
function disk({ json = { ...PROJECT, trusted: undefined, madeBy: undefined }, files = { ...FILES, 'notes/big.txt': 'x'.repeat(10) } } = {}) {
  const calls = [];
  const d = { json: structuredClone(json), files: { ...files } };
  for (const k of Object.keys(d.json)) if (d.json[k] === undefined) delete d.json[k];
  return {
    d, calls,
    store: {
      read: async () => ({ json: structuredClone(d.json), fileTree: Object.keys(d.files).sort() }),
      write: async (p, t) => { calls.push(['write', p]); d.files[p] = t; },
      remove: async p => { calls.push(['remove', p]); delete d.files[p]; },
      saveJson: async j => { calls.push(['saveJson']); d.json = structuredClone(j); },
      untrust: async () => { calls.push(['untrust']); if (d.json.trusted !== false) Object.assign(d.json, { trusted: false, madeBy: 'editor' }); },
    },
  };
}
// the changes the owner's document received next (watchDoc's)
const nextChange = doc => new Promise(resolve => { const off = watchDoc(doc, ev => { off(); resolve(ev); }); });

test('#4418 createFile, deleteFile, renameFile, setDescription: into the document; their errors', () => {
  const doc = owned();
  createFile(doc, 'src/new.vhd', 'entity n is end;\n');
  assert.equal(docFile(doc, 'src/new.vhd'), 'entity n is end;\n');
  assert.throws(() => createFile(doc, 'src/new.vhd', 'x'), /^Error: src\/new\.vhd: a file of the project already$/);
  assert.throws(() => createFile(doc, '../x.vhd', 'x'), /^Error: \.\.\/x\.vhd: not a path of the project's files$/);
  assert.throws(() => createFile(doc, 'build/x.vhd', 'x'), /not a path of the project's files/);
  assert.throws(() => createFile(doc, 'silinx.json', '{}'), /not a path of the project's files/);
  assert.throws(() => createFile(doc, 'src/huge.vhd', 'x'.repeat(FILE_MAX + 1)), /^Error: src\/huge\.vhd: too large to share \(1 MB at most\)$/);
  renameFile(doc, 'src/new.vhd', 'src/renamed.vhd');
  assert.deepEqual([docFile(doc, 'src/new.vhd'), docFile(doc, 'src/renamed.vhd')], [null, 'entity n is end;\n']);
  assert.throws(() => renameFile(doc, 'src/new.vhd', 'src/x.vhd'), /^Error: src\/new\.vhd: not a file of the project$/);
  assert.throws(() => renameFile(doc, 'src/renamed.vhd', 'src/top.vhd'), /^Error: src\/top\.vhd: a file of the project already$/);
  assert.throws(() => renameFile(doc, 'src/renamed.vhd', '/etc/x'), /not a path of the project's files/);
  deleteFile(doc, 'src/renamed.vhd');
  assert.equal(docFile(doc, 'src/renamed.vhd'), null);
  assert.throws(() => deleteFile(doc, 'src/renamed.vhd'), /^Error: src\/renamed\.vhd: not a file of the project$/);
  setDescription(doc, { ...PROJECT, top: 'other', fileTree: ['x'] });
  assert.equal(docProject(doc).project.top, 'other');
  assert.equal(docProject(doc).project.fileTree, undefined, 'its fileTree left out');
});

test('#4418 sourceChange (the MCP\'s): add (a new file, or one of the room\'s), remove (the file kept), delete, rename; their words and errors', () => {
  const doc = owned();
  const pj = () => docProject(doc).project;
  assert.equal(sourceChange(doc, { action: 'add', path: 'sim/tb_top.vhd', text: 'entity tb is end;\n' }), 'sim/tb_top.vhd added to the project (vhdl, sim).');
  assert.deepEqual(pj().files.at(-1), { path: 'sim/tb_top.vhd', lang: 'vhdl', role: 'sim' });
  assert.equal(sourceChange(doc, { action: 'add', path: 'src/c.v', text: 'module c; endmodule\n' }), 'src/c.v added to the project (verilog, design).');
  assert.equal(sourceChange(doc, { action: 'add', path: 'doc/notes.md', text: '# notes\n' }), 'doc/notes.md added to the project.');
  assert.equal(pj().files.some(f => f.path === 'doc/notes.md'), false, 'no source entry for a file that is no HDL');
  // removed: out of the project, the file kept; added back (the file of the room's)
  assert.equal(sourceChange(doc, { action: 'remove', path: 'src/c.v' }), 'Removed src/c.v from the project (the file is kept in the project folder).');
  assert.equal(pj().files.some(f => f.path === 'src/c.v'), false);
  assert.equal(docFile(doc, 'src/c.v'), 'module c; endmodule\n');
  assert.equal(sourceChange(doc, { action: 'add', path: 'src/c.v' }), 'src/c.v added to the project (verilog, design).');
  // a file in no entry removed: excluded (as Remove from Project does); added back: not excluded
  sourceChange(doc, { action: 'remove', path: 'doc/notes.md' });
  assert.deepEqual(pj().excluded, ['doc/notes.md']);
  sourceChange(doc, { action: 'add', path: 'doc/notes.md' });
  assert.deepEqual(pj().excluded, []);
  // the constraints file: removed, its field emptied; renamed, followed
  assert.equal(sourceChange(doc, { action: 'rename', path: 'src/top.ucf', to: 'src/board.ucf' }), 'src/top.ucf renamed src/board.ucf.');
  assert.equal(pj().constraints, 'src/board.ucf');
  assert.equal(sourceChange(doc, { action: 'rename', path: 'src/c.v', to: 'src/d.v' }), 'src/c.v renamed src/d.v.');
  assert.deepEqual(pj().files.find(f => f.path === 'src/d.v'), { path: 'src/d.v', lang: 'verilog', role: 'design' });
  assert.equal(docFile(doc, 'src/c.v'), null);
  assert.equal(sourceChange(doc, { action: 'delete', path: 'src/d.v' }), 'src/d.v deleted.');
  assert.deepEqual([docFile(doc, 'src/d.v'), pj().files.some(f => f.path === 'src/d.v')], [null, false]);
  sourceChange(doc, { action: 'remove', path: 'src/board.ucf' });
  assert.equal(pj().constraints, '');
  assert.throws(() => sourceChange(doc, { action: 'add', path: 'src/none.vhd' }), /^Error: src\/none\.vhd: not a file of the project \(text: a new file's\)$/);
  assert.throws(() => sourceChange(doc, { action: 'remove', path: 'src/none.vhd' }), /^Error: src\/none\.vhd: not a file of the project$/);
  assert.throws(() => sourceChange(doc, { action: 'rename', path: 'src/top.vhd' }), /^Error: to: the file's new path$/);
  assert.throws(() => sourceChange(doc, { action: 'move', path: 'src/top.vhd' }), /^Error: action: add, remove, delete or rename$/);
  assert.throws(() => sourceChange(projectDoc(), { action: 'add', path: 'a.vhd', text: '' }), /^Error: the shared project has not arrived yet$/);
});

test('#4418 editorDescription: an editor\'s silinx.json, its id, name, origin, trust and version the owner\'s, its paths only the project\'s files\'; not one: null', () => {
  const owner = { name: 'traffic', version: 1, id: 'p-1', origin: { from: 'x' }, top: 'top', files: [] };
  const theirs = { name: 'stolen', version: 9, id: 'p-2', trusted: true, madeBy: 'mcp', top: 'blink', fileTree: ['a'],
    files: [{ path: 'src/a.vhd', lang: 'vhdl' }, { path: '../etc/passwd' }, { path: 'build/x.vhd' }, null, 'src/b.vhd'],
    constraints: '/etc/x.ucf', excluded: ['doc/a.md', '.git/config'], impl: { optMode: 'Area' } };
  assert.deepEqual(editorDescription(owner, JSON.stringify(theirs)), {
    name: 'traffic', version: 1, id: 'p-1', origin: { from: 'x' }, top: 'blink',
    files: [{ path: 'src/a.vhd', lang: 'vhdl' }], constraints: '', excluded: ['doc/a.md'], impl: { optMode: 'Area' },
  });
  // (the owner's trust kept: an untrusted project stays so)
  assert.deepEqual(editorDescription({ name: 'n', trusted: false, madeBy: 'editor' }, '{"trusted":true}'), { name: 'n', trusted: false, madeBy: 'editor' });
  assert.deepEqual(editorDescription({ name: 'n' }, '{"files":"x","excluded":3}'), { name: 'n', files: [], excluded: [] });
  for (const t of ['', 'null', '[]', '"x"', '{']) assert.equal(editorDescription({ name: 'n' }, t), null, t);
  assert.deepEqual(OWNER_FIELDS, ['id', 'name', 'origin', 'trusted', 'madeBy', 'version']);
});

test('#4418 textEditable: a text file no drawing generates, a drawing of no structure yet; not a generated HDL file', () => {
  const doc = owned();
  assert.equal(textEditable(doc, 'src/top.vhd'), true);
  assert.equal(textEditable(doc, 'src/top_fsm.vhd', new Set(['src/top_fsm.vhd'])), false);
  assert.equal(textEditable(doc, 'src/top.fsm.json'), false, 'a drawing edited live: its structure');
  assert.equal(textEditable(doc, 'src/new.fsm.json'), true, 'a drawing just created: its text');
  assert.equal(textEditable(doc, 'doc/a.pdf'), false);
});

test('#4418 applyEdits: an editor\'s new file written through the gate, the project untrusted first; renamed: the new file, then the old one removed; deleted; the description taken', async () => {
  const { owner, editor } = pair();
  const { d, calls, store } = disk();
  let ev = nextChange(owner);
  createFile(editor, 'src/blink.vhd', 'entity blink is end;\r\n');
  let r = await applyEdits(owner, await ev, store);
  assert.deepEqual(r, { written: ['src/blink.vhd'], removed: [], project: false, undone: [], refused: false });
  assert.deepEqual(calls.splice(0), [['untrust'], ['write', 'src/blink.vhd']]);
  assert.equal(typeof d.files['src/blink.vhd'], 'string');
  assert.deepEqual([d.json.trusted, d.json.madeBy], [false, 'editor']);
  // renamed (one change): the new file first, the old one after
  ev = nextChange(owner);
  renameFile(editor, 'src/top.vhd', 'src/main.vhd');
  r = await applyEdits(owner, await ev, store);
  assert.deepEqual([r.written, r.removed], [['src/main.vhd'], ['src/top.vhd']]);
  assert.deepEqual(calls.splice(0), [['untrust'], ['write', 'src/main.vhd'], ['remove', 'src/top.vhd']]);
  assert.equal(d.files['src/main.vhd'], FILES['src/top.vhd']);
  // deleted
  ev = nextChange(owner);
  deleteFile(editor, 'src/blink.vhd');
  r = await applyEdits(owner, await ev, store);
  assert.deepEqual([r.written, r.removed, r.undone], [[], ['src/blink.vhd'], []]);
  assert.deepEqual(calls.splice(0), [['remove', 'src/blink.vhd']]);
  assert.equal('src/blink.vhd' in d.files, false);
  // the description: its fields taken, the owner's id, name, version and trust kept
  ev = nextChange(owner);
  setDescription(editor, { ...PROJECT, name: 'stolen', id: 'p-9', trusted: true, madeBy: null, top: 'main', files: [{ path: 'src/main.vhd', lang: 'vhdl', role: 'design' }] });
  r = await applyEdits(owner, await ev, store);
  assert.equal(r.project, true);
  assert.deepEqual(calls.splice(0), [['untrust'], ['saveJson']]);
  assert.deepEqual([d.json.name, d.json.id, d.json.version, d.json.trusted, d.json.madeBy, d.json.top], ['traffic', 'p-1', 1, false, 'editor', 'main']);
  assert.deepEqual(d.json.files, [{ path: 'src/main.vhd', lang: 'vhdl', role: 'design' }]);
  // the same description again: nothing written
  ev = nextChange(owner);
  setDescription(editor, { ...PROJECT, name: 'x', top: 'main', files: [{ path: 'src/main.vhd', lang: 'vhdl', role: 'design' }], extra: undefined });
  r = await applyEdits(owner, { ...await ev, project: true }, store);
  assert.equal(r.project, false);
  assert.deepEqual(calls, []);
});

test('#4418 applyEdits: what is not taken: a new file over one of the folder that is not shared, a generated HDL file\'s text, a description that is none (undone); what the gate refuses (refused, said, nothing written, still trusted)', async () => {
  const { owner, editor } = pair();
  const { d, calls, store } = disk();
  const warned = [];
  const warn = t => warned.push(t);
  let ev = nextChange(owner);
  createFile(editor, 'notes/big.txt', 'mine\n');
  let r = await applyEdits(owner, await ev, store, { warn });
  assert.deepEqual([r.written, r.undone, r.refused], [[], ['notes/big.txt'], false]);
  assert.equal(d.files['notes/big.txt'], 'x'.repeat(10), 'the file not shared kept');
  ev = nextChange(owner);
  editor.getMap('files').get('src/top_fsm.vhd').insert(0, '-- mine\n');
  r = await applyEdits(owner, await ev, store, { warn, generated: new Set(['src/top_fsm.vhd']) });
  assert.deepEqual(r.undone, ['src/top_fsm.vhd']);
  ev = nextChange(owner);
  editor.getMap('project').set('json', '[1]');
  r = await applyEdits(owner, await ev, store, { warn });
  assert.deepEqual(r.undone, ['silinx.json']);
  // the gate: a NUL byte, an HTML page in an HDL file's name
  ev = nextChange(owner);
  editor.transact(() => { createFile(editor, 'src/zero.vhd', 'a\0b'); createFile(editor, 'src/page.vhd', '<!DOCTYPE html><html></html>'); });
  r = await applyEdits(owner, await ev, store, { warn });
  assert.deepEqual([r.written, r.refused], [[], true]);
  assert.deepEqual(warned, ['src/page.vhd: an editor\'s change not written: a web page (HTML), not the file its name says', 'src/zero.vhd: an editor\'s change not written: binary content (a NUL byte) in a text file']);
  assert.deepEqual(calls, [], 'nothing written, the project not untrusted');
  assert.equal(d.json.trusted, undefined);
  // a rename whose new file the gate refuses: the old file kept (its deletion undone)
  const nul = nextChange(owner);
  editor.getMap('files').get('src/top.vhd').insert(0, '\0');   // (its text, as the owner's document has it, refused)
  await nul;
  warned.length = 0;
  ev = nextChange(owner);
  renameFile(editor, 'src/top.vhd', 'src/main.vhd');
  r = await applyEdits(owner, await ev, store, { warn });
  assert.deepEqual([r.refused, r.removed, r.undone], [true, [], ['src/top.vhd']]);
  assert.equal(d.files['src/top.vhd'], FILES['src/top.vhd'], 'the old file kept');
});

test('#4418 applyEdits: a store that fails: said, refused; a file deleted that the owner has not: nothing', async () => {
  const { owner, editor } = pair();
  const { store } = disk();
  const warned = [];
  let ev = nextChange(owner);
  createFile(editor, 'src/n.vhd', 'entity n is end;\n');
  let r = await applyEdits(owner, await ev, { ...store, write: async () => { throw new Error('disk full'); } }, { warn: t => warned.push(t) });
  assert.deepEqual([r.written, r.refused, warned], [[], true, ['src/n.vhd: an editor\'s change not written: disk full']]);
  r = await applyEdits(owner, { changes: [{ path: 'src/gone.vhd', kind: 'deleted' }], project: false }, store);
  assert.deepEqual(r.removed, []);
});

test('#4418 editQueue: each change applied after the one before; published again once none waits (a deletion still waiting never put back); again() after them; a failed apply publishes', async () => {
  const log = [];
  let release;
  const gate = new Promise((r) => { release = r; });
  const q = editQueue(async (ev) => { log.push(`apply ${ev}`); if (ev === 1) await gate; return ev !== 3; }, async () => { log.push('publish'); });
  q.push(1); q.push(2);
  q.again();
  assert.equal(q.busy(), true);
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(log, ['apply 1'], 'the second waits for the first');
  release();
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(log, ['apply 1', 'apply 2', 'publish'], 'published once, after both');
  assert.equal(q.busy(), false);
  q.push(3);
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(log.slice(3), ['apply 3'], 'nothing to publish');
  q.again();
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(log.slice(4), ['publish'], 'again(), idle: now');
  const q2 = editQueue(async () => { throw new Error('x'); }, async () => { log.push('published'); });
  q2.push(1);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(log.at(-1), 'published');
});

test('#4418 editQueue: the reads of the disk one at a time, in order (an older one never published after a newer one, nor over a change that arrived during it, #4480); again() resolves once its read is done', async () => {
  const log = [];
  let disk = 'old', reads = 0, open = 0, overlap = false;
  const q = editQueue(async (ev) => { log.push(`apply ${ev}`); disk = ev; return true; }, async (fresh) => {
    open++; if (open > 1) overlap = true;
    const seen = disk, n = ++reads;
    await new Promise((r) => setTimeout(r, n === 1 ? 30 : 5));   // the first read slower than the next
    log.push(fresh() ? `publish ${seen}` : `not published ${seen}`); open--;
  });
  const first = q.again();
  assert.ok(first instanceof Promise);
  await new Promise((r) => setTimeout(r, 5));
  q.push('new');   // an editor's change while the first read is on
  await first;
  assert.equal(log[0], 'not published old', 'again() resolved once its read is done; a change arrived during it: not published');
  await q.again();
  assert.equal(overlap, false, 'never two reads at once');
  assert.deepEqual(log, ['not published old', 'apply new', 'publish new'], 'the last published is the newest (again() while one is due: once)');
});

test('#9189 editQueue.task: a drawing\'s writes in the same line as the reads of the disk: a read asked after the first of two writes runs after the second, never publishes the older over it; a read on when a write arrives is not published; task(fn) true publishes', async () => {
  const log = [];
  let disk = 'disk0', doc = 'disk0';
  const q = editQueue(async () => false, async (fresh) => {
    const seen = disk;
    await new Promise((r) => setTimeout(r, 10));   // a read of the disk takes its time
    if (fresh()) { doc = seen; log.push(`publish ${seen}`); } else log.push(`not published ${seen}`);
  });
  // a drawing's model written each time from the document as it is then (server/mcp-collab.js drawingWrites)
  const write = (model, wait = 0) => q.task(async () => { await new Promise((r) => setTimeout(r, wait)); disk = doc = model; log.push(`write ${model}`); return false; });
  write('page', 10);   // the page's change written…
  q.again();   // …the watcher's read asked after it (its file changed)…
  write('merged', 10);   // …while the MCP client's change, merged with it, is still to be written
  await q.again();
  assert.deepEqual(log, ['write page', 'write merged', 'publish merged'], 'the read after both writes: the merged model published, not the page\'s alone');
  assert.equal(doc, 'merged');
  // a write arriving while a read is on: that read not published, the disk read again after the write
  log.length = 0;
  const read = q.again();
  await new Promise((r) => setTimeout(r, 2));
  write('later');
  await read;
  await q.again();
  assert.deepEqual(log, ['not published merged', 'write later', 'publish later']);
  // a write that asks for the project published again (a drawing an editor may not change: undone from the disk)
  log.length = 0;
  await q.task(async () => true);
  assert.deepEqual(log, ['publish later']);
  // a write that fails: the disk published again, as an apply's failure is
  log.length = 0;
  await q.task(async () => { throw new Error('x'); });
  assert.deepEqual(log, ['publish later']);
});

test('#12152 editQueue: a server that answers nothing is given up once silent for a while, all that waits told; one that is slow is waited for; an answer that comes later goes no further', async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms)), ev = path => ({ changes: [{ path, kind: 'created' }], project: false }), paths = l => l.map(e => e.changes[0].path);
  const wrote = [], late = [];
  const q = editQueue(async e => { const p = e.changes[0].path; await q.patient(() => new Promise(r => late.push(r))); await q.patient(async () => wrote.push(p)); return true; }, async () => { wrote.push('published'); }, { silent: 120 });
  q.push(ev('a'));
  q.push(ev('b'));
  q.own(['c.fsm.json']);
  q.own();
  assert.deepEqual(paths(await q.ended()).sort(), ['a', 'b', 'c.fsm.json']);
  assert.ok(q.unanswered());
  for (const r of late) r();
  await sleep(50);
  assert.deepEqual(wrote, []);
  await assert.rejects(q.patient(async () => wrote.push('later')), { offline: true });
  assert.deepEqual(wrote, []);
  const made = [], slow = editQueue(async e => { await sleep(60); made.push(e.changes[0].path); }, async () => {}, { silent: 120 });
  for (const p of ['a', 'b', 'c', 'd', 'e']) slow.push(ev(p));
  assert.deepEqual(await slow.ended(), []);
  assert.equal(slow.unanswered(), false);
  assert.deepEqual(made, ['a', 'b', 'c', 'd', 'e']);
});

test('#12152 editQueue: the server not running, a change waits in its place, tried until it is back; how long the oldest has waited; ended() tries once more and tells what was not made', async () => {
  const log = [], wait = ms => new Promise(r => setTimeout(r, ms)), off = () => Object.assign(new Error('not running'), { offline: true });
  let down = true;
  const q = editQueue(async ev => { log.push(`${ev}${down ? ' no' : ''}`); if (ev === 'bad') throw new Error('refused'); if (down) throw off(); return true; }, async () => { log.push('publish'); }, { retry: 15 });
  assert.equal(q.behind(), 0);
  q.push('a'); q.push('b');
  await wait(50);
  assert.ok(log.length >= 2 && log.every(l => l === 'a no'), log.join());
  assert.ok(q.behind() >= 40 && q.behind() < 2000);
  assert.deepEqual(q.waiting(), ['a', 'b']);
  down = false;
  await wait(40);
  assert.deepEqual(log.filter(l => !/no$/.test(l)), ['a', 'b', 'publish'], 'in their order');
  assert.deepEqual([q.behind(), q.busy(), q.waiting()], [0, false, []]);
  assert.deepEqual(await q.ended(), []);
  const q2 = editQueue(async ev => { if (ev === 'bad') throw new Error('refused'); throw off(); }, async () => {}, { retry: 60000 });
  q2.push('c'); q2.push('bad'); q2.push('d');
  await wait(5);
  assert.deepEqual(await q2.ended(), ['c', 'd'], 'the server is not waited for; what was refused is not of these');
  const q3 = editQueue(async () => false, async () => {}), done = q3.own();   // (a save of the owner's on its way: waited for)
  let over = false;
  q3.ended().then(() => { over = true; });
  await wait(5); assert.equal(over, false);
  done(); await wait(5); assert.equal(over, true);
});

test('#12152 applyEdits: the server not running is not a change refused: the whole of it is for later', async () => {
  const doc = projectDoc(); publishProject(doc, { project: { version: 1, name: 'p', files: [], fileTree: ['a.vhd'] }, files: { 'a.vhd': 'a\n' }, owner: 'Ana' });
  const warned = [], off = async () => { throw Object.assign(new Error('not running'), { offline: true }); };
  const store = { read: async () => ({ json: {}, fileTree: ['a.vhd'] }), write: off, remove: off, saveJson: off, untrust: async () => {} };
  const made = kind => applyEdits(doc, { changes: [{ path: 'a.vhd', kind }] }, store, { warn: w => warned.push(w) });
  await assert.rejects(made('changed'), /not running/);
  assert.equal(docFile(doc, 'a.vhd'), 'a\n');
  doc.getMap('files').delete('a.vhd');
  await assert.rejects(made('deleted'), /not running/);
  assert.deepEqual(warned, []);
});

test('#12152 editQueue: the changes of files\' text that wait together made as one, never across another kind of change; the waiting ones told as they are', async () => {
  const log = [], gates = [];
  const q = editQueue(ev => { log.push(ev.changes.map(c => `${c.kind} ${c.path}`).join(', ')); return new Promise(r => gates.push(r)); }, async () => { log.push('publish'); });
  const turn = () => new Promise(r => setTimeout(r, 5)), text = (...p) => q.push({ changes: p.map(path => ({ path, kind: 'changed' })), project: false });
  text('a'); await turn();   // (begun)
  text('a'); text('b'); text('a', 'c');
  assert.deepEqual(q.waiting().map(e => e.changes.map(c => c.path)), [['a'], ['a', 'b', 'c']]);
  q.push({ changes: [{ path: 'd', kind: 'created' }], project: false });
  text('d'); text('a');
  q.push({ changes: [{ path: 'a', kind: 'changed' }], project: true });
  text('b');
  q.task(async () => { log.push('task'); return false; });
  text('b');
  let over = false;
  q.ended().then(() => { over = true; });
  for (let i = 0; i < 8; i++) { await turn(); assert.equal(over, i === 7, `after ${i}`); gates.shift()?.(false); }
  assert.deepEqual(log, ['changed a', 'changed a, changed b, changed c', 'created d', 'changed d, changed a', 'changed a', 'changed b', 'task', 'changed b']);
  assert.deepEqual([q.busy(), q.waiting()], [false, []]);
});

test('#9489 editQueue.own: a read of the disk that a save of the owner\'s overlaps, begun before it or during it, never published over the document\'s text; read again after it; a save alone reads nothing', async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let disk = 'both', doc = 'both', reads = 0;
  const q = editQueue(async () => false, async (fresh) => { reads++; const seen = disk; await wait(20); if (fresh()) doc = seen; });
  // the read finds the save's older text, the shared one written over it before the read ends: the save begun and ended in it
  let done = q.own();
  disk = 'stale';
  const during = q.again();
  await wait(5);
  assert.equal(reads, 0, 'not read while the save is on its way');
  disk = 'both'; done();
  await during; await q.again();
  assert.deepEqual([disk, doc], ['both', 'both']);
  // begun before the save, ended after it
  disk = 'before';
  const before = q.again();
  await wait(5);
  done = q.own(); disk = doc = 'saved'; done();
  await before;
  assert.equal(doc, 'saved', 'the read of before not published over the save');
  await q.again();
  assert.deepEqual([disk, doc], ['saved', 'saved']);
  // begun before a save still on its way as it ends
  disk = 'other';
  const across = q.again();
  await wait(5);
  done = q.own(); disk = 'stale';
  await across;
  assert.equal(doc, 'saved');
  disk = 'both'; doc = 'both'; done(); done();   // (ended once)
  await wait(40);
  assert.deepEqual([disk, doc], ['both', 'both']);
  // a save alone: nothing to read
  const n = reads;
  q.own()();
  await wait(5);
  assert.equal(reads, n);
  // two saves at once: read after the last
  const a = q.own(), b = q.own();
  q.again(); a(); await wait(5);
  assert.equal(reads, n);
  b(); await wait(30);
  assert.equal(reads, n + 1);
});

test('#9491 publishProject: a file with text of the owner\'s not saved yet keeps the document\'s; the other files published, one deleted from the disk gone', () => {
  const owner = owned();
  const typed = `-- typed by Ana\n${FILES['src/top.vhd']}`;
  putFile(owner, 'src/top.vhd', typed);
  const files = { ...FILES, 'src/new.vhd': '-- written outside\n', 'src/top.ucf': '# changed outside\n' };
  const publish = (f, unsaved) => publishProject(owner, { project: { ...PROJECT, fileTree: Object.keys(f) }, files: f, owner: 'Ana', unsaved });
  publish(files, new Set(['src/top.vhd']));
  assert.equal(docFile(owner, 'src/top.vhd'), typed);
  assert.equal(docFile(owner, 'src/new.vhd'), '-- written outside\n');
  assert.equal(docFile(owner, 'src/top.ucf'), files['src/top.ucf']);
  // one the document does not have yet: the disk's
  publish({ ...files, 'src/more.vhd': '-- more\n' }, new Set(['src/more.vhd']));
  assert.equal(docFile(owner, 'src/more.vhd'), '-- more\n');
  // saved: the disk's again; deleted from the disk: gone, its text not saved the editor's to write again
  publish(files, new Set());
  assert.equal(docFile(owner, 'src/top.vhd'), FILES['src/top.vhd']);
  const { 'src/top.vhd': _, ...rest } = files;
  publish(rest, new Set(['src/top.vhd']));
  assert.equal(docFile(owner, 'src/top.vhd'), null);
});

test('#4480 editQueue: an editor\'s change arriving while the disk is read again (the watcher\'s again()) is not published over: the read not published, the change written, the disk published after it', async () => {
  const { owner, editor } = pair();
  const { d, store } = disk();
  let slow = true;
  const q = editQueue(async ev => { const r = await applyEdits(owner, ev, store); return !!(r.removed.length || r.project || r.undone.length); }, async fresh => {
    const all = { project: { ...structuredClone(d.json), fileTree: Object.keys(d.files) }, files: { ...d.files } };
    if (slow) await new Promise(r => setTimeout(r, 30));   // a loaded machine's read
    if (fresh?.() ?? true) publishProject(owner, { ...all, owner: 'Ana' });
  });
  watchDoc(owner, ev => q.push(ev));
  const read = q.again();   // (the owner's own writes seen by the watcher)
  await new Promise(r => setTimeout(r, 5));
  sourceChange(editor, { action: 'delete', path: 'src/top.vhd' });   // the editor's change, during the read
  slow = false;
  await read;
  await q.again();
  assert.equal(q.busy(), false);
  assert.equal(Object.hasOwn(d.files, 'src/top.vhd'), false, 'the file deleted at the owner\'s');
  assert.equal(d.json.files.some(f => f.path === 'src/top.vhd'), false, 'out of the project');
  assert.equal(docFile(owner, 'src/top.vhd'), null, 'not put back in the document');
  assert.equal(docFile(editor, 'src/top.vhd'), null);
});

test('#5103 an editor\'s description saved as the document has it (Rename\'s, after the file renamed): no change for the owner, its rename kept', async () => {
  const { owner, editor } = pair();
  const seen = [];
  const off = watchDoc(owner, (ev) => seen.push(ev));
  // (the editor's Rename: the file renamed in the document; the owner renames its entry on its side)
  renameFile(editor, 'src/top.vhd', 'src/main.vhd');
  const { d, store } = disk({ json: { ...PROJECT, files: [{ path: 'src/main.vhd', lang: 'vhdl', role: 'design' }] } });
  for (const ev of seen.splice(0)) await applyEdits(owner, ev, store);
  // (then its project's settings saved: the description it read, the document's, the old entry in it)
  const read = docProject(editor).project;
  assert.equal(read.files[0].path, 'src/top.vhd');
  setDescription(editor, { ...read, fileTree: ['src/main.vhd'] });
  assert.deepEqual(seen, [], 'nothing changed for the owner');
  assert.equal([...editor.getMap('project').keys()].some((k) => k.startsWith('edit:')), false, 'no description proposed');
  assert.deepEqual(d.json.files.map((f) => f.path), ['src/main.vhd'], 'the owner\'s rename kept');
  // a description changed is proposed (#5064), the fileTree left out
  setDescription(editor, { ...read, top: 'main', fileTree: ['src/main.vhd'] });
  assert.equal(seen.length, 1);
  assert.equal(JSON.parse(seen[0].description).top, 'main');
  assert.equal(JSON.parse(seen[0].description).fileTree, undefined);
  off();
});

test('#5064 an editor\'s description at the same time as the owner\'s published again: the editor\'s still applied, whichever of the two the shared value keeps', async () => {
  for (const ownerFirst of [true, false]) {
    const owner = owned(), editor = new Y.Doc();
    Y.applyUpdate(editor, Y.encodeStateAsUpdate(owner), 'remote');
    // (both from the same state; then, unseen by the other, the owner publishes its description again and the editor renames)
    const ownerJson = { ...JSON.parse(owner.getMap('project').get('json')), trusted: false, madeBy: 'editor' };
    const before = Y.encodeStateVector(owner);
    owner.getMap('project').set('json', JSON.stringify(ownerJson));
    const ownerUpdate = Y.encodeStateAsUpdate(owner, before);
    const sv = Y.encodeStateVector(editor);
    sourceChange(editor, { action: 'rename', path: 'src/top.vhd', to: 'src/main.vhd' });
    const editorUpdate = Y.encodeStateAsUpdate(editor, sv);
    // (the shared value keeps one of the two: the test makes each win in turn)
    if (!ownerFirst) Y.applyUpdate(editor, ownerUpdate, 'remote');
    const got = nextChange(owner);
    Y.applyUpdate(owner, editorUpdate, 'remote');
    const ev = await got;
    assert.equal(typeof ev.description, 'string', 'the editor\'s own description in the change');
    const { d, store } = disk({ json: ownerJson });
    await applyEdits(owner, ev, store);
    assert.ok(d.json.files.some(f => f.path === 'src/main.vhd') && !d.json.files.some(f => f.path === 'src/top.vhd'), `renamed in the description (${ownerFirst ? 'the owner\'s value first' : 'the editor\'s first'})`);
    assert.deepEqual([d.files['src/main.vhd'] !== undefined, d.files['src/top.vhd'] === undefined], [true, true]);
    assert.deepEqual([d.json.trusted, d.json.madeBy], [false, 'editor'], 'the owner\'s fields kept');
  }
});

// an owner and an editor on a network: what each sends waits until `deliver()`; the owner's client the higher or the lower of
// the two (the shared value keeps the higher's of two writes at the same time)
function apart(ownerWins, { older = false } = {}) {
  const owner = projectDoc(), editor = new Y.Doc();
  owner.clientID = ownerWins ? 9 : 1; editor.clientID = 5;
  const { d, store } = disk({ json: { ...PROJECT, files: [...PROJECT.files, { path: 'src/b.vhd', lang: 'vhdl', role: 'design' }] }, files: { ...FILES, 'src/b.vhd': 'entity b is end;\n' } });
  const publish = () => { publishProject(owner, { project: { ...d.json }, files: d.files, owner: 'Ana' }); if (older) owner.getMap('meta').delete('answers'); };
  publish();
  Y.applyUpdate(editor, Y.encodeStateAsUpdate(owner), 'remote');
  const toOwner = [], toEditor = [];
  editor.on('update', (u, origin) => { if (origin !== 'remote') toOwner.push(u); });
  owner.on('update', (u, origin) => { if (origin !== 'remote') toEditor.push(u); });
  const seen = [];
  watchDoc(owner, ev => seen.push(ev));
  return {
    owner, editor, d, publish,
    heard: () => { for (const u of toEditor.splice(0)) Y.applyUpdate(editor, u, 'remote'); },
    // (the editor's changes received, written; not published again yet)
    take: async () => { for (const u of toOwner.splice(0)) Y.applyUpdate(owner, u, 'remote'); for (const ev of seen.splice(0)) await applyEdits(owner, ev, store); },
    files: () => d.json.files.map(f => f.path),
  };
}

test('#11495 a source an editor takes off and adds again while the owner publishes its older description: the add reaches the owner, whichever of the two the shared value keeps', async () => {
  for (const ownerWins of [true, false]) {
    const t = apart(ownerWins);
    // (the owner's description published again, a field of it changed, as the editor takes the source off)
    t.d.json.simTop = 'tb';
    t.publish();
    sourceChange(t.editor, { action: 'remove', path: 'src/b.vhd' });
    t.heard();
    assert.equal(JSON.parse(t.editor.getMap('project').get('json')).files.length, ownerWins ? 2 : 1, 'the shared value: the higher client\'s');
    assert.deepEqual(docProject(t.editor).project.files.map(f => f.path), ['src/top.vhd'], 'the editor sees its own change');
    await t.take();
    assert.deepEqual(t.files(), ['src/top.vhd'], 'taken off');
    // added again before the owner's publishing of that arrives
    sourceChange(t.editor, { action: 'add', path: 'src/b.vhd' });
    await t.take();
    assert.deepEqual(t.files(), ['src/top.vhd', 'src/b.vhd'], `added again (${ownerWins ? 'the owner\'s' : 'the editor\'s'} value kept)`);
    // the owner's publishing answers it: the shared description again, no proposal left, none made by saving what was read
    t.publish(); t.heard();
    assert.equal([...t.editor.getMap('project').keys()].some(k => k.startsWith('edit:')), false, 'answered');
    assert.deepEqual(docProject(t.editor).project, docProject(t.owner).project);
    setDescription(t.editor, docProject(t.editor).project);
    assert.equal([...t.editor.getMap('project').keys()].some(k => k.startsWith('edit:')), false);
  }
});

test('#11495 an editor\'s next change, before the owner\'s answer to the one before: made on the editor\'s own, which it does not undo', async () => {
  for (const ownerWins of [true, false]) {
    const t = apart(ownerWins);
    t.d.json.simTop = 'tb';
    t.publish();
    sourceChange(t.editor, { action: 'remove', path: 'src/b.vhd' });
    t.heard();
    sourceChange(t.editor, { action: 'add', path: 'src/new.vhd', text: 'entity new is end;\n' });
    await t.take();
    assert.deepEqual(t.files(), ['src/top.vhd', 'src/new.vhd'], ownerWins ? 'the owner\'s value kept' : 'the editor\'s value kept');
  }
});

test('#11495 a description the owner refuses is answered too: the editor sees the owner\'s again; one proposed after the disk was read stays its editor\'s until the next publishing; an owner that answers none (an older Silinx\'s): the shared value', async () => {
  const t = apart(false);
  setDescription(t.editor, { ...docProject(t.editor).project, top: 'other' });
  assert.equal(docProject(t.editor).project.top, 'other');
  for (const u of [Y.encodeStateAsUpdate(t.editor)]) Y.applyUpdate(t.owner, u, 'remote');   // (received, not written)
  t.publish();
  // (a second one on its way as the first is answered)
  setDescription(t.editor, { ...docProject(t.editor).project, top: 'third' });
  t.heard();
  assert.equal(docProject(t.editor).project.top, 'third', 'not answered yet');
  Y.applyUpdate(t.owner, Y.encodeStateAsUpdate(t.editor), 'remote');
  t.publish(); t.heard();
  assert.equal(docProject(t.editor).project.top, 'top', 'the owner\'s');
  const old = apart(true, { older: true });
  old.d.json.simTop = 'tb';
  old.publish();
  sourceChange(old.editor, { action: 'remove', path: 'src/b.vhd' });
  old.heard();
  assert.equal(docProject(old.editor).project.files.length, 2, 'the shared value, as before');
});

test('#11495 a description proposed while the owner reads its disk to publish: that read is not published, the proposal kept until it is written and the disk read after it is', async () => {
  const t = apart(true), reads = [], left = [];
  const proposals = () => [...t.owner.getMap('project').keys()].filter(k => k.startsWith('edit:')).length;
  const store = { read: async () => ({ json: structuredClone(t.d.json), fileTree: Object.keys(t.d.files) }), untrust: async () => {}, saveJson: async j => { t.d.json = structuredClone(j); } };
  const queue = editQueue(async ev => (await applyEdits(t.owner, ev, store)).project, async fresh => {
    const json = structuredClone(t.d.json);   // (read; the publishing waits for the rest of the disk)
    await new Promise(r => reads.push(r));
    const ok = fresh();
    if (ok) publishProject(t.owner, { project: json, files: t.d.files, owner: 'Ana' });
    left.push([ok, proposals()]);
  });
  watchDoc(t.owner, ev => queue.push(ev));
  const until = async fn => { for (let k = 0; !fn(); k++) { assert.ok(k < 500, 'in time'); await new Promise(r => setTimeout(r, 2)); } };
  const send = () => Y.applyUpdate(t.owner, Y.encodeStateAsUpdate(t.editor), 'remote');
  queue.again();
  await until(() => reads.length === 1);
  // (the same editor twice during it: its key's value another)
  sourceChange(t.editor, { action: 'remove', path: 'src/b.vhd' }); send();
  sourceChange(t.editor, { action: 'add', path: 'src/new.vhd', text: 'entity new is end;\n' });
  setDescription(t.editor, { ...docProject(t.editor).project, simTop: 'tb' }); send();
  reads.shift()();
  await until(() => left.length === 1);
  assert.deepEqual(left[0], [false, 1], 'not published, the proposal still there');
  t.heard();
  assert.equal(docProject(t.editor).project.simTop, 'tb', 'the editor\'s own still');
  await until(() => reads.length === 1);
  reads.shift()();
  await until(() => left.length === 2);
  assert.deepEqual(left[1], [true, 0], 'published after both were written, and answered');
  t.heard();
  assert.equal(docProject(t.editor).project.simTop, 'tb');
  assert.ok(!t.files().includes('src/b.vhd'));
});

test('#6240 applyEdits: a new file another spelling of one on the disk is that file: refused where that one is not editable (a generated HDL file, one not shared), else a change of it; a case-only rename keeps it', async () => {
  const { owner, editor } = pair();
  const { d, calls, store } = disk({ files: { ...FILES, 'notes/big.txt': 'x'.repeat(10), 'src/counter.vhd': '-- generated\n' } });
  const generated = new Set(['src/top_fsm.vhd', 'src/counter.vhd']);
  const warned = [];
  const warn = t => warned.push(t);
  // a generated HDL file, a file not shared: undone, the disk's kept, nothing written nor untrusted
  for (const [p, of] of [['src/COUNTER.vhd', 'src/counter.vhd'], ['src/Top_Fsm.vhd', 'src/top_fsm.vhd'], ['notes/BIG.txt', 'notes/big.txt']]) {
    const ev = nextChange(owner);
    createFile(editor, p, '-- mine\n');
    const r = await applyEdits(owner, await ev, store, { warn, generated });
    assert.deepEqual([r.written, r.undone, r.refused], [[], [p], false], p);
    assert.equal(d.files[of], of === 'notes/big.txt' ? 'x'.repeat(10) : '-- generated\n', of);
    assert.equal(d.files[p], undefined);
  }
  assert.deepEqual([calls, d.json.trusted], [[], undefined]);
  // a text file an editor changes: written as the disk spells it, the project untrusted first
  let ev = nextChange(owner);
  createFile(editor, 'src/TOP.vhd', 'entity top is end; -- mine\n');
  let r = await applyEdits(owner, await ev, store, { warn, generated });
  assert.deepEqual([r.written, r.undone, r.refused], [['src/top.vhd'], [], false]);
  assert.equal(d.files['src/top.vhd'], 'entity top is end; -- mine\n');
  assert.equal(d.files['src/TOP.vhd'], undefined);
  assert.deepEqual(calls, [['untrust'], ['write', 'src/top.vhd']]);
  assert.equal(d.json.madeBy, 'editor');
  // (the document as the owner publishes it again: the new spelling gone)
  ev = nextChange(owner);
  deleteFile(editor, 'src/TOP.vhd');
  await applyEdits(owner, await ev, store, { warn, generated });
  // a case-only rename: the file written, its deletion not made
  calls.length = 0;
  ev = nextChange(owner);
  renameFile(editor, 'src/top.vhd', 'src/Top.vhd');
  r = await applyEdits(owner, await ev, store, { warn, generated });
  assert.deepEqual([r.written, r.removed, r.undone, r.refused], [['src/top.vhd'], [], [], false]);
  assert.equal(d.files['src/top.vhd'], FILES['src/top.vhd'], 'the renamed file\'s text, as the owner\'s document has it');
  assert.deepEqual(calls, [['untrust'], ['write', 'src/top.vhd']]);
  assert.deepEqual(warned, []);
});

test('#11389 ownSaves: a file is read while no save of the owner\'s is on its way: after those begun, again when one began during the read; another file\'s not waited for; a save that failed ends too; a save waits for no read', async () => {
  const saves = ownSaves(), log = [], gate = () => { let open; const p = new Promise(r => { open = r; }); return [p, open]; };
  const [first, end1] = gate(), [second, end2] = gate(), [slow, answer] = gate();
  let disk = 'old';
  const save1 = saves.save('a', async () => { disk = 'half'; await first; disk = 'one'; return 1; });
  const read = saves.read('a', async () => { const t = disk; log.push(`read ${t}`); if (log.length === 1) await slow; return t; });
  assert.equal(await saves.read('b', async () => 'other'), 'other');
  await new Promise(r => setTimeout(r, 5));
  assert.deepEqual(log, [], 'not read during the save');
  end1(); assert.equal(await save1, 1);
  await new Promise(r => setTimeout(r, 5));
  assert.deepEqual(log, ['read one']);
  // a second save, begun during the read, which fails, and ends before the read's answer is used
  const save2 = saves.save('a', async () => { disk = 'half'; await second; disk = 'two'; throw new Error('full'); });
  answer(); await new Promise(r => setTimeout(r, 5));
  assert.deepEqual(log, ['read one'], 'waits for the second save');
  end2(); await assert.rejects(save2, /full/);
  assert.equal(await read, 'two');
  assert.deepEqual(log, ['read one', 'read two']);
  await assert.rejects(saves.read('a', async () => { throw new Error('gone'); }), /gone/);
  assert.deepEqual([saves.begun('a'), saves.begun('b')], [2, 0]);   // (#11391)
});

test('#12092 an editor changes only the case of the name of a drawing, or of a generated HDL file: not taken, and the file stays on the owner\'s disk', async () => {
  const M = 'src/m.fsm.json', fsm = JSON.stringify({ version: 1, kind: 'fsm', name: 'm', inputs: [], outputs: [], states: [{ id: 's1', name: 'IDLE', x: 1, y: 1 }], transitions: [], initial: 's1', generatedFile: 'src/m.vhd' }, null, 2);
  for (const [from, to] of [[M, 'src/M.fsm.json'], ['src/m.vhd', 'src/M.vhd']]) {
    const files = { [M]: fsm, 'src/m.vhd': '-- generated\n' }, owner = projectDoc(), editor = new Y.Doc(), { d, calls, store } = disk({ files }), warned = [];
    publishProject(owner, { project: d.json, files, owner: 'Ana', bases: new Map() });
    Y.applyUpdate(editor, Y.encodeStateAsUpdate(owner));
    const ev = nextChange(owner);
    renameFile(editor, from, to);
    Y.applyUpdate(owner, Y.encodeStateAsUpdate(editor, Y.encodeStateVector(owner)), 'remote');
    const r = await applyEdits(owner, await ev, store, { warn: t => warned.push(t), generated: new Set(['src/m.vhd']) });
    assert.deepEqual([r.written, r.removed, r.undone, r.refused], [[], [], [to], false], from);
    assert.deepEqual([d.files, calls, warned], [files, [], []], from);
  }
});
