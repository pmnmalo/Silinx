// The faults the writers' random comparisons (#9760, test/corpus/writers.mjs) find that have an open issue: they do not
// fail a run, which counts them with their issue's number. An entry:
//   issue   its number
//   probe   a design of its own that fails by it: checked at the start of every run, and once it no longer fails (the
//           fault corrected) the entry hides nothing any more, and the run says to remove it
//   is      (design, result) => whether a reduced design's failure is this one: as narrow as the fault allows, as it
//           hides any other of the same shape; the first entry that takes it gives its number
// A probe of each kind (one that no entry uses now stays for the next).
const verilog = (ports, body) => ({ lang: 'verilog', path: 't.v', top: 't', clock: null, reset: null, text: `module t(${ports});\n${body}\nendmodule\n` });
const vhdl = (ports, body) => ({ lang: 'vhdl', path: 't.vhd', top: 't', clock: null, reset: null,
  text: `library ieee;\nuse ieee.std_logic_1164.all;\nuse ieee.numeric_std.all;\nentity t is port (${ports}); end t;\narchitecture r of t is begin\n${body}\nend r;\n` });
const c = (ret, params, body, args) => ({ lang: 'c', path: 't.c', top: 'top',
  text: `#include <stdio.h>\n#include <math.h>\n${ret} top(${params}, int *o) {\n  *o = 1;\n${body}\n}\nint main(void) {\n  int o;\n  ${ret} y = top(${args}, &o);\n  printf("%.17g %d\\n", (double)y, o);\n  return 0;\n}\n` });

const toVhdl = (d, r) => d.lang === 'verilog' && r.kind === 'value';
/** Whether a process of a VHDL text is woken by a signal it assigns itself (a combinational block's own output). */
const readsItsOwn = (text) => [...String(text).matchAll(/process \(([^)]*)\)([\s\S]*?)end process/g)]
  .some(([, list, body]) => list.split(',').some((s) => new RegExp(`^\\s*${s.trim()}(\\([^;]*?\\))? <=`, 'm').test(body)));
/** Whether a VHDL text leaves a difference of two constants, or a sum, a product or a negation compared with a value, to
 *  its integers, which do not wrap at the width Verilog gives it. */
const constantResult = (text) => /[^\w"']\d+ - \d+\b(?! downto)/.test(text) || /[<>=] \d+ [+*] \d+\b/.test(text)
  || /(?:\b(?:when|if|and|or|not) |\()(?:\d+ [+*]|-\d+ [<>/=]+) -?\d+\b(?! downto)(?!, \d)/.test(text);
/** Whether a VHDL text gives a product of two constants fewer bits than it takes. */
const cutProduct = (text) => [...String(text).matchAll(/\bto_unsigned\((\d+) \* (\d+), (\d+)\)/g)].some(([, a, b, n]) => a * b >= 2 ** n);

export const KNOWN_TRANSLATE = [
  { issue: 9780, probe: verilog('input [7:0] a, output reg [11:0] y', '  always @* begin\n    y = a;\n    y = y + 1;\n  end'),
    is: (d, r) => toVhdl(d, r) && readsItsOwn(r.report) },
  { issue: 9781, probe: verilog('input [2:0] h, output reg y', '  always @* case (h) -1: y = 1; default: y = 0; endcase'),
    is: (d, r) => toVhdl(d, r) && /\bcase \(.*[ :]-1:/.test(d.text) },
  { issue: 9782, probe: verilog('input [15:0] a, output y', "  assign y = a < 16'd1 - 16'd2;"),
    is: (d, r) => toVhdl(d, r) && (constantResult(r.report) || /-\(*\d[\w']*\)* [/%] \d+'[dbh]/.test(d.text)
      || /\d+'[dbh]\w+ - \d[\w']*\)* [/%] \d/.test(d.text)) },
  { issue: 9793, probe: verilog("input [7:0] a, output [32:0] y", "  assign y = a + (-('h1ff));"),
    is: (d, r) => toVhdl(d, r) && /\b0 - unsigned'\(x"/.test(r.report) },
  { issue: 9891, probe: verilog('input e, output reg [11:0] y', '  always @* begin\n    y = 0;\n    y[7:4] = e;\n  end'),
    is: (d, r) => toVhdl(d, r) && /<= \(0 => [^;]*others => '0'\)/.test(r.report) },
  { issue: 9878, probe: verilog('input [7:0] b, output [3:0] y', '  assign y = b[7:3];'),
    is: (d, r) => toVhdl(d, r) && /\w\(\d+ downto [1-9]\d*\)\(\d+ downto 0\)/.test(r.report) },
  // (the constant expression cut to the bit's width: to_unsigned(1 * 32, 1))
  { issue: 9923, probe: verilog('input [7:0] a, output [32:0] y', "  assign y = a % ((1 << 5) | 1'b1);"),
    is: (d, r) => toVhdl(d, r) && cutProduct(r.report) },
  { issue: 9924, probe: verilog('input e, input [3:0] a, input [3:0] b, output y', "  assign y = ((2'sh0 % (e | 1'b1)) ~^ (a >= b)) ? 1'b1 : 1'b0;"),
    is: (d, r) => toVhdl(d, r) && /\b\d+ (mod|rem|\/) unsigned'\(0 => .*\/= 0\)/.test(r.report) && /\) = \(/.test(r.report) },
  { issue: 9942, probe: verilog('input [7:0] a, output [15:0] y', "  assign y = a >> (-(2'sb01));"),
    is: (d, r) => (toVhdl(d, r) && /shift_(left|right)\([^;]*, (-\d|to_integer\(signed\(|to_integer\([^;]* \* )|\* 0\.\d/.test(r.report))
      || (d.lang === 'verilog' && r.kind === 'exception' && /cannot be converted to a BigInt/.test(r.reason)) },
  { issue: 9871, probe: verilog('input e, output [7:0] y', '  assign y = $signed(1 | e);'),
    is: (d, r) => d.lang === 'verilog' && r.kind === 'compile' && /signed'\(0 => [^;]*others => '0'\)/.test(r.report) },
  { issue: 9949, probe: verilog('input e, input signed [3:0] c, output [15:0] y', '  assign y = {(e ? c : c)};'),
    is: (d, r) => toVhdl(d, r) && /resize\(signed\(\w+_sel\)/.test(r.report) && /\{\(*[^,{}]*\?[^,{}]*\}/.test(d.text) },
  { issue: 9950, probe: verilog('input [2:0] h, output [15:0] y', "  assign y = ((8'shff << 2) << h) >> h;"),
    is: (d, r) => toVhdl(d, r) && /\d\)? \* 2 \*\* to_integer\([^;]*\/ (2 \*\*|\d)/.test(r.report) },
  { issue: 9880, probe: verilog('output [11:0] y', "  assign y = (~(1'sh0)) / 7;"),
    is: (d, r) => toVhdl(d, r) && /~\(*\d+'s/.test(d.text) && /unsigned'\(x"/.test(r.report) },
  { issue: 9951, probe: verilog('input e, input f, input signed s, input signed [3:0] c, output [11:0] y', '  assign y = f ? (c & (e ? s : c)) : c;'),
    is: (d, r) => toVhdl(d, r) && /\?[^?:;]*[&|^][^?:;]*\?/.test(d.text) && /_sel\b/.test(r.report) },
  // (the simulator's, either way: a slice of a signed beside "1000")
  { issue: 9952, probe: vhdl('c : in signed(4 downto 0); y : out std_logic', `  y <= '1' when c(3 downto 0) = "1000" else '0';`),
    is: (d, r) => { const t = d.lang === 'vhdl' ? d.text : r.report; return r.kind === 'value' && /: in signed\(/.test(t) && /\w\(\d+ downto \d+\) \/?= "1[01]*"/.test(t); } },
];

export const KNOWN_C_MODEL = [
  // (a part of a concatenation or repetition from bit 64 on)
  { issue: 9888, probe: verilog('input [24:0] p, output [25:0] y', '  assign y = {4{p}};'),
    is: (d, r) => ((r.kind === 'undefined' && /shift exponent (6[4-9]|[7-9]\d|\d{3,}) /.test(r.reason))
      || (r.kind === 'compile' && /integer literal is too large/.test(r.reason))) && (d.lang === 'vhdl' ? / & / : /\{/).test(d.text) },
];

export const KNOWN_HLS = [
  // (the same double, its text alone different)
  { issue: 9948, probe: c('double', 'double a', '  return a;', '1e35'),
    is: (d, r) => { const m = r.kind === 'c-value' && /^call \d+: (\S+) (\S+) compiled, (\S+) (\S+) in the C simulation$/.exec(r.reason); return !!m && Number(m[1]) === Number(m[3]) && m[2] === m[4]; } },
];
