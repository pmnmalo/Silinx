// A design checked for a chip (#11127, core/chip-checks.js, core/chip-reset.js): each case of the study (#11108) in VHDL and in
// Verilog, its exact messages with their lines, or none; the reset found or asked for; the examples refused for what the
// study found by hand, a design with a reset everywhere accepted, its flat Verilog given.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../core/c-hdl-ready.js';
import { chipCheck, chipResult, MEMORY_LIMIT } from '../core/chip-checks.js';
import { aimed, aimsOf, back } from '../core/chip-aim.js';
import { reach } from '../core/chip-reach.js';
import { resetCheck } from '../core/chip-reset.js';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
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
const check = (src, o) => { const r = chipCheck([src].flat(), 'm', o); assert.equal(r.ok, !r.unchecked && !r.diags.some(d => d.severity === 'error')); assert.equal(!!r.input, r.ok, 'the flat Verilog of an accepted design alone'); return said(r); };
const UNCHECKED = 'the reset was not checked to the end, so the design is neither accepted nor refused';
const verdict = r => [r.ok, r.unchecked, !!r.input];
const both = (name, V, L, want) => test(name, () => { assert.deepEqual(check(V), want('vhdl')); assert.deepEqual(check(L), want('verilog')); });
const NONE = 'No reset was looked for: no register was seen to need its initial value; one with none is unknown in the simulation too.';
const HIGH = 'The reset is rst, active high.';
const noReset = (n, line, why = 'the design has no reset input that sets it in 40 clock cycles.') => `error chip-no-reset ${line}: Register <${n}> has a known value at the start of the simulation, and an unknown one on a chip: ${why}`;

both('#11127 a register with an initial value and no reset is refused',
  vhdl('clk : in std_logic; q : out std_logic_vector(3 downto 0)', '  signal c : unsigned(3 downto 0) := "0101";', '  process (clk) begin if rising_edge(clk) then c <= c + 1; end if; end process;\n  q <= std_logic_vector(c);'),
  verilog('input clk, output [3:0] q', "  reg [3:0] c = 4'd5;\n  assign q = c;\n  always @(posedge clk) c <= c + 1'b1;"),
  l => [noReset('c', l === 'vhdl' ? 4 : 2)]);

test('#11148 the bits of one register in processes of their own: the bit that no reset sets is refused, whatever the other is written', () => {
  const src = second => vhdl('clk, rst, en : in std_logic; d : in std_logic_vector(1 downto 0); q : out std_logic_vector(1 downto 0)', '  signal r : std_logic_vector(1 downto 0) := "00";', `  process (clk) begin if rising_edge(clk) then if rst = '1' then r(0) <= '0'; else r(0) <= d(0); end if; end if; end process;
  process (clk) begin if rising_edge(clk) then if ${second} elsif en = '1' then r(1) <= d(1); end if; end if; end process;\n  q <= r;`);
  assert.deepEqual(check(src("rst = '1' then r(1) <= '0';")), [HIGH]);
  assert.deepEqual(check(src('false then null;')), [noReset('r', 4)]);
});

both('#11127 the same register, set by a reset: accepted, the reset said',
  vhdl('clk, rst : in std_logic; q : out std_logic_vector(3 downto 0)', '  signal c : unsigned(3 downto 0) := "0101";', "  process (clk) begin if rising_edge(clk) then if rst = '1' then c <= \"0101\"; else c <= c + 1; end if; end if; end process;\n  q <= std_logic_vector(c);"),
  verilog('input clk, input rst, output [3:0] q', "  reg [3:0] c = 4'd5;\n  assign q = c;\n  always @(posedge clk) if (rst) c <= 4'd5; else c <= c + 1'b1;"),
  () => [HIGH]);

both('#11127 a reset active low, asynchronous, through a synchronizer: found; a register it leaves out: refused',
  vhdl('clk, rst_n : in std_logic; q, p : out std_logic', "  signal s1, s2, a, b : std_logic := '0';", "  process (clk, rst_n) begin if rst_n = '0' then s1 <= '0'; s2 <= '0'; elsif rising_edge(clk) then s1 <= '1'; s2 <= s1; end if; end process;\n  process (clk) begin if rising_edge(clk) then b <= not b; if s2 = '0' then a <= '0'; else a <= not a; end if; end if; end process;\n  q <= a; p <= b;"),
  verilog('input clk, input rst_n, output q, output p', "  reg s1 = 0, s2 = 0, a = 0, b = 0;\n  assign q = a, p = b;\n  always @(posedge clk or negedge rst_n) if (!rst_n) begin s1 <= 0; s2 <= 0; end else begin s1 <= 1; s2 <= s1; end\n  always @(posedge clk) begin b <= ~b; if (!s2) a <= 0; else a <= ~a; end"),
  l => [noReset('b', l === 'vhdl' ? 4 : 2, 'the reset rst_n does not set it in 40 clock cycles.'), 'The reset is rst_n, active low.']);

both('#11127 a reset made by a counter from its initial value is refused, with what it resets',
  vhdl('clk : in std_logic; q : out std_logic_vector(3 downto 0)', '  signal boot : unsigned(1 downto 0) := "00";\n  signal c : unsigned(3 downto 0);', '  process (clk) begin if rising_edge(clk) then\n    if boot /= "11" then boot <= boot + 1; c <= "0000"; else c <= c + 1; end if;\n  end if; end process;\n  q <= std_logic_vector(c);'),
  verilog('input clk, output [3:0] q', "  reg [1:0] boot = 0;\n  reg [3:0] c;\n  assign q = c;\n  always @(posedge clk) if (boot != 2'd3) begin boot <= boot + 1'b1; c <= 0; end else c <= c + 1'b1;"),
  l => [`error chip-power-up ${l === 'vhdl' ? 4 : 2}: Register <boot> makes the reset of a register (c) by counting from its initial value, which a chip does not have: reset them from an input.`]);

both('#11127 inputs through registers with initial values and no reset: accepted, their value is the input\'s after two clocks',
  vhdl('clk, d : in std_logic; q : out std_logic', "  signal a, b : std_logic := '0';", '  process (clk) begin if rising_edge(clk) then a <= d; b <= a; end if; end process;\n  q <= b;'),
  verilog('input clk, input d, output q', '  reg a = 0, b = 0;\n  assign q = b;\n  always @(posedge clk) begin a <= d; b <= a; end'), () => [NONE]);

// ------------------------------------------------------------------ an output that hides a register the simulation does not know (#11229)
const hides = (o, line, of, why = 'the design has no reset input that sets it in 40 clock cycles.') => `error chip-output ${line}: Output <${o}> has a known value in the simulation, and an unknown one on a chip: it depends on ${of.length === 1 ? 'a register' : `${of.length} registers`} with no known value (${of.join(', ')}), and ${why}`;
const ROM = '  type t is array (0 to 3) of std_logic_vector(3 downto 0);\n  constant rom : t := (x"A", x"6", x"3", x"C");\n  signal a : unsigned(1 downto 0);';
const COUNT = '  process (clk) begin if rising_edge(clk) then a <= a + 1; end if; end process;\n', COUNT_RST = "  process (clk) begin if rising_edge(clk) then if rst = '1' then a <= \"00\"; else a <= a + 1; end if; end if; end process;\n";
const OTHERS = "  with a select q <= x\"A\" when \"00\", x\"6\" when \"01\", x\"3\" when \"10\", x\"C\" when others;";
const CASE = "  always @* case (a) 0: q = 4'hA; 1: q = 4'h6; 2: q = 4'h3; default: q = 4'hC; endcase";
const Q4 = 'q : out std_logic_vector(3 downto 0)';

both('#11229 a register with no reset and no initial value that only chooses a constant (others, default): refused, the output and the register named',
  vhdl(`clk, rst : in std_logic; ${Q4}`, '  signal a : unsigned(1 downto 0);', COUNT + OTHERS), verilog('input clk, input rst, output reg [3:0] q', `  reg [1:0] a;\n  always @(posedge clk) a <= a + 1'b1;\n${CASE}`),
  l => [hides('q', l === 'vhdl' ? 2 : 1, ['a'])]);

both('#11229 the same register set by the reset: found, though the simulation shows no register to set; accepted',
  vhdl(`clk, rst : in std_logic; ${Q4}`, '  signal a : unsigned(1 downto 0);', COUNT_RST + OTHERS), verilog('input clk, input rst, output reg [3:0] q', `  reg [1:0] a;\n  always @(posedge clk) if (rst) a <= 0; else a <= a + 1'b1;\n${CASE}`),
  () => [HIGH]);

both('#11229 a register the reset leaves out behind an output, others set by it: refused, the reset said',
  vhdl(`clk, rst : in std_logic; p : out std_logic; ${Q4}`, "  signal a : unsigned(1 downto 0);\n  signal b : std_logic := '0';", `${COUNT}  process (clk) begin if rising_edge(clk) then if rst = '1' then b <= '0'; else b <= not b; end if; end if; end process;\n  p <= b;\n${OTHERS}`),
  verilog('input clk, input rst, output p, output reg [3:0] q', `  reg [1:0] a;\n  reg b = 0;\n  assign p = b;\n  always @(posedge clk) begin a <= a + 1'b1; if (rst) b <= 0; else b <= ~b; end\n${CASE}`),
  l => [hides('q', l === 'vhdl' ? 2 : 1, ['a'], 'the reset rst does not set it in 40 clock cycles.'), HIGH]);

both('#11229 two resets, each with a register that an output hides: accepted, both said',
  vhdl(`clk, rst_a, rst_b : in std_logic; ${Q4}`, '  signal a, b : std_logic;', "  process (clk) begin if rising_edge(clk) then if rst_a = '1' then a <= '0'; else a <= not a; end if; if rst_b = '1' then b <= '0'; else b <= not b; end if; end if; end process;\n  q <= \"10\" & \"01\" when a = '1' else \"0011\" when b = '1' else \"0000\";"),
  verilog('input clk, input rst_a, input rst_b, output reg [3:0] q', "  reg a, b;\n  always @(posedge clk) begin if (rst_a) a <= 0; else a <= ~a; if (rst_b) b <= 0; else b <= ~b; end\n  always @* case ({a, b}) 0: q = 0; 1: q = 3; default: q = 9; endcase"),
  l => [`warning chip-resets ${l === 'vhdl' ? 2 : 1}: The design has 2 resets: rst_a, active high, sets a; rst_b, active high, sets b. Hold both at power-up; Tiny Tapeout has one reset pin.`]);

both('#11229 a case on an input\'s register, with no reset: accepted, its value is the input\'s',
  vhdl(`clk : in std_logic; d : in unsigned(1 downto 0); ${Q4}`, '  signal a : unsigned(1 downto 0);', `  process (clk) begin if rising_edge(clk) then a <= d; end if; end process;\n${OTHERS}`),
  verilog('input clk, input [1:0] d, output reg [3:0] q', `  reg [1:0] a;\n  always @(posedge clk) a <= d;\n${CASE}`), () => [NONE]);

test('#11229 a comparison with an unknown register: false in VHDL, so refused, straight to the output and through a register; unknown in Verilog, as the simulation shows', () => {
  const A = '  signal a : unsigned(WIDTH downto 0);', eq = (w, n, reg) => vhdl('clk : in std_logic; q : out std_logic', A.replace('WIDTH', w - 1), reg
    ? `  process (clk) begin if rising_edge(clk) then a <= a + 1; if a = ${n} then q <= '1'; else q <= '0'; end if; end if; end process;` : `${COUNT}  q <= '1' when a = ${n} else '0';`);
  for (const src of [eq(2, 3), eq(2, 3, true), eq(6, 50)]) assert.deepEqual(check(src), [hides('q', 2, ['a'])]);
  assert.deepEqual(check(verilog('input clk, output q', "  reg [1:0] a;\n  always @(posedge clk) a <= a + 1'b1;\n  assign q = a == 2'd3;")), [NONE]);
});

test('#11229 a ROM addressed by a register with no reset: refused where the simulation reads a word for an unknown address, accepted with a reset', () => {
  const src = vhdl(`clk, rst : in std_logic; ${Q4}`, ROM, `${COUNT}  q <= rom(to_integer(a));`);
  const sim = new Simulator(elaborate(compile([src]), 'm'), { maxWaveEvents: 0 });
  sim.run(0);
  const shown = sim.design.top.ports.find(p => p.name === 'q').sig.val.x === 0n;   // (numeric_std's to_integer of unknown bits is 0; else the word is unknown, and shown so)
  assert.deepEqual(check(src), shown ? [hides('q', 2, ['a'])] : [NONE]);
  assert.deepEqual(check(vhdl(`clk, rst : in std_logic; ${Q4}`, ROM, `${COUNT_RST}  q <= rom(to_integer(a));`)), shown ? [HIGH] : [NONE]);
});

test('#11229 a child\'s register that drives a signal with an initial value, hidden by a ROM\'s word: refused, by the register or by the output', () => {
  const src = [{ path: 'c.vhd', lang: 'vhdl', text: "library ieee; use ieee.std_logic_1164.all;\nentity c is port (clk, d, e : in std_logic; o : out std_logic); end c;\narchitecture a of c is begin process (clk) begin if rising_edge(clk) then if e = '1' then o <= d; end if; end if; end process; end a;\n" },
    vhdl('clk, e : in std_logic; q : out std_logic', "  signal s : std_logic := '0';\n  signal u : unsigned(0 downto 0);\n  type t is array (0 to 1) of std_logic;\n  constant rom : t := ('0', '1');", '  c1 : entity work.c port map (clk => clk, d => s, e => e, o => s);\n  u(0) <= s;\n  q <= rom(to_integer(u));')];
  const r = check(src);
  assert.ok([noReset('s', 4), hides('q', 2, ['s'])].includes(r[0]) && r.length === 1, r.join('\n'));
});

// an output at 0 while the reset is active, then the register a's comparison, or b, which the reset sets (#11230)
const gated = reset => [vhdl('clk, rst : in std_logic; q : out std_logic', "  signal a : unsigned(1 downto 0);\n  signal b : std_logic := '0';", `${reset ? COUNT_RST : COUNT}  process (clk) begin if rising_edge(clk) then if rst = '1' then b <= '0'; else b <= not b; end if; end if; end process;\n  q <= '0' when rst = '1' else '1' when a = 3 else b;`),
  verilog('input clk, input rst, output reg q', `  reg [1:0] a;\n  reg b = 0;\n  always @(posedge clk) begin ${reset ? 'if (rst) a <= 0; else ' : ''}a <= a + 1'b1; if (rst) b <= 0; else b <= ~b; end\n  always @* if (rst) q = 0; else if (a == 3) q = 1; else q = b;`)];
both('#11230 an output that the reset holds at one value and that shows an unknown register once it is released: refused, the register named', ...gated(false),
  l => [hides('q', l === 'vhdl' ? 2 : 1, ['a'], 'the reset rst does not set it in 40 clock cycles.'), HIGH]);
both('#11230 the same design, its reset setting the register too: accepted', ...gated(true), () => [HIGH]);

// a 16-bit register with no initial value, and an output that shows it for few of its values only (#11230)
const A16 = '  signal a : unsigned(15 downto 0);', UP = 'a <= a + 1;';
const wide = (q, next = UP, decl = A16) => vhdl('clk, rst : in std_logic; q : out std_logic', decl, `  process (clk) begin if rising_edge(clk) then ${next} end if; end process;\n${q}`);
const wideV = (q, next = "a <= a + 1'b1;") => verilog('input clk, input rst, output reg q', `  reg [15:0] a;\n  always @(posedge clk) ${next}\n  always @* ${q}`);
const RESET_A = "if rst = '1' then a <= x\"0000\"; else a <= a + 1; end if;";
for (const [name, q, next] of [
  ['a counter', "  q <= '1' when a = 50000 else '0';"], ['one that counts down by 3', "  q <= '1' when a = 50000 else '0';", 'a <= a - 3;'],
  ['a register that holds its value', "  q <= '1' when a = 50000 else '0';", "if rst = '1' and a = 7 then a <= a; end if;"],
  ['the value on the left', "  q <= '1' when 50000 = a else '0';"], ['different from', "  q <= '0' when a /= 50000 else '1';"],
  ['greater than', "  q <= '1' when a > 65533 else '0';", 'a <= a;'], ['less than', "  q <= '1' when a < 2 else '0';", 'a <= a;'],
  ['a part of the register', "  q <= '1' when a(15 downto 4) = x\"C35\" else '0';", 'a <= a;'],
  ['a case', "  process (a) begin case to_integer(a) is when 50000 => q <= '1'; when others => q <= '0'; end case; end process;"],
  ['only once the reset is released', "  q <= '1' when a = 50000 and rst = '0' else '0';"],
]) {
  test(`#11230 an output that few values of a wide register show, ${name}: refused, the register named; accepted when the reset sets it`, () => {
    assert.deepEqual(check(wide(q, next)), [hides('q', 2, ['a'])]);
    assert.deepEqual(check(wide(q, RESET_A)), [HIGH]);
  });
}

test('#11230 the same in Verilog, by an if, a case and a casez', () => {
  for (const q of ["if (a == 16'd50000) q = 1; else q = 0;", 'case (a) 50000: q = 1; default: q = 0; endcase', "casez (a) 16'b1100_0011_0101_????: q = 1; default: q = 0; endcase"]) {
    assert.deepEqual(check(wideV(q)), [hides('q', 1, ['a'])], q);
    assert.deepEqual(check(wideV(q, "if (rst) a <= 0; else a <= a + 1'b1;")), [HIGH], q);
  }
});

test('#11230 the register compared in a child, through its port, as a variable, and two registers at once', () => {
  const child = { path: 'c.vhd', lang: 'vhdl', text: "library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\nentity c is port (x : in unsigned(15 downto 0); o : out std_logic); end c;\narchitecture a of c is begin o <= '1' when x = 50000 else '0'; end a;\n" };
  assert.deepEqual(check([child, wide('  c1 : entity work.c port map (x => a, o => q);')]), [hides('q', 2, ['a'])]);
  assert.deepEqual(check(vhdl('clk : in std_logic; q : out std_logic', '', "  process (clk) variable a : unsigned(15 downto 0); begin if rising_edge(clk) then a := a + 1; if a = 50000 then q <= '1'; else q <= '0'; end if; end if; end process;")).slice(0, 1), [hides('q', 2, ['a'])]);
  assert.deepEqual(check(wide("  q <= '1' when a = 50000 and b = 1234 else '0';", 'a <= a + 1; b <= b - 1;', `${A16}\n  signal b : unsigned(15 downto 0);`)), [hides('q', 2, ['a', 'b'])]);
});

test('#11230 the values a design compares its registers with: of its type alone, each once, 64 at most; a counter\'s start', () => {
  const T = { w: 16, kind: 'logic' }, R = { t: { w: 32, kind: 'int', rlo: 0, rhi: 99 } };
  const aims = (q, decl) => { const d = elaborate(compile([wide(q, 'a <= a;', decl)]), 'm'), sig = [...new Set(d.procs.flatMap(p => [...p.writes || []]))].find(s => s.name === 'a'); return aimsOf(d, [{ sig, t: sig.t }])[0].map(x => Number(x.v)); };
  assert.deepEqual(aims("  q <= '1' when a = 5 or a = 5 or a = 70000 else '0';"), [5]);
  assert.deepEqual(aims("  q <= '1' when a < 5 else '0';"), [5, 4, 6]);
  assert.deepEqual(aims("  q <= '1' when a >= 99 else '0';", '  signal a : integer range 0 to 99;'), [99, 98]);
  assert.equal(aims(`  process (a) begin case to_integer(a) is ${Array.from({ length: 80 }, (_, i) => `when ${i * 9} => q <= '1';`).join(' ')} when others => q <= '0'; end case; end process;`).length, 64);
  assert.equal(aimed({ t: T }, 0xffffn, { v: 0x120n, mask: 0xff0n }), 0xf12fn);
  assert.equal(aimed(R, 5n, { v: 100n, mask: 0xffffffffn }), 5n, 'no value of its range: as it was drawn');
  assert.deepEqual([back({ t: T }, 50n, 150n), back({ t: T }, 50n, 20n), back(R, 50n, 10n), back(R, 50n, 50n)], [65486n, 80n, 90n, 50n]);
});

test('#11230 a memory read before it is written, its word shown as it is and beside a valid bit: accepted, nothing said of an output', () => {
  const src = vhdl('clk, rst, wr : in std_logic; d : in std_logic_vector(7 downto 0); full : out std_logic; q : out std_logic_vector(7 downto 0)', '  type t is array (0 to 3) of std_logic_vector(7 downto 0);\n  signal mem : t;\n  signal n : unsigned(2 downto 0);',
    "  process (clk) begin if rising_edge(clk) then\n    if wr = '1' and n < 4 then mem(to_integer(n(1 downto 0))) <= d; end if;\n    if rst = '1' then n <= \"000\"; elsif wr = '1' and n < 4 then n <= n + 1; end if;\n  end if; end process;\n  full <= '1' when n = 4 else '0';\n  q <= mem(0) when rst = '0' else x\"00\";");
  assert.deepEqual(check(src), ['warning chip-memory 5: Memory <mem> (4 x 8) becomes 32 flip-flops on a chip, about 1200 um2 on SKY130.', HIGH]);
});

const MEM = (n, w) => `Memory <mem> (${n} x ${w}) becomes ${n * w} flip-flops on a chip, about`;
const ram = (l, addr, init) => (l === 'vhdl'
  ? vhdl(`clk, we : in std_logic; a : in std_logic_vector(${addr - 1} downto 0); d : in std_logic_vector(7 downto 0); q : out std_logic_vector(7 downto 0)`, `  type t is array (0 to ${2 ** addr - 1}) of std_logic_vector(7 downto 0);\n  signal mem : t${init ? ' := (others => x"3C")' : ''};`, "  process (clk) begin if rising_edge(clk) then if we = '1' then mem(to_integer(unsigned(a))) <= d; end if; q <= mem(to_integer(unsigned(a))); end if; end process;")
  : verilog(`input clk, input we, input [${addr - 1}:0] a, input [7:0] d, output reg [7:0] q`, `  integer i;\n  reg [7:0] mem [0:${2 ** addr - 1}];\n${init ? `  initial for (i = 0; i < ${2 ** addr}; i = i + 1) mem[i] = 8'h3C;\n` : ''}  always @(posedge clk) begin if (we) mem[a] <= d; q <= mem[a]; end`));
const memLine = l => (l === 'vhdl' ? 5 : 3);
both('#11127 a written memory: a warning with its area', ram('vhdl', 4), ram('verilog', 4), l => [`warning chip-memory ${memLine(l)}: ${MEM(16, 8)} 4900 um2 on SKY130.`, NONE]);
both('#11127 a written memory of 1 KB, the limit: a warning', ram('vhdl', 10), ram('verilog', 10), l => [`warning chip-memory ${memLine(l)}: ${MEM(1024, 8)} 0.31 mm2 on SKY130.`, NONE]);
both('#11127 a written memory past the limit: refused', ram('vhdl', 11), ram('verilog', 11),
  l => [`warning chip-memory ${memLine(l)}: ${MEM(2048, 8)} 0.62 mm2 on SKY130.`, `error chip-memory-size ${memLine(l)}: The design's written memories hold 16384 bits, all flip-flops on a chip: at most ${MEMORY_LIMIT}.`, NONE]);

test('#11127 a written memory with first contents is refused, in VHDL and in Verilog', () => {
  for (const l of ['vhdl', 'verilog']) {
    const r = check(ram(l, 4, true));
    assert.deepEqual(r.filter(x => /mem>/.test(x)), [`warning chip-memory ${memLine(l)}: ${MEM(16, 8)} 4900 um2 on SKY130.`,
      `error chip-memory-contents ${memLine(l)}: Memory <mem> is written and has first contents, which a chip loses: make it a constant, or have the design write them after its reset.`]);
  }
});

both('#11127 a ROM is accepted, no warning',
  vhdl('clk : in std_logic; a : in std_logic_vector(1 downto 0); q : out std_logic_vector(3 downto 0)', '  type t is array (0 to 3) of std_logic_vector(3 downto 0);\n  constant rom : t := (x"1", x"4", x"9", x"0");', '  process (clk) begin if rising_edge(clk) then q <= rom(to_integer(unsigned(a))); end if; end process;'),
  verilog('input clk, input [1:0] a, output reg [3:0] q', "  reg [3:0] rom [0:3];\n  initial begin rom[0] = 1; rom[1] = 4; rom[2] = 9; rom[3] = 0; end\n  always @(posedge clk) q <= rom[a];"), () => [NONE]);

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
  l => [`error chip-async-load ${l === 'vhdl' ? 7 : 3}: Register <q> is loaded asynchronously with a value that is not constant: no cell of the chip does it. Load it on the clock edge.`, NONE]);

both('#11127 an asynchronous set and reset together are accepted',
  vhdl('clk, r, s, d : in std_logic; q : out std_logic', '', "  process (clk, r, s) begin if r = '1' then q <= '0'; elsif s = '1' then q <= '1'; elsif rising_edge(clk) then q <= d; end if; end process;"),
  verilog('input clk, input r, input s, input d, output reg q', '  always @(posedge clk or posedge r or posedge s) if (r) q <= 0; else if (s) q <= 1; else q <= d;'), () => [NONE]);

both('#11127 a latch: a warning',
  vhdl('g, d : in std_logic; q : out std_logic', '', "  process (g, d) begin if g = '1' then q <= d; end if; end process;"),
  verilog('input g, input d, output reg q', '  always @* if (g) q = d;'),
  l => [`warning chip-latch ${l === 'vhdl' ? 6 : 2}: Signal <q> is a latch: LibreLane stops at one unless the project says it is meant.`, NONE]);

both('#11127 a three-state port: a warning',
  vhdl('oe, d : in std_logic; p : inout std_logic; q : out std_logic', '', "  p <= d when oe = '1' else 'Z';\n  q <= p;"),
  verilog('input oe, input d, inout p, output q', "  assign p = oe ? d : 1'bz;\n  assign q = p;"),
  l => [`warning chip-tristate ${l === 'vhdl' ? 6 : 2}: Signal <p> is three-state: it takes three-state cells, and Tiny Tapeout's bidirectional pins need an output enable (uio_oe) in place of it.`, NONE]);

both('#11127 an output with no driver, or some of its bits, is refused',
  vhdl('a : in std_logic; y, z : out std_logic; w : out std_logic_vector(3 downto 0)', '', '  y <= a;\n  w(0) <= a; w(2) <= a;'),
  verilog('input a, output y, output z, output [3:0] w', '  assign y = a;\n  assign w[0] = a, w[2] = a;'),
  l => [`error chip-undriven ${l === 'vhdl' ? 2 : 1}: Output <z> has no driver.`, `error chip-undriven ${l === 'vhdl' ? 2 : 1}: Output <w> has no driver for 2 of its 4 bits.`, NONE]);

both('#11127 a clock made by logic: a warning',
  vhdl('clk, rst, d : in std_logic; q : out std_logic', '  signal c : std_logic;', "  process (clk) begin if rising_edge(clk) then if rst = '1' then c <= '0'; else c <= not c; end if; end if; end process;\n  process (c) begin if rising_edge(c) then q <= d; end if; end process;"),
  verilog('input clk, input rst, input d, output reg q', '  reg c;\n  always @(posedge clk) if (rst) c <= 0; else c <= ~c;\n  always @(posedge c) q <= d;'),
  l => [`warning chip-clock ${l === 'vhdl' ? 7 : 4}: Signal <c> is a clock made by logic: the chip's timing is checked for the clocks that come from a pin.`, NONE]);

both('#11127 a multiplier: its area said',
  vhdl('a, b : in std_logic_vector(15 downto 0); p : out std_logic_vector(31 downto 0)', '', '  p <= std_logic_vector(unsigned(a) * unsigned(b));'),
  verilog('input [15:0] a, input [15:0] b, output [31:0] p', '  assign p = a * b;'),
  l => [`"m.${l === 'vhdl' ? 'vhd' : 'v'}" Line ${l === 'vhdl' ? 6 : 2}: a 16 x 16 multiplier, about 8600 um2 on SKY130.`, NONE]);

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
  assert.deepEqual(check(src(''), { reset: { port: 'rst' } }), [noReset('s', 5, 'the reset rst does not set it in 40 clock cycles.'), HIGH]);
});

test('#11127 the reset asked for: its bit, its level, either when not said; one the design has not refused', () => {
  const src = verilog('input clk, input [1:0] b, output reg [3:0] q = 0', "  always @(posedge clk) if (!b[1]) q <= 0; else q <= q + 1'b1;");
  assert.deepEqual(check(src), ['The reset is b[1], active low.']);
  assert.deepEqual(check(src, { reset: { port: 'b[1]' } }), ['The reset is b[1], active low.']);
  assert.deepEqual(check(src, { reset: { port: 'B(1)', high: false } }), ['The reset is b[1], active low.']);
  assert.deepEqual(check(src, { reset: { port: 'b[1]', high: true } }), [noReset('q', 1, 'the reset b[1] does not set it in 40 clock cycles.'), 'The reset is b[1], active high.']);
  assert.deepEqual(check(src, { reset: { port: 'b[0]', high: true } }), [noReset('q', 1, 'the reset b[0] does not set it in 40 clock cycles.'), 'The reset is b[0], active high.']);
  assert.throws(() => check(src, { reset: { port: 'rst' } }), { message: "reset: the design has no one-bit input 'rst'" });
});

test('#11127 power-ups that stop the simulation (an index out of its range) are drawn again; when all do, a warning', () => {
  const src = n => vhdl('clk, rst : in std_logic; q : out std_logic', `  type t is array (0 to ${n}) of std_logic;\n  constant k : t := (0 => '1', others => '0');\n  signal c : unsigned(7 downto 0) := x"00";`,
    "  process (clk) begin if rising_edge(clk) then if rst = '1' then c <= x\"00\"; else c <= c xor x\"01\"; end if; end if; end process;\n  q <= k(to_integer(c));");
  assert.deepEqual(check(src(99)), [HIGH]);
  const r = check(src(1));
  assert.equal(r.length, 1);
  assert.match(r[0], /^warning chip-reset 2: Whether the reset sets every register was not checked: .*\.$/);
  assert.deepEqual(verdict(chipCheck([src(99)], 'm')), [true, null, true]);
  assert.deepEqual(verdict(chipCheck([src(1)], 'm')), [false, UNCHECKED, false]);
});

test('#11127 a register that an input alone loads is not reset by it', () => {
  assert.deepEqual(check(verilog('input clk, input load, input d, output reg q = 0', '  always @(posedge clk) if (load) q <= d;')), [noReset('q', 1)]);
});

test('#11127 a design with errors: its own, nothing checked; one that cannot be built: why', () => {
  const r = chipCheck([verilog('input a, output y', '  assign y = b;')], 'm');
  assert.deepEqual([r.ok, r.input, r.diags.length > 0, r.diags.every(d => d.severity === 'error')], [false, null, true, true]);
  assert.deepEqual(check(vhdl('a : in std_logic; q : out std_logic', '', '  process begin q <= a; wait for 10 ns; end process;')), ['error chip-synthesis 6: an initial block that reads the input a cannot be synthesized (line 6)', NONE]);
});

test('#11127 a check out of time is no verdict, whatever the design: neither accepted nor refused, its flat Verilog not given', () => {
  const LATE = 'warning chip-reset 1: Whether the reset sets every register was not checked: it takes too long.';
  const src = t => verilog('input clk, input rst, output reg q = 0', `  always @(posedge clk) if (rst) ${t} else q <= ~q;`), good = src('q <= 0;'), bad = src(';');
  assert.deepEqual([verdict(chipCheck([good], 'm')), verdict(chipCheck([bad], 'm'))], [[true, null, true], [false, null, false]]);
  for (const s of [good, bad]) {
    const r = chipCheck([s], 'm', { budget: -1 });
    assert.deepEqual([said(r), verdict(r)], [[LATE], [false, UNCHECKED, false]]);
  }
  // an error found without the reset: refused, as with the time
  const r = chipCheck([verilog('input clk, input rst, output reg q = 0, output z', '  always @(posedge clk) if (rst) q <= 0; else q <= ~q;')], 'm', { budget: -1 });
  assert.deepEqual([r.ok, r.diags.filter(d => d.severity === 'error').map(d => d.message)], [false, ['Output <z> has no driver.']]);
});

test('#11127 the time is over in the search for a reset too: a warning, and no more simulations', () => {
  // (64 inputs to try, none a reset; the clock 1 s on at each look)
  const src = verilog('input clk, input [63:0] d, output reg q = 0', '  always @(posedge clk) q <= ~q ^ ^d;'), now = Date.now;
  let looks = 0;
  Date.now = () => now() + 1000 * looks++;
  try { assert.deepEqual(check(src), ['warning chip-reset 1: Whether the reset sets every register was not checked: it takes too long.']); } finally { Date.now = now; }
  assert.ok(looks < 400, `${looks} looks at the clock`);
});

test('#11127 the check leaves the design as it was: the same answer again, its signals at their initial values', () => {
  const src = verilog('input clk, output reg [3:0] q = 5', "  always @(posedge clk) q <= q + 1'b1;");
  const d = elaborate(compile([src]), 'm'), a = resetCheck(d), q = d.top.ports.find(p => p.name === 'q').sig;
  assert.equal(q.val.v, 5n);
  assert.deepEqual(resetCheck(d).dead.map(x => x.name), a.dead.map(x => x.name));
});

// a counter a and a counter b, their resets as each case has them
const two = (ports, resetA, resetB) => verilog(`input clk, ${ports}, output reg [3:0] a = 1, output reg [3:0] b = 2`, `  always @(posedge clk) begin\n    if (${resetA}) a <= 1; else a <= a + 1'b1;\n    if (${resetB}) b <= 2; else b <= b + a;\n  end`);
test('#11127 the reset found whatever its name and its level, and always said', () => {
  for (const [port, on, level] of [['rst_n', '!rst_n', 'low'], ['reset', 'reset', 'high'], ['go', 'go', 'high'], ['run', '!run', 'low']]) {
    assert.deepEqual(check(two(`input ${port}`, on, on)), [`The reset is ${port}, active ${level}.`], port);
  }
  // (a synchronous reset active low, in VHDL)
  assert.deepEqual(check(vhdl('clk, res_n : in std_logic; q : out std_logic', "  signal a : std_logic := '1';", "  process (clk) begin if rising_edge(clk) then if res_n = '0' then a <= '1'; else a <= not a; end if; end if; end process;\n  q <= a;")), ['The reset is res_n, active low.']);
});

test('#11127 two resets that together set every register: accepted, a warning naming both and what each sets; a register that neither sets: refused', () => {
  const ab = 'input rst_a, input rst_b', both2 = sets => `The design has 2 resets: ${sets}. Hold both at power-up; Tiny Tapeout has one reset pin.`;
  assert.deepEqual(check(two(ab, 'rst_a', '!rst_b')), [`warning chip-resets 1: ${both2('rst_a, active high, sets a; rst_b, active low, sets b')}`]);
  const V = vhdl('clk, rst_a, rst_b : in std_logic; q, p : out std_logic', "  signal a, b : std_logic := '0';", "  process (clk) begin if rising_edge(clk) then a <= not a; if rst_a = '1' then a <= '0'; end if; end if; end process;\n  process (clk, rst_b) begin if rst_b = '1' then b <= '0'; elsif rising_edge(clk) then b <= not b; end if; end process;\n  q <= a; p <= b;");
  assert.deepEqual(check(V), [`warning chip-resets 2: ${both2('rst_a, active high, sets a; rst_b, active high, sets b')}`]);
  // (three: all of them)
  const three = c => verilog('input clk, input r1, input r2, input r3, output reg a = 0, output reg b = 0, output reg c = 0', `  always @(posedge clk) begin a <= !r1 & ~a; b <= !r2 & ~b; c <= ${c}; end`);
  assert.deepEqual(check(three('!r3 & ~c')), ['warning chip-resets 1: The design has 3 resets: r1, active high, sets a; r2, active high, sets b; r3, active high, sets c. Hold them all at power-up; Tiny Tapeout has one reset pin.']);
  assert.deepEqual(check(three('~c')), [noReset('c', 1, 'the resets r1, r2 do not set it in 40 clock cycles.'), `warning chip-resets 1: ${both2('r1, active high, sets a; r2, active high, sets b')}`]);
  // (either sets all: one is enough; both needed at once: no reset found)
  assert.deepEqual(check(two(ab, 'rst_a | rst_b', 'rst_a | rst_b')), ['The reset is rst_a, active high.']);
  assert.deepEqual(check(two(ab, 'rst_a & rst_b', 'rst_a & rst_b')), [noReset('a', 1), noReset('b', 1)]);
  // (one asked for is the only one held)
  assert.deepEqual(check(two(ab, 'rst_a', '!rst_b'), { reset: { port: 'rst_a' } }), [noReset('b', 1, 'the reset rst_a does not set it in 40 clock cycles.'), 'The reset is rst_a, active high.']);
  assert.deepEqual(check(two('input en, input rst', 'rst', 'rst'), { reset: { port: 'en', high: true } }),
    [noReset('a', 1, 'the reset en does not set it in 40 clock cycles.'), noReset('b', 1, 'the reset en does not set it in 40 clock cycles.'), 'The reset is en, active high.']);
});

test('#11127 the answer a Worker posts: chipCheck\'s as plain data, the flat design left out', () => {
  const src = [two('input rst_a, input rst_b', 'rst_a', 'rst_b')], { input, ports, ...r } = chipCheck(src, 'm');
  assert.ok(input);
  assert.deepEqual(ports.map(p => [p.name, p.dir, p.bits.length]), [['clk', 'in', 1], ['rst_a', 'in', 1], ['rst_b', 'in', 1], ['a', 'out', 4], ['b', 'out', 4]]);
  const posted = chipResult(src, 'm');
  assert.deepEqual(posted, JSON.parse(JSON.stringify(r)));
  assert.deepEqual(structuredClone(posted), posted);
  assert.deepEqual(posted.resets, [{ name: 'rst_a', high: true, sure: true, of: ['a'] }, { name: 'rst_b', high: true, sure: true, of: ['b'] }]);
});

test('#11127 what the check cannot see (the specification says it): a register with no initial value and no reset, a power-up state too rare to be drawn', () => {
  assert.deepEqual(check(verilog('input clk, output reg q', '  always @(posedge clk) q <= ~q;')), [NONE]);
  // (an output that compares what is computed from a wide register with one value: no power-up is aimed at it, #11230)
  assert.deepEqual(check(vhdl('clk : in std_logic; q : out std_logic', '  signal a : unsigned(15 downto 0);', "  process (clk) begin if rising_edge(clk) then a <= a + 1; end if; end process;\n  q <= '1' when (a xor x\"5A5A\") = 50000 else '0';")), [NONE]);
  // (c stops for good at one of its 2^32 values)
  assert.deepEqual(check(verilog('input clk, output reg [31:0] c = 0', "  always @(posedge clk) c <= c == 32'hdeadbeef ? c : 0;")), [NONE]);
});

// ---- the examples (the study, #11108: their netlists after LibreLane and after Yosys simulated from unknown registers)
const names = (r, c) => r.diags.filter(d => d.check === c).map(d => /<([^>]+)>/.exec(d.message)[1]).sort();
test('#11127 traffic-fpga: the display\'s two registers alone, the reset sw(0)', () => {
  const r = chipCheck(example('traffic-fpga').design, 'top');
  assert.deepEqual(said(r), [noReset('u_display.count', 28, 'the reset sw(0) does not set it in 40 clock cycles.'), noReset('u_display.sel', 29, 'the reset sw(0) does not set it in 40 clock cycles.'), 'The reset is sw(0), active high.']);
  assert.deepEqual(r.diags.map(d => d.file), ['src/sevenseg.v', 'src/sevenseg.v']);
});
const start = (n) => noReset(n, 0).slice('error chip-no-reset 0: '.length);
const at = r => r.diags.map(d => `${d.file}:${d.line} ${d.message}`);
const boot = (file, line, n, names) => `${file}:${line} Register <boot> makes the reset of ${n} registers (${names}) by counting from its initial value, which a chip does not have: reset them from an input.`;
test('#11127 isqrt-fpga: its reset made by boot, and its display', () => {
  const r = chipCheck(example('isqrt-fpga').design, 'isqrt_top');
  assert.deepEqual([r.ok, at(r), r.notes], [false, [boot('src/isqrt_top.vhd', 36, 6, 'sqrt.ap_cs_fsm, sqrt.ap_r_remainder_vld_reg, remainder, sqrt.ap_r_left and 2 more'),
    `src/sevenseg.vhd:24 ${start('display.count')}`, `src/sevenseg.vhd:25 ${start('display.sel')}`], []]);
});
test('#11127 micro80-fpga: its reset made by boot, its memory\'s contents and its size', () => {
  const r = chipCheck(example('micro80-fpga').design, 'micro80_top'), top = 'src/micro80_top.vhd', cpu = 'src/light8080.vhdl';
  assert.deepEqual([r.ok, at(r), r.notes], [false, [
    `${cpu}:215 Memory <cpu.rbank> (16 x 8) becomes 128 flip-flops on a chip, about 4900 um2 on SKY130.`,
    `${top}:52 Memory <memory> (1024 x 8) becomes 8192 flip-flops on a chip, about 0.31 mm2 on SKY130.`,
    `${top}:52 The design's written memories hold 8320 bits, all flip-flops on a chip: at most 8192.`,
    boot(top, 42, 15, 'cpu.ir, cpu.ucode, cpu.uc_addr, cpu.uc_ret_addr and 11 more'),   // (all the CPU's, #11226)
    `${top}:52 Memory <memory> is written and has first contents, which a chip loses: make it a constant, or have the design write them after its reset.`,
    `${top}:58 ${start('digits')}`, `${top}:59 ${start('leds')}`, `${top}:60 ${start('count')}`, `src/sevenseg.vhd:24 ${start('display.count')}`, `src/sevenseg.vhd:25 ${start('display.sel')}`,
    `${top}:61 ${start('flag')}`], []]);
});

// ---- what a power-up counter resets (#11226): boot, its reset rst; c, reset by it; x, a memory's word, which only the memory's lost contents
// make unknown; n, which nothing resets; v, a variable of the counter's own process, reset by it, and y, which follows it
const BOOT_DECL = '  signal boot : unsigned(1 downto 0) := "00";\n  signal rst : std_logic;\n  signal c, n : unsigned(3 downto 0) := x"0";\n  type t is array (0 to 3) of unsigned(3 downto 0);\n  signal mem : t := (x"1", x"2", x"3", x"4");\n  signal x : unsigned(3 downto 0) := x"1";\n  signal y : unsigned(3 downto 0);';
both('#11226 a power-up counter\'s registers, all in one process: those it resets under it, a variable too; one that follows a memory, and one that nothing resets, by themselves',
  vhdl('clk, we : in std_logic; q : out unsigned(3 downto 0)', BOOT_DECL, `  rst <= '0' when boot = "11" else '1';
  process (clk) variable v : unsigned(3 downto 0) := x"0"; begin if rising_edge(clk) then
    if boot /= "11" then boot <= boot + 1; end if;
    y <= v; if rst = '1' then c <= x"0"; v := x"0"; else c <= c + 1; v(3 downto 0) := v + 3; end if;
    if we = '1' then mem(1) <= x"9"; end if; x <= mem(0); n <= n + 1;
  end if; end process;
  q <= c xor x xor n xor y;`),
  verilog('input clk, input we, output [3:0] q', `  reg [1:0] boot = 0;
  reg [3:0] c = 0, n = 0, x = 1, v = 0, y;
  reg [3:0] mem [0:3];
  wire rst = boot != 3;
  initial begin mem[0] = 1; mem[1] = 2; mem[2] = 3; mem[3] = 4; end
  always @(posedge clk) begin
    if (rst) boot <= boot + 1'b1;
    y <= v; if (rst) begin c <= 0; v = 0; end else begin c <= c + 1'b1; v[3:0] = v + 4'd3; end
    if (we) mem[1] <= 9; x <= mem[0]; n <= n + 1'b1;
  end
  assign q = c ^ x ^ n ^ y;`), l => {
    const [b, cn, m, x] = l === 'vhdl' ? [4, 6, 8, 9] : [2, 3, 4, 3];
    return [`warning chip-memory ${m}: Memory <mem> (4 x 4) becomes 16 flip-flops on a chip, about 600 um2 on SKY130.`,
      `error chip-power-up ${b}: Register <boot> makes the reset of 3 registers (y, c, v) by counting from its initial value, which a chip does not have: reset them from an input.`,
      `error chip-memory-contents ${m}: Memory <mem> is written and has first contents, which a chip loses: make it a constant, or have the design write them after its reset.`,
      noReset('x', x), noReset('n', cn)];
  });

test('#11226 what a signal reaches, assignment by assignment: through a condition, a variable, an index, another process; not what only shares its process', () => {
  const src = vhdl('clk, a, b : in std_logic; q : out std_logic', '  signal s, t, u, w, z : std_logic;\n  signal m : std_logic_vector(1 downto 0);',
    "  process (clk) variable v : std_logic_vector(1 downto 0); begin if rising_edge(clk) then v(0) := a; s <= v(0); u <= b; if a = '1' then t <= b; end if; m(0) <= u; end if; end process;\n  w <= s;\n  z <= m(0);\n  q <= w and z;");
  const d = elaborate(compile([src]), 'm'), sig = n => d.signals.find(s => s.name === n), from = reach(d);
  const of = n => { const to = from(sig(n)); return ['s', 't', 'u', 'w', 'm', 'z', 'q'].filter(x => to.has({ sig: sig(x) })).join(' '); };
  assert.deepEqual([of('a'), of('b'), of('u'), of('w')], ['s t w q', 't u m z q', 'u m z q', 'w q']);
});

// the example with a reset from an input, rst, in place of its counter's, as the study's chip versions: `edits` of its top, those of its display's
const BOOT = /^ *signal (boot|rst) .*\n| *if boot \/= "1+" then boot <= boot \+ 1; end if;\n| *rst <= '1' when boot .*\n/gm;
const edited = (text, edits) => edits.reduce((t, [from, to]) => { assert.ok(t.includes(from), from); return t.replace(from, () => to); }, text);
const chipVersion = (name, top, edits) => example(name).design.map(s => {
  if (/sevenseg/.test(s.path)) return { ...s, text: edited(s.text, [['Port ( clk ', 'Port ( rst : in STD_LOGIC; clk '], ['if count = REFRESH - 1 then', 'if rst = \'1\' then count <= 0; sel <= "00"; elsif count = REFRESH - 1 then']]) };
  if (!s.path.endsWith(top)) return s;
  return { ...s, text: edited(s.text.replace(BOOT, ''), [['Port ( clk ', 'Port ( rst : in STD_LOGIC; clk '], ['port map ( clk => clk, digits', 'port map ( clk => clk, rst => rst, digits'], ...edits]) };
});
test('#11127 isqrt-fpga with a reset from an input (the study\'s chip version): accepted', () => {
  assert.deepEqual(said(chipCheck(chipVersion('isqrt-fpga', 'isqrt_top.vhd', [
    ['            sw_meta <= swOn;', "            if rst = '1' then sw_meta <= (others => '0'); n <= (others => '0'); remainder <= (others => '0'); root <= (others => '0'); else\n            sw_meta <= swOn;"],
    ['root <= unsigned(root_now); end if;', 'root <= unsigned(root_now); end if;\n            end if;'],
  ]), 'isqrt_top')), [HIGH]);
});
test('#11127 micro80-fpga with a reset from an input, its program a constant and 32 bytes of memory (the study\'s chip version): accepted', () => {
  const r = chipCheck(chipVersion('micro80-fpga', 'micro80_top.vhd', [
    ['    signal memory   : memory_t := PROGRAM_BYTES;', '    type ram_t is array (0 to 31) of STD_LOGIC_VECTOR (7 downto 0);\n    signal ram : ram_t;'],
    ['addr(15 downto 10) = "000000" then', 'addr(15 downto 8) = "00000011" then'],
    ['memory(to_integer(unsigned(addr(9 downto 0)))) <= data_out;', 'ram(to_integer(unsigned(addr(4 downto 0)))) <= data_out;'],
    ['mem_data <= memory(to_integer(unsigned(addr(9 downto 0))));', "if addr(9) = '1' then mem_data <= ram(to_integer(unsigned(addr(4 downto 0)))); else mem_data <= PROGRAM_BYTES(to_integer(unsigned(addr(6 downto 0)))); end if;"],
    ['            sw_meta <= swOn;', "            if rst = '1' then sw_meta <= (others => '0'); sw_sync <= (others => '0'); io_last <= '0'; io_data <= (others => '0'); digits <= (others => '1'); leds <= (others => '0'); count <= 0; flag <= '0'; else\n            sw_meta <= swOn;"],
    ['                count <= count + 1;\n            end if;', '                count <= count + 1;\n            end if;\n            end if;'],
  ]), 'micro80_top');
  assert.deepEqual([r.ok, r.diags.map(d => d.message), r.notes], [true, ['Memory <cpu.rbank> (16 x 8) becomes 128 flip-flops on a chip, about 4900 um2 on SKY130.', 'Memory <ram> (32 x 8) becomes 256 flip-flops on a chip, about 9700 um2 on SKY130.'], [HIGH]]);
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
