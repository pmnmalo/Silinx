// A test bench's reference model (#8689, core/refmodel.js): a C function (Silinx HLS's interpreter) or a Python one
// (MicroPython) called once per vector, its outputs the vectors' expected values; its state kept between the calls; a
// latency; checked against the outputs computed here; its refusals and errors, each with its message.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modelExpected } from '../core/refmodel.js';
import { randomVectors } from '../core/testbench-random.js';

const bus = (name, width, dir = 'in', kind = 'slv') => ({ name, dir, width, kind, left: width - 1, right: 0, desc: true, bus: true });
const ins = [bus('op', 2), bus('a', 8), bus('b', 8)], outs = [bus('y', 8, 'out'), bus('s', 12, 'out')];
const { vectors } = randomVectors(ins, { seed: 7, count: 30 });
const n = (b) => parseInt(b, 2);
const bits = (v, w) => (v & ((1 << w) - 1)).toString(2).padStart(w, '0');
// (the reference here: y the ALU's result, s the running sum of a)
const want = (() => { let acc = 0; return vectors.map(v => { const op = n(v.in.op), a = n(v.in.a), b = n(v.in.b); acc += a; return { y: bits([a + b, a - b, a & b, a | b][op], 8), s: bits(acc, 12) }; }); })();
const C = `#include <stdint.h>
static uint16_t acc = 0;
void model(uint8_t op, uint8_t a, uint8_t b, uint8_t *y, uint16_t *s) {
  switch (op) { case 0: *y = a + b; break; case 1: *y = a - b; break; case 2: *y = a & b; break; default: *y = a | b; }
  acc += a; *s = acc;
}
`;
const PY = `acc = 0
def model(t):
    global acc
    a, b = t['a'], t['b']
    acc += a
    return {'Y': [a + b, a - b, a & b, a | b][t['op']], 's': acc}
`;

test('#8689 a C model and a Python one: the expected values, their state kept between the vectors', async () => {
  assert.deepEqual(await modelExpected({ language: 'c', source: C, ins, outs, vectors }), want);
  assert.deepEqual(await modelExpected({ language: 'python', source: PY, ins, outs, vectors }), want);
  // (a second run starts afresh: Python's globals and C's statics)
  assert.deepEqual(await modelExpected({ language: 'python', source: PY, ins, outs, vectors }), want);
  assert.deepEqual(await modelExpected({ language: 'c', source: C, ins, outs, vectors }), want);
});

test('#8689 one output as the C function\'s value; a signed input; a latency', async () => {
  const o = [bus('q', 4, 'out')], i = [bus('d', 4, 'in', 'signed')];
  const v = [{ in: { d: '1111' } }, { in: { d: '0011' } }, { in: { d: '1000' } }];
  const neg = 'int8_t model(int8_t d) { return -d; }';
  assert.deepEqual((await modelExpected({ language: 'c', source: neg, ins: i, outs: o, vectors: v })).map(e => e.q), ['0001', '1101', '1000']);
  assert.deepEqual((await modelExpected({ language: 'python', source: 'def neg(t):\n    return {"q": -t["d"]}\n', fn: 'neg', ins: i, outs: o, vectors: v })).map(e => e.q), ['0001', '1101', '1000']);
  assert.deepEqual((await modelExpected({ language: 'c', source: neg, ins: i, outs: o, vectors: v, latency: 2 })).map(e => e.q), [null, null, '0001']);
});

test('#8689 the model\'s refusals and errors', async () => {
  const err = async (spec) => { try { await modelExpected({ ins, outs, vectors, ...spec }); } catch (e) { return e.message; } return 'no error'; };
  assert.equal(await err({ language: 'c', source: C, fn: 'other' }), "model: no function 'other' defined in the C source");
  assert.equal(await err({ language: 'c', source: 'void model(int q, int *y) { }' }), "model: model's parameter q is no input of the module (op, a, b)");
  assert.equal(await err({ language: 'c', source: 'void model(int a, int *z) { }' }), "model: model's parameter *z is no output of the module (y, s)");
  assert.equal(await err({ language: 'c', source: 'int model(int a, int *y) { return 0; }', outs: [...outs, bus('t', 2, 'out')] }), 'model: model returns a value: it is the output of the module the parameters leave out, and they leave s, t');
  assert.equal(await err({ language: 'c', source: 'void model(int a, int *y) { *y = a +; }' }), "model: model.c:1: an expression expected, not ';'");
  assert.equal(await err({ language: 'python', source: 'def model(t)\n  pass' }), 'model: SyntaxError: invalid syntax');
  assert.equal(await err({ language: 'python', source: 'x = 1\n' }), "model: no function 'model' defined in the Python source");
  assert.equal(await err({ language: 'python', source: 'def model(t):\n    return {"y": 1 // (t["a"] - t["a"])}\n' }), 'model: vector 0: ZeroDivisionError: divide by zero');
  assert.equal(await err({ language: 'python', source: 'def model(t):\n    return 3\n' }), 'model: vector 0: model returned no dict of the outputs');
  assert.equal(await err({ language: 'python', source: 'def model(t):\n    return {"y": 1}\n' }), 'model: vector 0: no value of the output s');
  assert.equal(await err({ language: 'python', source: 'def model(t):\n    return {"y": 1.5, "s": 0}\n' }), 'model: vector 0: the output y is not an integer (1.5)');
  assert.equal(await err({ language: 'c', source: C, latency: 30 }), 'model: the latency must be 0 to 29 cycles');
  assert.equal(await err({ language: 'c', source: C, fn: '1x' }), "model: '1x' is not a function's name");
  assert.equal(await err({ language: 'vhdl', source: '' }), 'model: a model in C or Python (vhdl)');
});
