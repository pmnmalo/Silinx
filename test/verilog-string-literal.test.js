// A Verilog string literal (IEEE 1800-2017 5.9 and 5.9.1, #11143): its escapes \x42, \101, \v, \f, \a and a line that goes on,
// and its value under a conversion that is not %s, 8 bits a character. The values are Icarus Verilog 13.0's
// (but %o of a literal, the standard's: Icarus prints nothing).
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { synthesisInput } from '../core/synth-front.js';
import { outW } from './lang-util.js';
import { diffCycles } from './compiled-diff.js';

const run = body => outW({ 't.sv': `module tb; reg [15:0] r; string q; parameter P = "A"; localparam [15:0] W = "AB"; initial begin ${body} end endmodule` });

test('#11143 the issue\'s case', () => {
  assert.deepEqual(run(String.raw`$display("%s", "A\x42\101"); $display("%0d", "A");`), ['ABA', '65']);
});

test('#11143 the escapes: one to three octal digits, one or two hexadecimal, the others of the table; another character is itself', () => {
  assert.deepEqual(run(String.raw`r = "\x4aK"; $display("%s %h", r, r); $display("x\1012 \x4g \q\\ \"");
    q = "\x41-\7-\\-\"-\v\f\a|"; $display("%0d", q.len()); $display("%h", "\xFg"); $display("\045d", "B"); $display("a\tb\n.");
    q = "\v\f\a\377\0"; $display("%0d %0d %0d %0d", q[0], q[1], q[2], q[3]);`),
  ['JK 4a4b', 'xA2 \x04g q\\ "', '12', '0f67', ' 66', 'a\tb', '.', '11 12 7 255']);
});

test('#11143 a line that ends in a backslash goes on in the next, with CRLF too; the lines after it keep their numbers', () => {
  for (const nl of ['\n', '\r\n']) assert.deepEqual(outW({ 't.v': `module tb; initial $display("a\\${nl}b");${nl}initial #1 $display("%0d", \`__LINE__);${nl}endmodule` }), ['ab', '3']);
});

test('#11143 a literal, and a parameter of one, under %d %h %b %o %c: a vector, with the width it has; %s and a string variable as they were', () => {
  assert.deepEqual(run(`$display("%d|%5d|%05d|%d|", "A", "A", "A", "ABC"); $display("%0d %h %b %o", "AB", "A", "A", "A"); $display("%c%c", "A", "AB");
    $display("%0d %0d %h %0d", P, W, P, {"A", "B"}); $display("%s %s", P, "ab"); $display("%s", $sformatf("%0d", "A")); q = "hi"; $display("%s", q); $display("ab", "cd");`),
  [' 65|   65|00065| 4276803|', '16706 41 01000001 101', 'AB', '65 16706 41 16706', 'A ab', '65', 'hi', 'abcd']);
});

test('#11143 a format that is not read keeps the literal\'s text', () => {
  assert.deepEqual(run(`$display("%-10s|", "hello"); $display("%q|", "hi");`), ['hello10s|', 'hi|']);
});

const ROM = String.raw`module m(input clk, input [1:0] a, output reg [7:0] q); reg [31:0] t = "A\x42\103\n"; initial q = 0; always @(posedge clk) q <= t[8 * a +: 8]; endmodule`;
test('#11143 synthesized with its characters, and in the C model as in the simulation', async () => {
  const src = [{ path: 'm.v', lang: 'verilog', text: ROM }], lib = compile(src), d = elaborate(lib, 'm');
  assert.deepEqual([...lib.errors, ...d.diags].map(x => x.message), []);
  assert.deepEqual((await synthesisInput(d)).warnings, []);
  const m = await diffCycles(src, 'm', { cycles: 12, inputs: k => ({ a: k % 4 }), clock: 'clk' });
  assert.deepEqual(m.mismatches, []);
  assert.deepEqual(outW({ 't.v': `${ROM}\nmodule tb; reg clk = 0; reg [1:0] a; wire [7:0] q; m u(clk, a, q); integer i; initial for (i = 0; i < 4; i = i + 1) begin a = i; #1 clk = 1; #1 $display("%0d", q); clk = 0; end endmodule` }), ['10', '67', '66', '65']);
});
