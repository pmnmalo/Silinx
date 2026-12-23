// #9993: a VHDL function with an array (a memory) as a parameter or as its result, translated to Verilog
// (core/translate-to-verilog.js): refused with its name and line, as Verilog's functions have no arrays. An unconstrained
// array type stopped the translation with an exception; a constrained one, or an array result, gave wrong Verilog with no
// message. A function given one element of the array is translated, and simulated against the VHDL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { translateSource } from '../core/translate.js';
import { checkTranslation } from './corpus/writers-translate.mjs';

const HEAD = 'library ieee;\nuse ieee.std_logic_1164.all;\n';
const PORTS = 'port (a : in std_logic_vector(3 downto 0); y : out std_logic);';
const entity = (decls, body) => `${HEAD}entity m is ${PORTS} end;
architecture r of m is
  type t is array ${decls}
begin
  ${body}
end;
`;
const errorsOf = (text) => { const r = translateSource(text, { path: 'm.vhd', to: 'verilog' }); assert.equal(r.ok, false, r.text); return r.errors; };
const WORDS = 'of std_logic_vector(3 downto 0);';
const FIRST = 'function f(x : t) return std_logic is begin return x(0)(0); end;';

test('#9993 VHDL to Verilog: a function with a parameter of an unconstrained array type is refused with a message', () => {
  assert.deepEqual(errorsOf(entity(`(natural range <>) ${WORDS}\n  ${FIRST}\n  signal z : t(0 to 1);`, 'z(0) <= a;\n  y <= f(z);')),
    [{ line: 6, message: "the function 'f' (its parameter 'x' is an array) cannot be translated to Verilog" }]);
});

test('#9993 VHDL to Verilog: a parameter of a constrained array type, and an array result, are refused too', () => {
  assert.deepEqual(errorsOf(entity(`(0 to 1) ${WORDS}\n  ${FIRST}\n  signal z : t;`, 'z(0) <= a;\n  y <= f(z);')),
    [{ line: 6, message: "the function 'f' (its parameter 'x' is an array) cannot be translated to Verilog" }]);
  assert.deepEqual(errorsOf(entity(`(0 to 1) ${WORDS}\n  function g(x : std_logic_vector(3 downto 0)) return t is variable v : t; begin v(0) := x; return v; end;\n  signal z : t;`, 'z <= g(a);\n  y <= z(0)(0);')),
    [{ line: 6, message: "the function 'g' (its result is an array) cannot be translated to Verilog" }]);
});

test("#9993 VHDL to Verilog: a package's function with an array parameter: refused where it is used, left out where it is not", () => {
  const pkg = `package p is\n  type t is array (natural range <>) ${WORDS}\n  function f(x : t) return std_logic;\nend;\npackage body p is\n  ${FIRST}\nend;\n`;
  const text = (body) => `${HEAD}${pkg}${HEAD}use work.p.all;\nentity m is ${PORTS} end;\narchitecture r of m is\n  signal z : t(0 to 1);\nbegin\n  z(0) <= a;\n  y <= ${body};\nend;\n`;
  assert.deepEqual(errorsOf(text('f(z)')).map(e => e.message), ["the function 'f' (its parameter 'x' is an array) cannot be translated to Verilog"]);
  const r = translateSource(text('z(0)(0)'), { path: 'm.vhd', to: 'verilog' });
  assert.deepEqual(r.errors, []);
});

test('#9993 VHDL to Verilog: a function given one element of an array gives the same values as the VHDL', () => {
  const text = entity(`(0 to 1) ${WORDS}\n  function f(x : std_logic_vector(3 downto 0)) return std_logic is begin return x(0) xor x(3); end;\n  signal z : t;`,
    'z(0) <= a;\n  z(1) <= not a;\n  y <= f(z(0)) and f(z(1));');
  const r = checkTranslation({ path: 'm.vhd', lang: 'vhdl', text, top: 'm' });
  assert.equal(r.status, 'pass', r.reason);
});
