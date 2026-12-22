// The parts of a text to replace to make it another one (#9374, core/text-spans.js): applied, they give the other text;
// what lies between two changes is in none; no pair of surrogates cut; two large texts with nothing in common, one part.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { textSpans } from '../core/text-spans.js';
import { diffLines } from '../core/text-diff.js';

const applied = (old, text) => textSpans(old, text).reverse().reduce((t, s) => t.slice(0, s.at) + s.ins + t.slice(s.at + s.del), old);

test('#9374 the parts that differ: each on its own, cut to its characters', () => {
  assert.deepEqual(textSpans('a\nb\nc\n', 'a\nb\nc\n'), []);
  assert.deepEqual(textSpans('a\nb\nc\nd\n', 'x\na\nb\nc\nd2\n'), [{ at: 0, del: 0, ins: 'x\n' }, { at: 7, del: 0, ins: '2' }]);
  assert.deepEqual(textSpans('a\nb', 'a\nb\n'), [{ at: 3, del: 0, ins: '\n' }]);
  assert.deepEqual(textSpans('', 'a'), [{ at: 0, del: 0, ins: 'a' }]);
  assert.deepEqual(textSpans('a', ''), [{ at: 0, del: 1, ins: '' }]);
  assert.deepEqual(textSpans('-- 🔴 stop\n', '-- 🟢 stop\n'), [{ at: 3, del: 2, ins: '🟢' }], 'two emoji with the same first half');
});

test('#9374 random texts: the parts applied give the other text, no emoji cut', () => {
  let seed = 7;
  const r = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const some = ['a', 'b', '\n', '\n', '\r\n', '🔴', '🟢', 'é'];
  const text = n => Array.from({ length: r(n) }, () => some[r(some.length)]).join('');
  for (let k = 0; k < 5000; k++) {
    const a = text(40), c = [...a];
    for (let n = r(5); n > 0; n--) c.splice(r(c.length + 1), r(4), ...text(4));
    const b = c.join('');
    assert.equal(applied(a, b), b, JSON.stringify([a, b]));
    for (const s of textSpans(a, b)) assert.ok(s.ins.isWellFormed() && a.slice(0, s.at).isWellFormed() && a.slice(s.at + s.del).isWellFormed(), JSON.stringify([a, b, s]));
  }
});

test('#9374 two large texts with nothing in common: one part, the search ended early', () => {
  const lines = c => Array.from({ length: 20_000 }, (_, i) => `${c}${i}`).join('\n');
  const a = `same\n${lines('a')}`, b = `same\n${lines('b')}`;
  assert.equal(diffLines(a, b, { cells: 1e6 }), null);
  assert.equal(textSpans(a, b).length, 1);
  assert.equal(applied(a, b), b);
  assert.equal(diffLines('a\nb\n', 'a\nc\n', { cells: 1e6 }).length, 3, 'small ones: as with no limit');
});
