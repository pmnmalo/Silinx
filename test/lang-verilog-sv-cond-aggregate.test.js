// Silinx - SystemVerilog's c ? x : y between two unpacked structs or arrays (#9730): the one chosen, as it is, whatever its
// members' widths; with an unknown condition the two combined element by element (IEEE 1800-2017 11.4.11). The references:
// the values worked out by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
import { loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';

await loadInterfaces();

// a test bench's printed lines, no warnings nor diagnostics
function run(text) {
  const r = sim({ 't.sv': text });
  assert.deepEqual(r.sim.log.filter(e => e.kind === 'warning').map(e => e.text), [], 'no warnings');
  assert.deepEqual(diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return r.out;
}
const bench = (type, x, y, show, more = '') => run(`typedef struct { ${type} } t;
module tb;
  t x, y, z; bit c;
  initial begin
    x = '{${x}}; y = '{${y}};
    z = c ? x : y; $display(${show});
    c = 1; z = c ? x : y; $display(${show});${more}
  end
endmodule
`);

test('#9730 a struct with a string and an int, a string and a bit, a real and an int: the one chosen', () => {
  assert.deepEqual(bench('string s; int n;', '"a", 1', '"b", 2', '"%s %0d", z.s, z.n'), ['b 2', 'a 1']);
  assert.deepEqual(bench('string s; bit n;', '"a", 1', '"b", 0', '"%s %0d", z.s, z.n'), ['b 0', 'a 1']);
  assert.deepEqual(bench('real r; int n;', '1.5, 1', '2.5, -2', '"%.1f %0d", z.r, z.n'), ['2.5 -2', '1.5 1']);
});

test('#9730 the value chosen is a copy: a member written after it changes neither operand', () => {
  assert.deepEqual(bench('string s; int n;', '"a", 1', '"b", 2', '"%s %0d", z.s, z.n', ' z.n = 9; $display("%0d %0d %0d", x.n, y.n, z.n);'), ['b 2', 'a 1', '1 2 9']);
});

test('#9730 a struct of structs, one of its members, and a chain of ?:', () => {
  assert.deepEqual(run(`typedef struct { string s; int n; } t;
typedef struct { t i; real r; } u;
module tb;
  u x, y, z; t w; bit c;
  initial begin
    x.i = '{"a", 1}; x.r = 1.5; y.i = '{"b", 2}; y.r = 2.5;
    z = c ? x : y; $display("%s %0d %.1f", z.i.s, z.i.n, z.r);
    w = c ? y.i : x.i; $display("%s %0d", w.s, w.n);
    for (int k = 0; k < 3; k++) begin w = k == 0 ? x.i : k == 1 ? y.i : '{"c", 3}; $display("%s %0d", w.s, w.n); end
  end
endmodule
`), ['b 2 2.5', 'a 1', 'a 1', 'b 2', 'c 3']);
});

test('#9730 in a function that returns the struct, and in an always_comb', () => {
  assert.deepEqual(run(`typedef struct { string s; int n; } t;
function automatic t pick(t a, t b, bit c); return c ? a : b; endfunction
module tb;
  t x, y, z, q; bit c;
  always_comb q = c ? x : y;
  initial begin
    x = '{"a", 1}; y = '{"b", 2};
    z = pick(x, y, 1); $display("%s %0d", z.s, z.n);
    z = pick(x, y, 0); $display("%s %0d", z.s, z.n);
    #1 $display("%s", q.s); c = 1; #1 $display("%s", q.s);
  end
endmodule
`), ['a 1', 'b 2', 'b', 'a']);
});

test('#9730 unpacked arrays of integers and of strings', () => {
  assert.deepEqual(run(`module tb;
  int x[2] = '{1, 2}, y[2] = '{3, 4}, z[2]; string p[2] = '{"a", "b"}, q[2] = '{"c", "d"}, r[2]; bit c;
  initial begin
    z = c ? x : y; r = c ? p : q; $display("%0d %0d %s %s", z[0], z[1], r[0], r[1]);
    c = 1; z = c ? x : y; r = c ? p : q; $display("%0d %0d %s %s", z[0], z[1], r[0], r[1]);
  end
endmodule
`), ['3 4 c d', '1 2 a b']);
});

test('#9730 an unknown condition: the elements that are the same kept, the default of their type where they differ', () => {
  assert.deepEqual(run(`typedef struct { string s; int n; logic [3:0] v; real r; } t;
module tb;
  t x, y, z; logic c = 1'bx; int a[2] = '{1, 2}, b[2] = '{3, 2}, d[2];
  initial begin
    x = '{"a", 1, 4'b1010, 1.5}; y = '{"a", 3, 4'b1001, 1.5};
    z = c ? x : y; $display("[%s] %0d %b %.1f", z.s, z.n, z.v, z.r);
    y = '{"b", 1, 4'b1010, 2.5};
    z = c ? x : y; $display("[%s] %0d %b %.1f", z.s, z.n, z.v, z.r);
    d = c ? a : b; $display("%0d %0d", d[0], d[1]);
  end
endmodule
`), ['[a] 0 xxxx 1.5', '[] 1 1010 0.0', '0 2']);
});
