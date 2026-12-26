// #11078: a stream's read in an operand of ?:, after && or ||, is made only where C evaluates it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cosimulate } from '../core/c-cosim.js';
import { condReads } from '../core/c-cond-read.js';

const top = (body, pragma = 'II=1') => `#include "hls_stream.h"
#include <stdio.h>
void top(hls::stream<int> &p, hls::stream<int> &p2, hls::stream<int> &q) {
  static const int tab[4] = {3, 7, 1, 6};
  for (int i = 0; i < 8; i++) {
#pragma HLS PIPELINE ${pragma}
    ${body}
  }
}
int main() {
  hls::stream<int> a, b, c;
  for (int i = 0; i < 8; i++) { a.write(i); b.write(i * 10); }
  top(a, b, c);
  while (!c.empty()) printf("%d ", c.read());
  while (!b.empty()) printf("%d ", b.read());
  return 0;
}
`;
/** The cycles and the messages of a source, right in both languages. */
function measured(src, opts) {
  const [a, b] = ['vhdl', 'verilog'].map((lang) => {
    const r = cosimulate(src, { file: 't.cpp', lang, top: 'top', maxCycles: 2000, ...opts });
    assert.deepEqual([r.errors, r.pass], [[], true], lang);
    return [r.latency.max, r.gen.diagnostics.map((d) => d.message)];
  });
  assert.deepEqual(a, b);
  return a;
}

const CASES = {
  '?:': 'int v = p.read(); int w = v & 1 ? p2.read() : 0; q.write(v + w);',
  '&&': 'int v = p.read(); int w = 0; if ((v & 1) && p2.read() > 20) w = 1; q.write(v + w);',
  '||': 'int v = p.read(); bool w = !(v & 1) || p2.read() > 20; q.write(v + w);',
  'in a write': 'int v = p.read(); q.write(v & 1 ? p2.read() : v);',
  'its condition a read': 'q.write((p.read() & 1) ? p2.read() : -1);',
  'beside a memory read': 'int v = p.read(); q.write(v & 1 ? tab[v & 3] : p2.read() + tab[i & 3]);',
};
for (const [name, body] of Object.entries(CASES)) test(`#11078 a read in ${name}: pipelined, and not`, () => {
  assert.deepEqual(measured(top(body)), [17, []]);
  assert.deepEqual(measured(top(body, 'off'))[1], []);
});

test('#11078 one in the other, and in C\'s order on one stream', () => {
  assert.deepEqual(measured(top('int v = p.read(); int w = v & 1 ? (v & 2 ? p2.read() + 1 : p2.read()) : 0; q.write(v + w);', 'off'))[1], []);
  assert.deepEqual(measured(top('int v = p.read(); q.write(p2.read() - (v == 1 || v == 5 ? 2 * p2.read() : 0));', 'off').replace('i < 8; i++) {\n#pragma', 'i < 6; i++) {\n#pragma'))[1], []);
});

test('#11078 in a declaration, a return and an if\'s else; an argument with ap_fifo', () => {
  const ret = `#include "hls_stream.h"
#include <stdio.h>
int top(hls::stream<int> &p, int n) {
  int s = n > 0 ? p.read() : 5;
  if (n == 7) s = 1; else if (n > 1 && p.read() > 2) s += 100;
  return n > 2 ? p.read() + s : s;
}
int main() {
  hls::stream<int> a;
  for (int i = 0; i < 12; i++) a.write(i);
  for (int n = 0; n < 5; n++) printf("%d ", top(a, n));
  while (!a.empty()) printf("%d ", a.read());
  return 0;
}
`;
  assert.deepEqual(measured(ret)[1], []);
  const fifo = `int top(int p[4], int n) {
#pragma HLS INTERFACE mode=ap_fifo port=p
  int a = n > 0 ? p[0] : 5;
  return n > 1 && p[1] > 2 ? a + 1 : a;
}
int main() {
  int d[4] = {4, 3, 2, 1};
  return top(d, 0) == 5 && top(d, 1) == 4 && top(d, 2) == 5 ? 0 : 1;
}
`;
  assert.deepEqual(measured(fifo)[1], []);
});

test('#11078 refused with a message: in a loop\'s header, and beside another side effect', () => {
  const said = (src) => cosimulate(src, { file: 't.cpp', lang: 'vhdl', top: 'top' }).gen.diagnostics.map((d) => [d.severity, d.message]);
  assert.deepEqual(said(top('int v = p.read(); int k = 0; while (k < v && p2.read() > 0) k++; q.write(k);')),
    [['warning', 'the number of iterations of this loop is not known: its latency is unknown (#pragma HLS LOOP_TRIPCOUNT max=N in it gives the report a bound)'],
      ['error', "a stream's read that may not run (after && / || / ?:) in a loop's header: read it in the loop's body"]]);
  assert.deepEqual(said(top('int v = p.read(); int w = v++ + (v & 1 ? p2.read() : 0); q.write(v + w);')),
    [['error', "a stream's read that may not run (after && / || / ?:) with another side effect beside it (++, --, an assignment): write them as statements of their own"]]);
});

test('#11078 a body with no such read is left as it is, the same object', () => {
  const read = { kind: 'call', callee: { kind: 'member', e: { kind: 'id', name: 'p' }, name: 'read' }, args: [] };
  const body = { kind: 'block', items: [{ kind: 'expr', e: { kind: 'assign', op: '=', l: { kind: 'id', name: 'v' }, r: { kind: 'cond', c: read, a: { kind: 'id', name: 'a' }, b: { kind: 'id', name: 'b' } } } }] };
  assert.equal(condReads(body, (e) => (e === read ? { kind: 'int' } : null), assert.fail), body);
});
