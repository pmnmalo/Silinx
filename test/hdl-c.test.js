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
import { runModel, runSim } from './hdl-c-helpers.js';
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
  // (a - in a value the inputs make: the simulator matches none; an operator on one: said)
  onEvery(cmp("(h ?= std_logic_vector'('1' & '-' & h(0))) = '1'"), 3, '22222222');
  assert.deepEqual(errorsOf(cmp('h = (h or "1-1")')), ['a comparison with an x or a z chosen at run time cannot be modelled (line 5)']);
});
