// A part package edited (#6394 phase 4, core/part-edit.js): a new draft passes the check; its identity, footprint,
// pins and table edited, the table's inputs and outputs following the pins (a column kept by name, a new input -, a
// new output 0); its behaviour drawn only and a table again; what Check says of an incomplete draft and of one that
// warns; the places of a footprint's pins as the circuits' (core/part-package.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newDraft, setIdentity, setFootprint, setPin, setBehaviourKind, setRow, setDelay, followPins, draftProblems, draftCounts, pinPlaces, FOOTPRINTS } from '../core/part-edit.js';
import { checkPart } from '../core/part-check.js';

test('#6394 a new draft passes; the footprints offered all pass the reader', () => {
  const d = newDraft('and2');
  assert.deepEqual(draftProblems(d), []);
  assert.equal(checkPart(d).number, 'AND2');
  for (const f of FOOTPRINTS) assert.ok(pinPlaces(f), f);
  assert.equal(pinPlaces('SOIC-8'), null);
  assert.deepEqual(draftCounts(d), { pins: 5, inputs: 2, outputs: 1, rows: 3 });
});

test('#6394 the pins: named, directed, removed; the table follows them by name', () => {
  let d = newDraft('xx');
  d = setPin(d, 3, { name: 'C', dir: 'in' });
  assert.deepEqual(d.behaviour.inputs, ['A', 'B', 'C']);
  assert.deepEqual(d.behaviour.rows, [['11-', '1'], ['0--', '0'], ['-0-', '0']], 'a new input: - in every row');
  d = setPin(d, 1, { name: 'P', dir: 'in' });
  assert.deepEqual(d.behaviour.inputs, ['P', 'B', 'C'], 'renamed: its column kept');
  assert.deepEqual(d.behaviour.rows[0], ['11-', '1']);
  d = setPin(d, 2, null);
  assert.deepEqual(d.behaviour.inputs, ['P', 'C']);
  assert.deepEqual(d.behaviour.rows, [['1-', '1'], ['0-', '0'], ['--', '0']], 'removed: its column dropped');
  d = setPin(d, 6, { name: 'Z', dir: 'out' });
  assert.deepEqual(d.behaviour.outputs, ['Y', 'Z']);
  assert.deepEqual(d.behaviour.rows.map((r) => r[1]), ['10', '00', '00'], 'a new output: 0 in every row');
  assert.deepEqual(draftProblems(d), [{ severity: 'error', message: 'rows 1 and 3 both have 10, with other outputs' }]);
  assert.deepEqual(d.pins.map((p) => p.n), [1, 3, 4, 5, 6, 8], 'in their numbers\' order');
});

test('#6394 the table\'s rows and delay; drawn only and a table again; the footprint (its pins past it dropped)', () => {
  let d = newDraft('xx');
  d = setRow(d, 0, ['1-', '1']);
  assert.deepEqual(draftProblems(d), [{ severity: 'error', message: 'rows 1 and 3 both have 10, with other outputs' }]);
  d = setRow(d, 2, null);
  assert.deepEqual(d.behaviour.rows, [['1-', '1'], ['0-', '0']]);
  assert.deepEqual(draftProblems(d), [{ severity: 'warning', message: 'its table\'s input B is - in every row: no output depends on it' }]);
  d = setRow(d, 9, ['00', '0']);
  assert.equal(d.behaviour.rows.length, 3, 'past its last: added');
  assert.deepEqual(draftProblems(d), [], 'a row that agrees with another: fine');
  assert.deepEqual(draftProblems(setRow(d, 1, ['0-', '1'])), [{ severity: 'error', message: 'rows 2 and 3 both have 00, with other outputs' }]);
  assert.equal(setDelay(d, 25).behaviour.delay, 25);
  const drawn = setBehaviourKind(d, 'drawn');
  assert.deepEqual(drawn.behaviour, { kind: 'drawn' });
  assert.deepEqual(draftProblems(drawn), []);
  const again = setBehaviourKind(drawn, 'table');
  assert.deepEqual(again.behaviour, { kind: 'table', delay: 10, inputs: ['A', 'B'], outputs: ['Y'], rows: [['--', '0']] });
  assert.throws(() => setBehaviourKind(d, 'fsm'), { message: 'no behaviour fsm in the editor yet' });
  const small = setFootprint(d, 'DIP-4_W7.62mm');
  assert.deepEqual(small.pins.map((p) => p.n), [1, 2, 4]);
  assert.deepEqual(small.behaviour.outputs, [], 'its output pin 5 gone: no output');
  assert.deepEqual(draftProblems(small), [{ severity: 'error', message: 'a part with a table has one vcc pin' }], 'its VCC, pin 8, gone too');
  assert.throws(() => setFootprint(d, 'QFN-32'), { message: '\'QFN-32\' is not a DIP nor a pin header' });
});

test('#6394 the identity: set, an empty field removed (but the name and number), a field it has not refused; a warning said', () => {
  let d = setIdentity(newDraft('xx'), { description: 'Two inputs', licence: 'MIT' });
  assert.equal(d.description, 'Two inputs');
  d = setIdentity(d, { description: '' });
  assert.equal('description' in d, false);
  assert.equal(setIdentity(d, { name: '' }).name, '');
  assert.deepEqual(draftProblems(setIdentity(d, { name: '' })), [{ severity: 'error', message: '"name" is not a text of 1 to 60 characters on one line' }]);
  assert.throws(() => setIdentity(d, { onclick: 'x' }), { message: 'no field onclick' });
  const w = setPin(d, 3, { name: 'C', dir: 'in' });
  assert.deepEqual(draftProblems(w), [{ severity: 'warning', message: 'its table\'s input C is - in every row: no output depends on it' }]);
  assert.deepEqual(followPins({ ...d, behaviour: { kind: 'drawn' } }).behaviour, { kind: 'drawn' });
});
