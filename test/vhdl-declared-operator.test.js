// An operator that the design declares (#10469): the front end does not call it, so an expression that uses it is an error
// at its line, in Check Syntax, the build and the design checks, in place of VHDL's own operator with no message. One
// declared and not used is no error, nor is another operator of the same name: numeric_std's, an integer's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { hdlCheck } from '../core/hdl-check.js';
import { flowFrontEnd } from '../core/synth-front.js';
import { checkVhdlTypes } from '../core/vhdl-types.js';
import { hintFor } from '../core/hints.js';
import { vhdlTypeText } from '../web/js/i18n-vhdl-types.js';

const IEEE = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;';
const TYPES = `type g is (a, b, c); type words is array (natural range <>) of std_logic_vector(1 downto 0); type mine is range 0 to 9;
type rec is record x : integer; end record; signal p, q : g; signal k, l : words(0 to 1); signal i, j, o : integer; signal m, n : mine;
signal u, v, y : std_logic_vector(3 downto 0); signal s, t : unsigned(3 downto 0); signal r1, r2 : rec; signal z : boolean;`;
const unit = (decl, body, uses = '') => `${IEEE} ${uses}\nentity e is end;\narchitecture x of e is\n${TYPES}\n${decl}\nbegin\n${body}\nend;`;
const said = (o, at = 'line 7') => `The design's operator "${o}", declared at ${at}, is not called: Silinx would use VHDL's own. Declare it as a function with a name, and call that.`;
const check = (decl, body, uses) => checkVhdlTypes([{ path: 't.vhd', text: unit(decl, body, uses) }]).findings.map(f => `${f.line} ${f.severity} ${f.rule} ${f.message}`);
const error = o => [`9 error declared-operator ${said(o)}`];
const F = {
  enum: 'function "and" (l, r : g) return integer is begin return 42; end;',
  words: 'function "and" (l, r : words) return std_logic_vector is begin return (l(0) and r(0)) & (l(1) and r(1)); end;',
  slv: 'function "+" (l, r : std_logic_vector) return std_logic_vector is begin return std_logic_vector(unsigned(l) + unsigned(r)); end;',
  mine: 'function "+" (l, r : mine) return integer is begin return integer(l) + integer(r); end;',
  int: 'function "+" (l, r : integer) return integer is begin return 7; end;',
  not: 'function "not" (l : g) return integer is begin return 43; end;',
  rec: 'function "=" (l, r : rec) return boolean is begin return l.x = r.x; end;',
};

test('#10469 each kind of type: the error at the line of the use, with the line of the declaration', () => {
  for (const [f, body, o] of [['enum', 'o <= p and q;', 'and'], ['words', 'y <= k and l;', 'and'], ['slv', 'y <= u + v;', '+'], ['slv', 'y <= u + "0101";', '+'],
    ['mine', 'o <= m + n;', '+'], ['int', 'o <= i + 1;', '+'], ['not', 'o <= not p;', 'not'], ['rec', 'z <= r1 = r2;', '=']]) assert.deepEqual(check(F[f], body), error(o), `${f}: ${body}`);
  assert.deepEqual(check(F.slv, 'y <= u + v;', 'use ieee.std_logic_unsigned.all;'), error('+'), 'beside a package\'s of the same types');
});

test('#10469 declared and not used, or another operator of its name: nothing', () => {
  for (const [f, body] of [['enum', 'z <= p = q;'], ['words', 'y <= u and v;'], ['slv', 's <= s + t;'], ['slv', 's <= s + 1;'], ['slv', 'y <= std_logic_vector(unsigned(u) + unsigned(v));'],
    ['mine', 'o <= i + j;'], ['rec', 'z <= i = j;']]) assert.deepEqual(check(F[f], body), [], `${f}: ${body}`);
  assert.deepEqual(check('', 'y <= u + v;', 'use ieee.std_logic_unsigned.all;'), [], 'a package of IEEE\'s');
});

test('#10469 an operator that an array or a record has not, none declared: an error at its line', () => {
  assert.deepEqual(check('', 'y <= k and l;'), ['9 error operator No \'and\' takes a words and a words: convert one of them to the type of the other.']);
  assert.deepEqual(check('', 'z <= r1 = r2;'), [], 'the = of a record is VHDL\'s own');
});

const PKG = `${IEEE}\npackage pk is\n  type g is (a, b);\n  function "and" (l, r : g) return g;\nend;\npackage body pk is\n  function "and" (l, r : g) return g is begin return b; end;\nend;`;
const TOP = (value) => `use work.pk.all;\nentity e is port (x : in g; y : out g); end;\narchitecture r of e is begin\n  y <= ${value};\nend;`;
test('#10469 a package\'s operator: Check Syntax, the design checks and the build refuse its use, its file named; a function with a name is right', () => {
  const src = (value) => [{ path: 'pk.vhd', lang: 'vhdl', text: PKG }, { path: 'e.vhd', lang: 'vhdl', text: TOP(value) }];
  const bad = src('x and x'), message = said('and', 'pk.vhd line 4');
  const lib = compile(bad);
  assert.deepEqual(designChecks(lib, elaborate(lib, 'e')).map(d => `${d.severity} ${d.file}:${d.line} ${d.check} ${d.message}`), [`error e.vhd:4 declared-operator ${message}`]);
  assert.deepEqual(hdlCheck({ path: 'e.vhd', sources: bad }).diags.map(d => `${d.severity} ${d.line} ${d.message}`), [`error 4 ${message}`]);
  assert.deepEqual(hdlCheck({ path: 'pk.vhd', sources: bad }).diags, [], 'the package alone');
  assert.deepEqual(flowFrontEnd(bad, 'e').errors, [`e.vhd:4 ${message}`]);
  const good = src('and_g(x, x)').map(f => ({ ...f, text: f.text.replaceAll('"and"', 'and_g') }));
  assert.deepEqual([hdlCheck({ path: 'e.vhd', sources: good }).diags, flowFrontEnd(good, 'e').errors], [[], []]);
  const kept = src('x and x   -- silinx: ignore declared-operator\n');
  assert.deepEqual([hdlCheck({ path: 'e.vhd', sources: kept }).diags, flowFrontEnd(kept, 'e').errors], [[], []], 'silenced on its line');
});

test('#10469 the message in Portuguese, and its help', () => {
  assert.equal(vhdlTypeText(said('and')), 'O operador "and" do projeto, declarado na linha 7, não é chamado: o Silinx usaria o do VHDL. Declare-o como uma função com nome, e chame-a.');
  assert.equal(vhdlTypeText(said('+', 'pk.vhd line 4')), 'O operador "+" do projeto, declarado na linha 4 de pk.vhd, não é chamado: o Silinx usaria o do VHDL. Declare-o como uma função com nome, e chame-a.');
  assert.equal(hintFor?.({ message: said('and'), check: 'declared-operator' })?.id, 'declared-operator');
});

test("#12080 the design's own operator between an aggregate and a literal: the type wanted says that it is the design's", () => {
  const own = `function "+" (l : words; r : std_logic_vector) return words is variable x : words(l'range); begin for i in l'range loop x(i) := l(i) xor r; end loop; return x; end;
function "-" (l : words) return words is begin return l; end;`.replace('\n', ' ');
  const src = x => [{ path: 'e.vhd', lang: 'vhdl', text: unit(own, x) }], found = x => hdlCheck({ path: 'e.vhd', sources: src(x), lint: false }).diags.map(d => `${d.line} ${d.severity} ${d.message}`);
  for (const [o, x] of [['+', 'k <= ("01", "10") + "11";'], ['+', 'k <= (("01", "10") + "11");'], ['-', 'k <= -("01", "10");']]) {
    assert.deepEqual([check(own, x), found(x), flowFrontEnd(src(x), 'e').errors], [error(o), [`9 error ${said(o)}`], [`e.vhd:9 ${said(o)}`]], x);
  }
  for (const x of ['s <= "0110" + "0011";', 'k <= ("01", "10");']) assert.deepEqual([check(own, x), found(x)], [[], []], x);   // (numeric_std's gives the type wanted)
});

test("#12080 the design's own operator of literals alone: the error too, and the line that keeps it", () => {
  const own = o => `function "${o}" (l, r : std_logic_vector) return std_logic_vector is begin return l; end;`, one = o => `function "${o}" (l : std_logic_vector) return std_logic_vector is begin return l; end;`;
  for (const [o, x] of [['+', 'u <= "0001" + "0010";'], ['-', 'u <= "0011" - "0010";'], ['mod', 'u <= "0011" mod "0010";'], ['+', 'u <= ("0001" + "0010");']]) assert.deepEqual(check(own(o), x), error(o), x);
  for (const o of ['-', 'abs']) assert.deepEqual(check(one(o), `u <= ${o} "0011";`), error(o), o);
  const text = unit(own('+'), 'u <= "0001" + "0010";   -- silinx: ignore declared-operator');
  assert.deepEqual(hdlCheck({ path: 'e.vhd', sources: [{ path: 'e.vhd', lang: 'vhdl', text }], lint: false }).diags.map(d => d.message), []);
});

// (that VHDL calls the design's in each of ONE and not in OTHER is GHDL 6.1.0's answer, --std=93 and --std=08)
const own = (o, t, n = 2) => `function "${o}" (${n === 2 ? 'l, r' : 'l'} : ${t}) return ${t} is begin return l; end;`, SLV = 'std_logic_vector';
const H = `function h (x : ${SLV}) return ${SLV} is begin return x; end;`;
const ONE = [...['and', 'or', 'xor', 'nand', 'nor', 'xnor', '&'].map(o => [o, own(o, SLV), `u <= "0011" ${o} "0001";`]), ['not', own('not', SLV, 1), 'u <= not "0011";'], ['+', own('+', 'unsigned'), 's <= "0011" + "0001";'],
  ['+', 'function "+" (l : unsigned; r : natural) return unsigned is begin return l; end;', 's <= "0011" + 1;'], ['-', own('-', 'signed', 1), 'sg <= - "0011";'], ['xor', own('xor', 'bit_vector'), 'bv <= "0011" xor "0001";'],
  ['+', own('+', 'integer'), 'o <= 1 + 2;'], ['-', own('-', 'integer', 1), 'o <= - 2;'], ['xor', own('xor', SLV) + H, 'u <= h("0011" xor "0001");'], ['+', own('+', SLV) + H, 'u <= h(x => "0011" + "0001");'],
  ['+', own('+', SLV), 'u <= v and ("0011" + "0001");'], ['xor', own('xor', SLV) + H, 'u <= v when h("0011" xor "0001") = "0011" else y;'], ['xor', own('xor', SLV), 'u <= "0011" xor "0001" xor "0100";'],
  ['+', own('+', 'integer') + ' signal w : std_logic_vector(3 downto 0);', 'w(1 + 2 downto 0) <= u;']];
const OTHER = [[own('&', SLV), `u <= "001" & '1';`], [own('&', SLV), "u <= '0' & z1 & z1 & z1;"], [own('+', 'unsigned'), 'sg <= "0011" + "0001";'], [own('xor', 'unsigned'), 'u <= "0011" xor "0001";'], [own('xor', SLV), 's <= "0011" xor "0001";'],
  [own('+', 'words'), 's <= "0011" + "0001";'], [own('and', 'g'), 'u <= "0011" and "0001";']];
const MORE = " signal sg : signed(3 downto 0); signal bv : bit_vector(3 downto 0); signal z1 : std_logic;";

test("#12114 the design's own operator of literals alone, which hides the package's and the language's: the error, in an argument, an operand or a range too", () => {
  for (const [o, decl, x] of ONE) assert.deepEqual(check(decl + MORE, x).filter((m, k, all) => all.indexOf(m) === k), error(o), x);
});

test("#12114 where VHDL calls another, by the type wanted or the operands: nothing", () => {
  for (const [decl, x] of OTHER) assert.deepEqual(check(decl + MORE, x), [], x);
});
