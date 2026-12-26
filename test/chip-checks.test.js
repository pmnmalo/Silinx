// A design checked for a chip (#11127, core/chip-checks.js, core/chip-reset.js): each case of the study (#11108) in VHDL and in
// Verilog, its exact messages with their lines, or none; the reset found or asked for; the examples refused for what the
// study found by hand, a design with a reset everywhere accepted, its flat Verilog given.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../core/c-hdl-ready.js';
import { chipCheck, MEMORY_LIMIT } from '../core/chip-checks.js';
import { resetCheck } from '../core/chip-reset.js';
import { compile, elaborate } from '../core/compile.js';
import { example } from '../scripts/example-project.mjs';

const vhdl = (ports, decls, body) => ({ path: 'm.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity m is port (${ports}); end m;
architecture a of m is
${decls}
begin
${body}
end a;
` });
const verilog = (ports, body) => ({ path: 'm.v', lang: 'verilog', text: `module m (${ports});\n${body}\nendmodule\n` });
const said = r => [...r.diags.map(d => `${d.severity} ${d.check} ${d.line}: ${d.message}`), ...r.notes];
const check = (src, o) => { const r = chipCheck([src].flat(), 'm', o); assert.equal(r.ok, !r.diags.some(d => d.severity === 'error')); assert.equal(!!r.input, r.ok, 'the flat Verilog of an accepted design alone'); return said(r); };
const both = (name, V, L, want) => test(name, () => { assert.deepEqual(check(V), want('vhdl')); assert.deepEqual(check(L), want('verilog')); });
const HIGH = 'The reset is rst, active high.';
const noReset = (n, line, why = 'the design has no reset input that sets it.') => `error chip-no-reset ${line}: Register <${n}> has a known value at the start of the simulation, and an unknown one on a chip: ${why}`;

both('#11127 a register with an initial value and no reset is refused',
  vhdl('clk : in std_logic; q : out std_logic_vector(3 downto 0)', '  signal c : unsigned(3 downto 0) := "0101";', '  process (clk) begin if rising_edge(clk) then c <= c + 1; end if; end process;\n  q <= std_logic_vector(c);'),
  verilog('input clk, output [3:0] q', "  reg [3:0] c = 4'd5;\n  assign q = c;\n  always @(posedge clk) c <= c + 1'b1;"),
  l => [noReset('c', l === 'vhdl' ? 4 : 2)]);

both('#11127 the same register, set by a reset: accepted, the reset said',
  vhdl('clk, rst : in std_logic; q : out std_logic_vector(3 downto 0)', '  signal c : unsigned(3 downto 0) := "0101";', "  process (clk) begin if rising_edge(clk) then if rst = '1' then c <= \"0101\"; else c <= c + 1; end if; end if; end process;\n  q <= std_logic_vector(c);"),
  verilog('input clk, input rst, output [3:0] q', "  reg [3:0] c = 4'd5;\n  assign q = c;\n  always @(posedge clk) if (rst) c <= 4'd5; else c <= c + 1'b1;"),
  () => [HIGH]);

both('#11127 a reset active low, asynchronous, through a synchronizer: found; a register it leaves out: refused',
  vhdl('clk, rst_n : in std_logic; q, p : out std_logic', "  signal s1, s2, a, b : std_logic := '0';", "  process (clk, rst_n) begin if rst_n = '0' then s1 <= '0'; s2 <= '0'; elsif rising_edge(clk) then s1 <= '1'; s2 <= s1; end if; end process;\n  process (clk) begin if rising_edge(clk) then b <= not b; if s2 = '0' then a <= '0'; else a <= not a; end if; end if; end process;\n  q <= a; p <= b;"),
  verilog('input clk, input rst_n, output q, output p', "  reg s1 = 0, s2 = 0, a = 0, b = 0;\n  assign q = a, p = b;\n  always @(posedge clk or negedge rst_n) if (!rst_n) begin s1 <= 0; s2 <= 0; end else begin s1 <= 1; s2 <= s1; end\n  always @(posedge clk) begin b <= ~b; if (!s2) a <= 0; else a <= ~a; end"),
  l => [noReset('b', l === 'vhdl' ? 4 : 2, 'the reset rst_n does not set it.'), 'The reset is rst_n, active low.']);

both('#11127 a reset made by a counter from its initial value is refused, with what it resets',
  vhdl('clk : in std_logic; q : out std_logic_vector(3 downto 0)', '  signal boot : unsigned(1 downto 0) := "00";\n  signal c : unsigned(3 downto 0);', '  process (clk) begin if rising_edge(clk) then\n    if boot /= "11" then boot <= boot + 1; c <= "0000"; else c <= c + 1; end if;\n  end if; end process;\n  q <= std_logic_vector(c);'),
  verilog('input clk, output [3:0] q', "  reg [1:0] boot = 0;\n  reg [3:0] c;\n  assign q = c;\n  always @(posedge clk) if (boot != 2'd3) begin boot <= boot + 1'b1; c <= 0; end else c <= c + 1'b1;"),
  l => [`error chip-power-up ${l === 'vhdl' ? 4 : 2}: Register <boot> makes the reset of a register (c) by counting from its initial value, which a chip does not have: reset them from an input.`]);

both('#11127 inputs through registers with initial values and no reset: accepted, their value is the input\'s after two clocks',
  vhdl('clk, d : in std_logic; q : out std_logic', "  signal a, b : std_logic := '0';", '  process (clk) begin if rising_edge(clk) then a <= d; b <= a; end if; end process;\n  q <= b;'),
  verilog('input clk, input d, output q', '  reg a = 0, b = 0;\n  assign q = b;\n  always @(posedge clk) begin a <= d; b <= a; end'), () => []);

const MEM = (n, w) => `Memory <mem> (${n} x ${w}) becomes ${n * w} flip-flops on a chip, about`;
const ram = (l, addr, init) => (l === 'vhdl'
  ? vhdl(`clk, we : in std_logic; a : in std_logic_vector(${addr - 1} downto 0); d : in std_logic_vector(7 downto 0); q : out std_logic_vector(7 downto 0)`, `  type t is array (0 to ${2 ** addr - 1}) of std_logic_vector(7 downto 0);\n  signal mem : t${init ? ' := (others => x"3C")' : ''};`, "  process (clk) begin if rising_edge(clk) then if we = '1' then mem(to_integer(unsigned(a))) <= d; end if; q <= mem(to_integer(unsigned(a))); end if; end process;")
  : verilog(`input clk, input we, input [${addr - 1}:0] a, input [7:0] d, output reg [7:0] q`, `  integer i;\n  reg [7:0] mem [0:${2 ** addr - 1}];\n${init ? `  initial for (i = 0; i < ${2 ** addr}; i = i + 1) mem[i] = 8'h3C;\n` : ''}  always @(posedge clk) begin if (we) mem[a] <= d; q <= mem[a]; end`));
const memLine = l => (l === 'vhdl' ? 5 : 3);
both('#11127 a written memory: a warning with its area', ram('vhdl', 4), ram('verilog', 4), l => [`warning chip-memory ${memLine(l)}: ${MEM(16, 8)} 4900 um2 on SKY130.`]);
both('#11127 a written memory of 1 KB, the limit: a warning', ram('vhdl', 10), ram('verilog', 10), l => [`warning chip-memory ${memLine(l)}: ${MEM(1024, 8)} 0.31 mm2 on SKY130.`]);
both('#11127 a written memory past the limit: refused', ram('vhdl', 11), ram('verilog', 11),
  l => [`warning chip-memory ${memLine(l)}: ${MEM(2048, 8)} 0.62 mm2 on SKY130.`, `error chip-memory-size ${memLine(l)}: The design's written memories hold 16384 bits, all flip-flops on a chip: at most ${MEMORY_LIMIT}.`]);

test('#11127 a written memory with first contents is refused, in VHDL and in Verilog', () => {
  for (const l of ['vhdl', 'verilog']) {
    const r = check(ram(l, 4, true));
    assert.deepEqual(r.filter(x => /mem>/.test(x)), [`warning chip-memory ${memLine(l)}: ${MEM(16, 8)} 4900 um2 on SKY130.`,
      `error chip-memory-contents ${memLine(l)}: Memory <mem> is written and has first contents, which a chip loses: make it a constant, or have the design write them after its reset.`]);
  }
});

both('#11127 a ROM is accepted, no message',
  vhdl('clk : in std_logic; a : in std_logic_vector(1 downto 0); q : out std_logic_vector(3 downto 0)', '  type t is array (0 to 3) of std_logic_vector(3 downto 0);\n  constant rom : t := (x"1", x"4", x"9", x"0");', '  process (clk) begin if rising_edge(clk) then q <= rom(to_integer(unsigned(a))); end if; end process;'),
  verilog('input clk, input [1:0] a, output reg [3:0] q', "  reg [3:0] rom [0:3];\n  initial begin rom[0] = 1; rom[1] = 4; rom[2] = 9; rom[3] = 0; end\n  always @(posedge clk) q <= rom[a];"), () => []);

both('#11127 a vendor\'s primitive is refused by its name; the registers of a clock through a buffer checked all the same',
  { path: 'm.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all;
library unisim; use unisim.vcomponents.all;
entity m is port (clk : in std_logic; q : out std_logic); end m;
architecture a of m is
  signal c : std_logic; signal r : std_logic := '0';
begin
  b : BUFG port map (I => clk, O => c);
  process (c) begin if rising_edge(c) then r <= not r; end if; end process;
  q <= r;
end a;
` },
  verilog('input clk, output q', '  wire c; reg r = 0;\n  assign q = r;\n  BUFG b (.I(clk), .O(c));\n  always @(posedge c) r <= ~r;'),
  l => [`error chip-primitive ${l === 'vhdl' ? 7 : 4}: Instance <b>: <BUFG> is a part of an FPGA; a chip has none. Describe what it does in the design's own HDL.`, noReset('r', l === 'vhdl' ? 5 : 2)]);

both('#11127 an asynchronous load of a value that is not constant is refused',
  vhdl('clk, l, d, v : in std_logic; q : out std_logic', '', "  process (clk, l, v) begin\n    if l = '1' then q <= v;\n    elsif rising_edge(clk) then q <= d; end if;\n  end process;"),
  verilog('input clk, input l, input d, input v, output reg q', '  always @(posedge clk or posedge l)\n    if (l) q <= v; else q <= d;'),
  l => [`error chip-async-load ${l === 'vhdl' ? 7 : 3}: Register <q> is loaded asynchronously with a value that is not constant: no cell of the chip does it. Load it on the clock edge.`]);

both('#11127 an asynchronous set and reset together are accepted',
  vhdl('clk, r, s, d : in std_logic; q : out std_logic', '', "  process (clk, r, s) begin if r = '1' then q <= '0'; elsif s = '1' then q <= '1'; elsif rising_edge(clk) then q <= d; end if; end process;"),
  verilog('input clk, input r, input s, input d, output reg q', '  always @(posedge clk or posedge r or posedge s) if (r) q <= 0; else if (s) q <= 1; else q <= d;'), () => []);

both('#11127 a latch: a warning',
  vhdl('g, d : in std_logic; q : out std_logic', '', "  process (g, d) begin if g = '1' then q <= d; end if; end process;"),
  verilog('input g, input d, output reg q', '  always @* if (g) q = d;'),
  l => [`warning chip-latch ${l === 'vhdl' ? 6 : 2}: Signal <q> is a latch: LibreLane stops at one unless the project says it is meant.`]);

both('#11127 a three-state port: a warning',
  vhdl('oe, d : in std_logic; p : inout std_logic; q : out std_logic', '', "  p <= d when oe = '1' else 'Z';\n  q <= p;"),
  verilog('input oe, input d, inout p, output q', "  assign p = oe ? d : 1'bz;\n  assign q = p;"),
  l => [`warning chip-tristate ${l === 'vhdl' ? 6 : 2}: Signal <p> is three-state: it takes three-state cells, and Tiny Tapeout's bidirectional pins need an output enable (uio_oe) in place of it.`]);

both('#11127 an output with no driver, or some of its bits, is refused',
  vhdl('a : in std_logic; y, z : out std_logic; w : out std_logic_vector(3 downto 0)', '', '  y <= a;\n  w(0) <= a; w(2) <= a;'),
  verilog('input a, output y, output z, output [3:0] w', '  assign y = a;\n  assign w[0] = a, w[2] = a;'),
  l => [`error chip-undriven ${l === 'vhdl' ? 2 : 1}: Output <z> has no driver.`, `error chip-undriven ${l === 'vhdl' ? 2 : 1}: Output <w> has no driver for 2 of its 4 bits.`]);

both('#11127 a clock made by logic: a warning',
  vhdl('clk, rst, d : in std_logic; q : out std_logic', '  signal c : std_logic;', "  process (clk) begin if rising_edge(clk) then if rst = '1' then c <= '0'; else c <= not c; end if; end if; end process;\n  process (c) begin if rising_edge(c) then q <= d; end if; end process;"),
  verilog('input clk, input rst, input d, output reg q', '  reg c;\n  always @(posedge clk) if (rst) c <= 0; else c <= ~c;\n  always @(posedge c) q <= d;'),
  l => [`warning chip-clock ${l === 'vhdl' ? 7 : 4}: Signal <c> is a clock made by logic: the chip's timing is checked for the clocks that come from a pin.`]);

both('#11127 a multiplier: its area said',
  vhdl('a, b : in std_logic_vector(15 downto 0); p : out std_logic_vector(31 downto 0)', '', '  p <= std_logic_vector(unsigned(a) * unsigned(b));'),
  verilog('input [15:0] a, input [15:0] b, output [31:0] p', '  assign p = a * b;'),
  l => [`"m.${l === 'vhdl' ? 'vhd' : 'v'}" Line ${l === 'vhdl' ? 6 : 2}: a 16 x 16 multiplier, about 8600 um2 on SKY130.`]);

test('#11127 a VHDL process variable: one that keeps its value is a register, one assigned before it is read is not', () => {
  const src = (init, tmp) => vhdl('clk, rst : in std_logic; q : out std_logic', '', `  process (clk)
    variable n : integer range 0 to 9 := 3;
    variable t : integer range 0 to 15;
  begin if rising_edge(clk) then
    if rst = '1' then ${init} q <= '0';
    else ${tmp} if t = 9 then n := 0; q <= '1'; else n := t; q <= '0'; end if; end if;
  end if; end process;`);
  assert.deepEqual(check(src('n := 0;', 't := n + 1;')), [HIGH]);
  assert.deepEqual(check(src('', 't := n + 1;')), [noReset('n', 6)]);
});

test('#11127 a state machine of an enumeration, its state left out of the reset, is refused; in it, accepted', () => {
  const src = r => vhdl('clk, rst, go : in std_logic; q : out std_logic', '  type st is (idle, run, stop);\n  signal s : st;\n  signal k : std_logic;', `  process (clk) begin if rising_edge(clk) then
    if rst = '1' then k <= '0'; ${r} else k <= not k;
      case s is when idle => if go = '1' then s <= run; end if; when run => s <= stop; when stop => s <= idle; end case;
    end if; end if; end process;
  q <= k when s = run else '0';`);
  assert.deepEqual(check(src('s <= idle;')), [HIGH]);
  assert.deepEqual(check(src(''), { reset: { port: 'rst' } }), [noReset('s', 5, 'the reset rst does not set it.'), HIGH]);
});

test('#11127 the reset asked for: its bit, its level, either when not said; one the design has not refused', () => {
  const src = verilog('input clk, input [1:0] b, output reg [3:0] q = 0', "  always @(posedge clk) if (!b[1]) q <= 0; else q <= q + 1'b1;");
  assert.deepEqual(check(src), ['The reset is b[1], active low.']);
  assert.deepEqual(check(src, { reset: { port: 'b[1]' } }), ['The reset is b[1], active low.']);
  assert.deepEqual(check(src, { reset: { port: 'B(1)', high: false } }), ['The reset is b[1], active low.']);
  assert.deepEqual(check(src, { reset: { port: 'b[1]', high: true } }), [noReset('q', 1, 'the reset b[1] does not set it.'), 'The reset is b[1], active high.']);
  assert.deepEqual(check(src, { reset: { port: 'b[0]', high: true } }), [noReset('q', 1, 'the reset b[0] does not set it.'), 'The reset is b[0], active high.']);
  assert.throws(() => check(src, { reset: { port: 'rst' } }), { message: "reset: the design has no one-bit input 'rst'" });
});

test('#11127 power-ups that stop the simulation (an index out of its range) are drawn again; when all do, a warning', () => {
  const src = n => vhdl('clk, rst : in std_logic; q : out std_logic', `  type t is array (0 to ${n}) of std_logic;\n  constant k : t := (0 => '1', others => '0');\n  signal c : unsigned(7 downto 0) := x"00";`,
    "  process (clk) begin if rising_edge(clk) then if rst = '1' then c <= x\"00\"; else c <= c xor x\"01\"; end if; end if; end process;\n  q <= k(to_integer(c));");
  assert.deepEqual(check(src(99)), [HIGH]);
  const r = check(src(1));
  assert.equal(r.length, 1);
  assert.match(r[0], /^warning chip-reset 2: Whether the reset sets every register was not checked: .*\.$/);
});

test('#11127 a register that an input alone loads is not reset by it', () => {
  assert.deepEqual(check(verilog('input clk, input load, input d, output reg q = 0', '  always @(posedge clk) if (load) q <= d;')), [noReset('q', 1)]);
});

test('#11127 a design with errors: its own, nothing checked; one that cannot be built: why', () => {
  const r = chipCheck([verilog('input a, output y', '  assign y = b;')], 'm');
  assert.deepEqual([r.ok, r.input, r.diags.length > 0, r.diags.every(d => d.severity === 'error')], [false, null, true, true]);
  assert.deepEqual(check(vhdl('a : in std_logic; q : out std_logic', '', '  process begin q <= a; wait for 10 ns; end process;')).length, 1);
});

test('#11127 the check leaves the design as it was: the same answer again, its signals at their initial values', () => {
  const src = verilog('input clk, output reg [3:0] q = 5', "  always @(posedge clk) q <= q + 1'b1;");
  const d = elaborate(compile([src]), 'm'), a = resetCheck(d), q = d.top.ports.find(p => p.name === 'q').sig;
  assert.equal(q.val.v, 5n);
  assert.deepEqual(resetCheck(d).dead.map(x => x.name), a.dead.map(x => x.name));
});

// ---- the examples (the study, #11108: their netlists after LibreLane and after Yosys simulated from unknown registers)
const names = (r, c) => r.diags.filter(d => d.check === c).map(d => /<([^>]+)>/.exec(d.message)[1]).sort();
test('#11127 traffic-fpga: the display\'s two registers alone, the reset sw(0)', () => {
  const r = chipCheck(example('traffic-fpga').design, 'top');
  assert.deepEqual(said(r), [noReset('u_display.count', 28, 'the reset sw(0) does not set it.'), noReset('u_display.sel', 29, 'the reset sw(0) does not set it.'), 'The reset is sw(0), active high.']);
  assert.deepEqual(r.diags.map(d => d.file), ['src/sevenseg.v', 'src/sevenseg.v']);
});
test('#11127 isqrt-fpga: its reset made by boot, and its display', () => {
  const r = chipCheck(example('isqrt-fpga').design, 'isqrt_top');
  assert.deepEqual([names(r, 'chip-power-up'), names(r, 'chip-no-reset'), r.diags.length], [['boot'], ['display.count', 'display.sel'], 3]);
});
test('#11127 micro80-fpga: its reset made by boot, its memory\'s contents and its size', () => {
  const r = chipCheck(example('micro80-fpga').design, 'micro80_top');
  assert.deepEqual([names(r, 'chip-power-up'), names(r, 'chip-memory-contents'), names(r, 'chip-memory')], [['boot'], ['memory'], ['cpu.rbank', 'memory']]);
  assert.equal(r.diags.filter(d => d.check === 'chip-memory-size').length, 1);
});
test('#11127 traffic-fpga with a reset for its display (the study\'s chip version): accepted', () => {
  const edit = (text, from, to) => { assert.ok(text.includes(from), from); return text.replace(from, to); };
  const design = example('traffic-fpga').design.map(s => {
    if (/sevenseg/.test(s.path)) return { ...s, text: edit(edit(s.text, 'input  wire        clk,', 'input  wire        clk, rst,'), 'if (count == REFRESH - 1)', 'if (rst) begin count <= 0; sel <= 0; end else if (count == REFRESH - 1)') };
    if (!/top\.vhd$/.test(s.path)) return s;
    return { ...s, text: edit(edit(s.text, 'port map ( clk => clk, digits', 'port map ( clk => clk, rst => rst, digits'), /component sevenseg[\s\S]*?port\s*\(\s*/i.exec(s.text)[0], /component sevenseg[\s\S]*?port\s*\(\s*/i.exec(s.text)[0] + 'rst : in STD_LOGIC; ') };
  });
  assert.deepEqual(said(chipCheck(design, 'top')), ['The reset is sw(0), active high.']);
});
