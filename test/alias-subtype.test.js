// A VHDL alias with a subtype of its own (#10265: alias z : std_logic_vector(3 downto 0) is x;), indexed with the bounds of
// the object it names: its own bounds and direction, read and written, of a port, a signal, a variable, a parameter, a
// constant and a slice, simulated and synthesized with no warnings, against values worked out by hand; what is refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { synthesisInput } from '../core/synth-front.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true });
const { lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
const { hdlText } = await import('../web/js/i18n-hdl.js');

const LIB = 'library ieee;\nuse ieee.std_logic_1164.all;\nuse ieee.numeric_std.all;\n';
// (its declarations from line 9 on)
const design = (decls, body) => `${LIB}entity c is
  port (clk : in std_logic; x : in std_logic_vector(11 downto 4); i : in unsigned(2 downto 0); y : out std_logic_vector(7 downto 0));
end;
architecture rtl of c is
  -- (the declarations)
${decls}
begin
${body}
end;
`;
const TB = { path: 'tb.v', text: `module tb;
  reg clk = 0; reg [7:0] x; reg [2:0] i; wire [7:0] y;
  c u(.clk(clk), .x(x), .i(i), .y(y));
  initial begin
    x = 8'hb2; i = 0; #1 clk = 1; #1 clk = 0; $display("%h", y);
    x = 8'h4d; i = 6; #1 clk = 1; #1 $display("%h", y);
  end
endmodule
` };
function run(sources) {
  const r = simulate(sources, 'tb');
  assert.deepEqual([...r.errors, ...r.design.diags].map((e) => e.message), []);
  return r.sim.log.map((l) => l.text).join(' ');
}

const REG = `process (clk) begin
  if rising_edge(clk) then z(7) <= x(4); z(6 downto 0) <= x(11 downto 5); end if;
end process;
y <= z;`;
const VAR = `process (x)
  variable v : std_logic_vector(11 downto 4);
  alias z : std_logic_vector(0 to 7) is v;
begin
  v := x;
  z(0) := not z(0);
  z(6 to 7) := "10";
  y <= v;
end process;`;
// x is b2, then 4d (10110010, 01001101): y each time
const WORDS = 'type words is array (natural range <>) of std_logic_vector(7 downto 0); signal m : words(4 to 5);';
const CASES = [
  ['other bounds', 'alias z : std_logic_vector(7 downto 0) is x;', 'y <= z(7) & z(6 downto 4) & z(3 downto 0);', 'b2 4d'],
  ['the other direction', 'alias z : std_logic_vector(0 to 7) is x;', 'g : for k in 0 to 7 generate y(k) <= z(k); end generate;', '4d b2'],
  ['an index that changes', 'alias z : std_logic_vector(0 to 7) is x;', "y(0) <= z(to_integer(i)); y(7 downto 1) <= (others => '0');", '01 00'],
  ['an output, written', 'alias o : std_logic_vector(1 to 8) is y;', 'o(1 to 4) <= x(7 downto 4); o(5) <= x(11); o(6 to 8) <= x(10 downto 8);', '2b d4'],
  ['a slice', 'alias z : std_logic_vector(1 to 4) is x(9 downto 6);', 'y <= "0000" & z(1) & z(2) & z(3) & z(4);', '0c 03'],
  ['its range', 'alias z : std_logic_vector(1 to 8) is x;', "g : for k in z'range generate y(8 - k) <= z(k); end generate;", 'b2 4d'],
  ['a register', 'signal q : std_logic_vector(11 downto 4) := x"00"; alias z : std_logic_vector(7 downto 0) is q;', REG, '59 a6'],
  ['a variable', '', VAR, '32 ce'],
  ['an array of vectors, read (#10268)', `${WORDS} alias n : words(0 to 1) is m;`, 'm(4) <= x; m(5) <= not x; y <= n(0)(7 downto 4) & n(1)(3 downto 0);', 'bd 42'],
  ['an array of vectors, written (#10268)', `${WORDS} alias n : words(0 to 1) is m;`, 'n(0) <= x; n(1) <= not x; y <= m(4)(7 downto 4) & m(5)(3 downto 0);', 'bd 42'],
  ['no range: its object\'s', 'alias z : std_logic_vector is x;', 'y <= z(11 downto 4);', 'b2 4d'],
];
for (const [name, decls, body, values] of CASES) {
  test(`#10265 an alias has its own subtype's bounds, simulated and synthesized: ${name}`, () => {
    const src = { path: 'c.vhd', text: design(decls, body) }, d = elaborate(compile([src]), 'c');
    assert.deepEqual(d.diags, []);
    const input = synthesisInput(d);
    assert.deepEqual(input.warnings, []);
    assert.equal(run([src, TB]), values);
    assert.equal(run([{ path: 'flat.v', text: input.text }, TB]), values);
  });
}

test('#10265 aliases of a clock, a number, a constant and subprograms\' parameters', () => {
  const text = `${LIB}entity tb is
end;
architecture sim of tb is
  signal clk : std_logic_vector(3 downto 2) := "00";
  alias c : std_logic_vector(1 downto 0) is clk;
  signal n : integer := 0;
  signal u : unsigned(9 downto 6) := "1001";
  alias w : unsigned(0 to 3) is u;
  constant K : std_logic_vector(7 downto 4) := x"8";
  alias kk : std_logic_vector(0 to 3) is K;
  signal o : std_logic_vector(7 downto 4);
  function first(p : std_logic_vector) return std_logic is
    alias q : std_logic_vector(0 to p'length - 1) is p;
  begin
    return q(0);
  end;
  procedure set(signal p : out std_logic_vector(7 downto 4)) is
    alias q : std_logic_vector(3 downto 0) is p;
  begin
    q(3) <= '1';
    q(2 downto 0) <= "010";
  end;
begin
  process (clk) begin
    if rising_edge(c(0)) then n <= n + 1; end if;
  end process;
  process begin
    wait for 1 ns;
    clk(2) <= '1';
    set(o);
    wait for 1 ns;
    report integer'image(n) & " " & integer'image(to_integer(w)) & " " & integer'image(c'left);
    report std_logic'image(w(0)) & std_logic'image(kk(0)) & std_logic'image(first("0100")) & std_logic'image(first(K));
    report std_logic'image(o(7)) & std_logic'image(o(6)) & std_logic'image(o(5)) & std_logic'image(o(4));
    wait;
  end process;
end;
`;
  assert.equal(run([{ path: 'tb.vhd', text }]), "1 9 1 '1''1''0''1' '1''0''1''0'");
});

test('#10265 refused with their line, in Portuguese too: another length, an array of vectors against its object\'s direction', () => {
  const said = (decls, body = 'y <= x;') => { const lib = compile([{ path: 'c.vhd', text: design(decls, body) }]), d = elaborate(lib, 'c');
    return [...lib.errors, ...d.diags, ...designChecks(lib, d, { lint: false })].map((e) => `${e.severity}: ${e.line}: ${e.message}`); };
  const length = "alias 'z' has 4 elements, and the object it names has 8", array = "alias 'n': an array of vectors against its object's direction (1 downto 0, its object's 4 to 5) is not supported";
  assert.deepEqual(said('  alias z : std_logic_vector(3 downto 0) is x;'), [`error: 9: ${length}`]);
  const M = '  type words is array (natural range <>) of std_logic_vector(7 downto 0);\n  signal m : words(4 to 5);\n';
  assert.deepEqual(said(`${M}  alias n : words(1 downto 0) is m;`, 'm(4) <= x; m(5) <= not x; y <= m(5);'), [`error: 11: ${array}`]);
  assert.deepEqual(said(`${M}  alias n : words(4 to 5) is m;`, 'm(4) <= x; m(5) <= not x; y <= n(5);'), []);
  assert.equal(hdlText(length), "o alias 'z' tem 4 elementos, e o objeto a que dá nome tem 8");
  assert.equal(hdlText(array), "alias 'n': um array de vetores no sentido contrário ao do seu objeto (1 downto 0, o do objeto 4 to 5) não é suportado");
});
