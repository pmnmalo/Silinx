// A VHDL architecture's declarations that read its ports (#10259: constant N : integer := x'length, refused, the ports being
// elaborated after the constants), and a port of an unconstrained array type (#10263: x : in std_logic_vector, one bit
// with no message), its bounds its actual's. Against the values the language gives; the synthesis input simulated the same.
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
const NO_BOUNDS = "port 'x' of 'u' has no bounds of its own, and its actual gives none: connect it to a signal or a slice";
/** Every message of a design's check, warnings and all. */
function said(text, top) {
  const lib = compile([{ path: 'd.vhd', text }]), d = elaborate(lib, top);
  return [...lib.errors, ...d.diags, ...designChecks(lib, d, { lint: true })].map((e) => `${e.severity}: ${e.line}: ${e.message}`);
}
function run(sources) {
  const r = simulate(sources, 'tb');
  assert.deepEqual(r.errors.map((e) => e.message), []);
  assert.deepEqual(r.design.diags.map((e) => e.message), []);
  return r.sim.log.map((l) => l.text);
}
/** The design and its synthesis input (no warnings) under the same bench: what each prints. */
function both(text, top, tb) {
  assert.deepEqual(said(text, top), []);
  const input = synthesisInput(elaborate(compile([{ path: 'd.vhd', text }]), top));
  assert.deepEqual(input.warnings, []);
  const bench = { path: 'tb.v', text: tb }, out = run([{ path: 'd.vhd', text }, bench]);
  assert.deepEqual(run([{ path: 'flat.v', text: input.text }, bench]), out);
  return out;
}

test('#10259 constants, subtypes and types that read the attributes of the entity\'s ports', () => {
  const text = `${LIB}entity c is
  port (x : in std_logic_vector(7 downto 0); y : out std_logic_vector(7 downto 0); z : out unsigned(3 downto 0));
end;
architecture rtl of c is
  constant N : integer := x'length;
  constant H : natural := x'high;
  constant W : natural := z'length;
  subtype word is std_logic_vector(x'range);
  type words is array (0 to N - 1) of std_logic_vector(y'range);
  signal s : word;
  signal m : words;
begin
  s <= not x;
  g : for i in 0 to N - 1 generate
    m(i) <= s;
  end generate;
  y <= m(N - 1);
  z <= to_unsigned(N, W) when x(H) = '1' else (others => '0');
end;
`;
  assert.deepEqual(both(text, 'c', `module tb;
  reg [7:0] x; wire [7:0] y; wire [3:0] z;
  c u(.x(x), .y(y), .z(z));
  initial begin x = 8'hc1; #1 $display("%h %0d", y, z); x = 8'h03; #1 $display("%h %0d", y, z); end
endmodule
`), ['3e 8', 'fc 0']);
});

test('#10259 a constant that reads a port\'s value, or a name not declared, is still refused', () => {
  const of = (value) => said(`${LIB}entity c is
  port (x : in std_logic; y : out std_logic);
end;
architecture rtl of c is
  constant K : ${value};
begin
  y <= x;
end;
`, 'c');
  assert.deepEqual(of('std_logic := x'), ['error: 8: expression is not constant']);
  assert.deepEqual(of("integer := w'length"), ["error: 8: 'w' is not declared"]);
});

// (what the entity sees of its port: 'length, 'left, and its leftmost bit)
const SEES = (type, bit = '') => `${LIB}use work.p.all;
entity t is
  port (x : in ${type}; n, l : out integer; z : out std_logic);
end;
architecture rtl of t is
  constant K : integer := x'length;
begin
  n <= K;
  l <= x'left;
  z <= x(x'left)${bit};
end;
`;
const PACKAGE = `${LIB}package p is
  type words is array (natural range <>) of std_logic_vector(3 downto 0);
end;
`;
const bench = (actual) => `${LIB}use work.p.all;
entity tb is
end;
architecture sim of tb is
  signal n, l : integer;
  signal z : std_logic;
  signal a : std_logic_vector(7 downto 0) := x"80";
  signal b : std_logic_vector(2 to 5) := "1000";
  signal w : words(0 to 2) := (x"8", x"0", x"0");
begin
  u : entity work.t port map (${actual}, n => n, l => l, z => z);
  process
  begin
    wait for 1 ns;
    report integer'image(n) & " " & integer'image(l) & " " & std_logic'image(z);
    wait;
  end process;
end;
`;
const ACTUALS = [
  ['a signal', 'std_logic_vector', 'x => a', "8 7 '1'"],
  ['a slice', 'std_logic_vector', 'x => a(7 downto 5)', "3 7 '1'"],
  ['an ascending signal', 'std_logic_vector', 'x => b', "4 2 '1'"],
  ['a literal, from 0 up', 'std_logic_vector', 'x => "10"', "2 0 '1'"],
  ['an expression', 'std_logic_vector', 'x => not a', "8 7 '0'"],
  ['a conversion', 'unsigned', 'x => unsigned(a)', "8 7 '1'"],
  ['an array of vectors', 'words', 'x => w', "3 0 '1'", '(3)'],
];
for (const [name, type, actual, values, bit] of ACTUALS) {
  test(`#10263 a port of an unconstrained array type has its actual's bounds: ${name}`, () => {
    assert.deepEqual(run([{ path: 'd.vhd', text: PACKAGE + SEES(type, bit) }, { path: 'tb.vhd', text: bench(actual) }]), [values]);
  });
}

test('#10263 no bounds to take: refused with one message, in Portuguese too; the entity alone passes its check', () => {
  const one = PACKAGE + SEES('std_logic_vector');
  const r = simulate([{ path: 'd.vhd', text: one }, { path: 'tb.vhd', text: bench("x(1) => a(1), x(0) => a(0)") }], 'tb');
  assert.deepEqual(r.design.diags.map((e) => `${e.severity}: ${e.file}:${e.line}: ${e.message}`), [`error: tb.vhd:14: ${NO_BOUNDS}`]);
  assert.equal(hdlText(NO_BOUNDS), "o porto 'x' de 'u' não tem limites próprios, e o que lhe está ligado não lhe dá nenhuns: ligue-o a um sinal ou a uma fatia de um sinal");
  assert.deepEqual(elaborate(compile([{ path: 'd.vhd', text: one }]), 't').diags, []);
});

test('#10259 #10263 a recursion on the width of an unconstrained port, simulated and synthesized, no warnings', () => {
  const text = `${LIB}entity parity is
  port (x : in std_logic_vector; y : out std_logic);
end;
architecture rtl of parity is
  constant N : integer := x'length;
  signal p, q : std_logic;
begin
  leaf : if N = 1 generate
    y <= x(x'low);
  end generate;
  node : if N > 1 generate
    u : entity work.parity port map (x => x(x'low + N/2 - 1 downto x'low), y => p);
    v : entity work.parity port map (x => x(x'high downto x'low + N/2), y => q);
    y <= p xor q;
  end generate;
end;
${LIB}entity top is
  port (a : in std_logic_vector(12 downto 0); y : out std_logic);
end;
architecture rtl of top is
begin
  u : entity work.parity port map (x => a, y => y);
end;
`;
  assert.deepEqual(both(text, 'top', `module tb;
  reg [12:0] a; wire y; integer i;
  top u(.a(a), .y(y));
  initial begin
    for (i = 0; i < 8192; i = i + 7) begin a = i; #1; if (y !== ^a) $display("%0d: %b", i, y); end
    $display("done");
  end
endmodule
`), ['done']);
});
