// The faults the writers' random comparisons (#9760, test/corpus/writers.mjs) find that have an open issue: they do not
// fail a run, which counts them with their issue's number. An entry:
//   issue   its number
//   probe   a design of its own that fails by it: checked at the start of every run, and once it no longer fails (the
//           fault corrected) the entry hides nothing any more, and the run says to remove it
//   is      (design, result) => whether a reduced design's failure is this one: as narrow as the fault allows, as it
//           hides any other of the same shape; the first entry that takes it gives its number
const verilog = (ports, body) => ({ lang: 'verilog', path: 't.v', top: 't', clock: null, reset: null, text: `module t(${ports});\n${body}\nendmodule\n` });
const vhdl = (ports, body) => ({ lang: 'vhdl', path: 't.vhd', top: 't', clock: null, reset: null,
  text: `library ieee;\nuse ieee.std_logic_1164.all;\nuse ieee.numeric_std.all;\nentity t is port (${ports}); end t;\narchitecture r of t is begin\n${body}\nend r;\n` });
const c = (ret, params, body, args) => ({ lang: 'c', path: 't.c', top: 'top',
  text: `#include <stdio.h>\n#include <math.h>\n${ret} top(${params}, int *o) {\n  *o = 1;\n${body}\n}\nint main(void) {\n  int o;\n  ${ret} y = top(${args}, &o);\n  printf("%.17g %d\\n", (double)y, o);\n  return 0;\n}\n` });

const toVhdl = (d, r) => d.lang === 'verilog' && r.kind === 'value';
/** Whether a process of a VHDL text is woken by a signal it assigns itself (a combinational block's own output). */
const readsItsOwn = (text) => [...String(text).matchAll(/process \(([^)]*)\)([\s\S]*?)end process/g)]
  .some(([, list, body]) => list.split(',').some((s) => new RegExp(`^\\s*${s.trim()}(\\([^;]*?\\))? <=`, 'm').test(body)));
const inFunction = (text) => text.slice(0, text.indexOf('int main'));
/** A float literal of a C text that a float does not hold as written: 0.1f, not 0.5f. */
const roundedLiteral = (text) => [...text.matchAll(/(\d+\.\d*(?:e-?\d+)?|\d+e-?\d+)f\b/g)].some(([, v]) => Math.fround(Number(v)) !== Number(v));

export const KNOWN_TRANSLATE = [
  { issue: 9780, probe: verilog('input [7:0] a, output reg [11:0] y', '  always @* begin\n    y = a;\n    y = y + 1;\n  end'),
    is: (d, r) => toVhdl(d, r) && readsItsOwn(r.report) },
  { issue: 9781, probe: verilog('input [2:0] h, output reg y', '  always @* case (h) -1: y = 1; default: y = 0; endcase'),
    is: (d, r) => toVhdl(d, r) && /\bcase \(.*[ :]-1:/.test(d.text) },
  { issue: 9782, probe: verilog('input [15:0] a, output y', "  assign y = a < 16'd1 - 16'd2;"),
    is: (d, r) => toVhdl(d, r) && /[^\w"']\d+ - \d+\b(?! downto)/.test(r.report) },
  // (a family of its own, the width and the sign of an operand: any other value, until it is corrected;
  // its correction gives $signed(a[h]), one bit, its own width too: until then its VHDL does not compile)
  { issue: 9690, probe: verilog('input [7:0] a, input [2:0] h, output [15:0] y', '  assign y = a << (h + 1);'),
    is: (d, r) => toVhdl(d, r) || (d.lang === 'verilog' && r.kind === 'compile' && /signed'\(0 => [^)]*\)?.*others =>/.test(r.report)) },
  { issue: 9688, probe: vhdl('a, b : in unsigned(7 downto 0); y : out unsigned(7 downto 0)', '  y <= (a + b) / 2;'),
    is: (d, r) => d.lang === 'vhdl' && r.kind === 'value' },
];

export const KNOWN_C_MODEL = [
  // (a part of a concatenation or repetition from bit 64 on)
  { issue: 9888, probe: verilog('input [24:0] p, output [25:0] y', '  assign y = {4{p}};'),
    is: (d, r) => r.kind === 'undefined' && /shift exponent (6[4-9]|[7-9]\d|\d{3,}) /.test(r.reason) && (d.lang === 'vhdl' ? / & / : /\{/).test(d.text) },
];

export const KNOWN_HLS = [
  { issue: 9813, probe: c('float', 'float a', '  return a * (- -2.25f);', '1.0f'),
    is: (d, r) => /^(vhdl|verilog)-value$/.test(r.kind) && /-[ (]*-[ (]*\d/.test(inFunction(d.text)) },
  { issue: 9784, probe: c('double', 'double b', '  return 0.1f + b;', '1.0'),
    is: (d, r) => /^(vhdl|verilog)-value$/.test(r.kind) && /\bdouble\b/.test(inFunction(d.text)) && roundedLiteral(inFunction(d.text)) },
  { issue: 9672, probe: c('double', 'double b', '  long long x = (long long)b;\n  return (double)(int)(x >> 20);', '1e15'),
    is: (d, r) => /^(vhdl|verilog)-value$/.test(r.kind) && /\((unsigned )?long long\)/.test(inFunction(d.text)) },
  { issue: 9673, probe: c('double', 'double a, float f', '#pragma HLS ALLOCATION operation instances=fmul limit=1\n  return fabs(a) * f;', '0.1, 3.0f'),
    is: (d, r) => /^(vhdl|verilog)-value$/.test(r.kind) && /ALLOCATION/.test(d.text) },
  { issue: 9674, probe: c('float', 'float a, int c', '  return a * c;', '0.1f, 16777217'),
    is: (d, r) => r.kind === 'c-value' && /\bfloat\b/.test(inFunction(d.text)) },
];
