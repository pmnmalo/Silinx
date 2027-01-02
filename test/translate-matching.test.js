// VHDL-2008's ?= and ?/= translated to Verilog (#12190): `v ?= "01--"` was `v == 4'b01xx`, which is never true. The '-' bits are left out of the
// comparison, `(v & 4'b1100) == 4'b0100`; what has no such form is an error. The Verilog is simulated beside the VHDL, for every value.
import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';
import { translateSource } from '../core/translate.js';

const LIB = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\n';
const vhdl = text => [{ path: 't.vhd', lang: 'vhdl', vhdl2008: true, text }];
const toVerilog = text => translateSource(text, { path: 't.vhd', to: 'verilog', vhdl2008: true });
const notes = (sources) => { const r = simulate(sources, 'b', { until: 1e9 }); assert.deepEqual((r.errors ?? []).map(e => e.message), []); return r.sim.log.map(l => l.text.trim()); };

const DESIGN = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is port (v, w : in std_logic_vector(3 downto 0); b : in std_logic; u : in unsigned(3 downto 0); s : in signed(3 downto 0); q : out std_logic_vector(0 to 19)); end;
architecture a of t is constant k : std_logic_vector(3 downto 0) := "1--0"; begin
 q(0) <= '1' when v ?= "01--" else '0'; q(1) <= '1' when "1--0" ?/= v else '0'; q(2) <= '1' when v ?= w else '0'; q(3) <= '1' when v ?= k else '0'; q(4) <= '1' when b ?= '-' else '0'; q(5) <= '1' when b ?= '1' else '0';
 q(6) <= '1' when u ?= "1-01" else '0'; q(7) <= '1' when s ?/= "1-01" else '0'; q(8) <= '1' when v ?= "----" else '0'; q(9) <= '0'; q(10) <= '1' when u ?= 5 else '0'; q(11) <= '1' when v(3 downto 2) & b ?= "1-0" else '0';
 q(12) <= '1' when v ?= x"5" else '0'; q(13) <= '1' when v ?= "01--" and w ?= "0000" else '0'; q(14) <= '1' when not (v ?= "01--") else '0'; q(16) <= '1' when v ?= "01" & "--" else '0'; q(17) <= '1' when std_logic_vector'("-1-0") ?= v else '0'; q(15) <= '0'; q(18) <= '1' when v ?/= "----" else '0'; q(19) <= '1' when v ?/= k else '0';
end;`;

test('#12190 each form gives in Verilog what it gives in VHDL: literals on either side, a constant, a bit, unsigned, signed, a concatenation', () => {
  assert.deepEqual(hdlCheck({ path: 't.vhd', sources: vhdl(DESIGN), lint: false }).diags.map(d => d.message), []);
  const v = toVerilog(DESIGN);
  assert.deepEqual([v.errors, v.warnings ?? []], [[], []]);
  assert.match(v.text, /assign q\[0\] = \(v & 4'b1100\) == 4'b0100 \?/);
  assert.doesNotMatch(v.text.replace(/localparam.*/, ''), /'b[01]*x/);
  const want = notes(vhdl(`${DESIGN}\n${LIB}entity b is end;
architecture a of b is signal n : std_logic_vector(8 downto 0); signal q : std_logic_vector(0 to 19); begin
  u : entity work.t port map (n(3 downto 0), n(7 downto 4), n(8), unsigned(n(3 downto 0)), signed(n(3 downto 0)), q);
  process begin for i in 0 to 511 loop n <= std_logic_vector(to_unsigned(i, 9)); wait for 1 ns; report to_string(q); end loop; wait; end process; end;`));
  const got = notes([{ path: 't.v', lang: 'verilog', text: `${v.text}\nmodule b; reg [8:0] n; wire [0:19] q; integer i;
  t u(.v(n[3:0]), .w(n[7:4]), .b(n[8]), .u(n[3:0]), .s(n[3:0]), .q(q));
  initial for (i = 0; i < 512; i = i + 1) begin n = i; #1 $display("%b", q); end endmodule` }]);
  assert.equal(want.length, 512);
  assert.deepEqual(got, want);
});

test('#12190 in a process, of a variable, of a vector as wide as a generic, with an H and an L', () => {
  const v = toVerilog(`library ieee; use ieee.std_logic_1164.all;
entity t is generic (n : integer := 4); port (v : in std_logic_vector(n - 1 downto 0); w : in std_logic_vector(3 downto 0); q : out std_logic_vector(0 to 1)); end;
architecture a of t is begin process (all) variable x : std_logic_vector(3 downto 0); begin x := w; if x ?= "01--" then q(0) <= '1'; elsif x ?/= "1--1" then q(0) <= '0'; else q(0) <= w(0); end if; q(1) <= '0'; if v ?= "HL--" then q(1) <= '1'; end if; end process; end;`);
  assert.deepEqual(v.errors, []);
  for (const s of ["if ((x & 4'b1100) == 4'b0100)", "else if ((x & 4'b1001) != 4'b1001)", "if ((v & 4'b1100) == 4'b1000)"]) assert.ok(v.text.includes(s), s);
});

test('#12190 what has no such form in Verilog is an error that says so', () => {
  const errors = text => toVerilog(text).errors.map(e => `${e.line}: ${e.message}`);
  const runs = op => `3: a ${op} with a '-' known only as it runs cannot be translated to Verilog`;
  const unit = (decls, value, port = 'v : in std_logic_vector(3 downto 0); i : in unsigned(0 downto 0)', body = '') => `${LIB}entity t is port (${port}; q : out std_logic); end;\narchitecture a of t is ${decls} begin ${body} q <= '1' when ${value} else '0'; end;`;
  assert.deepEqual(errors(unit('type m is array (0 to 1) of std_logic_vector(3 downto 0); constant k : m := ("01--", "1111");', 'v ?= k(to_integer(i))')), [runs('?=')]);
  assert.deepEqual(errors(unit('signal m, n : std_logic_vector(3 downto 0);', 'v ?/= n', undefined, `m <= "1---" when v = "0000" else "0000"; n <= m;`)), [runs('?/=')]);
  assert.deepEqual(errors(unit('', 'v ?= "0X01"')), ['3: a ?= with an X, a Z, a W or a U cannot be translated to Verilog']);
  assert.deepEqual(errors(unit('', 'v ?= "01--"', 'v : in unsigned(5 downto 0)')), ['3: a ?= of operands of different lengths cannot be translated to Verilog']);
});

test('#12190 with no - anywhere, ?= and ?/= are written == and !=, as before', () => {
  const v = toVerilog(`${LIB}entity t is port (v, w : in std_logic_vector(3 downto 0); q : out std_logic_vector(0 to 1)); end;\narchitecture a of t is signal d : std_logic_vector(3 downto 0); begin d <= "0000" when v ?= "1---" else w; q(0) <= '1' when v ?= d else '0'; q(1) <= '1' when w ?/= "0101" else '0'; end;`);
  assert.deepEqual(v.errors, []);
  assert.ok(v.text.includes('v == d ?') && v.text.includes("w != 4'b0101 ?"), v.text);
});

test('#12190 a name is its own scope\'s: two processes each with an x, one of a function, of a block; a based literal and an aggregate', () => {
  const unit = (decls, body) => toVerilog(`${LIB}entity t is port (v, w : in std_logic_vector(3 downto 0); q, r : out std_logic); end;\narchitecture a of t is ${decls} begin\n${body}\nend;`);
  const two = 'process (all) variable x : std_logic_vector(3 downto 0); begin x := "1---"; r <= \'0\'; if v ?= "01--" then r <= x(3); end if; end process;\n';
  const named = unit('', `${two}process (all) variable x : std_logic_vector(3 downto 0); begin x := w; q <= '0'; if v ?= x then q <= '1'; end if; end process;`);
  assert.deepEqual(named.errors, []);
  assert.match(named.text, /if \(v == x\w*\)/);
  const same = unit('', `process (all) variable x : std_logic_vector(3 downto 0); begin x := "1---"; q <= '0'; r <= '0'; if v ?= x then q <= '1'; end if; end process;`);
  assert.deepEqual(same.errors.map(e => e.message), ["a ?= with a '-' known only as it runs cannot be translated to Verilog"]);
  const inner = unit('constant k : std_logic_vector(3 downto 0) := "0---";', `r <= '1' when v ?= k else '0'; b : block constant k : std_logic_vector(3 downto 0) := "11--"; begin q <= '1' when v ?= k else '0'; end block;`);
  assert.deepEqual(inner.errors, []);
  assert.ok(inner.text.includes("(v & 4'b1000) == 4'b0000") && inner.text.includes("(v & 4'b1100) == 4'b1100"), inner.text);
  const based = unit('constant k : std_logic_vector(3 downto 0) := b"1_--_0";', `r <= '1' when v ?= k else '0'; q <= '1' when v ?= x"-" else '0';`);
  assert.deepEqual(based.errors, []);
  assert.ok(based.text.includes("(v & 4'b1001) == 4'b1000") && based.text.includes("1'b1 ?"), based.text);
  const made = unit("constant k : std_logic_vector(3 downto 0) := (3 => '1', others => '-');", "r <= '0'; q <= '1' when v ?= k else '0';");
  assert.deepEqual(made.errors.map(e => e.message), ["a ?= with a constant whose '-' is not in a literal cannot be translated to Verilog"]);
});

test('#12194 =, /=, < with a -, an X, a Z, a W or a U are refused: VHDL compares the characters, and Verilog\'s == gives an x', () => {
  const unit = (value, decls = '') => `${LIB}entity t is port (v, w : in std_logic_vector(3 downto 0); b : in std_logic; u : in unsigned(3 downto 0); q : out std_logic); end;\narchitecture a of t is constant k : std_logic_vector(3 downto 0) := "1--0"; ${decls} begin q <= '1' when ${value} else '0'; end;`;
  const said = (value, decls) => { const r = toVerilog(unit(value, decls)); assert.deepEqual(r.warnings ?? [], []); return r.errors.map(e => `${e.line}: ${e.message}`).join('; '); };
  const dash = op => `3: a ${op} with a '-', which only ?${op} takes as any value, cannot be translated to Verilog`, other = (op, c) => `3: a ${op} with a '${c}' cannot be translated to Verilog`;
  for (const [value, want] of [['v /= "01--"', dash('/=')], ['v = "01--"', dash('=')], ['"01--" = v', dash('=')], ['v = k', dash('=')], ['u /= "1-01"', dash('/=')], ["not (b = '-')", dash('=')], ["v = (3 downto 0 => '-')", dash('=')],
    ['v(1 downto 0) & b /= "1-" & \'0\'', dash('/=')], ['v = std_logic_vector\'("0--1")', dash('=')], ["b = 'Z'", other('=', 'Z')], ["b /= 'X'", other('/=', 'X')], ['v /= "0U00"', other('/=', 'U')], ['v = "W000"', other('=', 'W')], ['v < "01--"', other('<', '-')]]) assert.equal(said(value), want, value);
  const table = 'type m is array (0 to 1) of std_logic_vector(3 downto 0); constant t2 : m := ("0000", "01--");';
  assert.equal(said('v /= t2(to_integer(u(0 downto 0)))', table), dash('/='));
  // (a row, a bit or a slice at a known place: it alone counts; at one known as it runs, any)
  const parts = `${table} constant k8 : std_logic_vector(7 downto 0) := "01--0101"; constant u8 : std_logic_vector(0 to 7) := "01--0101"; constant t3 : m := (1 => "1111", others => "--00"); constant g : std_logic_vector(3 downto 0) := (2 => '-', others => '0'); constant n : integer := 3; constant f : std_logic_vector := "01--0101"; constant c : std_logic_vector(3 downto 0) := "01" & "--"; constant kn : std_logic_vector(n downto 0) := "01--";`;
  for (const ok of ['v = t2(0)', 'v /= t3(1)', 'v = k8(3 downto 0)', 'v = u8(4 to 7)', 'v(1 downto 0) = k8(7 downto 6)', 'v(0) = k8(7)', 'v(0) /= u8(0)', 'v(0) = g(1)', 'v(1 downto 0) = g(1 downto 0)', 'v = k8(n downto n - 3)', 'v = f(4 to 7)', 'v(0) = f(n - 2)', 'v(1 downto 0) = c(3 downto 2)', 'v(0) = kn(n)', 'v(0) = c(n - 1)']) assert.equal(said(ok, parts), '', ok);
  for (const [bad, op] of [['v = t2(1)', '='], ['v = t3(0)', '='], ['v /= k8(7 downto 4)', '/='], ['v = u8(0 to 3)', '='], ['v(0) /= k8(4)', '/='], ['v(0) = u8(2)', '='], ['v(0) = g(2)', '='], ['v(1 downto 0) = g(3 downto 2)', '='], ['v(0) = k8(to_integer(u))', '='], ['v = k8(n + 4 downto n + 1)', '='], ['v = f(0 to n)', '='], ['v(0) = c(n - 3)', '='], ['v(0) = kn(0)', '=']]) assert.equal(said(bad, parts), dash(op), bad);
  // the simulation, which the Verilog did not follow: always true
  assert.deepEqual(notes(vhdl(`${unit('v /= "01--"')}\n${LIB}entity b is end;\narchitecture a of b is signal v : std_logic_vector(3 downto 0) := "0101"; signal q : std_logic; begin u : entity work.t port map (v, v, '0', unsigned(v), q); process begin wait for 1 ns; report std_logic'image(q); wait; end process; end;`)), ["'1'"]);
});

test('#12194 what has 0, 1, L and H alone, a constant\'s own bits, a case\'s choice and a value given are translated as before', () => {
  const v = toVerilog(`${LIB}entity t is port (v : in std_logic_vector(3 downto 0); q : out std_logic_vector(0 to 3); z : out std_logic); end;
architecture a of t is constant k : std_logic_vector(3 downto 0) := "1--0"; begin q(0) <= '1' when v = "HL01" else '0'; q(1) <= '1' when v(3) = k(3) else '0'; z <= 'Z' when v /= "0000" else '-';
process (all) begin case v is when "01--" => q(2) <= '1'; when others => q(2) <= '0'; end case; end process; q(3) <= '1' when v > "0011" else '0'; end;`);
  assert.deepEqual([v.errors, v.warnings ?? []], [[], []]);
  for (const s of ["v == 4'b1001 ?", 'v[3] == k[3] ?', "v != 4'b0000 ?", "v > 4'b0011 ?"]) assert.ok(v.text.includes(s), `${s}\n${v.text}`);
});
