// SystemVerilog's $bits (IEEE 1800-2017 20.6.2, #11209) of string literals, strings and arrays. The values are Verilator 5.054's, and
// Icarus Verilog 13.0's but for a string's, which it does not count.
import test from 'node:test';
import assert from 'node:assert/strict';
import { outW } from './lang-util.js';

const shown = (decls, body) => outW({ 't.sv': `module tb; ${decls}\ninitial begin ${body} end endmodule` });

test('#11209 a string literal: 8 bits for each character, 8 for an empty one', () => {
  assert.deepEqual(shown('', '$display("%0d %0d %0d %0d %0d %0d", $bits("ABC"), $bits("A"), $bits({"A", "B"}), $bits(""), $bits("\\101\\x42"), $bits({2{"AB"}}));'), ['24 8 16 8 16 32']);
});

test('#11209 a constant: a parameter\'s value, a vector\'s range', () => {
  assert.deepEqual(shown('localparam B = $bits("ABCD"); wire [$bits("AB")-1:0] w = \'1; localparam string L = "abcd";', '#1 $display("%0d %0d %b %0d", B, $bits(w), w, $bits(L));'), ['32 16 1111111111111111 32']);
});

test('#11209 a string: the characters it holds when it is read', () => {
  assert.deepEqual(shown('string s = "hello", e;', '$display("%0d %0d", $bits(s), $bits(e)); s = "ab"; $display("%0d %0d", $bits(s), $bits({s, "x"}));'), ['40 0', '16 24']);
});

test('#11209 an array\'s every dimension; a type, a structure and a vector as before', () => {
  assert.deepEqual(shown('int m [2][3]; logic [3:0] d [1:0][0:4][2]; reg [7:0] r [0:3]; logic [3:0][7:0] p; typedef struct packed { logic a; byte b; } st; st q; real x;',
    '$display("%0d %0d %0d %0d %0d %0d %0d", $bits(m), $bits(d), $bits(r), $bits(p), $bits(st), $bits(q), $bits(x));'), ['192 80 32 32 9 9 64']);
});
