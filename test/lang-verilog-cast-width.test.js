// SystemVerilog's casts, 4'(a + b), my_t'(a + b), int'(a + b): the expression is computed as wide as the cast when that is wider, as
// one assigned to a variable of that type, its carry kept (#11165, IEEE 1800-2017 6.24.1). The values are Icarus Verilog 13.0's and Verilator's.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { designOf, compiledOf } from './compiled-diff.js';
import { CC, lf, noCC } from './c-helpers.js';
import { outW } from './lang-util.js';
import { Simulator } from '../core/simulator.js';
import { hdlToC } from '../core/hdl-c.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import * as V from '../core/values.js';

test('#11165 casts to an enum, a typedef, a structure, a packed array, a size and the integer types, of signals and constants', () => {
  assert.deepEqual(outW(`module tb; typedef enum logic [3:0] {A=1,B=9} en_t; typedef logic [3:0] n_t; typedef struct packed {logic [2:0] h, l;} st_t; typedef logic [1:0][3:0] pk_t;
  parameter p = 3'd4, q = 3'd5; logic [2:0] a, b; logic signed [2:0] m; en_t e; logic [7:0] w; logic [3:0] u; real r; st_t s;
  initial begin a = 4; b = 5; m = -3; w = 200; u = 9; r = 2.6; #1
  e = en_t'(a+b); $display("%0d %0d %0d %0d", e, n_t'(a+b), 4'(a+b), int'(a+b));
  $display("%0d %0d %0d", byte'(m+m), 5'(-a), n_t'(~a));
  $display("%0d %0d %0d %0d", 6'(p*q), 6'(a*b), 6'(a<<2), 6'(1 ? a+b : a)); s = st_t'(a*b); $display("%0d %b %b %h", s, s.h, s.l, pk_t'(a+b));
  $display("%0d %0d %0d", signed'(a+b), unsigned'(m+m), signed'(m)); $display("%0d %0d %0d", 3'(w+w), 8'(w+w), 4'(u+u)); $display("%0d %0d", 8'(m), 8'(4'(m+m)));
  $display("%0d %0d %0d", int'(r), 4'(a+b)+1'b1, {4'(a+b), 1'b1}); $display("%0d %0d %0d", 4'(a+b)>>1, (4'(a+b))==9, 5'({a}+{b})); $display("%0d %0d", 6'(a+b+m), longint'(w*w));
  $display("%0d %0d %0d", shortint'(m*m*m), int'(m) + a, 4'(a==b)); $display("%b %b %b", 4'(3'bz01), 6'(m >>> 1), 4'(1'bx)); $display("%0d %0d", 8'(u+5'sd3), int'(a-b)); end
endmodule`), ['9 9 9 9', '-6 28 11', '20 20 16 9', '20 010 100 09', '1 2 -3', '0 144 2', '-3 -6', '3 10 19', '4 1 9', '14 40000', '-27 1 0', '0z01 111110 000x', '12 -1']);
});

// Each cast of the 3-bit a, b (unsigned) and m (signed), with its value from theirs, of 8 bits
const CASTS = [["en_t'(a + b)", (a, b) => (a + b) & 15], ["n_t'(~a)", a => ~a & 15], ["st_t'(a * b)", (a, b) => (a * b) & 63], ["4'(a + b)", (a, b) => (a + b) & 15],
  ["6'(a << 2)", a => a << 2], ["2'(a + b)", (a, b) => (a + b) & 3], ["5'(-a)", a => -a & 31], ["byte'(m + m)", (a, b, m) => 2 * m], ["6'(m * m * m)", (a, b, m) => ((m * m * m) << 26) >> 26],
  ["int'(a - b)", (a, b) => a - b], ["4'(a + b) + 1'b1", (a, b) => ((a + b) & 15) + 1], ["{4'(a + b), 1'b1}", (a, b) => (((a + b) & 15) << 1) | 1], ["4'(a + b) >> 1", (a, b) => ((a + b) & 15) >> 1],
  ["unsigned'(a + b)", (a, b) => (a + b) & 7], ["6'(m[0] ? a + b : a)", (a, b, m) => (m & 1 ? a + b : a)], ["8'(4'(a + b) * 4'(a + b))", (a, b) => ((a + b) & 15) ** 2 & 255]];
const SOURCE = [{ path: 't.sv', lang: 'verilog', text: `module t(input logic [2:0] a, b, input logic signed [2:0] m${CASTS.map((_, k) => `, output logic [7:0] y${k}`).join('')});
  typedef enum logic [3:0] {A = 1, B = 9} en_t; typedef logic [3:0] n_t; typedef struct packed {logic [2:0] h, l;} st_t;
${CASTS.map(([x], k) => `  assign y${k} = ${x};`).join('\n')}
endmodule
` }];
const INPUTS = Array.from({ length: 512 }, (_, k) => ({ a: k & 7, b: (k >> 3) & 7, m: k >> 6 }));
const wrong = read => CASTS.flatMap(([x, f], k) => INPUTS.flatMap(({ a, b, m }, j) => {
  const want = f(a, b, (m << 29) >> 29) & 255, got = read(j, k);
  return got === want ? [] : [`${x}, a = ${a}, b = ${b}, m = ${m}: ${got}, not ${want}`];
}).slice(0, 1));

test('#11165 every value of the operands: the simulator', () => {
  const d = designOf(SOURCE, 't'), sim = new Simulator(d, {}), ports = new Map(d.top.ports.map(p => [p.name, p.sig]));
  assert.deepEqual(d.diags.map(x => x.message), []);
  const rows = INPUTS.map((v, j) => {
    for (const [name, value] of Object.entries(v)) sim.force(ports.get(name), V.fromInt(BigInt(value), 3, ports.get(name).t.s));
    sim.run((j + 1) * 1000);
    return CASTS.map((_, k) => parseInt(V.toBin(ports.get(`y${k}`).val), 2));
  });
  assert.deepEqual(wrong((j, k) => rows[j][k]), []);
});

test('#11165 the synthesis Verilog through Yosys, and synthesized whole with no warnings', { timeout: 300000 }, async () => {
  const e = await compiledOf(SOURCE, 't');
  const rows = INPUTS.map(v => {
    for (const [name, value] of Object.entries(v)) e.set(name, value);
    e.cycle(1);
    return CASTS.map((_, k) => Number(e.get(`y${k}`)));
  });
  assert.deepEqual(wrong((j, k) => rows[j][k]), []);
  assert.deepEqual((await synthesizeOpen(designOf(SOURCE, 't'), { family: 'spartan3e', run: yosysNode, effort: 'normal' })).warnings, []);
});

test('#11165 View C Model', { skip: noCC }, () => {
  const m = hdlToC(designOf(SOURCE, 't')), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-cast-width-'));
  try {
    const file = path.join(dir, 'm.c'), exe = path.join(dir, process.platform === 'win32' ? 'm.exe' : 'm');
    const calls = INPUTS.map(v => `  ${Object.entries(v).map(([n, x]) => `s.${n} = ${x};`).join(' ')} t_eval(&s); ${CASTS.map((_, k) => `printf("%u ", (unsigned)s.y${k});`).join(' ')} printf("\\n");`);
    fs.writeFileSync(file, `${m.text}\n#include <stdio.h>\nint main(void) {\n  t_t s; t_init(&s);\n${calls.join('\n')}\n  return 0;\n}\n`);
    execFileSync(CC, ['-std=c99', '-w', '-O0', '-o', exe, file]);
    const rows = lf(execFileSync(exe, { encoding: 'utf8' })).trim().split('\n').map(l => l.trim().split(' ').map(Number));
    assert.deepEqual(wrong((j, k) => rows[j][k]), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
