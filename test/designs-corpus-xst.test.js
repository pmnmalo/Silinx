// The comparison with ISE's sources in the language XST takes (#6738): each rewrite gives the same design (simulated or
// proved equivalent), and leaves a source that does not need it as it is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compile, elaborate, simulate } from '../core/compile.js';
import { verifyEquivalence } from '../core/verify.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { clog2ForXst, divisorsForXst, expandMacrosForXst, memoryBitWritesForXst, memoryWritesForXst, forStepForXst, memorySensitivityForXst, verilogForXst } from './designs-corpus/xst-verilog.mjs';
import { outPortReadsForXst, librariesForXst, vhdlForXst } from './designs-corpus/xst-vhdl.mjs';
import { PROJECT_SHAPERS } from './designs-corpus/quality-cache.mjs';

const v = text => [{ path: 'm.v', lang: 'verilog', text }];
const vhd = text => [{ path: 'm.vhd', lang: 'vhdl', text }];
const diags = (sources, top) => {
  const lib = compile(sources);
  const d = elaborate(lib, top);
  return [...lib.errors, ...d.diags].map(e => `${e.severity} ${e.line}: ${e.message}`);
};
const prints = (sources, top, until = 1000) => {
  const r = simulate(sources, top, { until });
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

// lfsr.v's (#6798): a bit of a function's memory word assigned, which XST drops (verilog-lfsr-prbs empty in ISE)
const MASKS = `module m(input clk, input [2:0] a, input [3:0] s, input b, output reg [3:0] q, output [3:0] y);
  function [3:0] diag(input [1:0] k);
    reg [3:0] mem [3:0];
    integer i;
    begin
      for (i = 0; i < 4; i = i + 1) begin
        mem[i] = 0;
        mem[i][i] = 1'b1;
        mem[i] [3-i] = 2'b10;
      end
      if (mem[k][k] == 1'b1) diag = mem[k] ^ {mem[k][3:2], 2'b01};
      else diag = 0;
    end
  endfunction
  reg [3:0] r [7:0];
  always @(posedge clk) begin
    r[a][s[1:0]] <= b;
    r[a][3:2] <= s[3:2];
    q <= r[a] ^ diag(a[1:0]);
  end
  assign y = diag(2'd2);
endmodule
`;

test('memoryBitWritesForXst: a bit of a memory\'s word assigned as the whole word, that bit changed, the same design', async () => {
  const out = memoryBitWritesForXst(MASKS);
  assert.match(out, /\n {8}mem\[i\] = \(mem\[i\] & ~\(1'b1 << \(i\)\)\) \| \(\(\(1'b1\) & 1'b1\) << \(i\)\);\n/);
  // (a space between the brackets, a value wider than the bit: its LSB, as the bit's assignment; <= below)
  assert.match(out, /\n {8}mem\[i\] = \(mem\[i\] & ~\(1'b1 << \(3-i\)\)\) \| \(\(\(2'b10\) & 1'b1\) << \(3-i\)\);\n/);
  assert.match(out, /\n {4}r\[a\] <= \(r\[a\] & ~\(1'b1 << \(s\[1:0\]\)\)\) \| \(\(\(b\) & 1'b1\) << \(s\[1:0\]\)\);\n/);
  // a part select, a read, a comparison stay
  assert.match(out, /\n {4}r\[a\]\[3:2\] <= s\[3:2\];\n/);
  assert.match(out, /if \(mem\[k\]\[k\] == 1'b1\) diag = mem\[k\] \^ \{mem\[k\]\[3:2\], 2'b01\};/);
  assert.deepEqual(diags(v(out), 'm'), diags(v(MASKS), 'm'));
  await proved(MASKS, out, 'm');
  // the values: what the diagonal gives (and nothing, the writes dropped as XST did)
  const tb = 'module tb; wire [3:0] q, y; m u(.clk(1\'b0), .a(3\'d0), .s(4\'d0), .b(1\'b0), .q(q), .y(y)); initial #1 $display("%b", y); endmodule\n';
  assert.deepEqual(prints(v(out + tb), 'tb'), ['0001']);
  assert.deepEqual(prints(v(MASKS + tb), 'tb'), ['0001']);
  assert.deepEqual(prints(v(MASKS.replace(/mem\[i\]\[i\] = 1'b1;/, '') + tb), 'tb'), ['0000']);
  const none = 'module n(input [1:0] a, output reg [3:0] q); reg [3:0] w; always @* begin w = 0; w[a] = 1\'b1; q = w; end endmodule\n';
  assert.equal(memoryBitWritesForXst(none), none);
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

// axis_fifo's (#6835): a FIFO's memory written under several conditions in the block of its pointers and flags, its
// reset last, read into a register (XST: Xst:738, the memory as flip-flops)
const FIFO = `module f(input clk, input rst, input [7:0] d, input push, input drop, input pop, output [7:0] q, output [2:0] n);
  reg [7:0] mem [7:0];
  reg [3:0] wr = 0, rd = 0;
  reg [7:0] out = 0;
  reg dropping = 0;
  wire full = wr == (rd ^ 4'b1000);
  assign q = out;
  assign n = wr[2:0] - rd[2:0];
  always @(posedge clk) begin
    if (push && !full) begin
      if (dropping) begin
        if (!drop) dropping <= 1'b0;   // the end of a dropped one: stored
        mem[wr[2:0]] <= d;
        wr <= wr + 1;
      end else if (drop) begin
        dropping <= 1'b1;
      end else begin
        mem[wr[2:0]] <= d;   // stored
        wr <= wr + 1;
      end
    end
    if (rst) begin
      wr <= 0;
      dropping <= 1'b0;
    end
  end
  always @(posedge clk) begin
    if (pop && rd != wr) begin
      out <= mem[rd[2:0]];
      rd <= rd + 1;
    end
    if (rst) rd <= 0;
  end
endmodule
`;
// the FIFO driven: pushes (some dropped), pops, a reset; what it gives out
const FIFO_TB = `module tb;
  reg clk = 0, rst = 0, push = 0, drop = 0, pop = 0; reg [7:0] d = 0; wire [7:0] q; wire [2:0] n; integer k;
  f u(.clk(clk), .rst(rst), .d(d), .push(push), .drop(drop), .pop(pop), .q(q), .n(n));
  always #5 clk = ~clk;
  initial begin
    for (k = 0; k < 24; k = k + 1) begin
      @(negedge clk); d = k * 7 + 3; push = k % 3 != 2; drop = k % 5 == 1; pop = k > 4 && k % 2 == 0; rst = k == 17;
      @(posedge clk); #1 $display("%0d %h %0d", k, q, n);
    end
    $finish;
  end
endmodule
`;

test('memoryWritesForXst: a memory\'s writes in a block of their own, their enable from a copy of the block\'s conditions, the same design (#6835)', async () => {
  const out = memoryWritesForXst(FIFO);
  // the writes out of the block, the copy computing their enable, the write in XST's template
  assert.equal(out.match(/mem\[wr\[2:0\]\] <= d;/g).length, 1);
  assert.match(out, /\n {8}begin end\n {8}wr <= wr \+ 1;\n/);
  assert.match(out, /\nreg xst_we_0;\nalways @\* begin\nxst_we_0 = 1'b0;\nbegin\n    if \(push && !full\) begin\n      if \(dropping\) begin\n {8}if \(!drop\) begin end   \/\/ the end of a dropped one: stored\n {8}xst_we_0 = 1'b1;\n {8}begin end\n/);
  assert.match(out, /\nend\nalways @\(posedge clk\) if \(xst_we_0\) mem\[wr\[2:0\]\] <= d;\n/);
  assert.deepEqual(diags(v(out), 'f'), []);
  await proved(FIFO, out, 'f');
  const expected = prints(v(FIFO + FIFO_TB), 'tb', 1e7);
  assert.equal(expected.length, 24);
  assert.deepEqual(prints(v(out + FIFO_TB), 'tb', 1e7), expected);
  // as it is: a write at another address or of other data, a blocking assignment or a loop in the block, the memory
  // written in another block too
  for (const text of [FIFO.replace('mem[wr[2:0]] <= d;   // stored', 'mem[rd[2:0]] <= d;'), FIFO.replace('mem[wr[2:0]] <= d;   // stored', 'mem[wr[2:0]] <= ~d;'),
    FIFO.replace('      dropping <= 1\'b0;\n    end\n  end', '      dropping = 1\'b0;\n    end\n  end'),
    FIFO.replace('    if (rst) begin\n      wr <= 0;', '    for (k = 0; k < 1; k = k + 1) begin end\n    if (rst) begin\n      wr <= 0;').replace('reg dropping = 0;', 'reg dropping = 0; integer k;'),
    FIFO.replace('      rd <= rd + 1;', '      rd <= rd + 1;\n      mem[rd[2:0]] <= 0;')]) {
    assert.notEqual(text, FIFO);
    assert.equal(memoryWritesForXst(text), text);
  }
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

// #6833 (CodeQL js/redos): a read followed by many ')(' backtracked exponentially in the target's selectors (one group
// per index: 22 took 1.5 s, each two more four times that); one span of indexes now, the same targets
test('outPortReadsForXst: a read followed by many )( at once', () => {
  const entity = 'entity e is\n  port (a : in bit; q : out bit);\nend e;\narchitecture r of e is\n';
  const t = Date.now();
  assert.equal(outPortReadsForXst(`${entity}begin\n  q()${')('.repeat(40)};\nend r;\n`), `${entity}  -- read by the architecture: a signal for XST (VHDL-93: an out port cannot be read)
  signal q_xst : bit;
begin
  q_xst()${')('.repeat(40)};
q <= q_xst;
end r;
`);
  assert.ok(Date.now() - t < 1000, `${Date.now() - t} ms`);
  // a target's fields and indexes, after and between them, still a write
  const text = `${entity}begin\n  q.f(1)(2).g(3).h <= a;\nend r;\n`;
  assert.equal(outPortReadsForXst(text), text);
});

// #6892: neorv32's sources are in its own library (library neorv32; use neorv32.neorv32_package.all; entity
// neorv32.x); ISE's project puts every source in work, and XST stopped at HDLParsers:3317 "Library neorv32 cannot be found".
const LIB_PKG = `library ieee;
use ieee.std_logic_1164.all;
package p is
  constant K : std_logic_vector(3 downto 0) := "0101";
end package p;
`;
const LIB_INC = `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
library mylib;
use mylib.p.all;
entity inc is
  port (a : in std_logic_vector(3 downto 0); y : out std_logic_vector(3 downto 0));
end entity inc;
architecture rtl of inc is
begin
  y <= std_logic_vector(unsigned(a) + 1) xor K;
end architecture rtl;
`;
const LIB_TOP = `library ieee, mylib;
use ieee.std_logic_1164.all;
use mylib.p.all;
entity top is
  port (a : in std_logic_vector(3 downto 0); y, z : out std_logic_vector(3 downto 0));
end entity top;
architecture rtl of top is
begin
  u : entity mylib.inc port map (a => a, y => y);
  z <= mylib . p.K;   -- mylib.p in a comment stays
  assert a /= "1111" report "mylib.p in a string stays" severity note;
end architecture rtl;
`;

test('librariesForXst: a design\'s own library read as work, the same design', async () => {
  assert.equal(librariesForXst(LIB_INC), LIB_INC.replace('library mylib;', '').replace('use mylib.p.all', 'use work.p.all'));
  const top = librariesForXst(LIB_TOP);
  assert.match(top, /^library ieee;\nuse ieee\.std_logic_1164\.all;\nuse work\.p\.all;\n/);
  assert.match(top, /u : entity work\.inc port map/);
  assert.match(top, /z <= work \. p\.K; {3}-- mylib\.p in a comment stays\n/);
  assert.match(top, /report "mylib\.p in a string stays"/);
  // the standard libraries, Xilinx's and work stay; a source naming none of its own is returned as it is
  for (const t of [SPI, LIB_PKG, 'library ieee, unisim, work;\nuse unisim.vcomponents.all;\nuse work.p.all;\n']) assert.equal(librariesForXst(t), t);
  assert.equal(vhdlForXst(LIB_INC), librariesForXst(LIB_INC));
  const files = (inc, t) => [{ path: 'p.vhd', lang: 'vhdl', text: LIB_PKG }, { path: 'inc.vhd', lang: 'vhdl', text: inc }, { path: 'top.vhd', lang: 'vhdl', text: t }];
  const xst = files(librariesForXst(LIB_INC), top);
  assert.deepEqual(diags(xst, 'top'), []);
  const r = await verifyEquivalence(xst, { top: 'top', reference: 'top', referenceSources: files(LIB_INC, LIB_TOP), depth: 2, run: yosysNode });
  assert.equal(r.status, 'proved', JSON.stringify(r.errors || r.differs));
});

test('the comparison\'s projects are keyed by the rewrites too (a change rebuilds them)', () => {
  for (const f of ['xst-verilog.mjs', 'xst-vhdl.mjs', 'declare-first.mjs']) assert.ok(PROJECT_SHAPERS.includes(`test/designs-corpus/${f}`), f);
});

// vtr_memories.v's dual_port_ram (#7008): in one block, its two write ports made XST build its memory as flip-flops
// (mkPktMerge: 8151 of them, 5808 slices); in XST's template, a block per port, the same RAM while the ports do not
// write the same word at once (undefined in a block RAM, the old model's port 2 winning)
const DPRAM_ONE_BLOCK = `module dual_port_ram #(parameter ADDR_WIDTH = 1, parameter DATA_WIDTH = 1) (
  input wire clk, input wire [ADDR_WIDTH-1:0] addr1, input wire [ADDR_WIDTH-1:0] addr2, input wire we1, input wire we2,
  input wire [DATA_WIDTH-1:0] data1, input wire [DATA_WIDTH-1:0] data2, output reg [DATA_WIDTH-1:0] out1, output reg [DATA_WIDTH-1:0] out2);
  reg [DATA_WIDTH-1:0] mem [0:(1 << ADDR_WIDTH) - 1];
  always @(posedge clk) begin
    if (we1) mem[addr1] <= data1;
    if (we2) mem[addr2] <= data2;
    out1 <= mem[addr1];
    out2 <= mem[addr2];
  end
endmodule
`;
// the RAM's ports, port 2's write held off when both write the same word
const DPRAM_TOP = `module t(input clk, input [1:0] a1, input [1:0] a2, input w1, input w2, input [2:0] d1, input [2:0] d2, output [2:0] q1, output [2:0] q2);
  dual_port_ram #(.ADDR_WIDTH(2), .DATA_WIDTH(3)) r(.clk(clk), .addr1(a1), .addr2(a2), .we1(w1), .we2(w2 && !(w1 && a1 == a2)),
    .data1(d1), .data2(d2), .out1(q1), .out2(q2));
endmodule
`;
test('vtr_memories.v: dual_port_ram a block per port (XST\'s template), the same RAM as in one block', async () => {
  const text = fs.readFileSync(new URL('./designs-corpus/wrappers/vtr_memories.v', import.meta.url), 'utf8');
  const dp = text.slice(text.indexOf('module dual_port_ram'));
  const blocks = dp.split(/always @\(posedge clk\)/).slice(1);
  assert.equal(blocks.length, 2);
  assert.match(blocks[0], /^ begin\n {4}if \(we1\) mem\[addr1\] <= data1;\n {4}out1 <= mem\[addr1\];\n {2}end/);
  assert.match(blocks[1], /^ begin\n {4}if \(we2\) mem\[addr2\] <= data2;\n {4}out2 <= mem\[addr2\];\n {2}end/);
  const src = ram => [{ path: 'm.v', lang: 'verilog', text: ram }, { path: 't.v', lang: 'verilog', text: DPRAM_TOP }];
  assert.deepEqual(diags(src(text), 't'), []);
  const r = await verifyEquivalence(src(text), { top: 't', reference: 't', referenceSources: src(DPRAM_ONE_BLOCK), depth: 6, run: yosysNode });
  assert.equal(r.status, 'proved', JSON.stringify(r.errors || r.differs));
  assert.deepEqual(r.warnings, []);
  // the check sees a difference: port 2's write not held off, the old model's port 2 wins, the new one's undefined
  const free = [{ path: 'm.v', lang: 'verilog', text }, { path: 't.v', lang: 'verilog', text: DPRAM_TOP.replace(' && !(w1 && a1 == a2)', '') }];
  const ref = [{ path: 'm.v', lang: 'verilog', text: DPRAM_ONE_BLOCK }, free[1]];
  assert.equal((await verifyEquivalence(free, { top: 't', reference: 't', referenceSources: ref, depth: 6, run: yosysNode })).status, 'failed');
});
