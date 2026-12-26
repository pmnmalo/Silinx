// Silinx HLS: the accesses of a function's arrays, and one made a stream's (core/c-stream-access.js, #1894, #2455).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkC } from '../core/c-check.js';
import { accesses, asStream } from '../core/c-stream-access.js';

const fnOf = (body) => {
  const c = checkC(`void f(int a[8], int b[8], int k) {\n  ${body}\n}\n`, 'f.cpp', { synthesis: true });
  return c.funcs.get(c.top);
};
const seen = (body) => {
  const { found, bad } = accesses(fnOf(body), new Set(['a', 'b']));
  return { a: found.get('a').map((x) => [x.read, x.loops.length, x.cond]), b: found.get('b').map((x) => [x.read, x.loops.length, x.cond]), bad: [...bad] };
};

test('an array\'s accesses: read or written, in how many loops, under a condition', () => {
  assert.deepEqual(seen('for (int i = 0; i < 8; i++) b[i] = a[i] + k;'), { a: [[true, 1, false]], b: [[false, 1, false]], bad: [] });
  assert.deepEqual(seen('for (int i = 0; i < 8; i++) if (k) b[i] = 1;\n  k = a[a[0]];'), { a: [[true, 0, false], [true, 0, false]], b: [[false, 1, true]], bad: [] });
  assert.deepEqual(seen('k++;'), { a: [], b: [], bad: [] });
});

test('those a stream cannot make: a compound assignment, one inside an expression', () => {
  assert.deepEqual(seen('b[0] += a[0];').bad, ['b']);
  assert.deepEqual(seen('k = (b[1] = a[0]);').bad, ['b']);
});

test('an access made a read() or a write(v), its argument a stream', () => {
  const fn = fnOf('for (int i = 0; i < 8; i++) b[i] = a[i] + k;');
  const { found } = accesses(fn, new Set(['a', 'b'])), of = (n) => fn.params.find((p) => p.name === n);
  const [w] = found.get('b'), [r] = found.get('a');
  asStream(of('a'), r);
  asStream(of('b'), w);
  assert.deepEqual([r.node.kind, r.node.callee.name, r.node.callee.e.name, r.node.args], ['call', 'read', 'a', []]);
  assert.deepEqual([w.stmt.e.kind, w.stmt.e.callee.name, w.stmt.e.args.length, w.stmt.e.args[0].kind], ['call', 'write', 1, 'binary']);
  assert.equal(w.stmt.e.args[0].l, r.node, 'the value written reads the stream');
  assert.deepEqual([of('a').type.kind, of('b').type.name], ['stream', 'hls::stream']);
});
