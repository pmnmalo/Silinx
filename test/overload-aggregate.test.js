// An overloaded VHDL subprogram given an aggregate (#10468): the alternative whose parameter the aggregate's items fit. The
// aggregate was bound as bits, so that none fitted and the last one declared was called, with no message. Eight alternatives,
// declared in both orders, each naming itself; a procedure's; the choice kept in the synthesis input.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { synthesisInput } from '../core/synth-front.js';

const TB = { path: 'tb.v', text: `module tb;
  reg [7:0] x; wire [7:0] a;
  c u(.x(x), .a(a));
  initial begin x = 8'h01; #1 x = 8'hb2; #1 $display("%h", a); end
endmodule
` };
const ALTERNATIVES = [['01', 'words'], ['02', 'ints'], ['03', 'rec'], ['04', 'three'], ['05', 'colours'], ['06', 'std_logic_vector'], ['07', 'recs'], ['08', 'bools']];
const vhdl = (subprograms, body) => ({ path: 'c.vhd', text: `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity c is port (x : in std_logic_vector(7 downto 0); a : out std_logic_vector(7 downto 0)); end;
architecture rtl of c is
  type words is array (natural range <>) of std_logic_vector(7 downto 0);
  type three is array (0 to 2) of unsigned(7 downto 0);
  type ints is array (natural range <>) of integer;
  type rec is record p : std_logic_vector(7 downto 0); n : integer; end record;
  type recs is array (natural range <>) of rec;
  type colour is (red, blue);
  type colours is array (natural range <>) of colour;
  type bools is array (natural range <>) of boolean;
  constant K1 : words(0 to 1) := (x"56", x"78");
  ${subprograms.join('\n  ')}
begin
  ${body}
end;
` });
const f = ([name, type]) => `function f(w : ${type}) return std_logic_vector is begin return x"${name}"; end;`;
function run(sources) {
  const r = simulate(sources, 'tb');
  assert.deepEqual([...r.errors, ...r.design.diags].map((e) => e.message), []);
  return r.sim.log.map((l) => l.text).join(' ');
}

const CALLS = {
  '(x, K1(0))': '01', '(x and K1(0), x)': '01', '(x, x, x)': '01', '(4 => x, 5 => x)': '01',
  '(1, 2)': '02', '(1 => 3, 2 => 4)': '02', 'w => (1, 2)': '02',
  '(x, 5)': '03', '(n => 5, p => x)': '03',
  '(unsigned(x), unsigned(x), unsigned(x))': '04', '(others => unsigned(x))': '04',
  '(red, blue)': '05',
  '(\'1\', x(0))': '06', '(\'1\', \'0\')': '06',
  '((x, 1), (x, 2))': '07', '(0 => (x, 1), 1 => (n => 1, p => x))': '07',
  '(true, x = K1(0))': '08',
  'K1': '01', 'x': '06'
};
for (const [order, list] of [['as declared', ALTERNATIVES], ['in the opposite order', [...ALTERNATIVES].reverse()]]) {
  for (const [arg, expected] of Object.entries(CALLS)) {
    test(`#10468 f(${arg}), its alternatives ${order}`, () => {
      const c = vhdl(list.map(f), `a <= f(${arg});`);
      assert.equal(run([c, TB]), expected);
    });
  }
}

test('#10468 a procedure\'s, with other parameters', () => {
  const p = ([name, type]) => `procedure p(n : in integer; w : in ${type}; variable o : out std_logic_vector(7 downto 0)) is begin o := std_logic_vector(to_unsigned(n, 4)) & x"${name[1]}"; end;`;
  const list = ALTERNATIVES.slice(0, 3);
  for (const l of [list, [...list].reverse()]) {
    const call = (arg) => vhdl(l.map(p), `process (all) variable v : std_logic_vector(7 downto 0); begin p(9, ${arg}, v); a <= v; end process;`);
    assert.equal(run([call('(x, K1(0))'), TB]), '91');
    assert.equal(run([call('(1, 2)'), TB]), '92');
    assert.equal(run([call('(x, 1)'), TB]), '93');
  }
});

test('#10468 the synthesis input calls the same one, no warnings', () => {
  const sum = 'function f(w : ints) return std_logic_vector is begin return std_logic_vector(to_unsigned(w(0) + w(1), 8)); end;';
  for (const l of [[sum, f(ALTERNATIVES[0])], [f(ALTERNATIVES[0]), sum]]) {
    const d = elaborate(compile([vhdl(l, 'a <= f((5, 6)) xor x;')]), 'c');
    assert.deepEqual([...d.diags, ...designChecks(d)].map((e) => e.message), []);
    assert.equal(run([{ path: 'c.v', text: synthesisInput(d).text }, TB]), 'b9');
  }
});
