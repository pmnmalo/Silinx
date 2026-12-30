// The bench's own Undo steps kept while its document is closed (#11787, web/js/kept-steps.js): given back on the circuit they left alone,
// the file's own texts with them; the steps undone dropped by a new command; dropped by another program's change and with their project;
// their number and size bounded. And when a command was made, kept over its Undo and Redo (web/js/history.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keepSteps, stepsFor, dropSteps, dropUndone } from '../web/js/kept-steps.js';
import { createHistory } from '../web/js/history.js';

const B = 'bench.circ.json';
const steps = (hist, hi = hist.length - 1) => ({ hist, times: hist.map((_, i) => i), hi });
const plain = (s) => s && { hist: s.hist, times: s.times, hi: s.hi };

test('#11787 kept by project, file and circuit; not what the file does not have; nothing for a circuit with no step', () => {
  dropSteps();
  keepSteps('p', B, steps(['a', 'b', 'c'], 1), 'b');
  assert.deepEqual(plain(stepsFor('p', B, 'b')), { hist: ['a', 'b', 'c'], times: [0, 1, 2], hi: 1 });
  assert.deepEqual([stepsFor('p', B, 'c'), stepsFor('q', B, 'b'), stepsFor('p', 'x.circ.json', 'b')], [null, null, null]);
  keepSteps('p', B, steps(['a', 'z']), 'a');   // (z never saved)
  assert.deepEqual([stepsFor('p', B, 'z'), stepsFor('p', B, 'a')], [null, null]);
  keepSteps('p', B, steps(['b']), 'b');   // (closed again on it with no step: the older ones no more)
  assert.equal(stepsFor('p', B, 'b'), null);
});

test('#11787 a command that ended drops the steps undone of the files it wrote, not before; an Undo that takes back the last edit too gives the steps before it', () => {
  dropSteps();
  keepSteps('p', B, steps(['a', 'b', 'c'], 1), 'b');
  keepSteps('p', 'x.circ.json', steps(['a', 'b'], 0), 'a');
  dropUndone('p', ['a.vhd']);
  dropUndone('q', [B]);
  assert.deepEqual(plain(stepsFor('p', B, 'b')), { hist: ['a', 'b', 'c'], times: [0, 1, 2], hi: 1 });
  dropUndone('p', [B, 'a.vhd']);
  assert.deepEqual(plain(stepsFor('p', B, 'b')), { hist: ['a', 'b'], times: [0, 1], hi: 1 });
  assert.ok(stepsFor('p', 'x.circ.json', 'a'));
  dropUndone('p', ['x.circ.json']);
  assert.equal(stepsFor('p', 'x.circ.json', 'a'), null);
  keepSteps('p', B, steps(['a', 'b', 'd']), 'd');
  dropSteps('p', ['x']);
  assert.deepEqual(plain(stepsFor('p', B, 'd')), { hist: ['a', 'b', 'd'], times: [0, 1, 2], hi: 2 });
  dropSteps();
  keepSteps('p', B, steps(['a', 'b', 'd']), 'd');
  assert.equal(stepsFor('p', B, 'b'), null);
  assert.deepEqual(plain(stepsFor('p', B, 'b', { back: true })), { hist: ['a', 'b'], times: [0, 1], hi: 1 });
});

test('#11787 the file\'s own texts kept with their steps, no other', () => {
  dropSteps();
  keepSteps('p', B, { ...steps(['a', 'b']), texts: new Map([['a', 'A '], ['old', 'OLD']]) }, 'b');
  assert.deepEqual([...stepsFor('p', B, 'b').texts], [['a', 'A ']]);
});

test('#11787 dropped: a file another program changed, that alone; all with the project left; the oldest past 20 closings or 16 million characters', () => {
  dropSteps();
  keepSteps('p', B, steps(['a', 'b']), 'b');
  keepSteps('p', 'x.circ.json', steps(['a', 'b']), 'b');
  keepSteps('q', B, steps(['a', 'b']), 'b');
  dropSteps('p', [B]);
  assert.deepEqual([stepsFor('p', B, 'b'), !!stepsFor('p', 'x.circ.json', 'b'), !!stepsFor('q', B, 'b')], [null, true, true]);
  dropSteps();
  assert.equal(stepsFor('q', B, 'b'), null);
  for (let i = 0; i < 21; i++) keepSteps('p', B, steps(['a', `s${i}`]), `s${i}`);
  assert.deepEqual([stepsFor('p', B, 's0'), !!stepsFor('p', B, 's1'), !!stepsFor('p', B, 's20')], [null, true, true]);
  const big = 'x'.repeat(9e6);
  keepSteps('p', B, steps(['a', `${big}1`]), `${big}1`);
  keepSteps('p', B, steps(['a', `${big}2`]), `${big}2`);
  assert.deepEqual([stepsFor('p', B, `${big}1`), !!stepsFor('p', B, `${big}2`)], [null, true]);
  dropSteps();
});

test('#11787 when a command was made: the same after its Undo and its Redo, while they say their own time', async () => {
  const files = { 'a.txt': '1' };
  const api = { readFile: async (_p, f) => files[f], writeFile: async (_p, f, t) => { files[f] = t; }, deleteFile: async (_p, f) => { delete files[f]; },
    project: async () => ({ name: 'p', files: [], fileTree: Object.keys(files) }), saveProject: async () => {} };
  const seen = [], h = createHistory(api, { project: () => 'p', files: () => Object.keys(files), restored: () => { seen.push(h.restoring()); } });
  await h.run('One', () => api.writeFile('p', 'a.txt', '2'));
  const made = h.lastMade();
  assert.ok(made > 0);
  await new Promise((r) => setTimeout(r, 5));
  await h.undo();
  assert.deepEqual([files['a.txt'], h.redoMade(), h.redoAt() > made, h.lastMade()], ['1', made, true, 0]);
  await h.redo();
  assert.deepEqual([files['a.txt'], h.lastMade(), h.lastAt() > made, h.redoMade()], ['2', made, true, 0]);
  assert.deepEqual([seen, h.restoring()], [[true, true], false]);
});

test('#11787 a command undone and passed by a new edit of a file: said for that file until it is made again; a command tells the files it wrote, one that fails with nothing changed none', async () => {
  const files = { 'a.txt': '1' };
  const api = { readFile: async (_p, f) => files[f], writeFile: async (_p, f, t) => { files[f] = t; }, deleteFile: async (_p, f) => { delete files[f]; },
    project: async () => ({ name: 'p', files: [], fileTree: Object.keys(files) }), saveProject: async () => {} };
  const told = [], h = createHistory(api, { project: () => 'p', files: () => Object.keys(files), stepped: (...a) => { told.push(a); } });
  h.pass(B);
  assert.equal(h.passed(B), false);   // (none undone)
  await h.run('One', () => api.writeFile('p', 'a.txt', '2'));
  await assert.rejects(h.run('Two', async () => { throw new Error('no'); }), /^Error: no$/);
  assert.deepEqual(told, [['p', ['a.txt']]]);
  await h.undo();
  assert.equal(h.passed(B), false);
  h.pass(B);
  assert.deepEqual([h.passed(B), h.passed('x.circ.json'), h.canRedo()], [true, false, true]);
  await h.redo();   // (from another document)
  await h.undo();
  assert.deepEqual([files['a.txt'], h.passed(B), told.length], ['1', false, 1]);
});
