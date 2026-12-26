// SystemVerilog: a part of a vector of several packed dimensions takes consecutive elements of its first dimension, not bits
// (#11133, IEEE 1800-2017 7.4.5, 7.4.6): x[2:1], x[i+:2] and x[i-:2] of a [3:0][7:0], a [0:3][7:0], of an element of three
// dimensions and of packed structures, read and written. Against a model of the elements worked out here: on the simulator,
// on the synthesis Verilog through Yosys, whole synthesis, and in View C Model's C. (Icarus and Verilator give the first test's.)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { designOf, compiledOf } from './compiled-diff.js';
import { CC, lf, noCC } from './c-helpers.js';
import { diags, outW, vlog } from './lang-util.js';
import { Simulator } from '../core/simulator.js';
import { hdlToC } from '../core/hdl-c.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import * as V from '../core/values.js';

test('#11133 the reported case, and the other forms, as Icarus Verilog and Verilator', () => {
  assert.deepEqual(outW(`module tb;
  logic [3:0][7:0] x = 32'h11223344; logic [0:3][7:0] a = 32'h11223344; logic [1:0][2:0][3:0] m = 24'habcdef;
  typedef struct packed { logic [3:0] h; logic [3:0] l; } st; st [2:0] s = 24'h123456; logic [15:0] y;
  wire [31:0] w; genvar g;
  generate for (g = 0; g < 2; g = g + 1) begin assign w[g*16+:16] = x[2*g+1:2*g]; end endgenerate
  initial begin
    y = x[1:0]; $display("%h %h %0d", y, x[2:1], $bits(x[1:0]));
    $display("%h %h %h", a[0:1], a[2:3], a[1:2]);
    $display("%h %h %h %h", x[1+:2], x[3-:3], a[1+:2], a[3-:3]);
    $display("%h %h %h %h", m[1][2:1], m[0][1:0], s[2:1], m[1][1+:2]);
    x[3:2] = 16'habcd; $display("%h", x); x[0+:2] = 16'h5566; $display("%h", x);
    a[1:2] = 16'hbeef; $display("%h", a); a[3-:2] = 16'h7788; $display("%h", a);
    m[1][1:0] = 8'h99; $display("%h", m); s[1:0] = 16'habcd; $display("%h %h", s, s[1].l);
    {x[1:0], y} = 32'h01020304; $display("%h %h", x, y);
    #1 $display("%h", w);
  end
endmodule`), ['3344 2233 16', '1122 3344 2233', '2233 112233 2233 223344', 'ab ef 1234 ab', 'abcd3344', 'abcd5566', '11beef44', '11be7788', 'a99def', '12abcd b', 'abcd0102 0304', 'abcd0102']);
});

// Every constant part of x [3:0][3:0] and a [0:3][3:0], and the parts from a variable: read (an output each) and written
const N = 4, B = 4, down = i => i, up = i => N - 1 - i;   // (the place of an element, 0 the least significant)
const mask = n => 2 ** (n * B) - 1;
const get = (v, low, n) => (v >>> (low * B)) & mask(n), put = (v, low, n, d) => ((v & ~(mask(n) << (low * B))) | ((d & mask(n)) << (low * B))) & 0xffff;
const FORMS = [['x', down, (h, l) => `${h}:${l}`], ['a', up, (h, l) => `${N - 1 - h}:${N - 1 - l}`]].flatMap(([s, place, range]) => {
  const all = [];
  for (let l = 0; l < N; l++) for (let h = l; h < N; h++) all.push([s, `[${range(h, l)}]`, () => l, h - l + 1]);
  for (const n of [1, 2, 3]) {   // from the variable i, where the part is inside
    for (const [dir, last] of [['+', i => i + n - 1], ['-', i => i - n + 1]]) all.push([s, `[i${dir}:${n}]`, i => (last(i) < 0 || last(i) >= N ? null : Math.min(place(i), place(last(i)))), n]);
  }
  return all;
});
const SOURCE = [{ path: 't.sv', lang: 'verilog', text: `module t(input logic [3:0][3:0] x, input logic [0:3][3:0] a, input logic [15:0] d, input logic [1:0] i${FORMS.map((_, k) => `,\n  output logic [15:0] r${k}, output logic [15:0] w${k}`).join('')});
${FORMS.map(([s, part, , n], k) => `  ${s === 'x' ? 'logic [3:0][3:0]' : 'logic [0:3][3:0]'} v${k};
  assign r${k} = ${s}${part}; assign w${k} = v${k};
  always_comb begin v${k} = ${s}; v${k}${part} = d[${n * B - 1}:0]; end`).join('\n')}
endmodule
` }];
const INPUTS = Array.from({ length: 64 }, (_, k) => ({ x: (k * 40503 + 0x1234) & 0xffff, a: (k * 30011 + 0xabcd) & 0xffff, d: (k * 52391 + 0x5a3c) & 0xffff, i: k & 3 }));
// the first output that is not the model's (one from outside is not compared: x in the simulator, any value in the hardware)
const wrong = (read) => FORMS.flatMap(([s, part, low, n], k) => INPUTS.flatMap((v, j) => {
  const at = low(v.i);
  if (at === null) return [];
  const want = [get(v[s], at, n), put(v[s], at, n, v.d)], got = [read(j, `r${k}`), read(j, `w${k}`)];
  return String(got) === String(want) ? [] : [`${s}${part} i = ${v.i}: ${got.map(q => q.toString(16))}, not ${want.map(q => q.toString(16))}`];
}).slice(0, 1));

test('#11133 every part, constant or from a variable, up and down, read and written: the simulator', () => {
  const d = designOf(SOURCE, 't'), sim = new Simulator(d, {}), ports = new Map(d.top.ports.map(p => [p.name, p.sig])), rows = [];
  assert.deepEqual(d.diags.map(x => x.message), []);
  INPUTS.forEach((v, j) => {
    for (const [name, value] of Object.entries(v)) sim.force(ports.get(name), V.fromInt(BigInt(value), ports.get(name).t.w, false));
    sim.run((j + 1) * 1000);
    rows.push(Object.fromEntries(FORMS.flatMap((_, k) => ['r', 'w'].map(q => [`${q}${k}`, parseInt(V.toBin(ports.get(`${q}${k}`).val), 2)]))));
  });
  assert.deepEqual(wrong((j, name) => rows[j][name]), []);
});

test('#11133 the same in the synthesis Verilog through Yosys, and synthesized whole: no warnings, no latch', { timeout: 300000 }, async () => {
  const e = await compiledOf(SOURCE, 't');
  const rows = INPUTS.map(v => {
    for (const [name, value] of Object.entries(v)) e.set(name, value);
    e.cycle(1);
    return Object.fromEntries(FORMS.flatMap((_, k) => ['r', 'w'].map(q => [`${q}${k}`, Number(e.get(`${q}${k}`))])));
  });
  assert.deepEqual(wrong((j, name) => rows[j][name]), []);
  const { files, warnings } = await synthesizeOpen(designOf(SOURCE, 't'), { family: 'spartan3e', run: yosysNode, effort: 'normal' });
  assert.deepEqual(warnings, []);
  assert.doesNotMatch(Object.values(files).map(String).join('\n'), /\bLD(?:CE|PE|E|C|P|CPE|_1)?\b/);
});

test('#11133 the same in View C Model', { skip: noCC }, () => {
  const m = hdlToC(designOf(SOURCE, 't')), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-packed-slice-'));
  try {
    const file = path.join(dir, 'm.c'), exe = path.join(dir, process.platform === 'win32' ? 'm.exe' : 'm'), names = FORMS.flatMap((_, k) => [`r${k}`, `w${k}`]);
    const calls = INPUTS.map(v => `  ${Object.entries(v).map(([n, x]) => `s.${n} = ${x};`).join(' ')} t_eval(&s);\n${names.map(n => `  printf("%u ", (unsigned)s.${n});`).join('\n')}\n  printf("\\n");`);
    fs.writeFileSync(file, `${m.text}\n#include <stdio.h>\nint main(void) {\n  t_t s; t_init(&s);\n${calls.join('\n')}\n  return 0;\n}\n`);
    execFileSync(CC, ['-std=c99', '-w', '-O0', '-o', exe, file]);
    const rows = lf(execFileSync(exe, { encoding: 'utf8' })).trim().split('\n').map(l => l.trim().split(' ').map(Number));
    assert.deepEqual(wrong((j, name) => rows[j][names.indexOf(name)]), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('#11133 written with <=, through a port, in a function; from outside at run time it reads x and writes what is inside', () => {
  assert.deepEqual(outW(`module sub(input [15:0] p, output [15:0] q); assign q = ~p; endmodule
module tb; logic [3:0][7:0] x = 32'h11223344, z; int i;
  sub u(.p(x[2:1]), .q(z[1:0])); assign z[3:2] = 16'h0;
  function automatic [15:0] f(input logic [3:0][7:0] v, input int k); f = v[k-:2]; endfunction
  initial begin
    for (i = 0; i < 3; i = i + 1) begin x[i+:2] <= {8'(i), 8'(i + 8)}; #1 $display("%h %h %h", x, z, f(x, i + 1)); end
    i = 7; $display("%h", x[i+:2]); i = 3; $display("%h", x[i+:2]); x[i+:2] = 16'heeff; $display("%h", x);
  end
endmodule`), ['11220008 0000ddff 0008', '11010908 0000fef6 0109', '020a0908 0000f5f6 020a', 'xxxx', 'xx02', 'ff0a0908']);
});

test('#11133 a part outside the elements is a warning, one against their order an error, with the declared range', () => {
  const said = s => diags(vlog(`logic [3:0][7:0] x; logic [0:3][7:0] a; logic [31:0] y;\ninitial ${s}`)).map(d => `${d.line} ${d.severity}: ${d.message}`);
  assert.deepEqual(said('y = x[4:3];'), ["3 warning: slice out of range for 'x'"]);
  assert.deepEqual(said('y = x[3+:2];'), ["3 warning: slice out of range for 'x'"]);
  assert.deepEqual(said('y = a[0-:2];'), ["3 warning: slice out of range for 'a'"]);
  assert.deepEqual(said('y = x[0:1];'), ["3 error: part-select [0:1] of 'x' in the opposite order of its range [3:0]"]);
  assert.deepEqual(said('a[2:1] = 0;'), ["3 error: part-select [2:1] of 'a' in the opposite order of its range [0:3]"]);
  assert.deepEqual(said('begin y = x[3:0]; y = a[0:3]; y = x[2:2]; end'), []);
});
