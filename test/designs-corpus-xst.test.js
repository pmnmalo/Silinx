// The comparison with ISE's sources in the language XST takes (#6738): each rewrite gives the same design (simulated or
// proved equivalent), and leaves a source that does not need it as it is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate, simulate } from '../core/compile.js';
import { verifyEquivalence } from '../core/verify.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { clog2ForXst, divisorsForXst, expandMacrosForXst, forStepForXst, memorySensitivityForXst, verilogForXst } from './designs-corpus/xst-verilog.mjs';
import { outPortReadsForXst } from './designs-corpus/xst-vhdl.mjs';
import { PROJECT_SHAPERS } from './designs-corpus/quality-cache.mjs';

const v = text => [{ path: 'm.v', lang: 'verilog', text }];
const vhd = text => [{ path: 'm.vhd', lang: 'vhdl', text }];
const diags = (sources, top) => {
  const lib = compile(sources);
  const d = elaborate(lib, top);
  return [...lib.errors, ...d.diags].map(e => `${e.severity} ${e.line}: ${e.message}`);
};
const prints = (sources, top) => {
  const r = simulate(sources, top, { until: 1000 });
  assert.deepEqual(r.errors.map(e => `${e.line} ${e.message}`), []);
  return r.sim.log.filter(e => e.kind === 'print').map(e => e.text);
};
// the rewritten module proved equivalent to the original (compiled apart: the same module names)
const proved = async (orig, xst, top, lang = 'verilog') => {
  const src = text => [{ path: lang === 'verilog' ? 'm.v' : 'm.vhd', lang, text }];
  const r = await verifyEquivalence(src(xst), { top, reference: top, referenceSources: src(orig), depth: 4, run: yosysNode });
  assert.equal(r.status, 'proved', JSON.stringify(r.errors || r.differs));
};

test('clog2ForXst: $clog2 as comparisons, the same values as $clog2 (0 … 2**30 + 1)', () => {
  const xs = [0, 1, 2, 3, 4, 5, 7, 8, 9, 255, 256, 257, 1024, 1025, 2 ** 20, 2 ** 30, 2 ** 30 + 1];
  const tb = `module tb;\n${xs.map((x, i) => `  localparam P${i} = $clog2(${x});`).join('\n')}\n  initial $display("${xs.map(() => '%0d').join(' ')}", ${xs.map((_, i) => `P${i}`).join(', ')});\nendmodule\n`;
  const out = clog2ForXst(tb);
  assert.doesNotMatch(out, /\$clog2/);
  assert.deepEqual(prints(v(out), 'tb'), [xs.map(x => Math.ceil(Math.log2(Math.max(x, 1)))).join(' ')]);
  assert.deepEqual(prints(v(out), 'tb'), prints(v(tb), 'tb'));
  // in a port's range, of a parameter's expression (serv's, axis_fifo's)
  const m = 'module m #(parameter D = 32, W = 2)(input [$clog2(D)-1:0] a, output [$clog2((D*4)/W):0] y);\n  assign y = a;\nendmodule\n';
  assert.match(clog2ForXst(m), /^module m #\(parameter D = 32, W = 2\)\(input \[\(\(D\) <= 1 \? 0 : /);
  assert.deepEqual(diags(v(clog2ForXst(m)), 'm'), []);
  assert.equal(clog2ForXst('module m; // $clog2(4) in a comment\nendmodule\n'), 'module m; // $clog2(4) in a comment\nendmodule\n');
});

// picorv32's: a macro with arguments, `ifdef FORMAL / `else with an `ifdef nested, an empty one
const PICO = `\`ifdef DEBUG
  \`define debug(debug_command) debug_command
\`else
  \`define debug(debug_command)
\`endif

\`ifdef FORMAL
  \`define FORMAL_KEEP (* keep *)
  \`define assert(assert_expr) assert(assert_expr)
\`else
  \`ifdef DEBUGNETS
    \`define FORMAL_KEEP (* keep *)
  \`else
    \`define FORMAL_KEEP
  \`endif
  \`define assert(assert_expr) empty_statement
\`endif
module m(input clk, input a, input b, output reg q);
  task empty_statement; begin end endtask
  always @(posedge clk) begin
    \`assert(!(a || b));
    \`debug($display("a, b: %b %b", a, b);)
    q <= a ^ b;
  end
endmodule
`;

test('expandMacrosForXst: a macro with arguments expanded, the `ifdefs resolved by the file\'s defines', () => {
  const out = expandMacrosForXst(PICO);
  assert.doesNotMatch(out, /`(assert|debug|ifdef|else|endif)\b/);
  assert.match(out, /\n {4}`define FORMAL_KEEP\n/);   // an object-like one stays
  assert.match(out, /\n {4}empty_statement;\n {4}\n {4}q <= a \^ b;/);   // `debug(…) of nothing
  assert.equal(out.split('\n').length, PICO.split('\n').length);   // its lines where they were
  assert.deepEqual(diags(v(out), 'm'), []);
  // DEBUG defined: its branch
  assert.match(expandMacrosForXst(`\`define DEBUG\n${PICO}`), /\n {4}\$display\("a, b: %b %b", a, b\);\n/);
  for (const text of ['module m; `define W 4\n  wire [`W-1:0] x;\nendmodule\n', 'module m;\n`ifdef X\n  wire a;\n`endif\nendmodule\n']) assert.equal(expandMacrosForXst(text), text);
});

test('forStepForXst: a for loop shifting its variable as a while loop, the same values (lfsr.v\'s constant functions)', () => {
  const fn = `module tb;
  function [3:0] ones; input [7:0] x; reg [7:0] mask; begin
    ones = 0;
    for (mask = 8'h80; mask != 0; mask = mask >> 1) begin
      if (x & mask) ones = ones + 1;
    end
  end endfunction
  localparam A = ones(8'b10110001), B = ones(8'hff), C = ones(0);
  initial $display("%0d %0d %0d", A, B, C);
endmodule
`;
  const out = forStepForXst(fn);
  assert.match(out, /begin mask = 8'h80; while \(mask != 0\) begin\n {6}if \(x & mask\) ones = ones \+ 1;\n {4}mask = mask >> 1; end end\n/);
  assert.deepEqual(diags(v(out), 'tb'), []);
  assert.deepEqual(prints(v(out), 'tb'), ['4 8 0']);
  assert.deepEqual(prints(v(fn), 'tb'), ['4 8 0']);
  for (const text of ['module m; integer i; initial for (i = 0; i < 4; i = i + 1) begin end endmodule\n',
    'module m; integer i; initial for (i = 4; i > 0; i = i - 1) begin end endmodule\n']) assert.equal(forStepForXst(text), text);
});

// secworks' W memory: an always @* reads it
const SHA = `module w(input clk, input [3:0] ctr, input [31:0] din, input we, output [31:0] w);
  reg [31 : 0] w_mem [0 : 15];
  reg [31 : 0] w_tmp;
  localparam N = 16;
  assign w = w_tmp;
  always @(posedge clk) if (we) w_mem[ctr] <= din;
  always @*
    begin : select_w
      if (ctr < N - 1)
        w_tmp = w_mem[ctr[3 : 0]];
      else
        w_tmp = 32'h0;
    end
  always @* begin end
endmodule
`;

test('memorySensitivityForXst: an always @* reading a memory gets the other signals it names as its list', async () => {
  const out = memorySensitivityForXst(SHA);
  assert.match(out, /\n {2}always @\(ctr or w_tmp\)\n {4}begin : select_w\n/);
  assert.match(out, /\n {2}always @\* begin end\n/);   // one reading no memory stays
  assert.deepEqual(diags(v(out), 'w'), diags(v(SHA), 'w'));
  await proved(SHA, out, 'w');
  const noMem = SHA.replace(/w_mem\[ctr\[3 : 0\]\]/, 'din');
  assert.equal(memorySensitivityForXst(noMem), noMem);
});

// serv_rf_ram's (#6798): depth's default divides by width's, 0 (XST: HDLCompilers:195 on memory [0:depth-1])
const RF = `module rf
  #(parameter width=0,
    parameter csr_regs=4,
    parameter depth=32*(32+csr_regs)/width)
   (input wire clk, input wire [10:0] waddr, input wire [width-1:0] wdata, input wire wen, input wire [10:0] raddr,
    output reg [width-1:0] rdata);
   localparam K = depth % (width*2), L = 4 / 2; // a / b
   reg [width-1:0] memory [0:depth-1];
   always @(posedge clk) begin
      if (wen) memory[waddr] <= wdata;
      rdata <= memory[raddr] ^ K ^ (L / width);
   end
endmodule
module top(input wire clk, input wire [10:0] waddr, input wire [1:0] wdata, input wire wen, input wire [10:0] raddr,
    output wire [1:0] rdata);
   rf #(.width(2)) r(.clk(clk), .waddr(waddr), .wdata(wdata), .wen(wen), .raddr(raddr), .rdata(rdata));
endmodule
`;

test('divisorsForXst: a parameter\'s default divided by a parameter read as 1 when it is 0, the same design (serv_rf_ram)', async () => {
  const out = divisorsForXst(RF);
  assert.match(out, /\n {4}parameter depth=32\*\(32\+csr_regs\)\/\(\(width\) == 0 \? 1 : \(width\)\)\)\n/);
  assert.match(out, /\n {3}localparam K = depth % \(\(width\*2\) == 0 \? 1 : \(width\*2\)\), L = 4 \/ 2; \/\/ a \/ b\n/);
  assert.match(out, /\^ \(L \/ width\);/);   // not a parameter's: as it is
  // at its defaults, no longer a division by 0: a defined depth (XST's undefined range)
  const tb = 'module tb;\n  parameter width = 0, depth = 32*(32+4)/width;\n  initial $display("%0d", depth);\nendmodule\n';
  assert.deepEqual(prints(v(divisorsForXst(tb)), 'tb'), ['1152']);
  assert.notDeepEqual(prints(v(tb), 'tb'), ['1152']);
  assert.deepEqual(diags(v(out), 'top'), diags(v(RF), 'top'));
  await proved(RF, out, 'top');
  const none = 'module m #(parameter W = 8, D = W * 2)(input [D-1:0] a, output [D-1:0] y);\n  assign y = a / W;\nendmodule\n';
  assert.equal(divisorsForXst(none), none);
  assert.equal(verilogForXst(RF).match(/== 0 \? 1 :/g).length, 2);
});

test('verilogForXst: every rewrite, then the declarations first (#6720)', () => {
  const text = 'module m #(parameter D = 8)(input [$clog2(D)-1:0] a, output [2:0] y);\n  assign y = t;\n  wire [2:0] t = a;\nendmodule\n';
  const out = verilogForXst(text);
  assert.doesNotMatch(out, /\$clog2/);
  assert.match(out, /\nwire \[2:0\] t;\n/);
  assert.deepEqual(diags(v(out), 'm'), []);
});

// nandland's SPI master: an out port read by the architecture
const SPI = `library ieee;
use ieee.std_logic_1164.all;
entity spi is
  port (
    clk      : in  std_logic;
    go       : in  std_logic;
    o_ready  : out std_logic;   -- read below
    o_count  : out std_logic_vector(3 downto 0)
  );
end entity spi;
architecture rtl of spi is
  signal n : std_logic_vector(3 downto 0) := "0000";
begin
  process (clk) begin
    if rising_edge(clk) then
      if o_ready = '1' then
        o_ready <= not go;
        n <= "0000";
      else
        o_ready <= '1';
        n <= "0001";
      end if;
    end if;
  end process;
  o_count <= n;
end architecture rtl;
`;

test('outPortReadsForXst: an out port the architecture reads made through a signal, the same design', async () => {
  const out = outPortReadsForXst(SPI);
  assert.match(out, /architecture rtl of spi is\n {2}-- read by the architecture: a signal for XST \(VHDL-93: an out port cannot be read\)\n {2}signal o_ready_xst : std_logic;\n/);
  assert.match(out, /if o_ready_xst = '1' then\n {8}o_ready_xst <= not go;/);
  assert.match(out, /\n {2}o_count <= n;\no_ready <= o_ready_xst;\nend architecture rtl;/);
  assert.match(out, / {4}o_ready {2}: out std_logic;/);   // the port as it was
  assert.doesNotMatch(out, /o_count_xst/);
  assert.deepEqual(diags(vhd(out), 'spi'), []);
  await proved(SPI, out, 'spi', 'vhdl');
});

test('outPortReadsForXst: written only (an indexed or a field target, a selected assignment, a port map, a component\'s ports) stays', () => {
  const text = `library ieee;
use ieee.std_logic_1164.all;
entity e is
  port (s : in std_logic_vector(1 downto 0); rd, wr : out bit; q : out std_logic_vector(3 downto 0); y : out std_logic);
end e;
architecture a of e is
  component c port (x : in std_logic; y : out std_logic; rd, wr : out bit); end component;
begin
  q(0) <= '1'; q(3 downto 1) <= "000";
  with s select y <= '1' when "00", '0' when others;
  u : c port map (x => '1', y => open, rd => rd, wr => wr);
end a;
`;
  assert.equal(outPortReadsForXst(text), text);
});

test('the comparison\'s projects are keyed by the rewrites too (a change rebuilds them)', () => {
  for (const f of ['xst-verilog.mjs', 'xst-vhdl.mjs', 'declare-first.mjs']) assert.ok(PROJECT_SHAPERS.includes(`test/designs-corpus/${f}`), f);
});
