// A Verilog real given to a narrower register, net, argument or constant is rounded to an integer, which is cut to its width, and
// $realtobits and $bitstoreal convert the real's own 64 bits (#11973; IEEE 1364-2005, 4.8.2 and 17.8). It kept its 64 bits, or gave none.
// The values are Icarus Verilog's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';

const said = (body, { path = 't.v', before = '' } = {}) => {
  const sources = [{ path, lang: 'verilog', text: `${before}\nmodule t;\n${body}\nendmodule\n` }];
  assert.deepEqual(hdlCheck({ path, sources, lint: false }).diags.map(d => d.message), []);
  const r = simulate(sources, 't', { until: 1e7 });
  assert.deepEqual([...(r.errors ?? []), ...r.design.diags].map(d => d.message), []);
  return r.sim.log.map(l => l.text.trim());
};

test('#11973 a real variable given to registers: rounded, and cut to the width', () => {
  assert.deepEqual(said(`real r; reg [7:0] q; reg signed [7:0] s; integer i; reg b; reg [99:0] w; time t;
initial begin r = 255.5; q = r; $display("%0d %h %0d", q, q, q + 1); r = -1.5; q = r; s = r; i = r; w = r; b = r; $display("%h %0d %0d %h %b", q, s, i, w, b);
r = 2.5; q = r; i = r; $display("%0d %0d", q, i); r = 3.0e9; i = r; q = r; $display("%0d %h", i, q); r = 1.0e20; w = r; $display("%h", w); r = 1.0e19; t = r; $display("%0d", t); end`),
  ['0 00 1', 'fe -2 -2 ffffffffffffffffffffffffe 0', '3 3', '-1294967296 00', '0000000056bc75e2d63100000', '10000000000000000000']);
});

test('#11973 a constant real, a nonblocking and a continuous assignment, a part, a choice', () => {
  assert.deepEqual(said(`real r; reg [7:0] q; reg c; wire [7:0] y; assign y = r; wire [3:0] z = r + 1;
initial begin q = 255.5; $display("%h", q); q = -1.5; $display("%h", q); r = 255.5; q <= r; #1 $display("%h %h %h", q, y, z); q[3:0] = 17.4; $display("%h", q);
c = 1; q = c ? r : 3; $display("%h", q); r = -1.5; #1 $display("%h %h", y, z); end`), ['00', 'fe', '00 00 1', '01', '00', 'fe f']);
});

test('#11973 an argument, a port, an initial value and a parameter', () => {
  assert.deepEqual(said(`real r; reg [7:0] q = 254.5; parameter [7:0] P = 257.5; task k(input [7:0] x); $display("%h", x); endtask
function [7:0] f(input [7:0] x); f = x; endfunction initial begin r = 257.5; k(r); $display("%h %h %h", f(r), q, P); end`), ['02', '02 ff 02']);
  assert.deepEqual(said('real r = 257.5; wire [7:0] y; m u(r, y); initial #1 $display("%h", y);', { path: 't.sv', before: 'module m(input [7:0] a, output [7:0] y); assign y = a; endmodule' }), ['02']);
});

test('#11973 $realtobits and $bitstoreal', () => {
  assert.deepEqual(said(`real r; reg [63:0] b; reg [7:0] q; initial begin $display("%h", $realtobits(0.3)); r = 0.3; b = $realtobits(r); $display("%h %h", b, $realtobits(-r));
r = $bitstoreal(64'h3ff8000000000000); $display("%g", r); b = $realtobits(3); $display("%h %g", b, $bitstoreal(b)); q = $realtobits(0.3); $display("%h", q); end`),
  ['3fd3333333333333', '3fd3333333333333 bfd3333333333333', '1.5', '4008000000000000 3', '33']);
});

test('#11973 $rtoi still cuts the fraction off, and a real given to a real keeps it', () => {
  assert.deepEqual(said('real r, s; integer i; initial begin r = 2.75; s = r; i = $rtoi(r); $display("%g %0d %g %0d", s, i, $itor(7), $rtoi(-2.7)); end'), ['2.75 2 7 -2']);
});
