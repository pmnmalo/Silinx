// Verilog's signed signals of one bit (`reg signed s`) in a wider expression (#9962): ~, &, |, ^ and ~^ of signed
// operands are signed, whatever the width, and are extended with their sign (IEEE 1364-2005 5.5). Each expression for
// every input against its value worked out here, on the simulator, on the compiled engine (which reads Silinx's synthesis
// Verilog) and in View C Model's C.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { designOf, compiledOf } from './compiled-diff.js';
import { CC, lf, noCC } from './c-helpers.js';
import { Simulator } from '../core/simulator.js';
import { hdlToC } from '../core/hdl-c.js';
import * as V from '../core/values.js';

// a signed bit's value, and a signed of 4 bits'
const B = (x) => (x ? -1 : 0), S4 = (x) => (x > 7 ? x - 16 : x);
// s, q: signed, one bit; u: a bit; c: signed [3:0]
const CASES = [
  ['s & q', (s, q) => B(s & q)], ['s | q', (s, q) => B(s | q)], ['s ^ q', (s, q) => B(s ^ q)], ['s ~^ q', (s, q) => B(1 - (s ^ q))],
  ['~s', (s) => B(1 - s)], ['~(s & q)', (s, q) => B(1 - (s & q))], ['(s & q) + c', (s, q, u, c) => B(s & q) + S4(c)],
  ['~s + c', (s, q, u, c) => ~B(s) + S4(c)], ['(s ^ q) < c', (s, q, u, c) => Number(B(s ^ q) < S4(c))], ["1'sb1 & s", (s) => B(s)],
  ['$signed(u) & q', (s, q, u) => B(u & q)], ['s & (u ? s : q)', (s, q, u) => B(s & (u ? s : q))], ['(s & q) >>> 1', (s, q) => B(s & q)],
  // unsigned with an unsigned operand, in a concatenation, a selected bit, a reduction and a logical operator
  ['s & u', (s, q, u) => s & u], ['~u', (s, q, u) => 255 - u], ['{s & q}', (s, q) => s & q], ['{4{s & q}}', (s, q) => (s & q) * 15],
  ['c[0]', (s, q, u, c) => c & 1], ['&c', (s, q, u, c) => Number(c === 15)], ['!s', (s) => 1 - s], ['s && q', (s, q) => s & q],
  // right before
  ['s | c', (s, q, u, c) => B(s) | S4(c)], ['u ? s : q', (s, q, u) => B(u ? s : q)], ['s + q', (s, q) => B(s) + B(q)], ['-s', (s) => -B(s)],
];
const SOURCE = [{ path: 't.v', lang: 'verilog', text: `module t(input signed s, input signed q, input u, input signed [3:0] c${CASES.map((_, k) => `,\n  output [7:0] y${k}`).join('')});
${CASES.map(([x], k) => `  assign y${k} = ${x};`).join('\n')}
endmodule
` }];
const NAMES = ['s', 'q', 'u', 'c'], INPUTS = Array.from({ length: 128 }, (_, j) => [j & 1, (j >> 1) & 1, (j >> 2) & 1, j >> 3]);
const wrong = (rows) => CASES.flatMap(([x, f], k) => INPUTS.map((v, j) => [rows[j][k], f(...v) & 255, v]).filter(([got, want]) => got !== want).slice(0, 1)
  .map(([got, want, v]) => `${x}: ${got}, not ${want}, for s, q, u, c = ${v.join(', ')}`));

test('#9962 the simulator: the operators of signed bits', () => {
  const d = designOf(SOURCE, 't');
  assert.deepEqual(d.diags.map((x) => x.message), []);
  const s = new Simulator(d, {}), port = new Map(d.top.ports.map((p) => [p.name, p.sig]));
  assert.deepEqual(wrong(INPUTS.map((v, j) => {
    NAMES.forEach((n, i) => s.force(port.get(n), V.fromInt(BigInt(v[i]), port.get(n).t.w, !!port.get(n).t.s)));
    s.run((j + 1) * 1000);
    return CASES.map((_, k) => Number(`0b${V.toBin(port.get(`y${k}`).val)}`));
  })), []);
});

test('#9962 the synthesis Verilog, on the compiled engine', async () => {
  const s = await compiledOf(SOURCE, 't');
  assert.deepEqual(wrong(INPUTS.map((v) => { NAMES.forEach((n, i) => s.set(n, v[i])); s.cycle(1); return CASES.map((_, k) => Number(s.get(`y${k}`))); })), []);
});

test('#9962 View C Model', { skip: noCC }, () => {
  const m = hdlToC(designOf(SOURCE, 't')), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-bit-'));
  try {
    const file = path.join(dir, 'm.c'), exe = path.join(dir, process.platform === 'win32' ? 'm.exe' : 'm');
    const calls = INPUTS.map((v) => `  ${NAMES.map((n, i) => `s.${n} = ${v[i]};`).join(' ')} t_eval(&s);\n${CASES.map((_, k) => `  printf("%u ", (unsigned)s.y${k});`).join('\n')}\n  printf("\\n");`);
    fs.writeFileSync(file, `${m.text}\n#include <stdio.h>\nint main(void) {\n  t_t s; t_init(&s);\n${calls.join('\n')}\n  return 0;\n}\n`);
    execFileSync(CC, ['-std=c99', '-w', '-O0', '-o', exe, file]);
    assert.deepEqual(wrong(lf(execFileSync(exe, { encoding: 'utf8' })).trim().split('\n').map((l) => l.trim().split(' ').map(Number))), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
