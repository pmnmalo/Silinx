// The random search of live sharing's races (#11945, test/races/search.mjs): the page's own modules (its sharing, its following, its
// editors' binding, its watch of the disk) run for an owner, two editors and a follower in this process, on a clock, a network, a server
// and a disk of the search's, another program writing the owner's files; once all is settled, the same project everywhere, nothing lost
// unsaid, nothing broken. A fixed set of sequences here; more by hand: SILINX_RACES=<how many of each> node --test
// test/collab-races.test.js, or node test/races/run.mjs (one replayed, shrunk to its shortest).
import './races/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Run, play, sequence } from './races/search.mjs';
import { moduleOf, patched } from './races/pages.mjs';

const COUNT = Number(process.env.SILINX_RACES) || 12;
const told = r => r.faults.map(f => `${f.kind}: ${f.text.slice(0, 300)}`);

test('a page\'s module is read by its name on every system, Windows included (#12038)', () => {
  for (const at of ['file:///D:/a/Silinx/Silinx/', 'file:///srv/Silinx/', 'file:///opt/My%20files/Silinx/']) assert.equal(moduleOf(`${at}web/js/state-docs.js?page=3`), 'state-docs.js', at);
});

// (the owner is asked about another program's change; two seconds after it, the question still there, an editor deletes or renames the file)
for (const op of ['Delete', 'Rename']) {
  test(`an editor's ${op} while the owner is asked which version to keep: the editors' changes still reach the folder, a tab left open still saves (#12295)`, async () => {
    const path = 'notes.txt', after = ms => new Promise(r => globalThis.setTimeout(r, ms));
    let twice = 0, open = 0, early = 0;
    for (let i = 0; i < 8; i++) {
      const run = new Run(`asked-${op}-${i}`, [], {});
      try {
        await run.start();
        const ana = run.people.get('Ana'), rui = run.people.get('Rui');
        await run.go(() => run.editorOn(ana, path));
        await run.go(null, 5000);
        const tab = () => ana.page.docs().find(d => d.path === path), disk = () => run.world.disk();
        run.file = () => path;
        // (nothing is written while the question is on the screen)
        const write = ana.page.api.writeFile, asking = () => run.world.dialogs.some(d => d.page === 'Ana' && d.open && d.title === 'File Changed on Disk');
        ana.page.api.writeFile = (...a) => { if (a[1] === path && asking()) early++; return write(...a); };
        await run.go(() => Promise.all([
          after(900).then(() => tab().editor.type(0, 0, 'typed ', 'input.type')),
          after(1000).then(async () => run.world.write(path, (await disk())[path].replace('here', 'pulled here'))),
          after(3000).then(() => run[op === 'Delete' ? '_remove' : '_rename']({ id: 5, op, who: 'Rui' }, () => 0.9, rui, () => {})),
        ]), 60000);
        await run.go(null, 90000);
        twice += run.world.dialogs.filter(d => d.page === 'Ana' && d.title === 'File Changed on Disk').length > 1;
        await run.go(() => rui.page.api.writeFile('lab', 'notes/theirs.txt', 'theirs\n'), 5000);
        if (tab()) { open++; tab().editor.type(0, 0, 'later ', 'input.type'); }
        await run.go(null, 40000);
        const files = await disk();
        assert.equal(files['notes/theirs.txt'], 'theirs\n', `${op} ${i}: an editor's new file is not in the folder`);
        if (tab()) assert.match(files[path] ?? '', /later/, `${op} ${i}: the owner's tab does not save`);
        if (op === 'Delete') assert.deepEqual([!!tab(), files[path], files['notes.late.txt']], [false, undefined, 'typed notes\npulled here\nend\n'], `${i}: both changes beside the file deleted (#12001)`);
      } finally { run.world?.close(); }
    }
    assert.equal(early, 0, 'the file written with a question about it unanswered');
    assert.equal(twice, 0, 'asked about the editor\'s deletion or rename too (#12001)');
    assert.ok(op === 'Delete' ? open === 0 : open > 1, `${open} tabs left open`);
  });
}

for (const mix of ['texts', 'drawings', 'programs']) {
  test(`sequences of several people at once: ${mix}`, async () => {
    let overlaps = 0;
    for (let i = 1; i <= COUNT; i++) {
      const r = await play(`p${i}`, null, { mix });
      assert.deepEqual(told(r), [], `node test/races/run.mjs --seed ${mix}:p${i} --shrink\n${r.done.join('\n')}`);
      overlaps += r.overlaps;
    }
    assert.ok(overlaps > COUNT, `${overlaps} real overlaps`);
  });
}

// (each found by the search, shrunk: its actions of the seed's sequence)
const FOUND = [
  ['what an editor types just after opening a file is kept (#11983)', 'texts', 'p8', [10]],
  ['what is drawn just after opening a drawing is kept (#11983)', 'drawings', 'p8', [7]],
  ['the owner\'s save of a drawing keeps what an editor added meanwhile (#11984)', 'drawings', 'p60', [2, 3, 5, 6, 8, 10, 11]],
  ['the owner\'s save over an editor\'s change written a moment before does not put that change twice (#11983)', 'drawings', 'c493', [1, 2, 4, 7]],
  ['another program\'s change of a drawing and what the owner draws at once are both kept (#11985)', 'programs', 'p31', [5, 6]],
  ['another program\'s write between a save and its merge with an editor\'s change is kept (#11985)', 'programs', 's109', [1, 2, 3, 5]],
  ['another program\'s change read by the owner before it is shared, then saved over, is in the shared one (#11985)', 'programs', 'c493', [2, 8]],
  ['another program\'s change of a drawing while an editor\'s is being written is in the owner\'s next save (#11985)', 'programs', 'c450', [1, 4, 5]],
  ['Keep the Editor\'s, its text taken back meanwhile to what it was, is written over the disk\'s (#11985)', 'programs', 'c354', [1, 2, 4]],
  ['Load from Disk of a drawing while an editor\'s change of it is being written: the disk\'s for everyone, and on the disk (#11986)', 'programs', 'c946', [1, 3, 4, 6, 7]],
  ['live sharing goes on when the owner renames a drawing as an editor renames a text (#12004)', 'files', 'c198', [1, 2, 3, 4, 5]],
  ['an editor\'s change that comes before the one it builds on, the owner\'s connection lost between them, is kept (#11996)', 'everything', 's10', [3, 4, 5, 8]],
  ['an editor changes only the case of a drawing\'s name: the drawing stays, with what that editor drew in it (#12092)', 'network', 'c75', [4, 8]],
  ['a page loaded again after its network went with no word comes back in (#11997)', 'network', 's65', [4, 7, 8]],
  ['what an editor typed as the owner\'s page is loaded again is kept (#12008)', 'network', 'c40', [2, 4]],
  ['what an editor drew as the owner\'s page is loaded again is kept (#12008)', 'network', 'c81', [10, 11]],
  ['what the owner typed as its page is loaded again is kept (#12008)', 'network', 'c3', [6, 10]],
  ['an editor\'s rename, and what others typed, as the owner\'s page is loaded again are kept (#12008)', 'network', 'c600', [1, 3, 4, 6, 10, 11]],
  ['an editor\'s page loaded again, and again before it is back, comes back in (#12008)', 'network', 'c465', [2]],
  ['the owner\'s connection lost between a change and its signature keeps nobody out, nor warns (#12011)', 'network', 'c282', [1, 2, 4, 8]],
  ['what an editor types as the owner\'s page is loaded again twice is kept (#12008)', 'away', 'c1', [1, 3]],
  ['a drawing\'s HDL is made of what the owner drew before its page was loaded again, an editor renaming it meanwhile (#12008)', 'network', 'c138', [2, 3, 8]],
  ['a drawing\'s HDL is made of the change put in it as it is renamed (#12001)', 'network', 'c48', [1, 2, 4]],
  ['what is typed in a document just opened is kept when the page is loaded again at once (#12009)', 'network', 'c679', [3, 4]],
  ['an editor\'s change of a drawing that a save of the owner\'s wrote leaves the project untrusted', 'trust', 'c917', [1, 3]],
  ['the owner\'s version of a deleted file, with an editor\'s change in it, kept: the project untrusted', 'everything', 'c121', [1, 3]],
  ['two settings of the project set at once by two people are both kept (#11999)', 'files', 's2', [1, 3, 4]],
  ['an editor renames a text the owner is typing in: what was typed is in the renamed one (#12001)', 'network', 's33', [2, 3]],
  ['an editor renames a drawing the owner is drawing in: what was drawn is in the renamed one (#12001)', 'files', 's54', [1, 6]],
  ['an editor types, then renames the file, its connection lost, as the owner types in it: both in the renamed one (#12001)', 'network', 'c21', [1, 2, 5, 8]],
  ['what the owner types in a file an editor deleted, that editor\'s connection back since, is kept beside it (#12001)', 'everything', 'c189', [1, 2, 3, 4, 5, 6, 7, 9]],
  ['an editor\'s change of a drawing just written is no other program\'s when that editor renames it (#12001)', 'files', 'c286', [1, 2, 3, 7, 8, 9, 10]],
  ['a file the owner deletes as an editor renames it: what the owner still types in it is in the renamed one, its document closed (#12001)', 'files', 'c289', [1, 2, 5, 6]],
  ['another program\'s change of a drawing an editor renames as it is being written is in the renamed one (#12001)', 'everything', 'c47', [3, 6, 7, 8]],
  ['another program\'s change of a drawing changed since an editor renamed it is in the renamed one (#12001)', 'everything', 'c47', [1, 3, 4, 7, 8]],
  ['an editor\'s change of a drawing, their rename of it refused for another program\'s write, is in its file (#12284)', 'everything', 'c47', [1, 3, 6, 7, 8]],
  ['what the owner draws in a drawing opened just after an editor renamed it is in the renamed one (#12285)', 'everything', 'c123', [1, 2, 3]],
  ['an editor renames a drawing\'s HDL, then the drawing: it names its HDL (#12001)', 'files', 'c166', [2, 7]],
  ['two people make a new file of one name at once: both are there, one beside the other (#12139)', 'files', 'c75', [9, 10]],
  ['a new file of a name the owner has just taken is beside the owner\'s (#12139)', 'files', 'c75', [8, 9, 10]],
  ['a drawing the owner saves before its editor is live keeps what an editor added (#11984)', 'files', 's36', [1, 2, 3, 4, 5]],
  ['Load from Disk of a drawing is the disk\'s for everyone (#11986)', 'programs', 'p12', [3, 4, 5]],
];
const found = ([, mix, seed, ids]) => play(seed, sequence(seed, { mix }).filter(a => ids.includes(a.id)), { mix });
for (const f of FOUND) test(f[0], async () => { const r = await found(f); assert.equal(r.actions.length, f[3].length); assert.deepEqual(told(r), []); });

test('the search finds a fault: the save of a drawing that took off what it did not have, put back (#11984)', async () => {
  const src = readFileSync(new URL('../web/js/collab-share.js', import.meta.url), 'utf8'), line = 'if (b) { b.flush(); s.bases.set(path, text); } else ';
  assert.ok(src.includes(line));
  patched.set('collab-share.js', src.replace(line, ''));
  try { assert.match(told(await found(FOUND[2])).join('\n'), /^lost: /m); } finally { patched.clear(); }
});

test('the owner and an editor rename one file, the owner typing in it until it closes: two files, and nothing of it lost (#12001)', async () => {
  assert.doesNotMatch(told(await found(['', 'files', 'c49', [1, 2, 3, 4, 5, 6, 7, 8, 9]])).join('\n'), /^(lost|unsaid): /m);
  assert.doesNotMatch(told(await found(['', 'files', 'c194', [1, 6, 12]])).join('\n'), /^(lost|unsaid): /m);   // (a drawing, drawn in after)
});

test('an editor bound again after a while: only what was typed in it since its file was last read is put into the shared text, never what the others wrote, nor what they took off (#11983)', async () => {
  const { EditorState } = await import('@codemirror/state'), { EditorView } = await import('@codemirror/view');
  const Y = await import('yjs'), { keepBound } = await import('../web/js/collab-bind.js');
  for (const typed of ['', 'mine ']) {
    const doc = new Y.Doc(), files = doc.getMap('files'), yt = new Y.Text();
    files.set('n.txt', yt); yt.insert(0, 'notes\nend\n');
    const view = new EditorView({ state: EditorState.create({ doc: 'notes\nend\n' }) });
    let clean = view.state.doc.toString(), editable = true;
    const value = () => view.state.doc.toString(), set = t => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: t } });
    const d = { path: 'n.txt', editor: { view, getValue: value, cleanText: () => clean, isClean: () => clean === value(), markClean: () => { clean = value(); } } };
    const bound = new Map(), look = () => keepBound(bound, [d], files, () => editable);
    look();
    view.dispatch({ changes: { from: 0, insert: 'first ' } });
    assert.equal(yt.toString(), 'first notes\nend\n');
    editable = false; look();
    // (not bound: the others' text read into it, then changed again before it is bound)
    yt.insert(0, 'one two '); yt.insert(yt.length, 'last\n');
    set(yt.toString()); clean = value();
    yt.delete(0, 4); yt.insert(4, 'three ');
    if (typed) view.dispatch({ changes: { from: value().indexOf('end'), insert: typed } });
    editable = true; look();
    assert.equal(yt.toString(), `two three first notes\n${typed}end\nlast\n`);
    assert.equal(value(), yt.toString());
  }
});

for (const early of [400, 240, 80, -400]) test(`a drawing the owner opens ${Math.abs(early)} ms ${early > 0 ? 'before' : 'after'} the search's moment, an editor having renamed it: one file, what the owner draws in it, its tab closed (#12285)`, async () => {
  const actions = sequence('c123', { mix: 'everything' }).filter(a => [1, 2, 3].includes(a.id)).map(a => (a.id === 3 ? { ...a, t: a.t - early } : a));
  const run = new Run('c123', actions, { mix: 'everything' });
  try {
    await run.play();
    await run.check();
    assert.deepEqual(told(run.world), [], run.done.join('\n'));
    const disk = await run.world.disk(), drawings = Object.keys(disk).filter(f => f.endsWith('.fsm.json'));
    assert.deepEqual([drawings, JSON.parse(disk[drawings[0]]).transitions.length], [['src/m_2.fsm.json'], 4]);
  } finally { run.world.close(); }
});

test('what the owner types or draws as an editor\'s rename or deletion of the file reaches them, at any moment of it, is in the renamed file or kept beside it, once (#12287)', async () => {
  for (const how of ['rename', 'deletion']) for (const kind of ['text', 'drawing']) for (const gap of how === 'rename' ? [-200, 100, 300, 500, 700, 900, 1500] : [15, 80]) {
    const run = new Run(`own${how}${kind}${gap}`, [], {}), at = `${how}, ${kind}, ${gap} ms after`;
    const A = kind === 'text' ? 'notes.txt' : 'src/m.fsm.json', B = how === 'deletion' ? (kind === 'text' ? 'notes.late.txt' : 'src/m.late.fsm.json') : kind === 'text' ? 'third.txt' : 'src/third.fsm.json';
    try {
      await run.start();
      const ana = run.people.get('Ana').page, rui = run.people.get('Rui').page;
      const on = async page => (await run.go(() => run.editorOn({ page }, A)), page.docs().find(d => d.path === A));
      const mine = await on(ana), theirs = await on(rui);
      await run.go(null, 2500);
      const change = (page, d, mark, n) => {
        if (kind === 'text') { d.editor.type(6, 6, `${mark} `); return; }
        const ed = page.m['collab-editor'].editorOf(d), m = ed.current();
        m.states[n].name = mark;
        ed.commit(m);
      };
      const own = () => change(ana, mine, 'OWNERKEY', 0);
      if (gap < 0) { own(); await run.go(null, -gap); }
      if (how === 'rename') change(rui, theirs, 'RUIKEY', 1);
      const renamed = how === 'rename' ? rui.api.renameFile('lab', A, B) : rui.api.deleteFile('lab', A);
      // (a deletion's moments: from the one it reaches the owner's page)
      for (let k = 0; how === 'deletion' && k < 2000 && ana.doc().getMap('files').has(A); k++) await run.go(null, 2);
      if (gap >= 0) { await run.go(null, gap); own(); }
      await run.go(() => renamed);
      await run.go(null, 20000);
      const disk = await run.world.disk();
      assert.deepEqual([A in disk, B in disk], [false, true], at);
      // (a drawing's, both of one thing: kept beside it, and said)
      const has = w => Object.keys(disk).filter(f => /^(notes|third|src\/(m|third))\.(late\.)?(txt|fsm\.json)$/.test(f) && disk[f].includes(w));
      for (const w of how === 'rename' ? ['OWNERKEY', 'RUIKEY'] : ['OWNERKEY']) {
        const where = has(w), late = 'src/m.late.fsm.json';
        assert.ok(where.includes(B) || (kind === 'drawing' && where.includes(late) && ana.said.some(l => l.text.includes(`kept in ${late}`))), `${w}, ${at}: in ${where.join(', ') || 'no file'}`);
        if (kind === 'text') assert.equal(disk[B].split(w).length, 2, `${w}, ${at}: once`);
      }
      assert.deepEqual(run.world.faults, [], at);
    } finally { run.world.close(); }
  }
});

test('a file an editor renamed and the owner deleted, written again by another program and opened at once: what the owner types in it is saved, and no tab is left without its save (#12285)', async () => {
  const r = await play('c131', sequence('c131', { mix: 'everything' }).filter(a => [1, 2, 6, 9, 10, 11].includes(a.id)), { mix: 'everything' });
  assert.deepEqual(r.faults, [], told(r).join('\n'));
});

const TWO = (from, a, b) => `WARNING: ${from} was renamed by two people at once and is two files now: ${a} and ${b}. Delete the one that is not wanted: an HDL module in both is in the project twice.`;
const twoFiles = (r, who) => r.said[who].map(l => l.text).filter(t => t.includes('renamed by two people'));
test('a file the owner and an editor rename at once is two files, and everyone is told once, with both names (#12286)', async () => {
  const r = await play('c75', sequence('c75', { mix: 'everything' }).filter(a => [3, 6, 7, 9, 10].includes(a.id)), { mix: 'everything' });
  assert.deepEqual([...new Set(r.faults.map(f => f.kind))], ['twice'], told(r).join('\n'));
  for (const who of ['Ana', 'Rui', 'Lia']) assert.deepEqual(twoFiles(r, who), [TWO('notes.txt', 'notes_9.txt', 'other/notes.txt')], who);
});

test('a name the owner changed, used again by an editor for a new file, then renamed: nobody is told of two files (#12286)', async () => {
  const run = new Run('again', [], {}), P = 'lab';
  try {
    await run.start();
    const ana = run.people.get('Ana').page, rui = run.people.get('Rui').page, files = async () => Object.keys(await run.world.disk()).filter(f => /^(notes|other|third)/.test(f)).sort();
    const shared = () => [...ana.doc().getMap('files').keys()].filter(f => /^(notes|other|third)/.test(f)).sort();
    await run.go(() => ana.api.renameFile(P, 'notes.txt', 'other.txt'), 20000);
    await run.go(null, 8000);
    await run.go(() => rui.api.writeFile(P, 'notes.txt', 'new\n'), 20000);
    await run.go(null, 8000);
    assert.deepEqual([await files(), shared()], [['notes.txt', 'other.txt'], ['notes.txt', 'other.txt']]);
    await run.go(() => rui.api.renameFile(P, 'notes.txt', 'third.txt'), 20000);
    await run.go(null, 8000);
    assert.deepEqual(await files(), ['other.txt', 'third.txt']);
    for (const p of [ana, rui]) assert.deepEqual(p.said.filter(l => l.text.includes('renamed by two people')), []);
    assert.deepEqual(run.world.faults, []);
  } finally { run.world.close(); }
});

test('what an editor types just before renaming a file the owner has just renamed is in the file of theirs, the owner\'s open editor closing since (#12287)', async () => {
  const r = await play('c62', sequence('c62', { mix: 'files' }).filter(a => [1, 2, 3, 4, 5, 9, 10, 11].includes(a.id)), { mix: 'files' });
  // (two files, each with the whole text, #12286)
  assert.deepEqual([...new Set(r.faults.map(f => f.kind))], ['twice'], told(r).join('\n'));
  assert.deepEqual(r.faults.filter(f => !/notes_2\.txt, notes_11\.txt$/.test(f.text)), []);
  for (const who of ['Ana', 'Rui']) assert.deepEqual(twoFiles(r, who), [TWO('notes.txt', 'notes_2.txt', 'notes_11.txt')]);
});

test('a drawing given to its editor and saved goes to the others, and what they added since stays (#11984)', async () => {
  const Y = await import('yjs'), { keepDrawingsBound } = await import('../web/js/collab-drawing.js');
  const { putDrawing, drawingModel } = await import('../core/collab-model.js');
  const { normalizeFsm } = await import('../core/fsm.js');
  const path = 'm.fsm.json', state = (id, x) => ({ id, name: id.toUpperCase(), x, y: 40, outputs: {} });
  const file = normalizeFsm({ name: 'm', states: [state('s0', 40), state('s1', 90)], transitions: [], initial: 's0' });
  const doc = new Y.Doc();
  putDrawing(doc, path, file);
  let M = structuredClone(file), busy = false;
  const ed = { getModel: () => structuredClone(M), getDoc: () => structuredClone(M), applyModel: m => { M = structuredClone(m); }, setShared() {}, busy: () => busy, canUndo: () => false };
  const d = { path, kind: 'fsm', fsmEditor: ed, had: JSON.stringify(file) }, bound = new Map();
  keepDrawingsBound(bound, [d], doc, () => true, { mine: true });
  assert.equal(bound.size, 1);
  const at = id => drawingModel(doc, path).model.states.find(s => s.id === id)?.x;
  // (another's, not shown yet as the owner is dragging; the owner's, given and not said)
  busy = true;
  putDrawing(doc, path, { ...file, states: [...file.states, state('s2', 300)] }, { base: file });
  M.states[1].x = 130;
  bound.get(d).flush();
  assert.deepEqual([at('s1'), at('s2')], [90, 300]);   // (not in the middle of a drag)
  busy = false;
  bound.get(d).flush();
  assert.deepEqual([at('s0'), at('s1'), at('s2'), M.states.length], [40, 130, 300, 3]);
  const before = Y.encodeStateVector(doc);
  bound.get(d).flush();
  assert.deepEqual(Y.encodeStateVector(doc), before);   // (nothing more to say)
  bound.get(d).unbind();
});
