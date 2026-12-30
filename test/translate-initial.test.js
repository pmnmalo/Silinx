// The initial values of a Verilog module translated to VHDL, and of a VHDL one to Verilog (#10243): an output's, a
// register's, a memory's, one worked out by an initial block; a signal that an initial block and another block both drive.
// Each source and its translation simulated with no message, the values against ones worked out here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../core/compile.js';
import { translateSource } from '../core/translate.js';

/** q (4 bits, in binary) before the first clock's edge and after each of six, d counting 1, 2… (a: its low bits, we). */
function values(path, text, vhdlBench = false) {
  const tb = vhdlBench ? `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity tb is end;
architecture s of tb is
  signal clk : std_logic := '0'; signal d : std_logic_vector(3 downto 0) := "0001"; signal q : std_logic_vector(3 downto 0);
begin
  dut : entity work.t port map (clk => clk, d => d, q => q);
  process begin
    wait for 5 ns; report std_logic'image(q(3)) & std_logic'image(q(2)) & std_logic'image(q(1)) & std_logic'image(q(0));
    for i in 0 to 5 loop
      wait for 5 ns; clk <= '1'; wait for 5 ns; report std_logic'image(q(3)) & std_logic'image(q(2)) & std_logic'image(q(1)) & std_logic'image(q(0));
      clk <= '0'; d <= std_logic_vector(unsigned(d) + 1);
    end loop;
    wait;
  end process;
end;` : `module tb; reg clk = 0; reg [3:0] d = 1; wire [3:0] q; integer i; t dut (.clk(clk), .d(d), .q(q));
    initial begin #5 $display("%b", q); for (i = 0; i < 6; i = i + 1) begin #5 clk = 1; #5 $display("%b", q); clk = 0; d = d + 1; end $finish; end endmodule`;
  const r = simulate([{ path, text }, { path: vhdlBench ? 'tb.vhd' : 'tb.v', text: tb }], 'tb', { until: 1e9 });
  assert.deepEqual([r.errors, r.warnings ?? []], [[], []], text);
  return r.sim.log.map(l => String(l.text).trim().replace(/'/g, '')).filter(s => /^[01xzu]{4}$/i.test(s));
}
const bin = l => l.map(n => (typeof n === 'string' ? n : (n & 15).toString(2).padStart(4, '0')));
/** The translation of a source, both simulated: the values wanted of each. */
function same(name, path, text, want) {
  const to = /\.s?v$/.test(path) ? 'vhdl' : 'verilog', r = translateSource(text, { path, to });
  assert.deepEqual([r.ok, r.errors ?? []], [true, []], name);
  assert.deepEqual(values(path, text, to === 'verilog'), bin(want), `${name}: the source`);
  assert.deepEqual(values(to === 'vhdl' ? 't.vhd' : 't.v', r.text), bin(want), `${name}: ${r.text}`);
  return r.text;
}
const HEAD = 'module t(input clk, input [3:0] d, output reg [3:0] q);\n';
const v = (name, body, want, head = HEAD) => same(name, 't.v', `${head}${body}\nendmodule\n`, want);
const REG = '\nalways @(posedge clk) q <= d;', D = [1, 2, 3, 4, 5, 6];

test('#10243 Verilog to VHDL: an output reg\'s initial value, whether the module reads it or not', () => {
  const h = v('an initial block', `initial q = 9;${REG}`, [9, ...D]);
  assert.match(h, /signal q_i : std_logic_vector\(3 downto 0\) := "1001";/);
  assert.match(h, /q <= q_i;/);
  assert.doesNotMatch(h, /wait;/);
  v('its declaration', REG, [9, ...D], HEAD.replace('reg [3:0] q', 'reg [3:0] q = 9'));
  v('both: the block\'s', `initial q = 9;${REG}`, [9, ...D], HEAD.replace('reg [3:0] q', 'reg [3:0] q = 3'));
  v('with <=', `initial q <= 9;${REG}`, [9, ...D]);
  v('read by the module', 'initial q = 9;\nalways @(posedge clk) q <= q + d;', [9, 10, 12, 15, 3, 8, 14]);
  v('never assigned', 'initial q = 9;', Array(7).fill(9));
  v('a latch', 'initial q = 9;\nalways @* if (d > 2) q = d;', [9, 9, 9, 3, 4, 5, 6]);
  // (none: no signal of its own, as before)
  const none = translateSource(`${HEAD}${REG}\nendmodule\n`, { path: 't.v', to: 'vhdl' }).text;
  assert.doesNotMatch(none, /signal|:=/);
  const sv = 'module t(input logic clk, input logic [3:0] d, output logic [3:0] q);\ninitial q = 4\'d9;\nalways_ff @(posedge clk) q <= d;\nendmodule\n';
  same('SystemVerilog', 't.sv', sv, [9, ...D]);
  same('SystemVerilog, its declaration', 't.sv', sv.replace('logic [3:0] q)', "logic [3:0] q = 4'd9)").replace("initial q = 4'd9;\n", ''), [9, ...D]);
});

test('#10243 Verilog to VHDL: an initial value that is not one literal is the declaration\'s, not a second driver', () => {
  v('a localparam, declared after it', `reg [3:0] r; localparam K = 9;\ninitial r = K;\nalways @(posedge clk) r <= d;\nalways @* q = r;`, [9, ...D]);
  v('a parameter', `initial q = K + 1;${REG}`, [9, ...D], HEAD.replace('t(', 't #(parameter K = 8) ('));
  v('an operation', `initial q = ~4'd6;${REG}`, [9, ...D]);
  v('a bit of it', `initial begin q = 1; q[3] = 1; end${REG}`, [9, ...D]);
  v('a part, over its declaration\'s', `reg [3:0] r = 1;\ninitial r[3:2] = 2;\nalways @(posedge clk) r <= d;\nalways @* q = r;`, [9, ...D]);
  v('some of its bits', `initial q[3:2] = 2;${REG}`, ['10xx', ...D]);
  v('a loop', `integer i;\ninitial for (i = 0; i < 4; i = i + 1) q[i] = i % 3 == 0;${REG}`, [9, ...D]);
  v('a condition', `localparam FAST = 1;\ninitial if (FAST) q = 9; else q = 3;${REG}`, [9, ...D]);
  // (a variable of its block: read again in it)
  assert.match(v('a variable', 'reg [3:0] n;\ninitial n = 5;\nalways @(posedge clk) begin n = n + 1; q <= n; end', ['xxxx', 6, 7, 8, 9, 10, 11]), /variable n : std_logic_vector\(3 downto 0\) := "0101";/);
});

test('#10243 Verilog to VHDL: a memory\'s initial value, an aggregate, also when it is written', () => {
  const rom = v('a ROM', "reg [3:0] m [0:7]; integer i;\ninitial begin for (i = 0; i < 8; i = i + 1) m[i] = 15 - i; m[2] = 0; end\nalways @(posedge clk) q <= m[d[2:0]];", ['xxxx', 14, 0, 12, 11, 10, 9]);
  assert.match(rom, /signal m : m_t := \(0 => "1111", 1 => "1110", 2 => /);
  // (written at each edge at d, read at d - 1 the next: the value written, the first time the initial one)
  const ram = v('a RAM', 'reg [3:0] m [7:0]; integer i;\ninitial for (i = 0; i < 8; i = i + 1) m[i] = 7;\nwire [2:0] a = d - 1;\nalways @(posedge clk) begin m[d[2:0]] <= d + 8; q <= m[a]; end', ['xxxx', 7, 9, 10, 11, 12, 13]);
  assert.match(ram, /:= \(others => "0111"\);/);
  // (longer than a line; elements not given)
  const long = translateSource(`${HEAD}reg [3:0] m [0:19]; integer i;\ninitial for (i = 0; i < 18; i = i + 1) m[i] = i;\nalways @(posedge clk) q <= m[d];\nendmodule\n`, { path: 't.v', to: 'vhdl' });
  assert.match(long.text, /others => \(others => 'X'\)\);/);
  assert.deepEqual(values('t.vhd', long.text), bin(['xxxx', ...D]));
});

test('#10243 Verilog to VHDL: a generate\'s registers, each with its own initial value', () => {
  const h = v('a generate', "genvar g;\ngenerate for (g = 0; g < 4; g = g + 1) begin : b\n reg r;\n initial r = 1;\n always @(posedge clk) r <= d[g];\n assign q[g] = r;\nend endgenerate", [15, ...D], HEAD.replace('reg ', ''));
  assert.match(h, /generate\s+signal r : std_logic := '1';\s+begin/);
});

test('#10243 Verilog to VHDL: a test bench\'s start apart from its stimuli; a signal two blocks drive refused with its line', () => {
  const bench = 'module tb2;\nreg clk, rst; reg [3:0] n;\ninitial begin\nclk = 0; rst = 1; #12 rst = 0; #50 $display("%0d", n); $finish;\nend\nalways #5 clk = ~clk;\nalways @(posedge clk) if (rst) n <= 0; else n <= n + 1;\nendmodule\n';
  const text = translateSource(bench, { path: 't.v', to: 'vhdl' }).text;
  assert.match(text, /signal clk : std_logic := '0';/);
  assert.match(text, /begin\s+rst <= '1';\s+wait for 12 ns;/);
  // (rst at 0 from 12 ns: the edges at 15, 25, 35, 45 and 55 ns counted)
  for (const [path, x] of [['t.v', bench], ['t.vhd', text]]) {
    const r = simulate([{ path, text: x }], 'tb2', { until: 1e9 });
    assert.deepEqual([r.errors, r.warnings ?? []], [[], []], x);
    assert.equal(String(r.sim.log[0].text).trim(), '5', x);
  }
  const no = (body, line, name = 'q') => {
    const r = translateSource(`${HEAD}${body}\nendmodule\n`, { path: 't.v', to: 'vhdl' });
    assert.deepEqual([r.ok, r.errors], [false, [{ line, message: `'${name}', given a value by an initial block (other than a constant at its start) and by another block, cannot be translated to VHDL` }]]);
  };
  no(`initial begin q = 0;\n #5 q = 1; end${REG}`, 3);
  no(`initial\n q = d;${REG}`, 3);
  no("genvar g;\ngenerate for (g = 0; g < 4; g = g + 1) begin : b\n initial\n q[g] = 1;\nend endgenerate\nalways @(posedge clk) q <= d;", 5);
});

const VHEAD = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\n';
const vhd = (name, decls, body, want, q = 'q : out std_logic_vector(3 downto 0)', more = '') =>
  same(name, 't.vhd', `${more}${VHEAD}entity t is port (clk : in std_logic; d : in std_logic_vector(3 downto 0); ${q}); end t;\narchitecture r of t is\n${decls}\nbegin\n${body}\nend r;\n`, want);
const VREG = 'process (clk) begin if rising_edge(clk) then q <= d; end if; end process;';

test('#10243 VHDL to Verilog: an out port\'s default, and the value of a signal that nothing drives', () => {
  assert.match(vhd('an out port', '', VREG, [9, ...D], 'q : out std_logic_vector(3 downto 0) := "1001"'), /output reg \[3:0\] q = 4'b1001/);
  // (nothing else drives it: an assign, as XST for the Spartan-3E loses an output reg's value that no block gives, #11691)
  for (const [name, type, value, ports] of [['never driven', 'std_logic_vector(3 downto 0) := "1001"', "4'b1001", ''], ['beside another', 'std_logic_vector(3 downto 0) := "1001"', "4'b1001", "; z : out std_logic := '1'"]]) {
    const t = vhd(name, '', '', Array(7).fill(9), `q : out ${type}${ports}`);
    assert.match(t, /output wire \[3:0\] q\b(?! =)/);
    assert.ok(t.includes(`    assign q = ${value};\n`), t);
    assert.equal(t.includes("    assign z = 1'b1;\n"), !!ports, t);
    assert.doesNotMatch(t, /\breg\b|initial/);
  }
  assert.match(vhd('driven by a statement', '', 'q <= d;', [1, 1, 2, 3, 4, 5, 6], 'q : out std_logic_vector(3 downto 0) := "1001"'), /output wire \[3:0\] q\b(?! =)/);
  assert.match(vhd('a constant signal', 'signal s : std_logic_vector(3 downto 0) := "1001";', 'q <= s;', Array(7).fill(9)), /reg \[3:0\] s = 4'b1001;/);
  // (a memory that is only read is a reg: an initial block writes it)
  assert.match(vhd('a ROM', 'type m_t is array (0 to 3) of std_logic_vector(3 downto 0);\nsignal m : m_t := ("0011", "0101", "0110", "1001");', 'q <= m(to_integer(unsigned(d(1 downto 0))));', [5, 5, 6, 9, 3, 5, 6]), /reg \[3:0\] m \[0:3\];/);
  // (into an instance: its input holds the value, its output drives the other)
  const inv = `${VHEAD}entity inv is port (a : in std_logic_vector(3 downto 0); b : out std_logic_vector(3 downto 0)); end inv;\narchitecture r of inv is begin b <= not a; end r;\n`;
  for (const [name, decl, of] of [['an entity', '', 'entity work.inv'], ['a component', 'component inv port (a : in std_logic_vector(3 downto 0); b : out std_logic_vector(3 downto 0)); end component;', 'inv']]) {
    const t = vhd(name, `signal s, o : std_logic_vector(3 downto 0) := "0110";\n${decl}`, `i1 : ${of} port map (a => s, b => o);\nq <= o;`, Array(7).fill(9), undefined, inv);
    assert.match(t, /reg \[3:0\] s = 4'b0110;\s+wire \[3:0\] o;/);
  }
});
