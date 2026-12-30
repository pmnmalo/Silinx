// A text's changes to another by whole lines (#11868, core/text-diff.js lineChanges), as an editor takes them: applied, they give the other
// text; only the lines that differ are in them. And what a command wrote in a source being typed in, merged with the typed text and put
// into the editor's by these changes: the typed lines in none of them (core/text-merge.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lineChanges } from '../core/text-diff.js';
import { mergeText } from '../core/text-merge.js';

const apply = (text, changes) => [...changes].reverse().reduce((t, c) => t.slice(0, c.from) + c.insert + t.slice(c.to), text);

test('#11868 the changes of a line replaced, added, taken off; none when the texts are the same', () => {
  assert.deepEqual(lineChanges('a\nb\nc\n', 'a\nB\nc\n'), [{ from: 2, to: 4, insert: 'B\n' }]);
  assert.deepEqual(lineChanges('a\nb\n', 'x\na\nb\n'), [{ from: 0, to: 0, insert: 'x\n' }]);
  assert.deepEqual(lineChanges('a\nb\nc\n', 'a\nc\n'), [{ from: 2, to: 4, insert: '' }]);
  assert.deepEqual([lineChanges('a\nb\n', 'a\nb\n'), lineChanges('', '')], [[], []]);
});

test('#11868 a last line whose newline alone changes; an empty text on either side', () => {
  for (const [a, b] of [['a\nb', 'a\nb\n'], ['a\nb\n', 'a\nb'], ['', 'a\n'], ['a\n', ''], ['a', 'a\nb\n'], ['\n', '\n\n'], ['a\n\n', 'a\n']]) assert.equal(apply(a, lineChanges(a, b)), b, JSON.stringify([a, b]));
});

test('#11868 applied, they give the other text: 2000 pairs of texts of few lines, many alike', () => {
  let seed = 11868;
  const rnd = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
  const text = () => Array.from({ length: rnd(9) }, () => ['a', 'b', '', 'end;'][rnd(4)]).join('\n') + (rnd(3) ? '\n' : '');
  for (let i = 0; i < 2000; i++) { const a = text(), b = text(), c = lineChanges(a, b); assert.equal(apply(a, c), b, JSON.stringify([a, b, c])); }
});

test('#11868 a command\'s lines put into the text being typed: the typed line in no change', () => {
  const base = 'module m;\n  debounce d1();\n\n  wire w;\nendmodule\n', theirs = base.replace('debounce', 'debounce_b'), mine = base.replace('wire w;', 'wire w, v;');
  const merged = mergeText(base, mine, theirs).text, changes = lineChanges(mine, merged);
  assert.equal(merged, base.replace('debounce', 'debounce_b').replace('wire w;', 'wire w, v;'));
  assert.deepEqual(changes, [{ from: 10, to: 27, insert: '  debounce_b d1();\n' }]);
  assert.equal(mergeText(base, base.replace('debounce', 'filter'), theirs).text, null);   // (the same line: asked)
});
