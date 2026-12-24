// VHDL's & of arrays that are not of bits (#10396): the left operand's elements, then the right one's (IEEE 1076, 9.2.5).
// It was taken as a concatenation of bits: an internal error in the simulation. Each form simulated, against values worked
// out by hand, then its synthesis input too; a shift register's netlist against its source; the messages of what is refused.
// And an array copied over itself (#10456), whose words were read after they had been written.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { synthesisInput, synthesizeOpen } from '../core/synth-front.js';
import { primitiveSources } from '../core/unisim.js';
import { FAST_SYNTH } from '../packages/silinx-fpga/src/synth-open.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { compareNetlist } from './diff-synth.js';

const TB = { path: 'tb.v', text: `module tb;
  reg [7:0] x; wire [31:0] a;
  c u(.clk(1'b0), .k(2'b00), .x(x), .a(a));
  initial begin x = 8'h01; #1 x = 8'hb2; #1 $display("%h", a); end
endmodule
` };
const vhdl = (decl, body) => ({ path: 'c.vhd', text: `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity c is port (clk : in std_logic; k : in std_logic_vector(1 downto 0); x : in std_logic_vector(7 downto 0); a : out std_logic_vector(31 downto 0)); end;
architecture rtl of c is
  type words is array (natural range <>) of std_logic_vector(7 downto 0);
  constant K0 : words(0 to 1) := (x"12", x"34");
  constant K1 : words(1 downto 0) := (x"56", x"78");
  signal q : words(0 to 3);
  signal r : words(3 downto 0);
  ${decl}
begin
  ${body}
end;
` });
const OUT = 'a <= q(0) & q(1) & q(2) & q(3);', OUTR = 'a <= r(3) & r(2) & r(1) & r(0);';
const elab = (source) => elaborate(compile([source]), 'c');
function run(sources) {
  const r = simulate([...primitiveSources(sources), ...sources], 'tb');
  assert.deepEqual([...r.errors, ...r.design.diags].map((e) => e.message), []);
  return r.sim.log.map((l) => l.text).join(' ');
}
const inProcess = (decl, body) => `process (all) ${decl} begin ${body} end process;`;

// taken by the simulation and the synthesis: a with x = b2
const TAKEN = {
  'an element and an array': [vhdl('', `q(0 to 2) <= x & K0; q(3) <= x"ff"; ${OUT}`), 'b21234ff'],
  'arrays of both directions': [vhdl('', `q <= K0 & K1; ${OUT}`), '12345678'],
  'to an array that goes down': [vhdl('', `r <= K1 & K0; ${OUTR}`), '56781234'],
  'elements alone': [vhdl('', `r <= x & not x & x"01" & x; ${OUTR}`), 'b24d01b2'],
  'slices, one with no element': [vhdl('', `q <= K1(1 downto 1) & K0(0 to -1) & x & K0; ${OUT}`), '56b21234'],
  'to a slice': [vhdl('', `q(0) <= x"01"; q(1 to 2) <= K0(1) & x; q(3) <= x"02"; ${OUT}`), '0134b202'],
  'a constant and an initial value': [vhdl('constant K2 : words(0 to 3) := x"ab" & K0 & x"cd"; signal s : words(3 downto 0) := K1 & K2(0 to 1);',
    'a <= (K2(0) xor s(3)) & (K2(1) xor s(2)) & (K2(2) xor s(1)) & (K2(3) xor s(0));'), 'fd6a9fdf'],
  'a variable shifted up': [vhdl('', inProcess('variable v : words(0 to 3);', 'v := K0 & K1; v := x & v(0 to 2); a <= v(0) & v(1) & v(2) & v(3);')), 'b2123456'],
  'a variable shifted down': [vhdl('', inProcess('variable v : words(0 to 3);', 'v := K0 & K1; v := v(1 to 3) & x; a <= v(0) & v(1) & v(2) & v(3);')), '345678b2'],
  'a variable turned about': [vhdl('', inProcess('variable v : words(3 downto 0);', 'v := K0 & K1; v := v(0) & v(1) & x & v(3); a <= v(3) & v(2) & v(1) & v(0);')), '7856b212'],
  'a part at a variable index': [vhdl('', inProcess('variable v : words(0 to 3);', 'v := K0 & K1; v := x & v(to_integer(unsigned(k))) & v(1 to 2); a <= v(0) & v(1) & v(2) & v(3);')), 'b2123456'],
  '#10456 a slice copied up over itself': [vhdl('', inProcess('variable v : words(0 to 3);', 'v := (x"12", x"34", x"56", x"78"); v(1 to 3) := v(0 to 2); v(0) := x; a <= v(0) & v(1) & v(2) & v(3);')), 'b2123456'],
  '#10456 a slice copied down over itself': [vhdl('', inProcess('variable v : words(0 to 3);', 'v := (x"12", x"34", x"56", x"78"); v(0 to 2) := v(1 to 3); v(3) := x; a <= v(0) & v(1) & v(2) & v(3);')), '345678b2'],
  '#10456 a slice copied turned over itself': [vhdl('', inProcess('variable v : words(3 downto 0); variable u : words(0 to 3);', 'v := (x"12", x"34", x"56", x"78"); u := v; v := u; a <= v(3) & v(2) & v(1) & v(0);')), '12345678'],
  'enumerations, with a character': [vhdl("type st is ('a', 'b', s2); type sts is array (natural range <>) of st; signal i : sts(0 to 2); signal e : st;",
    `e <= s2 when x(7) = '1' else 'a'; i <= 'b' & e & 'a'; a <= x"b2b2b2b2" when i(0) = 'b' and i(1) = s2 and i(2) = 'a' else x"00000000";`), 'b2b2b2b2'],
  'integers': [vhdl('type ints is array (natural range <>) of integer range 0 to 1023; signal i : ints(0 to 2);',
    'i <= 5 & to_integer(unsigned(x)) & 7; a <= std_logic_vector(to_unsigned(i(0), 8)) & std_logic_vector(to_unsigned(i(1), 16)) & std_logic_vector(to_unsigned(i(2), 8));'), '0500b207'],
  'an array of single bits': [vhdl('type flags is array (natural range <>) of std_logic; signal f : flags(3 downto 0); signal g : flags(0 to 2);',
    `g <= x(7) & x(6) & x(5); f <= g & '1'; a <= x"0000000" & f(3) & f(2) & f(1) & f(0);`), '0000000b'],
};
for (const [name, [source, want]] of Object.entries(TAKEN)) {
  test(name.startsWith('#') ? name : `#10396 VHDL's & of arrays: ${name}`, () => {
    const d = elab(source);
    assert.deepEqual([...d.diags, ...designChecks(d)].map((e) => e.message), []);
    assert.equal(run([source, TB]), want);
    const r = synthesisInput(d);
    assert.deepEqual(r.warnings.map((w) => w.message ?? w), []);
    assert.equal(run([{ path: 'c.v', text: r.text }, TB]), want, 'the synthesis input');
  });
}

// taken by the simulation; the synthesis refuses an array there, however it is made
const COPIED = 'an array expression assigned to an array (only a constant, another array or a slice of one)';
const SIMULATED = {
  'a function\'s unconstrained parameter, of elements alone': [vhdl("function f (w : words) return std_logic_vector is begin return w(w'left) & w(w'right) & w(0) & w(1); end;",
    'a <= f(x & K0(1));'), 'b234b234', 'a concatenation of arrays used as a whole value'],
  'a function\'s result': [vhdl('function f (p, n : std_logic_vector(7 downto 0)) return words is begin return p & n; end;', `q <= f(x, x"01") & K0; ${OUT}`), 'b2011234', COPIED],
  'a comparison, on either side': [vhdl('', 'q <= x & K0 & x; a <= x"12345678" when q = x & K0 & x and x & x"12" = q(0 to 1) and q /= x & x & K0 else x"00000000";'), '12345678',
    'array q used as a whole value'],
  'a conditional assignment': [vhdl('', `q <= x & K0 & x when x(7) = '1' else K0 & K1; ${OUT}`), 'b21234b2', COPIED],
};
for (const [name, [source, want, refused]] of Object.entries(SIMULATED)) {
  test(`#10396 VHDL's & of arrays: ${name}, simulated; the synthesis says it takes none`, () => {
    const d = elab(source);
    assert.deepEqual(d.diags.map((e) => e.message), []);
    assert.equal(run([source, TB]), want);
    assert.throws(() => synthesisInput(d), (e) => e.message.replace(/ \(line \d+\)$/, '') === refused || assert.fail(e.message));
  });
}

test('#10396 a record in an & is a copy: a later write to its field leaves the array', () => {
  const r = simulate([{ path: 'tb.vhd', text: `entity tb is end;
architecture sim of tb is
  type rec is record p, n : integer; end record;
  type recs is array (natural range <>) of rec;
  signal i : recs(0 to 1) := ((3, 4), (5, 6));
  signal e : rec := (1, 2);
begin
  process begin
    i <= e & i(0);
    wait for 1 ns;
    e.p <= 7;
    wait for 1 ns;
    report integer'image(i(0).p) & integer'image(i(0).n) & integer'image(i(1).p) & integer'image(i(1).n);
    wait;
  end process;
end;
` }], 'tb');
  assert.deepEqual([...r.errors, ...r.design.diags].map((e) => e.message), []);
  assert.match(r.sim.log.map((l) => l.text).join(' '), /\b1234\b/);
});

test('#10396 an operand that is neither an array of the type nor an element: said at its line', () => {
  const said = (decl, body) => elab(vhdl(decl, `${body} ${OUT}`)).diags.filter((e) => e.severity !== 'warning').map((e) => e.message);
  assert.deepEqual(said('', 'q <= x(3 downto 0) & K0 & x;'), ["operand 1 of '&' has elements of 4 bits, and the array's have 8"]);
  assert.deepEqual(said('type ints is array (natural range <>) of integer; signal i : ints(0 to 2);', 'q <= K0 & K1; i <= 5 & K0;'),
    ["operand 2 of '&' is neither an array of the result's type nor an element of it"]);
  assert.throws(() => synthesisInput(elab(vhdl('', `q <= x & K0; ${OUT}`))), /a concatenation of 3 elements assigned to an array of 4/);
});

test('#10396 #10456 shift registers of vectors, a signal and variables, both ways: Yosys\'s netlist as the source', async () => {
  const d = elab(vhdl('signal s : std_logic_vector(7 downto 0);', `process (clk)
    variable v, w : words(0 to 3);
  begin
    if rising_edge(clk) then
      q <= x & q(0 to 2);
      r <= r(2 downto 0) & x;
      v(1 to 3) := v(0 to 2);
      v(0) := x;
      w := w(1 to 3) & (x xor w(to_integer(unsigned(k))));
      s <= v(3) xor w(0);
    end if;
  end process;
  a <= q(3) & r(3) & s & (q(1) xor r(2));`));
  assert.deepEqual([...d.diags, ...designChecks(d)].map((e) => e.message), []);
  const r = await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode, ...FAST_SYNTH });
  // (the arrays are registers, said of any)
  assert.deepEqual(r.warnings.filter((l) => !/^Warning: Replacing memory \\\S+ with list of registers\./.test(l)), []);
  const same = compareNetlist(d, r, { name: 'shift registers' });
  assert.equal(same.status, 'pass', same.report ?? same.reason);
});

test('#10456 a copy that reads nothing it has written is written as before, with no value kept', () => {
  const text = (body) => synthesisInput(elab(vhdl('', inProcess('variable v : words(0 to 3); variable u : words(0 to 3);', `v := (x"12", x"34", x"56", x"78"); u := v; ${body} a <= v(0) & v(1) & v(2) & v(3);`)))).text;
  assert.doesNotMatch(text('v(0 to 2) := v(1 to 3); v(1 to 3) := u(0 to 2);'), /__kept/);
  assert.match(text('v(1 to 3) := v(0 to 2);'), /__kept/);
});
