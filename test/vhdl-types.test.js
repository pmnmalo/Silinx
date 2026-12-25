// The types of VHDL's expressions (#9697, core/vhdl-types*.js): each rule on correct code (no finding) and on wrong code
// (its rule, its place, its message), in VHDL-93 and VHDL-2008, with the overloads of the packages a unit uses; what is
// not known says nothing; the examples and the test designs have none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkVhdlTypes, TYPE_RULES, TYPE_SEVERITY } from '../core/vhdl-types.js';
import { readVhdl } from '../core/vhdl-types-parse.js';
import { example, EXAMPLES } from './examples-lib.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const IEEE = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;';
const PORTS = 'clk, a, b, c : in std_logic; v, w : in std_logic_vector(3 downto 0); u : in unsigned(3 downto 0); s : in signed(3 downto 0); y : out std_logic; q : out std_logic_vector(3 downto 0)';
/** A design with `body` in its architecture (its line 6), `decl` its declarations (its line 4). */
const design = (body, { decl = '', uses = IEEE } = {}) => `${uses}
entity t is port (${uses.includes('numeric_std') || uses.includes('arith') ? PORTS : PORTS.replace(/u : in unsigned.*?; s : in signed.*?; /, '')}); end t;
architecture rtl of t is
${decl} signal k : boolean; signal n : integer range 0 to 15; signal r : std_logic_vector(3 downto 0);
begin
${body}
end rtl;
`;
/** `stmts` in a process. */
const proc = stmts => `process (clk) variable x : integer; begin ${stmts} end process;`;
const check = (text, standard = '93') => {
  const r = checkVhdlTypes(Array.isArray(text) ? text : [{ path: 't.vhd', text }], { standard });
  assert.deepEqual(r.unread, [], 'the pass reads it');
  return r.findings;
};
/** The rules found on a body, in '93' and in '2008'. */
const rules = (body, opts) => ['93', '2008'].map(std => check(design(body, opts), std).map(f => f.rule).join(' '));
const fine = (body, opts) => assert.deepEqual(rules(body, opts), ['', ''], body);
const wrong = (body, rule, opts) => assert.deepEqual(rules(body, opts), [rule, rule], body);
const only93 = (body, rule, opts) => {
  assert.deepEqual(rules(body, opts), [rule, ''], body);
  for (const f of check(design(body, opts))) { assert.equal(f.in2008, true); assert.match(f.message, /\(VHDL-2008 accepts it\)$/); }
};
const message = (body, opts) => check(design(body, opts)).map(f => f.message);

test('a condition is a boolean: if, elsif, while, until, exit, when … else, assert, generate', () => {
  const places = c => [proc(`if ${c} then null; end if;`), proc(`if k then null; elsif ${c} then null; end if;`), proc(`while ${c} loop null; end loop;`),
    proc(`loop exit when ${c}; end loop;`), proc(`loop next when ${c}; end loop;`), proc(`assert ${c} report "x";`), `y <= '1' when ${c} else '0';`, `g : if ${c} generate y <= a; end generate;`,
    `process begin wait until ${c}; end process;`];
  for (const c of ['k', "a = '1'", "(a = '1' and k)", 'not k', 'n > 3', 'rising_edge(clk)', "clk'event and clk = '1'", 'u = 3', 'true']) for (const p of places(c)) fine(p);
  // (a std_logic: VHDL-2008's implicit ??; what is legal in no VHDL)
  for (const c of ['a', '(a and b)', 'v(0)']) for (const p of places(c)) only93(p, 'condition');
  for (const c of ['v', 'u', 'n', '1', '"01"']) for (const p of places(c)) wrong(p, 'condition');
});

test("if '1' then: an error in VHDL-93, nothing said in VHDL-2008, nor that VHDL-2008 accepts it", () => {
  for (const c of ["'1'", "('1')"]) {
    assert.deepEqual(rules(proc(`if ${c} then null; end if;`)), ['condition', '']);
    assert.deepEqual(message(proc(`if ${c} then null; end if;`)), [`A condition is a boolean, and ${c} is a character literal: compare a signal with it.`]);
  }
});

test('each rule has its severity: all are errors, but the two choices the language allows and XST builds wrong', () => {
  assert.deepEqual(Object.keys(TYPE_SEVERITY).filter(r => TYPE_SEVERITY[r] !== 'error'), ['choice-select', 'choice-deferred']);
  assert.deepEqual([TYPE_SEVERITY['choice-select'], TYPE_SEVERITY['choice-deferred']], ['warning', 'warning']);
  const severities = (body, opts) => ['93', '2008'].map(std => check(design(body, opts), std).map(f => `${f.rule} ${f.severity}`).join(' '));
  for (const [body, want] of [[proc('if v then null; end if;'), 'condition error'], ['y <= 1;', 'value error'],
    ['y <= a and b or c;', 'mixed-logic error'], ['y <= a nand b nand c;', 'mixed-logic error'], ['q <= std_logic_vector(unsigned("0101"));', 'conversion-literal error'], ["q <= std_logic_vector(unsigned(('0', '1', '0', '1')));", 'conversion-aggregate error']]) {
    assert.deepEqual(severities(body), [want, want], body);
  }
});

test('an aggregate converted, with no apostrophe, is an error to any array type, however it is written; qualified, it is right', () => {
  const decl = 'type own is array (natural range <>) of std_logic; signal o4 : own(3 downto 0); signal s4 : signed(3 downto 0);';
  for (const [target, type, agg] of [['s4', 'signed', "('0', '1', '0', '1')"], ['u', 'unsigned', "('0', '1', '0', '1')"], ['s4', 'signed', "(3 => '1', 2 downto 0 => '0')"],
    ['q', 'std_logic_vector', "('0', '1', '0', '1')"], ['o4', 'own', "('0', '1', '0', '1')"], ['q', 'std_logic_vector', '(a, b, a, b)']]) {
    for (const std of ['93', '2008']) {
      const said = body => check(design(body, { decl }), std).map(f => `${f.rule} ${f.severity} ${f.message}`);
      assert.deepEqual(said(`${target} <= ${type}(${agg});`), [`conversion-aggregate error ${type}(…) does not convert an aggregate: write ${type}'(…), with an apostrophe.`], `${type} ${agg}`);
      assert.deepEqual(said(`${target} <= ${type}'${agg};`), [], `${type}' ${agg}`);
    }
  }
});

test('the condition\'s message says what it is and how to write it', () => {
  assert.deepEqual(message(proc('if a then null; end if;')), ["A condition is a boolean, and a is a std_logic: write a = '1'. (VHDL-2008 accepts it)"]);
  assert.deepEqual(message(proc('if v then null; end if;')), ['A condition is a boolean, and v is a std_logic_vector: compare it, as in v = "…".']);
  assert.deepEqual(message(proc('if n then null; end if;')), ['A condition is a boolean, and n is an integer: compare it, as in n = 1.']);
  const [f] = check(design(proc('if a then null; end if;')));
  assert.deepEqual([f.file, f.line, f.col], ['t.vhd', 6, 46], 'at the condition');
});

test('??, case?, ?= and the reductions: VHDL-2008\'s', () => {
  fine(proc('if ?? a then null; end if;').replace('?? a', "a = '1'"));
  assert.deepEqual(rules(proc('if ?? a then null; end if;')), ['operator', '']);
  only93('y <= v ?= w;', 'operator');
  only93('y <= xor v;', 'operator');
  only93('q <= v and a;', 'operator');
  only93('q <= v sll 1;', 'operator');
  only93('q <= std_logic_vector(u + a);', 'operator');
  fine(proc('case? v is when "1---" => null; when others => null; end case?;'));
  // (no ?? for a vector, and none chosen for a literal)
  assert.equal(rules(proc('if xor v then null; end if;'))[1], '');
});

test('the operators\' operands: the predefined ones and numeric_std\'s', () => {
  for (const e of ['std_logic_vector(u + 1)', 'std_logic_vector(1 + u)', 'std_logic_vector(u + u)', 'std_logic_vector(s - 1)', 'v and w', 'not v', 'v(3 downto 1) & a', 'a & b & c & a', '"00" & v(1 downto 0)',
    "'0' & v(2 downto 0)", 'std_logic_vector(resize(u * u, 4))', 'std_logic_vector(shift_left(u, n))', 'std_logic_vector(u sll 2)', 'std_logic_vector(-s)', "(others => '0')"]) fine(`q <= ${e};`);
  for (const e of ['v = w', 'v = "0101"', 'v = x"5"', 'u = 5', '5 < u', 's < -1', 'n + 1 = 3', 'n mod 2 = 0', '2 ** n > 3', 'k = true', "a /= '0'", "(a = '1') = k", "k and (a = '1' or n = 2)", 'v < w']) fine(`y <= '1' when ${e} else '0';`);
  for (const e of ['v + 1', 'v + w', 'v - 1', 'v and u', 'u + v', 'v * 2', '-v', 'v(3 downto 1) & 0', 'u + s']) wrong(`q <= ${e};`, 'operator');
  for (const e of ['a = 1', 'a = true', 'v = 2', "k = '1'", "a = '1' and v", "a and b = '1'", 'u = v', 'v > 3', 'not n = 3', 'a = "1"', "v = '1'"]) wrong(`y <= '1' when ${e} else '0';`, 'operator');
  wrong('y <= a + b;', 'operator');
  wrong(proc('report "n = " & n;'), 'operator');
});

test('the operator\'s message gives the operands\' types and a correction', () => {
  for (const [e, m] of [
    ['q <= v + 1;', "No '+' takes a std_logic_vector and an integer: convert it, as in std_logic_vector(unsigned(v) + 1)."],
    ["y <= '1' when a = 1 else '0';", "No '=' takes a std_logic and an integer: a std_logic is '0' or '1', with the quotes."],
    ["y <= '1' when k = '1' else '0';", "No '=' takes a boolean and a character literal: a boolean is a condition by itself: k, or not k."],
    ["y <= '1' when not k = '0' else '0';", "No '=' takes a boolean and a character literal: a boolean is a condition by itself, with no comparison."],
    ["y <= '1' when v = 2 else '0';", "No '=' takes a std_logic_vector and an integer: convert it, as in unsigned(v) = 2."],
    ["y <= '1' when a = '1' and v else '0';", "No 'and' takes a boolean and a std_logic_vector: compare the vector, as in v = \"0000\"."],
  ]) assert.deepEqual(message(e), [m]);
});

test('and with or, nand with nand: brackets, by the grammar (7.1); one operator chains', () => {
  for (const e of ['a and b and c', 'a or b or c', 'a xor b xor c', '(a and b) or c', 'a and (b or c)', 'not (a nand b)', '(a nand b) nand c', 'a and not b']) fine(`y <= ${e};`);
  for (const e of ['a and b or c', 'a or b and c', 'a nand b nand c', 'a nor b nor c', 'a xor b and c', 'a and b and c or a']) wrong(`y <= ${e};`, 'mixed-logic');
  assert.deepEqual(message('y <= a and b or c;'), ["'and' and 'or' have the same precedence in VHDL: put brackets, as in (a and b) or c."]);
  assert.deepEqual(message('y <= a nand b nand c;'), ["'nand' does not chain in VHDL: put brackets, as in (a nand b) nand c."]);
});

test('the overloads are those of the packages the unit uses', () => {
  const only = p => `library ieee; use ieee.std_logic_1164.all; ${p.split(' ').map(x => `use ieee.${x}.all;`).join(' ')}`;
  const plus = 'q <= v + 1;', less = "y <= '1' when v < 3 else '0';";
  wrong(plus, 'operator', { uses: only('numeric_std') });
  for (const p of ['std_logic_unsigned', 'std_logic_signed', 'std_logic_arith std_logic_unsigned']) { fine(plus, { uses: only(p) }); fine(less, { uses: only(p) }); }
  fine(proc('x := conv_integer(v);'), { uses: only('std_logic_unsigned') });
  // (std_logic_arith's own types: + with an integer, its result a vector too; no logical operator)
  fine('q <= u + 1;', { uses: only('std_logic_arith') });
  fine('q <= conv_std_logic_vector(n, 4);', { uses: only('std_logic_arith') });
  wrong(plus, 'operator', { uses: only('std_logic_arith') });
  wrong('q <= std_logic_vector(u and u);', 'operator', { uses: only('std_logic_arith') });
  // (VHDL-2008's numeric_std_unsigned)
  assert.deepEqual(check(design(`${plus} ${proc('x := to_integer(v);')}`, { uses: only('numeric_std numeric_std_unsigned') }), '2008'), []);
  // (numeric_bit's unsigned is of bits)
  const bits = 'library ieee; use ieee.numeric_bit.all; entity t is port (u : in unsigned(3 downto 0); y : out bit); end t; architecture a of t is begin y <= \'1\' when u + 1 = 3 else u(0); end a;';
  assert.deepEqual(check(bits), []);
  // (a name alone: its operators are not seen)
  const named = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.unsigned;';
  assert.deepEqual(check(design('q <= std_logic_vector(u + 1);', { uses: named }).replace('s : in signed(3 downto 0); ', '')).map(f => f.rule), ['operator']);
});

test('the design\'s own packages, functions and operators', () => {
  const pkg = `${IEEE} package p is
    type state is (idle, run); type mem is array (0 to 3) of std_logic_vector(3 downto 0); type rec is record a : std_logic; n : integer; end record;
    function "+" (l : std_logic_vector; r : integer) return std_logic_vector;
    function f (x : integer) return integer; function f (x : std_logic) return integer; function f (x : std_logic_vector; m : integer := 1) return std_logic;
    procedure go (signal x : out std_logic; m : in integer); constant size : natural := 4;
  end p;`;
  const run = (body, decl = '', uses = `${IEEE} use work.p.all;`) => check([{ path: 'p.vhd', text: pkg }, { path: 't.vhd', text: design(body, { decl, uses }) }]).map(f => f.rule).join(' ');
  assert.equal(run('q <= v + 1;'), 'declared-operator', 'the design\'s own, which is not called (#10469)');
  assert.equal(run('q <= work.p."+"(v, 1);', '', IEEE), '', 'by its whole name');
  assert.equal(run('q <= v + 1;', '', IEEE), 'operator', 'not used here');
  assert.equal(run('n <= f(n) + f(a); y <= f(v); '), '');
  assert.equal(run('y <= f(v, 2);'), '');
  assert.equal(run('n <= f(v);'), 'value', 'the overload that takes a vector gives a std_logic');
  assert.equal(run('n <= f(k);'), 'argument');
  assert.equal(run('n <= f(n, n, n);'), 'argument-count');
  assert.equal(run(proc('go(y, n); go(y, m => 2);')), '');
  assert.equal(run(proc('go(y, a);')), 'argument');
  assert.equal(run("y <= m(n)(0) when st = run else rc.a; ", 'signal m : mem; signal st : state; signal rc : rec;'), '');
  assert.equal(run("y <= '1' when st = 1 else '0';", 'signal st : state;'), 'operator');
  assert.equal(run("rc <= (a => '1', n => 3);", 'signal rc : rec;'), '');
  assert.equal(run("rc <= (a => 1, n => 3);", 'signal rc : rec;'), 'element');
  // (a function of the architecture hides none of the package's)
  assert.equal(run('n <= f(k) + f(n);', 'function f (x : boolean) return integer is begin if x then return 1; end if; return 0; end f;'), '');
});

test('calls and conversions', () => {
  fine(`${proc('x := to_integer(u) + to_integer(unsigned(v)) + integer(1.5);')} q <= std_logic_vector(to_unsigned(n, 4));`);
  fine('q <= std_logic_vector(resize(arg => u, new_size => 4));');
  fine('q <= std_logic_vector(unsigned\'("0101") + u);');
  fine('q <= std_logic_vector(unsigned(a & b & c & a));');
  wrong(proc('x := to_integer(v);'), 'argument');
  wrong(proc('if rising_edge(v) then null; end if;'), 'argument');
  wrong('q <= std_logic_vector(to_unsigned(n));', 'argument-count');
  wrong('q <= std_logic_vector(n);', 'conversion');
  wrong(proc('x := integer(u);'), 'conversion');
  wrong('q <= std_logic_vector(unsigned("0101") + u);', 'conversion-literal');
  wrong('q <= std_logic_vector(unsigned\'(v));', 'qualified');
  assert.deepEqual(message("q <= std_logic_vector(unsigned'(v));"), ["unsigned'(…) takes an unsigned, and v is a std_logic_vector: write unsigned(v)."]);
  assert.deepEqual(message("q <= std_logic_vector(unsigned'(v(1 downto 0) & w(1 downto 0)));"), ["unsigned'(…) takes an unsigned, and (v(1 downto 0) & w(1 downto 0)) is a std_logic_vector: write unsigned(v(1 downto 0) & w(1 downto 0))."]);
  assert.deepEqual(message(proc('x := to_integer(v);')), ['to_integer takes an unsigned or signed here, and v is a std_logic_vector: write unsigned(v).']);
  assert.deepEqual(message('q <= std_logic_vector(n);'), ['std_logic_vector(…) does not convert an integer: write std_logic_vector(to_unsigned(n, 8)), with the width wanted.']);
});

test('ports and generics: an entity\'s and a component\'s, named, by position, in part', () => {
  const sub = `${IEEE} entity sub is generic (g : integer := 1; b : boolean := true); port (x : in std_logic; d : in std_logic_vector(3 downto 0); z : out unsigned(3 downto 0)); end sub; architecture a of sub is begin z <= unsigned(d); end a;`;
  const decl = 'component sub is generic (g : integer := 1; b : boolean := true); port (x : in std_logic; d : in std_logic_vector(3 downto 0); z : out unsigned(3 downto 0)); end component; signal o : unsigned(3 downto 0);';
  const run = body => ['entity work.sub', 'sub'].map(name => check([{ path: 'sub.vhd', text: sub }, { path: 't.vhd', text: design(body.replace('SUB', name), { decl }) }]).map(f => f.rule).join(' '));
  assert.deepEqual(run('i : SUB generic map (4, false) port map (a, v, o);'), ['', '']);
  assert.deepEqual(run('i : SUB port map (x => a, d(3 downto 1) => v(2 downto 0), d(0) => b, z => open);'), ['', '']);
  assert.deepEqual(run("i : SUB port map (x => '1', d => (others => '0'), z => o);"), ['', '']);
  assert.deepEqual(run('i : SUB port map (x => v, d => v, z => o);'), ['port', 'port']);
  assert.deepEqual(run('i : SUB port map (x => a, d => v, z => r);'), ['port', 'port']);
  assert.deepEqual(run('i : SUB port map (x => a, d(0) => v, z => o);'), ['port', 'port']);
  assert.deepEqual(run('i : SUB port map (a, u, o);'), ['port', 'port']);
  assert.deepEqual(run("i : SUB generic map (g => '1') port map (a, v, o);"), ['generic', 'generic']);
  // (a module that is not VHDL, or not here: nothing is known of its ports)
  fine('i : entity work.other port map (x => v, d => n);');
});

test('a case\'s choices, indexes, ranges, elements and the values assigned', () => {
  fine(proc('case v is when "0000" | "0001" => null; when others => null; end case; case n is when 0 to 3 | 5 => null; when others => null; end case;'));
  fine("with v select y <= a when \"0000\", '0' when others;");
  wrong(proc('case a is when 1 => null; when others => null; end case;'), 'choice');
  wrong(proc("case n is when '1' => null; when others => null; end case;"), 'choice');
  wrong('with v select y <= a when 0, b when others;', 'choice');
  fine("y <= v(n) or v(to_integer(u)) or v(v'high);");
  for (const i of ['a', 'v', 'u', 'k']) wrong(`y <= v(${i});`, 'index');
  // (an index of what is no array: read, written, a slice, a bit of a bit)
  for (const e of ['a(0)', 'v(0)(0)', 'a(0 downto 0)(0)', 'n(0)', 'k(0)']) wrong(`y <= ${e};`, 'indexed');
  wrong('y(0) <= a;', 'indexed');
  wrong(proc('x(0) := 1;'), 'indexed');
  fine('y <= to_unsigned(n, 4)(0);');
  fine(proc('z.f(0) <= a; y <= m(1)(0);'), { decl: 'type rec is record f : std_logic_vector(3 downto 0); end record; signal z : rec; type mem is array (0 to 3) of std_logic_vector(3 downto 0); signal m : mem;' });
  fine('y <= p.all(0);', { decl: 'signal p : nowhere;' });   // (a type not known: nothing said)
  fine(proc("for i in v'range loop y <= v(i); end loop; for i in 0 to n loop x := i; end loop; for i in boolean loop null; end loop;"));
  wrong(proc('for i in 0 to v loop null; end loop;'), 'range');
  fine("q <= (3 => a, 2 => '1', others => '0');");
  wrong('q <= (others => 0);', 'element');
  wrong('q <= (others => "0");', 'element');
  for (const [t, e] of [['y', '1'], ['y', 'k'], ['y', 'v'], ['k', 'a'], ['q', '0'], ['q', 'u'], ['n', 'u'], ['y', "(others => '0')"]]) wrong(`${t} <= ${e};`, 'value');
  wrong('y <= a after 5;', 'value');
  fine('y <= a after 5 ns;');
  fine('q <= "1110", "1101" after 10 ns, v after 20 ns;');
  assert.deepEqual(message('q <= "10Z9";'), ['q is a std_logic_vector, and "10Z9" is a string literal: its characters are \'0\', \'1\', \'Z\', \'X\', \'U\', \'W\', \'L\', \'H\' and \'-\'.']);
  // (numeric_std used, std_logic_1164 not: '0' is BIT's and CHARACTER's alone)
  assert.deepEqual(check("library ieee; use ieee.numeric_std.all; entity t is port (q : out unsigned(3 downto 0)); end t; architecture a of t is begin q <= (others => '0'); end a;").map(f => f.message),
    ["An element of unsigned is a std_logic, and '0' is a character literal: add use ieee.std_logic_1164.all, whose '0' and '1' these are."]);
  wrong('', 'value', { decl: "constant m : integer := '1';" });
  wrong('', 'value', { decl: 'function g return integer is begin return true; end g;' });
  assert.deepEqual(message('y <= 1;'), ["y is a std_logic, and 1 is an integer: write '0' or '1', with the quotes."]);
});

test('test benches: files, lines, images, time, assertions', () => {
  const text = `${IEEE} use std.textio.all; entity tb is end tb; architecture sim of tb is signal clk : std_logic := '0'; constant T : time := 10 ns; type mem is array (natural range <>) of integer;
begin
  clk <= not clk after T / 2;
  process file f : text open read_mode is "in.txt"; variable l : line; variable i : integer; variable ok : boolean; variable m : mem(0 to 3) := (1, 2, others => 0); begin
    while not endfile(f) loop readline(f, l); read(l, i, ok); assert ok report "bad " & integer'image(i) & " at " & time'image(now) severity failure; end loop;
    write(l, string'("done")); writeline(output, l); wait for 2 * T + 1 ns; wait until rising_edge(clk) for 3 * T; assert m(1) = 2 and now > 5 * T report "x" severity note; wait;
  end process;
end sim;`;
  assert.deepEqual(['93', '2008'].map(s => check(text, s)), [[], []]);
  wrong(proc('wait for 10;'), 'value');
  wrong(proc('report n;'), 'value');
});

test('what is not known says nothing: a package that is not here, an external name, both unsigneds', () => {
  const uses = `${IEEE} library other; use other.fancy.all;`;
  fine('q <= v + 1;', { uses });
  fine(proc('if gadget(v) then null; end if;'), { uses });
  // (a condition needs none of its operators in VHDL-93; in VHDL-2008 it may declare a ?? for the vector)
  assert.deepEqual(rules(proc('if v then null; end if;'), { uses }), ['condition', '']);
  // (UNISIM declares components, no operator)
  wrong('q <= v + 1;', 'operator', { uses: `${IEEE} library unisim; use unisim.vcomponents.all;` });
  // (numeric_std's and std_logic_arith's unsigned: neither is seen, and nothing is said)
  const both = 'library ieee; use ieee.std_logic_1164.all; use ieee.std_logic_arith.all; use ieee.numeric_std.all;';
  fine('q <= std_logic_vector(u + 1);', { uses: both });
  assert.deepEqual(check(design("y <= << signal .tb.u.x : std_logic >>;"), '2008'), []);
});

test('a file it cannot read is said, not guessed; a deep expression too', () => {
  const r = checkVhdlTypes([{ path: 'bad.vhd', text: 'entity t is port (a : in' }, { path: 't.vhd', text: design('y <= 1;') }]);
  assert.deepEqual(r.unread.map(u => u.file), ['bad.vhd']);
  assert.deepEqual(r.findings.map(f => `${f.file} ${f.rule}`), ['t.vhd value'], 'the others are checked');
  const deep = checkVhdlTypes([{ path: 'd.vhd', text: design(`y <= ${'('.repeat(5000)}a${')'.repeat(5000)};`) }]);
  assert.deepEqual([deep.findings.length, deep.unread.length], [0, 1]);
  // (a chain of thousands of operators is no depth)
  assert.deepEqual(check(design(`y <= ${Array(20000).fill('a').join(' xor ')};`)), []);
});

test('each source in its own standard; the findings in the sources\' order', () => {
  const text = n => design(proc('if a then null; end if;')).replaceAll(' t ', ` t${n} `).replace('end t;', `end t${n};`);
  const r = checkVhdlTypes([{ path: 'b.vhd', text: text(1) }, { path: 'a.vhd', text: text(2), standard: '2008' }, { path: 'c.vhd', text: text(3) }]);
  assert.deepEqual(r.findings.map(f => f.file), ['b.vhd', 'c.vhd']);
});

test('every rule is one of TYPE_RULES, its severity with it', () => {
  for (const f of check(design(proc('if v then null; end if;')))) assert.ok(TYPE_RULES.includes(f.rule) && f.severity === TYPE_SEVERITY[f.rule]);
});

test('the reader keeps what is written: brackets, chains, the subtypes\' constraints', () => {
  const [, arch] = readVhdl(design('y <= (a and b) or c;'));
  const e = arch.items[0].alts[0].e[0].e;
  assert.deepEqual([e.k, e.first.k, e.first.e.k, e.ops.map(o => o.o)], ['chain', 'paren', 'chain', ['or']]);
  assert.equal(arch.decls.find(d => d.name === 'r').sub.con[0].e.dir, 'downto');
});

test('no finding in the examples, the test designs and the VHDL fixtures', () => {
  const vhdl = l => l.filter(s => /\.vhdl?$/i.test(s.path));
  for (const name of EXAMPLES) for (const std of ['93', '2008']) {
    const list = vhdl(example(name).sources);
    const r = checkVhdlTypes(list, { standard: std });
    assert.deepEqual([r.unread, r.findings, r.count.unknown], [[], [], 0], `${name} in VHDL-${std}`);
  }
  const files = dir => (fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => /\.vhdl?$/i.test(f)).map(f => ({ path: f, text: fs.readFileSync(path.join(dir, f), 'utf8') })) : []);
  for (const d of fs.readdirSync(path.join(ROOT, 'test-designs'))) {
    const r = checkVhdlTypes([...files(path.join(ROOT, 'test-designs', d, 'src')), ...files(path.join(ROOT, 'test-designs', d, 'sim'))]);
    assert.deepEqual([r.unread, r.findings], [[], []], d);
  }
  const r = checkVhdlTypes(files(path.join(ROOT, 'test/fixtures/vhdl')));
  assert.deepEqual([r.unread, r.findings], [[], []]);
});
