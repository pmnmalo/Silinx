// SystemVerilog's casts to a 2-state type (#11174, IEEE 1800-2017 6.24.1): x and z are 0, as in a variable of the type assigned the
// same. The results are Icarus Verilog 13.0's (Verilator has two states alone).
import test from 'node:test';
import assert from 'node:assert/strict';
import { outW } from './lang-util.js';

const show = (args) => outW(`module tb; typedef bit [5:0] b_t; typedef enum bit [1:0] {A, B, C, D} e_t; typedef struct packed { bit [3:0] x; logic [3:0] y; } s_t;
  logic [7:0] w = 8'b10xz01x1; logic signed [3:0] s = 4'bx01z;
  initial #1 $display("${args.map(() => '%b').join(' ')}", ${args.join(', ')}); endmodule`)[0];
const zeros = (n) => '0'.repeat(n);

test('#11174 int, byte, shortint, longint, bit, a type of bits, an enum of bits', () => {
  assert.equal(show(["int'(w)"]), `${zeros(24)}10000101`);
  assert.equal(show(["byte'(w)", "shortint'(s)"]), `10000101 ${zeros(14)}10`);
  assert.equal(show(["longint'(s)"]), `${zeros(62)}10`);
  assert.equal(show(["b_t'(w)", "bit'(w[5])", "e_t'(w[5:4])"]), '000101 0 00');
});

test('#11174 in an expression, a comparison, a constant', () => {
  assert.equal(show(["int'(w) + 1", "int'(w) == 32'b10000101"]), `${zeros(24)}10000110 1`);
  assert.equal(show(["byte'(8'b1x0z1111)"]), '10001111');
});

test('#11174 the 4-state types, a size and a struct with a 4-state member keep them', () => {
  assert.equal(show(["integer'(s)"]), `${'x'.repeat(29)}01z`);
  assert.equal(show(["logic'(w[5])", "6'(w)", "s_t'(w)"]), 'x xz01x1 10xz01x1');
});
