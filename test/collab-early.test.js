// The edits that come before the whole document (core/collab-early.js, #9154), on their own; in a room:
// test/collab-authors.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { earlyEdits } from '../core/collab-early.js';

const frame = (id, length = 10) => ({ id, length });

test('#9154 earlyEdits: an edit signed by no editor known kept until the whole document, then checked again, in order; past it, or past its bytes, dropped; each connection\'s its own', async () => {
  const editors = new Set(), taken = [];
  const e = earlyEdits({ max: 25, checked: async f => (editors.has(f.id[0]) ? f : null), take: async (c, f, check) => { if (await check(f)) taken.push(`${c.n}:${f.id}`); } });
  const a = { n: 'a' }, b = { n: 'b' };
  await e.edit(a, frame('r1'));
  await e.edit(a, frame('x1'));
  await e.edit(a, frame('r2'));   // (30 bytes: past the 25)
  await e.edit(b, frame('r3'));
  assert.deepEqual(taken, []);
  editors.add('r');
  await e.edit(a, frame('r4'));
  assert.deepEqual(taken, ['a:r4'], 'a known editor\'s at once');
  await e.whole(a);
  assert.deepEqual(taken, ['a:r4', 'a:r1'], 'the kept one; not the unknown editor\'s, nor the one past the bytes');
  editors.add('x');
  await e.whole(a);
  assert.deepEqual(taken, ['a:r4', 'a:r1'], 'not kept again');
  editors.clear();
  await e.edit(a, frame('r5'));
  editors.add('r');
  await e.whole(a);
  assert.deepEqual(taken, ['a:r4', 'a:r1'], 'once the document is here, an unknown editor\'s is dropped');
  await e.whole(b);
  assert.deepEqual(taken, ['a:r4', 'a:r1', 'b:r3']);
});
