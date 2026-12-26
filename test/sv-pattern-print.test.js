// SystemVerilog's %p (IEEE 1800-2017 21.2.1, #11118): a queue, an array and a structure written as an assignment pattern.
import test from 'node:test';
import assert from 'node:assert/strict';
import { outW } from './lang-util.js';

const run = (decl, body) => outW({ 't.sv': `module tb; ${decl} initial begin ${body} end endmodule` });

test('#11118 the issue\'s case: a queue, an array, a dynamic array, a structure and an associative array', () => {
  assert.deepEqual(run('int q[$] = \'{5, 8}; int a[2] = \'{1, 2}; int d[]; struct { int x; string s; } r; int m[string];',
    'r.x = 3; r.s = "ab"; d = new[2]; m["k"] = 4; $display("%p", q); $display("%p", a); $display("%p", d); $display("%p", r); $display("%p", m);'),
  ["'{5, 8}", "'{1, 2}", "'{0, 0}", '\'{x:3, s:"ab"}', '\'{"k":4}']);
});

test('#11118 one in another, an empty one, an enumeration\'s names, x, a string with a quote; a descending array from its left index', () => {
  assert.deepEqual(run('typedef enum {A, B=5, C} e; typedef struct {e k; logic [3:0] v; real w;} s; s r; s rs[$]; e y[2]; string t[1]; int two[2][3]; int rev[1:0]; logic signed [3:0] n[2]; byte none[$];',
    `r.k = C; r.v = 4; r.w = 1.5; rs.push_back(r); y[1] = B; t[0] = "q\\"x"; two[1][2] = 7; rev[1] = 9; n[0] = -3;
    $display("%p", rs); $display("%p %p", y, t); $display("%0p %p", two, rev); $display("%p %p", n, none);`),
  ["'{'{k:C, v:4, w:1.5}}", '\'{A, B} \'{"q\\"x"}', "'{'{0, 0, 0}, '{0, 0, 7}} '{9, 0}", "'{-3, x} '{}"]);
});

test('#11118 $sformatf, $write and a print with no format write the same', () => {
  assert.deepEqual(run('int q[$] = \'{5, 8};', '$display("%s", $sformatf("<%p>", q)); $display(q); $write("%p", q);'), ["<'{5, 8}>", "'{5, 8}", "'{5, 8}"]);
});
