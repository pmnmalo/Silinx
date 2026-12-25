// The design checks on functions that call themselves, or each other (#10892): each body is looked at once, for a Z its result
// may have (core/lint-drivers.js); the checks stopped with an error of the stack's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';

const checked = (text, lang = 'vhdl') => {
  const sources = [{ path: lang === 'vhdl' ? 't.vhd' : 't.v', lang, text }], lib = compile(sources), d = elaborate(lib, 't');
  assert.deepEqual([...lib.errors, ...d.diags].map(x => x.message), []);
  return designChecks(lib, d, { lint: true, sources }).map(x => `${x.severity} ${x.line} ${x.message}`);
};
const vhdl = (functions, body, ports = 'a : in std_logic; y : out std_logic') => `library ieee; use ieee.std_logic_1164.all;
entity t is port (${ports}); end t;
architecture a of t is
${functions}
begin
${body}
end a;
`;
const recursive = last => `  function f(n : natural; x : std_logic) return std_logic is
  begin
    if n = 0 then return ${last}; end if;
    return f(n - 1, not x);
  end f;`;

test('#10892 a function that calls itself: the checks end, with nothing to say', () => {
  assert.deepEqual(checked(vhdl(recursive('x'), '  y <= f(3, a);')), []);
  assert.deepEqual(checked(`module t (input [3:0] a, output [3:0] y);
  function automatic [3:0] f(input [3:0] n); f = n == 0 ? 4'd0 : f(n - 4'd1) ^ n; endfunction
  assign y = f(a);
endmodule
`, 'verilog'), []);
});

test('#10892 two functions that call each other', () => {
  assert.deepEqual(checked(vhdl(`  function g(n : natural; x : std_logic) return std_logic;
  function f(n : natural; x : std_logic) return std_logic is
  begin
    if n = 0 then return x; end if;
    return g(n - 1, not x);
  end f;
  function g(n : natural; x : std_logic) return std_logic is
  begin
    if n = 0 then return x; end if;
    return f(n - 1, x);
  end g;`, '  y <= f(3, a);')), []);
});

test("#10892 a Z is found in it as in another function: a net two of them share is not said to be driven twice", () => {
  const two = last => checked(vhdl(recursive(last), "  y <= f(2, a);\n  y <= f(2, b);", 'a, b : in std_logic; y : out std_logic')).filter(m => m.startsWith('error'));
  assert.deepEqual(two("'Z'"), []);
  assert.equal(two('x').length, 1);
});
