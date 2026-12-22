// Silinx HLS, C's types in a constant expression (core/c-const-value.js, #9386) and in ?: (core/c-interp-expr.js, #9387).
// Each function called by a test bench whose output is the compiled C's (the host's cc), then co-simulated in VHDL and
// Verilog, combinational and at 10 ns, with its exact messages; the values also against ones worked out by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { constValue, constAs, setConst, copyConsts } from '../core/c-const-value.js';
import { parseExpression } from '../core/c-parse.js';
import { noCC, againstCC } from './c-helpers.js';

const UINT8 = { w: 8, s: false, ap: false }, BOOL = { w: 1, s: false, bool: true }, INT = { w: 32, s: true, ap: false };
const init = parseExpression;

test('#9386 constValue: the promotions, the conversions and the casts of C; no constant', () => {
  const eq = (text, v) => assert.equal(constValue(init(text)), v, text);
  eq('(unsigned char)300', 44n); eq('(signed char)200 + 1', -55n); eq('-1 > 0u', 1n); eq('-1 / 2u', 2147483647n);
  eq('7u - 8 > 0', 1n); eq('~0u', 4294967295n); eq('1 ? -1 : 0u', 4294967295n); eq('0xFFFFFFFF + 1', 0n);
  eq('100000LL * 100000', 10000000000n); eq('(_Bool)16', 1n); eq('-7 / 2', -3n); eq('-7 % 3', -1n); eq('(int)2.7', 2n);
  eq('(int)(7.0f / 2)', 3n); eq('2.5 > 2', 1n); eq('!0.0', 1n);
  for (const none of ['1 / 0', '1 % 0', '1 << 32', '1 >> -1', 'y + 1', '2.5', '(char)y']) eq(none, null);
});

test('#9386 constAs, setConst: the value in the type of what it starts, the constant in its own in the expressions after', () => {
  assert.equal(constAs(init('16'), BOOL), 1n);
  assert.equal(constAs(init('300'), UINT8), 44n);
  assert.equal(constAs(init('-2.7'), INT), -2n);
  assert.equal(constAs(init('y'), INT), null);
  const consts = new Map(), U8 = { kind: 'int', bits: 8, signed: false }, U32 = { kind: 'int', bits: 32, signed: false };
  assert.equal(setConst(consts, 'N', U8, init('300')), true);
  assert.equal(setConst(consts, 'U', U32, init('1')), true);
  assert.equal(setConst(consts, 'Z', U8, init('y')), false);
  assert.deepEqual([...consts], [['N', 44n], ['U', 1n]]);
  const m = copyConsts(consts);
  for (const c of [consts, m]) assert.equal(constValue(init('-N * U'), c), 4294967252n, 'an unsigned');
  m.set('N', 1n);
  assert.equal(consts.get('N'), 44n);
});

const COMBINATIONAL = [[false, []], [false, []]];

test('#9386 a static\'s, a static array\'s, a ROM\'s and a constant\'s value', { skip: noCC }, () => {
  const starts = (decl, value = 'k') => againstCC(`int f(int a, int b) { static ${decl}; int r = (int)(${value}); k = a; return r + b; }`);
  const made = starts('int k = 5');   // (a register: what a value C's types do not change gives)
  for (const [decl, value] of [['_Bool k = 16'], ['_Bool k = 256'], ['unsigned char k = 300'], ['int k = (unsigned char)300'], ['int k = (signed char)200 + 1'],
    ['int k = (-1 > 0u) + 5'], ['unsigned k = -1 / 2u'], ['int k = -2.7f'], ['float k = 3', 'k * 2'], ['float k = -(5 / 2.0f)', 'k * 2'],
    ['unsigned char t[3] = {300, -1, (signed char)200}; static int k = 0', 't[a % 3] + k']]) assert.deepEqual(starts(decl, value), made, decl);
  assert.deepEqual(againstCC('static const unsigned char N = 300; static const unsigned U = 1;\nint f(int a, int b) { static int k = N + 1, m = (-N / 2 * U) >> 28; int r = k + m; k = a; return r + b; }'), made);
  againstCC('int f(int a, int b) { static const _Bool t[20] = {16, 0, 1, 256, 2}; static const unsigned char u[20] = {300, -1}; return t[a] * 1000 + u[b & 1] + b; }');
});

test('#9386 a case\'s value in the type of its switch; a loop\'s count', { skip: noCC }, () => {
  for (const [on, value] of [['a', '(unsigned char)257'], ['b', '(signed char)255'], ['a', '(-1 > 0u) + 1'], ['(unsigned)b', '-1'], ['b', '4294967295u'], ['(unsigned char)b', '255']]) {
    assert.deepEqual(againstCC(`int f(int a, int b) { switch (${on}) { case ${value}: return 100; case 3: return 200; default: return b; } }`), COMBINATIONAL, `${on}: ${value}`);
  }
  assert.deepEqual(againstCC('int f(int a, int b) { int s = 0; for (int i = 0; i < (unsigned char)259; i++) s += (a ^ i) + b; return s; }')[0], [false, []]);
});

test('#9387 ?: in the common type of both, whatever the expression of the branch not taken', { skip: noCC }, () => {
  for (const other of ['u', 'u + 1', '-u', '~u', 'u << 1', 'h(a)', 'g(a)', '(u > 1)', '(a, u)', '(u = 3)', '(a & 2 ? 1 : u)', 'uc + 1', 't[a & 3]', 'll + u', '1u', "'a'"]) {
    const r = againstCC(`static int g(int x) { return x + 1; }\nstatic unsigned h(int x) { return x; }\nint f(int a, int b) {\n  unsigned u = a; unsigned char uc = b; long long ll = b; short t[4] = {-1, 2, -3, 4};\n  return (int)((a & 1 ? b : ${other}) >> 1) + (int)((a & 1 ? ${other} : b) > 0) + uc + (int)ll + t[0];\n}`);
    assert.deepEqual(r[0], [false, []], other);
  }
});
