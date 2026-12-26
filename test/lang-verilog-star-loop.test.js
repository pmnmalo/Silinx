// Verilog's @* and a loop's own variable (#11170): two blocks whose loops use one integer do not wake each other for ever, as in
// Icarus Verilog 13.0 and Verilator 5.054, whose results these are. One read outside its loop is waited for.
import test from 'node:test';
import assert from 'node:assert/strict';
import { outW } from './lang-util.js';

const two = (star) => `module t; reg [3:0] a, b, c, d; integer i, s;
  ${star} begin s = 0; for (i = 0; i < 4; i = i + 1) begin b[i] = a[i]; s = s + a[i]; end end
  always @* for (i = 0; i < 4; i = i + 1) d[i] = c[i];
  initial begin #1 a = 5; #1 c = 6; #1 $display("%b %b %0d", b, d, s); #1 a = 15; #1 $display("%b %b %0d", b, d, s); end
endmodule`;

test('#11170 two blocks, one integer for their loops; @* as a statement; a loop in a loop', () => {
  for (const star of ['always @*', 'always @(*)']) assert.deepEqual(outW(two(star), [], 't'), ['0101 0110 2', '1111 0110 4'], star);
  assert.deepEqual(outW(`module t; reg [3:0] a, b, c, d; integer i, j;
  initial forever @* for (i = 0; i < 4; i = i + 1) b[i] = a[i];
  always @* for (j = 0; j < 2; j = j + 1) for (i = 0; i < 2; i = i + 1) d[2 * j + i] = c[2 * j + i];
  initial begin #1 c = 6; #1 a = 9; #1 $display("%b %b", b, d); end
endmodule`, [], 't'), ['1001 0110']);
});

test('#11170 a loop\'s variable that another block reads, or its own outside the loop, is waited for there', () => {
  // (the second as Verilator: the block with the loop does not run again when i changes)
  assert.deepEqual(outW(`module t; reg [3:0] b, c; integer i;
  always @* b = i;
  always @* for (i = 0; i < 3; i = i + 1) if (c == 9) $display("x");
  initial begin #1 $display("%0d %0d", b, i); #1 i = 7; #1 $display("%0d %0d", b, i); end
endmodule`, [], 't'), ['3 3', '7 7']);
  // (Icarus's: Verilator settles y in one run)
  assert.deepEqual(outW(`module t; reg [3:0] a, y; integer i;
  always @* begin y = i; for (i = 0; i < 4; i = i + 1) y = y + a[i]; end
  initial begin i = 0; #1 a = 3; #1 $display("%0d", y); #1 i = 2; #1 $display("%0d", y); end
endmodule`, [], 't'), ['6', '4']);
});
