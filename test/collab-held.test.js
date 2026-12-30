// An editor's change that builds on another's the owner does not have yet (#11996, core/collab-held.js): kept, asked for, applied in
// its order once what it needs has come; its time and its room; what is refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heldEdits } from '../core/collab-held.js';

const LIMITS = { ask: 10, keep: 100, max: 3, bytes: 10 };
// (each edit its name's bytes; it needs the ones of `needs`)
function owner(needs, limits = LIMITS) {
  const at = { t: 0, has: new Set(), applied: [], asked: 0, refused: 0, timer: null };
  const held = heldEdits({
    apply: e => { if (!(needs[e.editor] ?? []).every(n => at.has.has(n))) return false; at.has.add(e.editor); at.applied.push(e.editor); return true; },
    ask: () => { at.asked++; }, refuse: () => { at.refused++; }, limits, now: () => at.t,
    timer: (fn, ms) => (at.timer = { fn, ms }), clear: () => { at.timer = null; },
  });
  at.tick = () => { const { fn, ms } = at.timer; at.timer = null; at.t += ms; fn(); };
  return { at, held, keep: (n, size = 1) => held.keep({ bytes: new Uint8Array(size), editor: n }) };
}

test('kept until what it needs comes, a chain of them in any order; none left, nothing more asked', () => {
  const { at, held, keep } = owner({ c: ['b'], b: ['a'] });
  assert.ok(keep('c') && keep('b'));
  assert.equal(held.retry(), false);
  assert.equal(held.size(), 2);
  at.tick();
  assert.equal(at.asked, 1);
  at.has.add('a');
  assert.equal(held.retry(), true);
  assert.deepEqual(at.applied, ['b', 'c']);
  assert.deepEqual([held.size(), at.timer, held.retry(), at.refused], [0, null, false, 0]);
});

test('what does not come in time: refused, said once, nothing more asked', () => {
  const { at, held, keep } = owner({ b: ['a'] });
  keep('b');
  for (let i = 0; at.timer; i++) { assert.ok(i < 50); at.tick(); }
  assert.deepEqual([held.size(), at.refused], [0, 1]);
  assert.ok(at.asked >= 4, `${at.asked} asked`);
});

test('no room, in number or in bytes: not kept; room again once some went; closed, none', () => {
  const { at, held, keep } = owner({ a: ['x'], b: ['x'], c: ['x'], d: ['x'], big: ['x'] });
  assert.deepEqual([keep('a', 4), keep('b', 4), keep('big', 4), keep('c'), keep('d')], [true, true, false, true, false]);
  at.has.add('x');
  held.retry();
  assert.equal(keep('big', 10), true);
  held.close();
  assert.deepEqual([held.size(), at.timer], [0, null]);
});
