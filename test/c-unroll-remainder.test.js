// Silinx HLS (#2247): #pragma HLS UNROLL factor=N of a loop whose count is no multiple of N: the copies past the last turn do nothing, with no
// exit between them, where that can be; else an exit after each. The results and the latency against the C's, in VHDL and in Verilog.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cosimulate } from '../core/c-cosim.js';
import { unrollBy } from '../core/c-pragma.js';

const OFF = '\n#pragma HLS PIPELINE off';
const src = (head, body, prag, end = 's') => `int f(int a[64], int b[64], int k) {\nint s = 0; int j = 0;\n${head} {\n#pragma HLS UNROLL ${prag}\n${body}\n}\nreturn ${end};\n}
int main() { int a[64], b[64]; for (int i = 0; i < 64; i++) { a[i] = i * 7 - 9; b[i] = 50 - i; } int r = f(a, b, 3) + f(b, a, 5); return r == 77777; }
`;
/** Co-simulated in both languages, the reported latency the measured one -> [cycles, II, the diagnostics]. */
const run = (s, exact = true) => {
  const [r] = ['vhdl', 'verilog'].map((lang) => {
    const c = cosimulate(s, { file: 'a.cpp', top: 'f', lang });
    assert.deepEqual([c.errors, c.mismatches, c.pass], [[], [], true], lang);
    if (exact) assert.equal(c.gen.report.latency.max, c.latency.max, lang); else assert.ok(c.gen.report.latency.max >= c.latency.max, lang);
    return [c.latency.max, c.gen.report.loops[0].ii, c.gen.diagnostics.map((d) => `${d.line} ${d.severity}: ${d.message}`)];
  });
  return r;
};
const up = (n) => `for (int i = 0; i < ${n}; i++)`;
const PORTS = (ii, n) => [`3 warning: this loop is pipelined automatically, as Vitis HLS does (II=1): II=${ii} made (the memory 'a' has two ports, accessed ${n} times an iteration); #pragma HLS PIPELINE off in it turns that off`];

for (const body of ['b[i] = a[i] + 1;', 's += a[i];', 'if (a[i] > 9) b[i] = a[i]; else b[i] = -a[i];']) test(`#2247 a count no multiple of the factor, as fast as the next that is: ${body}`, () => {
  for (const [n, next, factor, ii] of [[30, 32, 4, 2], [29, 32, 4, 2], [31, 32, 2, 1], [30, 32, 8, 4]]) {
    const at = run(src(up(n), body, `factor=${factor}`));
    const whole = run(src(up(next), body, `factor=${factor}`));
    assert.ok(at[0] <= whole[0], `${n} by ${factor}: ${at[0]}, ${whole[0]}`);
    assert.deepEqual(at.slice(1), [ii, factor > 2 ? PORTS(ii, factor) : []]);
  }
});

test('#2247 not pipelined: the copies made together, 26 cycles for 30 iterations by 4', () => {
  assert.deepEqual(run(src(up(30), 'b[i] = a[i] + 1;', `factor=4${OFF}`)), [26, 3, []]);
});

for (const head of ['for (int i = 30; i > 0; i--)', 'for (int i = 29; i >= 0; i--)', 'for (int i = 0; i != 30; i++)', 'for (int i = 2; i < 32; i++)', 'for (int i = 1; i <= 30; i++)', 'for (short i = 0; i < 60; i += 2)', 'for (unsigned char i = 0; i < 30; i++)']) {
  test(`#2247 every way a counter goes: ${head}`, () => assert.deepEqual(run(src(head, 'b[i] = a[i] + k;', 'factor=4')).slice(0, 2), [19, 2]));
}

// (the copies past the end would change what is seen after, or cannot be told by the counter: an exit after each, as before)
for (const [name, head, body, end] of [
  ['a counter read after the loop', 'for (j = 0; j < 30; j++)', 'b[j] = a[j] + 1;', 's + j * 1000'],
  ['a counter that would wrap', 'for (unsigned char i = 225; i < 255; i++)', 'b[i & 63] = a[i & 63] + 1;'],
  ['an unsigned one down to 0', 'for (unsigned i = 30; i > 0; i--)', 'b[i] = a[i] + 1;'],
  ['a break', up(30), 'if (a[i] > 90) break; s += a[i];'],
  ['two writes of a memory', up(30), 'b[i] = a[i]; b[i ^ 1] = k;'],
]) test(`#2247 the results right with an exit kept: ${name}`, () => { run(src(head, body, 'factor=4', end), false); run(src(head, body, `factor=4${OFF}`, end), false); });

test('#2247 unrollBy: the copies after the rest under the counter\'s end, no break', () => {
  const id = (name) => ({ kind: 'id', name }), body = { kind: 'expr', e: id('x') }, loop = { kind: 'for', cond: id('c'), step: id('st'), body: { kind: 'block', items: [body] }, loc: { line: 1 } };
  const past = unrollBy(loop, 4, false, { rest: 2, name: 'i', end: 30, up: true });
  assert.deepEqual(past.body.items.map((x) => x.kind), ['block', 'expr', 'block', 'expr', 'if', 'expr', 'if', 'expr']);
  assert.deepEqual([past.cond.op, past.cond.l.name, past.cond.r.value, past.body.items[4].cond, past.step], ['<', 'i', 30n, past.cond, null]);
  assert.equal(unrollBy(loop, 4, false, { rest: 2, name: 'i', end: -1, up: false }).cond.op, '>');
  assert.deepEqual(unrollBy(loop, 2).body.items.map((x) => x.kind), ['block', 'expr', 'if', 'block', 'expr']);
});
