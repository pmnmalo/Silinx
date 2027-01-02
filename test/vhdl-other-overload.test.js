// Several VHDL functions of one name (#11989, #11990, #11991): a design's function with a name of IEEE's packages is called for its
// own types alone, the package's for the others; and where the front end would call another function than VHDL does, an error at
// the call, in Check Syntax, the design checks (the simulation's start) and the synthesis, never a wrong value with no word.
// The values wanted are GHDL's (--std=93), as in the issues.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import { designChecks } from '../core/lint.js';
import { hdlCheck } from '../core/hdl-check.js';
import { flowFrontEnd } from '../core/synth-front.js';
import { checkVhdlTypes } from '../core/vhdl-types.js';
import { toVerilog } from '../core/synth-verilog.js';
import { hintFor } from '../core/hints.js';
import { vhdlTypeText } from '../web/js/i18n-vhdl-types.js';

const IEEE = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;';
const SIGNALS = `signal a : signed(3 downto 0) := "1110"; signal u : unsigned(3 downto 0) := "1110"; signal v : std_logic_vector(3 downto 0) := "1110";
signal b : bit := '1'; signal s, q : std_logic := '1'; signal i : integer := 0; signal w : std_logic_vector(3 downto 0);`;
const bench = (decl, body, uses = '') => `${IEEE} ${uses}\nentity t is end;\narchitecture r of t is\n${SIGNALS}\n${decl.replaceAll('\n', ' ')}\nbegin\n${body}\nend;`;
const HERE = 6, CALL = 8;   // (the lines of the declarations and of the body)
const files = text => [{ path: 't.vhd', lang: 'vhdl', text }];
/** What a design's report says, with no message of Check Syntax but those of severity info. */
function printed(decl, values, uses) {
  const src = files(bench(decl, `process begin wait for 1 ns; report ${values.map(x => `integer'image(${x})`).join(' & " " & ')}; wait; end process;`, uses));
  assert.deepEqual(hdlCheck({ path: 't.vhd', sources: src }).diags.filter(d => d.severity !== 'info'), [], decl);
  const sim = new Simulator(elaborate(compile(src), 't'));
  sim.run(1e6);
  return sim.log.map(x => x.text).join('|');
}
const check = (decl, body, uses) => checkVhdlTypes([{ path: 't.vhd', text: bench(decl, body, uses) }]).findings.map(f => `${f.line} ${f.severity} ${f.rule} ${f.message}`);
const said = (called, first, at = `, declared at line ${HERE}`, give = 'one of them') => `This is a call of ${called}${at}, and Silinx would call ${first}, declared at line ${HERE}: give ${give} another name.`;
const error = (...x) => [`${CALL} error other-overload ${said(...x)}`];

const F = {
  own: 'function to_integer(x : std_logic_vector) return integer is begin return to_integer(unsigned(x)); end;',
  loop: "function to_integer(x : std_logic_vector) return integer is variable r : integer := 0; begin for k in x'range loop r := 2 * r; if x(k) = '1' then r := r + 1; end if; end loop; return r; end;",
  bool: 'function to_integer(x : boolean) return integer is begin if x then return 100; else return 0; end if; end;',
  resize: 'function resize(x : std_logic_vector; n : natural) return std_logic_vector is begin return std_logic_vector(resize(unsigned(x), n)); end;',
  shift: 'function shift_right(x : std_logic_vector; n : natural) return std_logic_vector is begin return std_logic_vector(shift_right(unsigned(x), n)); end;',
  uns: 'function to_unsigned(x : std_logic_vector) return unsigned is begin return unsigned(x); end;',
  mine: 'function to_integer(x : unsigned) return integer is begin return 77; end;',
};

test('#11989 an own to_integer, resize, shift_right or to_unsigned: its own types its own, the others the package\'s', () => {
  for (const f of ['own', 'loop']) {
    assert.equal(printed(F[f], ['to_integer(a)', 'to_integer(v)', 'to_integer(u)', 'to_integer(a + 1)', 'to_integer(-a)', 'to_integer(not v)', 'to_integer(v(1 downto 0))', 'to_integer(u(3 downto 1))', "to_integer(signed'(\"1111\"))"]), '-2 14 14 -1 2 1 2 7 -1', f);
  }
  assert.equal(printed(F.bool, ['to_integer(to_unsigned(3, 4))', 'to_integer(true)', 'to_integer(a)', 'to_integer(i = 0)']), '3 100 -2 100');
  assert.equal(printed(F.mine, ['to_integer(u)', 'to_integer(a)']), '77 -2', 'one of the package\'s own types: the design\'s hides that one alone');
  assert.equal(printed(F.resize, ['to_integer(resize(a, 8))', 'to_integer(unsigned(resize(v, 8)))', "resize(v, 8)'length"]), '-2 14 8');
  assert.equal(printed(F.shift, ['to_integer(shift_right(a, 1))', 'to_integer(unsigned(shift_right(v, 1)))']), '-1 7');
  assert.equal(printed(F.uns, ['to_integer(to_unsigned(5, 4))', 'to_integer(to_unsigned(v))']), '5 14');
  assert.equal(printed('function conv_integer(x : bit) return integer is begin return 9; end;', ['conv_integer(v)', 'conv_integer(b)'], 'use ieee.std_logic_arith.conv_integer; use ieee.std_logic_unsigned.conv_integer;'), '14 9');
});

test('#11989 from a package, and in the circuit: the synthesis input has the package\'s for a signed', () => {
  const pk = { path: 'pk.vhd', lang: 'vhdl', text: `${IEEE}\npackage pk is\n  function resize(x : std_logic_vector; n : natural) return std_logic_vector;\nend;\npackage body pk is\n  ${F.resize}\nend;` };
  const top = name => ({ path: 'e.vhd', lang: 'vhdl', text: `${IEEE} use work.pk.all;\nentity e is port (a : in signed(3 downto 0); v : in std_logic_vector(3 downto 0); x : out signed(7 downto 0); y : out std_logic_vector(7 downto 0)); end;
architecture r of e is begin\n  x <= resize(a, 8);\n  y <= ${name}(v, 8);\nend;` });
  const made = (src) => {
    assert.deepEqual([hdlCheck({ path: 'e.vhd', sources: src }).diags, flowFrontEnd(src, 'e').errors, flowFrontEnd(src, 'e').warnings ?? []], [[], [], []]);
    return toVerilog(elaborate(compile(src), 'e')).text;
  };
  // (the same circuit as with the design's under another name)
  assert.equal(made([pk, top('resize')]), made([{ ...pk, text: pk.text.replaceAll('function resize', 'function widen') }, top('widen')]).replaceAll('widen', 'resize'));
});

const BIG = { bool: 'function big(x : unsigned) return boolean is begin return x > 9; end;', logic: "function big(x : unsigned) return std_logic is begin if x > 9 then return '1'; else return '0'; end if; end;" };
const B = 'big(unsigned) return boolean', S = 'big(unsigned) return std_logic';
test('#11990 two functions that differ in the result: an error where the second is needed, nothing where the first is', () => {
  const proc = x => `process begin ${x} wait; end process;`;
  const logic = ['q <= big(u);', "q <= big(u) and '1';", 'q <= not big(u);', "q <= big(u) when i = 0 else '1';", "with big(u) select q <= '1' when '0', '0' when others;", 'w <= "000" & big(u);', "w <= (0 => big(u), others => '0');",
    "q <= std_logic'(big(u));", proc("case big(u) is when '0' => q <= '0'; when others => q <= '1'; end case;"), proc("if big(u) = '1' then q <= '0'; end if;"), 'q <= big(u) xor big(u + 1);'];
  const bool = ["q <= '1' when big(u) else '0';", proc("if big(u) then q <= '0'; end if;"), proc("if not big(u) and i = 0 then q <= '0'; end if;"), proc("while big(u) loop q <= '0'; wait for 1 ns; end loop;"), proc('assert big(u);'), proc('wait until big(u);'),
    proc("case big(u) is when true => q <= '0'; when others => q <= '1'; end case;"), "g : if big(\"1010\") generate q <= '1'; end generate;", proc("report boolean'image(big(u));")];
  for (const [needed, first, places] of [['logic', 'bool', logic], ['bool', 'logic', bool]]) for (const x of places) {
    const [n, f] = needed === 'logic' ? [S, B] : [B, S];
    assert.deepEqual([...new Set(check(BIG[first] + BIG[needed], x))], error(n, f), x);
    assert.deepEqual(check(BIG[needed] + BIG[first], x), [], `the first declared: ${x}`);
  }
  // (a loop's bound, and a result that an operator alone settles)
  const num = ['function n(x : unsigned) return std_logic_vector is begin return std_logic_vector(x); end;', 'function n(x : unsigned) return integer is begin return 3; end;'];
  for (const x of ['i <= n(u) + 1;', proc('for k in 1 to n(u) loop i <= k; end loop;'), 'q <= v(n(u));']) {
    assert.deepEqual(check(num.join(' '), x), error('n(unsigned) return integer', 'n(unsigned) return std_logic_vector'), x);
    assert.deepEqual(check([...num].reverse().join(' '), x), [], x);
  }
  // VHDL-2008's aggregates: an element given by its index is one, a part given by a range is a vector
  const at = (decl, x) => checkVhdlTypes([{ path: 't.vhd', text: bench(decl, x), standard: '2008' }]).findings.map(f => f.rule);
  const V = 'function big(x : unsigned) return std_logic_vector is begin return std_logic_vector(x); end;';
  for (const [d, x, n] of [[V + BIG.logic, "w <= (0 => big(u), others => '0');", 1], [BIG.logic + V, "w <= (0 => big(u), others => '0');", 0], [BIG.bool + V, 'w <= (3 downto 0 => big(u));', 1], [V + BIG.bool, 'w <= (3 downto 0 => big(u));', 0]]) assert.deepEqual(at(d, x), Array(n).fill('other-overload'), `${d} ${x}`);
  // n(u) > 9 of an integer or of an unsigned: VHDL itself cannot tell, and this check has nothing to say of it
  assert.deepEqual(check('function n(x : unsigned) return integer is begin return 3; end; function n(x : unsigned) return unsigned is begin return x; end;', "q <= '1' when n(u) > 9 else '0';"), []);
});

const f = (type, n) => `function f(x : ${type}) return integer is begin return ${n}; end;`;
const sig = t => `f(${t}) return integer`;
test('#11991 bit and std_logic, two integer types: an error where the second declared is needed', () => {
  const pair = f('bit', 1) + f('std_logic', 2);
  for (const x of ['s', "std_logic'('1')", "'Z'", 'v(0)', 's and q']) assert.deepEqual(check(pair, `i <= f(${x});`), error(sig('std_logic'), sig('bit')), x);
  assert.deepEqual(check(pair, 'i <= f(b);'), []);
  assert.deepEqual(check(f('std_logic', 2) + f('bit', 1), 'i <= f(b);'), error(sig('bit'), sig('std_logic')));
  const T = 'type n1 is range 0 to 9; type n2 is range 0 to 9; signal x2 : n2;';
  assert.deepEqual(check(T + f('n1', 1) + f('n2', 2), 'i <= f(x2);'), error(sig('n2'), sig('n1')));
  assert.deepEqual(check(T + f('integer', 1) + f('n2', 2), 'i <= f(x2);'), error(sig('n2'), sig('integer')));
  // what & joins, of an array type of the design's own, beside another's of the same elements; a slice is of its array's type (#12023)
  const A = 'type nib is array (natural range <>) of std_logic; type two is array (natural range <>) of std_logic; type num is array (natural range <>) of integer; type r is record k : integer; end record; signal nn : nib(3 downto 0); signal m : num(0 to 1);';
  assert.deepEqual(check(A + f('two', 1) + f('nib', 2), 'i <= f(nn & nn);'), error(sig('nib'), sig('two')));
  assert.deepEqual(check(A + f('two', 1) + f('nib', 2), 'i <= f(nn(1 downto 0));'), []);
  assert.deepEqual(check(A + f('num', 1) + f('nib', 2), 'i <= f(nn & nn);'), []);
  // a procedure, and one inside another call
  const P = 'procedure p(x : bit; signal y : out integer) is begin y <= 1; end; procedure p(x : std_logic; signal y : out integer) is begin y <= 2; end;';
  assert.deepEqual(check(P, 'p(s, i);'), error('p(std_logic, integer)', 'p(bit, integer)'));
  assert.deepEqual(check(P, 'p(b, i);'), []);
  assert.deepEqual(check(pair, 'w <= std_logic_vector(to_unsigned(f(s), 4));'), error(sig('std_logic'), sig('bit')));
  // a package's that the design's would hide
  assert.deepEqual(check('function to_x01(x : bit) return std_logic is begin return \'0\'; end;', 'q <= to_x01(s);'), error('to_x01(std_logic) return std_logic', 'to_x01(bit) return std_logic', ', of an IEEE package', "the design's"));
  const W = 'procedure write(l : inout line; x : std_logic_vector) is begin write(l, string\'("own")); end;';
  assert.deepEqual(check(W, 'process variable l : line; begin write(l, v); wait; end process;', 'use std.textio.all;'),
    [`${HERE} error other-overload ${said('write(line, string, side, integer)', 'write(line, std_logic_vector)', ', of an IEEE package', "the design's")}`], 'std.textio\'s, inside the design\'s own');
  assert.deepEqual(check('function rising_edge(x : integer) return boolean is begin return true; end;', "q <= '1' when rising_edge(s);"), error('rising_edge(std_logic) return boolean', 'rising_edge(integer) return boolean', ', of an IEEE package', "the design's"));
});

test('the overloads that the front end chooses rightly: no message, and the right one, in either order', () => {
  const T = `type c1 is (red, green); type c2 is (big, small); type r1 is record k : integer; end record; type r2 is record k : integer; end record; type nib is array (natural range <>) of std_logic; signal cc : c2 := big; signal rr : r2 := (k => 1); signal nn : nib(3 downto 0) := "1010"; signal ch : character := 'a';`;
  for (const [x, y, e] of [['integer', 'boolean', 'i = 0'], ['unsigned', 'std_logic_vector', 'v'], ['signed', 'unsigned', 'u + 1'], ['bit_vector', 'std_logic_vector', 'not v'], ['c1', 'c2', 'cc'], ['r1', 'r2', 'rr'], ['std_logic_vector', 'nib', 'nn'],
    ['integer', 'time', '3 ns'], ['integer', 'real', '3.0'], ['std_logic', 'character', 'ch'], ['integer', 'character', "character'('a')"], ['std_logic_vector', 'string', "string'(\"ab\")"]]) {
    for (const [name, d] of [['second', f(x, 1) + f(y, 2)], ['first', f(y, 2) + f(x, 1)]]) assert.equal(printed(T + d, [`f(${e})`]), '2', `${y} ${name}: ${e}`);
  }
  // the same signature in an inner region hides the outer one
  assert.deepEqual(check(f('std_logic', 1), `bl : block ${f('std_logic', 2)} begin i <= f(s); end block;`), []);
});

test('Check Syntax, the design checks and the build refuse the call, its files named; silenced on its line; Portuguese and help', () => {
  const pk = { path: 'pk.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all;\npackage pk is\n  function inv(x : bit) return bit;\n  function inv(x : std_logic) return std_logic;\nend;\npackage body pk is
  function inv(x : bit) return bit is begin return not x; end;\n  function inv(x : std_logic) return std_logic is begin return not x; end;\nend;` };
  const src = (end = '') => [pk, { path: 'e.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all; use work.pk.all;\nentity e is port (x : in std_logic; y : out std_logic); end;\narchitecture r of e is begin\n  y <= inv(x);${end}\nend;` }];
  const message = 'This is a call of inv(std_logic) return std_logic, declared at pk.vhd line 4, and Silinx would call inv(bit) return bit, declared at pk.vhd line 3: give one of them another name.';
  const bad = src(), lib = compile(bad);
  assert.deepEqual(hdlCheck({ path: 'e.vhd', sources: bad }).diags.map(d => `${d.severity} ${d.line} ${d.check} ${d.message}`), [`error 4 other-overload ${message}`]);
  assert.deepEqual(designChecks(lib, elaborate(lib, 'e')).map(d => `${d.severity} ${d.file}:${d.line} ${d.check} ${d.message}`), [`error e.vhd:4 other-overload ${message}`]);
  assert.deepEqual(flowFrontEnd(bad, 'e').errors, [`e.vhd:4 ${message}`]);
  assert.deepEqual(hdlCheck({ path: 'pk.vhd', sources: bad }).diags, [], 'the package alone');
  const kept = src('   -- silinx: ignore other-overload');
  assert.deepEqual([hdlCheck({ path: 'e.vhd', sources: kept }).diags, flowFrontEnd(kept, 'e').errors], [[], []]);
  assert.equal(vhdlTypeText(message), 'Isto é uma chamada de inv(std_logic) return std_logic, declarada na linha 4 de pk.vhd, e o Silinx chamaria inv(bit) return bit, declarada na linha 3 de pk.vhd: dê outro nome a uma delas.');
  assert.equal(vhdlTypeText(said('to_x01(std_logic) return std_logic', 'to_x01(bit) return std_logic', ', of an IEEE package', "the design's")), 'Isto é uma chamada de to_x01(std_logic) return std_logic, de um pacote do IEEE, e o Silinx chamaria to_x01(bit) return std_logic, declarada na linha 6: dê outro nome à do projeto.');
  assert.equal(hintFor({ message, check: 'other-overload' })?.id, 'other-overload');
});

test('#11990 a character literal fits a character, a std_logic and a bit: an error where the one VHDL calls is not the first', () => {
  const F = { character: 'function h(x : character) return integer is begin return 4; end;', std_logic: 'function h(x : std_logic) return boolean is begin return true; end;' };
  const rules = (first, second, x) => checkVhdlTypes([{ path: 't.vhd', text: bench(F[first] + F[second], x) }]).findings.map(f => f.rule);
  const INT = lit => `i <= h(${lit});`, BOOL = lit => `q <= '1' when h(${lit}) else '0';`;
  for (const lit of ["'Z'", "'1'"]) {
    assert.deepEqual(rules('character', 'std_logic', BOOL(lit)), ['other-overload'], lit);
    assert.deepEqual(rules('character', 'std_logic', INT(lit)), [], lit);
    assert.deepEqual(rules('std_logic', 'character', INT(lit)), ['other-overload'], lit);
    assert.deepEqual(rules('std_logic', 'character', BOOL(lit)), [], lit);
  }
  assert.deepEqual(rules('std_logic', 'character', INT("character'('Z')")), ['other-overload']);
  for (const x of [INT("'a'"), INT("character'('a')"), BOOL("std_logic'('Z')")]) assert.deepEqual(rules('std_logic', 'character', x), [], x);
  assert.equal(printed(F.std_logic + F.character, ["h('a')", "h(character'('b'))"]), '4 4');
  assert.equal(printed(F.character + F.std_logic, ["h('Z')", "h('1')"]), '4 4');
});

test("#11989 a design's function of a character with a package's name is called for character'('1'), whose text is a std_logic's too", () => {
  const own = 'function to_bit(x : character) return integer is begin return 4; end;';
  assert.equal(printed(own, ["to_bit(character'('1'))", "to_bit(character'('a'))"]), '4 4');
});

test('#12077 a function told apart by its result alone, called in an aggregate given to an overloaded function: the error that names the two', () => {
  const sel = t => `function sel(c : boolean; x, y : ${t}) return ${t} is begin if c then return x; end if; return y; end;`;
  const own = 'function cv(x : std_logic_vector) return unsigned is begin return unsigned(not x); end;', plain = 'function cv(x : std_logic_vector) return std_logic_vector is begin return x; end;';
  const design = (x, fns) => files(bench(`type tc is array (0 to 1) of std_logic_vector(3 downto 0); type rc is record x, y : std_logic_vector(3 downto 0); end record; signal c : tc; signal r : rc; ${fns} ${['tc', 'std_logic_vector', 'rc'].map(sel).join(' ')}`, x));
  const found = (x, fns) => hdlCheck({ path: 't.vhd', sources: design(x, fns), lint: false }).diags.map(d => `${d.line} ${d.severity} ${d.message}`);
  const wrong = said('cv(std_logic_vector) return std_logic_vector', 'cv(std_logic_vector) return unsigned');
  for (const x of ['c <= sel(false, (v, v), (v, cv(v)));', 'c <= sel(false, (v, v), (0 => v, 1 => cv(v)));', 'c <= sel(false, (others => cv(v)), c);', 'c <= sel(true, sel(true, (v, cv(v)), c), c);', 'r <= sel(true, (x => v, y => cv(v)), r);']) {
    assert.deepEqual(found(x, own + plain), [`${CALL} error ${wrong}`], x);
    assert.deepEqual(flowFrontEnd(design(x, own + plain), 't').errors, [`t.vhd:${CALL} ${wrong}`], x);
  }
  // (the one that VHDL calls declared first, and an element that calls nothing of the design)
  assert.deepEqual(found('c <= sel(false, (v, v), (v, cv(v)));', plain + own), []);
  assert.deepEqual(found('c <= sel(false, (v, v), (v, not v));', own + plain), []);
});
