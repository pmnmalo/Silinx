// HDL to C (#1530): core/hdl-c.js (with hdl-c-expr.js, hdl-c-stmt.js). Each design's C model, compiled with cc, and
// Silinx's simulator run on the same input vectors (random, a clock's rising edge a cycle): the same outputs, cycle by
// cycle. The examples' modules (a schematic's, a truth table's and a state diagram's generated HDL among them, VHDL and
// Verilog, combinational and clocked, functions with loops), and designs of the operators whose widths and signs are
// the hard part; what cannot be modelled, said.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { compile, elaborate } from '../core/compile.js';
import { hdlToCSafe } from '../core/hdl-c.js';
import { noCC, rng } from './c-helpers.js';
import { runModel, runPorts, runSim } from './hdl-c-helpers.js';
import { ROOT } from './examples-lib.mjs';

/** The model and the simulator on n random cycles: the same outputs. pick(name, cycle, r) may give an input's value. */
function same(sources, top, { n = 60, seed = 5, pick = null } = {}) {
  const m = runModel(sources, top, [{}]).model;
  const r = rng(seed);
  const vecs = Array.from({ length: n }, (_, j) => Object.fromEntries(m.inputs.map((i) => [i.name, pick?.(i.name, j, r) ?? (BigInt(r()) | (BigInt(r()) << 32n))])));
  const c = runModel(sources, top, vecs).lines, s = runSim(sources, top, m, vecs);
  for (let k = 0; k < n; k++) assert.equal(c[k], s[k], `${top}, cycle ${k}: ${m.outputs.map((o) => o.name).join(' ')}`);
  return m;
}
const ex = (dir, file) => ({ path: file, text: fs.readFileSync(path.join(ROOT, 'examples', dir, file), 'utf8') });

test('#1530 the examples\' modules: their C models compute what the simulator does (a schematic\'s, a truth table\'s, a state diagram\'s HDL; VHDL and Verilog; clocked; functions)', { skip: noCC }, () => {
  const kinds = [];
  for (const [dir, file, top] of [['gates-fpga', 'src/gates.vhd', 'gates'], ['traffic-fpga', 'src/lamps.vhd', 'lamps'], ['traffic-fpga', 'src/sevenseg.v', 'sevenseg'],
    ['traffic-fpga', 'src/timer.vhd', 'timer'], ['traffic-fpga', 'src/traffic.vhd', 'traffic'], ['stopwatch-fpga', 'src/to_decimal.vhd', 'to_decimal'],
    ['stopwatch-fpga', 'src/sevenseg.vhd', 'sevenseg'], ['stopwatch-fpga', 'src/debounce.vhd', 'debounce']]) {
    const m = same([ex(dir, file)], top);
    kinds.push(`${top}:${m.clock ? `step(${m.clock})` : 'eval'}`);
  }
  assert.deepEqual(kinds, ['gates:eval', 'lamps:eval', 'sevenseg:step(clk)', 'timer:step(clk)', 'traffic:step(clk)', 'to_decimal:step(clk)', 'sevenseg:step(clk)', 'debounce:step(clk)']);
});

test('#1530 the operators\' widths and signs (Verilog\'s context widths, $signed, >>>, part-selects, case with a loop; VHDL\'s numeric_std, shifts, mod, a function with a loop, an enumerated state machine with a reset)', { skip: noCC }, () => {
  const V = `module ops(input [7:0] a, input signed [7:0] b, input [3:0] k, input signed [15:0] c, input [2:0] sel,
  output [15:0] y1, output signed [15:0] y2, output [7:0] y3, output y4, output [11:0] y5, output [7:0] y6, output [15:0] y7, output reg [7:0] y8);
  assign y1 = a * b + c;
  assign y2 = $signed(a) * b - (c >>> k);
  assign y3 = {a[3:0], b[7:4]} ^ ~a;
  assign y4 = (b < $signed({1'b0, a})) && |k || ^c;
  assign y5 = {3{k}} + (a << k) - (b >> 2);
  assign y6 = sel[1] ? a / (k | 4'd1) : b % (k + 4'd1);
  assign y7 = c[sel[1:0] * 3 +: 4] + {{8{b[7]}}, b} + (a > b);
  always @* begin
    y8 = 8'h00;
    case (sel)
      3'd0: y8 = a & b;
      3'd1, 3'd2: y8 = a - b;
      3'd3: begin y8 = a; y8[k[2:0]] = 1'b1; end
      default: for (integer i = 0; i < 8; i = i + 1) y8[i] = a[7 - i];
    endcase
  end
endmodule
`;
  same([{ path: 'ops.v', text: V }], 'ops', { n: 200, seed: 9 });
  const VH = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity vops is port (a: in unsigned(7 downto 0); b: in signed(7 downto 0); k: in unsigned(2 downto 0); clk, rst, en: in std_logic;
  y1: out signed(15 downto 0); y2: out unsigned(7 downto 0); y3: out std_logic_vector(7 downto 0); cnt: out unsigned(5 downto 0); y4: out integer range 0 to 255); end;
architecture rtl of vops is
  signal c: unsigned(5 downto 0) := (others => '0');
  type st_t is (IDLE, RUN, STOP); signal st: st_t := IDLE;
  function rev(x: std_logic_vector) return std_logic_vector is variable r: std_logic_vector(x'range); begin for i in x'range loop r(i) := x(x'left - i + x'right); end loop; return r; end;
begin
  y1 <= signed(resize(a, 16)) - resize(b, 16) * to_signed(3, 16)(7 downto 0);
  y2 <= shift_left(a, to_integer(k)) + unsigned(std_logic_vector(b)) when b(7) = '0' else a sll 1;
  y3 <= rev(std_logic_vector(a)) xor std_logic_vector(b);
  y4 <= to_integer(a) mod 7 + to_integer(k);
  process (clk) begin
    if rising_edge(clk) then
      if rst = '1' then c <= (others => '0'); st <= IDLE;
      else
        case st is
          when IDLE => if en = '1' then st <= RUN; end if;
          when RUN => c <= c + 1; if c = 40 then st <= STOP; end if;
          when STOP => if en = '0' then st <= IDLE; c <= c - 3; end if;
        end case;
      end if;
    end if;
  end process;
  cnt <= c;
end;
`;
  const m = same([{ path: 'vops.vhd', text: VH }], 'vops', { n: 200, seed: 9, pick: (nm, j, r) => (nm === 'rst' ? BigInt(j < 2 || r() % 50 === 0 ? 1 : 0) : nm === 'en' ? BigInt(r() % 4 !== 0 ? 1 : 0) : null) });
  assert.equal(m.clock, 'clk');
  assert.match(m.text, /^void vops_step\(vops_t \*s\) \{$/m);
  assert.match(m.text, /^static uint64_t ap_f0_rev\(vops_t \*s, uint64_t a0\) \{$/m);
});

test('#1530 what a C model cannot be: said, with its line', () => {
  const err = (text, top, file = 'd.v') => hdlToCSafe(elaborate(compile([{ path: file, text }]), top)).errors;
  assert.deepEqual(err('module f(input clk, input d, output reg q);\n  always @(negedge clk) q <= d;\nendmodule\n', 'f'), ["a falling edge of 'clk': only rising edges are modelled (line 2, d.v)"]);
  assert.deepEqual(err('module f(input c1, c2, input d, output reg q, r);\n  always @(posedge c1) q <= d;\n  always @(posedge c2) r <= d;\nendmodule\n', 'f'), ["two clocks, 'c1' and 'c2': a C model of one clock only (line 3, d.v)"]);
  assert.deepEqual(err('module f(input [99:0] a, output [99:0] y);\n  assign y = ~a;\nendmodule\n', 'f'), ["'a' has 100 bits: a C model's values have at most 64"]);
  assert.deepEqual(err('module f(input a, output reg y);\n  always begin #5 y = a; end\nendmodule\n', 'f'), ["a wait (a test bench's): it cannot be modelled (line 2)"]);
});

// ---------------- #9694: a case's wildcards, on every value of its inputs
const every = (w) => Array.from({ length: 2 ** w }, (_, h) => ({ h: BigInt(h) }));
/** The model's and the simulator's y on every h: the same, and as `want` says. */
function onEvery(source, w, want = null) {
  const run = runModel([source], 'd', every(w)), s = runSim([source], 'd', run.model, every(w));
  assert.deepEqual(run.lines, s, source.text);
  if (want) assert.equal(s.join(''), want, source.text);
  return run.model.text;
}
const vcase = (body, w = 3, decl = '') => ({ path: 'd.v', text: `module d(input [${w - 1}:0] h, output reg [3:0] y);\n  ${decl}\n  always @* begin\n    y = 4'd0;\n    ${body}\n  end\nendmodule\n` });

const vhdl = (body) => ({ path: 'd.vhd', text: `library ieee; use ieee.std_logic_1164.all;
entity d is port (h: in std_logic_vector(2 downto 0); y: out std_logic_vector(3 downto 0)); end;
architecture rtl of d is begin
  process (all) begin
    ${body}
  end process;
end;
` });const errorsOf = (source) => hdlToCSafe(elaborate(compile([source]), 'd')).errors;

test('#9694 casez and casex: their wildcards in the items, the first item that matches taken', { skip: noCC }, () => {
  const items = "3'b1??: y = 1; 3'b01z: y = 2; 3'b?01: y = 4; default: y = 3;";
  const text = onEvery(vcase(`casez (h) ${items} endcase`), 3, '34221111');
  assert.match(text, /if \(\(s->h & 0x4ULL\) == 0x4ULL\) \{/);
  onEvery(vcase(`casex (h) ${items} endcase`), 3, '34221111');
  // (a priority encoder; the overlapping items in the other order)
  onEvery(vcase("casez (h) 4'b1???: y = 8; 4'b?1??: y = 4; 4'b??1?: y = 2; 4'b???1: y = 1; endcase", 4), 4, '0122444488888888');
  onEvery(vcase("casez (h) 4'b???1: y = 1; 4'b??1?: y = 2; 4'b?1??: y = 4; 4'b1???: y = 8; endcase", 4), 4, '0121412181214121');
  // (an x: a wildcard of casex only; in casez, and an x or a z in case, no value matches it)
  onEvery(vcase("casex (h) 3'b1x?: y = 1; 3'b0z1: y = 2; default: y = 3; endcase"), 3, '32321111');
  onEvery(vcase("casez (h) 3'b1x?: y = 1; 3'b0?1: y = 2; default: y = 3; endcase"), 3, '32323333');
  onEvery(vcase("case (h) 3'b1x0: y = 1; 3'b11z: y = 2; 3'b011: y = 4; default: y = 3; endcase"), 3, '33343333');
  // (every bit a wildcard; several choices of an item; items of joined parts)
  onEvery(vcase("casez (h) 3'b000: y = 1; 3'b???: y = 2; default: y = 3; endcase"), 3, '12222222');
  onEvery(vcase("casez (h) 3'b1?0, 3'b0?1: y = 1; default: y = 3; endcase"), 3, '31311313');
  onEvery(vcase("casez (h) {1'b1, 2'b??}: y = 1; {{2{1'b?}}, 1'b1}: y = 2; default: y = 3; endcase"), 3, '32321111');
  onEvery(vcase("casez (h) P: y = 1; default: y = 3; endcase", 3, "localparam [2:0] P = 3'b?10;"), 3, '33133313');
});

test('#9694 casez and casex: a wildcard in the expression, a constant one, items of other widths and signs, in a function', { skip: noCC }, () => {
  for (const c of ['casez', 'casex']) {
    onEvery(vcase(`${c} ({h[1:0], 1'bz}) 3'b101: y = 1; 3'b01?: y = 2; default: y = 3; endcase`), 3, '32133213');
    onEvery(vcase(`${c} (1'b1) h[2]: y = 1; h[1]: y = 2; h[0]: y = 4; endcase`), 3, '04221111');
    // (an item narrower than the expression, wider than it, and signed: extended as the simulator extends them)
    onEvery(vcase(`${c} (h) 2'b1?: y = 1; 5'b0010?: y = 2; 5'b1????: y = 5; default: y = 3; endcase`), 3);
    onEvery(vcase(`${c} ($signed(h)) 2'sb1?: y = 1; 5'sb000?1: y = 2; default: y = 3; endcase`), 3);
    onEvery(vcase(`${c} ($signed(h)) 2'sb?1: y = 1; 2'sbz0: y = 2; default: y = 3; endcase`), 3);
    onEvery(vcase('y = f(h);', 3, `function [3:0] f(input [2:0] a); ${c} (a) 3'b1??: f = 1; 3'b?1?: f = 2; default: f = 3; endcase endfunction`), 3, '33221111');
  }
  onEvery(vcase("casex ({h[1:0], 1'bx}) 3'b101: y = 1; 3'b01?: y = 2; default: y = 3; endcase"), 3, '32133213');
  onEvery(vcase("casez ({h[1:0], 1'bx}) 3'b101: y = 1; 3'b01?: y = 2; default: y = 3; endcase"), 3, '32333233');
  // (a wildcard only known as it runs: said, never read as a number)
  assert.deepEqual(errorsOf(vcase("casez (h[0] ? 3'bz : h) 3'b110: y = 1; default: y = 3; endcase")), ['a casez with a wildcard chosen at run time cannot be modelled (line 5)']);
});

test('#9694 SystemVerilog\'s case inside and VHDL\'s case?: their wildcards', { skip: noCC }, () => {
  onEvery({ ...vcase("case (h) inside 3'b1??: y = 1; [1:2]: y = 2; default: y = 3; endcase"), path: 'd.sv' }, 3, '32231111');

  onEvery(vhdl('case? h is when "1--" => y <= "0001"; when "01-" => y <= "0010"; when others => y <= "0011"; end case?;'), 3, '33221111');
  // (an X is no wildcard of case?, #9785)
  onEvery(vhdl('case? h is when "1X-" => y <= "0001"; when "01-" => y <= "0010"; when others => y <= "0011"; end case?;'), 3, '33223333');
  // (VHDL's plain case: '-' is a value of its own, which no input has)
  onEvery(vhdl('case h is when "1--" => y <= "0001"; when "010" => y <= "0010"; when others => y <= "0011"; end case;'), 3, '33233333');
});

test('#9694 Verilog\'s === and !== with an x or a z: no value of the model\'s is one', { skip: noCC }, () => {
  const cmp = (e, w = 3) => vcase(`if (${e}) y = 1; else y = 2;`, w);
  for (const k of ["3'b1x0", "3'b1z0", "3'bxxx", "3'bzzz"]) {
    onEvery(cmp(`h === ${k}`), 3, '22222222');
    onEvery(cmp(`${k} !== h`), 3, '11111111');
  }
  onEvery(cmp("h === {2'b1x, h[0]}"), 3, '22222222');
  onEvery(cmp("3'b1x0 === 3'b1x0"), 3, '11111111');
  onEvery(cmp("3'b1x0 === 3'b1z0"), 3, '22222222');
  onEvery(cmp("{h[0], 2'bx1} !== {1'b1, 2'bx1}"), 3, '12121212'.replace(/./g, (c, k) => (k % 2 ? '2' : '1')));
  onEvery(cmp("!(h === 3'b1x0) && h !== 3'd5"), 3, '11111211');
  onEvery(cmp("$signed(h) === 2'sbx1"), 3, '22222222');
  // (known only as it runs: said)
  const said = ['a comparison with an x or a z chosen at run time cannot be modelled (line 5)'];
  assert.deepEqual(errorsOf(cmp("(h[0] ? h : 3'bz) === 3'bz")), said);
  assert.deepEqual(errorsOf(cmp("h === (h | 3'b1x0)")), said);
  // (after a function's body: the line is the comparison's own)
  assert.deepEqual(errorsOf(vcase("y = f(h) + (h === (h | 3'b1x0));", 3, 'function [3:0] f(input [2:0] a);\n begin\n f = a;\n end endfunction')), ['a comparison with an x or a z chosen at run time cannot be modelled (line 8)']);
});

test('#9694 VHDL\'s ?=, ?/= and std_match with a constant\'s -, a wildcard; = and /= with one, a value of its own', { skip: noCC }, () => {
  const cmp = (e) => ({ ...vhdl(`if ${e} then y <= "0001"; else y <= "0010"; end if;`) });
  const both = (a, b, want) => {
    const not = want.replace(/./g, (c) => (c === '1' ? '2' : '1'));
    for (const [l, r] of [[a, b], [b, a]]) {
      onEvery(cmp(`(${l} ?= ${r}) = '1'`), 3, want);
      onEvery(cmp(`(${l} ?/= ${r}) = '1'`), 3, not);
    }
  };
  both('h', '"1-0"', '22221212');
  both('h', '"---"', '11111111');
  both('h', '"0-1"', '21212222');
  both('h', '"110"', '22222212');
  both('h(0)', "'-'", '11111111');
  onEvery(cmp('std_match(h, "1-0")'), 3, '22221212');
  for (const k of ['"1-0"', '"1Z0"', '"XXX"']) {
    onEvery(cmp(`h = ${k}`), 3, '22222222');
    onEvery(cmp(`h /= ${k}`), 3, '11111111');
  }
  // (a - in a value the inputs make, #9708; an X or a Z, no wildcard: never '1', ?/= where a known bit differs; an operator on one: said)
  onEvery(cmp("(h ?= std_logic_vector'('1' & '-' & h(0))) = '1'"), 3, '22221111');
  onEvery(cmp("(h ?= \"1X0\") = '1'"), 3, '22222222');
  onEvery(cmp("(h ?/= \"1Z-\") = '1'"), 3, '11112222');
  onEvery(cmp('std_match(h, "1X0")'), 3, '22222222');
  onEvery(cmp('std_match(h, "0--0")'), 3, '22222222');
  assert.deepEqual(errorsOf(cmp('h = (h or "1-1")')), ['a comparison with an x or a z chosen at run time cannot be modelled (line 5)']);
});

// ---------------- #9703: what is computed on an x or a z, what is not driven, and C's own promotions
test('#9703 a value computed on an x or a z: refused with its line, never read as a number', () => {
  const v = (e) => errorsOf({ path: 'd.v', text: `module d(input [2:0] h, output [3:0] y);\n  assign y = ${e};\nendmodule\n` });
  const said = (what, line = 2) => [`an x or a z ${what} cannot be modelled (line ${line})`];
  for (const k of ["3'b1x0", "3'b1z0"]) {
    for (const o of ['==', '!=', '<', '<=', '>', '>=']) {
      assert.deepEqual(v(`h ${o} ${k}`), said(`in a comparison (${o})`));
      assert.deepEqual(v(`${k} ${o} h`), said(`in a comparison (${o})`));
    }
    for (const o of ['+', '-', '*', '/', '%', '^', '~^']) assert.deepEqual(v(`h ${o} ${k}`), said(`in an operation (${o})`));
    for (const o of ['<<', '>>', '<<<', '>>>']) assert.deepEqual(v(`h ${o} ${k}`), said('as a shift amount'));
    assert.deepEqual(v(`h && ${k}`), said('as a condition'));
    assert.deepEqual(v(`h[0] || ${k}`), said('as a condition'));
  }
  assert.deepEqual(v("1'bx ? h : 3'd5"), said('as a condition'));
  assert.deepEqual(v("h[1'bz]"), said('as an index'));
  assert.deepEqual(v("h[2'b0x +: 2]"), said('as an index'));
  assert.deepEqual(errorsOf(vcase("y[2'b0x] = h[0];")), said('as an index', 5));
  // (on the way: in an operator of an operator, a branch, a concatenation)
  assert.deepEqual(v("~(h & 3'b1x0)"), said('in an operation (~)'));
  assert.deepEqual(v("(h[0] ? h : 3'bx) + 3'd1"), said('in an operation (+)'));
  assert.deepEqual(v("{h[1:0], 1'bx} < 3'd4"), said('in a comparison (<)'));
  assert.deepEqual(errorsOf(vcase("if (h & 3'b1x0) y = 1;")), said('as a condition', 5));
  assert.deepEqual(errorsOf({ path: 'd.vhd', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity d is port (h: in unsigned(2 downto 0); y: out unsigned(2 downto 0)); end;
architecture rtl of d is begin
  y <= h + unsigned'("1-0");
end;
` }), said('in an operation (+)', 4));
});

test('#9703 what is not driven, or unknown and only given: 0 in the model, a comment saying so', { skip: noCC }, () => {
  const zero = (source) => {   // (the simulator's, its x and z as 0)
    const run = runModel([source], 'd', every(3));
    assert.deepEqual(run.lines, runSim([source], 'd', run.model, every(3)).map((l) => l.replace(/[xz]/gi, '0')), source.text);
    return run.model.text;
  };
  const NOTE = '/* not driven (z) in some cases or bits: given as 0 */';
  const v = (e) => ({ path: 'd.v', text: `module d(input [2:0] h, output y, output [3:0] q);\n  assign y = ${e};\n  assign q = {1'b0, h};\nendmodule\n` });
  assert.ok(zero(v("h[0] ? h[1] : 1'bz")).includes(NOTE));
  assert.ok(zero(v("h[0] ? h[1] : h[2] ? 1'b1 : 1'bz")).includes(NOTE));
  assert.ok(zero(v("1'bz")).includes(NOTE));
  assert.ok(!zero(v("h[0] ? h[1] : 1'bx")).includes(NOTE));
  assert.ok(!zero(v('h[0] ? h[1] : h[2]')).includes(NOTE));
  // (& and |: a 0 or a 1 decides, the rest is unknown)
  zero(v("h[0] & 1'bx"));
  zero(v("h[0] | 1'bz"));
  assert.ok(zero({ path: 'd.vhd', text: "library ieee; use ieee.std_logic_1164.all;\nentity d is port (h: in std_logic_vector(2 downto 0); y: out std_logic); end;\narchitecture r of d is begin y <= h(1) when h(0) = '1' else 'Z'; end;\n" }).includes(NOTE));
  // (a z is still no x: told apart by ===)
  onEvery(vcase("if (3'b1z0 === 3'b1x0) y = 1; else y = 2;"), 3, '22222222');
});

test('#9703 8 and 16-bit values multiplied and shifted in 64 bits, never in C\'s int (the undefined-behaviour sanitizer\'s check)', { skip: noCC }, () => {
  const text = `module w(input [15:0] g, input [7:0] a, b, c, d, input [3:0] k, output [15:0] y, output [31:0] p, z, r, output signed [31:0] n);
  assign y = g * g;
  assign p = g * g;
  assign z = {a, b, c, d};
  assign r = {2{g}};
  assign n = $signed(g) * $signed(a);
endmodule
`;
  const big = (nm, j) => (j < 3 ? 0xffffn : null);   // (65535 * 65535, a byte's top bit at bit 31)
  same([{ path: 'w.v', text }], 'w', { n: 80, seed: 3, pick: big });
  same([{ path: 'rot.vhd', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity rot is port (g: in unsigned(15 downto 0); k: in unsigned(3 downto 0); y, z: out unsigned(15 downto 0)); end;
architecture rtl of rot is begin y <= rotate_left(g, to_integer(k)); z <= rotate_right(g, to_integer(k)); end;
` }], 'rot', { n: 80, seed: 3, pick: big });
});

// ---------------- #9721: part of an array's element written, and a part of a variable position
const first = (nm, j, r) => (nm === 'rst' ? BigInt(j === 0 || r() % 40 === 0 ? 1 : 0) : null);   // (a reset first: no x in the simulator's memory)
const mem = (writes, { ports = '', decl = '' } = {}) => ({ path: 'd.v', text: `module d(input clk, rst, input [2:0] i, j, input [2:0] k, input [3:0] v, w, input [1:0] we${ports}, output [15:0] y, z);
  reg [15:0] m [0:5]; integer n; ${decl}
  always @(posedge clk)
    if (rst) for (n = 0; n < 6; n = n + 1) m[n] <= 16'h1234 + n;
    else begin
      ${writes}
    end
  assign y = m[j < 6 ? j : 0], z = m[i < 6 ? i : 0];
endmodule
` });

test('#9721 Verilog: part of an array\'s element written, constant and variable, as the simulator writes it', { skip: noCC }, () => {
  const run = (...a) => same([mem(...a)], 'd', { n: 250, seed: 11, pick: first });
  run('m[i][3:0] <= v;');   // (i of 6 and 7: out of the array, nothing written)
  run('m[i][5] <= v[0];');
  run('m[2][11:8] <= v; m[i][k] <= w[0];');
  run('if (we[0]) m[i][7:0] <= {v, w}; if (we[1]) m[i][15:8] <= {w, v};');   // (byte enables: two parts of an element at one edge)
  run('m[i][7:4] <= v; m[i][5:2] <= w;');   // (the later one wins where they overlap)
  run('m[i][7:4] <= v; m[j][3:0] <= w;');
  run('m[i][k*2 +: 4] <= v;');
  run('m[i][k*3 -: 4] <= v;');   // (partly below bit 0)
  run('m[i][k*3 +: 4] <= v;');   // (partly over bit 15, or wholly)
  run('for (n = 0; n < 2; n = n + 1) if (we[n]) m[i][n*8 +: 8] <= {v, w};');
  run('{m[i][3:0], m[j][15:12]} <= {v, w};');
  run('m[i][3:0] = v; m[i][7:4] = m[i][3:0] + w;');   // (blocking: read back at once)
});

test('#9721 Verilog: a part of a variable position of a signal, at every position; a rising and a falling range', { skip: noCC }, () => {
  const v = (decl, st) => ({ path: 'd.v', text: `module d(input [3:0] k, input [2:0] v, output reg ${decl} y);\n  always @* begin\n    y = 8'ha5;\n    ${st}\n  end\nendmodule\n` });
  for (const decl of ['[7:0]', '[0:7]', '[9:2]']) for (const st of ['y[k +: 3] = v;', 'y[k -: 3] = v;', 'y[k] = v[0];', 'y[4 +: 3] = v;', 'y[4 -: 3] = v;']) {
    const src = [v(decl, st)], vecs = Array.from({ length: 128 }, (_, n) => ({ k: BigInt(n >> 3), v: BigInt(n & 7) }));
    const r = runModel(src, 'd', vecs);
    assert.deepEqual(r.lines, runSim(src, 'd', r.model, vecs), `${decl} ${st}`);
  }
});

test('#9721 VHDL: part of an array\'s element, a part of a part, a null slice; an index out of the array writes nothing', { skip: noCC }, () => {
  const v = (writes, to = '15 downto 0') => ({ path: 'd.vhd', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity d is port (clk: in std_logic; i, j: in unsigned(1 downto 0); k: in unsigned(2 downto 0); v, w: in std_logic_vector(3 downto 0); we: in std_logic_vector(1 downto 0); y, z: out std_logic_vector(15 downto 0)); end;
architecture rtl of d is
  type mem_t is array (0 to 3) of std_logic_vector(${to});
  signal m: mem_t := (others => x"1234");
begin
  process (clk) variable n: integer; begin
    if rising_edge(clk) then
      ${writes}
    end if;
  end process;
  y <= m(to_integer(j)); z <= m(to_integer(i));
end;
` });
  const run = (...a) => same([v(...a)], 'd', { n: 200, seed: 12 });
  run('m(to_integer(i))(3 downto 0) <= v;');
  run('m(to_integer(i))(to_integer(k)) <= v(0);');
  run('m(2)(11 downto 8) <= v; m(to_integer(i))(5) <= w(1);');
  run("if we(0) = '1' then m(to_integer(i))(7 downto 0) <= v & w; end if; if we(1) = '1' then m(to_integer(i))(15 downto 8) <= w & v; end if;");
  run('m(to_integer(i))(to_integer(k) + 3 downto to_integer(k)) <= v;');
  run('m(to_integer(i))(4 to 7) <= v;', '0 to 15');
  run('m(to_integer(i))(11 downto 0)(7 downto 4) <= v; m(to_integer(j))(11 downto 0)(5) <= w(0);');
  // (n = 0: a null slice, nothing written)
  run("n := to_integer(k); if we = \"11\" then m(to_integer(i))(7 downto 0) <= v & w; else m(to_integer(i))(n - 1 downto 0) <= m(to_integer(j))(n - 1 downto 0); end if;");
  run('m(to_integer(i))(to_integer(k) + 7 downto to_integer(k) + 4) <= v;', '19 downto 4');   // (the signals' first values give no width)
  // (out of the array: the simulator stops, the model writes nothing, as for a whole element)
  const m = runModel([v('m(to_integer(k))(3 downto 0) <= v;')], 'd', [{ k: 7n, v: 15n }, { k: 1n, i: 1n, v: 15n }, { k: 4n, i: 1n, j: 3n, v: 0n }]);
  assert.deepEqual(m.lines, ['1234 1234', '1234 123f', '1234 123f']);
});

test('#9721 VHDL: a record\'s fields, each at its own width, whole and in part', { skip: noCC }, () => {
  const src = [{ path: 'd.vhd', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity d is port (clk, en: in std_logic; k: in unsigned(1 downto 0); a: in std_logic_vector(15 downto 0); y: out std_logic_vector(39 downto 0); z: out std_logic_vector(4 downto 0)); end;
architecture rtl of d is
  type bus_t is record ok: std_logic; tag: std_logic_vector(4 downto 0); data: std_logic_vector(39 downto 0); end record;
  signal r: bus_t := (ok => '0', tag => "10101", data => x"123456789a");
begin
  process (clk) begin
    if rising_edge(clk) then
      r.ok <= en;
      if en = '1' then r.tag <= a(4 downto 0); else r.tag(3 downto 2) <= a(1 downto 0); r.tag(to_integer(k)) <= a(5); end if;
      if r.ok = '1' then r.data(39 downto 24) <= a; else r.data(7 downto 0) <= a(15 downto 8); end if;
    end if;
  end process;
  y <= r.data; z <= r.tag;
end;
` }];
  same(src, 'd', { n: 200, seed: 13 });
});

// ---------------- #9733: ports of several values, C's own words, vectors of no bits; #9783: a part past the vector
test('#9733 VHDL: a record\'s and an array\'s ports, in and out, their fields each at its own width', { skip: noCC }, () => {
  const src = [{ path: 'd.vhd', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
package p is
  type req_t is record stb: std_logic; addr: std_logic_vector(3 downto 0); data: std_logic_vector(31 downto 0); end record;
  type rsp_t is record ack: std_logic; data: std_logic_vector(39 downto 0); end record;
  type arr_t is array (2 to 4) of std_logic_vector(8 downto 0);
end;
library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all; use work.p.all;
entity d is port (clk: in std_logic; req: in req_t; a: in arr_t; rsp: out rsp_t; b: out arr_t); end;
architecture rtl of d is begin
  process (clk) begin
    if rising_edge(clk) then
      rsp.ack <= req.stb;
      if req.stb = '1' then rsp.data(31 downto 0) <= req.data; rsp.data(39 downto 36) <= req.addr; else rsp.data(35 downto 32) <= req.addr; end if;
      b(3) <= a(2) xor a(4);
    end if;
  end process;
  b(2) <= a(3); b(4) <= req.addr & a(2)(8 downto 4);
end;` }];
  const r = rng(21), big = (w) => BigInt(Math.abs(r(1 << 16))) * 65537n & ((1n << BigInt(w)) - 1n);
  const vecs = Array.from({ length: 200 }, (_, k) => ({ req: [k < 2 ? BigInt(k) : big(1), big(4), big(32)], a: [big(9), big(9), big(9)] }));
  const m = runModel(src, 'd', vecs), s = runPorts(src, 'd', m.model, vecs);
  assert.deepEqual(m.model.inputs.map((i) => [i.name, i.elems]), [['clk', undefined], ['req', [1, 4, 32]], ['a', [9, 9, 9]]]);
  assert.ok(new Set(s).size > 100, 'the outputs vary');
  assert.deepEqual(m.lines.slice(3), s.slice(3));   // (from the first ones on, the registers written)
});

test('#9733 a signal, a port and a module of a name C keeps for itself; a vector of no bits', { skip: noCC }, () => {
  same([{ path: 'd.v', text: 'module d(input [3:0] register, input [1:0] int, output [3:0] double, output bool);\n  wire [3:0] do, do_;\n  assign do = register + int;\n  assign do_ = ~do;\n  assign double = do_ ^ int;\n  assign bool = &do;\nendmodule\n' }], 'd', { n: 100 });
  const src = [{ path: 'd.vhd', text: `library ieee; use ieee.std_logic_1164.all;
entity d is generic (n: natural := 0); port (a: in std_logic_vector(3 downto 0); e: in std_logic_vector(n - 1 downto 0); y: out std_logic_vector(3 + n downto 0)); end;
architecture rtl of d is begin y <= e & a; end;` }];
  const vecs = Array.from({ length: 16 }, (_, k) => ({ a: BigInt(k) }));
  const m = runModel(src, 'd', vecs);
  assert.deepEqual(m.lines, runPorts(src, 'd', m.model, vecs));
});

test('#9783 Verilog: an indexed part select partly or wholly past its vector', { skip: noCC }, () => {
  for (const [w, at] of [[32, 30], [16, 13], [8, 5]]) for (const dir of ['+:', '-:']) {
    // (bits outside the vector are x: only those inside compared)
    const src = [{ path: 'd.v', text: `module d(input [${w - 1}:0] x, input [5:0] s, output [2:0] y, output [2:0] in);\n  wire [6:0] p = ${at} + s;\n  assign y = x[p ${dir} 3];\n  assign in = ${dir === '+:' ? `{p + 2 < ${w}, p + 1 < ${w}, p < ${w}}` : `{p < ${w}, p - 1 < ${w}, p - 2 < ${w}}`};\nendmodule\n` }];
    const vecs = Array.from({ length: 64 }, (_, k) => ({ x: 0xdeadbeefn, s: BigInt(k) }));
    const m = runModel(src, 'd', vecs), s = runPorts(src, 'd', m.model, vecs);
    m.lines.forEach((l, k) => {
      const [y, inside] = l.split(' ').map((x) => parseInt(x, 16)), p = at + k, lo = dir === '+:' ? p : p - 2;
      const want = [0, 1, 2].reduce((v, i) => v | (lo + i < w && (0xdeadbeefn >> BigInt(lo + i)) & 1n ? 1 << i : 0), 0);
      assert.equal(y & inside, want, `${w} ${dir} ${k}`);
      if (inside === 7) assert.equal(l, s[k]);
    });
  }
});

test('#9734 VHDL: a slice whose bounds come from a signal, read: as many bits as its bounds say', { skip: noCC }, () => {
  const d = (st) => [{ path: 'd.vhd', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity d is port (k: in unsigned(1 downto 0); u: in std_logic_vector(7 downto 0); y: out std_logic_vector(7 downto 0)); end;
architecture rtl of d is begin process (k, u) variable n: integer; begin y <= x"00"; ${st} end process; end;` }];
  for (const st of ['y(3 downto 0) <= u(to_integer(k) + 3 downto to_integer(k));', 'y <= "0101" & u(to_integer(k) + 3 downto to_integer(k));',
    'y(to_integer(k) downto 0) <= u(to_integer(k) downto 0);', 'y(to_integer(k) - 1 downto 0) <= u(to_integer(k) - 1 downto 0);',
    'n := 0; n := to_integer(k); y(n downto 0) <= u(n + 2 downto 2);', 'if u(to_integer(k) + 3 downto to_integer(k)) = "0110" then y <= x"01"; end if;']) same(d(st), 'd', { n: 100 });
});

// ---------------- #9888: values of more than 64 bits: right where their low 64 bits are enough, else refused
const wideV = (ports, body) => [{ path: 'd.v', text: `module d(${ports});\n${body}\nendmodule\n` }];
const wideVhdl = (ports, body) => [{ path: 'd.vhd', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\nentity d is port (${ports}); end;\narchitecture rtl of d is begin\n${body}\nend;\n` }];
const AB = 'input [32:0] a, input [32:0] b, input signed [39:0] c, input [6:0] s, output [7:0] y';
const ABV = 'a, b: in unsigned(32 downto 0); c: in signed(39 downto 0); y: out unsigned(7 downto 0)';

test('#9888 a value of more than 64 bits whose low bits alone are read: the simulator\'s values, no undefined shift', { skip: noCC }, () => {
  same(wideV('input [24:0] p, output [25:0] y', '  assign y = {4{p}};'), 'd');
  same(wideV('input [15:0] p, output [25:0] y', '  assign y = {8{p}};'), 'd');
  for (const e of ['{a[31:0], a[31:0], b} >> 3', '{2{a}}', '{a, b}', '{a, b} >> 56', '{a, b} << 3', '{a, b} << s', '~{a, b} + {b, a} * 3', '-{a, b}',
    's[0] ? {a, b} : {b, a}', '{a, {a, b}} >> 40', '({47\'d0, a} * b) >> 50', '(a + 100\'d0) << s', '{c, 60\'d5}', '{a, 100\'h123456789abcdef0123456789}'])
    same(wideV(AB, `  assign y = ${e};`), 'd');
  // (a part of a wide variable, and a group of targets of more than 64 bits)
  same(wideV('input signed [7:0] a, output [31:0] x, output [31:0] y, output [31:0] z', '  assign {x, y, z} = a;'), 'd');
  same(wideV('input [7:0] a, output [31:0] x, output [39:0] y, output [31:0] z', '  assign {x, y, z} = a;'), 'd');
  for (const e of ['resize(a & a, 8)', 'resize(a(31 downto 0) & a(31 downto 0) & a(31 downto 0), 8)', 'resize(a * b, 8)', 'resize(shift_right(a * b, 50), 8)',
    'resize(shift_left(a * b, 2), 8)', 'unsigned(std_logic_vector(resize(a, 100)(7 downto 0)))']) same(wideVhdl(ABV, `  y <= ${e};`), 'd');
});

test('#9888 a value of more than 64 bits with one of its bits from 64 on read: refused, never wrong', () => {
  const err = (sources) => hdlToCSafe(elaborate(compile(sources), 'd')).errors.map((e) => e.replace(/ \(line.*/, ''));
  const says = (w) => [`a value of ${w} bits: a C model's values have at most 64`];
  assert.deepEqual(err(wideV('input [24:0] p, output [25:0] y', '  assign y = {4{p}} >> 70;')), says(100));
  for (const e of ['{a, b} >> 57', '{a, b} >> s', '{a, b} == 0', '^{a, b}', '!{a, b}', '{a, b} / 3', '{a, b} && s', '{a, b} ? 1 : 2', 's << {a, b}'])
    assert.deepEqual(err(wideV(AB, `  assign y = ${e};`)), says(66), e);
  assert.deepEqual(err(wideV(`${AB}, output [65:0] z`, '  assign y = 0;\n  assign z = 0;')), ["'z' has 66 bits: a C model's values have at most 64"]);
  assert.deepEqual(err(wideV('input [32:0] a, output x, output [64:0] y', '  assign y = 0;')).length, 1);
  assert.deepEqual(err(wideV('input [32:0] a, input [32:0] b, output [32:0] x, output [32:0] y', '  assign {x, y} = {a, b};')), says(66));
  assert.deepEqual(err(wideV(`${AB.replace('output', 'output reg')}`, '  always @* case ({a, b}) 0: y = 1; default: y = 0; endcase')), says(66));
  for (const [e, w] of [['resize(shift_right(a * b, 60), 8)', 66], ['unsigned(resize(c * c, 8))', 80], ['resize(a & b, 8) when a * b > 5 else x"00"', 66]])
    assert.deepEqual(err(wideVhdl(ABV, `  y <= ${e};`)), says(w), e);
});
