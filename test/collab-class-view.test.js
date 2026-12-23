// A class followed, as its page shows it (#9238, core/collab-class-view.js): the rows' orders, the run shown, the times
// and the activities in words, the counts, and their Portuguese.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLASS_ORDERS, CLASS_STATES, classOrder, classCounts, runShown, ago, didText } from '../core/collab-class-view.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t } = await import('../web/js/i18n.js');

const row = (label, o = {}) => ({ id: label, label, state: 'following', at: null, runs: {}, ...o });
const names = (rows, by) => classOrder(rows, by).map(r => r.label);

test('needs a look: a failed run, a student not followed, then the longest without a change; the names as numbers', () => {
  const rows = [row('Group 10', { at: 50 }), row('Group 2', { at: 90 }), row('Group 3'), row('Group 4', { state: 'ended', runs: { synth: 'err' } }), row('Group 5', { at: 99, runs: { synth: 'err' } }),
    row('Group 6', { state: 'failed' }), row('Group 7', { state: 'lost' }), row('Group 8', { state: 'reconnecting', at: 10 })];
  assert.deepEqual(names(rows, 'look'), ['Group 5', 'Group 4', 'Group 6', 'Group 7', 'Group 3', 'Group 8', 'Group 10', 'Group 2']);
  assert.deepEqual(names(rows, 'name').slice(0, 2).concat(names(rows, 'name').at(-1)), ['Group 2', 'Group 3', 'Group 10']);
  assert.deepEqual(names(rows, 'activity').slice(0, 4), ['Group 5', 'Group 2', 'Group 10', 'Group 8']);
  assert.deepEqual(names(rows, 'nothing'), names(rows, 'look'), 'an unknown order: the default');
  assert.equal(rows[0].label, 'Group 10', 'the rows given are left as they are');
  assert.deepEqual(classOrder([]), []);
});

test('the run shown: the one running, else the one that failed, else the furthest', () => {
  assert.equal(runShown({}), null);
  assert.equal(runShown(), null);
  assert.deepEqual(runShown({ synth: 'ok', par: 'warn', map: 'ok' }), { id: 'par', mark: 'warn', label: 'Place & Route' });
  assert.deepEqual(runShown({ synth: 'err', bitgen: 'ok' }), { id: 'synth', mark: 'err', label: 'Synthesize' });
  assert.deepEqual(runShown({ synth: 'running', translate: 'err' }), { id: 'synth', mark: 'running', label: 'Synthesize' });
  assert.equal(runShown({ synth: 'stale' }), null);
  // (a student's marks are untrusted: a process that is none of the flow's, by its id)
  assert.deepEqual(runShown({ constructor: 'ok' }), { id: 'constructor', mark: 'ok', label: null });
});

test('how long ago, and what was done', () => {
  assert.deepEqual([null, undefined, 100_000, 95_001, 95_000, 41_000, 40_000].map(at => ago(at, 100_000)), ['', '', 'just now', 'just now', '5 s ago', '59 s ago', '1 min ago']);
  assert.equal(ago(0, 3_600_000), '1 h ago');
  assert.equal(ago(200, 100), 'just now', 'a clock set back');
  assert.deepEqual([null, { kind: 'edit', path: 'src/top.vhd' }, { kind: 'edit', path: null }, { kind: 'runs' }, { kind: 'view' }].map(didText),
    ['', 'Edited src/top.vhd', 'Edited the project', 'Ran a process', 'Moved to another place']);
});

test('the counts, the empty ones left out', () => {
  assert.deepEqual(classCounts([]), ['0 student(s)']);
  assert.deepEqual(classCounts(['following', 'following', 'lost', 'joining', 'away', 'ended', 'failed'].map((state, i) => row(`${i}`, { state }))),
    ['7 student(s)', '2 connected', '2 connecting', '1 away', '1 not shared', '1 failed']);
});

test('in Portuguese: every order, state, time, activity and count', () => {
  const said = [...Object.values(CLASS_ORDERS), ...Object.entries(CLASS_STATES).filter(([s]) => s !== 'following').map(([, w]) => w), 'just now', '5 s ago', '2 min ago', '1 h ago', 'Edited top.vhd', 'Edited the project', 'Ran a process', 'Moved to another place',
    '3 student(s)', '2 connected', '2 connecting', '1 away', '1 not shared', '1 failed', '2 + you', ...['synth', 'translate', 'map', 'par', 'impl', 'bitgen'].map(id => runShown({ [id]: 'ok' }).label)];
  assert.deepEqual(said.filter(x => t(x) === x), []);
  assert.deepEqual(['2 + you', '5 s ago', '1 not shared', 'Edited top.vhd'].map(t), ['2 + você', 'há 5 s', '1 sem partilha', 'Alterou top.vhd']);
});
