// The width and the - flag of a Verilog format (IEEE 1800-2017 21.2.1, #11208), in the tasks that take one. The values are Icarus
// Verilog 13.0's; Verilator 5.054 gives the same but where a line says so.
import test from 'node:test';
import assert from 'node:assert/strict';
import { outW } from './lang-util.js';

const shown = (decls, lines) => outW({ 't.v': `module tb; ${decls}\ninitial begin #3;\n${lines.map(l => `$display(${l});`).join('\n')}\nend endmodule` });

test('#11208 the issue\'s table', () => {
  assert.deepEqual(shown('reg [7:0] r = "A"; integer i = -7; string s = "hello";', [
    '"%-5s|%5s|%-4d|%-4h|", r, r, 8\'d7, 8\'h2f', '"%-6d|%06d|", i, i', '"%-10s|%10s|", s, s', '"%-10s|%10s|", "hello", "hello"', '"%-8.2f|", 2.5']),
  ['A    |    A|7   |2f  |', '-7    |-00007|', 'hello     |     hello|', 'hello     |     hello|', '2.50    |']);
});

test('#11208 the - flag with every conversion; h, b and o with their leading zeros, unless the width starts with 0', () => {
  // (Verilator drops the leading zeros of %-4h too)
  assert.deepEqual(shown('reg [7:0] q = 5; reg [3:0] x = 4\'bx01z;', [
    '"%-4h|%-10b|%-5o|%-4x|", q, q, q, q', '"%-04h|%-05o|%-0h|", q, q, q', '"%-d|%-h|%-0d|", q, q, q', '"%-3c|%-6b|%-3d|", "A", x, 4\'bxxxx',
    '"%-10e|%-6g|%-12.3e|", 2.5, 2.5, 2.5', '"%-6t|%6t|%0t|", $time, $time, $time', '"%-7d|%-7h|", "AB", "AB"']),
  ['05  |00000101  |005  |05  |', '5   |5    |5|', '5  |05|5|', 'A  |x01z  |x  |', '2.500000e+00|2.5   |2.500e+00   |', '3     |     3|3|', '16706  |4142   |']);
});

test('#11208 a width that starts with 0: zeros after the sign, in a real too; %c\'s width', () => {
  assert.deepEqual(shown('integer i = -7;', ['"%05d|%05d|%03d|%01d|", i, 7, -123, i', '"%08.2f|%08.2f|%8.2f|", 2.5, -2.5, -2.5', '"%06d|%6d|", 2.6, 2.6', '"%3c|%03c|", "A", "A"']),
    ['-0007|00007|-123|-7|', '00002.50|-0002.50|   -2.50|', '000003|     3|', '  A|00A|']);
});

test('#11208 a text longer than its width is whole; an empty one is the width\'s blanks; a width of 0 is none', () => {
  assert.deepEqual(shown('string s = "hello", e = ""; reg [39:0] l = "abc";', ['"%3s|%-3s|%0s|%-0s|", s, s, s, s', '"%3s|%-3s|%0s|", e, e, e', '"%8s|%-8s|%08s|%0s|", l, l, l, l']),
    ['hello|hello|hello|hello|', '   |   ||', '     abc|abc     |     abc|abc|']);
});

test('#11208 in the other tasks: $sformatf, $sformat, $swrite, $write, $strobe and $monitor', () => {
  assert.deepEqual(outW({ 't.v': `module tb; string s, u, v; reg [7:0] n = 7; initial begin
  s = $sformatf("%-4d|%4s|", n, "ab"); $sformat(u, "%-4s|", "ab"); $swrite(v, "%-3h|", n); $display("%s%s%s", s, u, v);
  $write("%-4d|\\n", n); $strobe("%-5s|", "st"); #1 $monitor("%-4d|%3s|", n, "m"); #1 n = 12; #1 ; end endmodule` }),
  ['7   |  ab|ab  |07 |', '7   |', 'st   |', '7   |  m|', '12  |  m|']);
});
