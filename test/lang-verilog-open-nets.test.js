// Verilog's nets that nothing drives are z (IEEE 1800-2017 6.6.1, 6.10, 23.2.2, #11112): an input port left unconnected and
// an implicit net too, not only a declared one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { outW } from './lang-util.js';
import { compile, elaborate } from '../core/compile.js';
import { synthesisInput } from '../core/synth-front.js';

const SUB = 'module sub(input a, output y); assign y = a; endmodule\n';
const open = (line, port, inst) => `${line}: input port '${port}' of '${inst}' is not connected`, implicit = (line, name) => `${line}: implicit net '${name}' (declare it with 'wire')`;

test('#11112 an input port left out, one connected to nothing (.a()) and an implicit net read z, as an undriven declared net', () => {
  assert.deepEqual(outW(`${SUB}module tb;
  wire y, n, y2, y3, y4, o;
  sub u1(.y(y));
  sub u2(.a(), .y(y2));
  sub u3(.a(n), .y(y3));
  sub u4(.a(other4), .y(y4));
  buf (o, other);
  initial begin $display("%b %b %b", u1.a, other, other4); #1 $display("%b %b %b %b %b %b %b %b %b", u1.a, y, u2.a, y2, y3, other, other4, u4.a, y4); end
endmodule`, [open(4, 'a', 'u1'), open(5, 'a', 'u2'), implicit(7, 'other4'), implicit(8, 'other')]), ['z z z', 'z z z z z z z z z']);
});

test('#11112 every kind of input: a vector, a signed one, logic (a net), var logic (a variable, x), bit (0), a default, tri1', () => {
  assert.deepEqual(outW({ 't.sv': `module p(input [3:0] a, input signed [1:0] b, input logic [1:0] c, input var logic d, input bit e, input [1:0] f = 2, input tri1 g, output r);
  assign r = ^a;
endmodule
module tb; wire r; p u(.r(r)); initial #1 $display("%b %b %b %b %b %b %b %b", u.a, u.b, u.c, u.d, u.e, u.f, u.g, r); endmodule` },
  ['a', 'b', 'c', 'd', 'e', 'g'].map(x => open(4, x, 'u'))), ['zzzz zz zz x 0 10 1 x']);
});

test('#11112 an implicit net that something drives takes its driver\'s value; a connected input is not z', () => {
  assert.deepEqual(outW(`${SUB}module tb; wire y; reg a; assign late = a; sub u(.a(late), .y(mid)); sub v(.a(mid), .y(y));
  initial begin #1 $display("%b %b", late, y); a = 1; #1 $display("%b %b", late, y); end endmodule`, [implicit(2, 'late'), implicit(2, 'mid')]), ['x x', '1 1']);
});

test('#11112 the synthesis reads them as before: no value of their own in the Verilog it gives Yosys', async () => {
  const d = elaborate(compile([{ path: 't.v', lang: 'verilog', text: `${SUB}module top(input b, output y, output z); sub u(.y(y)); and (z, b, other); endmodule` }]), 'top');
  const { text } = await synthesisInput(d);
  assert.doesNotMatch(text, /'b[01xz]*z/i);
});
