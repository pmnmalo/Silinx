// A real printed (#10558): with no format of its own and with %p it was written as %d, rounded, 1.5 as 2; %g was not C's (six
// significant digits, an exponent when it is short). By IEEE 1800-2017 21.2.1 and by two simulators: Verilator's own expected
// output (test_regress/t/t_display_real, public domain) and Icarus Verilog's source, where a real with no format is a %g and
// %d is rounded, a half away from 0.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
import { realExp, realFixed, realText } from '../packages/silinx-hdl/src/values.js';

function run(stmts, decls = 'real x;') {
  const files = { 't.sv': `module tb;\n${decls}\ninitial begin\n${stmts}\nend\nendmodule` }, r = sim(files);
  assert.deepEqual(r.log.filter((e) => e.kind === 'warning').map((e) => e.text), [], 'no warnings');
  assert.deepEqual(diags(files).map((d) => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return r.log.map((l) => l.text).join('; ');
}

test('#10558 a real with no format: $display, $write, $strobe, $monitor, $sformatf with %p, in every radix\'s task', () => {
  for (const p of ['$display(x);', '$write(x);', '$strobe(x); #1;', '$monitor(x); #1;', '$displayh(x);', '$displayb(x);', '$display("%p", x);', '$display("%0p", x);', '$display("%s", $sformatf("%p", x));'])
    assert.equal(run(`x = 1.5; ${p}`), '1.5', p);
  assert.equal(run('x = 1.5; $display("a", x, "b", x + 1, 2.25);'), 'a1.5b2.52.25');
  assert.equal(run('#1.5 $display($realtime);', '`timescale 1ns/1ps'), '1.5');
  assert.equal(run('$display(x);', 'realtime x = -0.25;'), '-0.25');
});

test('#10558 %d and %0d of a real: the nearest integer, a half away from 0', () => {
  assert.equal(run('x = 1.5; $display("%d %0d %5d|", x, x, x); x = -2.5; $display("%0d", x); x = 2.4; $display("%0d", x);'), '2 2     2|; -3; 2');
});

test('#10558 an integer, and what else has no format, printed as it was', () => {
  assert.equal(run('i = 7; b = 4\'b1x0z; x = i; $display("%0d %b %p", i, b, b); $display(i); $display(x);', 'real x; int i; logic [3:0] b;'), '7 1x0z  X;           7; 7');
});

test('#10558 %e, %f, %g and %p against Verilator\'s expected output', () => {
  const rows = { '0.0': '0.000000e+00 0.000000e+00 0e+00 0.00e+00 0.000000 0 0', '1.0': '1.000000e+00 1.000000e+00 1e+00 1.00e+00 1.000000 1 1', '0.1': '1.000000e-01 1.000000e-01 1e-01 1.00e-01 0.100000 0.1 0.1',
    '1.2345e-15': '1.234500e-15 1.234500e-15 1e-15 1.23e-15 0.000000 1.2345e-15 1.2345e-15', '2.579e+15': '2.579000e+15 2.579000e+15 3e+15 2.58e+15 2579000000000000.000000 2.579e+15 2.579e+15' };
  for (const [x, want] of Object.entries(rows)) assert.equal(run(`x = ${x}; $display("%e %1e %3.0e %3.2e %f %g %p", x, x, x, x, x, x, x);`), want, x);
});

test('#10558 realText is C\'s %g: the digits, the exponent, the zeros left out', () => {
  // (Python's '%.<digits>g' % x)
  const C = [[123456.789, 6, '123457'], [1234567, 6, '1.23457e+06'], [999999.5, 6, '1e+06'], [100000, 6, '100000'], [1000000, 6, '1e+06'], [0.0001, 6, '0.0001'], [0.00001, 6, '1e-05'], [0.000099999999, 6, '0.0001'],
    [-1.50, 6, '-1.5'], [1.5, 1, '2'], [1.5, 0, '2'], [100, 3, '100'], [100, 2, '1e+02'], [3.14159265358979, 10, '3.141592654'], [1e100, 6, '1e+100'], [-2.5e-300, 6, '-2.5e-300'], [10, 6, '10'], [0, 6, '0'], [-0, 6, '-0'], [Infinity, 6, 'inf'], [NaN, 6, 'nan']];
  for (const [x, digits, want] of C) assert.equal(realText(x, digits), want, `${x} ${digits}`);
});

test('#10558 a value just between two goes to the even one, as in C; a large one has all its digits', () => {
  assert.equal(run('x = 0.25; $display("%0.1f %0.1f %0.2f", x, x + 0.5, x / 2);'), '0.2 0.8 0.12');
  // (Python's '%.<p>f' and '%.<p>e')
  for (const [x, p, want] of [[2.5, 0, '2'], [3.5, 0, '4'], [-0.5, 0, '-0'], [0.35, 1, '0.3'], [1e22, 1, '10000000000000000000000.0'], [1.005, 2, '1.00']]) assert.equal(realFixed(x, p), want, `${x} ${p}f`);
  for (const [x, p, want] of [[25, 0, '2e+01'], [35, 0, '4e+01'], [9.5, 0, '1e+01'], [1.25, 1, '1.2e+00'], [1e-300, 2, '1.00e-300']]) assert.equal(realExp(x, p), want, `${x} ${p}e`);
  assert.equal(realText(-234450, 4), '-2.344e+05');
});
