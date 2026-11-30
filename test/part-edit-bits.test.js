// A part package's bits and test steps edited (#6394 phase 4b, core/part-edit-bits.js): a bit of each kind added at a
// place (its name the next free one, its pins guessed from the part's), the draft passing the check; set, renamed,
// moved (half steps), removed; levels read and written ("A=1 B=0"), a wrong one refused with its reason; steps set,
// added and removed, none left: no "tests".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addBit, setBit, moveBit, removeBit, parseLevels, formatLevels, setTestStep, BIT_KINDS } from '../core/part-edit-bits.js';
import { draftProblems } from '../core/part-edit.js';

// a module drawn only: its supply and ground, an output, seven inputs (a display's segments)
const drawn = () => ({ format: 'silinx-part', version: 1, id: 'mod', name: 'A module', number: 'MOD', footprint: 'PinHeader_1x10_P2.54mm', behaviour: { kind: 'drawn' },
  pins: [{ n: 1, name: 'VCC', dir: 'vcc' }, { n: 2, name: 'GND', dir: 'gnd' }, { n: 3, name: 'OUT', dir: 'out' }, ...'ABCDEFG'.split('').map((c, i) => ({ n: 4 + i, name: c, dir: 'in' }))] });

test('#6394 a bit of each kind added: its name, its pins guessed; the draft passes', () => {
  let d = drawn();
  const names = [];
  for (const [k, kind] of BIT_KINDS.entries()) { const r = addBit(d, kind, [k * 1.3, -1.74]); d = r.draft; names.push(r.name); }
  assert.deepEqual(names, ['led1', 'disp1', 'sw1', 'btn1', 'txt1', 'pot1', 'term1']);
  // (the switch and the button on one pin: the check says so)
  assert.deepEqual(draftProblems(d), [{ severity: 'error', message: 'bit btn1\'s pin OUT is driven by another bit' }]);
  d = setBit(d, 'btn1', { kind: 'button', pin: 'OUT' });
  d = removeBit(d, 'btn1');
  assert.deepEqual(draftProblems(d), []);
  assert.deepEqual(d.bits.map((b) => [b.name, b.at]), [['led1', [0, -1.5]], ['disp1', [1.5, -1.5]], ['sw1', [2.5, -1.5]], ['txt1', [5, -1.5]], ['pot1', [6.5, -1.5]], ['term1', [8, -1.5]]], 'their places in half steps');
  assert.deepEqual(d.bits[0], { kind: 'led', name: 'led1', anode: 'OUT', cathode: 'GND', color: 'red', at: [0, -1.5] });
  assert.deepEqual(d.bits[1].segments, ['A', 'B', 'C', 'D', 'E', 'F', 'G']);
  assert.deepEqual(d.bits[4], { kind: 'pot', name: 'pot1', ends: ['GND', 'VCC'], wiper: 'OUT', ohms: 10000, at: [6.5, -1.5] });
  assert.deepEqual(d.bits[5], { kind: 'serial', name: 'term1', pin: 'A', baud: 9600, rows: 2, cols: 16, at: [8, -1.5] }, 'a serial display: on the first input, 9600 baud, 2 × 16 (#6504)');
  assert.equal(addBit(d, 'led', [0, 0]).name, 'led2', 'the next free name');
  assert.throws(() => addBit(d, 'buzzer', [0, 0]), { message: 'no bit buzzer' });
});

test('#6394 a bit set, renamed, moved, removed; the last removed: no "bits"', () => {
  let d = addBit(drawn(), 'led', [1, -1]).draft;
  d = setBit(d, 'led1', { name: 'pwr', color: 'green' });
  assert.deepEqual([d.bits[0].name, d.bits[0].color], ['pwr', 'green']);
  d = moveBit(d, 'pwr', [2.26, -3.74]);
  assert.deepEqual(d.bits[0].at, [2.5, -3.5]);
  assert.deepEqual(draftProblems(setBit(d, 'pwr', { anode: 'GND' })), [{ severity: 'error', message: 'bit pwr\'s anode and cathode are one pin' }]);
  d = removeBit(d, 'pwr');
  assert.equal('bits' in d, false);
});

test('#6394 the test steps: levels read and written, steps set, added, removed', () => {
  assert.deepEqual(parseLevels('A=1 B=0, sw1=1'), { A: '1', B: '0', sw1: '1' });
  assert.deepEqual(parseLevels('  '), {});
  assert.throws(() => parseLevels('A=2'), { message: '\'A=2\' is not a name=0 or a name=1' });
  assert.throws(() => parseLevels('A'), { message: '\'A\' is not a name=0 or a name=1' });
  assert.equal(formatLevels({ A: '1', B: '0' }), 'A=1 B=0');
  let d = addBit(drawn(), 'switch', [0, -1]).draft;
  d = setTestStep(d, 0, { set: { sw1: '1' }, expect: { OUT: '1' } });
  d = setTestStep(d, 5, { set: { sw1: '0' }, expect: { OUT: '0' } });
  assert.deepEqual(d.tests, [{ set: { sw1: '1' }, expect: { OUT: '1' } }, { set: { sw1: '0' }, expect: { OUT: '0' } }]);
  assert.deepEqual(draftProblems(d), []);
  assert.deepEqual(draftProblems(setTestStep(d, 0, { set: { X: '1' }, expect: {} })), [{ severity: 'error', message: 'test step 1\'s "set" has "X", which is not one of its inputs (A, B, C, D, E, F, G, sw1)' }]);
  d = setTestStep(setTestStep(d, 0, null), 0, null);
  assert.equal('tests' in d, false);
});
