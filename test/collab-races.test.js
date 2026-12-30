// The random search of live sharing's races (#11945, test/races/search.mjs): the page's own modules (its sharing, its following, its
// editors' binding, its watch of the disk) run for an owner, two editors and a follower in this process, on a clock, a network, a server
// and a disk of the search's, another program writing the owner's files; once all is settled, the same project everywhere, nothing lost
// unsaid, nothing broken. A fixed set of sequences here; more by hand: SILINX_RACES=<how many of each> node --test
// test/collab-races.test.js, or node test/races/run.mjs (one replayed, shrunk to its shortest).
import './races/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { play, sequence } from './races/search.mjs';
import { patched } from './races/pages.mjs';

const COUNT = Number(process.env.SILINX_RACES) || 12;
const told = r => r.faults.map(f => `${f.kind}: ${f.text.slice(0, 300)}`);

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
  ['another program\'s change of a drawing and what the owner draws at once are both kept (#11985)', 'programs', 'p31', [5, 6]],
  ['another program\'s write between a save and its merge with an editor\'s change is kept (#11985)', 'programs', 's109', [1, 2, 3, 5]],
  ['Load from Disk of a drawing is the disk\'s for everyone (#11986)', 'programs', 'p12', [3, 4, 5]],
];
const found = ([, mix, seed, ids]) => play(seed, sequence(seed, { mix }).filter(a => ids.includes(a.id)), { mix });
for (const f of FOUND) test(f[0], async () => { const r = await found(f); assert.equal(r.actions.length, f[3].length); assert.deepEqual(told(r), []); });

test('the search finds a fault: the save of a drawing that took off what it did not have, put back (#11984)', async () => {
  const src = readFileSync(new URL('../web/js/collab-share.js', import.meta.url), 'utf8'), line = 'if ([...s.drawn.keys()].some(d => d.path === path && d._saving)) s.bases.set(path, text); else ';
  assert.ok(src.includes(line));
  patched.set('collab-share.js', src.replace(line, ''));
  try { assert.match(told(await found(FOUND[2])).join('\n'), /^lost: /m); } finally { patched.clear(); }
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
